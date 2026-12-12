import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonFallbackStore } from './jsonStore.js';

let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  DatabaseSync = null;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.VERCEL ? os.tmpdir() : path.join(__dirname, 'data');

export function createClinicalIllustrationDataUrl(label = 'Left Forearm Wound Capture') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
    <defs>
      <linearGradient id="skin" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#D9A787"/>
        <stop offset="100%" stop-color="#C48B68"/>
      </linearGradient>
    </defs>
    <rect width="320" height="240" fill="#F1F5F9"/>
    <path d="M0 155 Q95 92 210 110 L320 125 L320 240 L0 240 Z" fill="url(#skin)"/>
    <ellipse cx="168" cy="148" rx="46" ry="22" fill="#DC2626" fill-opacity="0.22"/>
    <path d="M138 148 Q168 138 198 152" stroke="#991B1B" stroke-width="5" stroke-linecap="round" fill="none"/>
    <circle cx="155" cy="146" r="3" fill="#7F1D1D"/>
    <circle cx="180" cy="148" r="2.5" fill="#7F1D1D"/>
    <rect x="12" y="12" width="176" height="24" rx="6" fill="#0F172A" fill-opacity="0.72"/>
    <text x="20" y="28" fill="#FFFFFF" font-family="monospace" font-size="11">${label}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function initDatabase(dbPath = path.join(dataDir, 'gramcare.db')) {
  const jsonFallback = () => {
    const jsonPath = dbPath.replace(/\.db$/i, '') + '.json';
    return createJsonFallbackStore(jsonPath, getInitialSeedSnapshot());
  };

  if (!DatabaseSync) {
    return jsonFallback();
  }

  let db;
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
  } catch {
    return jsonFallback();
  }

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      display_id TEXT NOT NULL,
      name TEXT NOT NULL,
      age INTEGER NOT NULL,
      sex TEXT NOT NULL,
      village TEXT NOT NULL,
      phone TEXT NOT NULL,
      worker_name TEXT NOT NULL,
      worker_phone TEXT NOT NULL,
      risk_level TEXT NOT NULL,
      chief_complaint TEXT NOT NULL,
      symptoms_json TEXT NOT NULL,
      body_part TEXT NOT NULL,
      vitals_json TEXT NOT NULL,
      extra_note TEXT NOT NULL,
      started_ago TEXT NOT NULL,
      photo_data_url TEXT NOT NULL,
      photo_size_kb INTEGER NOT NULL,
      voice_duration TEXT NOT NULL,
      voice_audio_url TEXT NOT NULL,
      voice_transcript_en TEXT NOT NULL,
      voice_transcript_hi TEXT NOT NULL,
      preferred_modality TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      conflict_json TEXT,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      vitals_summary TEXT NOT NULL,
      worker_name TEXT NOT NULL,
      risk_level TEXT NOT NULL,
      display_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      answer_text TEXT,
      audio_data_url TEXT,
      audio_duration TEXT,
      sync_status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS care_plans (
      patient_id TEXT PRIMARY KEY,
      doctor_name TEXT NOT NULL,
      instructions_chw TEXT NOT NULL,
      referral_status TEXT NOT NULL,
      audio_enabled INTEGER NOT NULL DEFAULT 1,
      hindi_script TEXT NOT NULL,
      english_script TEXT NOT NULL,
      medicines_json TEXT NOT NULL,
      adherence_json TEXT NOT NULL,
      sent_to_doctor INTEGER NOT NULL DEFAULT 1,
      doctor_replied INTEGER NOT NULL DEFAULT 0,
      next_check_label TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM patients').get();
  if (countRow.count === 0) {
    seedDatabase(db);
  }

  return db;
}

