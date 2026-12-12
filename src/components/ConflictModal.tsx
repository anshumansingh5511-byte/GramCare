import React from 'react';
import { useGramCare } from '../context/GramCareContext';

export const ConflictModal: React.FC = () => {
  const { snapshot, conflictPatientId, setConflictPatientId, resolveConflict } = useGramCare();

  if (!conflictPatientId) return null;
  const patient = snapshot.patients.find((p) => p.id === conflictPatientId);
  if (!patient || !patient.conflictCopy) return null;

  const { localCopy, serverCopy } = patient.conflictCopy;

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/50 flex items-end sm:items-center justify-center p-gutter-md"
      role="dialog"
      aria-modal="true"
      aria-label="Resolve two saved copies"
    >
      <div className="w-full max-w-[460px] bg-surface-card border border-warning rounded-md p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-gutter-sm">
          <div>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container border border-warning font-label text-label-sm mb-gutter-xs">
              <span className="material-symbols-outlined text-label-sm">warning</span>
              <span>Two Saved Copies</span>
            </span>
            <h2 className="font-headline text-headline-md text-on-surface">
              {patient.name}, {patient.age}
              {patient.sex}
            </h2>
            <p className="font-body text-body-md text-on-surface-muted">
              Compare the edit made offline on this phone against the clinic copy and choose which one to keep.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConflictPatientId(null)}
            className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface flex items-center justify-center"
            aria-label="Close conflict dialog"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Copy A: Phone */}
        <div className="p-gutter-md rounded-md bg-primary-container/50 border border-primary flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-sm text-primary">{localCopy.label}</span>
            <span className="font-mono text-mono-sm text-on-surface-muted">{localCopy.updatedAt}</span>
          </div>
          <p className="font-mono text-mono-sm text-on-surface tabular-nums">
            BP {localCopy.vitals.bpSys}/{localCopy.vitals.bpDia} • {localCopy.vitals.temp}°F • SpO2 {localCopy.vitals.spo2}%
          </p>
          <p className="font-body text-body-md text-on-surface">{localCopy.note}</p>
          <button
            type="button"
            onClick={() => void resolveConflict(patient.id, 'local')}
            className="mt-gutter-xs min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
          >
            Keep Phone Copy (Recommended)
          </button>
        </div>

        {/* Copy B: Server */}
        <div className="p-gutter-md rounded-md bg-surface border border-outline-variant flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-sm text-on-surface">{serverCopy.label}</span>
            <span className="font-mono text-mono-sm text-on-surface-muted">{serverCopy.updatedAt}</span>
          </div>
          <p className="font-mono text-mono-sm text-on-surface tabular-nums">
            BP {serverCopy.vitals.bpSys}/{serverCopy.vitals.bpDia} • {serverCopy.vitals.temp}°F • SpO2 {serverCopy.vitals.spo2}%
          </p>
          <p className="font-body text-body-md text-on-surface-muted">{serverCopy.note}</p>
          <button
            type="button"
            onClick={() => void resolveConflict(patient.id, 'server')}
            className="mt-gutter-xs min-h-[48px] px-gutter-md rounded-md bg-surface-card text-on-surface border border-outline font-label text-label-lg"
          >
            Keep Clinic Server Copy
          </button>
        </div>

        <button
          type="button"
          onClick={() => void resolveConflict(patient.id, 'merged')}
          className="min-h-[48px] px-gutter-md rounded-md bg-warning text-on-warning font-label text-label-lg flex items-center justify-center gap-gutter-xs"
        >
          <span className="material-symbols-outlined">merge_type</span>
          <span>Combine Both Notes &amp; Latest Vitals</span>
        </button>
      </div>
    </div>
  );
};
