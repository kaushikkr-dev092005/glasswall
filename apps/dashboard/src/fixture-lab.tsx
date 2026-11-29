import { useEffect, useRef, useState } from 'react';
import { Check, FlaskConical, LockKeyhole, ScanLine } from 'lucide-react';
import { demoAdapters, fixtureIds, fixtures, type FixtureId } from '../../../demo-fixtures/scenarios';
import { SpeculativeEdgeProxy, type Preview } from '../../../packages/inference/edge-proxy';
import { type RestoredFinding } from '../../../packages/shared/protocol';
import { collectDemo } from './data';

export function FixtureLab() {
  const [fixture, setFixture] = useState<FixtureId>('security');
  const [preview, setPreview] = useState<Preview>();
  const [findings, setFindings] = useState<RestoredFinding[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<SpeculativeEdgeProxy | undefined>(undefined);
  const scenario = fixtures[fixture];
  useEffect(() => () => active.current?.cancel(), []);

  async function prepare(blocked = false) {
    active.current?.cancel();
    setFindings([]);
    setPreview(undefined);
    setMessage('');
    setBusy(true);
    const adapters = demoAdapters(fixture);
    const engine = new SpeculativeEdgeProxy({
      mode: 'demo', local: blocked ? {
        ...adapters.local,
        async sanitize() { return '{"relations":[{"anchor":"A001","kind":"STATEMENT","mentions":[]}],"raw":"fixture secret"}'; },
      } : adapters.local, cloud: adapters.cloud,
      state: () => undefined, event: (event) => collectDemo([event]),
    });
    active.current = engine;
    try { setPreview(await engine.prepare(() => adapters.source, adapters.task)); }
    catch { setMessage('Firewall blocked malformed model output before dispatch.'); }
    finally { setBusy(false); }
  }

  async function approve() {
    if (!preview || !active.current) return;
    setBusy(true);
    const draft = preview;
    setPreview(undefined);
    try { setFindings(await active.current.approve(draft)); }
    catch { setMessage('The demo failed verification. Prepare the fixture again.'); }
    finally { setBusy(false); }
  }

  return <section className="surface lab">
    <div className="section-heading"><div><h2><FlaskConical size={19} /> Fixture lab</h2><p>Scripted model responses drive the real privacy checks. Events stay in this browser.</p></div></div>
    <div className="lab-grid">
      <div>
        <label className="field">Fictional scenario<select disabled={busy} value={fixture} onChange={(event) => {
          active.current?.cancel(); setFixture(event.target.value as FixtureId); setPreview(undefined); setFindings([]); setMessage('');
        }}>{fixtureIds.map((id) => <option key={id} value={id}>{fixtures[id].title}</option>)}</select></label>
        <p className="muted">{scenario.summary}</p>
        <pre>{scenario.raw}</pre>
        <div className="button-group"><button className="button primary" disabled={busy} onClick={() => void prepare()}><ScanLine size={16} /> Prepare fixture</button>
          <button className="button" disabled={busy} onClick={() => void prepare(true)}>Test blocking</button></div>
      </div>
      <div className="lab-output">
        {preview ? <>
          <h3><LockKeyhole size={16} /> Approved payload preview</h3>
          <pre>{JSON.stringify(JSON.parse(preview.json), null, 2)}</pre>
          {preview.finance && <p>{preview.finance}</p>}
          <button className="button primary" disabled={busy} onClick={() => void approve()}><Check size={16} /> Approve and run demo</button>
        </> : findings.length ? findings.map((item) => <article key={item.title}><h3>{item.title}</h3><p>{item.explanation}</p><p>{item.action}</p><small>{item.sources.map((source) => source.label).join(' · ')}</small></article>)
          : <p className="muted" role="status">{message || 'Prepare a fixture to inspect the exact graph before approval.'}</p>}
      </div>
    </div>
  </section>;
}
