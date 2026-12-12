import React, { useState } from 'react';
import { useGramCare } from '../context/GramCareContext';

export const PinLockOverlay: React.FC = () => {
  const { session, unlockWithPinOrBio } = useGramCare();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  if (!session.isAuthenticated || !session.isLocked) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockWithPinOrBio(pin)) {
      setError('Enter 4-digit PIN (demo: 1234)');
    } else {
      setPin('');
      setError('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-surface flex items-center justify-center p-gutter-lg"
      role="dialog"
      aria-modal="true"
      aria-label="PIN Locked Screen"
    >
      <div className="w-full max-w-[390px] bg-surface-card border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg text-center">
        <div className="w-16 h-16 mx-auto rounded-lg bg-primary-container text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-headline-lg">lock</span>
        </div>
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Session PIN Locked</h2>
          <p className="font-body text-body-md text-on-surface-muted mt-gutter-xs">
            Patient records remain saved offline on this phone.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md text-left">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface">Enter 4-Digit PIN (1234)</span>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError('');
              }}
              placeholder="••••"
              className="w-full min-h-[52px] px-gutter-md rounded-md border border-outline bg-surface font-mono text-headline-md tracking-widest text-center"
            />
          </label>
          {error && <p className="font-label text-label-sm text-critical">{error}</p>}
          <button
            type="submit"
            className="min-h-[52px] w-full rounded-md bg-primary text-on-primary font-label text-label-lg"
          >
            Unlock with PIN
          </button>
        </form>

        <button
          type="button"
          onClick={() => unlockWithPinOrBio(undefined, true)}
          className="min-h-[52px] w-full rounded-md bg-surface-card text-primary border border-primary font-label text-label-lg flex items-center justify-center gap-gutter-sm"
        >
          <span className="material-symbols-outlined">fingerprint</span>
          <span>Tap to Unlock with Fingerprint</span>
        </button>
      </div>
    </div>
  );
};
