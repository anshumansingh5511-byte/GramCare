import React from 'react';
import { useGramCare } from '../context/GramCareContext';
import type { NetworkMode } from '../types/gramcare';

export const OutboxModal: React.FC = () => {
  const {
    outbox,
    session,
    snapshot,
    isSyncing,
    lastSyncNotice,
    outboxModalOpen,
    setOutboxModalOpen,
    setNetworkMode,
    flushOutboxNow,
    setRoute,
    signIn,
    signOut,
  } = useGramCare();

  if (!outboxModalOpen) return null;

  const visibleOutbox =
    session.role === 'patient'
      ? outbox.filter((o) => o.patientId === session.patientId)
      : outbox;
  const pendingPatients = (
    session.role === 'patient'
      ? snapshot.patients.filter((p) => p.id === session.patientId)
      : snapshot.patients
  ).filter((p) => p.syncStatus === 'pending');

  const handleSwitchPortal = (role: 'chw' | 'patient' | 'doctor') => {
    signIn({
      role,
      phoneOrId: role === 'doctor' ? 'DOC-101' : role === 'patient' ? '98260 55101' : '98260 44112',
      pin: '1234',
    });
    setOutboxModalOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/50 flex items-end sm:items-center justify-center p-gutter-md"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Outbox and Portal Settings"
    >
      <div className="w-full max-w-[430px] bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-outline-variant pb-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              {session.lang === 'hi' ? 'ऑफलाइन सिंक बॉक्स' : 'Offline Sync Outbox'}
            </h2>
            <p className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
              IndexedDB • {visibleOutbox.length} queued • {pendingPatients.length} pending
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOutboxModalOpen(false)}
            className="min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface flex items-center justify-center"
            aria-label="Close modal"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Network Simulator Controls */}
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-on-surface-muted">
            {session.lang === 'hi' ? 'नेटवर्क स्थिति चुनें' : 'Network Mode (2G / 4G / Offline)'}
          </span>
          <div className="grid grid-cols-3 gap-gutter-xs bg-surface-muted p-gutter-xs rounded-md">
            {(['4G', '2G', 'Offline'] as NetworkMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setNetworkMode(mode)}
                className={`min-h-[48px] rounded-sm font-label text-label-sm transition-colors duration-state-change ${
                  session.networkMode === mode
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-card text-on-surface border border-outline-variant'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {lastSyncNotice && (
          <div className="px-gutter-md py-gutter-sm rounded-sm bg-primary-container text-on-primary-container font-mono text-mono-sm">
            {lastSyncNotice}
          </div>
        )}

        {/* Queued Payloads */}
        <div className="flex flex-col gap-gutter-sm">
          <span className="font-label text-label-sm text-on-surface-muted">
            {session.lang === 'hi' ? 'फ़ोन में सुरक्षित कतार' : 'Queued Packets on Phone'}
          </span>
          {visibleOutbox.length === 0 && pendingPatients.length === 0 ? (
            <div className="p-gutter-md rounded-md bg-success-container text-on-success-container border border-success font-body text-body-md">
              All records are compressed and synced with Rampur PHC Server.
            </div>
          ) : (
            <>
              {visibleOutbox.map((item) => (
                <div
                  key={item.id}
                  className="p-gutter-sm rounded-md bg-surface border border-outline-variant flex items-center justify-between gap-gutter-sm"
                >
                  <div className="min-w-0">
                    <p className="font-title text-title-md text-on-surface truncate">
                      {item.patientName}
                    </p>
                    <p className="font-body text-body-md text-on-surface-muted truncate">
                      {item.summary}
                    </p>
                  </div>
                  <span className="px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container font-mono text-mono-sm tabular-nums shrink-0">
                    {item.gzipBytes}B GZIP
                  </span>
                </div>
              ))}
              {visibleOutbox.length === 0 &&
                pendingPatients.map((p) => (
                  <div
                    key={p.id}
                    className="p-gutter-sm rounded-md bg-surface border border-outline-variant flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-on-surface truncate">
                        {p.name}, {p.age}
                        {p.sex}
                      </p>
                      <p className="font-body text-body-md text-on-surface-muted truncate">
                        {p.chiefComplaint}
                      </p>
                    </div>
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container font-mono text-mono-sm shrink-0">
                      400B GZIP
                    </span>
                  </div>
                ))}
            </>
          )}
        </div>

        <button
          type="button"
          disabled={isSyncing || session.networkMode === 'Offline'}
          onClick={() => void flushOutboxNow()}
          className="min-h-[48px] w-full px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-50 flex items-center justify-center gap-gutter-sm"
        >
          <span className="material-symbols-outlined">sync</span>
          <span>
            {session.networkMode === 'Offline'
              ? 'Offline — Turn on 2G or 4G to Sync'
              : isSyncing
                ? 'Syncing Compressed Packets...'
                : 'Sync Outbox Now'}
          </span>
        </button>

        {/* Quick Portal Switcher */}
        <div className="border-t border-outline-variant pt-gutter-md flex flex-col gap-gutter-xs">
          {session.role !== 'patient' && (
            <>
              <span className="font-label text-label-sm text-on-surface-muted">
                Switch Role / View Portal
              </span>
              <div className="grid grid-cols-3 gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => handleSwitchPortal('chw')}
                  className="min-h-[48px] px-gutter-sm rounded-md bg-surface-muted text-on-surface border border-outline-variant font-label text-label-sm"
                >
                  CHW Mobile
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPortal('patient')}
                  className="min-h-[48px] px-gutter-sm rounded-md bg-surface-muted text-on-surface border border-outline-variant font-label text-label-sm"
                >
                  Patient View
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSwitchPortal('doctor');
                    setRoute('doctor-hub');
                  }}
                  className="min-h-[48px] px-gutter-sm rounded-md bg-primary-container text-on-primary-container border border-primary font-label text-label-sm"
                >
                  Doctor Hub
                </button>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setOutboxModalOpen(false);
              signOut();
            }}
            className="min-h-[48px] mt-gutter-xs w-full rounded-md bg-surface-card text-critical border border-critical font-label text-label-sm"
          >
            Sign Out to Login Screen
          </button>
        </div>
      </div>
    </div>
  );
};
