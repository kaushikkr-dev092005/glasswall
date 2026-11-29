import { GlassError, graphSchema, type LocalOutput, type Plan, type Task } from '../packages/shared/protocol';
import { makeSource, lines } from '../packages/privacy/source';
import type { LocalInference } from '../packages/inference/local';
import type { CloudInference } from '../packages/inference/edge-proxy';

type Fixture = {
  title: string;
  summary: string;
  task: Task;
  raw: string;
  relations: LocalOutput['relations'];
  plan: Plan;
};

export const fixtures = {
  security: {
    title: 'GitHub security audit',
    summary: 'Find an authorization check that occurs after a privileged operation in a fictional diff.',
    task: 'security',
    raw: '+ const PORCELAIN_KEY = "gw_demo_QuillBasin8844Only";\n+ function approveCopperPayout(operator) {\n+   releaseCopperPayout();\n+   assertPayoutSupervisor(operator);\n+ }',
    relations: [
      { anchor: 'A001', kind: 'DECLARATION', mentions: [{ type: 'IDENTIFIER', value: 'PORCELAIN_KEY' }] },
      { anchor: 'A002', kind: 'DECLARATION', mentions: [{ type: 'FUNCTION', value: 'approveCopperPayout' }, { type: 'ROLE', value: 'operator' }] },
      { anchor: 'A003', kind: 'PRIVILEGED_OPERATION', mentions: [{ type: 'FUNCTION', value: 'releaseCopperPayout' }] },
      { anchor: 'A004', kind: 'AUTHORIZATION_CHECK', mentions: [{ type: 'FUNCTION', value: 'assertPayoutSupervisor' }, { type: 'ROLE', value: 'operator' }] },
      { anchor: 'A005', kind: 'STATEMENT', mentions: [] },
    ],
    plan: { findings: [{ code: 'CHECK_AFTER_ACTION', severity: 'high', confidence: 'high', refs: ['E005'], evidence: ['A003', 'A004'] }] },
  },
  finance: {
    title: 'Confidential financial analysis',
    summary: 'Compute net and margin locally while withholding the figures and company name.',
    task: 'finance',
    raw: 'Meridian Kestrel reported quarterly revenue of $284,500.\nMeridian Kestrel reported quarterly expenses of $197,200.',
    relations: [
      { anchor: 'A001', kind: 'REVENUE', mentions: [{ type: 'ORGANIZATION', value: 'Meridian Kestrel' }] },
      { anchor: 'A002', kind: 'EXPENSE', mentions: [{ type: 'ORGANIZATION', value: 'Meridian Kestrel' }] },
    ],
    plan: { findings: [{ code: 'MARGIN_REVIEW', severity: 'info', confidence: 'high', refs: ['E002'], evidence: ['A001', 'A002'] }] },
  },
  review: {
    title: 'Sensitive document review',
    summary: 'Identify an exclusive recipient and a deadline in a fictional disclosure agreement.',
    task: 'review',
    raw: 'Jordan Wren may disclose Project Moonridge records only to Sable Finch LLC.\nJordan Wren must notify Sable Finch LLC within twelve days of any disclosure.\nThe fee for administrative changes is $18,750.',
    relations: [
      { anchor: 'A001', kind: 'DISCLOSURE', mentions: [{ type: 'PERSON', value: 'Jordan Wren' }, { type: 'IDENTIFIER', value: 'Project Moonridge' }, { type: 'ORGANIZATION', value: 'Sable Finch LLC' }] },
      { anchor: 'A002', kind: 'DEADLINE', mentions: [{ type: 'PERSON', value: 'Jordan Wren' }, { type: 'ORGANIZATION', value: 'Sable Finch LLC' }, { type: 'OTHER', value: 'twelve days' }] },
      { anchor: 'A003', kind: 'OBLIGATION', mentions: [] },
    ],
    plan: { findings: [
      { code: 'DISCLOSURE_REVIEW', severity: 'medium', confidence: 'high', refs: ['E003'], evidence: ['A001'] },
      { code: 'TERMS_REVIEW', severity: 'medium', confidence: 'high', refs: ['E004'], evidence: ['A002'] },
    ] },
  },
} satisfies Record<string, Fixture>;

export type FixtureId = keyof typeof fixtures;
export const fixtureIds = Object.keys(fixtures) as FixtureId[];

export function demoAdapters(id: FixtureId) {
  const fixture: Fixture = fixtures[id];
  const source = makeSource('text', lines(fixture.raw));
  const local: LocalInference = {
    async sanitize(input, task, signal) {
      signal.throwIfAborted();
      if (task !== fixture.task || JSON.stringify(input) !== JSON.stringify(source)) throw new GlassError('invalid_local_output');
      return JSON.stringify({ relations: fixture.relations });
    },
    async verify(_graph, _plan, signal) { signal.throwIfAborted(); },
  };
  const cloud: CloudInference = async (json, _id, signal) => {
    signal.throwIfAborted();
    graphSchema.parse(JSON.parse(json));
    return { plan: fixture.plan, tokens: null };
  };
  return { local, cloud, source, task: fixture.task };
}
