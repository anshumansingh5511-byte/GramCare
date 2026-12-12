import { describe, expect, it } from 'vitest';
import { mergeServerWithLocalOutbox } from '../src/lib/offlineSync';
import { createInitialFallbackSnapshot } from '../src/lib/seedFallback';
import type { OutboxItem, PatientRecord } from '../src/types/gramcare';

describe('Offline field preservation & reconnect merge', () => {
  it('preserves offline-captured patient intake, symptoms, vitals, visits, messages, and adherence across server merge', () => {
    const serverSnap = createInitialFallbackSnapshot();
    const localSnap = createInitialFallbackSnapshot();

    const offlinePatient: PatientRecord = {
      id: 'gc-9901',
      displayId: 'GC-9901',
      name: 'Kavita Bai',
      age: 32,
      sex: 'F',
      village: 'Bhimpur',
      phone: '98260 12345',
      workerName: 'Sunita Devi',
      workerPhone: '+91 98260-44112',
      riskLevel: 'critical',
      chiefComplaint: 'Chest pain + Cough • SpO2 89%',
      symptoms: ['chest_pain', 'cough_breathing'],
      bodyPart: 'Chest',
      vitals: { bpSys: 162, bpDia: 98, temp: 101.2, spo2: 89, hr: 112 },
      extraNote: 'Recorded completely offline in Bhimpur',
      startedAgo: 'Just now',
      photoDataUrl: 'data:image/jpeg;base64,test',
      photoSizeKb: 24,
      voiceDuration: '0:15',
      voiceAudioUrl: '',
      voiceTranscriptEn: 'Chest tightness since morning',
      voiceTranscriptHi: 'सुबह से सीने में जकड़न',
      preferredModality: 'voice',
      syncStatus: 'pending',
      version: 1,
      conflictCopy: null,
      updatedAt: '2026-12-12T10:50:00.000Z',
      createdAt: '2026-12-12T10:50:00.000Z',
    };

    localSnap.patients.unshift(offlinePatient);
    localSnap.visits.unshift({
      id: 'v-offline-9901',
      patientId: 'gc-9901',
      title: 'Assisted Offline Triage',
      summary: offlinePatient.chiefComplaint,
      vitalsSummary: 'BP 162/98 • Temp 101.2°F • SpO2 89%',
      workerName: 'Sunita Devi',
      riskLevel: 'critical',
      displayDate: 'Just now',
      createdAt: '2026-12-12T10:50:00.000Z',
    });
    localSnap.messages[0] = {
      ...localSnap.messages[0],
      answerText: 'Answered while offline',
      syncStatus: 'pending',
    };
    localSnap.carePlans[0] = {
      ...localSnap.carePlans[0],
      adherence: { ...localSnap.carePlans[0].adherence, 'med-ors': true },
    };

    const outbox: OutboxItem[] = [
      {
        id: 'ob-triage-gc-9901',
        kind: 'triage',
        patientId: 'gc-9901',
        patientName: 'Kavita Bai',
        summary: 'CRITICAL • Chest pain',
        urgent: true,
        gzipBytes: 310,
        payload: offlinePatient,
        createdAt: '2026-12-12T10:50:00.000Z',
      },
      {
        id: 'ob-qa-m-1',
        kind: 'message',
        patientId: 'gc-4092',
        patientName: 'Ramesh Kumar',
        summary: 'Q&A Reply',
        urgent: false,
        gzipBytes: 120,
        payload: localSnap.messages[0],
        createdAt: '2026-12-12T10:51:00.000Z',
      },
      {
        id: 'ob-adh-gc-4088-med-ors',
        kind: 'adherence',
        patientId: 'gc-4088',
        patientName: 'Meena Kumari',
        summary: 'Dose taken',
        urgent: false,
        gzipBytes: 90,
        payload: { patientId: 'gc-4088', medicineId: 'med-ors', taken: true },
        createdAt: '2026-12-12T10:51:30.000Z',
      },
    ];

    const merged = mergeServerWithLocalOutbox(serverSnap, localSnap, outbox);

    const preservedPatient = merged.patients.find((p) => p.id === 'gc-9901');
    expect(preservedPatient).toBeDefined();
    expect(preservedPatient?.vitals.spo2).toBe(89);
    expect(preservedPatient?.symptoms).toEqual(['chest_pain', 'cough_breathing']);

    expect(merged.visits.some((v) => v.id === 'v-offline-9901')).toBe(true);
    expect(merged.messages.find((m) => m.id === 'm-1')?.answerText).toBe('Answered while offline');
    expect(merged.carePlans.find((c) => c.patientId === 'gc-4088')?.adherence['med-ors']).toBe(
      true,
    );
  });
});
