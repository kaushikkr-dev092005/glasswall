import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUpRight, Braces, Check, ChevronRight, CircleCheck,
  Cloud, Cpu, FileText, LockKeyhole, Play, Plus, ScanLine, ShieldCheck, Trash2,
} from 'lucide-react';
import { demoAdapters, fixtureIds, fixtures, type FixtureId } from '../../../demo-fixtures/scenarios';
import { SpeculativeEdgeProxy, type CloudInference, type Preview } from '../../../packages/inference/edge-proxy';
import type { LocalInference } from '../../../packages/inference/local';
import { lines, makeSource } from '../../../packages/privacy/source';
import {
  GlassError, graphSchema, maxSource, type ErrorCode, type Graph, type PipelineState, type RestoredFinding,
} from '../../../packages/shared/protocol';
import './landing.css';
import { WorkspaceHeader, WorkspaceRail, WorkspaceOverview } from './workspace-overview';
import { PipelineFigure, type FigureKind } from './pipeline-figure';

const steps = [
  { id: 'sanitize', name: 'Sanitize locally', location: 'On device', icon: Cpu, description: 'Gemini Nano classifies the source on your device. GlassWall replaces detected values with typed references.' },
  { id: 'validate', name: 'Privacy firewall', location: 'Approval required', icon: ShieldCheck, description: 'A strict schema checks every field. Review the exact outbound graph and approve it when you’re ready.' },
  { id: 'cloud', name: 'Reason in cloud', location: 'Approved graph only', icon: Cloud, description: 'Gemini reads the approved relationships and returns findings tied to evidence anchors.' },
  { id: 'verify', name: 'Restore locally', location: 'On device', icon: LockKeyhole, description: 'GlassWall checks each finding and reconnects it to the original evidence on your device.' },
] as const;

const sampleNames: Record<FixtureId, string> = { finance: 'Finance', security: 'Code review', review: 'Document' };
const defaultSample: FixtureId = 'finance';
type SourceChoice = FixtureId | 'custom';

const pastedTextClassifier: LocalInference = {
  async sanitize(source, _task, signal) {
    signal.throwIfAborted();
    return JSON.stringify({
      relations: source.anchors.map(({ id }) => ({ anchor: id, kind: 'STATEMENT', mentions: [] })),
    });
  },
  async verify(_graph, _plan, signal) { signal.throwIfAborted(); },
};

const simulatedSummary: CloudInference = async (json, _id, signal) => {
  signal.throwIfAborted();
  const graph = graphSchema.parse(JSON.parse(json));
  return {
    plan: { findings: [{
      code: 'SUMMARY', severity: 'info', confidence: 'low', refs: [],
      evidence: graph.relations.slice(0, 4).map(({ anchor }) => anchor),
    }] },
    tokens: null,
  };
};

const demoErrors: Partial<Record<ErrorCode, string>> = {
  unsupported_source: 'Paste a line of text to prepare a graph.',
  source_too_large: 'Use up to 32 non-empty lines and 14,000 characters.',
  privacy_blocked: 'The firewall blocked the graph. Try a smaller excerpt.',
  consent_required: 'This preview expired. Prepare the graph again.',
};

function formatGraph({ v, task, entities, relations }: Graph) {
  const rows = (items: readonly object[]) => items.map((item) => '    ' + JSON.stringify(item)).join(',\n');
  return ['{', '  "v": ' + v + ',', '  "task": ' + JSON.stringify(task) + ',',
    '  "entities": [', rows(entities), '  ],', '  "relations": [', rows(relations), '  ]', '}'].filter(Boolean).join('\n');
}

