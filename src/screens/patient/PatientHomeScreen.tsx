import React, { useMemo, useState } from 'react';
import { BottomNav } from '../../components/BottomNav';
import { GlobalHeader } from '../../components/GlobalHeader';
import { useGramCare } from '../../context/GramCareContext';
import { speakClinicalText } from '../../lib/audio';
import { evaluateVitals } from '../../lib/clinical';
import { t } from '../../lib/i18n';

export const PatientHomeScreen: React.FC = () => {
  const { snapshot, session, togglePinLock, setRoute } = useGramCare();
  const lang = session.lang;

  const patient = useMemo(
    () => snapshot.patients.find((p) => p.id === session.patientId) || snapshot.patients[0],
    [session.patientId, snapshot.patients],
  );

  const carePlan = useMemo(
    () => snapshot.carePlans.find((c) => c.patientId === patient.id),
    [patient.id, snapshot.carePlans],
  );

  const patientVisits = useMemo(
    () => snapshot.visits.filter((v) => v.patientId === patient.id),
    [patient.id, snapshot.visits],
  );

  const [isSpeaking, setIsSpeaking] = useState(false);

  const vitalEvals = evaluateVitals(patient.vitals);
  const totalMeds = carePlan?.medicines.length || 0;
  const takenMeds = carePlan
    ? carePlan.medicines.filter((m) => carePlan.adherence?.[m.id]).length
    : 0;

  const summarySpeech =
    lang === 'hi'
      ? `नमस्ते ${patient.name} जी। आपकी अगली जांच: ${carePlan?.nextCheckLabel || '3 दिन में'}। आज ${totalMeds} में से ${takenMeds} दवाई ली गई है।`
      : `Namaste ${patient.name}. Your care status is ${carePlan?.doctorReplied ? 'reviewed by doctor' : 'sent to doctor'}. ${carePlan?.nextCheckLabel || 'Next check in 3 days'}. ${takenMeds} of ${totalMeds} doses marked taken today.`;

  const handleListenSummary = () => {
    setIsSpeaking(true);
    speakClinicalText(
      summarySpeech,
      lang,
      () => undefined,
      () => setIsSpeaking(false),
    );
  };

  return (
    <div className="min-h-screen max-w-[430px] mx-auto bg-surface flex flex-col">
      <GlobalHeader readAloudSummary={summarySpeech} />

      <main className="flex-1 px-page-margin pt-gutter-lg pb-24 flex flex-col gap-gutter-lg">
        {/* TOP GREETING + LOCK STATUS + PRIMARY CTA (Mirrors Worker Home) */}
        <section className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <p className="font-body text-body-md text-on-surface-muted">
                {patient.village} • {t(lang, 'patientHomeSub')}
              </p>
              <h1 className="font-headline text-headline-lg-mobile text-on-surface">
                {lang === 'hi' ? `नमस्ते, ${patient.name}` : `Namaste, ${patient.name}`}
              </h1>
            </div>
            <button
              type="button"
              id="lock-btn"
              onClick={togglePinLock}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md rounded-md bg-surface-card text-on-surface border border-outline-variant font-label text-label-sm shrink-0"
            >
              <span className="material-symbols-outlined text-primary text-title-md">
                {session.isLocked ? 'lock' : 'fingerprint'}
              </span>
              <span>{session.isLocked ? t(lang, 'pinLocked') : t(lang, 'unlocked')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRoute('patient-triage')}
            className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              add_circle
            </span>
            <span>{t(lang, 'updateSymptomsCta')}</span>
          </button>
        </section>

        {/* PERSONAL CARE STATUS CARD (Connected 1:1 to Symptoms, Consult, Medicine) */}
        <article className="bg-surface-card text-on-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
              <span
                className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                  patient.riskLevel === 'critical'
                    ? 'bg-critical text-on-critical'
                    : patient.riskLevel === 'high'
                      ? 'bg-high-container text-on-high-container border border-high'
                      : 'bg-primary-container text-on-primary-container'
                }`}
              >
                <span className="material-symbols-outlined text-label-sm">
                  {carePlan?.doctorReplied ? 'check_circle' : 'schedule'}
                </span>
                <span>
                  {carePlan?.doctorReplied ? 'DOCTOR REPLIED' : patient.riskLevel.toUpperCase()}
                </span>
              </span>

              <span
                className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full border font-mono text-mono-sm ${
                  patient.syncStatus === 'pending'
                    ? 'bg-warning-container text-on-warning-container border-warning'
                    : 'bg-success-container text-on-success-container border-success'
                }`}
              >
                {patient.syncStatus === 'pending' ? t(lang, 'savedOnPhone') : 'Sent ✓'}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-on-surface-card">
                  {patient.name}, {patient.age}
                  {patient.sex}
                </h2>
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  ID: {patient.displayId}
                </span>
              </div>
              <p className="font-body text-body-md text-on-surface-muted">
                {patient.chiefComplaint}
              </p>
            </div>
          </header>

          <footer className="grid grid-cols-2 gap-gutter-sm">
            <button
              type="button"
              onClick={() => setRoute('patient-triage')}
              className="inline-flex items-center justify-center min-h-[48px] px-gutter-md rounded-md bg-surface-card text-primary border border-primary font-label text-label-lg"
            >
              <span>{t(lang, 'editSymptoms')}</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('patient-consult')}
              className="inline-flex items-center justify-center min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
            >
              <span>{t(lang, 'callDoctor')}</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('patient-medicines')}
              className="col-span-2 inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-md rounded-md bg-success-container text-on-success-container border border-success font-label text-label-lg"
            >
              <span className="material-symbols-outlined">volume_up</span>
              <span>
                {t(lang, 'listenToPlan')} ({takenMeds}/{totalMeds})
              </span>
            </button>
          </footer>
        </article>

        {/* AUDIO SUMMARY SHORTCUT */}
        <button
          type="button"
          onClick={handleListenSummary}
          className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-lg rounded-md bg-surface-card text-primary border border-outline-variant font-label text-label-lg"
        >
          <span className="material-symbols-outlined">
            {isSpeaking ? 'graphic_eq' : 'record_voice_over'}
          </span>
          <span>{t(lang, 'listenHealthSummary')}</span>
        </button>

        {/* OWN LATEST VITALS ONLY */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-on-surface">
              {t(lang, 'yourLatestVitals')}
            </h2>
            <span className="font-mono text-mono-sm text-on-surface-muted">
              {patient.startedAgo}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm">
            <div className="p-gutter-sm rounded-sm bg-surface border border-outline-variant">
              <span className="font-label text-label-sm text-on-surface-muted">Blood Pressure</span>
              <p className="font-mono text-mono-md tabular-nums text-on-surface">
                {patient.vitals.bpSys}/{patient.vitals.bpDia}
              </p>
              <span className="font-label text-label-sm text-primary">
                {lang === 'hi' ? vitalEvals.bp.labelHi : vitalEvals.bp.labelEn}
              </span>
            </div>
            <div className="p-gutter-sm rounded-sm bg-surface border border-outline-variant">
              <span className="font-label text-label-sm text-on-surface-muted">Body Heat (°F)</span>
              <p className="font-mono text-mono-md tabular-nums text-on-surface">
                {patient.vitals.temp.toFixed(1)}°F
              </p>
              <span className="font-label text-label-sm text-primary">
                {lang === 'hi' ? vitalEvals.temp.labelHi : vitalEvals.temp.labelEn}
              </span>
            </div>
            <div className="p-gutter-sm rounded-sm bg-surface border border-outline-variant">
              <span className="font-label text-label-sm text-on-surface-muted">Oxygen (%)</span>
              <p className="font-mono text-mono-md tabular-nums text-on-surface">
                {patient.vitals.spo2}%
              </p>
              <span className="font-label text-label-sm text-primary">
                {lang === 'hi' ? vitalEvals.spo2.labelHi : vitalEvals.spo2.labelEn}
              </span>
            </div>
            <div className="p-gutter-sm rounded-sm bg-surface border border-outline-variant">
              <span className="font-label text-label-sm text-on-surface-muted">Heart Rate</span>
              <p className="font-mono text-mono-md tabular-nums text-on-surface">
                {patient.vitals.hr} bpm
              </p>
              <span className="font-label text-label-sm text-primary">
                {lang === 'hi' ? vitalEvals.hr.labelHi : vitalEvals.hr.labelEn}
              </span>
            </div>
          </div>
        </section>

        {/* ASSIGNED CARE TEAM & EMERGENCY */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <h2 className="font-title text-title-md text-on-surface">
            {t(lang, 'yourCareTeam')}
          </h2>
          <p className="font-body text-body-md text-on-surface-muted">
            Health Worker: <strong>{patient.workerName}</strong> ({patient.workerPhone})
            <br />
            Doctor: <strong>{carePlan?.doctorName || 'Dr. Ananya Verma'}</strong> • Past Visits:{' '}
            {patientVisits.length}
          </p>
          <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
            <a
              href={`tel:${patient.workerPhone.replace(/[^+\d]/g, '')}`}
              className="min-h-[48px] px-gutter-md rounded-md bg-surface-muted text-primary border border-primary font-label text-label-sm flex items-center justify-center gap-gutter-xs"
            >
              <span className="material-symbols-outlined text-title-md">call</span>
              <span>Call Worker</span>
            </a>
            <a
              href="tel:108"
              className="min-h-[48px] px-gutter-md rounded-md bg-critical text-on-critical font-label text-label-sm flex items-center justify-center gap-gutter-xs"
            >
              <span className="material-symbols-outlined text-title-md">emergency</span>
              <span>Call 108</span>
            </a>
          </div>
        </section>
      </main>

      <BottomNav />
    </div>
  );
};
