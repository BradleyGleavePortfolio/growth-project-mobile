/** LO lens, own cases for PLAN-DAY-UNDO-M: a pretend server that keeps the days itself, by the rules of plan-days.service.ts. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { type Part } from '../../../../testSupport/phoneScreen';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import ClientPlanScreen from '../ClientPlanScreen';
import type { PlanDay, PlanRow, SaveBody } from '../planTypes';
import { mondayOf, plusDays } from '../planWeek';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: () => ({ names: { squat: 'Back squat', bench: 'Bench press' }, loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => ({ id: 'sam', name: 'Sam Carter' }), onUserCacheChange: () => () => undefined }));
jest.setTimeout(120_000);

interface Kept { id: string; day: string; name: string; program_day: number; rows: PlanRow[]; note: string | null; state: PlanDay['state']; next: number;
  last: { id: string; version: string; exercises: boolean; note_before: string | null } | null; versions: Array<{ id: string; rows: PlanRow[]; note: string | null }> }
const TODAY = '2026-10-13';
let plan: Map<string, Kept>;
let can: string[];
let lose: number; // that many writes reach the server, and their answer is lost
let slow: Array<() => void> | null;
const row = (order: number, id: string, n = 10): PlanRow => ({ order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: n, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false });
const put1 = (id: string, day: string, name: string, program_day: number) => plan.set(id, { id, day, name, program_day, rows: [row(1, 'squat'), row(2, 'bench')], note: null, state: 'open', next: 3, last: null, versions: [] });
const version = (d: Kept) => JSON.stringify([d.rows.map((r) => [r.order, r.key, r.sets, r.reps_or_duration_seconds]), d.note]);
const knows = (d: Kept | undefined, key: string) => !!d && [d.last, ...d.versions].some((v) => v?.id === key);
const squatOf = (d: Kept) => d.rows.find((r) => r.key === 'squat') as PlanRow;
const count = (id: string) => squatOf(plan.get(id) as Kept).reps_or_duration_seconds;
const write = (d: Kept, rows: PlanRow[] | null, note: string | null, id: string) => {
  const note_before = d.note;
  if (rows) { d.versions.push({ id, rows: d.rows, note: d.note }); d.rows = rows.map((r) => ({ ...r, order: d.next++, was: r.reps_or_duration_seconds === 10 ? null : { reps_or_duration_seconds: 10 } })); }
  d.note = note;
  d.last = { id, version: version(d), exercises: !!rows, note_before };
};
const withSquat = (d: Kept, n: number) => d.rows.map((r) => (r.key === 'squat' ? { ...r, reps_or_duration_seconds: n } : r));
const present = (d: Kept): PlanDay => ({ id: d.id, day: d.day, name: d.name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 14 }, program_day: d.program_day, state: d.state,
  can_change: d.state === 'open', version: version(d), note: d.note, kept_earlier: false, exercises: d.rows, removed: [] });
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });
const sorted = () => [...plan.values()].sort((a, b) => a.day.localeCompare(b.day));

const readWeek = (asked?: string) => {
  const start = mondayOf(asked ?? TODAY);
  return { week_start: start, today: TODAY, can, days: sorted().filter((d) => mondayOf(d.day) === start).map(present),
    ahead: sorted().filter((d) => d.day >= TODAY && d.state === 'open').map((d) => ({ id: d.id, day: d.day, program_id: 'p', program_day: d.program_day, keys: d.rows.map((r) => r.key) })), ahead_complete: true };
};
const save = (id: string, body: SaveBody, key: string) => {
  const d = plan.get(id);
  if (!d) throw refusal(404);
  const also = body.also ?? [];
  const answer = (changed: string[]) => ({ change_id: key, day: present(d), changed, stayed: also.filter((o) => !changed.includes(o)) });
  if (knows(d, key)) return answer([id, ...also.filter((o) => knows(plan.get(o), key))]);
  if (d.state === 'done') throw refusal(409, 'day_done');
  if (d.state === 'left_out') throw refusal(409, 'day_left_out');
  if (version(d) !== body.version) throw refusal(409, 'day_changed');
  const was = squatOf(d).reps_or_duration_seconds;
  const rows = body.exercises?.map(({ from, ...more }) => ({ ...(d.rows.find((r) => r.order === from) as PlanRow), ...more })) as PlanRow[] | undefined;
  write(d, rows ?? null, body.note === undefined ? d.note : body.note, key);
  const changed = [id];
  if (rows) for (const o of also) {
    const l = plan.get(o);
    if (!l || l.state !== 'open' || squatOf(l).reps_or_duration_seconds !== was) continue;
    write(l, withSquat(l, squatOf(d).reps_or_duration_seconds), l.note, key);
    changed.push(o);
  }
  return answer(changed);
};
const takeBack = (change: string, ids: string[], key: string) => {
  const found = ids.flatMap((id) => plan.get(id) ?? []);
  let went = found.filter((d) => knows(d, key)).map((d) => d.id);
  if (!went.length) {
    went = found.filter((d) => d.state === 'open' && d.last?.id === change && d.last.version === version(d)).map((d) => {
      const last = d.last as NonNullable<Kept['last']>;
      const before = d.versions.find((v) => v.id === change);
      write(d, last.exercises && before ? before.rows : null, last.exercises && before ? before.note : last.note_before, key);
      return d.id;
    });
  }
  return { back: ids.filter((id) => went.includes(id)), stayed: ids.filter((id) => !went.includes(id)) };
};
const sent = <T,>(gave: T): { data: T } => { if (lose > 0) { lose -= 1; throw LOST; } return { data: JSON.parse(JSON.stringify(gave)) as T }; };

const [get, put, post] = [api.get, api.put, api.post] as jest.Mock[];
let client: QueryClient;
let foreground: Array<(s: string) => void>;
let nav: ReturnType<typeof createNavigationContainerRef>;
const Stack = createNativeStackNavigator();
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const titled = (words: string) => waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent(words));
const show = async (params: object = {}) => {
  nav = createNavigationContainerRef();
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes', ...params } }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Clients" component={() => <Text>Elsewhere</Text>} /><Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await titled('Full body A');
};
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const arrow = () => screen.queryByLabelText('Undo last change');
const undo = async () => { await tap('Undo last change'); await tick(); };
const reps = (n: number) => screen.queryAllByText(`3 \u00d7 ${n}`).length;
const textOf = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(textOf).join(p.type === 'Text' ? '' : ' | '));
const cardSays = () => { const c = screen.queryByTestId('plan-send-card'); return c ? textOf(c as unknown as Part) : null; };
const marks = () => screen.queryAllByText(/^Changed for Jordan . was/).length;
const by = async (way: 'Increase reps' | 'Decrease reps', times = 1) => {
  await tap(/^Back squat, 3 sets of/);
  for (let i = 0; i < times; i += 1) await tap(way);
  await fireEvent.press(screen.getByTestId('plan-exercise-done'));
};
const pick = (kind: 'day' | 'program' | 'exercise') => fireEvent.press(screen.getByTestId(`plan-days-${kind}`));
const send = async () => { await fireEvent.press(screen.getByTestId('plan-send')); await tick(); };
const tuesday = async () => { await fireEvent.press(screen.getByTestId('plan-day-1')); await tick(); };
const nextWeek = async (times = 1) => { for (let i = 0; i < times; i += 1) { await tap('Next week'); await tick(); } };
const prevWeek = async (times = 1) => { for (let i = 0; i < times; i += 1) { await tap('Previous week'); await tick(); } };
/** Every Tuesday as the page shows it, from the first week on: the count of the squat, its mark, the arrow. */
const walk = async () => {
  const seen: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    if (i) await nextWeek();
    await tuesday();
    const n = [10, 11, 12, 6].find((c) => screen.queryAllByLabelText(new RegExp(`^Back squat, 3 sets of ${c}`)).length > 0);
    seen.push(`${n ?? 'none'}${marks() ? ' marked' : ''}${arrow() ? ' ARROW' : ''}`);
  }
  return seen;
};
const undos = () => post.mock.calls.map(([, body, config]) => ({ change: body.change_id, days: body.ids.length, key: config.headers['Idempotency-Key'] }));
const D = Array.from({ length: 12 }, (_, i) => `d${i + 1}`);
const BACK = 'Your change is taken back.';
const NOT_SAVED = 'That did not save. Check your connection, then try again.';
const log = (what: string) => process.stdout.write(`LO-SEEN ${expect.getState().currentTestName}: ${what}\n`);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } });
  can = ['save', 'later', 'undo'];
  lose = 0;
  slow = null;
  plan = new Map();
  D.forEach((id, i) => put1(id, plusDays(TODAY, 7 * i), 'Full body A', 2));
  for (let i = 0; i < 4; i += 1) put1(`h${i + 1}`, plusDays('2026-10-15', 7 * i), 'Lower body', 4);
  get.mockReset().mockImplementation(async (_url: string, config?: { params?: { week?: string } }) => ({ data: JSON.parse(JSON.stringify(readWeek(config?.params?.week))) }));
  put.mockReset().mockImplementation(async (url: string, body: SaveBody, config) => sent(save(url.split('/').pop() as string, body, config.headers['Idempotency-Key'])));
  post.mockReset().mockImplementation(async (_url: string, body: { change_id: string; ids: string[] }, config) => {
    if (slow) await new Promise<void>((yes) => { (slow as Array<() => void>).push(yes); });
    return sent(takeBack(body.change_id, body.ids, config.headers['Idempotency-Key']));
  });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => undefined } as never; });
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

