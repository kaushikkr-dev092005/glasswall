import { GlassError, type Finding, type Graph, type Plan, type RestoredFinding, type Source, type VaultEntry } from '../shared/protocol';

export const copyByCode: Record<Finding['code'], [title: string, explanation: string, action: string]> = {
  CHECK_AFTER_ACTION: ['Authorization follows a privileged operation', 'The selected operation appears earlier in the source than an authorization check. Confirm the control flow before treating this as a vulnerability.', 'Move authorization ahead of the privileged operation and cover denied requests in tests.'],
  CHECK_ABSENT: ['Review authorization coverage', 'The exported anchors include a privileged operation and no authorization check. The check may exist outside the selected region.', 'Confirm that a trusted authorization check runs on every relevant path.'],
  LOGIC_REVIEW: ['Review a control-flow boundary', 'The selected condition or return may affect which paths reach the surrounding operations.', 'Trace both branches and verify their intended behavior.'],
  DEPENDENCY_REVIEW: ['Review a dependency', 'The referenced dependency or call warrants checking inputs and failure behavior.', 'Verify assumptions at the call boundary and handle failure explicitly.'],
  MARGIN_REVIEW: ['Revenue and expense relationship', 'The graph contains revenue and expense relationships. The cloud cannot calculate an exact value from typed placeholders.', 'Compare amounts locally after confirming their period and currency.'],
  TERMS_REVIEW: ['Review the obligation or term', 'The exported structure contains an obligation, deadline, or exception requiring human review.', 'Confirm applicability, ownership, and exceptions with the document owner.'],
  DISCLOSURE_REVIEW: ['Review the disclosure boundary', 'The selected passage concerns disclosure and may define who can share material.', 'Confirm the authorized recipients and any prerequisites with a qualified reviewer.'],
  SUMMARY: ['Structural summary', 'These source anchors were identified as useful context for the selected task.', 'Review the linked excerpts locally for the original wording.'],
};

export function restore(plan: Plan, graph: Graph, entries: VaultEntry[], source: Source): RestoredFinding[] {
  const vault = new Map(entries.map((entry) => [entry.id, entry]));
  const anchors = new Map(source.anchors.map((anchor) => [anchor.id, anchor]));
  if (vault.size !== graph.entities.length || graph.entities.some((entity) => vault.get(entity.id)?.type !== entity.type)) {
    throw new GlassError('verification_failed');
  }
  return plan.findings.map((finding) => {
    const [title, summary, action] = copyByCode[finding.code];
    const references = finding.refs.map((ref) => {
      const entry = vault.get(ref);
      if (!entry) throw new GlassError('verification_failed');
      return entry.type === 'SECRET' ? '[credential withheld]' : entry.value;
    });
    const sources = finding.evidence.map((id) => {
      const anchor = anchors.get(id);
      if (!anchor) throw new GlassError('verification_failed');
      return anchor;
    });
    const explanation = references.length ? `${summary} Local references: ${references.join(', ')}.` : summary;
    return { title, severity: finding.severity, confidence: finding.confidence, explanation, action, sources };
  });
}

export function localFinancialResult(graph: Graph, entries: VaultEntry[]) {
  if (graph.task !== 'finance') return undefined;
  const getAmount = (kind: 'REVENUE' | 'EXPENSE') => {
    const rows = graph.relations.filter((relation) => relation.kind === kind);
    if (rows.length !== 1) return undefined;
    const amounts = entries.filter((entry) => entry.type === 'AMOUNT' && rows[0]!.refs.includes(entry.id));
    if (amounts.length !== 1) return undefined;
    const match = /^\$(\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.(\d{1,2}))?$/.exec(amounts[0]!.value);
    if (!match) return undefined;
    return Number(match[1]!.replaceAll(',', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  };
  const revenue = getAmount('REVENUE');
  const expense = getAmount('EXPENSE');
  if (!revenue || expense === undefined) return 'Exact figures stayed on device. Local calculation needs one unambiguous USD revenue and expense amount.';
  const result = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((revenue - expense) / 100);
  return `Local arithmetic, assuming matching reporting periods: net ${result}, margin ${((revenue - expense) / revenue * 100).toFixed(1)}%.`;
}
