import fs from 'node:fs';
import path from 'node:path';

export function createJsonFallbackStore(filePath, seedSnapshot) {
  let state = null;
  try {
    if (fs.existsSync(filePath)) {
      state = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {
    state = null;
  }
  if (!state) {
    state = structuredClone(seedSnapshot);
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(state));
    } catch {
      // In-memory only if filesystem is read-only
    }
  }

  const persist = () => {
    try {
      fs.writeFileSync(filePath, JSON.stringify(state));
    } catch {
      // Ignore write errors in read-only containers
    }
  };

  return {
    isJsonFallback: true,
    hydrate() {
      return {
        patients: [...state.patients].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        visits: [...state.visits].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        messages: [...state.messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        carePlans: [...state.carePlans],
      };
    },
    upsertTriage(body, riskLevel) {
      const now = new Date().toISOString();
      const id = body.id || `gc-${Math.floor(4100 + Math.random() * 899)}`;
      const idx = state.patients.findIndex((p) => p.id === id);
      const existing = idx >= 0 ? state.patients[idx] : null;

      if (existing && body.baseVersion && body.baseVersion < existing.version) {
        existing.syncStatus = 'conflict';
        existing.conflictCopy = {
          localCopy: {
            label: `Phone Copy (Worker ${body.workerName || existing.workerName})`,
            vitals: body.vitals || existing.vitals,
            symptoms: body.symptoms || [],
            bodyPart: body.bodyPart || existing.bodyPart,
            note: body.extraNote || '',
            updatedAt: 'Just now (Offline)',
          },
          serverCopy: {
            label: 'Clinic Server Copy',
            vitals: existing.vitals,
            symptoms: existing.symptoms,
            bodyPart: existing.bodyPart,
            note: existing.extraNote,
            updatedAt: 'Earlier on Server',
          },
        };
        persist();
        return { conflict: true, patientId: id };
      }

      const symptoms = Array.isArray(body.symptoms) ? body.symptoms : [];
      const vitals = body.vitals || { bpSys: 120, bpDia: 80, temp: 98.6, spo2: 98, hr: 76 };
      const chiefComplaint =
        body.chiefComplaint ||
        existing?.chiefComplaint ||
        `${symptoms.join(', ') || 'General checkup'} • Temp ${vitals.temp}°F`;

      if (existing) {
        state.patients[idx] = {
          ...existing,
          name: body.name || existing.name,
          age: Number(body.age ?? existing.age),
          sex: body.sex || existing.sex,
          village: body.village || existing.village,
          phone: body.phone || existing.phone,
          riskLevel,
          chiefComplaint,
          symptoms,
          bodyPart: body.bodyPart || existing.bodyPart,
          vitals,
          extraNote: body.extraNote ?? existing.extraNote,
          startedAgo: body.startedAgo || 'Just now',
          photoDataUrl: body.photoDataUrl ?? existing.photoDataUrl,
          photoSizeKb: Number(body.photoSizeKb ?? existing.photoSizeKb),
          voiceDuration: body.voiceDuration ?? existing.voiceDuration,
          voiceAudioUrl: body.voiceAudioUrl ?? existing.voiceAudioUrl,
          voiceTranscriptEn: body.voiceTranscriptEn ?? existing.voiceTranscriptEn,
          voiceTranscriptHi: body.voiceTranscriptHi ?? existing.voiceTranscriptHi,
          preferredModality: body.preferredModality || existing.preferredModality,
          syncStatus: 'synced',
          version: existing.version + 1,
          conflictCopy: null,
          updatedAt: now,
        };
      } else {
        state.patients.unshift({
          id,
          displayId: body.displayId || id.toUpperCase(),
          name: body.name || 'New Patient',
          age: Number(body.age ?? 35),
          sex: body.sex || 'F',
          village: body.village || 'Rampur',
          phone: body.phone || '98260 00000',
          workerName: body.workerName || 'Sunita Devi',
          workerPhone: body.workerPhone || '+91 98260-44112',
          riskLevel,
          chiefComplaint,
          symptoms,
          bodyPart: body.bodyPart || 'Head / Neck',
          vitals,
          extraNote: body.extraNote || '',
          startedAgo: body.startedAgo || 'Just now',
          photoDataUrl: body.photoDataUrl || '',
          photoSizeKb: Number(body.photoSizeKb ?? 0),
          voiceDuration: body.voiceDuration || '0:00',
          voiceAudioUrl: body.voiceAudioUrl || '',
          voiceTranscriptEn: body.voiceTranscriptEn || chiefComplaint,
          voiceTranscriptHi: body.voiceTranscriptHi || chiefComplaint,
          preferredModality: body.preferredModality || (riskLevel === 'critical' ? 'voice' : 'async'),
          syncStatus: 'synced',
          version: 1,
          conflictCopy: null,
          updatedAt: now,
          createdAt: now,
        });
      }

      state.visits.unshift({
        id: `v-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        patientId: id,
        title: body.visitTitle || 'Assisted Offline Triage',
        summary: chiefComplaint,
        vitalsSummary: `BP ${vitals.bpSys}/${vitals.bpDia} • Temp ${vitals.temp}°F • SpO2 ${vitals.spo2}%`,
        workerName: body.workerName || 'Sunita Devi',
        riskLevel,
        displayDate: 'Just now',
        createdAt: now,
      });
      persist();
      return { conflict: false, patientId: id };
    },
    resolveConflict(patientId, choice, computeRiskFn) {
      const idx = state.patients.findIndex((p) => p.id === patientId);
      if (idx < 0) return false;
      const existing = state.patients[idx];
      const conflict = existing.conflictCopy;
      const now = new Date().toISOString();
      if (conflict) {
        const picked =
          choice === 'server'
            ? conflict.serverCopy
            : choice === 'merged'
              ? {
                  vitals: conflict.localCopy.vitals,
                  symptoms: Array.from(
                    new Set([...(conflict.localCopy.symptoms || []), ...(conflict.serverCopy.symptoms || [])]),
                  ),
                  bodyPart: conflict.localCopy.bodyPart || conflict.serverCopy.bodyPart,
                  note: `${conflict.localCopy.note} (Merged with clinic record: ${conflict.serverCopy.note})`,
                }
              : conflict.localCopy;
        state.patients[idx] = {
          ...existing,
          vitals: picked.vitals,
          symptoms: picked.symptoms,
          bodyPart: picked.bodyPart,
          extraNote: picked.note,
          riskLevel: computeRiskFn({ symptoms: picked.symptoms, vitals: picked.vitals }),
          syncStatus: 'synced',
          version: existing.version + 1,
          conflictCopy: null,
          updatedAt: now,
        };
      } else {
        state.patients[idx] = { ...existing, syncStatus: 'synced', conflictCopy: null, updatedAt: now };
      }
      persist();
      return true;
    },
    upsertMessage(body) {
      const id = body.id || `m-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const now = new Date().toISOString();
      const idx = state.messages.findIndex((m) => m.id === id);
      if (idx < 0) {
        state.messages.push({
          id,
          patientId: body.patientId,
          senderRole: body.senderRole || 'chw',
          senderName: body.senderName || 'Sunita Devi',
          kind: body.kind || 'text',
          text: body.text,
          answerText: body.answerText || undefined,
          audioDataUrl: body.audioDataUrl || undefined,
          audioDuration: body.audioDuration || undefined,
          syncStatus: 'synced',
          createdAt: body.createdAt || now,
        });
      } else if (body.answerText) {
        state.messages[idx] = {
          ...state.messages[idx],
          answerText: body.answerText,
          syncStatus: 'synced',
        };
      }
      persist();
      return id;
    },
    upsertCarePlan(body, nextCheckLabel, englishScript, hindiScript) {
      const now = new Date().toISOString();
      const idx = state.carePlans.findIndex((c) => c.patientId === body.patientId);
      const adherence = idx >= 0 ? state.carePlans[idx].adherence : {};
      const nextPlan = {
        patientId: body.patientId,
        doctorName: body.doctorName || 'Dr. Ananya Verma',
        instructionsChw: body.instructionsChw || '',
        referralStatus: body.referralStatus || 'Check Again in 3 Days',
        audioEnabled: body.audioEnabled !== false,
        hindiScript,
        englishScript,
        medicines: Array.isArray(body.medicines) ? body.medicines : [],
        adherence,
        sentToDoctor: true,
        doctorReplied: true,
        nextCheckLabel,
        updatedAt: now,
      };
      if (idx >= 0) state.carePlans[idx] = nextPlan;
      else state.carePlans.unshift(nextPlan);

      const pIdx = state.patients.findIndex((p) => p.id === body.patientId);
      if (pIdx >= 0 && state.patients[pIdx].syncStatus === 'pending') {
        state.patients[pIdx].syncStatus = 'synced';
      }
      persist();
    },
    updateAdherence(patientId, medicineId, taken) {
      const idx = state.carePlans.findIndex((c) => c.patientId === patientId);
      if (idx < 0) return false;
      state.carePlans[idx].adherence = {
        ...state.carePlans[idx].adherence,
        [medicineId]: Boolean(taken),
      };
      state.carePlans[idx].updatedAt = new Date().toISOString();
      persist();
      return true;
    },
    close() {},
  };
}
