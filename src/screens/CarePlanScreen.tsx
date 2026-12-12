import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '../components/BottomNav';
import { GlobalHeader } from '../components/GlobalHeader';
import { useGramCare } from '../context/GramCareContext';
import { formatMmSs, speakClinicalText, type PlaybackHandle } from '../lib/audio';
import { t } from '../lib/i18n';

interface CarePlanScreenProps {
  scope?: 'worker' | 'patient';
}

export const CarePlanScreen: React.FC<CarePlanScreenProps> = ({ scope = 'worker' }) => {
  const {
    sortedPatients,
    selectedPatient,
    setSelectedPatientId,
    snapshot,
    session,
    toggleDoseAdherence,
    setRoute,
  } = useGramCare();

  const lang = session.lang;
  const isPatientScope = scope === 'patient';
  const activePatient = isPatientScope
    ? sortedPatients.find((p) => p.id === session.patientId) || sortedPatients[0]
    : sortedPatients.find((p) => p.id === selectedPatient.id) ||
      sortedPatients.find((p) => p.id === 'gc-4088') ||
      selectedPatient;

  const carePlan = useMemo(
    () => snapshot.carePlans.find((c) => c.patientId === activePatient.id),
    [activePatient.id, snapshot.carePlans],
  );

  const patientVisits = useMemo(
    () => snapshot.visits.filter((v) => v.patientId === activePatient.id),
    [activePatient.id, snapshot.visits],
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [progressRatio, setProgressRatio] = useState(0.33);
  const [elapsedSec, setElapsedSec] = useState(14);
  const [totalSec, setTotalSec] = useState(42);
  const [showPastVisits, setShowPastVisits] = useState(false);
  const playbackRef = useRef<PlaybackHandle | null>(null);

  useEffect(() => {
    return () => {
      playbackRef.current?.stop();
    };
  }, []);

  const handleTogglePlay = () => {
    if (isPlaying) {
      playbackRef.current?.stop();
      setIsPlaying(false);
      return;
    }
    const script =
      lang === 'hi'
        ? carePlan?.hindiScript ||
          `${activePatient.name} जी, अपनी दवाई समय पर लें और किसी भी खतरे के लक्षण पर तुरंत क्लिनिक आएं।`
        : carePlan?.englishScript ||
          `${activePatient.name}, take your prescribed medicine on time and return immediately for any danger signs.`;

    setIsPlaying(true);
    playbackRef.current = speakClinicalText(
      script,
      lang,
      (ratio, elapsed, total) => {
        setProgressRatio(ratio);
        setElapsedSec(elapsed);
        setTotalSec(total);
      },
      () => {
        setIsPlaying(false);
      },
    );
  };

  const medicines = carePlan?.medicines || [];
  const getSlotStyle = (slot: string, index: number) => {
    if (slot.includes('Afternoon') || index === 1) {
      return {
        bg: 'bg-high-container text-on-high-container',
        icon: 'light_mode',
      };
    }
    if (slot.includes('Evening') || slot.includes('Night') || index === 2) {
      return {
        bg: 'bg-slate-container text-on-slate-container',
        icon: 'bedtime',
      };
    }
    return {
      bg: 'bg-warning-container text-on-warning-container',
      icon: 'wb_sunny',
    };
  };

  return (
    <div className="min-h-screen max-w-[430px] mx-auto bg-surface flex flex-col">
      <GlobalHeader
        readAloudSummary={carePlan?.englishScript || `Medicine plan for ${activePatient.name}`}
      />

      <main className="flex-1 px-page-margin pt-gutter-lg pb-24 flex flex-col gap-gutter-lg">
        {/* Patient switcher for CHW */}
        {!isPatientScope && (
          <label className="bg-surface-card border border-outline-variant rounded-md p-gutter-sm flex items-center gap-gutter-sm">
            <span className="font-label text-label-sm text-on-surface-muted shrink-0">
              Patient Plan:
            </span>
            <select
              value={activePatient.id}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="flex-1 min-h-[44px] rounded-sm border border-outline-variant bg-surface font-body text-body-md"
            >
              {sortedPatients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {p.age}
                  {p.sex} ({p.village})
                </option>
              ))}
            </select>
          </label>
        )}

        {/* CARE PLAN HEADER + AUDIO PLAYBACK */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container border border-success mb-gutter-xs">
                <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                  offline_pin
                </span>
                <span className="font-label text-label-sm">{t(lang, 'savedOnPhone')}</span>
              </span>
              <h1 className="font-headline text-headline-lg-mobile text-on-surface">
                {t(lang, 'yourMedicinePlan')}
              </h1>
              <p className="font-body text-body-md text-on-surface-muted">
                {activePatient.name}, {activePatient.age}
                {activePatient.sex} • From {carePlan?.doctorName || 'Dr. Ananya Verma'}
              </p>
            </div>
          </div>

          <button
            type="button"
            id="play-audio-btn"
            onClick={handleTogglePlay}
            className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[52px] px-gutter-lg py-gutter-md rounded-md bg-success text-on-success font-label text-label-lg"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {isPlaying ? 'pause_circle' : 'volume_up'}
            </span>
            <span id="play-audio-label">
              {isPlaying
                ? `${t(lang, 'pauseInstructions')} (${lang === 'hi' ? 'हिन्दी' : 'Hindi / EN'})`
                : `${t(lang, 'listenInstructions')} (${lang === 'hi' ? 'हिन्दी' : 'Hindi'})`}
            </span>
          </button>

          <div className="flex flex-col gap-gutter-xs">
            <div className="w-full h-2.5 rounded-full bg-surface-muted overflow-hidden">
              <div
                id="audio-progress"
                className="h-full bg-success rounded-full transition-all duration-150"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono text-mono-sm text-on-surface-muted tabular-nums">
              <span id="audio-time">
                {formatMmSs(elapsedSec)} / {formatMmSs(totalSec)}
              </span>
              <span>{lang === 'hi' ? 'हिन्दी • फ़ोन पर सेव' : 'Hindi • Saved on Phone'}</span>
            </div>
          </div>
        </section>

        {/* VISUAL DOSAGE TIMELINE */}
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-on-surface">
            {t(lang, 'whenToTake')}
          </h2>

          {medicines.length === 0 ? (
            <div className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
              <p className="font-title text-title-md text-on-surface">
                Waiting for Doctor&apos;s Medicine Plan
              </p>
              <p className="font-body text-body-md text-on-surface-muted">
                Once Dr. Ananya Verma sends the prescription from the Specialist Hub, your morning/afternoon/evening schedule will appear here automatically.
              </p>
            </div>
          ) : (
            medicines.map((med, idx) => {
              const style = getSlotStyle(med.slot, idx);
              const taken = Boolean(carePlan?.adherence?.[med.id]);
              return (
                <article
                  key={med.id}
                  className={`bg-surface-card border rounded-md p-gutter-lg flex items-center gap-gutter-md transition-colors duration-state-change ${
                    taken ? 'border-success bg-success-container/20' : 'border-outline-variant'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-md flex items-center justify-center shrink-0 ${style.bg}`}
                  >
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      {style.icon}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <h3 className="font-title text-title-md text-on-surface truncate">
                        {med.slot}
                      </h3>
                      <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm shrink-0">
                        {med.badge}
                      </span>
                    </div>
                    <p className="font-label text-label-sm text-primary">{med.name}</p>
                    <p className="font-body text-body-md text-on-surface-muted">{med.note}</p>
                    <button
                      type="button"
                      onClick={() => void toggleDoseAdherence(activePatient.id, med.id)}
                      className={`mt-gutter-sm min-h-[44px] px-gutter-md rounded-md font-label text-label-sm inline-flex items-center gap-gutter-xs ${
                        taken
                          ? 'bg-success text-on-success'
                          : 'bg-surface-muted text-on-surface border border-outline-variant'
                      }`}
                    >
                      <span className="material-symbols-outlined text-title-md">
                        {taken ? 'check_circle' : 'radio_button_unchecked'}
                      </span>
                      <span>{taken ? 'Dose Taken ✓' : 'Mark Dose Taken'}</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* CHW Instructions if available */}
        {carePlan?.instructionsChw && (
          <section className="bg-primary-container/50 border border-primary rounded-md p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-primary">
              Doctor&apos;s Note for Health Worker
            </span>
            <p className="font-body text-body-md text-on-surface">{carePlan.instructionsChw}</p>
          </section>
        )}

        {/* WARNING SIGNS RED CALLOUT BOX */}
        <section
          className="bg-critical-container border border-critical rounded-md p-gutter-lg flex flex-col gap-gutter-md"
          role="alert"
        >
          <div className="flex items-start gap-gutter-sm">
            <span
              className="material-symbols-outlined text-on-critical-container text-headline-md shrink-0"
              aria-hidden="true"
            >
              emergency
            </span>
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-on-critical-container">
                {t(lang, 'dangerSigns')}
              </h2>
              <p className="font-body text-body-md text-on-critical-container">
                {t(lang, 'dangerDesc')}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between flex-wrap gap-gutter-sm text-on-critical-container font-label text-label-sm">
            <div className="flex items-center gap-gutter-md">
              <span className="inline-flex items-center gap-gutter-xs">
                <span className="material-symbols-outlined text-title-md">thermostat</span>
                <span>High Fever</span>
              </span>
              <span className="inline-flex items-center gap-gutter-xs">
                <span className="material-symbols-outlined text-title-md">pulmonology</span>
                <span>Hard to Breathe</span>
              </span>
            </div>
            <a
              href="tel:108"
              className="min-h-[44px] px-gutter-md rounded-md bg-critical text-on-critical inline-flex items-center gap-gutter-xs"
            >
              <span className="material-symbols-outlined text-title-md">call</span>
              <span>Call 108</span>
            </a>
          </div>
        </section>

        {/* CLOSED-LOOP FOLLOW-UP TRACKER STEPPER */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-on-surface">
            {t(lang, 'visitProgress')}
          </h2>

          <div className="grid grid-cols-3 gap-gutter-xs text-center">
            <div className="flex flex-col items-center gap-gutter-xs p-gutter-sm rounded-sm bg-success-container text-on-success-container">
              <span className="material-symbols-outlined">check_circle</span>
              <span className="font-label text-label-sm">Sent to Doctor ✓</span>
            </div>
            <div
              className={`flex flex-col items-center gap-gutter-xs p-gutter-sm rounded-sm ${
                carePlan?.doctorReplied
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-surface-muted text-on-surface-muted'
              }`}
            >
              <span className="material-symbols-outlined">
                {carePlan?.doctorReplied ? 'check_circle' : 'schedule'}
              </span>
              <span className="font-label text-label-sm">
                {carePlan?.doctorReplied ? 'Doctor Replied ✓' : 'Waiting Reply'}
              </span>
            </div>
            <div
              className={`flex flex-col items-center gap-gutter-xs p-gutter-sm rounded-sm border ${
                carePlan?.referralStatus === 'Send to District Hospital Now'
                  ? 'bg-critical-container text-on-critical-container border-critical'
                  : 'bg-primary-container text-on-primary-container border-primary'
              }`}
            >
              <span className="material-symbols-outlined">event</span>
              <span className="font-label text-label-sm">
                {carePlan?.nextCheckLabel || 'Next Check: 3 Days'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPastVisits((v) => !v)}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-md rounded-md bg-surface-muted text-primary font-label text-label-lg"
          >
            <span className="material-symbols-outlined">history</span>
            <span>
              {t(lang, 'seePastVisits')} ({patientVisits.length})
            </span>
          </button>

          {showPastVisits && (
            <div className="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
              {patientVisits.length === 0 ? (
                <p className="font-body text-body-md text-on-surface-muted">
                  No earlier visits recorded yet.
                </p>
              ) : (
                patientVisits.map((v) => (
                  <div
                    key={v.id}
                    className="p-gutter-sm rounded-sm bg-surface border border-outline-variant flex flex-col gap-gutter-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-title text-title-md text-on-surface">{v.title}</span>
                      <span className="font-mono text-mono-sm text-on-surface-muted">
                        {v.displayDate}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-muted">{v.summary}</p>
                    <p className="font-mono text-mono-sm text-primary">{v.vitalsSummary}</p>
                  </div>
                ))
              )}
              <button
                type="button"
                onClick={() => setRoute(isPatientScope ? 'patient-home' : 'worker-queue')}
                className="min-h-[44px] rounded-md bg-surface-card border border-outline text-on-surface font-label text-label-sm"
              >
                {isPatientScope ? 'Back to My Health Home' : 'Back to Patient Queue'}
              </button>
            </div>
          )}
        </section>
      </main>

      <BottomNav />
    </div>
  );
};