function GraphCode({ graph, anchor }: { graph: Graph; anchor?: string }) {
  const panel = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const code = panel.current;
    const line = code?.querySelector('[data-inspected="true"]');
    if (!code || !line) return;
    const viewport = code.getBoundingClientRect();
    const row = line.getBoundingClientRect();
    if (row.top < viewport.top || row.bottom > viewport.bottom) code.scrollTop += row.top - viewport.top - 10;
  }, [anchor]);

  return <pre ref={panel} className="gw-graph-code" tabIndex={0} aria-label="Outbound graph JSON"><code>
    {formatGraph(graph).split('\n').map((line, row) => {
      const parts = line.split(/("[^"]*")/g);
      return <span className="gw-code-line" data-inspected={Boolean(anchor && line.includes('"anchor":"' + anchor + '"'))} key={row}>
        {parts.map((part, index) => index % 2 ? <span key={index} className={parts[index + 1]?.startsWith(':') ? 'gw-code-key' : 'gw-code-value'}>{part}</span> : part)}
        {'\n'}
      </span>;
    })}
  </code></pre>;
}

type BenchControls = { prepare: () => void; paste: () => void };

function Workbench({ ref }: { ref: Ref<BenchControls> }) {
  const [kind, setKind] = useState<SourceChoice>(defaultSample);
  const [text, setText] = useState(fixtures[defaultSample].raw as string);
  const [state, setState] = useState<PipelineState>({ phase: 'idle' });
  const [preview, setPreview] = useState<Preview>();
  const [findings, setFindings] = useState<RestoredFinding[]>([]);
  const [inspected, setInspected] = useState<string>();
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const active = useRef<SpeculativeEdgeProxy>(undefined);

  const reset = useCallback(() => {
    const previous = active.current;
    active.current = undefined;
    previous?.cancel();
    setState({ phase: 'idle' });
    setPreview(undefined);
    setFindings([]);
    setInspected(undefined);
  }, []);

  const approve = useCallback(async (engine: SpeculativeEdgeProxy, draft: Preview) => {
    setState({ phase: 'cloud' });
    try {
      const result = await engine.approve(draft);
      if (active.current === engine) setFindings(result);
    } catch (error) {
      if (active.current === engine) setState({ phase: 'error', error: error instanceof GlassError ? error.code : 'verification_failed' });
    }
  }, []);

  const prepare = useCallback(async (choice: SourceChoice, input: string, showSampleResult = false) => {
    reset();
    const sample = choice === 'custom' ? undefined : demoAdapters(choice);
    const engine = new SpeculativeEdgeProxy({
      mode: 'demo',
      local: sample?.local ?? pastedTextClassifier,
      cloud: sample?.cloud ?? simulatedSummary,
      state: (next) => { if (active.current === engine) setState(next); },
      event: () => undefined,
    });
    active.current = engine;
    try {
      const draft = await engine.prepare(() => sample?.source ?? makeSource('text', lines(input)), sample?.task ?? 'summarize');
      if (active.current !== engine) return;
      setPreview(draft);
      if (showSampleResult) await approve(engine, draft);
    } catch {
      // The engine reports allowlisted errors through state.
    }
  }, [approve, reset]);

  useEffect(() => {
    // Open with a completed fictional example so visitors can inspect the three views.
    void prepare(defaultSample, fixtures[defaultSample].raw, true);
    return () => {
      const previous = active.current;
      active.current = undefined;
      previous?.cancel();
    };
  }, [prepare]);

  function edit(next: string) {
    reset();
    setKind('custom');
    setText(next);
  }

  function loadSample(id: FixtureId) {
    setKind(id);
    setText(fixtures[id].raw);
    void prepare(id, fixtures[id].raw, true);
  }

  const { phase, error } = state;
  const awaiting = phase === 'approval' && Boolean(preview);
  const busy = ['extract', 'sanitize', 'validate', 'cloud', 'verify'].includes(phase);
  const paste = useCallback(() => {
    if (kind !== 'custom') {
      reset();
      setKind('custom');
      setText('');
    }
    sourceInput.current?.focus({ preventScroll: true });
  }, [kind, reset]);
  useImperativeHandle(ref, () => ({
    prepare: () => { if (!busy && text.trim()) void prepare(kind, text); },
    paste,
  }), [busy, kind, paste, prepare, text]);
  const completed = phase === 'complete';
  const prepared = awaiting || completed || phase === 'cloud' || phase === 'verify';
  const graph = preview && !error ? graphSchema.parse(JSON.parse(preview.json)) : undefined;
  const mapped = Object.values(preview?.categories ?? {}).reduce((sum, count) => sum + count, 0);
  const status = error ? demoErrors[error] ?? 'The pipeline couldn’t finish. Prepare the graph to try again.'
    : awaiting ? 'Review the graph, then approve the simulated cloud step.'
    : completed ? 'Run complete. Source and findings stayed in this tab.'
    : busy ? 'Running the pipeline…' : 'Prepare the graph to see what can leave your device.';

  function inspectSource(anchor: string, index: number) {
    const line = [...text.matchAll(/[^\r\n]+/g)].filter(([value]) => value.trim())[index];
    if (!line || !sourceInput.current) return;
    setInspected(anchor);
    sourceInput.current.focus({ preventScroll: true });
    sourceInput.current.setSelectionRange(line.index, line.index + line[0].length);
  }

  return <section className="gw-workbench" id="demo" tabIndex={-1} aria-labelledby="workbench-title">
    <div className="gw-workbench-top">
      <div className="gw-bench-heading"><span className="gw-workbench-mode"><i /> Browser demo</span><h2 id="workbench-title">Graph inspector</h2></div>
      <div className="gw-samples" role="group" aria-label="Source examples">
        {fixtureIds.map((id) => <button key={id} type="button" aria-pressed={kind === id} onClick={() => loadSample(id)}>{sampleNames[id]}</button>)}
        <button type="button" aria-pressed={kind === 'custom'} onClick={paste}>Paste text</button>
      </div>
    </div>
    <ol className="gw-stages" aria-label="Inference stages" data-phase={phase}>
      {steps.map(({ id, name, location, icon: Icon }, index) => {
        const done = completed || (prepared && index < 2) || (phase === 'verify' && id === 'cloud');
        return <li key={id} data-state={done ? 'done' : phase === id ? 'active' : 'idle'} data-mode={id === 'cloud' ? 'remote' : 'local'}>
          <span className="gw-stage-icon"><Icon size={17} /></span>
          <span className="gw-stage-text"><strong>{name}</strong><small>{location}</small></span>
          {done ? <Check className="gw-stage-end" size={14} aria-label="Complete" /> : index < steps.length - 1 ? <ChevronRight className="gw-stage-end" size={14} aria-hidden /> : null}
        </li>;
      })}
    </ol>
    <div className="gw-workbench-panes">
      <div className="gw-panel-stack"><div className="gw-pane gw-source" id="source-pane" tabIndex={-1}>
        <header className="gw-pane-head"><h3><FileText size={15} /> Source text</h3><span>{kind === 'custom' ? 'Your input' : 'Sample data'}</span></header>
        <textarea ref={sourceInput} aria-label="Source text" value={text} placeholder="Paste an excerpt to inspect locally…" onChange={(event) => edit(event.target.value)} spellCheck={false} maxLength={maxSource + 1} />
        <div className="gw-pane-foot"><LockKeyhole size={13} /> Stays in this tab <span>{text.length.toLocaleString()} chars</span></div>
      </div>
        {graph && <section className="gw-pane gw-anchors"><h3 className="gw-list-title">Source anchors</h3><ol className="gw-anchor-map" aria-label="Source anchors">
          {graph.relations.map(({ anchor, kind: relation }, index) => <li key={anchor}>
            <button type="button" aria-label={'Inspect source anchor ' + anchor} aria-pressed={inspected === anchor} onClick={() => inspectSource(anchor, index)}>
              <code>{anchor}</code><span>{relation.replaceAll('_', ' ').toLowerCase()}</span><ArrowUpRight size={13} aria-hidden />
            </button>
          </li>)}
        </ol></section>}
      </div>
      <div className="gw-pane gw-outbound" id="graph-pane" tabIndex={-1}>
        <header className="gw-pane-head"><h3><Braces size={16} /> Outbound graph</h3><span>JSON</span></header>
        {graph ? <GraphCode graph={graph} anchor={inspected} /> : <div className="gw-pane-empty"><Braces size={24} /><p>The exact payload appears here after preparation.</p></div>}
        <div className="gw-pane-foot"><ShieldCheck size={14} />{prepared && preview ? <>{mapped} {mapped === 1 ? 'placeholder' : 'placeholders'} · {preview.relationCount} {preview.relationCount === 1 ? 'anchor' : 'anchors'}</> : 'Schema checked on device'}</div>
      </div>
      <div className="gw-panel-stack gw-finding-group"><div className="gw-pane gw-result" id="evidence-pane" tabIndex={-1}>
        <header className="gw-pane-head"><h3><ScanLine size={15} /> Restored evidence</h3><span>On device</span></header>
        {findings.length ? <div className="gw-result-body">
          {findings.map((finding, index) => <article className="gw-finding" key={finding.title + index}>
            <span className="gw-finding-label"><Check size={13} /> {finding.severity === 'info' ? 'Verified finding' : finding.severity + ' severity'}</span>
            <h4>{finding.title}</h4>
            <p>{finding.explanation}</p>
            {finding.sources.map((source) => <details key={source.id}><summary>{source.id} <span>{source.label}</span></summary><p>{source.text}</p></details>)}
          </article>)}
        </div> : <div className="gw-pane-empty"><ScanLine size={24} /><p>Approve the graph to restore a finding against your source.</p></div>}
      </div>
        {findings.length > 0 && preview?.finance && <section className="gw-pane gw-finance-result"><h3 className="gw-list-title">Local calculation</h3><p>{preview.finance}</p></section>}
      </div>
    </div>
    <div className="gw-workbench-bottom">
      <div className="gw-run-status" role={error ? 'alert' : 'status'}>{completed ? <CircleCheck size={16} /> : <span className="gw-status-dot" />}{status}</div>
      <div className="gw-run-actions">
        <button className="gw-icon-button" type="button" aria-label="Clear demo session" title="Clear demo session" disabled={!text && !preview} onClick={() => edit('')}><Trash2 size={16} /></button>
        <button className="gw-control gw-control-primary gw-prepare" type="button" disabled={busy || !text.trim()} onClick={() => {
          if (awaiting && active.current && preview) void approve(active.current, preview);
          else void prepare(kind, text);
        }}>
          {awaiting ? <Check size={15} /> : <Play size={14} />}{awaiting ? 'Approve and run demo' : 'Prepare graph'}
        </button>
      </div>
    </div>
  </section>;
}