const twelve = async () => { await show(); await by('Increase reps'); await pick('program'); await send(); };


describe('lost answers, the ways the first run did not walk', () => {
  it('A: "Just this day" is lost and had reached the server, then "Every Tuesday" is picked', async () => {
    await show();
    await by('Increase reps');
    await pick('day');
    lose = 1;
    await send();
    expect([cardSays(), count('d1')]).toEqual([NOT_SAVED, 11]);
    await pick('program');
    await send();
    log(`${cardSays()} | ${D.map(count).join()} | arrow ${!!arrow()} | puts ${put.mock.calls.length} | reps 11 ${reps(11)} | offered now ${!!screen.queryByTestId('plan-days-program')}`);
  });
  it('B: twelve days are sent, a second change for the twelve is lost and had reached the server, then the arrow twice', async () => {
    await twelve();
    await by('Increase reps');
    await pick('program');
    lose = 1;
    await send();
    expect([cardSays(), D.map(count)]).toEqual([NOT_SAVED, D.map(() => 12)]);
    await undo();
    log(`after one tap: ${cardSays()} | ${D.map(count).join()} | page 12 ${reps(12)} | arrow ${!!arrow()} | undos ${undos().length}`);
    if (arrow()) await undo();
    log(`after two taps: ${cardSays()} | ${D.map(count).join()} | arrow ${!!arrow()} | undos ${undos().length}`);
  });
  it('C: the first tap for later days is lost and had reached the server, another coach changes the open day, then "Just this day"', async () => {
    await show();
    await by('Increase reps');
    await pick('program');
    lose = 1;
    await send();
    write(plan.get('d1')!, withSquat(plan.get('d1')!, 6), null, 'other-coach');
    await pick('day');
    await send();
    log(`${cardSays()} | ${D.map(count).join()} | page 6 ${reps(6)} | arrow ${!!arrow()} | buzz ${(HapticService.success as jest.Mock).mock.calls.length}`);
  });
  it('D: nothing had reached the server, the same tap again: twelve days once, then the arrow', async () => {
    await show();
    await by('Increase reps');
    await pick('program');
    put.mockImplementationOnce(async () => { throw LOST; });
    await send();
    expect([cardSays(), D.map(count)]).toEqual([NOT_SAVED, D.map(() => 10)]);
    await send();
    expect([D.map(count), !!arrow()]).toEqual([D.map(() => 11), true]);
    await undo();
    expect([D.map(count), cardSays(), arrow()]).toEqual([D.map(() => 10), BACK, null]);
  });
});

