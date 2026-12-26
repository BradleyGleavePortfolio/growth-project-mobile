/** LO lens, own cases for PLAN-DAY-UNDO-M: a pretend server that keeps the days itself, by the rules of plan-days.service.ts. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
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
const Stack = createNativeStackNavigator();
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const titled = (words: string) => waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent(words));
const show = async (params: object = {}) => {
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={createNavigationContainerRef()} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes', ...params } }] }}>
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

describe('twelve days of the wrong client', () => {
  it('one tap: all twelve are back on the server and on the page, and no arrow is left in any week', async () => {
    await twelve();
    expect([D.map(count), cardSays()?.includes('This day and 11 later ones are changed.')]).toEqual([D.map(() => 11), true]);
    await undo();
    expect([undos().length, undos()[0].days, D.map(count), cardSays()]).toEqual([1, 12, D.map(() => 10), BACK]);
    const seen = await walk();
    log(seen.join(', '));
    expect(seen).toEqual(D.map(() => '10'));
  });
  it('two finished, one left out, one changed by another coach, one off the plan: five stay, untouched, and the page says five', async () => {
    await twelve();
    plan.get('d3')!.state = 'done';
    plan.get('d4')!.state = 'done';
    plan.get('d5')!.state = 'left_out';
    write(plan.get('d6')!, withSquat(plan.get('d6')!, 6), 'Go light', 'other-coach');
    plan.delete('d7');
    const before = JSON.stringify(['d3', 'd4', 'd5', 'd6'].map((id) => plan.get(id)));
    await undo();
    const stay = D.filter((id) => !plan.has(id) || count(id) !== 10);
    log(`${cardSays()} | on the server ${stay.length} stay: ${stay.join()}`);
    expect([stay, cardSays()]).toEqual([['d3', 'd4', 'd5', 'd6', 'd7'], `${BACK} 5 stay as they were.`]);
    expect(JSON.stringify(['d3', 'd4', 'd5', 'd6'].map((id) => plan.get(id)))).toBe(before);
    const seen = await walk();
    log(seen.join(', '));
    expect(seen).toEqual(['10', '10', '11 marked', '11 marked', '11 marked', '6 marked', 'none', '10', '10', '10', '10', '10']);
  });
  it('the open day itself is off the plan: what the page says then', async () => {
    await twelve();
    plan.delete('d1');
    await undo();
    log(`${screen.getByTestId('plan-day-title').props.children} | ${cardSays()}`);
    expect([D.slice(1).map(count), cardSays(), arrow()]).toEqual([D.slice(1).map(() => 10), `${BACK} 1 stays as it was.`, null]);
  });
  it('a second change on day 5: the first goes back from eleven, then the arrow on day 5 takes the second one', async () => {
    await twelve();
    await nextWeek(4);
    await tuesday();
    expect(arrow()).toBeNull();
    await by('Increase reps');
    await send();
    expect([count('d5'), !!arrow()]).toEqual([12, true]);
    await prevWeek(4);
    await tuesday();
    await undo();
    expect([cardSays(), D.map(count).join(), arrow()]).toEqual([`${BACK} 1 stays as it was.`, '10,10,10,10,12,10,10,10,10,10,10,10', null]);
    await nextWeek(4);
    await tuesday();
    expect(arrow()).not.toBeNull();
    await undo();
    log(`day 5 now ${count('d5')} | ${cardSays()} | marks ${marks()} | arrow ${!!arrow()}`);
    expect([count('d5'), cardSays(), marks(), arrow()]).toEqual([11, BACK, 1, null]);
  });
  it('the same two changes, taken back in the other order', async () => {
    await twelve();
    await nextWeek(4);
    await tuesday();
    await by('Increase reps');
    await send();
    await undo();
    expect(count('d5')).toBe(11);
    await prevWeek(4);
    await tuesday();
    await undo();
    log(`${cardSays()} | ${D.map(count).join()}`);
    expect([cardSays(), count('d5')]).toEqual([`${BACK} 1 stays as it was.`, 11]);
  });
  it('the answer of the tap is lost: another day and back, the same key, twelve days back once', async () => {
    await twelve();
    lose = 1;
    await undo();
    expect([cardSays(), !!arrow(), reps(10) > 0]).toEqual([NOT_SAVED, true, true]);
    await nextWeek();
    await prevWeek();
    await tuesday();
    const writes = JSON.stringify([...plan.values()]);
    await undo();
    expect([undos().length, undos()[0].key === undos()[1].key, cardSays(), arrow(), JSON.stringify([...plan.values()]) === writes]).toEqual([2, true, BACK, null, true]);
  });
  it('sent from a later week with a note: the note and the counts go back there', async () => {
    await show();
    await nextWeek(4);
    await fireEvent.press(screen.getByTestId('plan-note-open'));
    await fireEvent.changeText(screen.getByTestId('plan-note-box'), 'Slow on the way down');
    await fireEvent.press(screen.getByTestId('plan-note-done'));
    await by('Increase reps');
    await pick('program');
    await send();
    expect([plan.get('d5')!.note, D.map(count).join()]).toEqual(['Slow on the way down', '10,10,10,10,11,11,11,11,11,11,11,11']);
    get.mockClear();
    await undo();
    expect([plan.get('d5')!.note, D.map(count).join(), get.mock.calls.map(([, c]) => c.params.week), cardSays()]).toEqual([null, D.map(() => 10).join(), ['2026-11-09'], BACK]);
  });
  it('two taps 200 ms apart with one unsent step: the second takes the sent change back', async () => {
    await twelve();
    await by('Increase reps');
    await tap('Undo last change');
    await tick(200);
    expect(undos().length).toBe(0);
    await tap('Undo last change');
    await tick();
    log(`${undos().length} undo | ${cardSays()} | ${D.map(count).join()}`);
    expect([undos().length, cardSays()]).toEqual([1, BACK]);
  });
});

describe('just this day', () => {
  it('finished by the client since: the arrow still stands on a day where it cannot work, and a tap says why', async () => {
    await show();
    await by('Increase reps');
    await pick('day');
    await send();
    plan.get('d1')!.state = 'done';
    await tick(6_000);
    await act(async () => { foreground.forEach((f) => f('active')); });
    await tick();
    log(`Done. on the page: ${screen.queryAllByText('Done.').length} | arrow ${!!arrow()}`);
    expect([screen.queryAllByText('Done.').length, !!arrow()]).toEqual([1, true]);
    await undo();
    expect([cardSays(), arrow(), count('d1')]).toEqual(['Jordan has finished this workout, so it stays as it was.', null, 11]);
  });
});

describe('the answer of the first tap for later days is lost, and it had reached the server', () => {
  const first = async () => { await show(); await by('Increase reps'); await pick('program'); lose = 1; await send(); expect(cardSays()).toBe(NOT_SAVED); };
  it('then MORE days are picked: what the page says of those that were not changed', async () => {
    await first();
    const offered = textOf(screen.getByTestId('plan-days-exercise') as unknown as Part);
    await pick('exercise');
    await send();
    log(`picked: ${offered} | page: ${cardSays()} | Thursdays on the server: ${['h1', 'h2', 'h3', 'h4'].map(count).join()} | buzz ${(HapticService.success as jest.Mock).mock.calls.length}`);
    expect(['h1', 'h2', 'h3', 'h4'].map(count)).toEqual([10, 10, 10, 10]);
    expect(cardSays()).toContain('This day and 11 later ones are changed.');
    expect(cardSays()).not.toMatch(/\d stays? |Make your change again|15/);
  });
  it('then "Just this day" after the client finished it: nothing says that eleven later days are changed', async () => {
    await first();
    plan.get('d1')!.state = 'done';
    await pick('day');
    await send();
    log(`${cardSays()} | ${D.map(count).join()} | arrow ${!!arrow()}`);
    expect([cardSays(), D.map(count), arrow()]).toEqual(['Jordan has finished this workout, so it stays as it was.', D.map(() => 11), null]);
  });
  it('then the coach takes the step back: the day shows the change, no arrow; by hand it goes back on all days', async () => {
    await first();
    await undo();
    log(`${cardSays()} | squat 11 on the page ${reps(11)} | mark ${marks()} | arrow ${!!arrow()} | Send ${!!screen.queryByTestId('plan-send')} | ${D.map(count).join()}`);
    expect([undos().length, reps(11), marks(), arrow(), screen.queryByTestId('plan-send'), D.map(count)]).toEqual([0, 1, 1, null, null, D.map(() => 11)]);
    await by('Decrease reps');
    await pick('program');
    await send();
    expect([D.map(count), cardSays()?.includes('This day and 11 later ones are changed.')]).toEqual([D.map(() => 10), true]);
  });
  it('no later day had taken it, and the second tap has more in it: what the page says', async () => {
    D.slice(1).forEach((id) => { const d = plan.get(id)!; d.rows = withSquat(d, 8); });
    await first();
    await by('Increase reps');
    await send();
    log(`${cardSays()} | day 1 on the server ${count('d1')}`);
    expect([count('d1'), cardSays()]).toEqual([11, '11 stay as they were. Make your change again.']);
  });
});

it('a server that can only save, as the one that is live: no arrow, no undo, no question with an old key', async () => {
  can = ['save'];
  await show();
  await by('Increase reps');
  expect(screen.queryByTestId('plan-which-days')).toBeNull();
  await send();
  expect([count('d1'), arrow()]).toEqual([11, null]);
  await by('Increase reps');
  lose = 1;
  await send();
  expect(cardSays()).toBe(NOT_SAVED);
  await by('Increase reps');
  await send();
  expect([put.mock.calls.length, post.mock.calls.length, cardSays()]).toEqual([3, 0, 'This day was changed somewhere else a moment ago. Here it is now. Make your change again.']);
});

it('320 wide with text at 200 percent: the longest of the new lines stand whole in the card', async () => {
  await show({ clientName: 'Christopher Reyes' });
  await by('Increase reps');
  await pick('program');
  lose = 1;
  await send();
  plan.get('d9')!.versions = []; // one of them stays
  plan.get('d9')!.last = null;
  await by('Increase reps');
  await send();
  const says = cardSays();
  log(String(says));
  expect(says).toBe('This day and 10 later ones are changed. 1 stays as it was. Make your change again.');
  const all = onPhone([screen.getByTestId('plan-day') as unknown as Part], { width: 320, height: 484, fontScale: 2 });
  const [box, block] = ['plan-send-card', 'plan-block-A'].map((id) => all.find((p) => p.part.props.testID === id)!);
  const words = all.slice(all.indexOf(box) + 1, all.indexOf(block)).filter((p) => p.part.type === 'Text');
  expect(words.length).toBeGreaterThan(0);
  for (const w of words) expect([w.x >= box.x, w.x + w.width <= box.x + box.width, w.y + w.height <= box.y + box.height + 1, block.y >= box.y + box.height - 0.5]).toEqual([true, true, true, true]);
}, 240_000);
