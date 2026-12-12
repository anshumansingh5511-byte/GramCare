import type { PatientRecord, RiskLevel, SymptomId, Vitals } from '../types/gramcare';

const RISK_ORDER: Record<RiskLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function computeClinicalRisk(symptoms: SymptomId[], vitals: Vitals): RiskLevel {
  const { bpSys, bpDia, temp, spo2, hr } = vitals;
  if (
    symptoms.includes('chest_pain') ||
    spo2 < 92 ||
    bpSys >= 160 ||
    bpDia >= 100 ||
    temp >= 102 ||
    hr >= 120 ||
    hr <= 45
  ) {
    return 'critical';
  }
  if (
    symptoms.includes('pregnancy_baby') ||
    symptoms.includes('cough_breathing') ||
    bpSys >= 140 ||
    bpDia >= 90 ||
    temp >= 100.8 ||
    spo2 < 95 ||
    hr >= 105
  ) {
    return 'high';
  }
  if (symptoms.length > 0 || temp >= 99.6 || bpSys >= 130) {
    return 'medium';
  }
  return 'low';
}

export interface VitalEval {
  status: 'critical' | 'warning' | 'normal';
  labelEn: string;
  labelHi: string;
}

export function evaluateVitals(vitals: Vitals): {
  bp: VitalEval;
  temp: VitalEval;
  spo2: VitalEval;
  hr: VitalEval;
  abnormalCount: number;
} {
  const bp: VitalEval =
    vitals.bpSys >= 160 || vitals.bpDia >= 100
      ? { status: 'critical', labelEn: '▲ Very High', labelHi: '▲ बहुत अधिक' }
      : vitals.bpSys >= 140 || vitals.bpDia >= 90
        ? { status: 'warning', labelEn: '▲ Elevated', labelHi: '▲ बढ़ा हुआ' }
        : { status: 'normal', labelEn: 'Normal', labelHi: 'सामान्य' };

  const temp: VitalEval =
    vitals.temp >= 102
      ? { status: 'critical', labelEn: '▲ High Fever', labelHi: '▲ तेज बुखार' }
      : vitals.temp >= 100.4
        ? { status: 'warning', labelEn: '▲ Fever', labelHi: '▲ बुखार' }
        : { status: 'normal', labelEn: 'Normal', labelHi: 'सामान्य' };

  const spo2: VitalEval =
    vitals.spo2 < 92
      ? { status: 'critical', labelEn: '▼ Low Oxygen', labelHi: '▼ कम ऑक्सीजन' }
      : vitals.spo2 < 95
        ? { status: 'warning', labelEn: '▼ Borderline', labelHi: '▼ कम सीमा' }
        : { status: 'normal', labelEn: 'Normal', labelHi: 'सामान्य' };

  const hr: VitalEval =
    vitals.hr >= 105 || vitals.hr <= 50
      ? { status: 'critical', labelEn: '▲ Too Fast', labelHi: '▲ बहुत तेज' }
      : vitals.hr >= 96
        ? { status: 'warning', labelEn: '▲ Slightly Fast', labelHi: '▲ हल्का तेज' }
        : { status: 'normal', labelEn: 'Normal', labelHi: 'सामान्य' };

  const abnormalCount = [bp, temp, spo2, hr].filter((v) => v.status !== 'normal').length;
  return { bp, temp, spo2, hr, abnormalCount };
}

export function sortPatientsByRisk(patients: PatientRecord[]): PatientRecord[] {
  return [...patients].sort((a, b) => {
    const riskDiff = RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel];
    if (riskDiff !== 0) return riskDiff;
    if (a.syncStatus === 'conflict' && b.syncStatus !== 'conflict') return -1;
    if (b.syncStatus === 'conflict' && a.syncStatus !== 'conflict') return 1;
    if (a.syncStatus === 'pending' && b.syncStatus === 'synced') return -1;
    if (b.syncStatus === 'pending' && a.syncStatus === 'synced') return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function computeGzipByteLength(data: unknown): Promise<number> {
  const json = typeof data === 'string' ? data : JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
      const compressed = await new Response(stream).arrayBuffer();
      return compressed.byteLength;
    } catch {
      // Fallback below
    }
  }
  // Deterministic compact estimate when CompressionStream is absent
  return Math.max(120, Math.round(bytes.byteLength * 0.45));
}

export function buildChiefComplaint(symptoms: SymptomId[], vitals: Vitals, extraNote: string): string {
  const map: Record<SymptomId, string> = {
    chest_pain: 'Chest pain',
    cough_breathing: 'Cough & breathing difficulty',
    pregnancy_baby: 'Pregnancy / maternal symptom',
    wound_rash: 'Wound / skin rash',
    fever: 'Fever',
  };
  const labels = symptoms.map((s) => map[s]);
  const base = labels.length > 0 ? labels.join(' + ') : 'General health check';
  const tempNote = vitals.temp >= 100 ? ` • ${vitals.temp.toFixed(1)}°F` : '';
  const spo2Note = vitals.spo2 < 94 ? ` • SpO2 ${vitals.spo2}%` : '';
  const tail = extraNote.trim() ? ` — ${extraNote.trim()}` : '';
  return `${base}${tempNote}${spo2Note}${tail}`;
}
