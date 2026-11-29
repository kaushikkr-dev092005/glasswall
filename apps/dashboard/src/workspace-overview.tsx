import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Braces, ChartNoAxesColumnIncreasing, ChevronDown, CircleHelp, ClipboardList, Clock3, FileText, Fingerprint, FlaskConical, Grid2X2, Layers3, LockKeyhole, Search, ShieldCheck, Workflow } from 'lucide-react';
import { dateTime, formatMs, median, sampleEvents, toRuns, type Run } from './data';

const destinations = [
  { id: 'overview', label: 'Overview', icon: Grid2X2 },
  { id: 'performance', label: 'Inference latency', icon: ChartNoAxesColumnIncreasing },
  { id: 'demo', label: 'Graph inspector', icon: Braces },
  { id: 'how-it-works', label: 'Pipeline walkthrough', icon: Workflow },
  { id: 'privacy', label: 'Data boundary', icon: Fingerprint },
  { id: 'faq-heading', label: 'Privacy questions', icon: CircleHelp },
];

export function WorkspaceHeader() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const matches = destinations.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  const go = (id: string) => {
    setOpen(false);
    setQuery('');
    document.getElementById(id)?.focus({ preventScroll: true });
    location.hash = id;
  };
  return <header className="ws-header">
    <a className="ws-mark" href="#top" aria-label="GlassWall home"><i /></a>
    <div className="ws-greeting"><h1>GlassWall workspace</h1><p>Explore a sample day of private inference.</p></div>
    <form className="ws-search" role="search" onSubmit={event => { event.preventDefault(); if (matches[0]) go(matches[0].id); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
      <input aria-label="Search workspace" placeholder="Search workspace…" value={query} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }} />
      <button aria-label="Go to matching section" type="submit"><Search size={19} /></button>
      {open && <div className="ws-results">{matches.length ? matches.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => go(id)}><Icon size={16}/>{label}<ArrowUpRight size={14}/></button>) : <p>No matching sections.</p>}</div>}
    </form>
    <a className="ws-tool" href="#faq-heading" aria-label="Privacy questions" title="Privacy questions"><CircleHelp /></a>
    <a className="ws-tool" href="/console" aria-label="Open console" title="Open console"><ArrowUpRight /></a>
  </header>;
}

