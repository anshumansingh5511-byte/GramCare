import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/index.js';

describe('GramCare Backend SQLite + Express API', () => {
  let server;
  let dbHandle;
  let baseUrl = '';
  let tmpDir = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gramcare-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const { app, db } = createApp({ dbPath });
    dbHandle = db;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    dbHandle?.close?.();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('boots with seeded clinical patients, visits, messages, and care plans', async () => {
    const res = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.patients.length >= 6);
    assert.ok(data.patients.some((p) => p.id === 'gc-4092'));
    assert.ok(data.carePlans.some((c) => c.patientId === 'gc-4088'));
  });

  it('creates a new triage packet, computes risk, and appends visit history', async () => {
    const res = await fetch(`${baseUrl}/api/triages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Geeta Devi',
        age: 38,
        sex: 'F',
        village: 'Rampur',
        phone: '98260 99001',
        symptoms: ['chest_pain'],
        bodyPart: 'Chest',
        vitals: { bpSys: 166, bpDia: 96, temp: 98.6, spo2: 90, hr: 112 },
        extraNote: 'Sudden chest discomfort',
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.riskLevel, 'critical');
    assert.ok(data.gzipBytes > 50);
    assert.ok(data.data.patients.some((p) => p.name === 'Geeta Devi'));
  });

  it('detects optimistic concurrency conflict and resolves it cleanly', async () => {
    const conflictAttempt = await fetch(`${baseUrl}/api/triages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'gc-4092',
        baseVersion: 1,
        symptoms: ['chest_pain'],
        vitals: { bpSys: 170, bpDia: 100, temp: 99.1, spo2: 89, hr: 115 },
        extraNote: 'Edited offline',
      }),
    });
    assert.equal(conflictAttempt.status, 409);
    const conflictBody = await conflictAttempt.json();
    assert.equal(conflictBody.conflict, true);

    const resolveRes = await fetch(`${baseUrl}/api/conflicts/gc-4092/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ choice: 'merged' }),
    });
    assert.equal(resolveRes.status, 200);
    const resolved = await resolveRes.json();
    const ramesh = resolved.data.patients.find((p) => p.id === 'gc-4092');
    assert.equal(ramesh.syncStatus, 'synced');
    assert.equal(ramesh.conflictCopy, null);
  });

  it('saves doctor care plan, toggles dose adherence, and batch syncs outbox', async () => {
    const planRes = await fetch(`${baseUrl}/api/care-plans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: 'gc-4092',
        referralStatus: 'Send to District Hospital Now',
        instructionsChw: 'Call 108 immediately.',
        audioEnabled: true,
        medicines: [
          {
            id: 'med-asp',
            name: 'Aspirin 325mg',
            note: 'Chew 1 tablet immediately',
            morning: 1,
            afternoon: 0,
            night: 0,
            slot: 'Morning (7:00 AM)',
            badge: '1 Pill',
          },
        ],
      }),
    });
    assert.equal(planRes.status, 200);
    const planData = await planRes.json();
    assert.equal(planData.ok, true);

    const adhRes = await fetch(`${baseUrl}/api/care-plans/gc-4092/adherence`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medicineId: 'med-asp', taken: true }),
    });
    assert.equal(adhRes.status, 200);
    const adhData = await adhRes.json();
    const rameshPlan = adhData.data.carePlans.find((c) => c.patientId === 'gc-4092');
    assert.equal(rameshPlan.adherence['med-asp'], true);

    const batchRes = await fetch(`${baseUrl}/api/sync/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            id: 'ob-triage-offline-1',
            kind: 'triage',
            payload: {
              id: 'gc-9801',
              displayId: 'GC-9801',
              name: 'Radha Bai',
              age: 41,
              sex: 'F',
              village: 'Bhimpur',
              phone: '98260 44901',
              workerName: 'Sunita Devi',
              workerPhone: '+91 98260-44112',
              symptoms: ['fever', 'cough_breathing'],
              bodyPart: 'Chest',
              vitals: { bpSys: 146, bpDia: 92, temp: 102.4, spo2: 91, hr: 106 },
              extraNote: 'Captured in offline village camp',
              chiefComplaint: 'Fever + Cough & breathing difficulty • 102.4°F • SpO2 91%',
            },
          },
          {
            id: 'ob-1',
            kind: 'message',
            payload: {
              id: 'm-batch-1',
              patientId: 'gc-4092',
              senderRole: 'chw',
              senderName: 'Sunita Devi',
              kind: 'text',
              text: 'Ambulance called, leaving Rampur now.',
            },
          },
          {
            id: 'ob-qa-1',
            kind: 'message',
            payload: {
              id: 'm-1',
              patientId: 'gc-4092',
              senderRole: 'doctor',
              senderName: 'Dr. Ananya Verma',
              kind: 'qa',
              text: 'Did chest pain start while working? Any sweating?',
              answerText: 'Yes, sweating heavily • BP re-checked',
            },
          },
          {
            id: 'ob-adh-1',
            kind: 'adherence',
            payload: {
              patientId: 'gc-4088',
              medicineId: 'med-ors',
              taken: true,
            },
          },
        ],
      }),
    });
    assert.equal(batchRes.status, 200);
    const batchData = await batchRes.json();
    assert.equal(batchData.ok, true);
    assert.ok(batchData.data.messages.some((m) => m.id === 'm-batch-1'));
    const updatedQa = batchData.data.messages.find((m) => m.id === 'm-1');
    assert.equal(updatedQa.answerText, 'Yes, sweating heavily • BP re-checked');
    const meenaPlan = batchData.data.carePlans.find((c) => c.patientId === 'gc-4088');
    assert.equal(meenaPlan.adherence['med-ors'], true);
    const offlinePatient = batchData.data.patients.find((p) => p.id === 'gc-9801');
    assert.ok(offlinePatient);
    assert.equal(offlinePatient.riskLevel, 'critical');
    assert.equal(offlinePatient.syncStatus, 'synced');
    assert.equal(offlinePatient.vitals.spo2, 91);
    assert.ok(batchData.data.visits.some((v) => v.patientId === 'gc-9801'));
  });
});
