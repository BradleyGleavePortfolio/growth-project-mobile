/** LO: a coach with a client whose knee hurts, on the real page; the pretend server runs the real server's code (746e7fd1). */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { changeFor } from '../../../../testSupport/lo/later';
import { aloneIsNormal, keyOf, leavesAll, placedRows, type AssignmentExerciseRow } from '../../../../testSupport/lo/edits';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import ClientPlanScreen from '../ClientPlanScreen';
import { plusDays, mondayOf } from '../planWeek';

const mockNames: Record<string, string> = { squat: 'Back squat', 'old-squat': 'Back squat', bench: 'Bench press', press: 'Leg press', row: 'Cable row' };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: async () => ({ data: { items: [{ id: 'press', name: 'leg press', bodyPart: 'legs' }], nextCursor: null, total: 1 } }), getById: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: (ids: string[]) => ({ names: Object.fromEntries(ids.filter((id) => mockNames[id]).map((id) => [id, mockNames[id]])), loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => ({ id: 'sam', name: 'Sam Carter' }), onUserCacheChange: () => () => undefined }));

type Day = { id: string; day: string; name: string; program: string | null; program_day: number | null; rows: AssignmentExerciseRow[]; note: string | null; state: 'open' | 'done' | 'left_out' };
const ex = (order: number, id: string, sets: number, reps: number, weight: number | null): AssignmentExerciseRow => ({ order, exercise_external_id: id, sets, reps_or_duration_seconds: reps, unit: 'reps', weight_lbs: weight, rest_seconds: 120, superset_group_id: null, notes: null, alternative_external_ids: [] });
let days: Day[];
let today: string;
let lose: number; // answers that never arrive
const known = new Map<string, unknown>();
const planned = (id: string, day: string, rows: AssignmentExerciseRow[], program_day: number | null = null, name = 'Full body A'): Day => ({ id, day, name, program: program_day ? 'p' : null, program_day, rows, note: null, state: 'open' });
const present = (d: Day) => ({ id: d.id, day: d.day, name: d.name, type: 'strength', version: JSON.stringify([d.rows, d.note]), note: d.note, program: d.program ? { id: d.program, name: 'Strength foundations', week: 1, weeks: 12 } : null, program_day: d.program_day, state: d.state, can_change: d.state === 'open', kept_earlier: false, removed: [], exercises: d.rows.map((r) => ({ ...r, key: keyOf(r.exercise_external_id), alternatives: 0, was: null, added: false })) });
const readWeek = (asked?: string) => {
  const week_start = mondayOf(asked ?? today);
  const ahead = days.filter((d) => d.state === 'open' && d.day >= today).sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ id: d.id, day: d.day, program_id: d.program, program_day: d.program_day, keys: d.rows.map((r) => keyOf(r.exercise_external_id)) }));
  return { week_start, today, can: ['save', 'later'], days: days.filter((d) => mondayOf(d.day) === week_start).map(present), ahead: ahead.slice(0, 200), ahead_complete: ahead.length <= 200 };
};
const renumber = (old: AssignmentExerciseRow[], list: ReturnType<typeof aloneIsNormal>) => { const start = Math.max(...old.map((r) => r.order)) + 1; return (list as never as Array<{ from: unknown }>).map(({ from: _f, ...r }, i) => ({ ...r, order: start + i })) as never as AssignmentExerciseRow[]; };
const refuse = (status: number, code: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const save = (id: string, body: { version: string; exercises?: never[]; note?: string | null; also?: string[] }, key: string) => {
  if (known.has(key)) return known.get(key);
  const d = days.find((x) => x.id === id);
  if (!d) throw refuse(404, 'not_found');
  if (present(d).version !== body.version) throw refuse(409, 'day_changed');
  const also = body.also ?? [];
  const changed: string[] = [];
  if (also.includes(id) || new Set(also).size !== also.length || also.length > 200) throw refuse(400, 'also');
  const list = body.exercises && placedRows(d.rows, body.exercises)!;
  const before = d.rows;
  if (list && !leavesAll(before, list)) {
    const carry = changeFor(before, list);
    d.rows = renumber(before, aloneIsNormal(list) as never); changed.push(id);
    for (const other of also) { const l = days.find((x) => x.id === other); if (!l || l.state !== 'open') continue; const its = carry(l.rows); if (its) { l.rows = renumber(l.rows, its as never); changed.push(other); } }
  }
  if (body.note !== undefined && body.note !== d.note) { d.note = body.note; if (!changed.length) changed.push(id); }
  const answer = { data: { change_id: key, day: present(d), changed, stayed: also.filter((o) => !changed.includes(o)) } };
  known.set(key, answer);
  return answer;
};

const get = api.get as jest.Mock;
const put = api.put as jest.Mock;
let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
let foreground: Array<(s: string) => void>;
let failing: boolean;
const Stack = createNativeStackNavigator();
const Elsewhere = () => <Text>Elsewhere</Text>;
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const show = async (params: object = {}) => {
  nav = createNavigationContainerRef();
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes', ...params } }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="Clients" component={Elsewhere} /><Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} /></Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A'));
};
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const done = () => fireEvent.press(screen.getByTestId('plan-exercise-done'));
const send = async () => { await fireEvent.press(screen.getByTestId('plan-send')); await tick(); };
const which = () => screen.queryByTestId('plan-which-days');
const card = () => screen.queryByTestId('plan-send-card');
const rows = () => screen.queryAllByRole('radio').map((r) => `${r.props.accessibilityState.checked ? '* ' : ''}${r.props.accessibilityLabel}`);
const pick = (kind: string) => fireEvent.press(screen.getByTestId(`plan-days-${kind}`));
const textsOf = () => new Map(days.map((d) => [d.id, JSON.stringify([d.rows.map(({ order: _o, ...r }) => r), d.note])]));
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat() as string[];
const OWN = /A workout with its own numbers keeps them\./;
const swapToPress = async () => {
  await tap(/^Back squat, /);
  await fireEvent.press(screen.getByText('Swap exercise'));
  await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'leg press');
  for (let i = 0; i < 2; i += 1) await tick(500);
  const { onDismiss } = screen.getByTestId('exercise-find-sheet').props;
  await fireEvent.press(screen.getByText('Leg Press'));
  await act(async () => onDismiss());
};
/** What really differs on the server beside the edited day, against the last request and the card. */
const truth = async (edited: string, act_: () => Promise<unknown>) => {
  const before = textsOf();
  await act_();
  const moved = [...textsOf()].filter(([id, t]) => t !== before.get(id)).map(([id]) => id).filter((id) => id !== edited).sort();
  const body = put.mock.calls[put.mock.calls.length - 1][1];
  const asked: string[] = body.also ?? [];
  expect(moved.filter((id) => !asked.includes(id))).toEqual([]);
  const stayed = asked.length - moved.length;
  const later = moved.length === 1 ? 'This day and 1 later one are changed.' : moved.length ? `This day and ${moved.length} later ones are changed.` : '';
  const stay = stayed === 1 ? '1 stays as it was.' : stayed ? `${stayed} stay as they were.` : '';
  const line = [later, stay].filter(Boolean).join(' ');
  expect(card()).toHaveTextContent(new RegExp(`^Changed for Jordan${line}Jordan sees`));
  expect(spoken().pop()).toMatch(new RegExp(`^Changed for Jordan\\. ${line}${line ? ' ' : ''}Jordan sees`));
  return { moved, asked, stayed };
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-10-14T05:30:00Z') }); // the evening of Oct 13 for the client, Oct 14 where this runs
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } });
  known.clear(); lose = 0; today = '2026-10-13';
  // Twelve weeks: Tuesday squat and bench, Thursday squat and row, Saturday bench alone. Weeks 4 and 8 are light, week 6 has 8 reps already.
  days = Array.from({ length: 12 }, (_, w) => {
    const light = w % 4 === 3;
    const at = (n: number) => plusDays('2026-10-13', 7 * w + n);
    return [
      planned(`tue${w + 1}`, at(0), [ex(1, w > 6 ? 'old-squat' : 'squat', light ? 2 : 3, w === 5 ? 8 : 5, light ? 150 : 200), ex(2, 'bench', 3, 5, 155)], 2),
      planned(`thu${w + 1}`, at(2), [ex(1, 'row', 3, 10, 90), ex(2, 'squat', 3, 5, 180)], 4, 'Lower body'),
      planned(`sat${w + 1}`, at(4), [ex(1, 'bench', 3, 8, 135)], 6, 'Upper body'),
    ];
  }).flat();
  get.mockReset().mockImplementation(async (_u: string, c?: { params?: { week?: string } }) => { if (failing) throw refuse(400, 'x'); return { data: readWeek(c?.params?.week) }; });
  put.mockReset().mockImplementation(async (url: string, body: never, c: { headers: Record<string, string> }) => { const a = save(url.split('/').pop()!, body, c.headers['Idempotency-Key']); if (lose > 0) { lose -= 1; throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); } return a; });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = []; failing = false;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never; });
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('the squat from 5 to 8 on every Tuesday, then at once a swap in every workout with it, then one more change of this day alone', async () => {
  await show();
  await tap(/^Back squat, 3 sets of/); for (let i = 0; i < 3; i += 1) await tap('Increase reps'); await done();
  expect(rows()).toEqual(['* Just this day', 'Every Tuesday from now on. 11 later workouts, until Dec 29', 'Every workout with Back squat. 23 later workouts, until Dec 31']);
  expect(which()).not.toHaveTextContent(OWN);
  await pick('program');
  const one = await truth('tue1', send);
  expect([one.asked.length, one.moved.length, one.stayed]).toEqual([11, 10, 1]); // week 6 had 8 reps already
  expect(days.filter((d) => d.id.startsWith('tue')).map((d) => `${d.rows[0].reps_or_duration_seconds}@${d.rows[0].weight_lbs}`).join(' ')).toBe('8@200 8@200 8@200 8@150 8@200 8@200 8@200 8@150 8@200 8@200 8@200 8@150');
  await swapToPress();
  expect(rows()).toEqual(['* Just this day', 'Every Tuesday from now on. 11 later workouts, until Dec 29', 'Every workout with Back squat. 23 later workouts, until Dec 31']);
  expect(which()).not.toHaveTextContent(OWN);
  await pick('exercise');
  const two = await truth('tue1', send);
  expect([two.asked.length, two.moved.length]).toEqual([23, 23]);
  expect(days.some((d) => d.rows.some((r) => keyOf(r.exercise_external_id) === 'squat'))).toBe(false);
  await tap(/^Bench press, 3 sets of/); await tap('Increase reps'); await done();
  expect(rows()[0]).toBe('* Just this day');
  expect(which()).toHaveTextContent(OWN);
  const three = await truth('tue1', send);
  expect([three.asked, 'also' in put.mock.calls[2][1]]).toEqual([[], false]);
});
it('a note alone asks nothing and goes to this day; the client is told of one day', async () => {
  await show();
  await fireEvent.press(screen.getByTestId('plan-note-open'));
  await fireEvent.changeText(screen.getByTestId('plan-note-box'), 'Easy on the knee');
  await fireEvent.press(screen.getByTestId('plan-note-done'));
  expect(which()).toBeNull();
  const it_ = await truth('tue1', send);
  expect([it_.asked, Object.keys(put.mock.calls[0][1])]).toEqual([[], ['version', 'note']]);
});
it('the first answer is lost: Send again tells what the first tap did, and it is done once', async () => {
  await show();
  await tap(/^Back squat, 3 sets of/); await tap('Increase reps'); await done();
  await pick('exercise');
  lose = 1;
  await send();
  expect(card()).toHaveTextContent('That did not save. Check your connection, then try again.');
  const after = textsOf();
  await send();
  expect(textsOf()).toEqual(after);
  expect(put.mock.calls[1]).toEqual(put.mock.calls[0]);
  expect(card()).toHaveTextContent(/^Changed for JordanThis day and 22 later ones are changed\. 1 stays as it was\./);
});
it('the first answer is lost and the coach sends to this day alone instead: the page says that the day was changed, and reads it', async () => {
  await show();
  await tap(/^Back squat, 3 sets of/); await tap('Increase reps'); await done();
  await pick('program');
  lose = 1;
  await send();
  await pick('day');
  await send();
  expect(card()).toHaveTextContent('This day was changed somewhere else a moment ago. Here it is now. Make your change again.');
  expect([screen.queryAllByLabelText(/^Back squat, 3 sets of 6/).length, which()]).toEqual([1, null]);
});
it('one later day only', async () => {
  days = days.filter((d) => ['tue1', 'tue2', 'sat1'].includes(d.id));
  await show();
  await tap(/^Back squat, 3 sets of/); await tap('Increase reps'); await done();
  expect(rows()).toEqual(['* Just this day', 'Every Tuesday from now on. 1 later workout, until Oct 20']);
  await pick('program');
  expect((await truth('tue1', send)).moved).toEqual(['tue2']);
});
it('more than 200 ahead: only this day, and the line says so', async () => {
  days = [...days, ...Array.from({ length: 190 }, (_, i) => planned(`x${i}`, plusDays('2027-02-01', i), [ex(1, 'squat', 3, 5, 100)]))];
  await show();
  await tap(/^Back squat, 3 sets of/); await tap('Increase reps'); await done();
  expect([which(), card()]).toEqual([null, expect.anything()]);
  expect(card()).toHaveTextContent('More than 200 workouts are planned, so only this day changes.Jordan gets this when you tap Send.');
  expect((await truth('tue1', send)).asked).toEqual([]);
});
it('an exercise the list does not know has the words of its id, and its days are counted', async () => {
  for (const d of days) d.rows = d.rows.map((r) => (r.exercise_external_id === 'squat' ? { ...r, exercise_external_id: 'zottman_curl' } : r));
  await show();
  await tap(/^Zottman Curl, 3 sets of/); await tap('Increase reps'); await done();
  expect(rows()[2]).toMatch(/^Every workout with Zottman Curl\. 1\d later workouts/);
});
it('a day finished after the read stays as it was, and the card says it', async () => {
  await show();
  await tap(/^Back squat, 3 sets of/); await tap('Increase reps'); await done();
  await pick('program');
  days.find((d) => d.id === 'tue2')!.state = 'done';
  const it_ = await truth('tue1', send);
  expect([it_.moved.includes('tue2'), it_.stayed]).toEqual([false, 2]);
});
it('B1: the squat is taken off in every workout with it: no light week keeps its numbers, so the card must not say so', async () => {
  await show();
  await tap(/^Back squat, 3 sets of/); await fireEvent.press(screen.getByText('Remove from this day'));
  const says = !!screen.queryByText('A workout with its own numbers keeps them.');
  await pick('exercise');
  await truth('tue1', send);
  const light = days.find((d) => d.id === 'tue4')!; // 2 x 5 at 150, numbers of its own
  expect(says).toBe(light.rows.some((r) => r.exercise_external_id === 'squat' && r.sets === 2 && r.weight_lbs === 150));
});