const faqs = [
  { question: 'Does GlassWall store my source text?', answer: 'The browser demo holds your input in this tab’s memory. The extension keeps source and reconstructed findings in its local session. Opt-in live telemetry stores stage timing, counts, outcomes, and finding codes in Firestore with a retention limit.' },
  { question: 'What does Gemini receive in live mode?', answer: 'After you approve it, Gemini receives a compact graph of relation types, ordered anchors, and typed placeholder IDs. The graph can still reveal structural context, so review it before sending.' },
  { question: 'Does the browser demo call Gemini?', answer: 'The browser demo runs the same firewall and local restoration with simulated reasoning. Pasted text uses pattern detection and a structural summary. Live model calls run from the Chrome extension.' },
  { question: 'How do I use live inference?', answer: 'Load the GlassWall extension in Chrome with Gemini Nano available. Open its hosted dashboard and sign in with an invited, verified Firebase account. Prepare an analysis, review the graph, and approve it to start cloud reasoning.' },
];

function Brand() {
  return <><span className="gw-brand-mark" aria-hidden="true"><i /><i /><i /></span><span>GlassWall</span></>;
}

const figures: { kind: FigureKind; target: string; title: string; label: string; detail: string }[] = [
  { kind: 'source', target: 'source-pane', title: 'Sanitize locally', label: 'Local source', detail: 'Replace names and amounts with typed references on your device.' },
  { kind: 'graph', target: 'graph-pane', title: 'Inspect the boundary', label: 'Outbound graph', detail: 'Review the exact relationships Gemini can read before you approve.' },
  { kind: 'evidence', target: 'evidence-pane', title: 'Restore the evidence', label: 'Local finding', detail: 'Trace each finding back to the original lines in your browser.' },
];

