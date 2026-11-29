import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowDownRight, ArrowRight, Braces, Check, ChevronDown, CircleHelp, CircleAlert, ExternalLink, LockKeyhole, ShieldCheck, Trash2, X } from 'lucide-react';
import type { Mode, PipelineState, Task, Telemetry } from '../../../packages/shared/protocol';
import { stages, type Hero, type HistoryItem, type ModelStatus, type StageId } from './presentation';

type PanelTab = 'analyze' | 'vault';

export function Brand() {
  return <div className="panel-brand"><span className="mark"><ShieldCheck size={19} aria-hidden="true" /></span><div><strong>GlassWall</strong><small>Private inference</small></div></div>;
}

function TabSwitch({ tab, onChange }: { tab: PanelTab; onChange(tab: PanelTab): void }) {
  const ref = useRef<HTMLDivElement>(null);
  function navigate(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'analyze' : event.key === 'End' ? 'vault' : tab === 'analyze' ? 'vault' : 'analyze';
    onChange(next);
    ref.current?.querySelector<HTMLButtonElement>(`#tab-${next}`)?.focus();
  }
  return <div className="segmented panel-tabs" role="tablist" aria-label="GlassWall workspace" ref={ref} onKeyDown={navigate}>
    <button id="tab-analyze" role="tab" aria-selected={tab === 'analyze'} aria-controls="analyze-pane" tabIndex={tab === 'analyze' ? 0 : -1} onClick={() => onChange('analyze')}>Analyze</button>
    <button id="tab-vault" role="tab" aria-selected={tab === 'vault'} aria-controls="vault-pane" tabIndex={tab === 'vault' ? 0 : -1} onClick={() => onChange('vault')}>Privacy vault</button>
  </div>;
}

export function TitleBar({ tab, onTab, mode, onMode, onDashboard, busy, preview }: {
  tab: PanelTab; onTab(tab: PanelTab): void; mode: Mode; onMode(mode: Mode): void; onDashboard(): void; busy: boolean; preview: boolean;
}) {
  return <header className="title-bar">
    <div className="brand-row"><Brand /><button className="icon-button" type="button" title="Open telemetry dashboard" aria-label="Open telemetry dashboard" onClick={onDashboard} disabled={preview}><ExternalLink size={17} /></button></div>
    <div className="nav-row">
      <TabSwitch tab={tab} onChange={onTab} />
      {tab === 'analyze' && <div className="segmented mode-switch" role="group" aria-label="Inference mode">
        <button aria-pressed={mode === 'live'} disabled={busy || preview} onClick={() => onMode('live')}>Live<span className="sr-only"> inference</span></button>
        <button aria-pressed={mode === 'demo'} disabled={busy || preview} onClick={() => onMode('demo')}>Demo<span className="sr-only"> fixtures</span></button>
      </div>}
    </div>
  </header>;
}

const hairlines = Array.from({ length: 44 }, (_, index) => ({
  x: 5 + index * 9, upper: 2 + index % 4 * 8, length: 25 + index % 5 * 4,
}));

function SignalField({ field, placeholders }: { field: Hero['field']; placeholders: number }) {
  return <svg aria-hidden="true" className="signal-field" data-field={field} viewBox="0 0 400 222" preserveAspectRatio="xMidYMin slice">
    <path className="signal-gate" d="M0 64H400" />
    {hairlines.map(({ x, upper, length }, index) => {
      const arc = Math.round(24 * Math.sin(Math.PI * x / 400));
      return <g key={x} className="signal-strand" data-mapped={placeholders > 0 && Math.floor(index * Math.min(placeholders, 44) / 44) !== Math.floor((index + 1) * Math.min(placeholders, 44) / 44)} style={{ '--step': index, '--lift': `${-arc}px` } as CSSProperties}>
        <path className="signal-head" d={`M${x} ${upper}v${length}`} />
        <path className="signal-tail" d={`M${x} ${upper + length + 8}v${length + 5}m0 8v${length + 9}`} />
      </g>;
    })}
  </svg>;
}

