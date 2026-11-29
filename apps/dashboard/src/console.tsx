import { useEffect, useMemo, useState } from 'react';
import { onIdTokenChanged, signOut, type User } from 'firebase/auth';
import {
  CheckCircle2,
  ChevronDown,
  Clock3,
  Cloud,
  Database,
  FlaskConical,
  GitBranch,
  History,
  LockKeyhole,
} from 'lucide-react';
import type { Telemetry } from '../../../packages/shared/protocol';
import { copyByCode } from '../../../packages/privacy/restore';
import { AccountSettings } from './account';
import { Breakdown, LatencyChart, Pipeline, StageWaterfall } from './charts';
import {
  clearDemo,
  collectDemo,
  dateTime,
  demoStorageEvent,
  demoStorageKey,
  formatMs,
  phaseLabels,
  sampleEvents,
  storedDemo,
  toRuns,
  type Run,
} from './data';
import { FixtureLab } from './fixture-lab';
import { firebase, verifiedUser, watchEvents } from './firebase';
import { installHostedBridge } from './hosted-bridge';
import './theme.css';

import { Rail, TopBar, sections, useConsoleTheme, type View } from './console-shell';
import { AnalysisList, BoundaryCard, GaugeCard, KpiCards, LoadingCards, PipelineHero } from './overview';

type Dataset = 'sample' | 'demo' | 'live';
const datasets: Record<Dataset, string> = { sample: 'Sample data', demo: 'Demo events', live: 'Live events' };
const windows = [
  { value: '24h', title: 'Last 24 hours', ms: 86_400_000 },
  { value: '7d', title: 'Last 7 days', ms: 604_800_000 },
  { value: 'all', title: 'All retained', ms: Infinity },
];
const consoleParams = new URLSearchParams(location.search);
const initialBridge = consoleParams.get('bridge');
const captions: Record<View, string> = {
  overview: 'Inspect execution, latency, and privacy checks across the inference pipeline.',
  pipeline: 'Follow the latest recorded analysis through each trust boundary.',
  privacy: 'Inspect outbound validation and which metadata crosses the device boundary.',
  performance: 'Compare measured local processing time, cloud latency, and reliability.',
  history: 'Review analysis metadata and validated finding categories.',
  settings: 'Manage Firebase access, telemetry retention, and demo history.',
};

function statusOf(run: Run) {
  return run.stages.complete ? 'completed' : run.last.status === 'passed' ? 'in progress' : run.last.status;
}