function PipelineTour() {
  const [hovered, setHovered] = useState<FigureKind>();
  const [focused, setFocused] = useState<FigureKind>();
  return <nav className="gw-plates" id="how-it-works" tabIndex={-1} aria-label="Explore the privacy pipeline">
    {figures.map(({ kind, target, title, label, detail }) =>
      <a href={'#' + target} key={kind} onPointerEnter={() => setHovered(kind)} onPointerLeave={() => setHovered(undefined)}
        onFocus={() => setFocused(kind)} onBlur={() => setFocused(undefined)}>
        <span className="gw-plate-label">{label}</span>
        <PipelineFigure kind={kind} active={hovered === kind || focused === kind} />
        <div className="gw-plate-caption"><h2>{title}<ArrowDown size={16} aria-hidden /></h2><p>{detail}</p></div>
      </a>
    )}
  </nav>;
}

export function Landing() {
  const bench = useRef<BenchControls>(null);

  return <div className="gw-site" id="top">
    <a className="gw-skip" href="#site-main">Skip to content</a>
    <div className="ws-shell"><WorkspaceHeader />
    <div className="ws-layout"><WorkspaceRail />
    <main id="site-main">
      <PipelineTour />
      <WorkspaceOverview onRun={() => bench.current?.prepare()} />
      <div className="gw-workbench-shell"><Workbench ref={bench} /></div>
      <section className="gw-wrap gw-section gw-privacy" id="privacy" tabIndex={-1}>
        <h2>A prompt can reveal more than you intend.</h2>
        <p>In the finance sample, Gemini can see the relationship between revenue and expenses. The company name and exact amounts stay on your device, where GlassWall calculates the margin.</p>
        <table className="gw-boundary">
          <thead><tr><th scope="col">Private source</th><th scope="col">Approved graph</th></tr></thead>
          <tbody>
            <tr><td><code>$284,500</code></td><td><ArrowRight size={14} aria-hidden /><code>E001 · AMOUNT</code></td></tr>
            <tr><td><code>Meridian Kestrel</code></td><td><ArrowRight size={14} aria-hidden /><code>E002 · ORGANIZATION</code></td></tr>
            <tr><td><code>$197,200</code></td><td><ArrowRight size={14} aria-hidden /><code>E003 · AMOUNT</code></td></tr>
          </tbody>
        </table>
      </section>
      <section className="gw-wrap gw-section gw-faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading" tabIndex={-1}>Questions about your data</h2>
        <div className="gw-faq-list">{faqs.map(({ question, answer }) => <details key={question}><summary>{question}<Plus size={19} aria-hidden /></summary><p>{answer}</p></details>)}</div>
      </section>
      <section className="gw-wrap gw-final" aria-labelledby="final-heading">
        <h2 id="final-heading">Try it with your own text.</h2>
        <a className="gw-control gw-control-primary" href="#source-pane" onClick={(event) => {
          event.preventDefault();
          document.getElementById('source-pane')?.scrollIntoView({ block: 'center' });
          bench.current?.paste();
        }}>Paste an excerpt <ArrowUpRight size={16} /></a>
      </section>
    <footer className="gw-wrap gw-footer"><a className="gw-brand" href="#top"><Brand /></a><a className="gw-footer-link" href="/console">Telemetry console <ArrowUpRight size={14} /></a></footer>
    </main></div></div>
  </div>;
}
