/** LS lens round 2, throwaway: the week against a model of the server's own order of checks. Never merged. */
import React from 'react';
import { writeSync } from 'fs';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as server from '../../../../testSupport/romanAnswers';
import type { ProgramDay } from '../../../../api/programsApi';
import type { AiBuilderStatus } from '../../../../api/aiBuilderApi';
import WeekAiSheet from '../WeekAiSheet';

const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockApi.get(...a), post: (...a: unknown[]) => mockApi.post(...a), patch: (...a: unknown[]) => mockApi.patch(...a) },
}));
jest.mock('../../ai-builder/useAiBuilder', () => ({ fireAiHaptic: jest.fn() }));
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens }) }));
jest.setTimeout(1_200_000);
const say = (l: string) => writeSync(1, `\n##[error]LSR2 week ${l}\n`);

const STATUS: AiBuilderStatus = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: 'x' };
const day = (d: number): ProgramDay => ({ week_index: 0, day_index: d, plan_id: `plan-${d}`, name: `D${d}`, type: 'strength', duration_estimate_minutes: null, exercise_count: 4, updated_at: '2026-10-06T00:00:00Z' });
const proposal = (d: number) => ({ data: { draft_id: `draft-${d}`, summary: `S${d}`, dropped: [], context_used: [], screening_flag: false,
  changes: [{ change_id: 'c0', kind: 'changed', op: {}, exercise: { id: 'a', name: 'Lift', thumbnail_url: null }, reason: 'r', warnings: [], before: null, after: null }] } });

/** ok | the request never arrives | it does its work and the answer is lost | it is still at work when the phone gives up | 429 | 500 without work | another device turned the draft down first */
const EVENTS = ['ok', 'before', 'after', 'slow', '429', '500', 'dev'] as const;
type Event = (typeof EVENTS)[number];
interface Draft { status: 'pending' | 'approved' | 'rejected'; at: boolean; working: boolean; stands: number; moved: boolean; script: Event[]; log: string[] }
let drafts: Draft[] = [];

function work(d: Draft, decision: string): unknown {
  if (d.working) { // the first one commits while this one waits for its row; its status is flipped a moment later
    d.working = false; d.at = true; d.stands += 1;
    throw decision === 'approved' ? server.workoutMovedOn() : server.serverError(409, { message: 'Conflict Exception', error: 'AI_DRAFT_ALREADY_DECIDED' });
  }
  if (d.status !== 'pending') throw server.serverError(403, { message: `Draft already ${d.status}`, error: 'Forbidden' });
  if (d.at) { // committed, not flipped yet: this one meets it there, then the first one flips
    d.status = 'approved';
    throw decision === 'approved' ? server.applyAtWork() : server.serverError(409, { message: 'Conflict Exception', error: 'AI_DRAFT_ALREADY_DECIDED' });
  }
  if (decision === 'rejected') { d.status = 'rejected'; return { data: { status: 'rejected' } }; }
  if (d.moved) throw server.workoutMovedOn();
  d.stands += 1; d.status = 'approved';
  return { data: { status: 'approved', materialised_ref: 'x' } };
}
function answer(d: Draft, decision: string): unknown {
  const e = d.script.shift() ?? 'ok';
  d.log.push(`${decision === 'approved' ? 'A' : 'R'}:${e}`);
  if (e === 'before') throw server.noAnswer();
  if (e === '429') throw server.tooMany();
  if (e === '500') throw server.brokeDown();
  if (e === 'dev' && d.status === 'pending' && !d.at && !d.working) d.status = 'rejected';
  if (e === 'slow' && decision === 'approved' && d.status === 'pending' && !d.at && !d.working && !d.moved) { d.working = true; throw server.noAnswer('ECONNABORTED'); }
  const lost = e === 'after' || e === 'slow';
  try { const r = work(d, decision); if (lost) throw server.noAnswer(); return r; } catch (err) { throw lost ? server.noAnswer() : err; }
}

