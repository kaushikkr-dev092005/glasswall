import { GlassError, graphSchema, type ErrorCode, type Mode, type PipelineState, type Plan,
  type Source, type Stage, type Task, type Telemetry } from '../shared/protocol';
import { detect, inspectOutbound, prepareGraph, verifyPlan } from '../privacy/firewall';
import { localFinancialResult, restore } from '../privacy/restore';
import { SessionVault } from '../privacy/vault';
import { eventFor } from '../telemetry/events';
import type { LocalInference } from './local';

export type CloudInference = (approvedJson: string, id: string, signal: AbortSignal) =>
  Promise<{ plan: Plan; tokens: number | null }>;
export type Preview = {
  id: string;
  json: string;
  categories: Record<string, number>;
  relationCount: number;
  finance?: string;
  insight: string;
  route: 'local-sufficient' | 'cloud-recommended';
  task: Task;
};

export function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

type Run = {
  id: string;
  abort: AbortController;
  started: number;
  stage: Stage;
  stageStarted: number;
  preview?: Preview;
  source?: Source;
  consentTimer?: ReturnType<typeof setTimeout>;
};

export class SpeculativeEdgeProxy {
  private active?: Run;
  private readonly vault = new SessionVault();

  constructor(private readonly options: {
    mode: Mode;
    local: LocalInference;
    cloud: CloudInference;
    state(state: PipelineState): void;
    event(event: Telemetry): void;
    preliminary?(message: string): void;
    timeoutMs?: number;
  }) {}

  private startStage(run: Run, stage: Stage) {
    run.abort.signal.throwIfAborted();
    run.stage = stage;
    run.stageStarted = performance.now();
    this.options.state({ phase: stage, analysisId: run.id });
  }

  private emit(run: Run, stage: Stage, fields: Partial<Parameters<typeof eventFor>[0]> = {}) {
    this.options.event(eventFor({
      id: run.id, mode: this.options.mode, stage, elapsed: performance.now() - run.stageStarted, ...fields,
    }));
  }

  private signal(run: Run) {
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 55_000);
    return AbortSignal.any([run.abort.signal, timeout]);
  }

  private failure(run: Run, error: unknown, fallback: ErrorCode): never {
    const code = error instanceof GlassError ? error.code : error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : fallback;
    if (this.active === run) {
      clearTimeout(run.consentTimer);
      this.emit(run, run.stage, { error: code });
      this.active = undefined;
      this.vault.clear();
      this.options.state({ phase: 'error', analysisId: run.id, error: code });
    }
    throw new GlassError(code);
  }

  cancel() {
    const run = this.active;
    if (run) {
      clearTimeout(run.consentTimer);
      run.abort.abort(new GlassError('cancelled'));
      this.emit(run, run.stage, { error: 'cancelled' });
      this.options.state({ phase: 'error', analysisId: run.id, error: 'cancelled' });
    }
    this.active = undefined;
    this.vault.clear();
  }

  async prepare(extract: (signal: AbortSignal) => Promise<Source> | Source, task: Task): Promise<Preview> {
    this.cancel();
    const started = performance.now();
    const run: Run = { id: crypto.randomUUID(), abort: new AbortController(), started, stage: 'extract', stageStarted: started };
    this.active = run;
    try {
      this.startStage(run, 'extract');
      const extractSignal = this.signal(run);
      const source = await abortable(Promise.resolve(extract(extractSignal)), extractSignal);
      run.abort.signal.throwIfAborted();
      this.emit(run, 'extract');
      const hits = detect(source.anchors.map((anchor) => anchor.text).join('\n')).length;
      this.options.preliminary?.(`${source.anchors.length} local source anchors · ${hits} deterministic sensitive-pattern matches`);
      this.startStage(run, 'sanitize');
      const signal = this.signal(run);
      const draft = await abortable(this.options.local.sanitize(source, task, signal), signal);
      run.abort.signal.throwIfAborted();
      const sanitized = await prepareGraph(source, task, draft);
      await this.vault.put(run.id, sanitized.entries, signal);
      this.emit(run, 'sanitize', { entries: sanitized.entries });
      this.startStage(run, 'validate');
      const graph = graphSchema.parse(JSON.parse(sanitized.serialized));
      const json = inspectOutbound(graph, sanitized.entries);
      const categories: Record<string, number> = {};
      for (const entry of sanitized.entries) categories[entry.type] = (categories[entry.type] ?? 0) + 1;
      const finance = localFinancialResult(graph, sanitized.entries);
      const kinds = graph.relations.map((relation) => relation.kind);
      const insight = kinds.includes('PRIVILEGED_OPERATION') ? 'Local preview identified a potentially privileged operation.'
        : kinds.includes('DEADLINE') ? 'Local preview identified a deadline relationship.'
        : kinds.includes('REVENUE') && kinds.includes('EXPENSE') ? 'Local preview identified revenue and expense relationships.'
        : `Local preview classified ${kinds.length} source anchors.`;
      const preview = {
        id: run.id, json, categories, task, relationCount: graph.relations.length, finance, insight,
        route: task === 'summarize' || finance?.startsWith('Local arithmetic') ? 'local-sufficient' : 'cloud-recommended',
      } satisfies Preview;
      run.preview = preview;
      run.source = source;
      this.emit(run, 'validate');
      this.startStage(run, 'approval');
      run.consentTimer = setTimeout(() => {
        if (this.active !== run || !run.preview) return;
        try { this.failure(run, new GlassError('consent_required'), 'consent_required'); } catch { /* State and vault are cleared by failure. */ }
      }, 600_000);
      if (typeof run.consentTimer === 'object') run.consentTimer.unref();
      return { ...preview, categories: { ...categories } };
    } catch (error) { return this.failure(run, error, 'local_failed'); }
  }

  async approve(preview: Preview, localOnly = false) {
    const run = this.active;
    if (!run?.preview || !run.source || run.preview.id !== preview.id || run.preview.json !== preview.json) {
      throw new GlassError('consent_required');
    }
    run.preview = undefined;
    clearTimeout(run.consentTimer);
    const source = run.source;
    try {
      const entries = await this.vault.read(run.id);
      run.abort.signal.throwIfAborted();
      const graph = graphSchema.parse(JSON.parse(preview.json));
      this.emit(run, 'approval');
      let plan: Plan;
      if (localOnly) {
        plan = { findings: [{ code: 'SUMMARY', severity: 'info', confidence: 'low', refs: [], evidence: graph.relations.slice(0, 4).map((relation) => relation.anchor) }] };
      } else {
        this.startStage(run, 'cloud');
        const signal = this.signal(run);
        const result = await abortable(this.options.cloud(inspectOutbound(graph, entries), run.id, signal), signal);
        run.abort.signal.throwIfAborted();
        plan = verifyPlan(result.plan, graph);
        this.emit(run, 'cloud', { tokens: result.tokens });
      }
      this.startStage(run, 'verify');
      const signal = this.signal(run);
      await abortable(this.options.local.verify(graph, plan, signal), signal);
      run.abort.signal.throwIfAborted();
      const findings = restore(plan, graph, entries, source);
      this.emit(run, 'verify');
      this.startStage(run, 'complete');
      this.emit(run, 'complete', { elapsed: performance.now() - run.started, findings: findings.length, code: plan.findings[0]?.code });
      this.active = undefined;
      this.vault.clear();
      return findings;
    } catch (error) { return this.failure(run, error, 'verification_failed'); }
  }
}
