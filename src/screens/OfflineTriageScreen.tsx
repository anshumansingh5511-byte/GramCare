import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '../components/BottomNav';
import { GlobalHeader } from '../components/GlobalHeader';
import { useGramCare } from '../context/GramCareContext';
import { speakClinicalText, startAudioRecorder } from '../lib/audio';
import {
  buildChiefComplaint,
  computeClinicalRisk,
  computeGzipByteLength,
} from '../lib/clinical';
import { BODY_PARTS, SYMPTOM_META, t } from '../lib/i18n';
import { compressImageFile, createSampleWoundCaptureDataUrl } from '../lib/media';
import type { SymptomId, Vitals } from '../types/gramcare';

interface OfflineTriageScreenProps {
  mode: 'new' | 'edit';
  patientId?: string;
  scope?: 'worker' | 'patient';
}

export const OfflineTriageScreen: React.FC<OfflineTriageScreenProps> = ({
  mode,
  patientId,
  scope = 'worker',
}) => {
  const { snapshot, session, submitTriage, setRoute } = useGramCare();
  const lang = session.lang;
  const isPatientScope = scope === 'patient';

  const targetPatient = useMemo(
    () =>
      isPatientScope
        ? snapshot.patients.find((p) => p.id === session.patientId) || snapshot.patients[0]
        : mode === 'edit'
          ? snapshot.patients.find((p) => p.id === (patientId || session.selectedPatientId))
          : undefined,
    [isPatientScope, mode, patientId, session.patientId, session.selectedPatientId, snapshot.patients],
  );

  const [step, setStep] = useState<1 | 2 | 3>(
    isPatientScope || (mode === 'edit' && targetPatient) ? 2 : 1,
  );
  const [name, setName] = useState(targetPatient?.name || '');
  const [age, setAge] = useState(String(targetPatient?.age || 35));
  const [sex, setSex] = useState<'M' | 'F' | 'O'>(targetPatient?.sex || 'F');
  const [village, setVillage] = useState(targetPatient?.village || 'Rampur');
  const [phone, setPhone] = useState(targetPatient?.phone || '');

  const [symptoms, setSymptoms] = useState<SymptomId[]>(
    targetPatient?.symptoms || ['fever'],
  );
  const [bodyPart, setBodyPart] = useState(targetPatient?.bodyPart || 'Left Forearm');
  const [vitals, setVitals] = useState<Vitals>(
    targetPatient?.vitals || { bpSys: 124, bpDia: 82, temp: 100.4, spo2: 97, hr: 88 },
  );
  const [extraNote, setExtraNote] = useState(targetPatient?.extraNote || '');

  const [photoDataUrl, setPhotoDataUrl] = useState(targetPatient?.photoDataUrl || '');
  const [photoSizeKb, setPhotoSizeKb] = useState(targetPatient?.photoSizeKb || 0);
  const [photoStatus, setPhotoStatus] = useState('');

  const [voiceDuration, setVoiceDuration] = useState(targetPatient?.voiceDuration || '0:18');
  const [voiceAudioUrl, setVoiceAudioUrl] = useState(targetPatient?.voiceAudioUrl || '');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);

  const [estimatedGzip, setEstimatedGzip] = useState(400);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [savedPatientId, setSavedPatientId] = useState<string | null>(null);

  const recorderRef = useRef<{ stop: () => Promise<{ audioUrl: string; duration: string }> } | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if ((isPatientScope || mode === 'edit') && targetPatient) {
      setName(targetPatient.name);
      setAge(String(targetPatient.age));
      setSex(targetPatient.sex);
      setVillage(targetPatient.village);
      setPhone(targetPatient.phone);
      setSymptoms(targetPatient.symptoms);
      setBodyPart(targetPatient.bodyPart);
      setVitals(targetPatient.vitals);
      setExtraNote(targetPatient.extraNote);
      setPhotoDataUrl(targetPatient.photoDataUrl);
      setPhotoSizeKb(targetPatient.photoSizeKb);
      setVoiceDuration(targetPatient.voiceDuration);
      setVoiceAudioUrl(targetPatient.voiceAudioUrl);
      setSaveFeedback(null);
      setSavedPatientId(null);
      setStep(2);
    } else if (!isPatientScope && mode === 'new') {
      setName('');
      setAge('35');
      setSex('F');
      setVillage('Rampur');
      setPhone('');
      setSymptoms(['fever']);
      setBodyPart('Head / Neck');
      setVitals({ bpSys: 124, bpDia: 82, temp: 100.4, spo2: 97, hr: 88 });
      setExtraNote('');
      setPhotoDataUrl('');
      setPhotoSizeKb(0);
      setVoiceDuration('0:00');
      setVoiceAudioUrl('');
      setSaveFeedback(null);
      setSavedPatientId(null);
      setStep(1);
    }
  }, [isPatientScope, mode, targetPatient]);

  useEffect(() => {
    void computeGzipByteLength({
      name,
      age,
      village,
      symptoms,
      bodyPart,
      vitals,
      extraNote,
    }).then(setEstimatedGzip);
  }, [age, bodyPart, extraNote, name, symptoms, village, vitals]);

  const duplicateMatch = useMemo(() => {
    if (mode === 'edit' || !name.trim()) return null;
    const n = name.trim().toLowerCase();
    return snapshot.patients.find(
      (p) => p.name.toLowerCase() === n && p.village.toLowerCase() === village.trim().toLowerCase(),
    );
  }, [mode, name, snapshot.patients, village]);

  const computedRisk = computeClinicalRisk(symptoms, vitals);

  const toggleSymptom = (id: SymptomId) => {
    setSymptoms((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
    setSaveFeedback(null);
  };

  const adjustVital = (field: keyof Vitals, delta: number, min: number, max: number) => {
    setVitals((prev) => {
      const raw = prev[field] + delta;
      const clamped = Math.max(min, Math.min(max, raw));
      const fixed = field === 'temp' ? Number(clamped.toFixed(1)) : Math.round(clamped);
      return { ...prev, [field]: fixed };
    });
    setSaveFeedback(null);
  };

  const handleToggleRecord = async () => {
    if (!isRecording) {
      setIsRecording(true);
      setRecordSeconds(0);
      const ctrl = await startAudioRecorder();
      recorderRef.current = ctrl;
      recTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } else {
      setIsRecording(false);
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      const result = await recorderRef.current?.stop();
      if (result) {
        setVoiceAudioUrl(result.audioUrl);
        setVoiceDuration(result.duration);
      }
      recorderRef.current = null;
    }
  };

  const handlePlayVoice = () => {
    if (voiceAudioUrl) {
      const audio = new Audio(voiceAudioUrl);
      setIsPlayingVoice(true);
      audio.onended = () => setIsPlayingVoice(false);
      void audio.play().catch(() => setIsPlayingVoice(false));
      return;
    }
    setIsPlayingVoice(true);
    const summary =
      extraNote.trim() ||
      buildChiefComplaint(symptoms, vitals, `Pain in ${bodyPart}`);
    speakClinicalText(
      summary,
      lang,
      () => undefined,
      () => setIsPlayingVoice(false),
    );
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed.dataUrl);
      setPhotoSizeKb(compressed.sizeKb);
      setPhotoStatus(`Compressed to ${compressed.sizeKb} KB for 2G`);
    } catch {
      setPhotoStatus('Could not read photo file');
    }
  };

  const handleUseSamplePhoto = () => {
    const sample = createSampleWoundCaptureDataUrl();
    setPhotoDataUrl(sample.dataUrl);
    setPhotoSizeKb(sample.sizeKb);
    setPhotoStatus(`Compressed clinical capture (${sample.sizeKb} KB)`);
  };

  const handleSaveTriage = async () => {
    const complaint = buildChiefComplaint(symptoms, vitals, extraNote);
    const res = await submitTriage({
      patientId: targetPatient?.id,
      name: name.trim() || 'New Patient',
      age: Number(age) || 35,
      sex,
      village: village.trim() || 'Rampur',
      phone: phone.trim() || '98260 00000',
      symptoms,
      bodyPart,
      vitals,
      extraNote,
      photoDataUrl,
      photoSizeKb,
      voiceDuration,
      voiceAudioUrl,
      voiceTranscriptEn: extraNote.trim() || complaint,
      voiceTranscriptHi: extraNote.trim() || complaint,
    });
    setSavedPatientId(res.patientId);
    setSaveFeedback(
      res.synced
        ? `Synced to Specialist Hub (${res.gzipBytes}B GZIP) ✓`
        : `Queued Offline (${res.gzipBytes}B GZIP) ✓`,
    );
  };

  const stepLabel =
    step === 1
      ? 'Step 1 of 3 • Patient Identity'
      : step === 2
        ? 'Step 2 of 3 • Basic Health Info'
        : 'Step 3 of 3 • Review & Queue';

  return (
    <div className="min-h-screen max-w-[430px] mx-auto bg-surface flex flex-col">
      <GlobalHeader
        readAloudSummary={`Guided triage for ${name || 'new patient'}. ${buildChiefComplaint(symptoms, vitals, extraNote)}`}
      />

      <main className="flex-1 px-page-margin pt-gutter-lg pb-24 flex flex-col gap-gutter-lg">
        {/* TOP STEP PROGRESS BAR + GUARDRAIL */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h1 className="font-headline text-headline-md text-on-surface">
              {name.trim() ? `${name}, ${age || '35'}${sex}` : 'New Patient Triage'}
            </h1>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                computedRisk === 'critical' ? 'text-critical' : 'text-primary'
              }`}
            >
              {computedRisk === 'critical' ? 'URGENT FLAG' : t(lang, 'savedOnPhone')}
            </span>
          </div>
          <p className="font-label text-label-sm text-on-surface-muted">
            {isPatientScope
              ? step === 3
                ? 'Step 2 of 2 • Review & Send'
                : 'Step 1 of 2 • Update Your Symptoms'
              : stepLabel}
          </p>
          <div className={`grid ${isPatientScope ? 'grid-cols-2' : 'grid-cols-3'} gap-gutter-xs`} aria-label={stepLabel}>
            {(isPatientScope ? [2, 3] : [1, 2, 3]).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setStep(n as 1 | 2 | 3)}
                aria-label={`Go to step ${n}`}
                className={`h-3 rounded-full transition-colors duration-state-change ${
                  step >= n ? 'bg-primary' : 'bg-surface-muted'
                }`}
              />
            ))}
          </div>
          <div className={`grid ${isPatientScope ? 'grid-cols-2' : 'grid-cols-3'} gap-gutter-xs pt-gutter-xs`}>
            {(isPatientScope
              ? ([
                  { id: 2, label: '1. Symptoms & Checks' },
                  { id: 3, label: '2. Review & Send' },
                ] as const)
              : ([
                  { id: 1, label: '1. Identity' },
                  { id: 2, label: '2. Vitals' },
                  { id: 3, label: '3. Save' },
                ] as const)
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStep(tab.id)}
                className={`min-h-[40px] rounded-sm font-label text-label-sm ${
                  step === tab.id
                    ? 'bg-primary-container text-on-primary-container border border-primary'
                    : 'bg-surface-muted text-on-surface-muted'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {/* STEP 1: PATIENT IDENTITY */}
        {step === 1 && (
          <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-on-surface">
              Patient Identity &amp; Duplicate Check
            </h2>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface">Full Name *</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sunita Devi"
                className="min-h-[48px] px-gutter-md rounded-md border border-outline bg-surface font-body text-body-lg focus:border-primary focus:ring-primary"
              />
            </label>

            {duplicateMatch && (
              <div className="p-gutter-sm rounded-sm bg-warning-container text-on-warning-container border border-warning flex flex-col gap-gutter-xs">
                <p className="font-label text-label-sm">
                  Possible duplicate found in IndexedDB: {duplicateMatch.name} ({duplicateMatch.village})
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('worker-triage', duplicateMatch.id)}
                  className="min-h-[40px] px-gutter-sm rounded-sm bg-warning text-on-warning font-label text-label-sm self-start"
                >
                  Open Existing Record Instead
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface">Age (Years)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="min-h-[48px] px-gutter-md rounded-md border border-outline bg-surface font-mono text-mono-md tabular-nums"
                />
              </label>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface">Sex</span>
                <div className="grid grid-cols-3 gap-gutter-xs">
                  {(['F', 'M', 'O'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSex(s)}
                      className={`min-h-[48px] rounded-md font-label text-label-lg ${
                        sex === s
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-muted text-on-surface border border-outline-variant'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface">Village</span>
              <input
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                placeholder="Rampur / Kishanpur / Bhimpur"
                className="min-h-[48px] px-gutter-md rounded-md border border-outline bg-surface font-body text-body-md"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface">Family Mobile Number</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98260 00000"
                className="min-h-[48px] px-gutter-md rounded-md border border-outline bg-surface font-mono text-mono-md tabular-nums"
              />
            </label>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[52px] w-full rounded-md bg-primary text-on-primary font-label text-label-lg flex items-center justify-center gap-gutter-sm"
            >
              <span>Next: Symptoms &amp; Vitals</span>
              <span className="material-symbols-outlined">arrow_forward</span>
            </button>
          </section>
        )}

        {/* STEP 2: SYMPTOMS, BODY MAP, VITALS, VOICE & PHOTO */}
        {step === 2 && (
          <>
            {computedRisk === 'critical' && (
              <div
                role="alert"
                className="bg-critical-container border border-critical rounded-md p-gutter-md flex items-start gap-gutter-sm text-on-critical-container"
              >
                <span className="material-symbols-outlined shrink-0">emergency</span>
                <div>
                  <p className="font-title text-title-md">Urgent Red-Flag Detected</p>
                  <p className="font-body text-body-md">
                    Patient will be placed at the top of the Urgent queue &amp; flagged for immediate Doctor call.
                  </p>
                </div>
              </div>
            )}

            {/* TAP-FIRST VISUAL SYMPTOM CARDS */}
            <section className="flex flex-col gap-gutter-sm">
              <h2 className="font-headline text-headline-md text-on-surface">
                {t(lang, 'whatIsWrong')}
              </h2>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {(Object.keys(SYMPTOM_META) as SymptomId[]).map((sid) => {
                  const meta = SYMPTOM_META[sid];
                  const active = symptoms.includes(sid);
                  return (
                    <button
                      key={sid}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSymptom(sid)}
                      className={`rounded-md p-gutter-md flex items-center justify-center text-center transition-colors duration-state-change ${
                        meta.urgent
                          ? 'col-span-2 min-h-[64px] flex-row gap-gutter-sm'
                          : 'min-h-[88px] flex-col gap-gutter-xs'
                      } ${
                        active
                          ? meta.urgent
                            ? 'bg-critical-container text-on-critical-container border border-critical'
                            : 'bg-primary-container text-on-primary-container border border-primary'
                          : 'bg-surface-card text-on-surface-card border border-outline-variant'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined ${
                          meta.urgent ? 'text-headline-md text-critical' : 'text-headline-lg text-primary'
                        }`}
                        aria-hidden="true"
                      >
                        {meta.icon}
                      </span>
                      <span className="font-label text-label-lg">
                        {lang === 'hi' ? meta.hi : meta.en}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* INTERACTIVE BODY-PART SELECTOR */}
            <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">
                  {t(lang, 'whereDoesItHurt')}
                </h2>
                <span className="font-mono text-mono-sm text-primary">Selected: {bodyPart}</span>
              </div>
              <div className="flex flex-wrap gap-gutter-sm">
                {BODY_PARTS.map((bp) => {
                  const active = bodyPart === bp.id;
                  return (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => setBodyPart(bp.id)}
                      className={`min-h-[48px] px-gutter-md rounded-full font-label text-label-sm ${
                        active
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-muted text-on-surface border border-outline-variant'
                      }`}
                    >
                      {lang === 'hi' ? bp.hi : bp.en}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* SINGLE-ENTRY VITALS STRIP WITH NUMERIC STEPPERS */}
            <section className="flex flex-col gap-gutter-sm">
              <h2 className="font-headline text-headline-md text-on-surface">
                {t(lang, 'healthChecks')}
              </h2>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {/* BP */}
                <div className="bg-surface-card border border-outline-variant rounded-md p-gutter-sm flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-sm text-on-surface-muted">Blood Pressure</span>
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => adjustVital('bpSys', -2, 70, 220)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Decrease systolic BP"
                    >
                      −
                    </button>
                    <span
                      className={`font-mono text-mono-sm tabular-nums ${
                        vitals.bpSys >= 160 ? 'text-critical' : 'text-on-surface'
                      }`}
                    >
                      {vitals.bpSys}/{vitals.bpDia}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustVital('bpSys', 2, 70, 220)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Increase systolic BP"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Temp */}
                <div className="bg-surface-card border border-outline-variant rounded-md p-gutter-sm flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-sm text-on-surface-muted">Body Heat (°F)</span>
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => adjustVital('temp', -0.2, 95, 106)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Decrease temperature"
                    >
                      −
                    </button>
                    <span
                      className={`font-mono text-mono-md tabular-nums ${
                        vitals.temp >= 100.4 ? 'text-on-high-container' : 'text-on-surface'
                      }`}
                    >
                      {vitals.temp.toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustVital('temp', 0.2, 95, 106)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Increase temperature"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* SpO2 */}
                <div className="bg-surface-card border border-outline-variant rounded-md p-gutter-sm flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-sm text-on-surface-muted">Oxygen (%)</span>
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => adjustVital('spo2', -1, 70, 100)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Decrease SpO2"
                    >
                      −
                    </button>
                    <span
                      className={`font-mono text-mono-md tabular-nums ${
                        vitals.spo2 < 92 ? 'text-critical' : 'text-on-surface'
                      }`}
                    >
                      {vitals.spo2}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustVital('spo2', 1, 70, 100)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Increase SpO2"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Pulse */}
                <div className="bg-surface-card border border-outline-variant rounded-md p-gutter-sm flex flex-col gap-gutter-sm">
                  <span className="font-label text-label-sm text-on-surface-muted">Heart Rate</span>
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => adjustVital('hr', -2, 40, 180)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Decrease pulse"
                    >
                      −
                    </button>
                    <span className="font-mono text-mono-md tabular-nums text-on-surface">
                      {vitals.hr}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustVital('hr', 2, 40, 180)}
                      className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant font-headline text-headline-md"
                      aria-label="Increase pulse"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* 1-TAP LOCAL-LANGUAGE VOICE NOTE RECORDER BAR */}
            <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">
                  {t(lang, 'recordVoice')}
                </h2>
                <span className="font-mono text-mono-sm text-primary tabular-nums">
                  {isRecording
                    ? `REC 0:${String(recordSeconds).padStart(2, '0')}`
                    : `${voiceDuration} • Ready`}
                </span>
              </div>
              <div className="flex items-center gap-gutter-md">
                <button
                  type="button"
                  onClick={() => void handleToggleRecord()}
                  className={`inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-full shrink-0 ${
                    isRecording ? 'bg-critical text-on-critical' : 'bg-primary text-on-primary'
                  }`}
                  aria-label={isRecording ? 'Stop recording' : 'Record Hindi voice note'}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {isRecording ? 'stop' : 'mic'}
                  </span>
                </button>

                <div className="flex-1 flex items-center gap-gutter-xs h-10 px-gutter-sm rounded-sm bg-surface-muted" aria-hidden="true">
                  {[3, 6, 4, 7, 5, 8, 4, 6, 3, 5, 4, 3].map((h, i) => (
                    <span
                      key={i}
                      className={`w-1 rounded-full ${
                        isRecording || isPlayingVoice || i < 10 ? 'bg-primary' : 'bg-outline'
                      }`}
                      style={{ height: `${h * 4}px` }}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handlePlayVoice}
                  className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface border border-outline-variant shrink-0"
                  aria-label="Play recorded voice note"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {isPlayingVoice ? 'graphic_eq' : 'play_arrow'}
                  </span>
                </button>
              </div>
              <textarea
                rows={2}
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder="Optional note (e.g. redness on forearm, duration 2 days)..."
                className="w-full rounded-md border border-outline bg-surface p-gutter-sm font-body text-body-md focus:border-primary focus:ring-primary"
              />
            </section>

            {/* SMART PHOTO CAPTURE BOX */}
            <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-on-surface">
                  {t(lang, 'photoOfProblem')}
                </h2>
                <div className="flex items-center gap-gutter-xs">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handlePhotoChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md rounded-md bg-surface-muted text-primary font-label text-label-sm"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      photo_camera
                    </span>
                    <span>{photoDataUrl ? 'Take Again' : t(lang, 'takeAgain')}</span>
                  </button>
                </div>
              </div>

              {photoDataUrl ? (
                <div className="flex items-center gap-gutter-md">
                  <img
                    src={photoDataUrl}
                    alt="Compressed clinical capture"
                    className="w-20 h-20 object-cover rounded-sm border border-outline-variant shrink-0"
                  />
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container border border-success">
                      <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                        compress
                      </span>
                      <span className="font-label text-label-sm">
                        Photo Ready ({photoSizeKb || 36} KB)
                      </span>
                    </span>
                    <p className="font-body text-body-md text-on-surface-muted">
                      {photoStatus || 'Works even on slow signal.'}
                    </p>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleUseSamplePhoto}
                  className="min-h-[48px] px-gutter-md rounded-md bg-surface text-on-surface-muted border border-dashed border-outline font-label text-label-sm flex items-center justify-center gap-gutter-xs"
                >
                  <span className="material-symbols-outlined text-title-md">add_a_photo</span>
                  <span>Attach Demo Wound Capture (36 KB Compressed)</span>
                </button>
              )}
            </section>

            {/* PRIMARY BOTTOM BUTTON */}
            <div className="grid grid-cols-1 gap-gutter-sm">
              <button
                type="button"
                id="save-offline-btn"
                onClick={() => void handleSaveTriage()}
                className={`inline-flex items-center justify-center gap-gutter-sm w-full min-h-[52px] px-gutter-lg py-gutter-md rounded-md font-label text-label-lg transition-colors duration-state-change ${
                  saveFeedback
                    ? 'bg-success text-on-success'
                    : 'bg-primary text-on-primary'
                }`}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  offline_pin
                </span>
                <span>
                  {saveFeedback
                    ? saveFeedback
                    : session.networkMode === 'Offline'
                      ? `${t(lang, 'saveOfflineBtn')} (${estimatedGzip}B)`
                      : `${t(lang, 'saveAndSyncBtn')} (${estimatedGzip}B)`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStep(3)}
                className="min-h-[48px] rounded-md bg-surface-card text-primary border border-primary font-label text-label-sm"
              >
                Step 3: Review Compressed Packet ({estimatedGzip}B GZIP) →
              </button>
            </div>
          </>
        )}

        {/* STEP 3: REVIEW & DETERMINISTIC QUEUE */}
        {step === 3 && (
          <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-on-surface">
                Packet Review ({estimatedGzip}B GZIP)
              </h2>
              <span
                className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                  computedRisk === 'critical'
                    ? 'bg-critical text-on-critical'
                    : computedRisk === 'high'
                      ? 'bg-high-container text-on-high-container border border-high'
                      : 'bg-primary-container text-on-primary-container'
                }`}
              >
                {computedRisk.toUpperCase()}
              </span>
            </div>

            <div className="p-gutter-md rounded-md bg-surface border border-outline-variant flex flex-col gap-gutter-xs font-body text-body-md">
              <p>
                <strong>Patient:</strong> {name || 'New Patient'}, {age}
                {sex} • {village}
              </p>
              <p>
                <strong>Symptoms:</strong>{' '}
                {symptoms.map((s) => SYMPTOM_META[s].en).join(', ') || 'None'} ({bodyPart})
              </p>
              <p className="font-mono text-mono-sm tabular-nums">
                BP {vitals.bpSys}/{vitals.bpDia} • Temp {vitals.temp.toFixed(1)}°F • SpO2 {vitals.spo2}% • HR {vitals.hr}
              </p>
              {extraNote && (
                <p>
                  <strong>Notes:</strong> {extraNote}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleSaveTriage()}
              className={`min-h-[52px] w-full rounded-md font-label text-label-lg flex items-center justify-center gap-gutter-sm ${
                saveFeedback ? 'bg-success text-on-success' : 'bg-primary text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined">offline_pin</span>
              <span>
                {saveFeedback
                  ? saveFeedback
                  : session.networkMode === 'Offline'
                    ? t(lang, 'saveOfflineBtn')
                    : t(lang, 'saveAndSyncBtn')}
              </span>
            </button>

            {savedPatientId && (
              <div className="grid grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setRoute(isPatientScope ? 'patient-home' : 'worker-queue')}
                  className="min-h-[48px] rounded-md bg-surface-muted text-on-surface font-label text-label-sm"
                >
                  {isPatientScope ? 'Back to My Home' : 'Back to Queue'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRoute(isPatientScope ? 'patient-consult' : 'worker-consult', savedPatientId)
                  }
                  className="min-h-[48px] rounded-md bg-primary-container text-on-primary-container font-label text-label-sm"
                >
                  Open Doctor Call →
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      <BottomNav />
    </div>
  );
};
