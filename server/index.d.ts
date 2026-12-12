import type { Express } from 'express';

export function createApp(options?: { dbPath?: string }): { app: Express; db: unknown };
export function computeClinicalRisk(input: {
  symptoms?: string[];
  vitals?: { bpSys?: number; bpDia?: number; temp?: number; spo2?: number; hr?: number };
}): string;
