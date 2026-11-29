import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, Braces, Check, ChevronDown, CircleHelp, Cloud, Cpu, ExternalLink, FileText, FlaskConical, Globe2,
  LockKeyhole, ScanLine, ShieldCheck, Trash2, X,
} from 'lucide-react';
import { fixtureIds, fixtures, demoAdapters, type FixtureId } from '../../../demo-fixtures/scenarios';
import { SpeculativeEdgeProxy, type Preview } from '../../../packages/inference/edge-proxy';
import { availability, nativeInference, warmNative, type LocalAvailability, type LocalInference } from '../../../packages/inference/local';
import { lines, makeSource } from '../../../packages/privacy/source';
import { copyByCode } from '../../../packages/privacy/restore';
import { GlassError, type ErrorCode, type Mode, type PipelineState, type RestoredFinding, type Source, type Task, type Telemetry } from '../../../packages/shared/protocol';
import { BridgeClient, getBridgeOrigin } from './bridge-client';
import { readPdf, readTab, type TabTarget } from './extract';
import './theme.css';

const labels = [
  { id: 'sanitize', name: 'Local sanitization', icon: Cpu },
  { id: 'validate', name: 'Privacy firewall', icon: ShieldCheck },
  { id: 'cloud', name: 'Cloud reasoning', icon: Cloud },
  { id: 'verify', name: 'Local verification', icon: LockKeyhole },
];
const taskNames: Record<Task, string> = { security: 'Security audit', finance: 'Financial review', review: 'Document review', summarize: 'Structural summary' };
const sourceNames = { page: 'Current page', selection: 'Selection', github: 'GitHub diff', pdf: 'PDF upload', text: 'Pasted text' };
const errorCopy: Record<ErrorCode, string> = {
  unsupported_source: 'No supported text was found. Use a regular webpage, select text, open GitHub Files changed, or paste an excerpt.',
  source_too_large: 'This source exceeds 32 segments or 14,000 characters. Select a smaller excerpt and retry.',
  pdf_no_text: 'This PDF has no extractable text. Scanned pages require OCR before upload.',
  local_unavailable: 'Gemini Nano is unavailable in this browser profile or on this device. Check Chrome’s built-in AI requirements or use a fictional demo.',
  local_downloading: 'Prepare Gemini Nano from the model control, wait for the download, then retry.',
  local_failed: 'Gemini Nano could not process the excerpt. Try a shorter excerpt or check the selected local adapter.',
  invalid_local_output: 'The local model returned an invalid or unsupported structure. No graph was released. Try a smaller excerpt.',
  privacy_blocked: 'The firewall blocked this graph. Check the source for credential-heavy lines or embedded prompts and select a narrower region.',
  consent_required: 'The preview expired or changed. Prepare the graph again and review it before sending.',
  cloud_unavailable: 'The cloud bridge or Gemini endpoint is unavailable. Reconnect the hosted dashboard, then prepare and approve a new request.',
  auth_required: 'Sign in with a verified account in the hosted dashboard, then prepare and approve a new request.',
  rate_limited: 'The cloud rate limit was reached. Wait a minute and approve a new request.',
  invalid_cloud_output: 'Cloud output failed the evidence and reference checks. Prepare a new request to retry.',
  verification_failed: 'Local evidence verification failed. No unverified result was displayed.',
  vault_unavailable: 'The session vault is unavailable. Prepare a new analysis.',
  cancelled: 'Analysis cancelled. Session vault cleared.',
  timeout: 'This stage timed out. Check availability and retry with a smaller excerpt.',
};

let configured: Promise<LocalInference> | undefined;
function selectedLocal() {
  if (import.meta.env.VITE_LOCAL_ADAPTER !== 'firebase') return Promise.resolve(nativeInference);
  configured ??= import('../../../packages/inference/firebase-local').then(({configuredLocalInference}) => configuredLocalInference({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY, projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }));
  return configured;
}

const liveLocal: LocalInference = {
  async sanitize(source, task, signal) { return (await selectedLocal()).sanitize(source, task, signal); },
  async verify(graph, plan, signal) { return (await selectedLocal()).verify(graph, plan, signal); },
};