export function WorkspaceRail() {
  const [section, setSection] = useState(location.hash.slice(1) || 'overview');
  useEffect(() => {
    const update = () => {
      const sections = destinations.map(item => ({ id: item.id, y: document.getElementById(item.id)?.getBoundingClientRect().top ?? Infinity }))
        .filter(item => item.y <= innerHeight * .24).sort((a,b) => b.y - a.y);
      setSection(sections[0]?.id ?? 'overview');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return <nav className="ws-rail" aria-label="Workspace navigation">
    {destinations.map(({id,label,icon: Icon}) => <a key={id} href={'#'+id} aria-label={label} title={label} aria-current={id === section ? 'location' : undefined}><Icon size={20}/></a>)}
    <a className="ws-console" href="/console" aria-label="Telemetry console" title="Telemetry console"><Layers3 size={20}/></a>
  </nav>;
}

function localTime(run: Run) { return run.executionMs - (run.stages.cloud?.durationMs ?? 0); }

function TracePlot({ values }: { values: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    function paint() {
      if (!canvas || !ctx) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = window.devicePixelRatio;
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
      const min = Math.min(...values), max = Math.max(...values);
      const points = values.map((n,i) => ({ x: 2 + i / Math.max(1, values.length - 1) * (w - 4), y: h - 17 - (n-min)/Math.max(1,max-min) * (h - 30) }));
      const first = points[0], last = points.at(-1);
      if (!first || !last) return;
      ctx.beginPath(); ctx.moveTo(first.x,first.y);
      for (let i=1; i<points.length; i++) {
        const prev=points[i-1]!, next=points[i]!, mid=(prev.x+next.x)/2;
        ctx.bezierCurveTo(mid,prev.y,mid,next.y,next.x,next.y);
      }
      ctx.lineWidth=2.4; ctx.strokeStyle='#577669'; ctx.stroke();
      const fade=ctx.createLinearGradient(0,0,0,h);
      fade.addColorStop(0,'#91ab9855'); fade.addColorStop(1,'#91ab9804');
      ctx.lineTo(last.x,h); ctx.lineTo(first.x,h); ctx.closePath(); ctx.fillStyle=fade; ctx.fill();
    }
    paint(); const observer = new ResizeObserver(paint); observer.observe(canvas);
    return () => observer.disconnect();
  }, [values]);
  return <canvas ref={ref} className="ws-plot" role="img" aria-label={'Latency by run, oldest to newest in milliseconds: '+values.join(', ')} />;
}

export function WorkspaceOverview({ onRun }: { onRun: () => void }) {
  const [runs] = useState(() => toRuns(sampleEvents()));
  const [series,setSeries] = useState('Execution');
  const complete = runs.filter(run => run.stages.complete);
  const latest = complete[0]!;
  const chronological = [...complete].reverse();
  const durations = chronological.map(run => series === 'Local' ? localTime(run) : series === 'Cloud' ? run.stages.cloud?.durationMs ?? 0 : run.executionMs);
  const passed = runs.filter(run => run.stages.validate?.status === 'passed').length;
  const pct = Math.round(passed / runs.length * 100);
  const metrics = [
    { label: 'Completed analyses', value: complete.length, icon: ClipboardList },
    { label: 'Validated graphs', value: passed, icon: ShieldCheck },
    { label: 'Median execution', value: formatMs(median(complete.map(r=>r.executionMs))), icon: Clock3 },
    { label: 'Placeholders mapped', value: runs.reduce((n,r)=>n+(r.stages.sanitize?.entities ?? 0),0), icon: Layers3 },
  ];
  return <section id="overview" className="ws-grid" aria-label="Sample workspace overview" tabIndex={-1}>
    {metrics.map(({label,value,icon: Icon},i) => <div className={'ws-metric ws-metric-'+i} key={label}><span className="ws-metric-icon"><Icon size={23}/></span><div><p>{label}</p><strong>{value}</strong></div></div>)}
    <section className="ws-card ws-performance" id="performance" tabIndex={-1}>
      <div className="ws-card-head"><h2>Inference latency</h2><label><select aria-label="Latency series" value={series} onChange={e=>setSeries(e.target.value)}><option>Execution</option><option>Local</option><option>Cloud</option></select><ChevronDown size={12}/></label></div>
      <div className="ws-readouts"><div><small>Median</small><b>{formatMs(median(durations))}</b></div><div><small>Latest</small><b>{formatMs(durations.at(-1))}</b></div></div>
      <TracePlot values={durations}/><div className="ws-chart-axis"><span>Run 01</span><span>Run {complete.length}</span></div>
    </section>
    <section className="ws-card ws-firewall"><h2>Privacy firewall</h2><p>Graph validation</p><strong>{passed} passed</strong><small>{runs.length-passed} blocked before approval</small><div className="ws-gauge" aria-label={pct+' percent passed'}><i style={{background:'conic-gradient(from 270deg, #648675 '+pct*1.8+'deg, #e5ebe6 0 180deg, transparent 0)'}}/><b>{pct}%</b></div></section>
    <section className="ws-card ws-session"><span className="ws-avatar"><FlaskConical size={30}/></span><h2>Sample workspace</h2><p>Illustrative telemetry</p><div><span><b>{runs.length}</b>Traces</span><span><b>24 h</b>Window</span></div></section>
    <section className="ws-card ws-launch"><div><h2>A privacy firewall for Gemini.</h2><p>Inspect what leaves your device and trace each finding back to its source.</p><a href="#demo" className="ws-action" onClick={onRun}>Run the pipeline <ArrowRight size={15}/></a></div><div className="ws-sheets" aria-hidden="true"><i><FileText/>Source text</i><i><LockKeyhole/>Local vault</i><i><Braces/>Approved graph</i></div></section>
    <section className="ws-card ws-recent"><h2>Latest analysis</h2><p>{dateTime(latest.at)}</p>{(['sanitize','cloud','verify'] as const).map((item,i)=><div key={item}><span>{['Sanitize locally','Reason in cloud','Restore locally'][i]}</span><small>{formatMs(latest.stages[item]?.durationMs)}</small></div>)}</section>
    <section className="ws-card ws-boundary"><Fingerprint size={48} strokeWidth={1.35}/><h2>Your data boundary</h2><p>See which values the model can read.</p><a className="ws-action" href="#privacy">Inspect boundary <ArrowUpRight size={14}/></a></section>
  </section>;
}

