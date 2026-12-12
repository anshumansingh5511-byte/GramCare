import React, { useMemo, useState } from 'react';
import { BottomNav } from '../components/BottomNav';
import { GlobalHeader } from '../components/GlobalHeader';
import { useGramCare } from '../context/GramCareContext';
import { t } from '../lib/i18n';
import type { PatientRecord } from '../types/gramcare';

type FilterType = 'all' | 'critical' | 'pending' | 'conflict';

interface FrontlineQueueScreenProps {
  onStartNewTriage: () => void;
  onEditPatientTriage: (patientId: string) => void;
}

export const FrontlineQueueScreen: React.FC<FrontlineQueueScreenProps> = ({
  onStartNewTriage,
  onEditPatientTriage,
}) => {
  const {
    sortedPatients,
    snapshot,
    session,
    togglePinLock,
    setRoute,
    setConflictPatientId,
  } = useGramCare();

  const [filter, setFilter] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const lang = session.lang;

  const counts = useMemo(() => {
    const all = sortedPatients.length;
    const critical = sortedPatients.filter((p) => p.riskLevel === 'critical').length;
    const pending = sortedPatients.filter((p) => p.syncStatus === 'pending' || p.syncStatus === 'conflict').length;
    const conflict = sortedPatients.filter((p) => p.syncStatus === 'conflict').length;
    return { all, critical, pending, conflict };
  }, [sortedPatients]);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedPatients.filter((p) => {
      if (filter === 'critical' && p.riskLevel !== 'critical') return false;
      if (filter === 'pending' && p.syncStatus !== 'pending' && p.syncStatus !== 'conflict') return false;
      if (filter === 'conflict' && p.syncStatus !== 'conflict') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.village.toLowerCase().includes(q) ||
        p.chiefComplaint.toLowerCase().includes(q)
      );
    });
  }, [filter, searchQuery, sortedPatients]);

  const readAloudText =
    lang === 'hi'
      ? `रामपुर क्लिनिक में ${counts.all} मरीज़ प्रतीक्षा कर रहे हैं, जिनमें ${counts.critical} तुरंत देखने योग्य हैं।`
      : `Rampur clinic has ${counts.all} patients in queue, with ${counts.critical} urgent cases sorted first.`;

  const renderRiskBadge = (p: PatientRecord) => {
    if (p.riskLevel === 'critical') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-critical text-on-critical">
          <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
            emergency
          </span>
          <span className="font-label text-label-sm">URGENT</span>
        </span>
      );
    }
    if (p.riskLevel === 'high') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-high-container text-on-high-container border border-high">
          <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
            priority_high
          </span>
          <span className="font-label text-label-sm">CHECK SOON</span>
        </span>
      );
    }
    if (p.riskLevel === 'medium') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container border border-warning">
          <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
            schedule
          </span>
          <span className="font-label text-label-sm">MEDIUM</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container">
        <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
          check
        </span>
        <span className="font-label text-label-sm">ROUTINE</span>
      </span>
    );
  };

  const renderSyncBadge = (p: PatientRecord) => {
    if (p.syncStatus === 'conflict') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-surface-muted text-on-surface-muted">
          <span className="font-mono text-mono-sm tabular-nums">2 Copies</span>
        </span>
      );
    }
    if (p.syncStatus === 'pending') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container border border-warning">
          <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
            schedule_send
          </span>
          <span className="font-mono text-mono-sm tabular-nums">{t(lang, 'savedOnPhone')}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container border border-success">
        <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
          check_circle
        </span>
        <span className="font-label text-label-sm">Sent ✓</span>
      </span>
    );
  };

  return (
    <div className="min-h-screen max-w-[430px] mx-auto bg-surface flex flex-col">
      <GlobalHeader readAloudSummary={readAloudText} />

      <main className="flex-1 px-page-margin pt-gutter-lg pb-24 flex flex-col gap-gutter-lg">
        {/* TOP GREETING + LOCK STATUS + PRIMARY CTA */}
        <section className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <p className="font-body text-body-md text-on-surface-muted">
                {t(lang, 'clinicOffline')}
              </p>
              <h1 className="font-headline text-headline-lg-mobile text-on-surface">
                {t(lang, 'namaste')}
              </h1>
            </div>
            <button
              type="button"
              id="lock-btn"
              onClick={togglePinLock}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md rounded-md bg-surface-card text-on-surface border border-outline-variant font-label text-label-sm shrink-0"
            >
              <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                {session.isLocked ? 'lock' : 'fingerprint'}
              </span>
              <span>{session.isLocked ? t(lang, 'pinLocked') : t(lang, 'unlocked')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onStartNewTriage}
            className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              add_circle
            </span>
            <span>{t(lang, 'addNewPatient')}</span>
          </button>

          {/* Compact Offline Search */}
          <label className="relative flex items-center">
            <span className="material-symbols-outlined text-title-md text-on-surface-muted absolute left-3 pointer-events-none">
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'नाम या गाँव खोजें (ऑफलाइन)...'
                  : 'Search patient name or village (offline)...'
              }
              className="w-full min-h-[48px] pl-10 pr-gutter-md rounded-md bg-surface-card border border-outline-variant text-on-surface font-body text-body-md focus:border-primary focus:ring-primary"
            />
          </label>
        </section>

        {/* FILTER CHIPS */}
        <section aria-label="Queue filters">
          <div className="flex items-center gap-gutter-sm overflow-x-auto pb-gutter-xs" role="group">
            {(
              [
                { id: 'all', label: `${t(lang, 'all')} (${counts.all})` },
                { id: 'critical', label: `${t(lang, 'urgent')} (${counts.critical})` },
                { id: 'pending', label: `${t(lang, 'notSent')} (${counts.pending})` },
                { id: 'conflict', label: `${t(lang, 'twoEdits')} (${counts.conflict})` },
              ] as Array<{ id: FilterType; label: string }>
            ).map((chip) => {
              const active = filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(chip.id)}
                  className={`inline-flex items-center justify-center min-h-[48px] px-gutter-lg rounded-full font-label text-label-lg shrink-0 transition-colors duration-state-change ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-card text-on-surface border border-outline-variant'
                  }`}
                >
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* RISK-SORTED PATIENT QUEUE */}
        <section aria-label="Patients waiting" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-md text-on-surface">
              {t(lang, 'patientsWaiting')}
            </h2>
            <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
              {t(lang, 'savedOnPhone')}
            </span>
          </div>

          {filteredPatients.length === 0 ? (
            <div className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg text-center flex flex-col gap-gutter-sm">
              <p className="font-title text-title-md text-on-surface">No patients match this filter</p>
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSearchQuery('');
                }}
                className="min-h-[48px] px-gutter-md rounded-md bg-surface-muted text-primary font-label text-label-sm"
              >
                Show All Patients
              </button>
            </div>
          ) : (
            filteredPatients.map((patient) => {
              const hasCarePlan = snapshot.carePlans.some(
                (cp) => cp.patientId === patient.id && cp.doctorReplied,
              );

              if (patient.syncStatus === 'conflict') {
                return (
                  <article
                    key={patient.id}
                    className="bg-surface-card text-on-surface-card border border-warning rounded-md p-gutter-lg flex flex-col gap-gutter-md"
                  >
                    <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-sm bg-warning-container text-on-warning-container border border-warning">
                      <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                        warning
                      </span>
                      <span className="font-label text-label-sm">
                        {t(lang, 'twoSavedCopies')}
                      </span>
                    </div>
                    <header className="flex flex-col gap-gutter-xs">
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <h3 className="font-title text-title-md text-on-surface-card">
                          {patient.name}, {patient.age}
                          {patient.sex}
                        </h3>
                        {renderSyncBadge(patient)}
                      </div>
                      <p className="font-body text-body-md text-on-surface-muted">
                        {patient.chiefComplaint}
                      </p>
                      <p className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                        {patient.village} • BP {patient.vitals.bpSys}/{patient.vitals.bpDia} • {patient.vitals.temp}°F
                      </p>
                    </header>
                    <footer>
                      <button
                        type="button"
                        onClick={() => setConflictPatientId(patient.id)}
                        className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-md rounded-md bg-warning text-on-warning font-label text-label-lg"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          merge_type
                        </span>
                        <span>{t(lang, 'chooseRightCopy')}</span>
                      </button>
                    </footer>
                  </article>
                );
              }

              return (
                <article
                  key={patient.id}
                  className="bg-surface-card text-on-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md"
                >
                  <header className="flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
                      {renderRiskBadge(patient)}
                      {renderSyncBadge(patient)}
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <h3 className="font-title text-title-md text-on-surface-card">
                          {patient.name}, {patient.age}
                          {patient.sex}
                        </h3>
                        <span className="font-mono text-mono-sm text-on-surface-muted">
                          {patient.village}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-muted">
                        {patient.chiefComplaint}
                      </p>
                      <p className="font-mono text-mono-sm text-on-surface-muted tabular-nums mt-gutter-xs">
                        BP {patient.vitals.bpSys}/{patient.vitals.bpDia} • {patient.vitals.temp}°F • SpO2 {patient.vitals.spo2}%
                      </p>
                    </div>
                  </header>

                  {hasCarePlan ? (
                    <footer className="grid grid-cols-2 gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => setRoute('worker-plans', patient.id)}
                        className="col-span-2 inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-md rounded-md bg-success-container text-on-success-container border border-success font-label text-label-lg"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          volume_up
                        </span>
                        <span>{t(lang, 'listenToPlan')}</span>
                      </button>
                    </footer>
                  ) : (
                    <footer className="grid grid-cols-2 gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => onEditPatientTriage(patient.id)}
                        className="inline-flex items-center justify-center min-h-[48px] px-gutter-md rounded-md bg-surface-card text-primary border border-primary font-label text-label-lg"
                      >
                        <span>{t(lang, 'editInfo')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoute('worker-consult', patient.id)}
                        className="inline-flex items-center justify-center min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
                      >
                        <span>{t(lang, 'callDoctor')}</span>
                      </button>
                    </footer>
                  )}
                </article>
              );
            })
          )}
        </section>
      </main>

      <BottomNav />
    </div>
  );
};