function seedDatabase(db) {
  const now = new Date().toISOString();
  const sampleWound = createClinicalIllustrationDataUrl('2G Compressed • 42 KB');

  const insertPatient = db.prepare(`
    INSERT INTO patients (
      id, display_id, name, age, sex, village, phone, worker_name, worker_phone,
      risk_level, chief_complaint, symptoms_json, body_part, vitals_json, extra_note,
      started_ago, photo_data_url, photo_size_kb, voice_duration, voice_audio_url,
      voice_transcript_en, voice_transcript_hi, preferred_modality, sync_status,
      version, conflict_json, updated_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const patients = [
    [
      'gc-4092',
      'GC-4092',
      'Ramesh Kumar',
      58,
      'M',
      'Rampur',
      '98260 11204',
      'Sunita Devi',
      '+91 98260-44112',
      'critical',
      'Strong chest pain & trouble breathing.',
      JSON.stringify(['chest_pain', 'cough_breathing']),
      'Chest + Left Arm',
      JSON.stringify({ bpSys: 164, bpDia: 98, temp: 98.8, spo2: 91, hr: 108 }),
      'Small healing scrape on forearm (no pus)',
      '45 mins ago',
      sampleWound,
      42,
      '0:18',
      '',
      'Ramesh felt sudden squeezing chest pain 45 minutes ago while walking. Sweating heavily, mild dizziness.',
      'रमेश को 45 मिनट पहले चलते समय सीने में तेज दर्द शुरू हुआ। बहुत पसीना आ रहा है और हल्का चक्कर है।',
      'voice',
      'pending',
      2,
      null,
      '2026-12-11T10:12:00.000Z',
      '2026-12-11T10:05:00.000Z',
    ],
    [
      'gc-4095',
      'GC-4095',
      'Suresh Yadav',
      44,
      'M',
      'Kishanpur',
      '98260 33109',
      'Sunita Devi',
      '+91 98260-44112',
      'critical',
      'Arm cut & fever 101.4°F. Pick which copy to keep.',
      JSON.stringify(['fever', 'wound_rash']),
      'Left Forearm',
      JSON.stringify({ bpSys: 132, bpDia: 84, temp: 101.4, spo2: 97, hr: 92 }),
      'Deep forearm cut while harvesting, warm redness spreading around edges.',
      '11 mins ago',
      sampleWound,
      38,
      '0:18',
      '',
      'Suresh got a forearm cut in the field yesterday and now has 101.4°F fever with swelling.',
      'सुरेश को कल खेत में बांह पर कट लगा था और अब 101.4°F बुखार और सूजन है।',
      'video',
      'conflict',
      3,
      JSON.stringify({
        localCopy: {
          label: 'Phone Copy (Worker Sunita • 10:18 AM)',
          vitals: { bpSys: 132, bpDia: 84, temp: 101.4, spo2: 97, hr: 92 },
          symptoms: ['fever', 'wound_rash'],
          bodyPart: 'Left Forearm',
          note: 'Deep forearm cut with warmth and spreading redness. Fever rose to 101.4°F.',
          updatedAt: 'Today 10:18 AM',
        },
        serverCopy: {
          label: 'Clinic Server Copy (PHC Sync • 10:05 AM)',
          vitals: { bpSys: 130, bpDia: 82, temp: 100.6, spo2: 98, hr: 88 },
          symptoms: ['wound_rash'],
          bodyPart: 'Left Forearm',
          note: 'Superficial arm scrape, cleaned with saline.',
          updatedAt: 'Today 10:05 AM',
        },
      }),
      '2026-12-11T10:05:00.000Z',
      '2026-12-11T09:40:00.000Z',
    ],
    [
      'gc-4088',
      'GC-4088',
      'Meena Kumari',
      29,
      'F',
      'Rampur',
      '98260 55101',
      'Rekha Verma',
      '+91 98260-44119',
      'high',
      '8 months pregnant, strong headache. Medicine plan ready.',
      JSON.stringify(['pregnancy_baby', 'fever']),
      'Head / Neck',
      JSON.stringify({ bpSys: 144, bpDia: 92, temp: 99.4, spo2: 97, hr: 94 }),
      '8 months pregnant; mild ankle swelling and afternoon headache.',
      '24 mins ago',
      '',
      0,
      '0:14',
      '',
      'Meena is 8 months pregnant with a strong headache since morning and elevated BP 144/92.',
      'मीना 8 महीने की गर्भवती हैं, सुबह से तेज सिरदर्द है और बीपी 144/92 है।',
      'async',
      'synced',
      2,
      null,
      '2026-12-11T09:50:00.000Z',
      '2026-12-11T09:30:00.000Z',
    ],
    [
      'gc-4081',
      'GC-4081',
      'Kamla Devi',
      63,
      'F',
      'Bhimpur',
      '98260 66218',
      'Meera Singh',
      '+91 98260-44125',
      'medium',
      'Persistent knee swelling & mild dizziness for 4 days.',
      JSON.stringify(['fever']),
      'Leg / Foot',
      JSON.stringify({ bpSys: 148, bpDia: 88, temp: 98.4, spo2: 96, hr: 82 }),
      'Needs joint pain check and BP medicine review.',
      '48 mins ago',
      '',
      0,
      '0:12',
      '',
      'Kamla Devi reports 4 days of knee pain and occasional dizziness on standing.',
      'कमला देवी को 4 दिनों से घुटनों में दर्द और उठने पर हल्का चक्कर आ रहा है।',
      'async',
      'synced',
      1,
      null,
      '2026-12-11T09:20:00.000Z',
      '2026-12-11T09:00:00.000Z',
    ],
    [
      'gc-4099',
      'GC-4099',
      'Asha Patel',
      6,
      'F',
      'Rampur',
      '98260 77821',
      'Sunita Devi',
      '+91 98260-44112',
      'medium',
      'Dry cough & fever 100.8°F since last night.',
      JSON.stringify(['fever', 'cough_breathing']),
      'Chest',
      JSON.stringify({ bpSys: 96, bpDia: 62, temp: 100.8, spo2: 96, hr: 112 }),
      'Alert and drinking water; child coughs mostly at night.',
      '1 hr ago',
      '',
      0,
      '0:10',
      '',
      '6-year-old Asha has fever 100.8°F and dry cough since last night.',
      '6 साल की आशा को कल रात से 100.8°F बुखार और सूखी खांसी है।',
      'async',
      'pending',
      1,
      null,
      '2026-12-11T09:10:00.000Z',
      '2026-12-11T09:00:00.000Z',
    ],
    [
      'gc-4074',
      'GC-4074',
      'Mohan Lal',
      70,
      'M',
      'Kishanpur',
      '98260 88410',
      'Sunita Devi',
      '+91 98260-44112',
      'low',
      'Routine blood pressure & sugar refill check.',
      JSON.stringify([]),
      'Head / Neck',
      JSON.stringify({ bpSys: 128, bpDia: 80, temp: 98.4, spo2: 98, hr: 76 }),
      'Taking Amlodipine 5mg regularly; feeling stable.',
      '2 hrs ago',
      '',
      0,
      '0:08',
      '',
      'Routine monthly follow-up for Mohan Lal. Vitals stable.',
      'मोहन लाल की नियमित मासिक जांच। सभी जांच सामान्य हैं।',
      'async',
      'synced',
      1,
      null,
      '2026-12-11T08:15:00.000Z',
      '2026-12-11T08:00:00.000Z',
    ],
  ];

  for (const p of patients) {
    insertPatient.run(...p);
  }

  const insertVisit = db.prepare(`
    INSERT INTO visits (id, patient_id, title, summary, vitals_summary, worker_name, risk_level, display_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const visits = [
    ['v-101', 'gc-4092', 'Chest Pain Check', 'BP 164/98, Oxygen 91% (Worker Sunita)', 'BP 164/98 • SpO2 91% • HR 108', 'Sunita Devi', 'critical', 'Today 10:12', '2026-12-11T10:12:00.000Z'],
    ['v-102', 'gc-4092', 'BP Medicine Refill', 'Amlodipine 5mg continued (Rampur Clinic)', 'BP 146/90 • HR 84', 'Sunita Devi', 'medium', '14 Nov 2026', '2026-11-14T10:00:00.000Z'],
    ['v-103', 'gc-4092', 'Routine Checkup', 'BP 142/88, Sugar 118 mg/dL', 'BP 142/88 • Sugar 118', 'Sunita Devi', 'low', '02 Oct 2026', '2026-10-02T09:30:00.000Z'],
    ['v-201', 'gc-4088', 'Maternal Headache & BP Review', '8 months pregnant; BP 144/92 • Doctor replied with plan', 'BP 144/92 • Temp 99.4°F', 'Rekha Verma', 'high', 'Today 09:50', '2026-12-11T09:50:00.000Z'],
    ['v-202', 'gc-4088', 'ANC Month 7 Checkup', 'Hemoglobin 10.8 g/dL, Iron & Calcium given', 'BP 126/80 • SpO2 98%', 'Rekha Verma', 'low', '18 Nov 2026', '2026-11-18T11:00:00.000Z'],
    ['v-203', 'gc-4088', 'ANC Month 6 Checkup', 'Normal fetal movements, TT booster given', 'BP 120/78 • HR 84', 'Rekha Verma', 'low', '15 Oct 2026', '2026-10-15T10:20:00.000Z'],
    ['v-301', 'gc-4095', 'Forearm Wound & Fever Intake', 'Deep cut on left forearm, fever 101.4°F', 'BP 132/84 • Temp 101.4°F', 'Sunita Devi', 'critical', 'Today 10:05', '2026-12-11T10:05:00.000Z'],
  ];
  for (const v of visits) insertVisit.run(...v);

  const insertMessage = db.prepare(`
    INSERT INTO messages (id, patient_id, sender_role, sender_name, kind, text, answer_text, audio_data_url, audio_duration, sync_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const messages = [
    ['m-1', 'gc-4092', 'doctor', 'Dr. Ananya Verma', 'qa', 'Did chest pain start while working? Any sweating?', 'Yes, sweating • Started 45m ago', null, null, 'synced', '2026-12-11T10:12:00.000Z'],
    ['m-2', 'gc-4092', 'chw', 'Sunita Devi', 'voice', 'Hindi voice note attached with patient symptoms', null, '', '0:18', 'synced', '2026-12-11T10:13:00.000Z'],
    ['m-3', 'gc-4088', 'doctor', 'Dr. Ananya Verma', 'text', 'Please check Meena BP again this evening and start the ORS + pill plan right away.', null, null, null, 'synced', '2026-12-11T09:55:00.000Z'],
  ];
  for (const m of messages) insertMessage.run(...m);

  const insertCarePlan = db.prepare(`
    INSERT INTO care_plans (
      patient_id, doctor_name, instructions_chw, referral_status, audio_enabled,
      hindi_script, english_script, medicines_json, adherence_json,
      sent_to_doctor, doctor_replied, next_check_label, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const carePlans = [
    [
      'gc-4092',
      'Dr. Ananya Verma',
      'Give chewable Aspirin 325mg right away. Keep patient seated; call 108 ambulance to District Hospital immediately.',
      'Send to District Hospital Now',
      1,
      'रमेश जी, अभी एक एस्पिरिन गोली चबाकर खाएं। बैठकर आराम करें और 108 एम्बुलेंस से जिला अस्पताल जाएं।',
      'Ramesh, chew 1 Aspirin 325mg tablet right now. Stay seated and go to District Hospital via 108 ambulance immediately.',
      JSON.stringify([
        { id: 'med-asp', name: 'Aspirin 325mg (Chewable)', note: 'Give 1 pill right away', morning: 1, afternoon: 0, night: 0, slot: 'Morning (7:00 AM)', badge: '1 Pill' },
      ]),
      JSON.stringify({}),
      1,
      0,
      'Immediate Referral',
      now,
    ],
    [
      'gc-4088',
      'Dr. Ananya Verma',
      'Monitor BP every 6 hours. Ensure Meena rests on her left side and drinks ORS slowly.',
      'Check Again in 3 Days',
      1,
      'मीना कुमारी जी, सुबह नाश्ते के बाद 1 गोली खाएं। दोपहर में साफ पानी में 1 ओआरएस घोलकर धीरे-धीरे पिएं। रात को सोने से पहले 1 गोली पानी के साथ लें। तेज बुखार, तेज सिरदर्द या सांस लेने में दिक्कत हो तो तुरंत क्लिनिक आएं।',
      'Meena Kumari, take 1 pill after morning food at 7:00 AM. Mix 1 ORS packet in clean water at 1:00 PM and drink slowly. Take 1 pill with water at 8:00 PM before sleeping. Come back fast if you get high fever over 102°F, strong headache, or trouble breathing.',
      JSON.stringify([
        { id: 'med-m1', name: 'Methyldopa 250mg', note: 'Take 1 pill after morning food.', morning: 1, afternoon: 0, night: 0, slot: 'Morning (7:00 AM)', badge: '1 Pill' },
        { id: 'med-ors', name: 'ORS Hydration Packet', note: 'Mix 1 ORS packet in clean water and drink slowly.', morning: 0, afternoon: 1, night: 0, slot: 'Afternoon (1:00 PM)', badge: '1 Packet' },
        { id: 'med-m2', name: 'Iron & Folic Acid + BP Dose', note: 'Take 1 pill with water before sleeping.', morning: 0, afternoon: 0, night: 1, slot: 'Evening (8:00 PM)', badge: '1 Pill' },
      ]),
      JSON.stringify({ 'med-m1': true }),
      1,
      1,
      'Next Check: 3 Days',
      now,
    ],
    [
      'gc-4081',
      'Dr. Ananya Verma',
      'Continue Paracetamol as needed and check BP on next village round.',
      'Check Again in 3 Days',
      1,
      'कमला देवी जी, सुबह और रात को भोजन के बाद 1 गोली लें और घुटनों को आराम दें।',
      'Kamla Devi, take 1 pill after morning and evening meals and rest your knees.',
      JSON.stringify([
        { id: 'med-k1', name: 'Paracetamol 500mg', note: 'Take 1 pill after food if pain persists.', morning: 1, afternoon: 0, night: 1, slot: 'Morning (7:00 AM)', badge: '1 Pill' },
      ]),
      JSON.stringify({}),
      1,
      1,
      'Next Check: 3 Days',
      now,
    ],
  ];

  for (const cp of carePlans) insertCarePlan.run(...cp);
}

function getInitialSeedSnapshot() {
  const sampleWound = createClinicalIllustrationDataUrl('2G Compressed • 42 KB');
  const now = new Date().toISOString();
  return {
    patients: [
      {
        id: 'gc-4092',
        displayId: 'GC-4092',
        name: 'Ramesh Kumar',
        age: 58,
        sex: 'M',
        village: 'Rampur',
        phone: '98260 11204',
        workerName: 'Sunita Devi',
        workerPhone: '+91 98260-44112',
        riskLevel: 'critical',
        chiefComplaint: 'Strong chest pain & trouble breathing.',
        symptoms: ['chest_pain', 'cough_breathing'],
        bodyPart: 'Chest + Left Arm',
        vitals: { bpSys: 164, bpDia: 98, temp: 98.8, spo2: 91, hr: 108 },
        extraNote: 'Small healing scrape on forearm (no pus)',
        startedAgo: '45 mins ago',
        photoDataUrl: sampleWound,
        photoSizeKb: 42,
        voiceDuration: '0:18',
        voiceAudioUrl: '',
        voiceTranscriptEn:
          'Ramesh felt sudden squeezing chest pain 45 minutes ago while walking. Sweating heavily, mild dizziness.',
        voiceTranscriptHi:
          'रमेश को 45 मिनट पहले चलते समय सीने में तेज दर्द शुरू हुआ। बहुत पसीना आ रहा है और हल्का चक्कर है।',
        preferredModality: 'voice',
        syncStatus: 'pending',
        version: 2,
        conflictCopy: null,
        updatedAt: '2026-12-11T10:12:00.000Z',
        createdAt: '2026-12-11T10:05:00.000Z',
      },
      {
        id: 'gc-4095',
        displayId: 'GC-4095',
        name: 'Suresh Yadav',
        age: 44,
        sex: 'M',
        village: 'Kishanpur',
        phone: '98260 33109',
        workerName: 'Sunita Devi',
        workerPhone: '+91 98260-44112',
        riskLevel: 'critical',
        chiefComplaint: 'Arm cut & fever 101.4°F. Pick which copy to keep.',
        symptoms: ['fever', 'wound_rash'],
        bodyPart: 'Left Forearm',
        vitals: { bpSys: 132, bpDia: 84, temp: 101.4, spo2: 97, hr: 92 },
        extraNote: 'Deep forearm cut while harvesting, warm redness spreading around edges.',
        startedAgo: '11 mins ago',
        photoDataUrl: sampleWound,
        photoSizeKb: 38,
        voiceDuration: '0:18',
        voiceAudioUrl: '',
        voiceTranscriptEn:
          'Suresh got a forearm cut in the field yesterday and now has 101.4°F fever with swelling.',
        voiceTranscriptHi:
          'सुरेश को कल खेत में बांह पर कट लगा था और अब 101.4°F बुखार और सूजन है।',
        preferredModality: 'video',
        syncStatus: 'conflict',
        version: 3,
        conflictCopy: {
          localCopy: {
            label: 'Phone Copy (Worker Sunita • 10:18 AM)',
            vitals: { bpSys: 132, bpDia: 84, temp: 101.4, spo2: 97, hr: 92 },
            symptoms: ['fever', 'wound_rash'],
            bodyPart: 'Left Forearm',
            note: 'Deep forearm cut with warmth and spreading redness. Fever rose to 101.4°F.',
            updatedAt: 'Today 10:18 AM',
          },
          serverCopy: {
            label: 'Clinic Server Copy (PHC Sync • 10:05 AM)',
            vitals: { bpSys: 130, bpDia: 82, temp: 100.6, spo2: 98, hr: 88 },
            symptoms: ['wound_rash'],
            bodyPart: 'Left Forearm',
            note: 'Superficial arm scrape, cleaned with saline.',
            updatedAt: 'Today 10:05 AM',
          },
        },
        updatedAt: '2026-12-11T10:05:00.000Z',
        createdAt: '2026-12-11T09:40:00.000Z',
      },
      {
        id: 'gc-4088',
        displayId: 'GC-4088',
        name: 'Meena Kumari',
        age: 29,
        sex: 'F',
        village: 'Rampur',
        phone: '98260 55101',
        workerName: 'Rekha Verma',
        workerPhone: '+91 98260-44119',
        riskLevel: 'high',
        chiefComplaint: '8 months pregnant, strong headache. Medicine plan ready.',
        symptoms: ['pregnancy_baby', 'fever'],
        bodyPart: 'Head / Neck',
        vitals: { bpSys: 144, bpDia: 92, temp: 99.4, spo2: 97, hr: 94 },
        extraNote: '8 months pregnant; mild ankle swelling and afternoon headache.',
        startedAgo: '24 mins ago',
        photoDataUrl: '',
        photoSizeKb: 0,
        voiceDuration: '0:14',
        voiceAudioUrl: '',
        voiceTranscriptEn:
          'Meena is 8 months pregnant with a strong headache since morning and elevated BP 144/92.',
        voiceTranscriptHi:
          'मीना 8 महीने की गर्भवती हैं, सुबह से तेज सिरदर्द है और बीपी 144/92 है।',
        preferredModality: 'async',
        syncStatus: 'synced',
        version: 2,
        conflictCopy: null,
        updatedAt: '2026-12-11T09:50:00.000Z',
        createdAt: '2026-12-11T09:30:00.000Z',
      },
    ],
    visits: [
      {
        id: 'v-101',
        patientId: 'gc-4092',
        title: 'Chest Pain Check',
        summary: 'BP 164/98, Oxygen 91% (Worker Sunita)',
        vitalsSummary: 'BP 164/98 • SpO2 91% • HR 108',
        workerName: 'Sunita Devi',
        riskLevel: 'critical',
        displayDate: 'Today 10:12',
        createdAt: '2026-12-11T10:12:00.000Z',
      },
    ],
    messages: [
      {
        id: 'm-1',
        patientId: 'gc-4092',
        senderRole: 'doctor',
        senderName: 'Dr. Ananya Verma',
        kind: 'qa',
        text: 'Did chest pain start while working? Any sweating?',
        answerText: 'Yes, sweating • Started 45m ago',
        syncStatus: 'synced',
        createdAt: '2026-12-11T10:12:00.000Z',
      },
    ],
    carePlans: [
      {
        patientId: 'gc-4088',
        doctorName: 'Dr. Ananya Verma',
        instructionsChw: 'Monitor BP every 6 hours. Ensure Meena rests on her left side and drinks ORS slowly.',
        referralStatus: 'Check Again in 3 Days',
        audioEnabled: true,
        hindiScript:
          'मीना कुमारी जी, सुबह नाश्ते के बाद 1 गोली खाएं। दोपहर में साफ पानी में 1 ओआरएस घोलकर धीरे-धीरे पिएं। रात को सोने से पहले 1 गोली पानी के साथ लें।',
        englishScript:
          'Meena Kumari, take 1 pill after morning food at 7:00 AM. Mix 1 ORS packet in clean water at 1:00 PM and drink slowly. Take 1 pill with water at 8:00 PM before sleeping.',
        medicines: [
          {
            id: 'med-m1',
            name: 'Methyldopa 250mg',
            note: 'Take 1 pill after morning food.',
            morning: 1,
            afternoon: 0,
            night: 0,
            slot: 'Morning (7:00 AM)',
            badge: '1 Pill',
          },
          {
            id: 'med-ors',
            name: 'ORS Hydration Packet',
            note: 'Mix 1 ORS packet in clean water and drink slowly.',
            morning: 0,
            afternoon: 1,
            night: 0,
            slot: 'Afternoon (1:00 PM)',
            badge: '1 Packet',
          },
          {
            id: 'med-m2',
            name: 'Iron & Folic Acid + BP Dose',
            note: 'Take 1 pill with water before sleeping.',
            morning: 0,
            afternoon: 0,
            night: 1,
            slot: 'Evening (8:00 PM)',
            badge: '1 Pill',
          },
        ],
        adherence: { 'med-m1': true },
        sentToDoctor: true,
        doctorReplied: true,
        nextCheckLabel: 'Next Check: 3 Days',
        updatedAt: now,
      },
    ],
  };
}

export function hydrateDatabase(db) {
  if (db.isJsonFallback) {
    return db.hydrate();
  }
  const patientsRows = db.prepare('SELECT * FROM patients ORDER BY updated_at DESC').all();
  const visitsRows = db.prepare('SELECT * FROM visits ORDER BY created_at DESC').all();
  const messagesRows = db.prepare('SELECT * FROM messages ORDER BY created_at ASC').all();
  const carePlanRows = db.prepare('SELECT * FROM care_plans').all();

  const patients = patientsRows.map((r) => ({
    id: r.id,
    displayId: r.display_id,
    name: r.name,
    age: r.age,
    sex: r.sex,
    village: r.village,
    phone: r.phone,
    workerName: r.worker_name,
    workerPhone: r.worker_phone,
    riskLevel: r.risk_level,
    chiefComplaint: r.chief_complaint,
    symptoms: JSON.parse(r.symptoms_json || '[]'),
    bodyPart: r.body_part,
    vitals: JSON.parse(r.vitals_json || '{}'),
    extraNote: r.extra_note,
    startedAgo: r.started_ago,
    photoDataUrl: r.photo_data_url,
    photoSizeKb: r.photo_size_kb,
    voiceDuration: r.voice_duration,
    voiceAudioUrl: r.voice_audio_url,
    voiceTranscriptEn: r.voice_transcript_en,
    voiceTranscriptHi: r.voice_transcript_hi,
    preferredModality: r.preferred_modality,
    syncStatus: r.sync_status,
    version: r.version,
    conflictCopy: r.conflict_json ? JSON.parse(r.conflict_json) : null,
    updatedAt: r.updated_at,
    createdAt: r.created_at,
  }));

  const visits = visitsRows.map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    title: r.title,
    summary: r.summary,
    vitalsSummary: r.vitals_summary,
    workerName: r.worker_name,
    riskLevel: r.risk_level,
    displayDate: r.display_date,
    createdAt: r.created_at,
  }));

  const messages = messagesRows.map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    senderRole: r.sender_role,
    senderName: r.sender_name,
    kind: r.kind,
    text: r.text,
    answerText: r.answer_text || undefined,
    audioDataUrl: r.audio_data_url || undefined,
    audioDuration: r.audio_duration || undefined,
    syncStatus: r.sync_status,
    createdAt: r.created_at,
  }));

  const carePlans = carePlanRows.map((r) => ({
    patientId: r.patient_id,
    doctorName: r.doctor_name,
    instructionsChw: r.instructions_chw,
    referralStatus: r.referral_status,
    audioEnabled: Boolean(r.audio_enabled),
    hindiScript: r.hindi_script,
    englishScript: r.english_script,
    medicines: JSON.parse(r.medicines_json || '[]'),
    adherence: JSON.parse(r.adherence_json || '{}'),
    sentToDoctor: Boolean(r.sent_to_doctor),
    doctorReplied: Boolean(r.doctor_replied),
    nextCheckLabel: r.next_check_label,
    updatedAt: r.updated_at,
  }));

  return { patients, visits, messages, carePlans };
}
