import type { LanguageCode } from '../types/gramcare';

export interface PlaybackHandle {
  stop: () => void;
}

export function speakClinicalText(
  text: string,
  lang: LanguageCode,
  onProgress: (ratio: number, elapsedSec: number, totalSec: number) => void,
  onDone: () => void,
): PlaybackHandle {
  const words = Math.max(6, text.trim().split(/\s+/).length);
  const totalSec = Math.max(8, Math.min(48, Math.round(words * 0.48)));
  let stopped = false;
  let elapsed = 0;

  const timer = window.setInterval(() => {
    if (stopped) return;
    elapsed += 1;
    const ratio = Math.min(1, elapsed / totalSec);
    onProgress(ratio, Math.min(elapsed, totalSec), totalSec);
    if (elapsed >= totalSec) {
      window.clearInterval(timer);
      onDone();
    }
  }, 1000);

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 0.92;
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find((v) =>
        lang === 'hi' ? v.lang.toLowerCase().startsWith('hi') : v.lang.toLowerCase().includes('in'),
      );
      if (preferred) utter.voice = preferred;
      utter.onend = () => {
        if (!stopped) {
          stopped = true;
          window.clearInterval(timer);
          onProgress(1, totalSec, totalSec);
          onDone();
        }
      };
      utter.onerror = () => {
        // Keep timer running smoothly so UI feedback still completes cleanly
      };
      window.speechSynthesis.speak(utter);
    } catch {
      // Timer fallback handles progress
    }
  }

  onProgress(0.05, 0, totalSec);

  return {
    stop: () => {
      stopped = true;
      window.clearInterval(timer);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignored
        }
      }
    },
  };
}

export function formatMmSs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export async function startAudioRecorder(): Promise<{
  stop: () => Promise<{ audioUrl: string; duration: string }>;
  isSimulated: boolean;
}> {
  const startMs = Date.now();
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.start();
      return {
        isSimulated: false,
        stop: () =>
          new Promise((resolve) => {
            recorder.onstop = () => {
              stream.getTracks().forEach((tr) => tr.stop());
              const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
              const reader = new FileReader();
              reader.onloadend = () => {
                const elapsed = Math.max(1, Math.round((Date.now() - startMs) / 1000));
                resolve({
                  audioUrl: String(reader.result || ''),
                  duration: `0:${String(elapsed).padStart(2, '0')}`,
                });
              };
              reader.readAsDataURL(blob);
            };
            recorder.stop();
          }),
      };
    } catch {
      // Microphone permission denied or unavailable; fall through to deterministic local simulator
    }
  }

  return {
    isSimulated: true,
    stop: async () => {
      const elapsed = Math.max(4, Math.round((Date.now() - startMs) / 1000));
      return {
        audioUrl: '',
        duration: `0:${String(elapsed).padStart(2, '0')}`,
      };
    },
  };
}
