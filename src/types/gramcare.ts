export type UserRole = 'chw' | 'patient' | 'doctor';
export type NetworkMode = '4G' | '2G' | 'Offline';
export type LanguageCode = 'en' | 'hi';
export type RiskLevel = 'critical' | 'high' | 'medium' | 'low';
export type SyncStatus = 'synced' | 'pending' | 'conflict';
export type Modality = 'video' | 'voice' | 'async';

export type SymptomId =
  | 'fever'
  | 'cough_breathing'
  | 'pregnancy_baby'
  | 'wound_rash'
  | 'chest_pain';

export type AppRoute =
  | 'login'
  | 'worker-queue'
  | 'worker-triage'
  | 'worker-consult'
  | 'worker-plans'
  | 'patient-home'
  | 'patient-triage'
  | 'patient-consult'
  | 'patient-medicines'
  | 'doctor-hub';

export interface Vitals {
  bpSys: number;
  bpDia: number;
  temp: number;
  spo2: number;
  hr: number;
}

export interface ConflictSnapshot {
  label: string;
  vitals: Vitals;
  symptoms: SymptomId[];
  bodyPart: string;
  note: string;
  updatedAt: string;
}

export interface PatientConflict {
  localCopy: ConflictSnapshot;
  serverCopy: ConflictSnapshot;
}

export interface PatientRecord {
  id: string;
  displayId: string;
  name: string;
  age: number;
  sex: 'M' | 'F' | 'O';
  village: string;
  phone: string;
  workerName: string;
  workerPhone: string;
  riskLevel: RiskLevel;
  chiefComplaint: string;
  symptoms: SymptomId[];
  bodyPart: string;
  vitals: Vitals;
  extraNote: string;
  startedAgo: string;
  photoDataUrl: string;
  photoSizeKb: number;
  voiceDuration: string;
  voiceAudioUrl: string;
  voiceTranscriptEn: string;
  voiceTranscriptHi: string;
  preferredModality: Modality;
  syncStatus: SyncStatus;
  version: number;
  conflictCopy: PatientConflict | null;
  updatedAt: string;
  createdAt: string;
}

export interface VisitRecord {
  id: string;
  patientId: string;
  title: string;
  summary: string;
  vitalsSummary: string;
  workerName: string;
  riskLevel: RiskLevel;
  displayDate: string;
  createdAt: string;
}

export interface ConsultMessage {
  id: string;
  patientId: string;
  senderRole: 'doctor' | 'chw' | 'patient';
  senderName: string;
  kind: 'text' | 'qa' | 'voice';
  text: string;
  answerText?: string;
  audioDataUrl?: string;
  audioDuration?: string;
  syncStatus: 'synced' | 'pending';
  createdAt: string;
}

export interface MedicineItem {
  id: string;
  name: string;
  note: string;
  morning: number;
  afternoon: number;
  night: number;
  slot: string;
  badge: string;
}

export interface CarePlan {
  patientId: string;
  doctorName: string;
  instructionsChw: string;
  referralStatus: string;
  audioEnabled: boolean;
  hindiScript: string;
  englishScript: string;
  medicines: MedicineItem[];
  adherence: Record<string, boolean>;
  sentToDoctor: boolean;
  doctorReplied: boolean;
  nextCheckLabel: string;
  updatedAt: string;
}

export interface OutboxItem {
  id: string;
  kind: 'triage' | 'message' | 'adherence' | 'care_plan';
  patientId: string;
  patientName: string;
  summary: string;
  urgent: boolean;
  gzipBytes: number;
  payload: unknown;
  createdAt: string;
}

export interface SessionState {
  isAuthenticated: boolean;
  isLocked: boolean;
  role: UserRole;
  userName: string;
  phoneOrId: string;
  pin: string;
  patientId: string;
  lang: LanguageCode;
  networkMode: NetworkMode;
  activeRoute: AppRoute;
  selectedPatientId: string;
}

export interface AppSnapshot {
  patients: PatientRecord[];
  visits: VisitRecord[];
  messages: ConsultMessage[];
  carePlans: CarePlan[];
}
