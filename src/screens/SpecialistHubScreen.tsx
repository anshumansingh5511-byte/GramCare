import React, { useEffect, useMemo, useState } from 'react';
import { useGramCare } from '../context/GramCareContext';
import { speakClinicalText } from '../lib/audio';
import { evaluateVitals } from '../lib/clinical';
import { SYMPTOM_META } from '../lib/i18n';
import type { MedicineItem } from '../types/gramcare';

type QueueTab = 'priority' | 'active' | 'followup';

const QUICK_MEDICINES: Array<{
  label: string;
  item: MedicineItem;
}> = [
  {
    label: '+ Aspirin 325mg',
    item: {
      id: 'med-asp',
      name: 'Aspirin 325mg (Chewable)',
      note: 'Give 1 pill right away',
      morning: 1,
      afternoon: 0,
      night: 0,
      slot: 'Morning (7:00 AM)',
      badge: '1 Pill',
    },
  },
  {
    label: '+ Atorvastatin 40mg',
    item: {
      id: 'med-ator',
      name: 'Atorvastatin 40mg',
      note: 'Take 1 pill at night',
      morning: 0,
      afternoon: 0,
      night: 1,
      slot: 'Evening (8:00 PM)',
      badge: '1 Pill',
    },
  },
  {
    label: '+ Nitroglycerin SL',
    item: {
      id: 'med-ntg',
      name: 'Nitroglycerin SL 0.5mg',
      note: 'Under tongue if chest tightness persists',
      morning: 1,
      afternoon: 0,
      night: 0,
      slot: 'Morning (7:00 AM)',
      badge: '1 Tablet SL',
    },
  },
  {
    label: '+ Paracetamol 500mg',
    item: {
      id: 'med-pcm',
      name: 'Paracetamol 500mg',
      note: 'Take after food for fever',
      morning: 1,
      afternoon: 1,
      night: 1,
      slot: 'Afternoon (1:00 PM)',
      badge: '1 Pill',
    },
  },
  {
    label: '+ ORS Packet',
    item: {
      id: 'med-ors',
      name: 'ORS Hydration Packet',
      note: 'Mix 1 packet in 1L clean water',
      morning: 0,
      afternoon: 1,
      night: 0,
      slot: 'Afternoon (1:00 PM)',
      badge: '1 Packet',
    },
  },
  {
    label: '+ Amoxicillin 500mg',
    item: {
      id: 'med-amox',
      name: 'Amoxicillin 500mg',
      note: 'Take 1 capsule morning and night',
      morning: 1,
      afternoon: 0,
      night: 1,
      slot: 'Morning (7:00 AM)',
      badge: '1 Capsule',
    },
  },
];

