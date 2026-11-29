import type { LocalAvailability } from '../../../packages/inference/local';
import type { Mode, PipelineState, Task, Telemetry } from '../../../packages/shared/protocol';

export const stages = [
  { id: 'sanitize', name: 'Sanitize', caption: 'On device', label: 'Local sanitization', headline: 'Sanitizing on your device.' },
  { id: 'validate', name: 'Firewall', caption: 'On device', label: 'Privacy firewall', headline: 'Checking the privacy boundary.' },
  { id: 'cloud', name: 'Reason', caption: 'Approved graph', label: 'Cloud reasoning', headline: 'Reasoning in the cloud.' },
  { id: 'verify', name: 'Restore', caption: 'On device', label: 'Local verification', headline: 'Verifying on your device.' },
] as const;

export type StageId = typeof stages[number]['id'];
export type ModelStatus = LocalAvailability | 'checking';
export type HistoryItem = Pick<Telemetry, 'analysisId' | 'at' | 'durationMs' | 'mode' | 'findings'> & { task: Task };

export function showHero(state: PipelineState, mode: Mode, model: ModelStatus, events: Telemetry[], problem?: string) {
  const stage = stages.find(({ id }) => id === state.phase);
  const validated = events.some(({ stage, status }) => stage === 'validate' && status === 'passed');
  const cloud = events.find(({ stage }) => stage === 'cloud');

  if (problem) return { kind: 'blocked', field: 'blocked', headline: 'Held back.', description: problem } as const;
  if (state.phase === 'complete') return {
    kind: 'complete', field: 'done', headline: 'Analysis ready.',
    description: validated && cloud?.status === 'passed'
      ? mode === 'live' ? 'Firewall validated. Cloud saw an abstracted graph only.' : 'Firewall validated. The demo used a scripted response.'
      : 'Review your verified findings.',
  } as const;
  if (state.phase === 'approval') return {
    kind: 'running', field: 'review', headline: 'Review what leaves.', description: 'Inspect the validated graph before you approve it.',
  } as const;
  if (stage) return {
    kind: 'running', field: stage.id, headline: mode === 'demo' && stage.id === 'cloud' ? 'Running the demo reasoning step.' : stage.headline,
    description: stage.caption,
  } as const;
  if (state.phase === 'extract') return {
    kind: 'running', field: 'idle', headline: 'Reading your source.', description: 'On device',
  } as const;
  if (mode === 'live' && model !== 'available' && model !== 'checking') return {
    kind: 'needs-setup', field: 'idle', headline: 'One-time setup.', description: 'Prepare Gemini Nano to run on this device.',
  } as const;
  return { kind: 'idle', field: 'idle', headline: 'Analyze privately.', description: 'Pick a source and a task.' } as const;
}

export type Hero = ReturnType<typeof showHero>;

export function setupPreview(search: string) {
  const params = new URLSearchParams(search);
  const stage = stages.find(({ id }) => id === params.get('stage'))?.id ?? 'sanitize';
  switch (params.get('state')) {
    case 'idle': return { state: { phase: 'idle' }, model: 'available' } as const;
    case 'needs-setup': return { state: { phase: 'idle' }, model: 'downloadable' } as const;
    case 'running': return { state: { phase: stage }, model: 'available' } as const;
    case 'complete': return { state: { phase: 'complete' }, model: 'available' } as const;
    case 'blocked': return { state: { phase: 'error', error: 'privacy_blocked' }, model: 'available' } as const;
  }
}
