import { telemetrySchema, type Category, type ErrorCode, type Mode, type Stage, type Telemetry, type VaultEntry } from '../shared/protocol';

type Counts = Pick<Telemetry, 'entities' | 'identity' | 'secret' | 'financial' | 'other'>;
const buckets: Record<Category, Exclude<keyof Counts, 'entities'>> = {
  PERSON: 'identity', ORGANIZATION: 'identity', EMAIL: 'identity',
  SECRET: 'secret', AMOUNT: 'financial', ACCOUNT: 'financial',
  IDENTIFIER: 'other', URL: 'other', FUNCTION: 'other', ROLE: 'other', OTHER: 'other',
};

export function eventFor(input: {
  id: string;
  mode: Mode;
  stage: Stage;
  elapsed: number;
  error?: ErrorCode;
  entries?: readonly VaultEntry[];
  findings?: number;
  code?: Telemetry['code'];
  tokens?: number | null;
}): Telemetry {
  const counts: Counts = { entities: 0, identity: 0, secret: 0, financial: 0, other: 0 };
  for (const entry of input.entries ?? []) {
    counts.entities++;
    counts[buckets[entry.type]]++;
  }
  const status = input.error === 'cancelled' ? 'cancelled'
    : input.error === 'privacy_blocked' || input.error === 'invalid_local_output' ? 'blocked'
    : input.error ? 'failed' : 'passed';
  return telemetrySchema.parse({
    v: 1, analysisId: input.id, at: Date.now(), mode: input.mode, stage: input.stage, status,
    durationMs: Math.max(0, Math.min(3_600_000, Math.round(input.elapsed))), ...counts,
    findings: input.findings ?? 0, code: input.code ?? null, error: input.error ?? null, tokens: input.tokens ?? null,
  });
}

export function compactEvents(input: unknown, max = 500): Telemetry[] {
  if (!Array.isArray(input)) return [];
  const unique = new Map<string, Telemetry>();
  for (const value of input.slice(0, 2_000)) {
    const event = telemetrySchema.safeParse(value);
    if (event.success) unique.set(`${event.data.analysisId}.${event.data.stage}`, event.data);
  }
  return [...unique.values()].sort((left, right) => right.at - left.at).slice(0, max);
}
