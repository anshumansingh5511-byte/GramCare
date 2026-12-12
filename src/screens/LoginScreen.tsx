import React, { useState } from 'react';
import { useGramCare } from '../context/GramCareContext';
import { speakClinicalText } from '../lib/audio';
import { t } from '../lib/i18n';
import type { UserRole } from '../types/gramcare';

export const LoginScreen: React.FC = () => {
  const { session, signIn, toggleLanguage } = useGramCare();
  const [role, setRole] = useState<UserRole>(session.role === 'patient' ? 'patient' : 'chw');
  const [phoneOrId, setPhoneOrId] = useState(
    session.role === 'patient' ? '98260 55101' : '98260 44112',
  );
  const [pin, setPin] = useState('1234');
  const [error, setError] = useState('');
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  const lang = session.lang;

  const handleSelectRole = (nextRole: UserRole) => {
    setRole(nextRole);
    setError('');
    if (nextRole === 'chw') setPhoneOrId('98260 44112');
    else if (nextRole === 'patient') setPhoneOrId('98260 55101');
    else setPhoneOrId('DOC-101');
  };

  const handleLanguageAndRead = () => {
    const nextLang = lang === 'en' ? 'hi' : 'en';
    toggleLanguage();
    const promptText =
      nextLang === 'hi'
        ? 'ग्रामकेयर में स्वागत है। बिना इंटरनेट के भी आसान स्वास्थ्य देखभाल। अपनी भूमिका चुनें और साइन इन करें।'
        : 'Welcome to GramCare. Simple health care, even without internet. Choose your role and sign in.';
    speakClinicalText(
      promptText,
      nextLang,
      () => undefined,
      () => undefined,
    );
  };

  const handleSignIn = (e?: React.FormEvent) => {
    e?.preventDefault();
    const res = signIn({ role, phoneOrId, pin });
    if (!res.ok && res.error) {
      setError(res.error);
    }
  };

  const handleFingerprint = () => {
    const res = signIn({ role, phoneOrId, pin: '1234' });
    if (!res.ok && res.error) setError(res.error);
  };

  const phoneLabel =
    role === 'chw'
      ? t(lang, 'phoneOrWorkerId')
      : role === 'patient'
        ? t(lang, 'yourPhone')
        : t(lang, 'doctorId');

  return (
    <div className="min-h-screen max-w-[430px] mx-auto bg-surface flex flex-col">
      {/* SIMPLE TOP STATUS BAR */}
      <header className="bg-surface-card border-b border-outline-variant px-page-margin py-gutter-sm flex items-center justify-between gap-gutter-sm">
        <span
          className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container border border-success"
          role="status"
        >
          <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
            offline_pin
          </span>
          <span className="font-label text-label-sm">{t(lang, 'worksOffline')}</span>
        </span>

        <button
          type="button"
          id="login-lang-btn"
          onClick={handleLanguageAndRead}
          className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md rounded-full bg-surface-muted text-on-surface border border-outline-variant font-label text-label-sm"
          aria-label="Switch language and listen"
        >
          <span id="login-lang-label">{lang === 'hi' ? 'हिं / EN' : 'EN / हिं'}</span>
          <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
            volume_up
          </span>
        </button>
      </header>

      {/* MAIN LOGIN CONTENT */}
      <main className="flex-1 px-page-margin py-gutter-xl flex flex-col justify-center gap-gutter-xl">
        {/* BRAND & PLAIN WELCOME */}
        <section className="flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-16 h-16 rounded-lg bg-primary text-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
              local_hospital
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile text-on-surface">
            {t(lang, 'welcomeTitle')}
          </h1>
          <p className="font-body text-body-lg text-on-surface-muted">{t(lang, 'welcomeSub')}</p>
        </section>

        {/* LOGIN CARD */}
        <form
          onSubmit={handleSignIn}
          className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-lg"
        >
          {/* WHO IS SIGNING IN? */}
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-muted">
              {t(lang, 'whoAreYou')}
            </span>
            <div className="grid grid-cols-2 gap-gutter-sm" role="group" aria-label="Select user role">
              <button
                type="button"
                aria-pressed={role === 'chw'}
                onClick={() => handleSelectRole('chw')}
                className={`min-h-[48px] px-gutter-md rounded-md font-label text-label-lg flex items-center justify-center gap-gutter-xs transition-colors duration-state-change ${
                  role === 'chw'
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-muted text-on-surface border border-outline-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  badge
                </span>
                <span>{t(lang, 'healthWorker')}</span>
              </button>

              <button
                type="button"
                aria-pressed={role === 'patient'}
                onClick={() => handleSelectRole('patient')}
                className={`min-h-[48px] px-gutter-md rounded-md font-label text-label-lg flex items-center justify-center gap-gutter-xs transition-colors duration-state-change ${
                  role === 'patient'
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-muted text-on-surface border border-outline-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  person
                </span>
                <span>{t(lang, 'patient')}</span>
              </button>
            </div>
          </div>

          {/* PHONE OR WORKER ID */}
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="phone-input" className="font-label text-label-lg text-on-surface">
              {phoneLabel}
            </label>
            <input
              id="phone-input"
              type="tel"
              value={phoneOrId}
              onChange={(e) => setPhoneOrId(e.target.value)}
              placeholder="Enter 10-digit mobile number"
              className="w-full min-h-[52px] px-gutter-md rounded-md border border-outline bg-surface text-on-surface font-mono text-mono-md tabular-nums focus:border-primary focus:ring-primary"
            />
            {role === 'patient' ? (
              <p className="font-body text-body-md text-on-surface-muted">
                Demo Patient Mobile: <span className="font-mono">98260 55101</span> • PIN:{' '}
                <span className="font-mono">1234</span>
              </p>
            ) : (
              <p className="font-body text-body-md text-on-surface-muted">
                Demo Worker Mobile: <span className="font-mono">98260 44112</span> • PIN:{' '}
                <span className="font-mono">1234</span>
              </p>
            )}
          </div>

          {/* 4-DIGIT PIN */}
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <label htmlFor="pin-input" className="font-label text-label-lg text-on-surface">
                {t(lang, 'pinLabel')}
              </label>
              <button
                type="button"
                onClick={() => setShowForgotHelp((v) => !v)}
                className="font-body text-body-md text-primary underline"
              >
                {t(lang, 'forgotPin')}
              </button>
            </div>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError('');
              }}
              placeholder="••••"
              className="w-full min-h-[52px] px-gutter-md rounded-md border border-outline bg-surface text-on-surface font-mono text-headline-md tracking-widest focus:border-primary focus:ring-primary"
            />
            {showForgotHelp && (
              <div className="p-gutter-sm rounded-sm bg-primary-container text-on-primary-container font-body text-body-md">
                Offline Demo PIN is <strong className="font-mono">1234</strong>. Ask your PHC supervisor if you need a new offline key.
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-gutter-sm rounded-sm bg-critical-container text-on-critical-container border border-critical font-label text-label-sm"
            >
              {error}
            </div>
          )}

          {/* PRIMARY SIGN IN BUTTON */}
          <button
            type="submit"
            id="signin-cta"
            className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[52px] px-gutter-lg py-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              login
            </span>
            <span>
              {t(lang, 'signIn')} ({role === 'patient' ? t(lang, 'patient') : t(lang, 'healthWorker')})
            </span>
          </button>

          {/* 1-TAP FINGERPRINT UNLOCK */}
          <button
            type="button"
            onClick={handleFingerprint}
            className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[52px] px-gutter-lg py-gutter-md rounded-md bg-surface-card text-primary border border-primary font-label text-label-lg"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              fingerprint
            </span>
            <span>{t(lang, 'fingerprintUnlock')}</span>
          </button>
        </form>

        {/* SIMPLE REASSURANCE FOOTER + OPTIONAL SPECIALIST HUB LINK */}
        <div className="flex flex-col items-center gap-gutter-sm text-center">
          <p className="font-body text-body-md text-on-surface-muted">{t(lang, 'reassurance')}</p>
          <button
            type="button"
            onClick={() => signIn({ role: 'doctor', phoneOrId: 'DOC-101', pin: '1234' })}
            className="font-label text-label-sm text-primary underline min-h-[40px] px-gutter-sm"
          >
            Clinic Specialist? Open Doctor Hub →
          </button>
        </div>
      </main>
    </div>
  );
};
