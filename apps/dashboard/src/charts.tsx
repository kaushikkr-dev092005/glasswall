import { useEffect, useState } from 'react';
import { Delta, difference } from './console-card';
import { Activity, Cloud, Cpu, LockKeyhole, ShieldCheck } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { dateTime, formatMs, median, phaseKeys, phaseLabels, type Run } from './data';

const phases = [
  { id: 'sanitize', icon: Cpu, title: 'Sanitize locally', location: 'On device' },
  { id: 'validate', icon: ShieldCheck, title: 'Privacy firewall', location: 'On device' },
  { id: 'cloud', icon: Cloud, title: 'Reason in cloud', location: 'Approved graph' },
  { id: 'verify', icon: LockKeyhole, title: 'Restore locally', location: 'On device' },
] as const;

export function Pipeline({ run }: { run?: Run }) {
  return (
    <div className="pipeline" role="group" aria-label="Latest inference pipeline" tabIndex={0}>
      {phases.map(({ id, icon: Icon, title, location }, index) => {
        const event = run?.stages[id];
        return (
          <div
            className="pipeline-unit"
            key={id}
            data-stage={id}
            data-reporting={Boolean(
              run && !run.stages.complete && run.last.status === 'passed' && run.last.stage === id,
            )}
            data-status={event?.status ?? 'idle'}
          >
            {index > 0 && <div className="pipeline-line" aria-hidden="true" />}
            <div className="pipeline-icon">
              <Icon size={20} />
            </div>
            <div>
              <strong>{title}</strong>
              <span>{location}</span>
            </div>
            <small>
              {event ? formatMs(event.durationMs) : '—'}
              {event && event.status !== 'passed' && ' · ' + event.status}
            </small>
          </div>
        );
      })}
    </div>
  );
}

