import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import compression from 'compression';
import { fileURLToPath } from 'node:url';
import { hydrateDatabase, initDatabase } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

export function computeClinicalRisk({ symptoms = [], vitals = {} }) {
  const { bpSys = 120, bpDia = 80, temp = 98.6, spo2 = 98, hr = 76 } = vitals;
  if (
    symptoms.includes('chest_pain') ||
    spo2 < 92 ||
    bpSys >= 160 ||
    bpDia >= 100 ||
    temp >= 102 ||
    hr >= 120 ||
    hr <= 45
  ) {
    return 'critical';
  }
  if (
    symptoms.includes('pregnancy_baby') ||
    symptoms.includes('cough_breathing') ||
    bpSys >= 140 ||
    bpDia >= 90 ||
    temp >= 100.8 ||
    spo2 < 95 ||
    hr >= 105
  ) {
    return 'high';
  }
  if (symptoms.length > 0 || temp >= 99.6 || bpSys >= 130) {
    return 'medium';
  }
  return 'low';
}

export function createApp({ dbPath } = {}) {
  const db = initDatabase(dbPath);
  const app = express();
  const sseClients = new Set();

  app.use(compression());
  app.use(express.json({ limit: '4mb' }));

  const broadcast = (event, payload) => {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      res.write(data);
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'gramcare-rurallink', timestamp: new Date().toISOString() });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    if (process.env.VERCEL) {
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, serverless: true })}\n\n`);
      res.end();
      return;
    }
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json(hydrateDatabase(db));
  });

  app.post('/api/triages', (req, res) => {
    const body = req.body || {};
    const now = new Date().toISOString();
    const id = body.id || `gc-${Math.floor(4100 + Math.random() * 899)}`;
    const symptoms = Array.isArray(body.symptoms) ? body.symptoms : [];
    const vitals = body.vitals || { bpSys: 120, bpDia: 80, temp: 98.6, spo2: 98, hr: 76 };
    const riskLevel = body.riskLevel || computeClinicalRisk({ symptoms, vitals });
    const gzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(body), 'utf8')).length;

    if (db.isJsonFallback) {
      const result = db.upsertTriage(body, riskLevel);
      const snapshot = hydrateDatabase(db);
      if (result.conflict) {
        return res.status(409).json({
          conflict: true,
          patientId: result.patientId,
          gzipBytes,
          data: snapshot,
        });
      }
      return res.json({ ok: true, patientId: result.patientId, riskLevel, gzipBytes, data: snapshot });
    }

    const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);

    if (existing && body.baseVersion && body.baseVersion < existing.version) {
      const conflictObj = {
        localCopy: {
          label: `Phone Copy (Worker ${body.workerName || existing.worker_name})`,
          vitals,
          symptoms,
          bodyPart: body.bodyPart || existing.body_part,
          note: body.extraNote || '',
          updatedAt: 'Just now (Offline)',
        },
        serverCopy: {
          label: 'Clinic Server Copy',
          vitals: JSON.parse(existing.vitals_json),
          symptoms: JSON.parse(existing.symptoms_json),
          bodyPart: existing.body_part,
          note: existing.extra_note,
          updatedAt: 'Earlier on Server',
        },
      };
      db.prepare('UPDATE patients SET sync_status = ?, conflict_json = ? WHERE id = ?').run(
        'conflict',
        JSON.stringify(conflictObj),
        id,
      );
      const snapshot = hydrateDatabase(db);
      broadcast('sync', { type: 'conflict', patientId: id });
      return res.status(409).json({
        conflict: true,
        patientId: id,
        gzipBytes,
        data: snapshot,
      });
    }

    const displayId = body.displayId || existing?.display_id || id.toUpperCase();
    const chiefComplaint =
      body.chiefComplaint ||
      existing?.chief_complaint ||
      `${symptoms.join(', ') || 'General checkup'} • Temp ${vitals.temp}°F`;

    if (existing) {
      db.prepare(`
        UPDATE patients SET
          name = ?, age = ?, sex = ?, village = ?, phone = ?,
          risk_level = ?, chief_complaint = ?, symptoms_json = ?, body_part = ?,
          vitals_json = ?, extra_note = ?, started_ago = ?,
          photo_data_url = ?, photo_size_kb = ?, voice_duration = ?, voice_audio_url = ?,
          voice_transcript_en = ?, voice_transcript_hi = ?, preferred_modality = ?,
          sync_status = 'synced', version = version + 1, conflict_json = NULL, updated_at = ?
        WHERE id = ?
      `).run(
        body.name || existing.name,
        Number(body.age ?? existing.age),
        body.sex || existing.sex,
        body.village || existing.village,
        body.phone || existing.phone,
        riskLevel,
        chiefComplaint,
        JSON.stringify(symptoms),
        body.bodyPart || existing.body_part,
        JSON.stringify(vitals),
        body.extraNote ?? existing.extra_note,
        body.startedAgo || 'Just now',
        body.photoDataUrl ?? existing.photo_data_url,
        Number(body.photoSizeKb ?? existing.photo_size_kb),
        body.voiceDuration ?? existing.voice_duration,
        body.voiceAudioUrl ?? existing.voice_audio_url,
        body.voiceTranscriptEn ?? existing.voice_transcript_en,
        body.voiceTranscriptHi ?? existing.voice_transcript_hi,
        body.preferredModality || existing.preferred_modality,
        now,
        id,
      );
    } else {
      db.prepare(`
        INSERT INTO patients (
          id, display_id, name, age, sex, village, phone, worker_name, worker_phone,
          risk_level, chief_complaint, symptoms_json, body_part, vitals_json, extra_note,
          started_ago, photo_data_url, photo_size_kb, voice_duration, voice_audio_url,
          voice_transcript_en, voice_transcript_hi, preferred_modality, sync_status,
          version, conflict_json, updated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 1, NULL, ?, ?)
      `).run(
        id,
        displayId,
        body.name || 'New Patient',
        Number(body.age ?? 35),
        body.sex || 'F',
        body.village || 'Rampur',
        body.phone || '98260 00000',
        body.workerName || 'Sunita Devi',
        body.workerPhone || '+91 98260-44112',
        riskLevel,
        chiefComplaint,
        JSON.stringify(symptoms),
        body.bodyPart || 'Head / Neck',
        JSON.stringify(vitals),
        body.extraNote || '',
        body.startedAgo || 'Just now',
        body.photoDataUrl || '',
        Number(body.photoSizeKb ?? 0),
        body.voiceDuration || '0:00',
        body.voiceAudioUrl || '',
        body.voiceTranscriptEn || chiefComplaint,
        body.voiceTranscriptHi || chiefComplaint,
        body.preferredModality || (riskLevel === 'critical' ? 'voice' : 'async'),
        now,
        now,
      );
    }

    const visitId = `v-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const vitalsSummary = `BP ${vitals.bpSys}/${vitals.bpDia} • Temp ${vitals.temp}°F • SpO2 ${vitals.spo2}%`;
    db.prepare(`
      INSERT INTO visits (id, patient_id, title, summary, vitals_summary, worker_name, risk_level, display_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      visitId,
      id,
      body.visitTitle || 'Assisted Offline Triage',
      chiefComplaint,
      vitalsSummary,
      body.workerName || 'Sunita Devi',
      riskLevel,
      'Just now',
      now,
    );

    const snapshot = hydrateDatabase(db);
    broadcast('sync', { type: 'triage', patientId: id });
    res.json({ ok: true, patientId: id, riskLevel, gzipBytes, data: snapshot });
  });

  app.post('/api/conflicts/:patientId/resolve', (req, res) => {
    const { patientId } = req.params;
    const { choice = 'local' } = req.body || {};

    if (db.isJsonFallback) {
      const ok = db.resolveConflict(patientId, choice, computeClinicalRisk);
      if (!ok) return res.status(404).json({ error: 'Patient not found' });
      return res.json({ ok: true, data: hydrateDatabase(db) });
    }

    const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
    if (!existing) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    const conflict = existing.conflict_json ? JSON.parse(existing.conflict_json) : null;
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

      const riskLevel = computeClinicalRisk({
        symptoms: picked.symptoms,
        vitals: picked.vitals,
      });

      db.prepare(`
        UPDATE patients SET
          vitals_json = ?, symptoms_json = ?, body_part = ?, extra_note = ?,
          risk_level = ?, sync_status = 'synced', version = version + 1,
          conflict_json = NULL, updated_at = ?
        WHERE id = ?
      `).run(
        JSON.stringify(picked.vitals),
        JSON.stringify(picked.symptoms),
        picked.bodyPart,
        picked.note,
        riskLevel,
        now,
        patientId,
      );
    } else {
      db.prepare(`
        UPDATE patients SET sync_status = 'synced', conflict_json = NULL, updated_at = ? WHERE id = ?
      `).run(now, patientId);
    }

    const snapshot = hydrateDatabase(db);
    broadcast('sync', { type: 'conflict-resolved', patientId });
    res.json({ ok: true, data: snapshot });
  });

  app.post('/api/messages', (req, res) => {
    const body = req.body || {};
    if (!body.patientId || !body.text) {
      return res.status(400).json({ error: 'patientId and text are required' });
    }
    if (db.isJsonFallback) {
      const id = db.upsertMessage(body);
      const gzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(body), 'utf8')).length;
      return res.json({ ok: true, id, gzipBytes, data: hydrateDatabase(db) });
    }
    const id = body.id || `m-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const existing = db.prepare('SELECT id FROM messages WHERE id = ?').get(id);
    if (!existing) {
      db.prepare(`
        INSERT INTO messages (
          id, patient_id, sender_role, sender_name, kind, text, answer_text,
          audio_data_url, audio_duration, sync_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?)
      `).run(
        id,
        body.patientId,
        body.senderRole || 'chw',
        body.senderName || 'Sunita Devi',
        body.kind || 'text',
        body.text,
        body.answerText || null,
        body.audioDataUrl || null,
        body.audioDuration || null,
        now,
      );
    } else if (body.answerText) {
      db.prepare('UPDATE messages SET answer_text = ?, sync_status = ? WHERE id = ?').run(
        body.answerText,
        'synced',
        id,
      );
    }

    const gzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(body), 'utf8')).length;
    const snapshot = hydrateDatabase(db);
    broadcast('sync', { type: 'message', patientId: body.patientId });
    res.json({ ok: true, id, gzipBytes, data: snapshot });
  });

  app.post('/api/care-plans', (req, res) => {
    const body = req.body || {};
    if (!body.patientId) {
      return res.status(400).json({ error: 'patientId is required' });
    }
    const now = new Date().toISOString();
    const medicines = Array.isArray(body.medicines) ? body.medicines : [];
    const referralStatus = body.referralStatus || 'Check Again in 3 Days';
    const nextCheckLabel =
      referralStatus === 'Send to District Hospital Now'
        ? 'Urgent Referral'
        : referralStatus === 'Treat at Home & Close'
          ? 'Completed'
          : 'Next Check: 3 Days';

    const englishScript =
      body.englishScript ||
      `${medicines.map((m) => `${m.name}: ${m.note}`).join(' ')} ${body.instructionsChw || ''}`.trim();
    const hindiScript =
      body.hindiScript ||
      `दवाई निर्देश: ${medicines.map((m) => `${m.name} (${m.morning}-${m.afternoon}-${m.night})`).join(', ')}। ${body.instructionsChw || ''}`;

    if (db.isJsonFallback) {
      db.upsertCarePlan(body, nextCheckLabel, englishScript, hindiScript);
      const gzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(body), 'utf8')).length;
      return res.json({ ok: true, gzipBytes, data: hydrateDatabase(db) });
    }

    const existing = db.prepare('SELECT adherence_json FROM care_plans WHERE patient_id = ?').get(body.patientId);
    const adherenceJson = existing ? existing.adherence_json : JSON.stringify({});

    db.prepare(`
      INSERT INTO care_plans (
        patient_id, doctor_name, instructions_chw, referral_status, audio_enabled,
        hindi_script, english_script, medicines_json, adherence_json,
        sent_to_doctor, doctor_replied, next_check_label, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
      ON CONFLICT(patient_id) DO UPDATE SET
        doctor_name = excluded.doctor_name,
        instructions_chw = excluded.instructions_chw,
        referral_status = excluded.referral_status,
        audio_enabled = excluded.audio_enabled,
        hindi_script = excluded.hindi_script,
        english_script = excluded.english_script,
        medicines_json = excluded.medicines_json,
        sent_to_doctor = 1,
        doctor_replied = 1,
        next_check_label = excluded.next_check_label,
        updated_at = excluded.updated_at
    `).run(
      body.patientId,
      body.doctorName || 'Dr. Ananya Verma',
      body.instructionsChw || '',
      referralStatus,
      body.audioEnabled === false ? 0 : 1,
      hindiScript,
      englishScript,
      JSON.stringify(medicines),
      adherenceJson,
      nextCheckLabel,
      now,
    );

    // Mark patient synced & update summary if needed
    db.prepare('UPDATE patients SET sync_status = ? WHERE id = ? AND sync_status = ?').run(
      'synced',
      body.patientId,
      'pending',
    );

    const gzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(body), 'utf8')).length;
    const snapshot = hydrateDatabase(db);
    broadcast('sync', { type: 'care-plan', patientId: body.patientId });
    res.json({ ok: true, gzipBytes, data: snapshot });
  });

  app.patch('/api/care-plans/:patientId/adherence', (req, res) => {
    const { patientId } = req.params;
    const { medicineId, taken } = req.body || {};
    if (db.isJsonFallback) {
      const ok = db.updateAdherence(patientId, medicineId, taken);
      if (!ok) return res.status(404).json({ error: 'Care plan not found' });
      return res.json({ ok: true, data: hydrateDatabase(db) });
    }
    const existing = db.prepare('SELECT adherence_json FROM care_plans WHERE patient_id = ?').get(patientId);
    if (!existing) {
      return res.status(404).json({ error: 'Care plan not found' });
    }
    const adherence = JSON.parse(existing.adherence_json || '{}');
    adherence[medicineId] = Boolean(taken);
    db.prepare('UPDATE care_plans SET adherence_json = ?, updated_at = ? WHERE patient_id = ?').run(
      JSON.stringify(adherence),
      new Date().toISOString(),
      patientId,
    );
    const snapshot = hydrateDatabase(db);
    broadcast('sync', { type: 'adherence', patientId });
    res.json({ ok: true, data: snapshot });
  });

  app.post('/api/sync/batch', (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const results = [];
    const now = new Date().toISOString();

    if (db.isJsonFallback) {
      for (const item of items) {
        if (item.kind === 'triage' && item.payload) {
          const p = item.payload;
          const riskLevel = p.riskLevel || computeClinicalRisk(p);
          db.upsertTriage(p, riskLevel);
          results.push({ id: item.id, status: 'synced' });
        } else if (item.kind === 'message' && item.payload) {
          db.upsertMessage(item.payload);
          results.push({ id: item.id, status: 'synced' });
        } else if (item.kind === 'adherence' && item.payload) {
          db.updateAdherence(item.payload.patientId, item.payload.medicineId, item.payload.taken);
          results.push({ id: item.id, status: 'synced' });
        } else if (item.kind === 'care_plan' && item.payload) {
          const cp = item.payload;
          db.upsertCarePlan(cp, cp.nextCheckLabel || 'Next Check: 3 Days', cp.englishScript || '', cp.hindiScript || '');
          results.push({ id: item.id, status: 'synced' });
        }
      }
      const totalGzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(items), 'utf8')).length;
      return res.json({ ok: true, results, totalGzipBytes, data: hydrateDatabase(db) });
    }

    for (const item of items) {
      if (item.kind === 'triage' && item.payload) {
        const p = item.payload;
        const riskLevel = p.riskLevel || computeClinicalRisk(p);
        const existing = db.prepare('SELECT id FROM patients WHERE id = ?').get(p.id);
        if (existing) {
          db.prepare(`
            UPDATE patients SET
              name = ?, age = ?, sex = ?, village = ?, phone = ?,
              risk_level = ?, chief_complaint = ?, symptoms_json = ?, body_part = ?,
              vitals_json = ?, extra_note = ?, started_ago = 'Synced from phone',
              photo_data_url = ?, photo_size_kb = ?,
              voice_duration = ?, voice_audio_url = ?,
              voice_transcript_en = ?, voice_transcript_hi = ?,
              sync_status = 'synced', version = version + 1, updated_at = ?
            WHERE id = ?
          `).run(
            p.name,
            Number(p.age),
            p.sex,
            p.village,
            p.phone,
            riskLevel,
            p.chiefComplaint,
            JSON.stringify(p.symptoms || []),
            p.bodyPart || 'Head / Neck',
            JSON.stringify(p.vitals || {}),
            p.extraNote || '',
            p.photoDataUrl || '',
            Number(p.photoSizeKb || 0),
            p.voiceDuration || '0:00',
            p.voiceAudioUrl || '',
            p.voiceTranscriptEn || p.chiefComplaint,
            p.voiceTranscriptHi || p.chiefComplaint,
            now,
            p.id,
          );
        } else {
          db.prepare(`
            INSERT INTO patients (
              id, display_id, name, age, sex, village, phone, worker_name, worker_phone,
              risk_level, chief_complaint, symptoms_json, body_part, vitals_json, extra_note,
              started_ago, photo_data_url, photo_size_kb, voice_duration, voice_audio_url,
              voice_transcript_en, voice_transcript_hi, preferred_modality, sync_status,
              version, conflict_json, updated_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', 1, NULL, ?, ?)
          `).run(
            p.id,
            p.displayId || p.id.toUpperCase(),
            p.name,
            Number(p.age),
            p.sex,
            p.village,
            p.phone,
            p.workerName || 'Sunita Devi',
            p.workerPhone || '+91 98260-44112',
            riskLevel,
            p.chiefComplaint,
            JSON.stringify(p.symptoms || []),
            p.bodyPart || 'Head / Neck',
            JSON.stringify(p.vitals || {}),
            p.extraNote || '',
            'Synced from phone',
            p.photoDataUrl || '',
            Number(p.photoSizeKb || 0),
            p.voiceDuration || '0:00',
            p.voiceAudioUrl || '',
            p.voiceTranscriptEn || p.chiefComplaint,
            p.voiceTranscriptHi || p.chiefComplaint,
            p.preferredModality || 'async',
            now,
            now,
          );
        }
        const v = p.vitals || { bpSys: 120, bpDia: 80, temp: 98.6, spo2: 98, hr: 76 };
        const visitId = `v-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        db.prepare(`
          INSERT INTO visits (id, patient_id, title, summary, vitals_summary, worker_name, risk_level, display_date, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          visitId,
          p.id,
          'Offline Field Triage (Auto-Synced)',
          p.chiefComplaint,
          `BP ${v.bpSys}/${v.bpDia} • Temp ${v.temp}°F • SpO2 ${v.spo2}%`,
          p.workerName || 'Sunita Devi',
          riskLevel,
          'Synced from phone',
          p.updatedAt || now,
        );
        results.push({ id: item.id, status: 'synced' });
      } else if (item.kind === 'message' && item.payload) {
        const m = item.payload;
        db.prepare(`
          INSERT INTO messages (
            id, patient_id, sender_role, sender_name, kind, text, answer_text,
            audio_data_url, audio_duration, sync_status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?)
          ON CONFLICT(id) DO UPDATE SET
            answer_text = COALESCE(excluded.answer_text, messages.answer_text),
            sync_status = 'synced'
        `).run(
          m.id,
          m.patientId,
          m.senderRole,
          m.senderName,
          m.kind || 'text',
          m.text,
          m.answerText || null,
          m.audioDataUrl || null,
          m.audioDuration || null,
          m.createdAt || now,
        );
        results.push({ id: item.id, status: 'synced' });
      } else if (item.kind === 'adherence' && item.payload) {
        const { patientId, medicineId, taken } = item.payload;
        const existing = db.prepare('SELECT adherence_json FROM care_plans WHERE patient_id = ?').get(patientId);
        if (existing) {
          const adherence = JSON.parse(existing.adherence_json || '{}');
          adherence[medicineId] = Boolean(taken);
          db.prepare('UPDATE care_plans SET adherence_json = ?, updated_at = ? WHERE patient_id = ?').run(
            JSON.stringify(adherence),
            now,
            patientId,
          );
        }
        results.push({ id: item.id, status: 'synced' });
      } else if (item.kind === 'care_plan' && item.payload) {
        const cp = item.payload;
        const existing = db.prepare('SELECT adherence_json FROM care_plans WHERE patient_id = ?').get(cp.patientId);
        const adherenceJson = existing ? existing.adherence_json : JSON.stringify(cp.adherence || {});
        db.prepare(`
          INSERT INTO care_plans (
            patient_id, doctor_name, instructions_chw, referral_status, audio_enabled,
            hindi_script, english_script, medicines_json, adherence_json,
            sent_to_doctor, doctor_replied, next_check_label, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
          ON CONFLICT(patient_id) DO UPDATE SET
            doctor_name = excluded.doctor_name,
            instructions_chw = excluded.instructions_chw,
            referral_status = excluded.referral_status,
            audio_enabled = excluded.audio_enabled,
            hindi_script = excluded.hindi_script,
            english_script = excluded.english_script,
            medicines_json = excluded.medicines_json,
            sent_to_doctor = 1,
            doctor_replied = 1,
            next_check_label = excluded.next_check_label,
            updated_at = excluded.updated_at
        `).run(
          cp.patientId,
          cp.doctorName || 'Dr. Ananya Verma',
          cp.instructionsChw || '',
          cp.referralStatus || 'Check Again in 3 Days',
          cp.audioEnabled === false ? 0 : 1,
          cp.hindiScript || '',
          cp.englishScript || '',
          JSON.stringify(cp.medicines || []),
          adherenceJson,
          cp.nextCheckLabel || 'Next Check: 3 Days',
          now,
        );
        results.push({ id: item.id, status: 'synced' });
      }
    }

    const totalGzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(items), 'utf8')).length;
    const snapshot = hydrateDatabase(db);
    broadcast('sync', { type: 'batch', count: results.length });
    res.json({ ok: true, results, totalGzipBytes, data: snapshot });
  });

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, db };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3001);
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`GramCare / RuralLink server listening on http://localhost:${port}`);
  });
}