export const SpecialistHubScreen: React.FC = () => {
  const {
    sortedPatients,
    selectedPatient,
    setSelectedPatientId,
    snapshot,
    session,
    toggleLanguage,
    saveDoctorCarePlan,
    sendMessage,
    signIn,
    signOut,
  } = useGramCare();

  const [qtab, setQtab] = useState<QueueTab>('priority');
  const [medList, setMedList] = useState<MedicineItem[]>([]);
  const [customMedName, setCustomMedName] = useState('');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [referralStatus, setReferralStatus] = useState('Send to District Hospital Now');
  const [chwFeedback, setChwFeedback] = useState('');
  const [sendFeedback, setSendFeedback] = useState<string | null>(null);
  const [playingVoice, setPlayingVoice] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState(false);
  const [consultDrawerMode, setConsultDrawerMode] = useState<'none' | 'video' | 'voice' | 'message'>(
    'none',
  );
  const [docMsgText, setDocMsgText] = useState('');

  const activePlan = useMemo(
    () => snapshot.carePlans.find((c) => c.patientId === selectedPatient.id),
    [selectedPatient.id, snapshot.carePlans],
  );

  const patientVisits = useMemo(
    () => snapshot.visits.filter((v) => v.patientId === selectedPatient.id),
    [selectedPatient.id, snapshot.visits],
  );

  const patientMessages = useMemo(
    () => snapshot.messages.filter((m) => m.patientId === selectedPatient.id),
    [selectedPatient.id, snapshot.messages],
  );

  useEffect(() => {
    if (activePlan) {
      setMedList(activePlan.medicines);
      setAudioEnabled(activePlan.audioEnabled);
      setReferralStatus(activePlan.referralStatus);
      setChwFeedback(activePlan.instructionsChw);
    } else {
      setMedList([QUICK_MEDICINES[0].item]);
      setAudioEnabled(true);
      setReferralStatus(
        selectedPatient.riskLevel === 'critical'
          ? 'Send to District Hospital Now'
          : 'Check Again in 3 Days',
      );
      setChwFeedback(
        selectedPatient.riskLevel === 'critical'
          ? 'Keep patient seated; arrange immediate transport to District Hospital.'
          : 'Monitor vitals and ensure patient takes full medicine course.',
      );
    }
    setSendFeedback(null);
  }, [activePlan, selectedPatient.id, selectedPatient.riskLevel]);

  const urgentCount = sortedPatients.filter((p) => p.riskLevel === 'critical').length;

  const filteredQueue = useMemo(() => {
    if (qtab === 'active') {
      return sortedPatients.filter(
        (p) => p.preferredModality === 'voice' || p.preferredModality === 'video',
      );
    }
    if (qtab === 'followup') {
      return sortedPatients.filter(
        (p) =>
          p.riskLevel === 'high' ||
          p.riskLevel === 'medium' ||
          snapshot.carePlans.some((c) => c.patientId === p.id && c.doctorReplied),
      );
    }
    return sortedPatients;
  }, [qtab, snapshot.carePlans, sortedPatients]);

  const vitalEvals = evaluateVitals(selectedPatient.vitals);

  const handleToggleQuickMed = (item: MedicineItem) => {
    setSendFeedback(null);
    setMedList((prev) => {
      if (prev.some((m) => m.id === item.id)) {
        return prev.filter((m) => m.id !== item.id);
      }
      return [...prev, { ...item }];
    });
  };

  const handleAddCustomMed = () => {
    const clean = customMedName.trim();
    if (!clean) return;
    setMedList((prev) => [
      ...prev,
      {
        id: `med-${Date.now()}`,
        name: clean,
        note: 'Take as directed after food',
        morning: 1,
        afternoon: 0,
        night: 1,
        slot: 'Morning (7:00 AM)',
        badge: '1 Pill',
      },
    ]);
    setCustomMedName('');
    setSendFeedback(null);
  };

  const adjustDose = (medId: string, field: 'morning' | 'afternoon' | 'night') => {
    setMedList((prev) =>
      prev.map((m) =>
        m.id === medId ? { ...m, [field]: (m[field] + 1) % 3 } : m,
      ),
    );
    setSendFeedback(null);
  };

  const handleSendPlan = async () => {
    const res = await saveDoctorCarePlan({
      patientId: selectedPatient.id,
      medicines: medList,
      referralStatus,
      instructionsChw: chwFeedback,
      audioEnabled,
    });
    setSendFeedback(`Sent • ${res.gzipBytes}B GZIP Synced to CHW ✓`);
  };

  const handlePlayTranscript = () => {
    setPlayingVoice(true);
    speakClinicalText(
      session.lang === 'hi'
        ? selectedPatient.voiceTranscriptHi
        : selectedPatient.voiceTranscriptEn,
      session.lang,
      () => undefined,
      () => setPlayingVoice(false),
    );
  };

  const handleSendDoctorMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = docMsgText.trim();
    if (!text) return;
    setDocMsgText('');
    await sendMessage({
      patientId: selectedPatient.id,
      text,
      kind: 'text',
      senderRole: 'doctor',
      senderName: 'Dr. Ananya Verma',
    });
  };

  const primarySymptom =
    selectedPatient.symptoms.length > 0
      ? SYMPTOM_META[selectedPatient.symptoms[0]].en
      : 'General Checkup';
  const secondarySymptom =
    selectedPatient.symptoms.length > 1
      ? selectedPatient.symptoms.slice(1).map((s) => SYMPTOM_META[s].en).join(', ')
      : 'None reported';

  const vitalCardClass = (status: 'critical' | 'warning' | 'normal') =>
    status === 'critical'
      ? 'bg-critical-container border-critical text-on-critical-container'
      : status === 'warning'
        ? 'bg-warning-container border-warning text-on-warning-container'
        : 'bg-success-container border-success text-on-success-container';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface">
      {/* LEFT SIDEBAR (280px): PRIORITY-SORTED TRIAGE QUEUE */}
      <aside className="w-full lg:w-[290px] shrink-0 bg-surface-card border-b lg:border-b-0 lg:border-r border-outline-variant flex flex-col">
        {/* Brand Header */}
        <div className="p-gutter-lg border-b border-outline-variant flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-primary text-on-primary shrink-0">
              <span className="material-symbols-outlined text-title-md">medical_services</span>
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="font-headline text-title-md text-on-surface truncate">
                GramCare Specialist Hub
              </h1>
              <p className="font-body text-label-sm text-on-surface-muted truncate">
                Dr. Ananya Verma • Tele-ICU
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-gutter-xs">
            <button
              type="button"
              onClick={() => signIn({ role: 'chw', phoneOrId: '98260 44112', pin: '1234' })}
              className="min-h-[36px] px-gutter-xs rounded-sm bg-surface-muted text-on-surface border border-outline-variant font-label text-label-sm"
            >
              CHW View
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              className="min-h-[36px] px-gutter-xs rounded-sm bg-surface-muted text-on-surface border border-outline-variant font-label text-label-sm"
            >
              {session.lang === 'hi' ? 'हिं / EN' : 'EN / हिं'}
            </button>
            <button
              type="button"
              onClick={signOut}
              className="min-h-[36px] px-gutter-xs rounded-sm bg-surface-muted text-critical border border-outline-variant font-label text-label-sm"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Top Summary Metrics */}
        <div className="p-gutter-md border-b border-outline-variant grid grid-cols-2 gap-gutter-xs bg-surface">
          <div className="bg-surface-card border border-outline-variant rounded-sm p-gutter-sm">
            <p className="font-mono text-mono-md tabular-nums text-on-surface">
              {sortedPatients.length} Waiting
            </p>
            <p className="font-label text-label-sm text-on-surface-muted">All Villages</p>
          </div>
          <div className="bg-critical-container border border-critical rounded-sm p-gutter-sm">
            <p className="font-mono text-mono-md tabular-nums text-on-critical-container">
              {urgentCount} Urgent
            </p>
            <p className="font-label text-label-sm text-on-critical-container">See First</p>
          </div>
          <div className="col-span-2 bg-surface-card border border-outline-variant rounded-sm px-gutter-sm py-gutter-xs flex items-center justify-between">
            <span className="font-label text-label-sm text-on-surface-muted">
              Works on {session.networkMode} Signal
            </span>
            <span className="font-mono text-mono-sm text-primary tabular-nums">Low Data</span>
          </div>
        </div>

        {/* Queue Filter Tabs */}
        <div
          className="p-gutter-sm border-b border-outline-variant grid grid-cols-3 gap-gutter-xs"
          role="tablist"
        >
          {(
            [
              { id: 'priority', label: 'Urgent First' },
              { id: 'active', label: 'Active Calls' },
              { id: 'followup', label: 'Follow-Ups' },
            ] as const
          ).map((tab) => {
            const active = qtab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setQtab(tab.id)}
                className={`py-gutter-sm px-gutter-xs rounded-sm font-label text-label-sm text-center min-h-[40px] ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-muted text-on-surface-muted'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Patient List Sorted Strictly by Risk Level */}
        <div className="flex-1 overflow-y-auto divide-y divide-outline-variant max-h-[420px] lg:max-h-none">
          {filteredQueue.map((p) => {
            const selected = p.id === selectedPatient.id;
            const modIcon =
              p.preferredModality === 'voice'
                ? 'call'
                : p.preferredModality === 'video'
                  ? 'videocam'
                  : 'forward_to_inbox';
            const modText =
              p.preferredModality === 'voice'
                ? 'Voice'
                : p.preferredModality === 'video'
                  ? 'Video'
                  : 'Message';
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPatientId(p.id)}
                className={`w-full text-left p-gutter-md flex flex-col gap-gutter-xs transition-colors duration-state-change ${
                  selected
                    ? 'bg-primary-container border-r-2 border-primary'
                    : 'bg-surface-card hover:bg-surface-muted'
                }`}
              >
                <div className="flex items-center justify-between gap-gutter-xs">
                  <span
                    className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                      p.riskLevel === 'critical'
                        ? 'bg-critical text-on-critical'
                        : p.riskLevel === 'high'
                          ? 'bg-high-container text-on-high-container border border-high'
                          : p.riskLevel === 'medium'
                            ? 'bg-warning-container text-on-warning-container border border-warning'
                            : 'bg-surface-muted text-on-surface-muted'
                    }`}
                  >
                    {p.riskLevel === 'critical' ? 'URGENT' : p.riskLevel.toUpperCase()}
                  </span>
                  <span className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-sm">
                    <span className="material-symbols-outlined text-title-md">{modIcon}</span>
                    <span>{modText}</span>
                  </span>
                </div>
                <p className="font-title text-title-md text-on-surface">
                  {p.name}, {p.age}
                  {p.sex}
                </p>
                <p className="font-body text-label-sm text-on-surface-muted">
                  {p.village} • Worker {p.workerName.split(' ')[0]}
                </p>
                <p className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                  {p.startedAgo} • {p.photoSizeKb > 0 ? 'Has Photo' : 'Ready'}
                </p>
              </button>
            );
          })}
        </div>
      </aside>

      {/* MAIN SPLIT-PANE CASE REVIEW */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOP STICKY CASE BANNER */}
        <header className="sticky top-0 z-20 bg-surface-card border-b border-outline-variant px-gutter-xl py-gutter-md flex items-center justify-between gap-gutter-lg flex-wrap">
          <div>
            <div className="flex items-center gap-gutter-sm flex-wrap">
              <h2 className="font-headline text-headline-md text-on-surface">
                {selectedPatient.name}, {selectedPatient.age}
                {selectedPatient.sex}
              </h2>
              <span
                className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                  selectedPatient.riskLevel === 'critical'
                    ? 'bg-critical text-on-critical'
                    : 'bg-high-container text-on-high-container border border-high'
                }`}
              >
                <span className="material-symbols-outlined text-label-sm">emergency</span>
                <span>
                  {selectedPatient.riskLevel === 'critical'
                    ? 'URGENT'
                    : selectedPatient.riskLevel.toUpperCase()}
                </span>
              </span>
              <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                ID: {selectedPatient.displayId}
              </span>
            </div>
            <p className="font-body text-body-md text-on-surface-muted">
              {selectedPatient.village} Village • Health Worker: {selectedPatient.workerName} (
              {selectedPatient.workerPhone})
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm flex-wrap">
            <button
              type="button"
              onClick={() =>
                setConsultDrawerMode((m) => (m === 'video' ? 'none' : 'video'))
              }
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-md bg-surface-card text-on-surface border border-outline-variant font-label text-label-sm hover:bg-surface-muted"
            >
              <span className="material-symbols-outlined text-primary text-title-md">videocam</span>
              <span>Video Call</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setConsultDrawerMode((m) => (m === 'voice' ? 'none' : 'voice'))
              }
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-sm"
            >
              <span className="material-symbols-outlined text-title-md">call</span>
              <span>Voice Call</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setConsultDrawerMode((m) => (m === 'message' ? 'none' : 'message'))
              }
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-md bg-surface-card text-primary border border-primary font-label text-label-sm hover:bg-primary-container"
            >
              <span className="material-symbols-outlined text-title-md">forward_to_inbox</span>
              <span>Send Message ({patientMessages.length})</span>
            </button>
          </div>
        </header>

        {/* Inline Live Doctor Call / Message Panel */}
        {consultDrawerMode !== 'none' && (
          <div className="mx-gutter-xl mt-gutter-lg p-gutter-md rounded-md bg-surface-card border border-primary flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-md text-primary">
                {consultDrawerMode === 'video'
                  ? `Low-Data Video Consult with ${selectedPatient.workerName}`
                  : consultDrawerMode === 'voice'
                    ? `2G Clear Voice Bridge — ${selectedPatient.workerPhone}`
                    : `Async Store-and-Forward Thread (${patientMessages.length} msgs)`}
              </span>
              <button
                type="button"
                onClick={() => setConsultDrawerMode('none')}
                className="min-h-[36px] px-gutter-sm rounded-sm bg-surface-muted font-label text-label-sm"
              >
                Close
              </button>
            </div>
            {consultDrawerMode === 'message' ? (
              <div className="flex flex-col gap-gutter-sm">
                <div className="max-h-40 overflow-y-auto flex flex-col gap-gutter-xs">
                  {patientMessages.map((m) => (
                    <div
                      key={m.id}
                      className="p-gutter-sm rounded-sm bg-surface border border-outline-variant text-body-md"
                    >
                      <strong className="text-primary">{m.senderName}:</strong> {m.text}
                      {m.answerText && (
                        <span className="block text-label-sm text-on-primary-container mt-1">
                          Reply: {m.answerText}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <form onSubmit={(e) => void handleSendDoctorMsg(e)} className="flex gap-gutter-sm">
                  <input
                    type="text"
                    value={docMsgText}
                    onChange={(e) => setDocMsgText(e.target.value)}
                    placeholder="Ask CHW a clinical question or send guidance..."
                    className="flex-1 min-h-[44px] px-gutter-sm rounded-sm border border-outline bg-surface font-body text-body-md"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-gutter-md rounded-sm bg-primary text-on-primary font-label text-label-sm"
                  >
                    Send
                  </button>
                </form>
              </div>
            ) : (
              <p className="font-mono text-mono-sm text-on-success-container bg-success-container px-gutter-md py-gutter-sm rounded-sm">
                Connected over {session.networkMode} adaptive bridge • CHW notified on Mobile Consult Room
              </p>
            )}
          </div>
        )}

        {/* SPLIT WORKSPACE GRID */}
        <main className="flex-1 p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* CENTER PANE (7 cols): STRUCTURED CLINICAL PACKET */}
          <section className="lg:col-span-7 flex flex-col gap-gutter-lg">
            {/* Symptom Summary */}
            <article className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h3 className="font-headline text-headline-md text-on-surface">
                  What&apos;s Wrong (Symptom Summary)
                </h3>
                <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
                  From Health Worker
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
                <div
                  className={`p-gutter-sm rounded-sm border ${
                    selectedPatient.riskLevel === 'critical'
                      ? 'bg-critical-container border-critical text-on-critical-container'
                      : 'bg-primary-container border-primary text-on-primary-container'
                  }`}
                >
                  <p className="font-label text-label-sm">Main Problem</p>
                  <p className="font-title text-title-md">{primarySymptom}</p>
                </div>
                <div className="p-gutter-sm rounded-sm bg-surface-muted border border-outline-variant">
                  <p className="font-label text-label-sm text-on-surface-muted">Other Signs</p>
                  <p className="font-title text-title-md text-on-surface">{secondarySymptom}</p>
                </div>
                <div className="p-gutter-sm rounded-sm bg-surface-muted border border-outline-variant">
                  <p className="font-label text-label-sm text-on-surface-muted">Where It Hurts</p>
                  <p className="font-title text-title-md text-on-surface">
                    {selectedPatient.bodyPart}
                  </p>
                </div>
                <div className="p-gutter-sm rounded-sm bg-surface-muted border border-outline-variant">
                  <p className="font-label text-label-sm text-on-surface-muted">Started</p>
                  <p className="font-mono text-mono-md tabular-nums text-on-surface">
                    {selectedPatient.startedAgo}
                  </p>
                </div>
                <div className="p-gutter-sm rounded-sm bg-surface-muted border border-outline-variant sm:col-span-2">
                  <p className="font-label text-label-sm text-on-surface-muted">Extra Note</p>
                  <p className="font-body text-body-md text-on-surface">
                    {selectedPatient.extraNote || selectedPatient.chiefComplaint}
                  </p>
                </div>
              </div>
            </article>

            {/* Vitals Trend Strip */}
            <article className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-headline-md text-on-surface">Health Checks</h3>
                <span className="font-mono text-mono-sm text-on-critical-container">
                  {vitalEvals.abnormalCount} High/Low Values
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                <div
                  className={`p-gutter-md rounded-md border flex flex-col gap-gutter-xs ${vitalCardClass(
                    vitalEvals.bp.status,
                  )}`}
                >
                  <span className="font-label text-label-sm">Blood Pressure</span>
                  <span className="font-mono text-headline-md tabular-nums">
                    {selectedPatient.vitals.bpSys}/{selectedPatient.vitals.bpDia}
                  </span>
                  <span className="font-label text-label-sm">{vitalEvals.bp.labelEn}</span>
                </div>
                <div
                  className={`p-gutter-md rounded-md border flex flex-col gap-gutter-xs ${vitalCardClass(
                    vitalEvals.temp.status,
                  )}`}
                >
                  <span className="font-label text-label-sm">Body Heat (°F)</span>
                  <span className="font-mono text-headline-md tabular-nums">
                    {selectedPatient.vitals.temp.toFixed(1)}°
                  </span>
                  <span className="font-label text-label-sm">{vitalEvals.temp.labelEn}</span>
                </div>
                <div
                  className={`p-gutter-md rounded-md border flex flex-col gap-gutter-xs ${vitalCardClass(
                    vitalEvals.spo2.status,
                  )}`}
                >
                  <span className="font-label text-label-sm">Oxygen (%)</span>
                  <span className="font-mono text-headline-md tabular-nums">
                    {selectedPatient.vitals.spo2}%
                  </span>
                  <span className="font-label text-label-sm">{vitalEvals.spo2.labelEn}</span>
                </div>
                <div
                  className={`p-gutter-md rounded-md border flex flex-col gap-gutter-xs ${vitalCardClass(
                    vitalEvals.hr.status,
                  )}`}
                >
                  <span className="font-label text-label-sm">Heart Rate</span>
                  <span className="font-mono text-headline-md tabular-nums">
                    {selectedPatient.vitals.hr}
                  </span>
                  <span className="font-label text-label-sm">{vitalEvals.hr.labelEn}</span>
                </div>
              </div>
            </article>

            {/* Photo & Voice Message */}
            <article className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-headline text-headline-md text-on-surface">
                Photo &amp; Voice Message
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md items-start">
                <div className="border border-outline-variant rounded-md p-gutter-sm flex flex-col gap-gutter-sm">
                  {selectedPatient.photoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setZoomPhoto((z) => !z)}
                      className="text-left"
                    >
                      <img
                        src={selectedPatient.photoDataUrl}
                        alt="Clinical capture from health worker"
                        className={`w-full object-cover rounded-sm ${zoomPhoto ? 'h-64' : 'h-36'}`}
                      />
                    </button>
                  ) : (
                    <div className="h-36 rounded-sm bg-surface-muted flex items-center justify-center text-on-surface-muted font-body text-body-md">
                      No photo attached
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container font-mono text-mono-sm">
                      Small Photo ({selectedPatient.photoSizeKb || 0} KB)
                    </span>
                    <span className="font-label text-label-sm text-on-surface-muted">2G Ready</span>
                  </div>
                </div>

                <div className="border border-outline-variant rounded-md p-gutter-md bg-surface flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <button
                      type="button"
                      onClick={handlePlayTranscript}
                      className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-sm"
                    >
                      <span className="material-symbols-outlined text-title-md">
                        {playingVoice ? 'graphic_eq' : 'play_arrow'}
                      </span>
                      <span>
                        {playingVoice
                          ? 'Playing...'
                          : `Play Voice (${selectedPatient.voiceDuration || '0:18'})`}
                      </span>
                    </button>
                    <span className="font-mono text-mono-sm text-on-surface-muted">Hindi</span>
                  </div>
                  <div className="p-gutter-sm rounded-sm bg-surface-card border border-outline-variant">
                    <p className="font-label text-label-sm text-primary mb-gutter-xs">
                      {session.lang === 'hi' ? 'हिन्दी सारांश' : 'English Translation'}
                    </p>
                    <p className="font-body text-body-md text-on-surface">
                      &ldquo;
                      {session.lang === 'hi'
                        ? selectedPatient.voiceTranscriptHi
                        : selectedPatient.voiceTranscriptEn}
                      &rdquo;
                    </p>
                  </div>
                </div>
              </div>
            </article>

            {/* Past Visits */}
            <article className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-headline text-headline-md text-on-surface">Past Visits</h3>
              <div className="flex flex-col gap-gutter-sm">
                {patientVisits.length === 0 ? (
                  <p className="font-body text-body-md text-on-surface-muted">
                    First recorded visit for this patient.
                  </p>
                ) : (
                  patientVisits.map((v, i) => (
                    <div
                      key={v.id}
                      className={`flex items-start gap-gutter-md p-gutter-sm rounded-sm ${
                        i === 0 && v.riskLevel === 'critical'
                          ? 'bg-critical-container text-on-critical-container'
                          : 'bg-surface-muted text-on-surface'
                      }`}
                    >
                      <span className="font-mono text-mono-sm tabular-nums shrink-0">
                        {v.displayDate}
                      </span>
                      <p className="font-body text-body-md">
                        <strong>{v.title}</strong> — {v.summary}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </article>
          </section>

          {/* RIGHT PANE (5 cols): CLOSED-LOOP PRESCRIPTION & FOLLOW-UP CARD */}
          <aside className="lg:col-span-5 bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-md">
              <h3 className="font-headline text-headline-md text-on-surface">
                Doctor&apos;s Plan &amp; Medicine
              </h3>
              <span className="font-mono text-mono-sm text-primary tabular-nums">Low Data</span>
            </div>

            {/* 1-Tap Medicine & Dosage Builder */}
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-on-surface-muted">
                Tap to Add Medicine
              </span>
              <div className="flex flex-wrap gap-gutter-xs">
                {QUICK_MEDICINES.map((qm) => {
                  const selected = medList.some((m) => m.id === qm.item.id);
                  return (
                    <button
                      key={qm.item.id}
                      type="button"
                      onClick={() => handleToggleQuickMed(qm.item)}
                      className={`min-h-[40px] px-gutter-sm rounded-full font-label text-label-sm ${
                        selected
                          ? 'bg-primary-container text-on-primary-container border border-primary'
                          : 'bg-surface-muted text-on-surface border border-outline-variant'
                      }`}
                    >
                      {qm.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-gutter-xs pt-gutter-xs">
                <input
                  type="text"
                  value={customMedName}
                  onChange={(e) => setCustomMedName(e.target.value)}
                  placeholder="Add custom medicine..."
                  className="flex-1 min-h-[40px] px-gutter-sm rounded-sm border border-outline-variant bg-surface font-body text-body-md"
                />
                <button
                  type="button"
                  onClick={handleAddCustomMed}
                  className="min-h-[40px] px-gutter-md rounded-sm bg-surface-muted text-primary border border-primary font-label text-label-sm"
                >
                  Add
                </button>
              </div>

              <div id="med-list" className="flex flex-col gap-gutter-sm mt-gutter-xs">
                {medList.map((med) => (
                  <div
                    key={med.id}
                    className="p-gutter-md rounded-md bg-surface border border-outline-variant flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-on-surface truncate">{med.name}</p>
                      <p className="font-body text-label-sm text-on-surface-muted">{med.note}</p>
                    </div>
                    <div className="flex items-center gap-gutter-sm shrink-0">
                      {(
                        [
                          { field: 'morning', icon: 'wb_sunny', label: 'Morning' },
                          { field: 'afternoon', icon: 'light_mode', label: 'Afternoon' },
                          { field: 'night', icon: 'bedtime', label: 'Night' },
                        ] as const
                      ).map((slot) => (
                        <button
                          key={slot.field}
                          type="button"
                          onClick={() => adjustDose(med.id, slot.field)}
                          title={`Tap to adjust ${slot.label} dose`}
                          className={`inline-flex flex-col items-center px-1.5 py-1 rounded-sm ${
                            med[slot.field] > 0
                              ? 'text-on-warning-container bg-warning-container'
                              : 'text-on-surface-muted'
                          }`}
                        >
                          <span className="material-symbols-outlined text-title-md">{slot.icon}</span>
                          <span className="font-mono text-mono-sm">{med[slot.field]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Auto-generate Patient Audio Care Plan Toggle */}
            <div className="p-gutter-md rounded-md bg-success-container border border-success flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-on-success-container">
                  record_voice_over
                </span>
                <span className="font-label text-label-sm text-on-success-container">
                  Make Hindi Voice Instructions for Patient
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={audioEnabled}
                onClick={() => setAudioEnabled((a) => !a)}
                className={`w-12 h-7 rounded-full p-1 flex items-center shrink-0 transition-colors ${
                  audioEnabled ? 'bg-success justify-end' : 'bg-outline justify-start'
                }`}
                aria-label="Toggle local language audio care plan"
              >
                <span className="w-5 h-5 rounded-full bg-surface-card" />
              </button>
            </div>

            {/* Closed-Loop Referral Status Selector */}
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-on-surface-muted">
                Next Step for Patient
              </span>
              <div className="grid grid-cols-1 gap-gutter-xs" role="radiogroup">
                {(
                  [
                    { label: 'Treat at Home & Close', icon: 'check_circle', urgent: false },
                    { label: 'Check Again in 3 Days', icon: 'event', urgent: false },
                    { label: 'Send to District Hospital Now', icon: 'local_hospital', urgent: true },
                  ] as const
                ).map((opt) => {
                  const selected = referralStatus === opt.label;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setReferralStatus(opt.label);
                        setSendFeedback(null);
                      }}
                      className={`min-h-[44px] px-gutter-md rounded-md border text-left font-label text-label-sm flex items-center justify-between ${
                        selected
                          ? opt.urgent
                            ? 'bg-critical-container text-on-critical-container border-critical'
                            : 'bg-primary-container text-on-primary-container border-primary'
                          : 'bg-surface text-on-surface border-outline-variant'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="material-symbols-outlined">{opt.icon}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mandatory CHW Feedback Field */}
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="chw-feedback" className="font-label text-label-sm text-on-surface">
                Instructions for Health Worker ({selectedPatient.workerName.split(' ')[0]})
              </label>
              <textarea
                id="chw-feedback"
                rows={3}
                value={chwFeedback}
                onChange={(e) => {
                  setChwFeedback(e.target.value);
                  setSendFeedback(null);
                }}
                className="w-full rounded-md border border-outline-variant bg-surface text-on-surface font-body text-body-md p-gutter-sm focus:border-primary focus:ring-primary"
              />
            </div>

            {/* Primary CTA Button */}
            <button
              type="button"
              id="send-plan-btn"
              onClick={() => void handleSendPlan()}
              className={`inline-flex items-center justify-center gap-gutter-sm w-full min-h-[52px] px-gutter-lg py-gutter-md rounded-md font-label text-label-lg transition-colors duration-state-change ${
                sendFeedback ? 'bg-success text-on-success' : 'bg-primary text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined">
                {sendFeedback ? 'check_circle' : 'send'}
              </span>
              <span>{sendFeedback || 'Send Plan to Health Worker'}</span>
            </button>
          </aside>
        </main>
      </div>
    </div>
  );
};
