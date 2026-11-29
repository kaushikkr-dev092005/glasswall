import { useEffect, useState, type ReactNode, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronDown,
  Clock3,
  Copy,
  Cpu,
  FileCheck2,
  Fingerprint,
  Layers3,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import type { Stage, Telemetry } from '../../../packages/shared/protocol';
import { copyByCode } from '../../../packages/privacy/restore';
import { dateTime, formatMs, median, phaseLabels, type Run } from './data';
import { Pipeline } from './charts';

import { GlassCard, Delta, difference } from './console-card';

export function PipelineHero({
  runs,
  subtitle,
  notice,
}: {
  runs: Run[];
  subtitle: string;
  notice: ReactNode;
}) {
  const latest = runs[0];
  const recent = runs
    .filter((run) => run.stages.complete)
    .slice(0, 16)
    .reverse();
  const longest = Math.max(1, ...recent.map((run) => run.executionMs));
  return (
    <section className="pipeline-hero">
      <div className="pane-art" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="hero-copy">
        <div>
          <h1>Overview</h1>
          {notice}
        </div>
        <p>{subtitle}</p>
      </div>
      {recent.length > 0 && (
        <div className="hero-execution">
          <small>Latest execution</small>
          <strong>{formatMs(recent.at(-1)?.executionMs)}</strong>
          <div className="ticks" role="group" aria-label="Execution times, oldest to newest">
            {recent.map((run) => (
              <i
                key={run.id}
                title={formatMs(run.executionMs)}
                style={{ height: Math.max(5, (run.executionMs / longest) * 100) + '%' }}
              />
            ))}
          </div>
        </div>
      )}
      <div className="pipeline-glass">
        <div className="section-heading">
          <h2>
            <Workflow />
            Inference pipeline
          </h2>
          {latest && <code>{latest.id.slice(0, 8)}</code>}
        </div>
        <Pipeline run={latest} />
      </div>
    </section>
  );
}
function Count({ value, duration }: { value?: number; duration?: boolean }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (value === undefined || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    function step(now: number) {
      const progress = Math.min(1, (now - start) / 450);
      setShown(Math.round(value! * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown === undefined ? '—' : duration ? formatMs(shown) : shown.toLocaleString()}</>;
}
const kpis = [
  { title: 'Completed analyses', icon: CheckCheck },
  { title: 'Validated graphs', icon: FileCheck2 },
  { title: 'Median execution', icon: Clock3 },
  { title: 'Placeholders mapped', icon: Layers3 },
];
function totals(runs: Run[], events: Telemetry[]) {
  const complete = runs.filter((r) => r.stages.complete);
  return [
    complete.length,
    events.filter((e) => e.stage === 'validate' && e.status === 'passed').length,
    median(complete.map((r) => r.executionMs)),
    events.reduce((n, e) => n + e.entities, 0),
  ];
}
export function KpiCards({ runs, events }: { runs: Run[]; events: Telemetry[] }) {
  const values = totals(runs, events);
  const midpoint = runs.length ? (runs[0]!.at + runs[runs.length - 1]!.at) / 2 : 0;
  const earlier = totals(
    runs.filter((r) => r.at < midpoint),
    events.filter((e) => e.at < midpoint),
  );
  const later = totals(
    runs.filter((r) => r.at >= midpoint),
    events.filter((e) => e.at >= midpoint),
  );
  return (
    <>
      {kpis.map(({ title, icon: Icon }, i) => {
        const ticks = [...runs.slice(0, 12)]
          .reverse()
          .map(
            (r) =>
              [
                Number(Boolean(r.stages.complete)),
                Number(r.stages.validate?.status === 'passed'),
                r.executionMs,
                r.stages.sanitize?.entities ?? 0,
              ][i]!,
          );
        return (
          <KpiCard
            key={title}
            title={title}
            icon={<Icon />}
            value={values[i]}
            ticks={ticks}
            delta={runs.length > 1 ? difference(later[i], earlier[i]) : undefined}
            featured={i === 2}
          />
        );
      })}
    </>
  );
}
function KpiCard({
  title,
  icon,
  value,
  ticks,
  delta,
  featured,
}: {
  title: string;
  icon: ReactNode;
  value?: number;
  ticks: number[];
  delta?: number;
  featured: boolean;
}) {
  const max = Math.max(1, ...ticks);
  return (
    <GlassCard className={'kpi' + (featured ? ' featured' : '')}>
      <div className="kpi-label">
        {icon}
        <h2>{title}</h2>
      </div>
      <div className="kpi-main">
        <strong>
          <Count value={value} duration={featured} />
        </strong>
        <div className="ticks" aria-hidden="true">
          {ticks.map((t, i) => (
            <i key={i} style={{ height: Math.max(8, (t / max) * 100) + '%' }} />
          ))}
        </div>
      </div>
      <div className="kpi-foot">
        <Delta value={delta} lower={featured} label="Second half versus first half of recorded interval" />
        <small>vs. first half</small>
      </div>
    </GlassCard>
  );
}
export function GaugeCard({ runs }: { runs: Run[] }) {
  const timed = runs.filter((r) => r.stages.complete && r.executionMs > 0);
  const total = timed.reduce((sum, r) => sum + r.executionMs, 0);
  if (!total) return null;
  const local = total - timed.reduce((sum, r) => sum + (r.stages.cloud?.durationMs ?? 0), 0);
  const share = Math.round((100 * local) / total);
  return (
    <GlassCard className="gauge-card">
      <h2>
        <Cpu />
        On-device share
      </h2>
      <p>Execution time across completed analyses</p>
      <div className="gauge" style={{ '--share': share * 1.8 + 'deg' } as CSSProperties}>
        <i />
        <strong>{share}%</strong>
      </div>
      <small>
        {formatMs(local)} local of {formatMs(total)}
      </small>
      <div className="gauge-index" aria-hidden="true">
        <i style={{ left: share + '%' }} />
      </div>
    </GlassCard>
  );
}
export function BoundaryCard({ open }: { open: () => void }) {
  return (
    <GlassCard className="boundary-callout">
      <Fingerprint size={40} strokeWidth={1.3} />
      <h2>Privacy boundary</h2>
      <p>Local vault · review before cloud</p>
      <button className="button" onClick={open}>
        <ShieldCheck />
        Inspect boundary
        <ArrowUpRight />
      </button>
    </GlassCard>
  );
}
export function AnalysisList({
  runs,
  samples,
  windowKey,
  setWindow,
  windows,
}: {
  runs: Run[];
  samples: Run[];
  windowKey: string;
  setWindow: (s: string) => void;
  windows: { value: string; title: string }[];
}) {
  const [stage, setStage] = useState('all');
  const [route, setRoute] = useState('all');
  const [validated, setValidated] = useState(false);
  const [page, setPage] = useState(0);
  const [copied, setCopied] = useState('');
  const source = runs.length ? runs : samples;
  const rows = source.filter(
    (r) =>
      (stage === 'all' || r.stages[stage as Stage]) &&
      (route === 'all' || (route === 'cloud') === Boolean(r.stages.cloud)) &&
      (!validated || r.stages.validate?.status === 'passed'),
  );
  const baseline = median(source.filter((r) => r.stages.complete).map((r) => r.executionMs));
  const pages = Math.max(1, Math.ceil(rows.length / 3)),
    activePage = Math.min(page, pages - 1);
  return (
    <GlassCard className="analyses" label="Latest analysis traces">
      <div className="section-heading">
        <div>
          <h2>Recent analyses</h2>
          <p>
            {runs.length
              ? 'Execution time compared with the completed-run median.'
              : 'Sample data · example analyses for this empty selection.'}
          </p>
        </div>
        <div className="pager">
          <button
            className="round"
            disabled={!activePage}
            onClick={() => setPage(activePage - 1)}
            aria-label="Previous analysis page"
          >
            <ArrowLeft />
          </button>
          <code>
            {String(rows.length ? activePage + 1 : 0).padStart(2, '0')} /{' '}
            {String(rows.length ? pages : 0).padStart(2, '0')}
          </code>
          <button
            className="round"
            disabled={activePage + 1 >= pages}
            onClick={() => setPage(activePage + 1)}
            aria-label="Next analysis page"
          >
            <ArrowRight />
          </button>
        </div>
      </div>
      <div className="list-filters">
        <select
          aria-label="Analysis time range"
          value={windowKey}
          onChange={(e) => {
            setWindow(e.target.value);
            setPage(0);
          }}
        >
          {windows.map((w) => (
            <option key={w.value} value={w.value}>
              {w.title}
            </option>
          ))}
        </select>
        <i />
        <select
          aria-label="Filter by stage"
          value={stage}
          onChange={(e) => {
            setStage(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">All stages</option>
          {Object.entries(phaseLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <i />
        <select
          aria-label="Filter by execution location"
          value={route}
          onChange={(e) => {
            setRoute(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">Local + Cloud</option>
          <option value="local">Without cloud stage</option>
          <option value="cloud">With cloud stage</option>
        </select>
        <i />
        <button
          aria-pressed={validated}
          onClick={() => {
            setValidated(!validated);
            setPage(0);
          }}
        >
          Validated
        </button>
      </div>
      {rows.slice(activePage * 3, activePage * 3 + 3).map((r) => {
        const record = r.stages.complete;
        const status = record ? 'Completed' : r.last.status === 'passed' ? 'In progress' : r.last.status;
        const cloudShare = r.executionMs ? (r.stages.cloud?.durationMs ?? 0) / r.executionMs : undefined;
        return (
          <article key={r.id} className="analysis-row" data-status={r.last.status}>
            <div>
              <code>{r.id.slice(0, 8)}</code>
              <time>{dateTime(r.at)}</time>
            </div>
            <span className="tag">{status}</span>
            <b>{formatMs(r.executionMs)}</b>
            <Delta
              value={difference(r.executionMs, baseline)}
              lower
              label="Execution versus completed-run median"
            />
            <div className="row-actions">
              {cloudShare !== undefined && (
                <span
                  className="row-ring"
                  title="Cloud share of measured execution"
                  style={{ '--angle': cloudShare * 360 + 'deg' } as CSSProperties}
                >
                  <b>{Math.round(cloudShare * 100)}%</b>
                  <small>Cloud</small>
                </span>
              )}
              <button
                className="round"
                aria-label={'Copy trace ID ' + r.id.slice(0, 8)}
                title="Copy trace ID"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(r.id);
                    setCopied('Copied ' + r.id.slice(0, 8));
                  } catch {
                    setCopied('Copy unavailable');
                  }
                }}
              >
                <Copy />
              </button>
            </div>
            <details>
              <summary>
                Stage timings <ChevronDown size={13} />
              </summary>
              <div>
                {record?.code && (
                  <p>
                    {copyByCode[record.code][0]} · {record.findings} findings
                  </p>
                )}
                {Object.values(r.stages).map((e) => (
                  <p key={e.stage}>
                    {phaseLabels[e.stage]} <b>{formatMs(e.durationMs)}</b> · {e.status}
                    {e.error && ' · ' + e.error.replaceAll('_', ' ')}
                  </p>
                ))}
              </div>
            </details>
          </article>
        );
      })}
      <span role="status" className="sr-only">
        {copied}
      </span>
      {!rows.length && <div className="empty">No analyses match these filters.</div>}
    </GlassCard>
  );
}
export function LoadingCards() {
  return (
    <div className="loading-grid" role="status">
      <span>Connecting to Firestore…</span>
      {[1, 2, 3, 4].map((n) => (
        <i key={n} />
      ))}
    </div>
  );
}
