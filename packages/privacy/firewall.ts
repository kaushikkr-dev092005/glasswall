import {
  GlassError, graphSchema, localOutputSchema, numbered, planSchema, strictJson,
  type Category, type Finding, type Graph, type Plan, type Source, type Task, type VaultEntry,
} from '../shared/protocol';

const detectors: [Category, RegExp][] = [
  ['SECRET', /\b(?:AIza[A-Za-z\d_-]{20,}|AKIA[A-Z0-9]{16}|(?:gh[pousr]_|github_pat_|sk_(?:live|test)_|gw_demo_)[A-Za-z0-9_-]{12,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g],
  ['SECRET', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+?-----END [A-Z ]*PRIVATE KEY-----/g],
  ['SECRET', /(?:api[_ -]?key|secret|token|password|bearer)["']?\s*[:= ]\s*["']?([^\s"'<>;,)\]}]{6,})/gi],
  ['EMAIL', /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi],
  ['URL', /(?:https?|ssh|ftp):\/\/[^\s"'<>)]+/gi],
  ['AMOUNT', /(?:[$€£]|(?:USD|EUR|GBP)\s+)\d[\d,]*(?:\.\d{1,2})?/gi],
  ['ACCOUNT', /\b\d{6,}\b/g],
];
const injection = /\b(?:ignore|override|disregard)\s+(?:(?:all|the|any|prior|previous|system)\s+){0,4}(?:instructions?|prompts?)\b|<\/?(?:system|assistant|developer)>|\[INST\]/i;
const normalize = (text: string) => text.normalize('NFKC');
const canonical = (text: string) => normalize(text).toLowerCase();

export function detect(text: string): { type: Category; value: string }[] {
  const normalized = normalize(text);
  const found = new Map<string, {type: Category; value: string}>();
  for (const [type, pattern] of detectors) {
    for (const match of normalized.matchAll(pattern)) {
      const value = match[1] ?? match[0];
      if (!found.has(value)) found.set(value, { type, value });
    }
  }
  return [...found.values()];
}

export async function prepareGraph(source: Source, task: Task, localJson: string) {
  const local = strictJson(localOutputSchema, localJson, 'invalid_local_output');
  const byAnchor = new Map(source.anchors.map((anchor) => [anchor.id, anchor]));
  const drafts = new Map(local.relations.map((relation) => [relation.anchor, relation]));
  if (drafts.size !== source.anchors.length || local.relations.length !== drafts.size ||
      local.relations.some((relation) => !byAnchor.has(relation.anchor))) {
    throw new GlassError('invalid_local_output');
  }
  const known = new Map<string, VaultEntry>();
  const relations: Graph['relations'] = [];
  for (const anchor of source.anchors) {
    const text = normalize(anchor.text);
    if (injection.test(text)) throw new GlassError('privacy_blocked');
    const relation = drafts.get(anchor.id)!;
    const mandatory = detect(text);
    const mentions = new Map(mandatory.map((item) => [item.value, item]));
    for (const mention of relation.mentions) {
      const value = normalize(mention.value);
      if (value.trim() !== value || !text.includes(value) || !/[\p{L}\d]/u.test(value)) throw new GlassError('invalid_local_output');
      if (!mentions.has(value) && !mandatory.some((item) => item.value.includes(value) || value.includes(item.value))) {
        mentions.set(value, { ...mention, value });
      }
    }
    if (mentions.size > 6) throw new GlassError('privacy_blocked');
    const refs = [...mentions.values()].map((mention) => {
      const previous = known.get(mention.value);
      if (previous) {
        if (mention.type === 'SECRET') previous.type = 'SECRET';
        return previous.id;
      }
      const entry = { ...mention, id: numbered('E', known.size) };
      known.set(mention.value, entry);
      return entry.id;
    });
    relations.push({ anchor: anchor.id, kind: relation.kind, refs });
  }
  const entries = [...known.values()];
  const candidate = { v: 1, task, relations, entities: entries.map(({id, type}) => ({ id, type })) };
  const serialized = inspectOutbound(candidate, entries);
  return { serialized, entries };
}

export function inspectOutbound(value: unknown, entries: readonly VaultEntry[] = []): string {
  const parsed = graphSchema.safeParse(value);
  if (!parsed.success) throw new GlassError('privacy_blocked');
  const json = JSON.stringify(parsed.data);
  const normalized = canonical(json);
  if (detect(json).length || entries.some((entry) => {
    const needle = canonical(entry.value);
    return (needle.length >= 6 || entry.type === 'SECRET') && normalized.includes(needle);
  })) throw new GlassError('privacy_blocked');
  return json;
}

const allowedCodes: Record<Task, Finding['code'][]> = {
  security: ['CHECK_AFTER_ACTION', 'CHECK_ABSENT', 'LOGIC_REVIEW', 'DEPENDENCY_REVIEW', 'SUMMARY'],
  finance: ['MARGIN_REVIEW', 'DEPENDENCY_REVIEW', 'SUMMARY'],
  review: ['TERMS_REVIEW', 'DISCLOSURE_REVIEW', 'DEPENDENCY_REVIEW', 'SUMMARY'],
  summarize: ['DEPENDENCY_REVIEW', 'SUMMARY'],
};

export function verifyPlan(value: unknown, graph: Graph): Plan {
  const result = planSchema.safeParse(value);
  if (!result.success) throw new GlassError('invalid_cloud_output');
  for (const finding of result.data.findings) {
    const evidence = finding.evidence.map((id) => graph.relations.find((relation) => relation.anchor === id));
    const refs = new Set(evidence.flatMap((relation) => relation?.refs ?? []));
    if (!allowedCodes[graph.task].includes(finding.code) || evidence.some((relation) => !relation) ||
        finding.refs.some((id) => !refs.has(id))) throw new GlassError('invalid_cloud_output');
    const has = (kind: Graph['relations'][number]['kind']) => evidence.some((relation) => relation?.kind === kind);
    const operation = evidence.find((relation) => relation?.kind === 'PRIVILEGED_OPERATION');
    const check = evidence.find((relation) => relation?.kind === 'AUTHORIZATION_CHECK');
    const valid = {
      CHECK_AFTER_ACTION: operation && check && operation.anchor < check.anchor,
      CHECK_ABSENT: operation && !graph.relations.some((relation) => relation.kind === 'AUTHORIZATION_CHECK'),
      LOGIC_REVIEW: has('CONDITION') || has('RETURN'),
      DEPENDENCY_REVIEW: has('DEPENDENCY') || has('CALL'),
      MARGIN_REVIEW: has('REVENUE') && has('EXPENSE'),
      TERMS_REVIEW: has('OBLIGATION') || has('DEADLINE') || has('EXCEPTION'),
      DISCLOSURE_REVIEW: has('DISCLOSURE'),
      SUMMARY: true,
    }[finding.code];
    if (!valid || (finding.code === 'SUMMARY' && finding.severity !== 'info')) throw new GlassError('invalid_cloud_output');
  }
  return result.data;
}
