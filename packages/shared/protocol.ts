import { z } from 'zod';

export const categories = ['PERSON', 'ORGANIZATION', 'EMAIL', 'SECRET', 'IDENTIFIER', 'URL', 'AMOUNT', 'ACCOUNT', 'FUNCTION', 'ROLE', 'OTHER'] as const;
export const relationKinds = ['DECLARATION', 'CONDITION', 'AUTHORIZATION_CHECK', 'PRIVILEGED_OPERATION', 'CALL', 'RETURN', 'DEPENDENCY', 'REVENUE', 'EXPENSE', 'OBLIGATION', 'DEADLINE', 'EXCEPTION', 'DISCLOSURE', 'STATEMENT'] as const;
export const tasks = ['security', 'finance', 'review', 'summarize'] as const;
export const findingCodes = ['CHECK_AFTER_ACTION', 'CHECK_ABSENT', 'LOGIC_REVIEW', 'DEPENDENCY_REVIEW', 'MARGIN_REVIEW', 'TERMS_REVIEW', 'DISCLOSURE_REVIEW', 'SUMMARY'] as const;
export const severities = ['critical', 'high', 'medium', 'low', 'info'] as const;
export const stages = ['extract', 'sanitize', 'validate', 'approval', 'cloud', 'verify', 'complete'] as const;
export const errors = ['unsupported_source', 'source_too_large', 'pdf_no_text', 'local_unavailable', 'local_downloading', 'local_failed', 'invalid_local_output', 'privacy_blocked', 'consent_required', 'cloud_unavailable', 'auth_required', 'rate_limited', 'invalid_cloud_output', 'verification_failed', 'vault_unavailable', 'cancelled', 'timeout'] as const;
export const maxSegments = 32;
export const maxSource = 14_000;

export const anchorId = z.string().regex(/^A(?:00[1-9]|0[12][0-9]|03[0-2])$/);
export const entityId = z.string().regex(/^E(?:00[1-9]|0[1-7][0-9]|080)$/);
export const uuid = z.uuidv4();
export const basis = z.enum(['low', 'medium', 'high']);
const category = z.enum(categories);
const relationKind = z.enum(relationKinds);
const taskSchema = z.enum(tasks);
export const codeSchema = z.enum(findingCodes);
const severity = z.enum(severities);
export const errorSchema = z.enum(errors);
export const stageSchema = z.enum(stages);
const limitedMs = z.number().int().min(0).max(3_600_000);
const unique = (items: string[]) => new Set(items).size === items.length;

export const graphSchema = z.strictObject({
  v: z.literal(1),
  task: taskSchema,
  entities: z.array(z.strictObject({ id: entityId, type: category })).max(80),
  relations: z.array(z.strictObject({ anchor: anchorId, kind: relationKind, refs: z.array(entityId).max(6).refine(unique) })).min(1).max(maxSegments),
}).superRefine((graph, ctx) => {
  const ids = graph.entities.map((entity) => entity.id);
  const refs = new Set(graph.relations.flatMap((relation) => relation.refs));
  if (ids.some((id, index) => id !== numbered('E', index) || !refs.has(id)) ||
      graph.relations.some((relation, index) => index > 0 && relation.anchor <= graph.relations[index - 1]!.anchor) ||
      [...refs].some((id) => !ids.includes(id))) ctx.addIssue({ code: 'custom', message: 'Invalid graph references or order' });
});

export const localOutputSchema = z.strictObject({
  relations: z.array(z.strictObject({
    anchor: anchorId,
    kind: relationKind,
    mentions: z.array(z.strictObject({ type: category, value: z.string().min(1).max(200) })).max(6),
  })).min(1).max(maxSegments),
});

export const planSchema = z.strictObject({
  findings: z.array(z.strictObject({
    code: codeSchema,
    severity,
    confidence: basis,
    refs: z.array(entityId).max(6).refine(unique),
    evidence: z.array(anchorId).min(1).max(4).refine(unique),
  })).min(1).max(8),
});

export const telemetrySchema = z.strictObject({
  v: z.literal(1),
  analysisId: uuid,
  at: z.number().int().min(1_700_000_000_000).max(4_102_444_800_000),
  mode: z.enum(['live', 'demo']),
  stage: stageSchema,
  status: z.enum(['passed', 'blocked', 'failed', 'cancelled']),
  durationMs: limitedMs,
  entities: z.number().int().min(0).max(80),
  identity: z.number().int().min(0).max(80),
  secret: z.number().int().min(0).max(80),
  financial: z.number().int().min(0).max(80),
  other: z.number().int().min(0).max(80),
  findings: z.number().int().min(0).max(8),
  code: codeSchema.nullable(),
  error: errorSchema.nullable(),
  tokens: z.number().int().min(0).max(100_000).nullable(),
}).refine((event) => event.entities === event.identity + event.secret + event.financial + event.other &&
  (event.status === 'passed' ? event.error === null : event.error !== null) &&
  (event.stage === 'complete' || (event.code === null && event.findings === 0)) &&
  (event.stage === 'sanitize' || event.entities === 0) &&
  (event.stage === 'cloud' || event.tokens === null) &&
  (event.code === null || event.findings > 0));

export type Category = typeof categories[number];
export type Task = typeof tasks[number];
export type Stage = typeof stages[number];
export type ErrorCode = typeof errors[number];
export type Graph = z.infer<typeof graphSchema>;
export type LocalOutput = z.infer<typeof localOutputSchema>;
export type Plan = z.infer<typeof planSchema>;
export type Finding = Plan['findings'][number];
export type Telemetry = z.infer<typeof telemetrySchema>;
export type Mode = Telemetry['mode'];
export type SourceAnchor = { id: string; text: string; label: string; domPath?: number[] };
export type Source = { kind: 'page' | 'selection' | 'github' | 'pdf' | 'text'; anchors: SourceAnchor[] };
export type VaultEntry = { id: string; type: Category; value: string };
export type RestoredFinding = { severity: Finding['severity']; confidence: Finding['confidence']; title: string; explanation: string; action: string; sources: SourceAnchor[] };
export type PipelineState = { phase: Stage | 'error' | 'idle'; analysisId?: string; error?: ErrorCode };

export class GlassError extends Error {
  constructor(readonly code: ErrorCode) { super(code); }
}

export function numbered(prefix: 'A' | 'E', index: number) {
  return `${prefix}${String(index + 1).padStart(3, '0')}`;
}

export function strictJson<T>(schema: z.ZodType<T>, value: string, code: ErrorCode): T {
  try {
    if (value.length > 48_000) throw new Error();
    return schema.parse(JSON.parse(value));
  } catch {
    throw new GlassError(code);
  }
}
