import React from 'react';
import { useGramCare } from '../context/GramCareContext';
import { speakClinicalText } from '../lib/audio';
import type { NetworkMode } from '../types/gramcare';

interface GlobalHeaderProps {
  readAloudSummary?: string;
}

export const GlobalHeader: React.FC<GlobalHeaderProps> = ({ readAloudSummary }) => {
  const {
    session,
    snapshot,
    outbox,
    isSyncing,
    lastSyncNotice,
    toggleLanguage,
    setNetworkMode,
    setOutboxModalOpen,
    signOut,
  } = useGramCare();

  const scopedPatients =
    session.role === 'patient'
      ? snapshot.patients.filter((p) => p.id === session.patientId)
      : snapshot.patients;
  const scopedOutbox =
    session.role === 'patient'
      ? outbox.filter((o) => o.patientId === session.patientId)
      : outbox;

  const pendingPatients = scopedPatients.filter(
    (p) => p.syncStatus === 'pending' || p.syncStatus === 'conflict',
  );
  const savedCount = Math.max(scopedOutbox.length, pendingPatients.length);
  const urgentPending = pendingPatients.filter((p) => p.riskLevel === 'critical').length;

  const cycleNetwork = () => {
    const order: NetworkMode[] = ['2G', '4G', 'Offline'];
    const idx = order.indexOf(session.networkMode);
    setNetworkMode(order[(idx + 1) % order.length]);
  };

  const netBadgeStyle =
    session.networkMode === '4G'
      ? 'bg-success-container text-on-success-container border border-success'
      : session.networkMode === 'Offline'
        ? 'bg-critical-container text-on-critical-container border border-critical'
        : 'bg-slate text-on-slate';

  const netIcon =
    session.networkMode === '4G'
      ? 'signal_cellular_4_bar'
      : session.networkMode === 'Offline'
        ? 'signal_cellular_off'
        : 'signal_cellular_alt_2_bar';

  const netLabel =
    session.networkMode === '4G'
      ? session.lang === 'hi'
        ? 'तेज़ सिग्नल (4G)'
        : 'Fast Signal (4G)'
      : session.networkMode === 'Offline'
        ? session.lang === 'hi'
          ? 'ऑफलाइन (कोई सिग्नल नहीं)'
          : 'No Signal (Offline)'
        : session.lang === 'hi'
          ? 'धीमा सिग्नल (2G)'
          : 'Slow Signal (2G)';

  const handleLanguageAndSpeak = () => {
    const nextLang = session.lang === 'en' ? 'hi' : 'en';
    toggleLanguage();
    if (readAloudSummary) {
      speakClinicalText(
        readAloudSummary,
        nextLang,
        () => undefined,
        () => undefined,
      );
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-surface-card border-b border-outline-variant px-page-margin py-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-xs">
        <div className="flex items-center gap-gutter-xs flex-wrap">
          <button
            type="button"
            onClick={cycleNetwork}
            title="Tap to simulate 2G / 4G / Offline"
            className={`inline-flex items-center gap-gutter-xs min-h-[36px] px-gutter-sm py-gutter-xs rounded-full transition-colors duration-state-change ${netBadgeStyle}`}
          >
            <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
              {netIcon}
            </span>
            <span className="font-mono text-mono-sm tabular-nums">{netLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => setOutboxModalOpen(true)}
            className={`inline-flex items-center gap-gutter-xs min-h-[36px] px-gutter-sm py-gutter-xs rounded-full border transition-colors duration-state-change ${
              savedCount > 0
                ? 'bg-warning-container text-on-warning-container border-warning'
                : 'bg-success-container text-on-success-container border-success'
            }`}
            aria-label="Open offline sync outbox and settings"
          >
            <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
              {savedCount > 0 ? 'sync_problem' : 'cloud_done'}
            </span>
            <span className="font-mono text-mono-sm tabular-nums">
              {savedCount > 0
                ? session.lang === 'hi'
                  ? `${savedCount} सेव • ${urgentPending} आपात`
                  : `${savedCount} Saved • ${urgentPending} Urgent`
                : session.lang === 'hi'
                  ? 'सभी सिंक ✓'
                  : 'All Synced ✓'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-gutter-xs shrink-0">
          <button
            type="button"
            onClick={() => setOutboxModalOpen(true)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-muted text-on-surface-muted border border-outline-variant"
            title="Battery Saver & Portal Switch"
            aria-label="Sync and Portal Menu"
          >
            <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
              battery_saver
            </span>
          </button>
          <button
            type="button"
            id="lang-toggle-btn"
            onClick={handleLanguageAndSpeak}
            className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md rounded-full bg-surface-muted text-on-surface border border-outline-variant font-label text-label-sm"
            aria-label="Toggle language and read aloud"
          >
            <span className="font-label text-label-sm">
              {session.lang === 'hi' ? 'हिं / EN' : 'EN / हिं'}
            </span>
            <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
              volume_up
            </span>
          </button>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full bg-surface-muted text-on-surface-muted border border-outline-variant hover:text-critical"
            title="Sign Out to Login Screen"
            aria-label="Sign Out"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              logout
            </span>
          </button>
        </div>
      </div>

      {(session.networkMode === 'Offline' ||
        isSyncing ||
        scopedOutbox.length > 0 ||
        lastSyncNotice) && (
        <div
          role="status"
          className={`mt-gutter-xs px-gutter-sm py-gutter-xs rounded-sm border font-mono text-mono-sm flex items-center justify-between gap-gutter-xs ${
            isSyncing
              ? 'bg-primary-container text-on-primary-container border-primary'
              : session.networkMode === 'Offline' || scopedOutbox.length > 0
                ? 'bg-warning-container text-on-warning-container border-warning'
                : 'bg-success-container text-on-success-container border-success'
          }`}
        >
          <span className="truncate">
            {isSyncing
              ? session.lang === 'hi'
                ? 'सिग्नल मिला • डेटा ऑटो-सिंक हो रहा है...'
                : 'Signal restored • Auto-syncing saved records...'
              : session.networkMode === 'Offline'
                ? session.lang === 'hi'
                  ? `ऑफलाइन फील्ड मोड • ${scopedOutbox.length} रिकॉर्ड फ़ोन पर सुरक्षित`
                  : `Offline Field Mode • ${scopedOutbox.length} record(s) preserved on phone`
                : scopedOutbox.length > 0
                  ? session.lang === 'hi'
                    ? `${scopedOutbox.length} रिकॉर्ड ऑटो-सिंक के लिए तैयार`
                    : `${scopedOutbox.length} record(s) queued for auto-sync`
                  : lastSyncNotice}
          </span>
        </div>
      )}
    </header>
  );
};