function OrbitIcon({ placeholders, active }: { placeholders: number; active: boolean }) {
  return <div className="orbit-icon" aria-hidden="true">
    <span><ShieldCheck size={24} strokeWidth={1.45} /></span>
    <svg className="orbit-dots" data-active={active} viewBox="0 0 82 82">
      <circle className="orbit-track" cx="41" cy="41" r="37" />
      {Array.from({ length: placeholders }, (_, index) => {
        const angle = (index / placeholders) * Math.PI * 2;
        return <circle key={index} cx={41 + 37 * Math.cos(angle)} cy={41 + 37 * Math.sin(angle)} r={placeholders <= 24 ? 2 : 1.2} />;
      })}
    </svg>
  </div>;
}

function Elapsed({ started }: { started: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="mono" aria-hidden="true"> · {(Math.max(0, now - started) / 1000).toFixed(1)} s</span>;
}

function ActionPill({ source, label, disabled, onAnalyze }: { source: string; label: string; disabled: boolean; onAnalyze(): void }) {
  return <div className="action-pill">
    <span className="action-source" title={source}><span className="status-dot" /><span>{source}</span></span>
    <button className="primary" disabled={disabled} onClick={onAnalyze}>{label}<ArrowRight size={15} aria-hidden="true" /></button>
  </div>;
}

export function HeroStatus({ hero, placeholders, source, demo, busy, started, disabled, preview, onAnalyze }: {
  hero: Hero; placeholders: number; source: string; demo: boolean; busy: boolean; started: number; disabled: boolean; preview: boolean; onAnalyze(): void;
}) {
  return <section className="hero-status" data-hero={hero.kind} aria-labelledby="hero-title">
    <SignalField field={hero.field} placeholders={placeholders} />
    {(demo || preview) && <span className="pill hero-badge">{preview ? 'State preview' : 'Demo data'}</span>}
    <OrbitIcon placeholders={placeholders} active={busy} />
    <h1 id="hero-title">{hero.headline}</h1>
    <p className="hero-description">{hero.description}{busy && started > 0 && <Elapsed key={started} started={started} />}</p>
    <ActionPill source={source} label={busy ? 'Analyzing' : 'Analyze'} disabled={disabled} onAnalyze={onAnalyze} />
  </section>;
}

export function ControlChips({ children }: { children: ReactNode }) {
  return <section className="control-chips" aria-label="Analysis options">{children}</section>;
}

export function ModelStatusChip({ model, download, busy, onPrepare }: { model: ModelStatus; download?: number; busy: boolean; onPrepare(): void }) {
  const status = download !== undefined ? `downloading ${Math.round(download * 100)}%` : model === 'available' ? 'ready' : model === 'downloadable' ? 'download required' : model;
  return <div className="model-row">
    <span className="model-chip" data-model={model}><span className="status-dot" /> Gemini Nano · {status}</span>
    {model !== 'available' && model !== 'checking' && <button className="text-action" type="button" disabled={download !== undefined || busy} onClick={onPrepare}>Prepare model</button>}
  </div>;
}

const stagePaths: Record<StageId, string> = {
  sanitize: 'M4 5v6m0 4v4M9 3v4m0 3v10m5-15v9m0 4v3m5-17v7m0 4v3',
  validate: 'M3 12h18M6 4v4m0 8v4m6-16v6m0 4v6m6-16v4m0 8v4',
  cloud: 'M4 19c0-5 4-9 8-9s8 4 8 9M8 19c0-3 2-5 4-5s4 2 4 5M12 3v4m-6-2 2 3m10-3-2 3',
  verify: 'M3 4l5 8-5 8m6-16 5 8-5 8m6-16 5 8-5 8',
};

export function PipelineCards({ state, events, preliminary, cancellable, onCancel }: {
  state: PipelineState; events: Telemetry[]; preliminary: string; cancellable: boolean; onCancel(): void;
}) {
  return <section className="pipeline" aria-labelledby="pipeline-title">
    <div className="split"><h2 id="pipeline-title">Inference timeline</h2>{cancellable && <button className="text-action" onClick={onCancel}>Cancel <X size={14} /></button>}</div>
    <ol className="stage-grid">{stages.map(({ id, name, caption, label }) => {
      const event = events.find(({ stage }) => stage === id);
      const status = state.phase === id ? 'active' : event?.status ?? (state.phase === 'complete' && id === 'cloud' ? 'skipped' : 'idle');
      return <li className="stage-card" data-state={status} data-stage={id} key={id} aria-label={label}>
        <div className="split"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={stagePaths[id]} /></svg>
          {status === 'passed' && <Check size={16} className="passed-icon" aria-label="Passed" />}
          {(status === 'blocked' || status === 'failed') && <CircleAlert size={16} className="warning-icon" aria-label={status} />}
        </div>
        <h3>{name}</h3><small>{caption}</small>
        <span className="stage-time mono">{status === 'active' ? 'Running' : status === 'passed' ? `${event?.durationMs} ms` : status === 'idle' ? '—' : status}</span>
      </li>;
    })}</ol>
    {preliminary && <p className="hint">{preliminary}</p>}
  </section>;
}

export function CheckChips({ events, demo }: { events: Telemetry[]; demo: boolean }) {
  const ids = useId();
  const [selected, setSelected] = useState('');
  const sanitized = events.find(({ stage, status }) => stage === 'sanitize' && status === 'passed');
  const passed = (stage: StageId) => events.some((event) => event.stage === stage && event.status === 'passed');
  const checks = [
    ...(sanitized?.identity ? [{ id: 'identity', name: 'Identities masked', detail: 'The local sanitizer substituted typed placeholders for identities in the source.' }] : []),
    ...(sanitized ? [{ id: 'counts', name: 'Placeholders mapped', count: sanitized.entities, detail: 'The number of typed placeholders produced by local sanitization.' }] : []),
    ...(passed('validate') ? [{ id: 'gate', name: 'Firewall validated', detail: 'The outbound graph passed the privacy firewall’s schema and leakage checks.' }] : []),
    ...(passed('cloud') ? [{ id: 'cloud', name: demo ? 'Demo graph processed' : 'Cloud received abstracted graph', detail: demo ? 'The scripted reasoning adapter processed the graph inside this extension.' : 'Cloud reasoning completed using the approved graph.' }] : []),
    ...(passed('verify') ? [{ id: 'restore', name: 'Restored locally', detail: 'The extension verified the findings and restored their source evidence on this device.' }] : []),
  ];
  const detail = checks.find(({ id }) => id === selected)?.detail;
  if (!checks.length) return null;
  return <section className="checks" aria-label="Privacy checks">
    <h2>Privacy checks</h2>
    <div className="check-row">{checks.map(({ id, name, ...check }) => <button key={id} className="check-chip" aria-expanded={selected === id} aria-controls={ids} onClick={() => setSelected(selected === id ? '' : id)}><span className="status-dot" />{name}{'count' in check && <span className="mono">{check.count as number}</span>}<ArrowDownRight size={12} aria-hidden="true" /></button>)}</div>
    <p id={ids} className="check-detail hint" hidden={!detail}>{detail}</p>
  </section>;
}

export function PrivacyPreview({ graph, original, restored }: { graph?: string; original?: string; restored?: string }) {
  const [selected, setSelected] = useState('abstracted');
  const views = [
    { id: 'original', name: 'Original', content: original },
    { id: 'abstracted', name: 'Abstracted', content: graph && JSON.stringify(JSON.parse(graph), null, 2) },
    { id: 'restored', name: 'Restored', content: restored },
  ].filter(({ content }) => Boolean(content));
  const view = views.find(({ id }) => id === selected) ?? views[0];
  if (!graph || !view) return null;
  return <section className="privacy-preview" aria-label="What leaves your device">
    <h2>What leaves your device</h2>
    <div className="segmented preview-switch" role="group" aria-label="Preview view">{views.map(({ id, name }) => <button key={id} aria-pressed={view.id === id} onClick={() => setSelected(id)}>{name}</button>)}</div>
    {view.id !== 'abstracted' && <p className="hint">{view.id === 'original' ? 'Original text stays on this device.' : 'Verified evidence restored on this device.'}</p>}
    <pre aria-label={view.id === 'abstracted' ? 'Approved payload preview' : `${view.name} local excerpt`}>{view.id === 'abstracted'
      ? view.content?.split(/\b(E\d{3})\b/g).map((part, index) => index % 2 ? <mark key={index}>{part}</mark> : part)
      : view.content}</pre>
    <details><summary>View exact serialized JSON</summary><pre>{graph}</pre></details>
  </section>;
}

export function TelemetryAccordion({ children }: { children: ReactNode }) {
  return <details className="panel-card settings"><summary><Braces size={17} aria-hidden="true" /> Telemetry &amp; connection <ChevronDown size={16} aria-hidden="true" /></summary><div className="settings-content">{children}</div></details>;
}

export function StateBanner({ problem, notice, onRetry, onInstructions }: { problem?: string; notice: string; onRetry?(): void; onInstructions?(): void }) {
  if (!problem && !notice) return null;
  const Icon = problem ? CircleAlert : CircleHelp;
  return <aside className="state-banner" data-problem={Boolean(problem)}>
    <div role={problem ? 'alert' : 'status'}><Icon size={18} aria-hidden="true" /><p>{problem || notice}</p></div>
    {problem && notice && <p className="hint" role="status">{notice}</p>}
    {(onRetry || onInstructions) && <div className="banner-actions">
      {onRetry && <button className="secondary" onClick={onRetry}>Retry</button>}
      {onInstructions && <button className="secondary" onClick={onInstructions}>Open instructions <ExternalLink size={13} /></button>}
    </div>}
  </aside>;
}

export function VaultList({ history, active, summary, taskNames, onClear }: {
  history: HistoryItem[]; active: boolean; summary: Record<string, number>; taskNames: Record<Task, string>; onClear(): void;
}) {
  const [query, setQuery] = useState('');
  const match = query.trim().toLowerCase();
  const filtered = history.filter(({ task, analysisId, mode }) => `${taskNames[task]} ${analysisId} ${mode}`.toLowerCase().includes(match));
  return <section className="panel-card vault">
    <h1>Privacy vault</h1>
    <p className="hint">{active ? 'Session vault active · encrypted with AES-GCM.' : 'Session vault empty.'} The key is held in this panel’s memory.</p>
    {!!Object.keys(summary).length && <dl className="categories">{Object.entries(summary).map(([category, count]) => <div className="split" key={category}><dt>{category}</dt><dd className="mono">{count}</dd></div>)}</dl>}
    <label>Search this session <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Task or analysis ID" /></label>
    {filtered.length > 0 ? <ul className="vault-list">{filtered.map((run) => <li key={run.analysisId} className="vault-record">
      <div className="split"><h3>{taskNames[run.task]}</h3><span className="mono">{run.durationMs} ms</span></div>
      <div className="check-row"><span className="pill"><Check size={12} /> Verified</span><span className="pill">{run.mode === 'demo' ? 'Demo data' : 'Live inference'}</span><span className="pill"><span className="mono">{run.findings}</span> {run.findings === 1 ? 'finding' : 'findings'}</span></div>
      <div className="split hint"><time dateTime={new Date(run.at).toISOString()}>{new Date(run.at).toLocaleString()}</time><span className="mono" title={run.analysisId}>{run.analysisId.slice(0, 8)}</span></div>
    </li>)}</ul> : <div className="vault-empty"><LockKeyhole size={26} strokeWidth={1.25} aria-hidden="true" /><p>{query.trim() ? 'No analyses match your search.' : 'Completed analyses will appear here during this session.'}</p></div>}
    <button className="secondary danger" onClick={() => { onClear(); setQuery(''); }}><Trash2 size={16} /> Delete local session</button>
  </section>;
}
