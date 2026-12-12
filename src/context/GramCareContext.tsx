import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildChiefComplaint,
  computeClinicalRisk,
  computeGzipByteLength,
  sortPatientsByRisk,
} from '../lib/clinical';
import {
  loadOutbox,
  loadSession,
  loadSnapshotFromLocal,
  saveOutbox,
  saveSession,
  saveSnapshotToLocal,
} from '../lib/indexedDb';
import { mergeServerWithLocalOutbox } from '../lib/offlineSync';
import { createInitialFallbackSnapshot } from '../lib/seedFallback';
import type {
  AppRoute,
  AppSnapshot,
  CarePlan,
  ConsultMessage,
  MedicineItem,
  NetworkMode,
  OutboxItem,
  PatientRecord,
  SessionState,
  SymptomId,
  UserRole,
  Vitals,
} from '../types/gramcare';

const DEFAULT_SESSION: SessionState = {
  isAuthenticated: false,
  isLocked: false,
  role: 'chw',
  userName: 'Sunita Devi',
  phoneOrId: '98260 44112',
  pin: '1234',
  patientId: 'gc-4088',
  lang: 'en',
  networkMode: '2G',
  activeRoute: 'login',
  selectedPatientId: 'gc-4092',
};

export interface TriageSubmissionInput {
  patientId?: string;
  name: string;
  age: number;
  sex: 'M' | 'F' | 'O';
  village: string;
  phone: string;
  symptoms: SymptomId[];
  bodyPart: string;
  vitals: Vitals;
  extraNote: string;
  photoDataUrl: string;
  photoSizeKb: number;
  voiceDuration: string;
  voiceAudioUrl: string;
  voiceTranscriptEn: string;
  voiceTranscriptHi: string;
}

interface GramCareContextValue {
  snapshot: AppSnapshot;
  sortedPatients: PatientRecord[];
  selectedPatient: PatientRecord;
  outbox: OutboxItem[];
  session: SessionState;
  lastSyncNotice: string;
  isSyncing: boolean;
  outboxModalOpen: boolean;
  setOutboxModalOpen: (open: boolean) => void;
  conflictPatientId: string | null;
  setConflictPatientId: (id: string | null) => void;
  signIn: (params: {
    role: UserRole;
    phoneOrId: string;
    pin: string;
    patientId?: string;
  }) => { ok: boolean; error?: string };
  signOut: () => void;
  togglePinLock: () => void;
  unlockWithPinOrBio: (pin?: string, biometric?: boolean) => boolean;
  setRoute: (route: AppRoute, patientId?: string) => void;
  triageMode: 'new' | 'edit';
  openNewTriage: () => void;
  openEditTriage: (patientId: string) => void;
  setSelectedPatientId: (id: string) => void;
  toggleLanguage: () => void;
  setNetworkMode: (mode: NetworkMode) => void;
  submitTriage: (
    input: TriageSubmissionInput,
  ) => Promise<{ ok: boolean; synced: boolean; gzipBytes: number; patientId: string; conflict?: boolean }>;
  resolveConflict: (patientId: string, choice: 'local' | 'server' | 'merged') => Promise<void>;
  sendMessage: (params: {
    patientId: string;
    text: string;
    kind?: 'text' | 'qa' | 'voice';
    senderRole?: 'chw' | 'doctor' | 'patient';
    senderName?: string;
    audioDataUrl?: string;
    audioDuration?: string;
  }) => Promise<{ synced: boolean; gzipBytes: number }>;
  answerDoctorQuestion: (messageId: string, patientId: string, answerText: string) => Promise<void>;
  saveDoctorCarePlan: (params: {
    patientId: string;
    medicines: MedicineItem[];
    referralStatus: string;
    instructionsChw: string;
    audioEnabled: boolean;
  }) => Promise<{ ok: boolean; gzipBytes: number }>;
  toggleDoseAdherence: (patientId: string, medicineId: string) => Promise<void>;
  flushOutboxNow: () => Promise<{ syncedCount: number; totalGzipBytes: number }>;
}

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  login: '/login',
  'worker-queue': '/worker/queue',
  'worker-triage': '/worker/triage',
  'worker-consult': '/worker/consult',
  'worker-plans': '/worker/plans',
  'patient-home': '/patient/home',
  'patient-triage': '/patient/symptoms',
  'patient-consult': '/patient/consult',
  'patient-medicines': '/patient/medicines',
  'doctor-hub': '/doctor',
};