export function LatencyChart({ runs }: { runs: Run[] }) {
  const [limit, setLimit] = useState(24);
  const [series, setSeries] = useState<'both' | 'local' | 'cloud'>('both');
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    const pref = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMotion(!pref.matches);
    update();
    pref.addEventListener('change', update);
    return () => pref.removeEventListener('change', update);
  }, []);
  const data = runs
    .filter((run) => run.stages.complete)
    .slice(0, limit)
    .reverse()
    .map((run, index) => {
      const cloud = run.stages.cloud?.durationMs ?? 0;
      const local = run.executionMs - cloud;
      return {
        index,
        at: dateTime(run.at),
        local,
        cloud,
        band: [Math.min(local, cloud), Math.max(local, cloud)],
      };
    });
  const last = data.at(-1);
  const midpoint = median(data.map((r) => r.cloud + r.local));
  const axis = { fill: 'var(--muted)', fontFamily: 'var(--mono)', fontSize: 10 };
  return (
    <section className="surface chart-card">
      <div className="section-heading">
        <div>
          <h2>Inference latency</h2>
          <p>Stage duration per completed analysis</p>
        </div>
        <select
          aria-label="Latency chart range"
          value={limit}
          onChange={(e) => setLimit(Number(e.target.value))}
        >
          {[6, 12, 24].map((n) => (
            <option key={n} value={n}>
              Last {n} runs
            </option>
          ))}
        </select>
      </div>
      {last && (
        <>
          <div className="chart-meta">
            <span className="chart-status" title="Latest execution compared with the median of visible runs">
              {last.local + last.cloud <= midpoint! ? 'On track' : 'Above median'}
            </span>
            <div className="chart-series" role="group" aria-label="Visible latency series">
              {(['both', 'local', 'cloud'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={series === k} onClick={() => setSeries(k)}>
                  {k !== 'both' && <i data-series={k} />}{' '}
                  {k === 'both' ? 'Both' : k === 'local' ? 'Local' : 'Cloud'}
                </button>
              ))}
            </div>
          </div>
          <div className="stat-chips">
            {(['local', 'cloud'] as const).map((k) => {
              const values = data.map((r) => r[k]),
                mid = median(values);
              return (
                <div key={k}>
                  <small>{k === 'local' ? 'Local median' : 'Cloud median'}</small>
                  <strong>{formatMs(mid)}</strong>
                  <Delta
                    lower
                    value={difference(last[k], mid)}
                    label="Latest stage duration versus displayed median"
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
      {last ? (
        <div
          className="chart"
          role="group"
          aria-label={
            'Latency across ' +
            data.length +
            ' completed analyses. Latest local ' +
            formatMs(last.local) +
            ', cloud ' +
            formatMs(last.cloud) +
            '.'
          }
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
            <AreaChart data={data} margin={{ top: 14, right: 10, bottom: 0, left: 0 }}>
              <defs>
                {(['local', 'cloud'] as const).map((k) => (
                  <linearGradient key={k} id={k + '-fill'} x2="0" y2="1">
                    <stop offset="0%" stopColor={'var(--' + k + ')'} stopOpacity={0.24} />
                    <stop offset="100%" stopColor={'var(--' + k + ')'} stopOpacity={0} />
                  </linearGradient>
                ))}
                <pattern
                  id="gap-hatch"
                  width="7"
                  height="7"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(35)"
                >
                  <path d="M0 0V7" stroke="var(--hatch)" strokeWidth="2" />
                </pattern>
              </defs>
              <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="2 6" />
              <XAxis
                dataKey="index"
                tick={axis}
                tickFormatter={(index: number) => data[index]?.at.split(', ').at(-1) ?? ''}
                minTickGap={32}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={53}
                tick={axis}
                tickFormatter={(v) => formatMs(Number(v))}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ stroke: 'var(--local)', strokeDasharray: '2 4' }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as typeof last | undefined;
                  return active && point ? (
                    <div className="chart-tooltip">
                      <b>{point.at}</b>
                      <span>Local {formatMs(point.local)}</span>
                      <span>Cloud {formatMs(point.cloud)}</span>
                    </div>
                  ) : null;
                }}
              />
              {series === 'both' && (
                <Area
                  dataKey="band"
                  type="monotone"
                  stroke="none"
                  fill="url(#gap-hatch)"
                  fillOpacity={1}
                  isAnimationActive={false}
                  tooltipType="none"
                />
              )}
              {(['cloud', 'local'] as const)
                .filter((k) => series === 'both' || series === k)
                .map((k) => (
                  <Area
                    key={k}
                    name={k}
                    type="monotone"
                    dataKey={k}
                    stroke={'var(--' + k + ')'}
                    strokeLinecap="round"
                    strokeWidth={2.5}
                    fill={'url(#' + k + '-fill)'}
                    dot={data.length === 1}
                    activeDot={{ r: 5, fill: 'var(--' + k + ')', stroke: 'var(--surface)' }}
                    isAnimationActive={motion}
                    animationDuration={420}
                  />
                ))}
              <ReferenceDot
                x={last.index}
                y={series === 'cloud' ? last.cloud : last.local}
                r={4}
                fill="var(--local)"
                stroke="var(--surface)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="empty">
          <Activity />
          <p>Latency will appear after a completed analysis.</p>
        </div>
      )}
    </section>
  );
}

const waterfallStages = ['extract', 'sanitize', 'validate', 'approval', 'cloud', 'verify'] as const;

export function StageWaterfall({ run }: { run?: Run }) {
  let elapsed = 0;
  const rows = waterfallStages.flatMap((stage) => {
    const event = run?.stages[stage];
    if (!event) return [];
    const start = elapsed;
    elapsed += event.durationMs;
    return [{ stage, start, event }];
  });
  const scale = Math.max(1, elapsed);

  return (
    <section className="surface waterfall">
      <div className="section-heading">
        <div>
          <h2>Stage waterfall</h2>
          <p>Measured durations for the latest analysis</p>
        </div>
        {run && <code className="waterfall-id">{run.id.slice(0, 8)}</code>}
      </div>
      {rows.length ? (
        <div className="waterfall-rows">
          {rows.map(({ stage, start, event }) => (
            <div className="waterfall-row" key={stage} data-stage={stage} data-status={event.status}>
              <span className="waterfall-label">{phaseLabels[stage]}</span>
              <span className="waterfall-track" aria-hidden="true">
                <i
                  style={{ left: `${(start / scale) * 100}%`, width: `${(event.durationMs / scale) * 100}%` }}
                />
              </span>
              <b>{formatMs(event.durationMs)}</b>
            </div>
          ))}
          <div className="waterfall-axis" aria-hidden="true">
            <div>
              <span>0 ms</span>
              <span>{formatMs(elapsed / 2)}</span>
              <span>{formatMs(elapsed)}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="chart empty">
          <Activity size={24} />
          <p>Stage timing will appear after an analysis.</p>
        </div>
      )}
    </section>
  );
}

export function Breakdown({ runs }: { runs: Run[] }) {
  const values = phaseKeys.map((key) => {
    const measured = runs.flatMap((run) =>
      run.stages[key]?.status === 'passed' ? [run.stages[key]!.durationMs] : [],
    );
    return { key, avg: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : undefined };
  });
  const high = Math.max(1, ...values.map(({ avg }) => avg ?? 0));
  return (
    <section className="surface breakdown">
      <div className="section-heading">
        <div>
          <h2>Phase breakdown</h2>
          <p>Mean duration of successful stages</p>
        </div>
      </div>
      {values.map(({ key, avg }) => (
        <div className="bar-row" key={key}>
          <span>{phaseLabels[key]}</span>
          <div>
            <i style={{ width: `${((avg ?? 0) / high) * 100}%` }} />
          </div>
          <b>{formatMs(avg)}</b>
        </div>
      ))}
    </section>
  );
}