const back = async () => { await tick(6_000); await act(async () => { foreground.forEach((f) => f('active')); }); await tick(); };
const more = async () => { await tap(/^Back squat, /); await tap('Increase reps'); await done(); };
const COUNTS = ['* Just this day', 'Every Tuesday from now on. 11 later workouts, until Dec 29', 'Every workout with Back squat. 23 later workouts, until Dec 31'];
const old = () => client.getQueryCache().findAll({ queryKey: ['coach-client-plan', 'c1'] }).map((q) => (q.state.data as { old?: true } | undefined)?.old);
it('the read after Send fails: no old pick and no old count stand, Send stays open for this day, and a good read of the very same days gives the counts back', async () => {
  await show();
  await more(); await pick('program');
  failing = true;
  await truth('tue1', send);
  expect(old()).toEqual([true]);
  await more();
  expect([rows(), !!screen.queryByTestId('plan-send')]).toEqual([[], true]);
  await truth('tue1', send);
  expect([put.mock.calls.length, 'also' in put.mock.calls[1][1]]).toEqual([2, false]);
  await more();
  failing = false;
  await back();
  expect([old(), rows()]).toEqual([[undefined], COUNTS]);
  await pick('exercise');
  const it_ = await truth('tue1', send);
  expect(it_.asked.length).toBe(23);
});
it('a failed read with nothing sent, twice, keeps the pick; it is what is sent', async () => {
  await show();
  await more(); await pick('exercise');
  failing = true;
  await back(); await back();
  expect([rows()[2][0], old()]).toEqual(['*', [undefined]]);
  expect((await truth('tue1', send)).asked.length).toBe(23);
});
it.each([['by itself', {}], ['at its day', { day: '2026-10-13' }]])('left and opened again %s while the reads fail, then a good one: true counts, and Send was never shut', async (_, params) => {
  await show(params);
  await more(); await pick('program');
  failing = true;
  await send();
  await act(async () => { nav.dispatch(StackActions.popToTop()); });
  await act(async () => { nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes', ...params })); });
  await tick(3_000);
  const open = !!screen.queryByTestId('plan-day-title');
  const failed = screen.queryAllByText('The plan did not load.').length;
  console.log('LO REOPEN', JSON.stringify({ params, open, failed }));
  if (open) { await more(); expect([rows(), !!screen.queryByTestId('plan-send')]).toEqual([[], true]); }
  failing = false;
  await back();
  await waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A'));
  if (!open) await more();
  expect([old().includes(true), rows()]).toEqual([false, COUNTS]);
});
it('left while the read after Send is still on its way, and opened again', async () => {
  await show({ day: '2026-10-13' });
  await more(); await pick('program');
  get.mockImplementationOnce(() => new Promise(() => undefined));
  await send();
  await act(async () => { nav.dispatch(StackActions.popToTop()); });
  await tick();
  await act(async () => { nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes', day: '2026-10-13' })); });
  await tick();
  await more();
  expect([old(), rows()]).toEqual([[undefined], COUNTS]);
});