function Panel() {
  const [tab, setTab] = useState<'analyze' | 'vault'>('analyze');
  const [mode, setMode] = useState<Mode>('live');
  const [kind, setKind] = useState<Source['kind']>('page');
  const [task, setTask] = useState<Task>('summarize');
  const [fixture, setFixture] = useState<FixtureId>('security');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File>();
  const [state, setState] = useState<PipelineState>({ phase: 'idle' });
  const [preview, setPreview] = useState<Preview>();
  const [summary, setSummary] = useState<Preview['categories']>({});
  const [preliminary, setPreliminary] = useState('');
  const [result, setResult] = useState<RestoredFinding[]>([]);
  const [finance, setFinance] = useState<string>();
  const [timings, setTimings] = useState<Telemetry[]>([]);
  const [target, setTarget] = useState<TabTarget>();
  const [notice, setNotice] = useState('');
  const [bridgeStatus, setBridgeStatus] = useState({ connected: false, signedIn: false, configured: false });
  const [telemetry, setTelemetry] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [model, setModel] = useState<LocalAvailability | 'checking'>('checking');
  const [download, setDownload] = useState<number>();
  const proxy = useRef<SpeculativeEdgeProxy>(undefined);
  const bridge = useRef<BridgeClient>(undefined);
  const generation = useRef(0);
  const consent = useRef(false);
  const queue = useRef<Telemetry[]>([]);
  const flushing = useRef(false);
  const localTarget = useRef<TabTarget>(undefined);
  const downloadController = useRef<AbortController>(undefined);
  const contextTab = useRef<number>(undefined);

  function removeAnnotations() {
    const previous = localTarget.current;
    if (!previous) return;
    void chrome.tabs.sendMessage(previous.tabId, { action: 'annotate', items: [] }, { documentId: previous.documentId }).catch(() => undefined);
    localTarget.current = undefined;
  }

  async function flush(selectedMode: Mode) {
    if (flushing.current || !consent.current || !bridge.current) return;
    const cutoff = Date.now() - 86_400_000;
    const retained = queue.current.filter((item) => item.at >= cutoff);
    if (retained.length !== queue.current.length) {
      queue.current = retained;
      setPendingCount(retained.length);
    }
    const batch = retained.filter((item) => item.mode === selectedMode).slice(0, 24);
    if (!batch.length) return;
    flushing.current = true;
    try {
      if (await bridge.current.telemetry(batch)) {
        const sent = new Set(batch);
        queue.current = queue.current.filter((item) => !sent.has(item));
        setPendingCount(queue.current.length);
      }
    } finally { flushing.current = false; }
  }

  useEffect(() => {
    let previousSignIn = false;
    const client = new BridgeClient((status) => {
      if (previousSignIn && !status.signedIn) {
        queue.current = queue.current.filter((event) => event.mode !== 'live');
        setPendingCount(queue.current.length);
      }
      previousSignIn = status.signedIn;
      setBridgeStatus(status);
    });
    bridge.current = client;
    let alive = true;
    void availability().then((value) => { if (alive) setModel(value); });
    return () => {
      alive = false;
      proxy.current?.cancel();
      client.dispose();
      downloadController.current?.abort();
    };
  }, []);

  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    if (!bridgeStatus.connected || !telemetry) return;
    void flushRef.current(mode);
    const timer = window.setInterval(() => void flushRef.current(mode), 1000);
    return () => window.clearInterval(timer);
  }, [bridgeStatus.connected, bridgeStatus.signedIn, mode, telemetry]);

  const runContext = useRef<(tabId: number) => void>(undefined);
  runContext.current = (tabId) => {
    setMode('live');
    setKind('selection');
    setTask('summarize');
    setTab('analyze');
    contextTab.current = tabId;
    void prepare('live', 'selection', 'summarize', tabId);
  };
  useEffect(() => {
    let key = '';
    let disposed = false;
    const take = (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      const pending = value as { tabId?: number; at?: number };
      if (typeof pending.tabId === 'number' && typeof pending.at === 'number' && Date.now() - pending.at < 12_000) {
        void chrome.storage.session.remove(key);
        runContext.current?.(pending.tabId);
      }
    };
    const changed: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'session') take(changes[key]?.newValue);
    };
    void chrome.windows.getCurrent().then(async (current) => {
      if (disposed) return;
      key = `glasswall-context-${current.id}`;
      chrome.storage.onChanged.addListener(changed);
      const stored = await chrome.storage.session.get(key);
      if (!disposed) take(stored[key]);
    }).catch(() => undefined);
    return () => { disposed = true; chrome.storage.onChanged.removeListener(changed); };
  }, []);

  function reset(clearInput = false) {
    generation.current++;
    proxy.current?.cancel();
    proxy.current = undefined;
    removeAnnotations();
    setPreview(undefined);
    setTarget(undefined);
    setSummary({});
    setResult([]);
    setFinance(undefined);
    setPreliminary('');
    setTimings([]);
    setState({ phase: 'idle' });
    setNotice(clearInput ? 'Session vault erased and local inputs cleared.' : '');
    if (clearInput) {
      setText('');
      setFile(undefined);
      contextTab.current = undefined;
    }
  }

  async function prepare(requestMode = mode, requestKind = kind, requestTask = task, tabId?: number) {
    reset();
    const current = generation.current;
    const demo = requestMode === 'demo' ? demoAdapters(fixture) : undefined;
    const engine = new SpeculativeEdgeProxy({
      mode: requestMode, local: demo?.local ?? liveLocal, cloud: demo?.cloud ?? ((...args) => {
        if (!bridge.current) throw new GlassError('cloud_unavailable');
        return bridge.current.reason(...args);
      }),
      state: (next) => {
        if (generation.current !== current) return;
        setState(next);
        if (next.error === 'consent_required') {
          setPreview(undefined);
          setSummary({});
          setFinance(undefined);
        }
      },
      preliminary: (message) => { if (generation.current === current) setPreliminary(message); },
      event: (event) => {
        if (generation.current === current) setTimings((events) => [...events.filter((item) => item.stage !== event.stage), event]);
        if (consent.current) {
          queue.current = [...queue.current, event].slice(-120);
          setPendingCount(queue.current.length);
        }
      },
    });
    proxy.current = engine;
    try {
      const prepared = await engine.prepare(async (signal) => {
        if (demo) return demo.source;
        if (requestKind === 'text') return makeSource('text', lines(text));
        if (requestKind === 'pdf') {
          if (!file) throw new GlassError('unsupported_source');
          return readPdf(file, signal);
        }
        const extracted = await readTab(requestKind, tabId);
        if (generation.current === current) {
          setTarget(extracted.target);
          localTarget.current = extracted.target;
        }
        return extracted.source;
      }, demo?.task ?? requestTask);
      if (generation.current === current) {
        setPreview(prepared);
        setSummary(prepared.categories);
        setFinance(prepared.finance);
        setPreliminary(prepared.insight);
      }
    } catch { /* The pipeline publishes an allowlisted error code. */ }
  }

  async function approve(localOnly: boolean) {
    if (!preview || !proxy.current) return;
    const approved = preview;
    const current = generation.current;
    setPreview(undefined);
    setNotice('');
    try {
      const findings = await proxy.current.approve(approved, localOnly);
      if (generation.current !== current) return;
      setResult(findings);
    } catch (error) {
      if (generation.current === current && error instanceof GlassError) {
        setState({ phase: 'error', error: error.code });
        setFinance(undefined);
      }
    }
  }

  async function annotate() {
    if (!target) return;
    const items = result.flatMap((finding) => finding.sources.filter((source) => source.domPath).map((source) => ({
      path: source.domPath!, title: finding.title, severity: finding.severity,
      explanation: Object.values(copyByCode).find(([title]) => title === finding.title)?.[1] ?? 'Review the evidence in the GlassWall side panel.',
    }))).slice(0, 16);
    try {
      const placed = await chrome.tabs.sendMessage<unknown, number>(target.tabId, { action: 'annotate', items }, { documentId: target.documentId });
      if (!placed) throw new Error();
      setNotice('Annotations added to the analyzed tab.');
    } catch { setNotice('The original document moved or closed. Analyze the current tab to add annotations.'); }
  }

  async function downloadModel() {
    const controller = new AbortController();
    downloadController.current = controller;
    setModel('downloading');
    setDownload(0);
    try { await warmNative(controller.signal, setDownload); }
    catch { setNotice('Chrome could not prepare Gemini Nano. Check built-in AI availability.'); }
    finally {
      setDownload(undefined);
      setModel(await availability());
      downloadController.current = undefined;
    }
  }

  const busy = ['extract', 'sanitize', 'validate', 'cloud', 'verify'].includes(state.phase);
  const demo = mode === 'demo';
  const ready = bridgeStatus.connected && bridgeStatus.signedIn && bridgeStatus.configured;

  return <main className="shell">
    <header className="panel-top">
      <div className="panel-brand"><span className="mark"><ShieldCheck size={20} /></span><div><strong>GlassWall</strong><small>Private inference</small></div></div>
      <button className="icon-button" title="Open telemetry dashboard" aria-label="Open telemetry dashboard" onClick={() => {
        if (!bridge.current?.open(demo)) setNotice(demo ? 'Start the dashboard at http://127.0.0.1:4173 and allow the popup.' : 'Set VITE_BRIDGE_ORIGIN to your HTTPS dashboard and rebuild.');
        else setNotice(demo ? 'Dashboard opened. Enable telemetry sharing to send demo events.' : 'Dashboard opened. Sign in there to connect cloud reasoning.');
      }}><ExternalLink size={18} /></button>
    </header>
    <nav className="panel-tabs">
      <button className={tab === 'analyze' ? 'selected' : ''} onClick={() => setTab('analyze')}><ScanLine size={16} /> Analyze</button>
      <button className={tab === 'vault' ? 'selected' : ''} onClick={() => setTab('vault')}><LockKeyhole size={16} /> Privacy vault</button>
    </nav>
    {tab === 'analyze' ? <>
      <section className="panel-card source-card">
        <div className="split"><h1>Analyze privately</h1><FlaskConical className={demo ? 'accent' : 'muted'} size={19} /></div>
        <div className="segmented" aria-label="Inference mode">
          <button aria-pressed={!demo} disabled={busy} onClick={() => { if (demo) { reset(); bridge.current?.close(); setMode('live'); } }}>Live inference</button>
          <button aria-pressed={demo} disabled={busy} onClick={() => { if (!demo) { reset(); bridge.current?.close(); setMode('demo'); } }}>Demo fixtures</button>
        </div>
        {demo ? <>
          <label>Fictional scenario <select value={fixture} onChange={(event) => { reset(); setFixture(event.target.value as FixtureId); }} disabled={busy}>{fixtureIds.map((id) => <option key={id} value={id}>{fixtures[id].title}</option>)}</select></label>
          <p className="hint">{fixtures[fixture].summary} The demo uses scripted model responses.</p>
          <details><summary>View fictional source</summary><pre>{fixtures[fixture].raw}</pre></details>
        </> : <>
          <div className="paired">
            <label>Source <select aria-label="Source" value={kind} disabled={busy} onChange={(event) => { reset(); contextTab.current = undefined; setKind(event.target.value as Source['kind']); }}>{Object.entries(sourceNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <label>Task <select aria-label="Task" value={task} disabled={busy} onChange={(event) => { reset(); setTask(event.target.value as Task); }}>{Object.entries(taskNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          </div>
          {kind === 'text' && <textarea aria-label="Private text" value={text} disabled={busy} placeholder="Paste a private excerpt" maxLength={14001} onChange={(event) => { reset(); setText(event.target.value); }} />}
          {kind === 'pdf' && <input aria-label="Upload local PDF" type="file" accept=".pdf,application/pdf" disabled={busy} onChange={(event) => { reset(); setFile(event.target.files?.[0]); }} />}
          {kind === 'github' && <p className="hint">Open a GitHub pull request’s Files changed view. For large diffs, select a focused excerpt.</p>}
          <div className="model"><Cpu size={15} /> <span>Gemini Nano · {download === undefined ? model : `downloading ${Math.round(download * 100)}%`}</span>
            {model !== 'available' && model !== 'checking' && <button type="button" disabled={download !== undefined || busy} onClick={() => void downloadModel()}>Prepare model</button>}
          </div>
        </>}
        <button className="primary" disabled={busy || Boolean(preview) || (!demo && ((kind === 'pdf' && !file) || (kind === 'text' && !text.trim())))} onClick={() => void prepare(mode, kind, task, contextTab.current)}>
          <ScanLine size={17} /> {busy ? 'Analysis in progress' : 'Prepare private analysis'}
        </button>
      </section>
      <section className="panel-card">
        <div className="split"><h2><Activity size={17} /> Inference timeline</h2>{(busy || preview) && <button className="quiet" onClick={() => { proxy.current?.cancel(); setPreview(undefined); setFinance(undefined); setSummary({}); }}>Cancel <X size={15} /></button>}</div>
        {demo && <p className="hint">Measured fixture run · scripted inference</p>}
        <ol className="timeline">{labels.map(({ id, name, icon: Icon }) => {
          const event = timings.find((record) => record.stage === id);
          const status = event ? (event.status === 'passed' ? `${event.durationMs} ms` : event.status)
            : state.phase === id ? 'Running' : state.phase === 'complete' && id === 'cloud' ? 'Skipped' : '—';
          return <li key={id} data-state={state.phase === id ? 'active' : event?.status ?? 'idle'}><span><Icon size={15} /></span><b>{name}</b><small>{status}</small></li>;
        })}</ol>
        {preliminary && <p className="hint">{preliminary}</p>}
        {state.error && <p className="error" role="alert">{errorCopy[state.error]}</p>}
      </section>
      {preview && <section className="panel-card approval" aria-label="Outbound preview">
        <div className="split"><h2><ShieldCheck size={18} /> Review outbound graph</h2><span className="pill"><Check size={13} /> Validated</span></div>
        <p className="hint">{preview.relationCount} typed source anchors. Review relationships as well as identifiers before approving.</p>
        <pre aria-label="Approved payload preview">{JSON.stringify(JSON.parse(preview.json), null, 2)}</pre>
        <details><summary>View exact serialized JSON</summary><pre>{preview.json}</pre></details>
        {demo && <p className="hint">The graph goes to a scripted adapter inside the extension. Demo telemetry can be shared separately.</p>}
        {!demo && !ready && <button className="secondary" onClick={() => {
          if (!bridge.current?.open(false)) setNotice('A configured HTTPS dashboard is required for cloud reasoning.');
        }}><ExternalLink size={15} /> {getBridgeOrigin(false) ? 'Connect hosted dashboard' : 'Dashboard setup required'}</button>}
        <button className="primary" disabled={!demo && !ready} onClick={() => void approve(false)}><Cloud size={17} /> {demo ? 'Approve and run demo' : 'Approve and send graph'}</button>
        {!demo && (preview.task === 'summarize' || preview.task === 'finance') && <button className="secondary" onClick={() => void approve(true)}><Cpu size={15} /> Finish on device</button>}
        {!demo && preview.route === 'local-sufficient' && <p className="hint">The local route can complete this task without sending a graph.</p>}
      </section>}
      {finance && <section className="panel-card"><h2><FileText size={17} /> Local calculation</h2><p className="hint">{finance}</p></section>}
      {result.length > 0 && <section className="panel-card findings">
        <h2><Check size={18} /> {demo ? 'Verified demo findings' : 'Locally verified findings'}</h2>
        <p className="hint">Advisory findings require human review.</p>
        {result.map((finding, index) => <article className="finding" key={index}>
          <div className="split"><span className={`pill ${finding.severity}`}>{finding.severity}</span><small>{finding.confidence} model confidence</small></div>
          <h3>{finding.title}</h3><p>{finding.explanation}</p><p>{finding.action}</p>
          {finding.sources.map((source) => <details key={source.id}><summary>{source.label} · {source.id}</summary><pre>{source.text}</pre></details>)}
        </article>)}
        {target && <button className="primary" onClick={() => void annotate()}><Globe2 size={17} /> Annotate analyzed tab</button>}
      </section>}
    </> : <section className="panel-card">
      <h1>Privacy vault</h1>
      <p className="hint">{preview || state.phase === 'cloud' || state.phase === 'verify' ? 'Session vault active · encrypted with AES-GCM.' : 'Session vault empty.'} The key is held in this panel’s memory.</p>
      <dl className="categories">{Object.entries(summary).map(([category, count]) => <div className="split" key={category}><dt>{category.toLowerCase()}</dt><dd>{count}</dd></div>)}</dl>
      <button className="secondary danger" onClick={() => reset(true)}><Trash2 size={17} /> Delete local session</button>
    </section>}
    <details className="panel-card settings">
      <summary><Braces size={16} /> Telemetry & connection <ChevronDown size={16} /></summary>
      <label className="checkbox"><input type="checkbox" checked={telemetry} onChange={(event) => {
        consent.current = event.target.checked;
        setTelemetry(event.target.checked);
        if (!event.target.checked) { queue.current = []; setPendingCount(0); }
      }} /> Share privacy-safe event metadata</label>
      <p className="hint">Shares stage timing, outcome, counts and finding codes. {pendingCount > 0 && `${pendingCount} events pending.`}</p>
      <p className="hint"><CircleHelp size={14} /> {demo ? (bridgeStatus.connected ? 'Loopback demo dashboard connected' : 'Loopback demo dashboard disconnected') : ready ? 'Hosted bridge connected' : 'Hosted bridge requires verified sign-in'}</p>
      {bridgeStatus.connected && <button className="secondary" onClick={() => bridge.current?.close()}>Disconnect dashboard</button>}
    </details>
    {notice && <p className="panel-notice" role="status">{notice}</p>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Panel />);
