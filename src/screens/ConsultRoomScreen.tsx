import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '../components/BottomNav';
import { GlobalHeader } from '../components/GlobalHeader';
import { useGramCare } from '../context/GramCareContext';
import { formatMmSs, speakClinicalText, startAudioRecorder } from '../lib/audio';
import { t } from '../lib/i18n';
import type { NetworkMode } from '../types/gramcare';

interface ConsultRoomScreenProps {
  scope?: 'worker' | 'patient';
}

export const ConsultRoomScreen: React.FC<ConsultRoomScreenProps> = ({ scope = 'worker' }) => {
  const {
    sortedPatients,
    selectedPatient,
    setSelectedPatientId,
    snapshot,
    session,
    setNetworkMode,
    sendMessage,
    answerDoctorQuestion,
  } = useGramCare();

  const lang = session.lang;
  const isPatientScope = scope === 'patient';
  const [collapsed, setCollapsed] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState('');
  const [callSeconds, setCallSeconds] = useState(134); // 02:14
  const [callMuted, setCallMuted] = useState(false);
  const [videoLive, setVideoLive] = useState(false);
  const [phoneFallbackBanner, setPhoneFallbackBanner] = useState(false);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [qaDrafts, setQaDrafts] = useState<Record<string, string>>({});
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const recorderRef = useRef<{ stop: () => Promise<{ audioUrl: string; duration: string }> } | null>(
    null,
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const patientMessages = useMemo(
    () => snapshot.messages.filter((m) => m.patientId === selectedPatient.id),
    [selectedPatient.id, snapshot.messages],
  );

  // Live call timer when connected on 4G or 2G
  useEffect(() => {
    if (session.networkMode === 'Offline') return;
    const id = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [session.networkMode]);

  // Clean up camera preview when leaving 4G video
  useEffect(() => {
    if (session.networkMode !== '4G' || !videoLive) {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      return;
    }
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: true, audio: false })
        .then((stream) => {
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        })
        .catch(() => {
          // Graceful clinical preview fallback when no webcam is attached
        });
    }
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, [session.networkMode, videoLive]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = replyText.trim();
    if (!text) return;
    setReplyText('');
    const res = await sendMessage({
      patientId: selectedPatient.id,
      text,
      kind: 'text',
      senderRole: isPatientScope ? 'patient' : 'chw',
      senderName: isPatientScope ? selectedPatient.name : session.userName,
    });
    setReplyStatus(
      res.synced
        ? `Sent to Dr. Ananya Verma (${res.gzipBytes}B GZIP) ✓`
        : `Saved on phone (${res.gzipBytes}B GZIP) — will auto-send ✓`,
    );
  };

  const handleToggleVoiceReply = async () => {
    if (!isRecordingVoice) {
      setIsRecordingVoice(true);
      recorderRef.current = await startAudioRecorder();
      return;
    }
    setIsRecordingVoice(false);
    const result = await recorderRef.current?.stop();
    recorderRef.current = null;
    if (result) {
      const res = await sendMessage({
        patientId: selectedPatient.id,
        text: isPatientScope
          ? `${selectedPatient.name} recorded a voice message`
          : `${session.userName} recorded a voice note`,
        kind: 'voice',
        senderRole: isPatientScope ? 'patient' : 'chw',
        senderName: isPatientScope ? selectedPatient.name : session.userName,
        audioDataUrl: result.audioUrl,
        audioDuration: result.duration,
      });
      setReplyStatus(
        res.synced
          ? `Voice note sent (${result.duration} • ${res.gzipBytes}B) ✓`
          : `Voice note saved on phone (${result.duration}) — will send on signal ✓`,
      );
    }
  };

  const handlePlayVoiceMessage = (msgId: string, audioUrl?: string, text?: string) => {
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      setPlayingMsgId(msgId);
      audio.onended = () => setPlayingMsgId(null);
      void audio.play().catch(() => setPlayingMsgId(null));
      return;
    }
    setPlayingMsgId(msgId);
    const spoken =
      lang === 'hi'
        ? selectedPatient.voiceTranscriptHi || text || 'आवाज़ संदेश'
        : selectedPatient.voiceTranscriptEn || text || 'Voice message';
    speakClinicalText(
      spoken,
      lang,
      () => undefined,
      () => setPlayingMsgId(null),
    );
  };

  const is4G = session.networkMode === '4G';
  const is2G = session.networkMode === '2G';
  const isOffline = session.networkMode === 'Offline';

  return (
    <div className="min-h-screen max-w-[430px] mx-auto bg-surface flex flex-col">
      <GlobalHeader
        readAloudSummary={`Consultation room for ${selectedPatient.name}. Network mode is ${session.networkMode}.`}
      />

      <main className="flex-1 px-page-margin pt-gutter-lg pb-24 flex flex-col gap-gutter-lg">
        {/* NETWORK SIMULATOR SEGMENTED TOGGLE */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-md flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-sm text-on-surface-muted">
            {t(lang, 'signalSpeed')}
          </span>
          <div
            className="grid grid-cols-3 gap-gutter-xs bg-surface-muted p-gutter-xs rounded-md"
            role="group"
            aria-label="Simulate network speed"
          >
            {(['4G', '2G', 'Offline'] as NetworkMode[]).map((mode) => {
              const active = session.networkMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setNetworkMode(mode)}
                  className={`min-h-[48px] px-gutter-md rounded-sm font-label text-label-sm transition-colors duration-state-change ${
                    active ? 'bg-slate text-on-slate' : 'text-on-surface'
                  }`}
                >
                  {mode}
                </button>
              );
            })}
          </div>
        </section>

        {/* PINNED COLLAPSIBLE CASE HEADER */}
        <section className="bg-surface-card border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0">
              {selectedPatient.photoDataUrl ? (
                <img
                  src={selectedPatient.photoDataUrl}
                  alt={`${selectedPatient.name} clinical capture`}
                  className="w-12 h-12 object-cover rounded-sm border border-outline-variant shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-sm bg-primary-container text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined">person</span>
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-gutter-xs flex-wrap">
                  <h1 className="font-title text-title-md text-on-surface truncate">
                    {selectedPatient.name}, {selectedPatient.age}
                    {selectedPatient.sex}
                  </h1>
                  <span
                    className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                      selectedPatient.riskLevel === 'critical'
                        ? 'bg-critical text-on-critical'
                        : 'bg-high-container text-on-high-container border border-high'
                    }`}
                  >
                    {selectedPatient.riskLevel === 'critical' ? 'URGENT' : 'HIGH'}
                  </span>
                </div>
                <p className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                  BP {selectedPatient.vitals.bpSys}/{selectedPatient.vitals.bpDia} • Oxygen{' '}
                  {selectedPatient.vitals.spo2}% • HR {selectedPatient.vitals.hr}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md bg-surface-muted text-on-surface shrink-0"
              aria-expanded={!collapsed}
              aria-label="Collapse case summary"
            >
              <span className="material-symbols-outlined">
                {collapsed ? 'expand_more' : 'expand_less'}
              </span>
            </button>
          </div>

          {!collapsed && (
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-body text-body-md text-on-surface-muted">
                Dr. Ananya Verma • {selectedPatient.chiefComplaint}
              </p>
              {!isPatientScope && (
                <label className="flex items-center gap-gutter-xs pt-gutter-xs">
                  <span className="font-label text-label-sm text-on-surface-muted shrink-0">
                    Active Case:
                  </span>
                  <select
                    value={selectedPatient.id}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    className="flex-1 min-h-[40px] rounded-sm border border-outline-variant bg-surface font-body text-body-md"
                  >
                    {sortedPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}, {p.age}
                        {p.sex} ({p.riskLevel.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </section>

        {/* 3-STEP MODALITY LADDER */}
        <section className="flex flex-col gap-gutter-sm" aria-label="Adaptive 3-step modality ladder">
          <h2 className="font-headline text-headline-md text-on-surface">
            {t(lang, 'howConnected')}
          </h2>

          {/* Step 1: Video Call */}
          <div
            className={`rounded-md p-gutter-md flex flex-col gap-gutter-sm border transition-colors duration-state-change ${
              is4G
                ? 'bg-surface-card border-success'
                : 'bg-surface-muted border-outline-variant opacity-80'
            }`}
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className={`material-symbols-outlined ${
                    is4G ? 'text-success' : 'text-on-surface-muted'
                  }`}
                >
                  {is4G ? 'videocam' : 'videocam_off'}
                </span>
                <div>
                  <p className="font-title text-title-md text-on-surface">1. Video Call</p>
                  <p className="font-body text-body-md text-on-surface-muted">
                    {is4G
                      ? 'Working • Low-Bitrate Video Call Ready'
                      : is2G
                        ? 'Off right now (slow 2G signal)'
                        : 'Off • No internet right now'}
                  </p>
                </div>
              </div>
              <span
                className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                  is4G
                    ? 'bg-success-container text-on-success-container border border-success'
                    : 'bg-surface-card text-on-surface-muted border border-outline-variant'
                }`}
              >
                {is4G ? 'Live' : 'Paused'}
              </span>
            </div>

            {is4G && (
              <div className="flex flex-col gap-gutter-sm">
                {videoLive && (
                  <div className="relative rounded-md overflow-hidden bg-on-surface h-40 flex items-center justify-center border border-outline-variant">
                    <video
                      ref={videoRef}
                      autoPlay
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2 left-2 px-gutter-sm py-gutter-xs rounded-sm bg-on-surface/80 text-on-primary font-mono text-mono-sm">
                      Dr. Ananya Verma • 144p Low-Data • {formatMmSs(callSeconds)}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setVideoLive((v) => !v)}
                  className="min-h-[48px] w-full rounded-md bg-primary text-on-primary font-label text-label-sm flex items-center justify-center gap-gutter-xs"
                >
                  <span className="material-symbols-outlined">
                    {videoLive ? 'videocam_off' : 'videocam'}
                  </span>
                  <span>{videoLive ? 'End Video Preview (Save Data)' : 'Start Low-Data Video'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Voice / Direct Call */}
          <div
            className={`rounded-md p-gutter-lg flex flex-col gap-gutter-md border transition-colors duration-state-change ${
              is2G
                ? 'bg-surface-card border-success'
                : is4G
                  ? 'bg-surface-card border-outline-variant'
                  : 'bg-surface-muted border-outline-variant'
            }`}
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className={`inline-flex items-center justify-center w-10 h-10 rounded-full ${
                    isOffline
                      ? 'bg-surface-card text-on-surface-muted'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  <span className="material-symbols-outlined">
                    {isOffline ? 'phone_disabled' : 'graphic_eq'}
                  </span>
                </span>
                <div>
                  <p className="font-title text-title-md text-on-surface">2. Voice Call</p>
                  <p
                    className={`font-mono text-mono-sm tabular-nums ${
                      isOffline ? 'text-on-surface-muted' : 'text-on-success-container'
                    }`}
                  >
                    {is2G
                      ? `Working • Clear Voice • ${formatMmSs(callSeconds)}`
                      : is4G
                        ? 'Ready if video slows down'
                        : 'Off • Use Normal Phone Call'}
                  </p>
                </div>
              </div>
              <span
                className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${
                  is2G
                    ? 'bg-success-container text-on-success-container border border-success'
                    : is4G
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-card text-on-surface-muted border border-outline-variant'
                }`}
              >
                {is2G ? 'Live' : is4G ? 'Ready' : 'Offline'}
              </span>
            </div>

            {!isOffline && (
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="flex-1 flex items-center gap-gutter-xs h-8 px-gutter-sm rounded-sm bg-success-container">
                  {[3, 5, 6, 4, 6, 3, 5, 4, 6, 3].map((h, idx) => (
                    <span
                      key={idx}
                      className={`w-1.5 rounded-full ${callMuted ? 'bg-outline' : 'bg-success'}`}
                      style={{ height: `${h * 4}px` }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCallMuted((m) => !m)}
                  className={`min-h-[48px] px-gutter-md rounded-md border font-label text-label-sm ${
                    callMuted
                      ? 'bg-critical-container text-on-critical-container border-critical'
                      : 'bg-surface-card text-on-surface border-outline-variant'
                  }`}
                >
                  {callMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
              </div>
            )}

            <a
              href="tel:+911800108108"
              onClick={(e) => {
                e.preventDefault();
                setPhoneFallbackBanner((v) => !v);
              }}
              className="inline-flex items-center justify-center gap-gutter-sm w-full min-h-[48px] px-gutter-md rounded-md bg-surface-card text-primary border border-primary font-label text-label-lg"
            >
              <span className="material-symbols-outlined">phone_forwarded</span>
              <span>Switch to Normal Phone Call</span>
            </a>

            {phoneFallbackBanner && (
              <div className="p-gutter-sm rounded-sm bg-primary-container text-on-primary-container font-body text-body-md flex items-center justify-between gap-gutter-sm">
                <span>
                  PHC Doctor Callback Line: <strong className="font-mono">+91 1800-108-108</strong>
                </span>
                <a
                  href="tel:+911800108108"
                  className="px-gutter-sm py-gutter-xs rounded-sm bg-primary text-on-primary font-label text-label-sm"
                >
                  Dial
                </a>
              </div>
            )}
          </div>

          {/* Step 3: Async Store-and-Forward */}
          <div
            className={`rounded-md p-gutter-md flex items-center justify-between gap-gutter-sm border ${
              isOffline ? 'bg-surface-card border-primary' : 'bg-surface-card border-outline-variant'
            }`}
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-primary">forward_to_inbox</span>
              <div>
                <p className="font-title text-title-md text-on-surface">3. Saved Messages</p>
                <p className="font-body text-body-md text-on-surface-muted">
                  {isOffline
                    ? 'Working • Saving messages on phone'
                    : is4G
                      ? 'Messages sent right away'
                      : 'Always works, even offline'}
                </p>
              </div>
            </div>
            <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
              {isOffline ? 'Active' : 'Ready'}
            </span>
          </div>
        </section>

        {/* STORE-AND-FORWARD MESSAGE THREAD */}
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-on-surface">
            {t(lang, 'doctorMessages')}
          </h2>

          {patientMessages.map((msg) => {
            if (msg.kind === 'qa') {
              return (
                <article
                  key={msg.id}
                  className="bg-surface-card border border-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm text-primary">
                      {msg.senderName} asked
                    </span>
                    <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface">{msg.text}</p>
                  {msg.answerText ? (
                    <div className="mt-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-primary-container text-on-primary-container font-label text-label-sm">
                      Answer: {msg.answerText}
                    </div>
                  ) : (
                    <div className="flex items-center gap-gutter-xs mt-gutter-xs">
                      <input
                        type="text"
                        value={qaDrafts[msg.id] || ''}
                        onChange={(e) =>
                          setQaDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                        }
                        placeholder="Reply to doctor question..."
                        className="flex-1 min-h-[44px] px-gutter-sm rounded-sm border border-outline bg-surface text-body-md"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ans = (qaDrafts[msg.id] || '').trim();
                          if (ans) void answerDoctorQuestion(msg.id, selectedPatient.id, ans);
                        }}
                        className="min-h-[44px] px-gutter-md rounded-sm bg-primary text-on-primary font-label text-label-sm"
                      >
                        Answer
                      </button>
                    </div>
                  )}
                </article>
              );
            }

            if (msg.kind === 'voice') {
              const playing = playingMsgId === msg.id;
              return (
                <div
                  key={msg.id}
                  className="bg-surface-card border border-outline-variant rounded-md p-gutter-md flex items-center justify-between gap-gutter-sm"
                >
                  <div className="flex items-center gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => handlePlayVoiceMessage(msg.id, msg.audioDataUrl, msg.text)}
                      className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-full bg-primary text-on-primary"
                      aria-label="Play CHW voice note"
                    >
                      <span className="material-symbols-outlined">
                        {playing ? 'graphic_eq' : 'play_arrow'}
                      </span>
                    </button>
                    <div>
                      <p className="font-label text-label-sm text-on-surface">
                        Your Hindi Voice Message
                      </p>
                      <p className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                        {msg.audioDuration || '0:18'} •{' '}
                        {msg.syncStatus === 'pending' ? 'Saved on phone' : 'Sent ✓'}
                      </p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-success-container">
                    {msg.syncStatus === 'pending' ? 'schedule_send' : 'done_all'}
                  </span>
                </div>
              );
            }

            return (
              <article
                key={msg.id}
                className={`border rounded-md p-gutter-md flex flex-col gap-gutter-xs ${
                  msg.senderRole === 'doctor'
                    ? 'bg-primary-container/40 border-primary'
                    : 'bg-surface-card border-outline-variant'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-primary">{msg.senderName}</span>
                  <span className="font-mono text-mono-sm text-on-surface-muted">
                    {msg.syncStatus === 'pending' ? 'Queued on Phone' : 'Sent ✓'}
                  </span>
                </div>
                <p className="font-body text-body-md text-on-surface">{msg.text}</p>
              </article>
            );
          })}

          {replyStatus && (
            <p className="font-mono text-mono-sm text-primary px-gutter-xs">{replyStatus}</p>
          )}

          {/* Offline-Queued Reply Input Box */}
          <form
            id="reply-form"
            onSubmit={(e) => void handleSendReply(e)}
            className="bg-surface-card border border-outline-variant rounded-md p-gutter-sm flex items-center gap-gutter-xs"
          >
            <button
              type="button"
              onClick={() => void handleToggleVoiceReply()}
              className={`inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md shrink-0 ${
                isRecordingVoice
                  ? 'bg-critical text-on-critical'
                  : 'bg-surface-muted text-primary border border-outline-variant'
              }`}
              aria-label={isRecordingVoice ? 'Stop & send voice note' : 'Record voice message'}
              title={isRecordingVoice ? 'Tap to stop & send voice note' : 'Record voice note'}
            >
              <span className="material-symbols-outlined">
                {isRecordingVoice ? 'stop' : 'mic'}
              </span>
            </button>
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={
                isRecordingVoice
                  ? 'Recording voice message... tap stop to send'
                  : isOffline
                    ? 'Write message (saves offline on phone)...'
                    : 'Write message (saves if offline)...'
              }
              className="flex-1 min-h-[48px] px-gutter-sm border-0 bg-transparent text-on-surface font-body text-body-md focus:ring-0"
              aria-label="Reply message"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-sm shrink-0"
              aria-label="Send message"
            >
              <span className="material-symbols-outlined">send</span>
            </button>
          </form>
        </section>
      </main>

      <BottomNav />
    </div>
  );
};