type Node = { children: (Node | string)[] | null };
const words = (n: unknown): string => ((n as Node).children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function walk(scripts: Event[][], moved: boolean[], untick?: number) {
  drafts = scripts.map((script, i) => ({ status: 'pending', at: false, working: false, stands: 0, moved: moved[i], script: [...script], log: [] }));
  let told = 0; let closed = false;
  mockApi.post.mockImplementation(async (_u: string, b: { plan_id: string }) => proposal(Number(b.plan_id.split('-')[1])));
  mockApi.patch.mockImplementation(async (url: string, b: { decision: string }) => answer(drafts[Number(url.split('draft-')[1])], b.decision));
  const v = await render(<WeekAiSheet action="progress" week={0} days={drafts.map((_, i) => day(i))} status={STATUS} onClose={() => { closed = true; }} onApplied={(_c, n) => { told += n; }} />);
  await flush();
  const wrong: string[] = [];
  const look = (when: string) => {
    let open = 0;
    drafts.forEach((d, i) => {
      const card = v.queryByTestId(`week-ai-day-${i}`);
      const text = card ? words(card) : '';
      const kept = !!v.queryByTestId(`week-ai-change-plan-${i}:c0`);
      if (d.stands > 1) wrong.push(`${when}: twice`);
      if (d.stands && !closed && /Not changed/.test(text)) wrong.push(`${when}: Not changed about a changed day ${d.log.join(' ')}`);
      if (d.stands && kept && !closed) open += 1;
    });
    const stands = drafts.filter((d) => d.stands).length;
    const working = drafts.filter((d) => d.working).length;
    if (told > stands) wrong.push(`${when}: told ${told} of ${stands}`);
    if (stands - told > open && when !== 'closed') wrong.push(`${when}: ${stands - told - open} changed day(s) gone without a word (working ${working}) ${drafts.map((d) => d.log.join(' ')).join(' | ')}`);
    return stands - told;
  };
  let taps = 0;
  while (!closed && taps < 4 && v.queryByTestId('week-ai-apply')) {
    const b = v.getByTestId('week-ai-apply');
    if (b.props.accessibilityState.disabled) break;
    await act(async () => { fireEvent.press(b); });
    await flush(); taps += 1; look(`tap ${taps}`);
    if (taps === 1 && untick !== undefined && !closed) { const s = v.queryByTestId(`week-ai-keep-plan-${untick}:c0`); if (s) await act(async () => { fireEvent(s, 'valueChange', false); }); }
  }
  let untold = 0;
  if (!closed) { await act(async () => { fireEvent.press(v.getByLabelText('Close')); }); await flush(); untold = look('closed'); }
  await v.unmount();
  return { wrong, untold, logs: drafts.map((d) => d.log.join(' ')) };
}

it('every order of four answers, for a workout that stands still and one that moved on', async () => {
  const all: Event[][] = [];
  for (const a of EVENTS) for (const b of EVENTS) for (const c of EVENTS) for (const d of EVENTS) all.push([a, b, c, d]);
  const jobs = [false, true].flatMap((m) => all.map((s) => ({ s, m })));
  const bad: string[] = []; let days = 0; let untold = 0; const left: string[] = [];
  for (let i = 0; i < jobs.length; i += 6) {
    const three = jobs.slice(i, i + 6);
    const r = await walk(three.map((j) => j.s), three.map((j) => j.m));
    days += three.length; bad.push(...r.wrong); untold += r.untold; if (r.untold && left.length < 6) left.push(r.logs.join(' | '));
  }
  say(`days ${days}, wrong ${bad.length}, closed without telling the page ${untold}: ${left.join(' // ')}`);
  bad.slice(0, 12).forEach((b) => say(b));
  expect(bad).toEqual([]);
});

it('INFO every tick of a lost day taken off, then Apply for the others', async () => {
  const bad: string[] = [];
  for (const a of ['after', 'slow'] as Event[]) for (const b of EVENTS) for (const c of ['ok', 'before'] as Event[]) {
    const r = await walk([[a, b], ['before', c], ['ok']], [false, false, false], 0);
    bad.push(...r.wrong);
  }
  say(`unticked: ${bad.length} ${[...new Set(bad)].slice(0, 6).join(' // ')}`);
});