function ActivityTable({
  runs,
  limit,
  showDetails = false,
}: {
  runs: Run[];
  limit?: number;
  showDetails?: boolean;
}) {
  const [open, setOpen] = useState<string>();
  return (
    <section className="surface history">
      <div className="section-heading">
        <div>
          <h2>{showDetails ? 'Retained analyses' : 'Recent activity'}</h2>
          <p>Analysis identifiers and privacy-safe outcomes</p>
        </div>
      </div>
      {runs.length ? (
        <div className="table-scroll" role="group" aria-label="Analysis records" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Analysis</th>
                <th>Last activity</th>
                <th>Status</th>
                <th>Execution</th>
                <th>Findings</th>
                {showDetails && (
                  <th>
                    <span className="sr-only">Details</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {runs.slice(0, limit).map((run) => {
                const status = statusOf(run);
                const record = run.stages.complete;
                return (
                  <ActivityRow
                    key={run.id}
                    run={run}
                    status={status}
                    record={record}
                    showDetails={showDetails}
                    open={open === run.id}
                    onToggle={() => setOpen(open === run.id ? undefined : run.id)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty history-empty">
          <History size={24} />
          <p>No analyses in this time range.</p>
        </div>
      )}
    </section>
  );
}

function ActivityRow({
  run,
  status,
  record,
  showDetails,
  open,
  onToggle,
}: {
  run: Run;
  status: string;
  record?: Telemetry;
  showDetails: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr>
        <td>
          <span className="analysis-id">
            <GitBranch size={15} />
            <code>{run.id.slice(0, 8)}</code>
          </span>
        </td>
        <td>{dateTime(run.at)}</td>
        <td>
          <span className={`status ${status === 'completed' ? 'passed' : status}`}>{status}</span>
        </td>
        <td>{formatMs(run.executionMs)}</td>
        <td>{record?.findings ?? '—'}</td>
        {showDetails && (
          <td>
            <button
              className="table-button"
              aria-label={`Details for ${run.id.slice(0, 8)}`}
              aria-expanded={open}
              onClick={onToggle}
            >
              <ChevronDown size={16} />
            </button>
          </td>
        )}
      </tr>
      {open && (
        <tr className="details-row">
          <td colSpan={6}>
            <div className="detail-content">
              {record?.code && (
                <span>
                  <b>Primary finding</b> {copyByCode[record.code][0]}
                </span>
              )}
              {Object.values(run.stages).map((event) => (
                <span key={event.stage}>
                  <b>{phaseLabels[event.stage]}</b> {formatMs(event.durationMs)} · {event.status}
                  {event.error ? ` · ${event.error.replaceAll('_', ' ')}` : ''}
                </span>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function Privacy({ events }: { events: Telemetry[] }) {
  const categories = [
    { id: 'identity', title: 'Identities' },
    { id: 'secret', title: 'Credentials' },
    { id: 'financial', title: 'Financial values' },
    { id: 'other', title: 'Other identifiers' },
  ] as const;
  const blocked = events.filter((event) => event.status === 'blocked').length;
  const passed = events.filter((event) => event.stage === 'validate' && event.status === 'passed').length;
  return (
    <>
      <div className="boundary-grid">
        <section className="surface boundary local">
          <div className="boundary-icon">
            <LockKeyhole size={21} />
          </div>
          <h2>Stays on device</h2>
          <ul>
            <li>Source text, PDF contents, and code excerpts</li>
            <li>Original identifiers and exact financial figures</li>
            <li>Encrypted vault and reconstructed findings</li>
          </ul>
        </section>
        <section className="surface boundary remote">
          <div className="boundary-icon">
            <Cloud size={21} />
          </div>
          <h2>Eligible to leave</h2>
          <ul>
            <li>Approved relation types, order, and typed placeholder IDs</li>
            <li>Auth and App Check credentials for Firebase</li>
            <li>Opt-in event timing, counts, and finding codes</li>
          </ul>
        </section>
      </div>
      <section className="surface category-card">
        <div className="section-heading">
          <div>
            <h2>Firewall activity</h2>
            <p>
              {passed} passed validation · {blocked} blocked
            </p>
          </div>
        </div>
        <div className="category-grid">
          {categories.map(({ id, title }) => (
            <div key={id}>
              <b>{events.reduce((sum, event) => sum + event[id], 0)}</b>
              <span>{title}</span>
            </div>
          ))}
        </div>
      </section>
      <FixtureLab />
    </>
  );
}

export function Console() {
  const [view, setView] = useState<View>(
    initialBridge === 'live' || consoleParams.get('account') === '1' ? 'settings' : 'overview',
  );
  const [dataset, setDataset] = useState<Dataset>(
    initialBridge === 'live' ? 'live' : initialBridge === 'demo' ? 'demo' : 'sample',
  );
  const [windowKey, setWindow] = useState('24h');
  const [sample] = useState(sampleEvents);
  const [demo, setDemo] = useState(storedDemo);
  const [live, setLive] = useState<Telemetry[]>([]);
  const [connection, setConnection] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [user, setUser] = useState<User | null>(null);
  const [, updateTime] = useState(0);
  const uid = user?.uid;
  const verified = Boolean(user?.emailVerified);

  useEffect(() => {
    const sync = () => setDemo(storedDemo());
    const storage = (event: StorageEvent) => {
      if (event.key === demoStorageKey || event.key === null) sync();
    };
    window.addEventListener(demoStorageEvent, sync);
    window.addEventListener('storage', storage);
    const dispose = installHostedBridge(collectDemo);
    const ticker = window.setInterval(() => updateTime((value) => value + 1), 60_000);
    return () => {
      dispose();
      window.removeEventListener(demoStorageEvent, sync);
      window.removeEventListener('storage', storage);
      window.clearInterval(ticker);
    };
  }, []);

  useEffect(() => {
    if (firebase) return onIdTokenChanged(firebase.auth, setUser);
  }, []);

  useEffect(() => {
    const account = firebase?.auth.currentUser;
    setLive([]);
    if (!verifiedUser(account)) {
      setConnection('idle');
      return;
    }
    setConnection('connecting');
    return watchEvents(
      account,
      (events) => {
        setLive(events);
        setConnection('connected');
      },
      () => {
        setLive([]);
        setConnection('error');
      },
    );
  }, [uid, verified]);

  const eligible = dataset === 'live' ? live : dataset === 'demo' ? demo : sample;
  const selectedWindow = windows.find(({ value }) => value === windowKey) ?? windows[0]!;
  const now = Date.now();
  const events = useMemo(
    () => eligible.filter((event) => now - event.at < selectedWindow.ms),
    [eligible, now, selectedWindow.ms],
  );
  const runs = useMemo(() => toRuns(events), [events]);
  const latest = runs[0];
  const sampleRuns = useMemo(
    () => toRuns(sample.filter((event) => now - event.at < selectedWindow.ms)),
    [sample, now, selectedWindow.ms],
  );
  const { theme, toggle } = useConsoleTheme();
  const [accountError, setAccountError] = useState('');
  const liveStatus =
    connection === 'connected'
      ? 'Firestore connected'
      : connection === 'error'
        ? 'Firestore unavailable'
        : connection === 'connecting'
          ? 'Connecting to Firestore'
          : !firebase
            ? 'Firebase setup required'
            : user
              ? verified ? 'Connecting to Firestore' : 'Verify your email to connect'
              : 'Sign in to connect';
  const active = sections.find((item) => item.key === view)!;
  const failed = runs.filter((run) => ['failed', 'blocked'].includes(statusOf(run))).length;
  const terminal = runs.filter((run) => statusOf(run) !== 'in progress').length;
  const liveMessage = dataset === 'live' && connection !== 'connected';

  const notice =
    dataset === 'sample' ? (
      <span className="dataset-notice" title="Illustrative events for the dashboard preview">
        <FlaskConical />
        Sample data · Illustrative events
      </span>
    ) : (
      <span className="dataset-notice">{datasets[dataset]}</span>
    );
  const alerts = [
    ...(failed ? [failed + ' failed or blocked analyses in this selection.'] : []),
    ...(connection === 'error' ? ['Firestore connection unavailable.'] : []),
  ];
  const profile = { email: user?.email, status: liveStatus, onAccount: () => setView('settings') };
  async function leaveAccount() {
    if (!firebase || !user) return;
    try {
      await signOut(firebase.auth);
      setAccountError('');
    } catch {
      setAccountError('Could not sign out. Try again in Settings.');
    }
  }
  return (
    <div className="dashboard" data-theme={theme}>
      <a className="console-skip" href="#console-content">
        Skip to content
      </a>
      <TopBar
        {...profile}
        theme={theme}
        toggle={toggle}
        navigate={setView}
        alerts={alerts}
        onLab={() => {
          setView('privacy');
          setDataset('demo');
          requestAnimationFrame(() => document.querySelector('.lab')?.scrollIntoView({ block: 'start' }));
        }}
      >
        <label>
          <FlaskConical />
          <select
            aria-label="Telemetry dataset"
            value={dataset}
            onChange={(e) => setDataset(e.target.value as Dataset)}
          >
            {Object.entries(datasets).map(([key, title]) => (
              <option value={key} key={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          <Clock3 />
          <select aria-label="Time range" value={windowKey} onChange={(e) => setWindow(e.target.value)}>
            {windows.map(({ value, title }) => (
              <option value={value} key={value}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </TopBar>
      <div className="console-layout">
        <Rail {...profile} view={view} navigate={setView} onSignOut={() => void leaveAccount()} />
        <main className="content" id="console-content" tabIndex={-1}>
          {accountError && (
            <p role="alert" className="connection-notice">
              {accountError}
            </p>
          )}
          {view === 'overview' ? (
            <PipelineHero runs={runs} subtitle={captions.overview} notice={notice} />
          ) : (
            <div className="page-head">
              <div>
                <h1>{active.title}</h1>
                {notice}
              </div>
              <p>{captions[view]}</p>
            </div>
          )}
          {liveMessage && view !== 'settings' && (
            <div className="connection-notice" role={connection === 'error' ? 'alert' : undefined}>
              <Database />
              {liveStatus}
              <button onClick={profile.onAccount}>Connection settings</button>
            </div>
          )}
          {view === 'overview' &&
            (dataset === 'live' && connection === 'connecting' ? (
              <LoadingCards />
            ) : (
              <div className="bento">
                <KpiCards runs={runs} events={events} />
                <LatencyChart runs={runs} />
                <StageWaterfall run={latest} />
                <GaugeCard runs={runs} />
                <BoundaryCard open={() => setView('privacy')} />
                <AnalysisList
                  key={dataset}
                  runs={runs}
                  samples={sampleRuns}
                  windowKey={windowKey}
                  setWindow={setWindow}
                  windows={windows}
                />
              </div>
            ))}
          {view === 'pipeline' && (
            <section className="surface">
              <div className="section-heading">
                <div>
                  <h2>Inference pipeline</h2>
                  <p>Latest recorded analysis</p>
                </div>
              </div>
              <Pipeline run={latest} />
            </section>
          )}
          {view === 'pipeline' && (
            <>
              <StageWaterfall run={latest} />
              <Breakdown runs={runs} />
              <ActivityTable runs={runs} limit={10} showDetails />
            </>
          )}
          {view === 'privacy' && <Privacy events={events} />}
          {view === 'performance' && (
            <>
              <div className="chart-grid">
                <LatencyChart runs={runs} />
                <StageWaterfall run={latest} />
              </div>
              <Breakdown runs={runs} />
              <section className="surface category-card">
                <div className="section-heading">
                  <div>
                    <h2>
                      <CheckCircle2 size={18} /> Reliability
                    </h2>
                    <p>Failed and blocked runs among recorded terminal sessions</p>
                  </div>
                </div>
                <div className="category-grid">
                  <div>
                    <b>{terminal ? `${Math.round((failed / terminal) * 100)}%` : '—'}</b>
                    <span>Failure rate</span>
                  </div>
                  <div>
                    <b>{failed}</b>
                    <span>Failed or blocked</span>
                  </div>
                  <div>
                    <b>{terminal}</b>
                    <span>Terminal sessions</span>
                  </div>
                </div>
              </section>
            </>
          )}
          {view === 'history' && <ActivityTable runs={runs} showDetails />}
          {view === 'settings' && (
            <AccountSettings
              user={user}
              changed={(account) => {
                setUser(null);
                queueMicrotask(() => setUser(account));
              }}
            />
          )}
          {view === 'history' && dataset === 'demo' && demo.length > 0 && (
            <button className="button clear-button" onClick={clearDemo}>
              Clear demo history
            </button>
          )}
          <footer>
            <span>GlassWall</span>
            <span>Split inference · Privacy-safe telemetry</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