describe('the way on from there', () => {
  it('E: taken back, made right, sent again, taken back again', async () => {
    await twelve();
    await undo();
    await by('Increase reps', 2);
    expect(screen.queryByTestId('plan-days-program')).not.toBeNull();
    await pick('program');
    await send();
    expect([D.map(count), !!arrow()]).toEqual([D.map(() => 12), true]);
    await undo();
    expect([D.map(count), cardSays(), arrow(), new Set(undos().map((u) => u.key)).size]).toEqual([D.map(() => 10), BACK, null, 2]);
  });
  it('F: another page stands over it for a while (Message Jordan), and the arrow is there again and works', async () => {
    await twelve();
    await act(async () => { nav.dispatch(StackActions.push('Clients')); });
    await tick(20_000);
    await act(async () => { nav.goBack(); });
    await tick();
    expect(arrow()).not.toBeNull();
    await undo();
    expect([D.map(count), cardSays()]).toEqual([D.map(() => 10), BACK]);
  });
  it('G: the client moved the open workout into the next week: the page goes there with it, and all twelve are back', async () => {
    await twelve();
    plan.get('d1')!.day = '2026-10-21';
    await undo();
    log(`${screen.queryAllByText(/Oct 21/).length} on Oct 21 | ${cardSays()} | squat 10: ${reps(10)}`);
    expect([D.map(count), cardSays(), screen.queryAllByText(/Oct 21/).length > 0]).toEqual([D.map(() => 10), BACK, true]);
  });
  it('H: a small change of this day alone after the twelve, then the arrow twice: what is left', async () => {
    await twelve();
    await by('Increase reps');
    if (screen.queryByTestId('plan-days-day')) await pick('day');
    await send();
    await undo();
    log(`${cardSays()} | ${D.map(count).join()} | arrow ${!!arrow()}`);
    expect(count('d1')).toBe(11);
  });
  it('I: the page is closed at once after the tap: the days are back all the same, and nothing old shows when it opens again', async () => {
    await twelve();
    slow = [];
    await tap('Undo last change');
    await act(async () => { nav.dispatch(StackActions.popToTop()); });
    await act(async () => { (slow as Array<() => void>).forEach((go) => go()); });
    slow = null;
    await tick();
    expect(D.map(count)).toEqual(D.map(() => 10));
    await act(async () => { nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes' })); });
    await titled('Full body A');
    await tick();
    expect([reps(11), marks(), arrow(), cardSays()]).toEqual([0, 0, null, null]);
  });
});