const PATH_TO_ROUTE: Record<string, AppRoute> = Object.fromEntries(
  Object.entries(ROUTE_TO_PATH).map(([r, p]) => [p, r as AppRoute]),
);

function syncBrowserUrl(route: AppRoute) {
  if (typeof window === 'undefined') return;
  const target = ROUTE_TO_PATH[route] || '/';
  if (window.location.pathname !== target) {
    window.history.pushState({ route }, '', target);
  }
}

const GramCareContext = createContext<GramCareContextValue | null>(null);

export const GramCareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<AppSnapshot>(() => createInitialFallbackSnapshot());
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [session, setSession] = useState<SessionState>(DEFAULT_SESSION);
  const [lastSyncNotice, setLastSyncNotice] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [outboxModalOpen, setOutboxModalOpen] = useState(false);
  const [conflictPatientId, setConflictPatientId] = useState<string | null>(null);
  const [triageMode, setTriageMode] = useState<'new' | 'edit'>('new');

  const channelRef = useRef<BroadcastChannel | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;

  const persistSnapshot = useCallback((next: AppSnapshot) => {
    setSnapshot(next);
    void saveSnapshotToLocal(next);
  }, []);

  const persistOutbox = useCallback((next: OutboxItem[]) => {
    outboxRef.current = next;
    setOutbox(next);
    void saveOutbox(next);
  }, []);

  const updateSession = useCallback((updater: (prev: SessionState) => SessionState) => {
    setSession((prev) => {
      const next = updater(prev);
      sessionRef.current = next;
      void saveSession(next);
      return next;
    });
  }, []);

  const fetchServerBootstrap = useCallback(async () => {
    if (sessionRef.current.networkMode === 'Offline') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) return;
      const serverData = (await res.json()) as AppSnapshot;
      const currentOutbox = outboxRef.current;
      if (currentOutbox.length === 0) {
        persistSnapshot(serverData);
      } else {
        setSnapshot((localSnap) => {
          const next = mergeServerWithLocalOutbox(serverData, localSnap, currentOutbox);
          void saveSnapshotToLocal(next);
          return next;
        });
      }
    } catch {
      // Offline or server unavailable; keep IndexedDB state
    }
  }, [persistSnapshot]);

  const flushOutboxNow = useCallback(async (): Promise<{ syncedCount: number; totalGzipBytes: number }> => {
    const pending = outboxRef.current;
    if (pending.length === 0) {
      return { syncedCount: 0, totalGzipBytes: 0 };
    }
    if (sessionRef.current.networkMode === 'Offline') {
      return { syncedCount: 0, totalGzipBytes: 0 };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { syncedCount: 0, totalGzipBytes: 0 };
    }
    setIsSyncing(true);
    try {
      const res = await fetch('/api/sync/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: pending }),
      });
      if (!res.ok) throw new Error('Sync failed');
      const data = await res.json();
      outboxRef.current = [];
      persistOutbox([]);
      if (data.data) {
        persistSnapshot(data.data);
      }
      const bytes = Number(data.totalGzipBytes || pending.reduce((acc, i) => acc + i.gzipBytes, 0));
      setLastSyncNotice(`Auto-synced ${pending.length} record(s) • ${bytes}B GZIP ✓`);
      channelRef.current?.postMessage({ type: 'refresh' });
      return { syncedCount: pending.length, totalGzipBytes: bytes };
    } catch {
      setLastSyncNotice('Kept safely on phone — will auto-sync when signal returns');
      return { syncedCount: 0, totalGzipBytes: 0 };
    } finally {
      setIsSyncing(false);
    }
  }, [persistOutbox, persistSnapshot]);

  // Initial load from IndexedDB + immediate boot outbox flush + SSE + BroadcastChannel + reconnect retry
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [localSnap, localBox, localSession] = await Promise.all([
        loadSnapshotFromLocal(),
        loadOutbox(),
        loadSession(),
      ]);
      if (!mounted) return;
      if (localSnap && localSnap.patients?.length > 0) {
        setSnapshot(localSnap);
      }
      outboxRef.current = localBox;
      if (localBox.length > 0) {
        setOutbox(localBox);
      }
      const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (localSession) {
        const bootedSession: SessionState = {
          ...localSession,
          networkMode: browserOffline
            ? 'Offline'
            : localSession.networkMode === 'Offline'
              ? 'Offline'
              : localSession.networkMode,
          isAuthenticated: false,
          isLocked: false,
          activeRoute: 'login',
        };
        sessionRef.current = bootedSession;
        setSession(bootedSession);
      } else if (browserOffline) {
        updateSession((s) => ({ ...s, networkMode: 'Offline' }));
      }

      if (!browserOffline && sessionRef.current.networkMode !== 'Offline' && localBox.length > 0) {
        await flushOutboxNow();
      }
      await fetchServerBootstrap();
    })();

    const retryTimer = window.setInterval(() => {
      if (
        outboxRef.current.length > 0 &&
        sessionRef.current.networkMode !== 'Offline' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        void flushOutboxNow();
      }
    }, 8000);

    const onVisibilityOrFocus = () => {
      if (
        document.visibilityState === 'visible' &&
        outboxRef.current.length > 0 &&
        sessionRef.current.networkMode !== 'Offline' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        void flushOutboxNow();
      }
    };

    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('gramcare-sync');
      channelRef.current = ch;
      ch.onmessage = () => {
        void fetchServerBootstrap();
      };
    }

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource('/api/events');
        es.addEventListener('connected', (evt) => {
          try {
            const payload = JSON.parse((evt as MessageEvent).data);
            if (payload?.serverless) {
              es?.close();
            }
          } catch {
            // ignored
          }
        });
        es.addEventListener('sync', () => {
          void fetchServerBootstrap();
        });
      } catch {
        // Offline / test env
      }
    }

    const onOnline = () => {
      updateSession((s) => (s.networkMode === 'Offline' ? { ...s, networkMode: '2G' } : s));
      void flushOutboxNow();
    };
    const onOffline = () => {
      updateSession((s) => ({ ...s, networkMode: 'Offline' }));
    };
    const onPopState = () => {
      const target = PATH_TO_ROUTE[window.location.pathname];
      if (!target || target === 'login') {
        updateSession((s) => ({ ...s, isAuthenticated: false, activeRoute: 'login' }));
        return;
      }
      updateSession((s) => {
        if (!s.isAuthenticated) return { ...s, activeRoute: 'login' };
        if (s.role === 'patient' && !target.startsWith('patient-')) {
          return { ...s, activeRoute: 'patient-home' };
        }
        if (s.role === 'chw' && !target.startsWith('worker-')) {
          return { ...s, activeRoute: 'worker-queue' };
        }
        return { ...s, activeRoute: target };
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      mounted = false;
      window.clearInterval(retryTimer);
      es?.close();
      channelRef.current?.close();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [fetchServerBootstrap, flushOutboxNow, updateSession]);

  const signIn = useCallback(
    ({
      role,
      phoneOrId,
      pin,
      patientId,
    }: {
      role: UserRole;
      phoneOrId: string;
      pin: string;
      patientId?: string;
    }) => {
      const cleanPin = pin.trim();
      if (!/^\d{4}$/.test(cleanPin)) {
        return { ok: false, error: 'Please enter a valid 4-digit PIN (demo: 1234).' };
      }
      if (cleanPin !== '1234' && cleanPin !== sessionRef.current.pin) {
        return { ok: false, error: 'Incorrect PIN. Use 1234 for offline demo sign-in.' };
      }
      const nextRoute: AppRoute =
        role === 'doctor' ? 'doctor-hub' : role === 'patient' ? 'patient-home' : 'worker-queue';
      const normalizedDigits = phoneOrId.replace(/\D/g, '');
      const matchedPatient = patientId
        ? snapshot.patients.find((p) => p.id === patientId)
        : snapshot.patients.find((p) => p.phone.replace(/\D/g, '') === normalizedDigits);

      if (role === 'patient' && !matchedPatient) {
        return {
          ok: false,
          error: 'No patient found for this mobile number. Try 98260 55101 or register via a Health Worker.',
        };
      }

      const targetPatient = matchedPatient?.id || 'gc-4088';

      const userName =
        role === 'doctor'
          ? 'Dr. Ananya Verma'
          : role === 'patient'
            ? matchedPatient?.name || 'Meena Kumari'
            : 'Sunita Devi';

      syncBrowserUrl(nextRoute);
      updateSession((prev) => ({
        ...prev,
        isAuthenticated: true,
        isLocked: false,
        role,
        userName,
        phoneOrId: phoneOrId || prev.phoneOrId,
        patientId: targetPatient,
        selectedPatientId: role === 'patient' ? targetPatient : prev.selectedPatientId,
        activeRoute: nextRoute,
      }));
      return { ok: true };
    },
    [snapshot.patients, updateSession],
  );

  const signOut = useCallback(() => {
    syncBrowserUrl('login');
    updateSession((prev) => ({
      ...prev,
      isAuthenticated: false,
      isLocked: false,
      activeRoute: 'login',
    }));
  }, [updateSession]);

  const togglePinLock = useCallback(() => {
    updateSession((prev) => ({ ...prev, isLocked: !prev.isLocked }));
  }, [updateSession]);

  const unlockWithPinOrBio = useCallback(
    (pin?: string, biometric = false) => {
      if (biometric || pin === '1234' || pin === sessionRef.current.pin) {
        updateSession((prev) => ({ ...prev, isLocked: false }));
        return true;
      }
      return false;
    },
    [updateSession],
  );

  const setRoute = useCallback(
    (route: AppRoute, patientId?: string) => {
      const currentRole = sessionRef.current.role;
      let guardedRoute = route;
      if (currentRole === 'patient' && !route.startsWith('patient-') && route !== 'login') {
        guardedRoute = 'patient-home';
      } else if (currentRole === 'chw' && route.startsWith('patient-')) {
        guardedRoute = 'worker-queue';
      }
      syncBrowserUrl(guardedRoute);
      updateSession((prev) => ({
        ...prev,
        activeRoute: guardedRoute,
        selectedPatientId:
          currentRole === 'patient' ? prev.patientId : patientId || prev.selectedPatientId,
      }));
    },
    [updateSession],
  );

  const openNewTriage = useCallback(() => {
    setTriageMode('new');
    setRoute('worker-triage');
  }, [setRoute]);

  const openEditTriage = useCallback(
    (patientId: string) => {
      setTriageMode('edit');
      setRoute('worker-triage', patientId);
    },
    [setRoute],
  );

  const setSelectedPatientId = useCallback(
    (id: string) => {
      updateSession((prev) => ({ ...prev, selectedPatientId: id }));
    },
    [updateSession],
  );

  const toggleLanguage = useCallback(() => {
    updateSession((prev) => ({ ...prev, lang: prev.lang === 'en' ? 'hi' : 'en' }));
  }, [updateSession]);

  const setNetworkMode = useCallback(
    (mode: NetworkMode) => {
      updateSession((prev) => ({ ...prev, networkMode: mode }));
      if (mode !== 'Offline') {
        setTimeout(() => {
          void flushOutboxNow();
        }, 120);
      }
    },
    [flushOutboxNow, updateSession],
  );

  const submitTriage = useCallback(
    async (input: TriageSubmissionInput) => {
      const existing = input.patientId
        ? snapshot.patients.find((p) => p.id === input.patientId)
        : undefined;
      const id = existing?.id || `gc-${Math.floor(4100 + Math.random() * 899)}`;
      const displayId = existing?.displayId || id.toUpperCase();
      const riskLevel = computeClinicalRisk(input.symptoms, input.vitals);
      const chiefComplaint = buildChiefComplaint(input.symptoms, input.vitals, input.extraNote);
      const now = new Date().toISOString();

      const updatedPatient: PatientRecord = {
        id,
        displayId,
        name: input.name.trim() || 'Unnamed Patient',
        age: Number(input.age) || 35,
        sex: input.sex,
        village: input.village.trim() || 'Rampur',
        phone: input.phone.trim() || '98260 00000',
        workerName:
          existing?.workerName || (session.role === 'patient' ? 'Sunita Devi' : session.userName || 'Sunita Devi'),
        workerPhone: existing?.workerPhone || '+91 98260-44112',
        riskLevel,
        chiefComplaint,
        symptoms: input.symptoms,
        bodyPart: input.bodyPart,
        vitals: input.vitals,
        extraNote: input.extraNote,
        startedAgo: 'Just now',
        photoDataUrl: input.photoDataUrl,
        photoSizeKb: input.photoSizeKb,
        voiceDuration: input.voiceDuration || '0:00',
        voiceAudioUrl: input.voiceAudioUrl,
        voiceTranscriptEn: input.voiceTranscriptEn || chiefComplaint,
        voiceTranscriptHi: input.voiceTranscriptHi || chiefComplaint,
        preferredModality: riskLevel === 'critical' ? 'voice' : 'async',
        syncStatus: 'pending',
        version: (existing?.version || 0) + 1,
        conflictCopy: existing?.conflictCopy || null,
        updatedAt: now,
        createdAt: existing?.createdAt || now,
      };

      const gzipBytes = await computeGzipByteLength({
        id,
        name: updatedPatient.name,
        symptoms: updatedPatient.symptoms,
        vitals: updatedPatient.vitals,
        bodyPart: updatedPatient.bodyPart,
        extraNote: updatedPatient.extraNote,
      });

      const nextPatients = existing
        ? snapshot.patients.map((p) => (p.id === id ? updatedPatient : p))
        : [updatedPatient, ...snapshot.patients];

      const newVisit = {
        id: `v-${Date.now()}`,
        patientId: id,
        title: 'Assisted Offline Triage',
        summary: chiefComplaint,
        vitalsSummary: `BP ${input.vitals.bpSys}/${input.vitals.bpDia} • Temp ${input.vitals.temp}°F • SpO2 ${input.vitals.spo2}%`,
        workerName: updatedPatient.workerName,
        riskLevel,
        displayDate: 'Just now',
        createdAt: now,
      };

      persistSnapshot({
        ...snapshot,
        patients: nextPatients,
        visits: [newVisit, ...snapshot.visits],
      });
      setSelectedPatientId(id);

      const outboxEntry: OutboxItem = {
        id: `ob-triage-${id}-${Date.now()}`,
        kind: 'triage',
        patientId: id,
        patientName: updatedPatient.name,
        summary: `${riskLevel.toUpperCase()} • ${chiefComplaint}`,
        urgent: riskLevel === 'critical',
        gzipBytes,
        payload: updatedPatient,
        createdAt: now,
      };

      if (session.networkMode === 'Offline') {
        const filtered = outboxRef.current.filter((o) => !(o.kind === 'triage' && o.patientId === id));
        persistOutbox([outboxEntry, ...filtered]);
        setLastSyncNotice(`Saved Offline (${gzipBytes}B GZIP)`);
        return { ok: true, synced: false, gzipBytes, patientId: id };
      }

      try {
        const res = await fetch('/api/triages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...updatedPatient,
            baseVersion: existing?.version,
          }),
        });
        const data = await res.json();
        if (res.status === 409 && data.data) {
          persistSnapshot(data.data);
          return { ok: true, synced: false, gzipBytes, patientId: id, conflict: true };
        }
        if (!res.ok) throw new Error('Sync failed');
        if (data.data) persistSnapshot(data.data);
        setLastSyncNotice(`Synced (${data.gzipBytes || gzipBytes}B GZIP)`);
        channelRef.current?.postMessage({ type: 'refresh' });
        return { ok: true, synced: true, gzipBytes: data.gzipBytes || gzipBytes, patientId: id };
      } catch {
        const filtered = outboxRef.current.filter((o) => !(o.kind === 'triage' && o.patientId === id));
        persistOutbox([outboxEntry, ...filtered]);
        setLastSyncNotice(`Saved Offline (${gzipBytes}B GZIP)`);
        return { ok: true, synced: false, gzipBytes, patientId: id };
      }
    },
    [persistOutbox, persistSnapshot, session.networkMode, session.userName, setSelectedPatientId, snapshot],
  );

  const resolveConflict = useCallback(
    async (patientId: string, choice: 'local' | 'server' | 'merged') => {
      const target = snapshot.patients.find((p) => p.id === patientId);
      if (!target) return;

      if (session.networkMode !== 'Offline') {
        try {
          const res = await fetch(`/api/conflicts/${patientId}/resolve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ choice }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.data) persistSnapshot(data.data);
            setConflictPatientId(null);
            setLastSyncNotice('Conflict resolved & synced ✓');
            channelRef.current?.postMessage({ type: 'refresh' });
            return;
          }
        } catch {
          // Local resolution fallback below
        }
      }

      const conflict = target.conflictCopy;
      const picked =
        conflict && choice === 'server'
          ? conflict.serverCopy
          : conflict && choice === 'merged'
            ? {
                vitals: conflict.localCopy.vitals,
                symptoms: Array.from(
                  new Set([...conflict.localCopy.symptoms, ...conflict.serverCopy.symptoms]),
                ),
                bodyPart: conflict.localCopy.bodyPart,
                note: `${conflict.localCopy.note} (Merged: ${conflict.serverCopy.note})`,
              }
            : conflict?.localCopy;

      const nextPatients = snapshot.patients.map((p) =>
        p.id === patientId
          ? {
              ...p,
              vitals: picked ? picked.vitals : p.vitals,
              symptoms: picked ? picked.symptoms : p.symptoms,
              bodyPart: picked ? picked.bodyPart : p.bodyPart,
              extraNote: picked ? picked.note : p.extraNote,
              riskLevel: picked ? computeClinicalRisk(picked.symptoms, picked.vitals) : p.riskLevel,
              syncStatus: 'pending' as const,
              conflictCopy: null,
              updatedAt: new Date().toISOString(),
            }
          : p,
      );
      persistSnapshot({ ...snapshot, patients: nextPatients });
      setConflictPatientId(null);
    },
    [persistSnapshot, session.networkMode, snapshot],
  );

  const sendMessage = useCallback(
    async ({
      patientId,
      text,
      kind = 'text',
      senderRole,
      senderName,
      audioDataUrl,
      audioDuration,
    }: {
      patientId: string;
      text: string;
      kind?: 'text' | 'qa' | 'voice';
      senderRole?: 'chw' | 'doctor' | 'patient';
      senderName?: string;
      audioDataUrl?: string;
      audioDuration?: string;
    }) => {
      const now = new Date().toISOString();
      const msg: ConsultMessage = {
        id: `m-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        patientId,
        senderRole: senderRole || session.role,
        senderName: senderName || session.userName,
        kind,
        text,
        audioDataUrl,
        audioDuration,
        syncStatus: session.networkMode === 'Offline' ? 'pending' : 'synced',
        createdAt: now,
      };
      const gzipBytes = await computeGzipByteLength(msg);
      const nextMessages = [...snapshot.messages, msg];
      persistSnapshot({ ...snapshot, messages: nextMessages });

      const patientName = snapshot.patients.find((p) => p.id === patientId)?.name || 'Patient';
      const outboxEntry: OutboxItem = {
        id: msg.id,
        kind: 'message',
        patientId,
        patientName,
        summary: `Message: ${text.slice(0, 48)}`,
        urgent: false,
        gzipBytes,
        payload: msg,
        createdAt: now,
      };

      if (session.networkMode === 'Offline') {
        persistOutbox([outboxEntry, ...outboxRef.current]);
        return { synced: false, gzipBytes };
      }

      try {
        const res = await fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(msg),
        });
        if (!res.ok) throw new Error('Failed');
        const data = await res.json();
        if (data.data) persistSnapshot(data.data);
        channelRef.current?.postMessage({ type: 'refresh' });
        return { synced: true, gzipBytes: data.gzipBytes || gzipBytes };
      } catch {
        persistOutbox([outboxEntry, ...outboxRef.current]);
        return { synced: false, gzipBytes };
      }
    },
    [persistOutbox, persistSnapshot, session.networkMode, session.role, session.userName, snapshot],
  );

  const answerDoctorQuestion = useCallback(
    async (messageId: string, patientId: string, answerText: string) => {
      const nextMessages = snapshot.messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              answerText,
              syncStatus: (session.networkMode === 'Offline' ? 'pending' : 'synced') as 'pending' | 'synced',
            }
          : m,
      );
      persistSnapshot({ ...snapshot, messages: nextMessages });
      const target = nextMessages.find((m) => m.id === messageId);
      if (!target) return;

      const queueAnswerOffline = async () => {
        const gzipBytes = await computeGzipByteLength({ ...target, patientId, answerText });
        const patientName = snapshot.patients.find((p) => p.id === patientId)?.name || 'Patient';
        const filtered = outboxRef.current.filter((o) => o.id !== `ob-qa-${messageId}`);
        persistOutbox([
          {
            id: `ob-qa-${messageId}`,
            kind: 'message',
            patientId,
            patientName,
            summary: `Q&A Reply: ${answerText.slice(0, 40)}`,
            urgent: false,
            gzipBytes,
            payload: { ...target, patientId, answerText },
            createdAt: new Date().toISOString(),
          },
          ...filtered,
        ]);
      };

      if (session.networkMode === 'Offline') {
        await queueAnswerOffline();
        return;
      }

      try {
        const res = await fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...target, patientId, answerText }),
        });
        if (!res.ok) throw new Error('Failed');
        channelRef.current?.postMessage({ type: 'refresh' });
      } catch {
        await queueAnswerOffline();
      }
    },
    [persistOutbox, persistSnapshot, session.networkMode, snapshot],
  );

  const saveDoctorCarePlan = useCallback(
    async ({
      patientId,
      medicines,
      referralStatus,
      instructionsChw,
      audioEnabled,
    }: {
      patientId: string;
      medicines: MedicineItem[];
      referralStatus: string;
      instructionsChw: string;
      audioEnabled: boolean;
    }) => {
      const patient = snapshot.patients.find((p) => p.id === patientId);
      const patientName = patient?.name || 'Patient';
      const medEnglish = medicines.map((m) => `${m.name}: ${m.note}`).join(' ');
      const englishScript = `${patientName}, ${medEnglish} ${instructionsChw}`.trim();
      const hindiScript = `${patientName} जी, ${medicines
        .map((m) => `${m.name} सुबह ${m.morning}, दोपहर ${m.afternoon}, रात ${m.night}`)
        .join('। ')}। ${instructionsChw}`;

      const nextCheckLabel =
        referralStatus === 'Send to District Hospital Now'
          ? 'Urgent Referral'
          : referralStatus === 'Treat at Home & Close'
            ? 'Completed'
            : 'Next Check: 3 Days';

      const existingPlan = snapshot.carePlans.find((c) => c.patientId === patientId);
      const nextPlan: CarePlan = {
        patientId,
        doctorName: 'Dr. Ananya Verma',
        instructionsChw,
        referralStatus,
        audioEnabled,
        hindiScript,
        englishScript,
        medicines,
        adherence: existingPlan?.adherence || {},
        sentToDoctor: true,
        doctorReplied: true,
        nextCheckLabel,
        updatedAt: new Date().toISOString(),
      };

      const gzipBytes = await computeGzipByteLength(nextPlan);
      const otherPlans = snapshot.carePlans.filter((c) => c.patientId !== patientId);
      persistSnapshot({
        ...snapshot,
        carePlans: [nextPlan, ...otherPlans],
      });

      const queueCarePlanOffline = async () => {
        const key = `ob-plan-${patientId}`;
        const filtered = outboxRef.current.filter((o) => o.id !== key);
        persistOutbox([
          {
            id: key,
            kind: 'care_plan',
            patientId,
            patientName,
            summary: `Care Plan: ${referralStatus}`,
            urgent: referralStatus === 'Send to District Hospital Now',
            gzipBytes,
            payload: nextPlan,
            createdAt: new Date().toISOString(),
          },
          ...filtered,
        ]);
        setLastSyncNotice(`Care Plan saved offline (${gzipBytes}B GZIP)`);
      };

      if (session.networkMode !== 'Offline') {
        try {
          const res = await fetch('/api/care-plans', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nextPlan),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.data) persistSnapshot(data.data);
            channelRef.current?.postMessage({ type: 'refresh' });
            return { ok: true, gzipBytes: data.gzipBytes || gzipBytes };
          }
          await queueCarePlanOffline();
        } catch {
          await queueCarePlanOffline();
        }
      } else {
        await queueCarePlanOffline();
      }
      return { ok: true, gzipBytes };
    },
    [persistOutbox, persistSnapshot, session.networkMode, snapshot],
  );

  const toggleDoseAdherence = useCallback(
    async (patientId: string, medicineId: string) => {
      const plan = snapshot.carePlans.find((c) => c.patientId === patientId);
      if (!plan) return;
      const nextTaken = !plan.adherence[medicineId];
      const nextPlans = snapshot.carePlans.map((c) =>
        c.patientId === patientId
          ? { ...c, adherence: { ...c.adherence, [medicineId]: nextTaken } }
          : c,
      );
      persistSnapshot({ ...snapshot, carePlans: nextPlans });

      const queueAdherenceOffline = async () => {
        const gzipBytes = await computeGzipByteLength({ patientId, medicineId, taken: nextTaken });
        const patientName = snapshot.patients.find((p) => p.id === patientId)?.name || 'Patient';
        const key = `ob-adh-${patientId}-${medicineId}`;
        const filtered = outboxRef.current.filter((o) => o.id !== key);
        persistOutbox([
          {
            id: key,
            kind: 'adherence',
            patientId,
            patientName,
            summary: `Dose ${nextTaken ? 'taken' : 'unchecked'}`,
            urgent: false,
            gzipBytes,
            payload: { patientId, medicineId, taken: nextTaken },
            createdAt: new Date().toISOString(),
          },
          ...filtered,
        ]);
      };

      if (session.networkMode === 'Offline') {
        await queueAdherenceOffline();
        return;
      }

      try {
        const res = await fetch(`/api/care-plans/${patientId}/adherence`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ medicineId, taken: nextTaken }),
        });
        if (!res.ok) throw new Error('Failed');
        channelRef.current?.postMessage({ type: 'refresh' });
      } catch {
        await queueAdherenceOffline();
      }
    },
    [persistOutbox, persistSnapshot, session.networkMode, snapshot],
  );

  const sortedPatients = useMemo(() => sortPatientsByRisk(snapshot.patients), [snapshot.patients]);

  const selectedPatient = useMemo(() => {
    const targetId = session.role === 'patient' ? session.patientId : session.selectedPatientId;
    return (
      sortedPatients.find((p) => p.id === targetId) ||
      sortedPatients[0] ||
      snapshot.patients[0]
    );
  }, [session.patientId, session.role, session.selectedPatientId, snapshot.patients, sortedPatients]);

  const value: GramCareContextValue = {
    snapshot,
    sortedPatients,
    selectedPatient,
    outbox,
    session,
    lastSyncNotice,
    isSyncing,
    outboxModalOpen,
    setOutboxModalOpen,
    conflictPatientId,
    setConflictPatientId,
    signIn,
    signOut,
    togglePinLock,
    unlockWithPinOrBio,
    setRoute,
    triageMode,
    openNewTriage,
    openEditTriage,
    setSelectedPatientId,
    toggleLanguage,
    setNetworkMode,
    submitTriage,
    resolveConflict,
    sendMessage,
    answerDoctorQuestion,
    saveDoctorCarePlan,
    toggleDoseAdherence,
    flushOutboxNow,
  };

  return <GramCareContext.Provider value={value}>{children}</GramCareContext.Provider>;
};

export function useGramCare() {
  const ctx = useContext(GramCareContext);
  if (!ctx) throw new Error('useGramCare must be used inside GramCareProvider');
  return ctx;
}
