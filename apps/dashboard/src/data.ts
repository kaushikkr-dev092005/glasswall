import { compactEvents, eventFor } from '../../../packages/telemetry/events';
import { stages, type Stage, type Telemetry } from '../../../packages/shared/protocol';

const demoKey = 'glasswall-fixture-events-v1';
const demoChanged = 'glasswall:fixtures';
export const demoStorageEvent = demoChanged;
export const demoStorageKey = demoKey;

export function storedDemo() {
  try {
    return compactEvents(JSON.parse(localStorage.getItem(demoKey) ?? '[]')).filter((event) => event.mode === 'demo');
  } catch { return []; }
}

export function collectDemo(events: Telemetry[]) {
  localStorage.setItem(demoKey, JSON.stringify(compactEvents([...storedDemo(), ...events.filter((event) => event.mode === 'demo')])));
  window.dispatchEvent(new Event(demoChanged));
}

export function clearDemo() {
  localStorage.removeItem(demoKey);
  window.dispatchEvent(new Event(demoChanged));
}

export const phaseKeys = ['sanitize', 'validate', 'cloud', 'verify'] as const;
export const phaseLabels: Record<Stage, string> = { extract: 'Extraction', sanitize: 'Local sanitization', validate: 'Privacy validation', approval: 'Approval wait', cloud: 'Cloud reasoning', verify: 'Local verification', complete: 'Total elapsed' };

export function sampleEvents() {
  const rows = [
    [480, 960, 210, 15], [630, 1180, 330, 30], [575, 740, 240, 55], [715, 1360, 410, 110],
    [410, 835, 200, 180], [585, 1110, 260, 245], [455, 760, 210, 330], [600, 1240, 350, 420],
    [450, 890, 240, 540], [520, 1050, 250, 670], [580, 925, 295, 780], [390, 744, 215, 905],
  ];
  const now = Date.now();
  const events = rows.flatMap(([local, cloud, verify, minutes], index) => {
    const id = crypto.randomUUID();
    const at = now - minutes! * 60_000;
    const common = { id, mode: 'demo' as const };
    const count = (index % 5) + 4;
    return [
      { ...eventFor({ ...common, stage: 'extract', elapsed: 38 }), at: at - 50 },
      { ...eventFor({ ...common, stage: 'sanitize', elapsed: local!, entries: Array.from({ length: count }, (_, item) => ({
        id: String(item), type: item % 4 === 0 ? 'SECRET' : item % 3 === 0 ? 'EMAIL' : item % 2 === 0 ? 'AMOUNT' : 'FUNCTION', value: '',
      })) }), at: at - 40 },
      { ...eventFor({ ...common, stage: 'validate', elapsed: 26 + index }), at: at - 30 },
      { ...eventFor({ ...common, stage: 'cloud', elapsed: cloud!, tokens: 390 + index * 41 }), at: at - 20 },
      { ...eventFor({ ...common, stage: 'verify', elapsed: verify! }), at: at - 10 },
      { ...eventFor({ ...common, stage: 'complete', elapsed: local! + cloud! + verify! + 82, findings: index % 4 + 1, code: index === 0 ? 'CHECK_AFTER_ACTION' : index % 2 ? 'TERMS_REVIEW' : 'MARGIN_REVIEW' }), at },
    ];
  });
  const id = crypto.randomUUID();
  events.push({ ...eventFor({ id, mode: 'demo', stage: 'validate', elapsed: 21, error: 'privacy_blocked' }), at: now - 72 * 60_000 });
  return events;
}

export type Run = {
  id: string;
  at: number;
  stages: Partial<Record<Stage, Telemetry>>;
  last: Telemetry;
  executionMs: number;
};

export function toRuns(events: Telemetry[]): Run[] {
  const records = new Map<string, Run>();
  for (const event of events) {
    const existing = records.get(event.analysisId);
    const run: Run = existing ?? { id: event.analysisId, at: event.at, stages: {}, last: event, executionMs: 0 };
    run.stages[event.stage] = event;
    if (event.at > run.at || (event.at === run.at && stages.indexOf(event.stage) > stages.indexOf(run.last.stage))) {
      run.at = event.at;
      run.last = event;
    }
    if (!existing) records.set(event.analysisId, run);
  }
  for (const run of records.values()) {
    run.executionMs = ['extract', ...phaseKeys].reduce((sum, stage) => sum + (run.stages[stage as Stage]?.durationMs ?? 0), 0);
  }
  return [...records.values()].sort((left, right) => right.at - left.at);
}

export function median(values: number[]) {
  const data = [...values].sort((a, b) => a - b);
  const mid = Math.floor(data.length / 2);
  if (!data.length) return undefined;
  return data.length % 2 ? data[mid] : (data[mid - 1]! + data[mid]!) / 2;
}

export function formatMs(value?: number) {
  if (value === undefined) return '—';
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

export function dateTime(value: number) {
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
