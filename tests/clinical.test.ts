import { describe, expect, it } from 'vitest';
import {
  buildChiefComplaint,
  computeClinicalRisk,
  computeGzipByteLength,
  evaluateVitals,
  sortPatientsByRisk,
} from '../src/lib/clinical';
import { createInitialFallbackSnapshot } from '../src/lib/seedFallback';

describe('Clinical triage risk & sorting engine', () => {
  it('flags critical risk on chest pain or low SpO2 (<92%) or severe BP', () => {
    expect(
      computeClinicalRisk(['chest_pain'], { bpSys: 120, bpDia: 80, temp: 98.6, spo2: 98, hr: 80 }),
    ).toBe('critical');
    expect(
      computeClinicalRisk(['fever'], { bpSys: 120, bpDia: 80, temp: 100.2, spo2: 90, hr: 95 }),
    ).toBe('critical');
    expect(
      computeClinicalRisk([], { bpSys: 164, bpDia: 98, temp: 98.6, spo2: 98, hr: 85 }),
    ).toBe('critical');
  });

  it('flags high risk for pregnancy/breathing symptoms or borderline vitals', () => {
    expect(
      computeClinicalRisk(['pregnancy_baby'], {
        bpSys: 128,
        bpDia: 84,
        temp: 98.6,
        spo2: 98,
        hr: 88,
      }),
    ).toBe('high');
  });

  it('evaluates vital thresholds accurately', () => {
    const res = evaluateVitals({ bpSys: 164, bpDia: 98, temp: 98.8, spo2: 91, hr: 108 });
    expect(res.bp.status).toBe('critical');
    expect(res.temp.status).toBe('normal');
    expect(res.spo2.status).toBe('critical');
    expect(res.hr.status).toBe('critical');
    expect(res.abnormalCount).toBe(3);
  });

  it('sorts patients strictly by risk level and conflict priority', () => {
    const snap = createInitialFallbackSnapshot();
    const reversed = [...snap.patients].reverse();
    const sorted = sortPatientsByRisk(reversed);
    expect(sorted[0].riskLevel).toBe('critical');
    expect(sorted[sorted.length - 1].riskLevel).toBe('high');
  });

  it('computes compact GZIP byte length and readable chief complaints', async () => {
    const bytes = await computeGzipByteLength({
      id: 'gc-4092',
      vitals: { bpSys: 164, bpDia: 98, temp: 98.8, spo2: 91, hr: 108 },
      symptoms: ['chest_pain'],
    });
    expect(bytes).toBeGreaterThan(40);
    expect(bytes).toBeLessThan(400);

    const text = buildChiefComplaint(
      ['fever', 'wound_rash'],
      { bpSys: 132, bpDia: 84, temp: 101.4, spo2: 97, hr: 92 },
      'Left forearm cut',
    );
    expect(text).toContain('Fever + Wound / skin rash');
    expect(text).toContain('101.4°F');
    expect(text).toContain('Left forearm cut');
  });
});
