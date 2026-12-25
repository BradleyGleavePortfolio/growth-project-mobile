/**
 * COACH-REMOVES-ANY-M: "On Maya's plan now" in the client's file, Workouts. The real tab over the real calls, with the
 * server's answers of growth-project-backend#1382 (the list) and #1367 (the removal) at the edge of the app. In a time zone
 * west of UTC, where a plain date read as a moment is the day before.
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 */
import React from 'react';
import { AccessibilityInfo, Alert, ScrollView, View } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkoutsTab } from '../screens/coach/client-detail/WorkoutsTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import { testColors } from '../screens/client/wearables/recoveryTestColors';
import { onPhone, type Part } from '../testSupport/phoneScreen';

const mockGet = jest.fn(), mockPost = jest.fn(), mockCapture = jest.fn();
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors, semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../services/api', () => ({ __esModule: true, coachApi: {}, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }));

type Row = Record<string, unknown>;
const program = (extra: Row = {}): Row => ({
  id: 'copy-1', name: 'Strength Base', from: 'you', first_on: '2026-12-01', last_on: '2027-01-25', workouts: 16, done: 5, left: 11, missed: 0, ...extra,
});
const single = (n: number, extra: Row = {}): Row => ({ id: `day-${n}`, name: `Workout ${n}`, from: 'you', planned_on: '2026-12-24', ...extra });
const singles = (n: number) => Array.from({ length: n }, (_, i) => single(i + 1));
const ids = (n: number) => singles(n).map((s) => s.id);
const plan = (programs: Row[], single_workouts: Row[] = [], extra: Row = {}) => ({
  programs, single_workouts, single_workouts_total: single_workouts.length, programs_on_same_days: 0, ...extra,
});
const refused = (status: number) => Object.assign(new Error('refused'), { response: { status, data: {} } });
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const never = () => new Promise<never>(() => undefined);
const later = () => { let give: (data: unknown) => Promise<void> = async () => undefined; return { answer: new Promise((yes) => { give = async (data) => { await act(async () => yes({ data })); await settle(); }; }), give: (data: unknown) => give(data) }; };

const changed = jest.fn();
let ask: jest.SpyInstance, lists: jest.SpyInstance, cache: QueryClient;
interface Tab { client?: string; name?: string; on?: Row | null }
/** The tab as the file draws it. `on: null`: the file hands no plan over. */
const page = ({ client = 'client-a', name = 'Maya Lopez', on = {} }: Tab = {}) => (
  <QueryClientProvider client={cache}>
    <View style={{ flex: 1, paddingHorizontal: 24 }}>
      <WorkoutsTab
        {...({ plan: on && { clientId: client, today: '2026-12-24', reload: 0, onChanged: changed, ...on } } as object)}
        colors={testColors} styles={makeStyles(testColors)} clientName={name} workoutSessions={[]} onBuildWithAi={() => undefined}
      />
    </View>
  </QueryClientProvider>
);
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
const open = async (answer: unknown, tab?: Tab) => {
  if (answer instanceof Error) mockGet.mockRejectedValue(answer); else mockGet.mockResolvedValue({ data: answer });
  const v = await render(page(tab));
  await settle();
  return v;
};
type Opened = Awaited<ReturnType<typeof open>>;
const again = async (v: Opened, tab: Tab = { on: { reload: 1 } }) => { await v.rerender(page(tab)); await settle(); };
const say = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
/** Every word of the part, in the order VoiceOver reads them. */
const words = (v: Opened) => within(v.getByTestId('client-plan-now')).getAllByText(/[\s\S]/).map((t) => say(t as never));
const tap = async (v: Opened, name: string | RegExp, n = 0) => { await fireEvent.press(v.getAllByRole('button', { name })[n]); await settle(); };
/** Two taps in one moment, before the page can draw again. */
const twice = (press: () => void) => act(async () => { press(); press(); });
type Question = [string, string, { text: string; style?: string; onPress: () => void }[]];
const question = () => ask.mock.calls.at(-1) as unknown as Question;
const answer = async (text: 'Keep' | 'Remove') => { await act(async () => question()[2].find((b) => b.text === text)!.onPress()); await settle(); };
const remove = async (v: Opened, name: string | RegExp = 'Remove', n = 0) => { await tap(v, name, n); await answer('Remove'); };
const sent = () => mockPost.mock.calls.map(([url, body, config]) => ({ url, body, key: config.headers['Idempotency-Key'] as string }));

beforeEach(() => {
  [mockGet, mockPost, mockCapture, changed].forEach((mock) => mock.mockReset());
  ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  cache = new QueryClient();
  lists = jest.spyOn(cache, 'invalidateQueries');
});
afterEach(() => { jest.restoreAllMocks(); });

const HEAD = "On Maya's plan now";
const [DATES, COUNTS, DAY] = ['Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', 'Thursday, December 24'];
const BASE = ['Strength Base', DATES, COUNTS, 'Remove'];
const ONE = ['Workout 1', DAY, 'Remove'];

describe('what stands there', () => {
  it('stands under THIS WEEK and over the first button, and asks for this client alone', async () => {
    const v = await open(plan([program()]));
    expect(mockGet.mock.calls.map(([url]) => url)).toEqual(['/coach/clients/client-a/planned-workouts']);
    const all = v.getAllByText(/[\s\S]/).map((t) => say(t as never));
    expect(all.slice(0, 8)).toEqual(['THIS WEEK', '0 shared workouts this week', HEAD, ...BASE, 'Build a program for Maya with AI']);
    expect(v.getByRole('header', { name: HEAD })).toBeTruthy();
    expect(within(v.getByTestId('client-plan-now')).getAllByRole('button')).toHaveLength(1); // no Edit yet, and the row is none
  });

  it.each([
    ['sign_up', ['From sign-up']], ['former_coach', ['From a former coach']], ['team', ['From your team']], ['you', []], ['robot', []], ['constructor', []],
  ])('made by %s', async (from, line) => {
    expect(words(await open(plan([program({ from })], [single(1, { from })])))).toEqual([
      HEAD, ...BASE.slice(0, 3), ...line, 'Remove', ...ONE.slice(0, 2), ...line, 'Remove',
    ]);
  });

  it.each<[string, Row, string[]]>([
    ['missed days', { missed: 2 }, [DATES, `${COUNTS}, 2 of them missed`]],
    ['only missed days', { left: 3, missed: 3, done: 13 }, [DATES, '13 of 16 workouts done, 3 left, 3 of them missed']],
    ['one left, and that one missed', { left: 1, missed: 1, done: 15 }, [DATES, '15 of 16 workouts done, 1 left, missed']],
    ['results that are not shown', { done: null, missed: 2 }, [DATES, '11 left']],
    ['one day', { workouts: 1, done: 0, left: 1, last_on: '2026-12-01' }, ['Dec 1', '0 of 1 workout done, 1 left']],
    ['a whole year', { first_on: '2026-12-28', last_on: '2027-12-26' }, ['Dec 28 to Dec 26, 2027', COUNTS]],
  ])('a program with %s', async (_case, extra, lines) => {
    expect(words(await open(plan([program(extra)])))).toEqual([HEAD, 'Strength Base', ...lines, 'Remove']);
  });

  it('a day gone by was planned; the day is the one of the client, never moved by a clock', async () => {
    const v = await open(plan([], [single(1), single(2, { planned_on: '2026-12-14' }), single(3, { planned_on: '2025-12-15' })]));
    expect(words(v).filter((t) => /December/.test(t))).toEqual([DAY, 'Was planned for Monday, December 14', 'Was planned for Monday, December 15, 2025']);
    expect(words(await open(plan([], [single(1)]), { on: { today: '2026-12-25' } }))).toContain(`Was planned for ${DAY}`); // a client a day ahead
  });

  it.each<[number, string[]]>([[0, []], [2, ['Two']], [3, ['Three']], [12, ['12']]])('programs on the same days, %s of them by the server', async (n, [number]) => {
    const v = await open(plan([program(), program({ id: 'copy-2' })], [], { programs_on_same_days: n }));
    expect(words(v)).toEqual([HEAD, ...(number ? [`${number} programs have workouts on the same days.`] : []), ...BASE, ...BASE]);
  });

  it('of twelve single workouts the first five, and the rest when asked for; five are all there', async () => {
    expect(words(await open(plan([], singles(5))))).toHaveLength(1 + 5 * 3);
    const v = await open(plan([program()], singles(12)));
    expect([words(v).filter((t) => /^Workout \d/.test(t)).length, words(v).at(-1)]).toEqual([5, 'Show all 12']);
    await tap(v, 'Show all 12');
    expect([words(v).filter((t) => /^Workout \d/.test(t)).length, words(v).at(-1)]).toEqual([12, 'Remove all 12']);
  });

  it('nothing planned, and while it loads: one line, and the tab under it stands', async () => {
    expect(words(await open(plan([])))).toEqual([HEAD, 'Nothing planned right now.']);
    mockGet.mockReturnValue(never());
    const v = await render(page());
    expect(words(v)).toEqual(["Loading Maya's plan"]);
    expect(v.getByText('No shared workout sessions to show')).toBeTruthy();
  });

  it.each<[string, unknown]>([['no signal', lost()], ['a broken server', refused(500)], ['an answer that is no list', '<html>']])('%s: Try again reads it', async (_case, bad) => {
    const v = await open(bad);
    expect(words(v)).toEqual(['The plan did not load.', 'Try again']);
    expect(v.getByText('No shared workout sessions to show')).toBeTruthy();
    mockGet.mockResolvedValue({ data: plan([program()]) });
    await tap(v, 'Try again');
    expect(words(v)).toEqual([HEAD, ...BASE]);
  });

  it.each([403, 404])('a server that answers %s: no part, and the tab is as it was', async (status) => {
    const before = JSON.stringify((await open(plan([]), { on: null })).toJSON());
    expect(mockGet).not.toHaveBeenCalled();
    expect(JSON.stringify((await open(refused(status))).toJSON())).toBe(before);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });
});

const TAKES = 'If Maya has one open right now, it leaves the plan too, and it still counts when Maya finishes it. This cannot be undone.';
const COUNTED = 'If Maya has it open right now, it still counts when Maya finishes it. This cannot be undone.';
it.each<[string, Row, string]>([
  ['missed days', { missed: 2 }, `This takes away the 11 workouts Maya has not finished, missed ones included. The 5 finished ones stay in the history. ${TAKES}`],
  ['no missed day', {}, `This takes away the 11 workouts Maya has not finished. The 5 finished ones stay in the history. ${TAKES}`],
  ['one left and one done', { left: 1, missed: 1, done: 1 }, `This takes away the one workout Maya has not finished. The finished one stays in the history. ${TAKES}`],
  ['none done', { done: 0 }, `This takes away the 11 workouts Maya has not finished. ${TAKES}`],
  ['results that are not shown', { done: null }, `This takes away the 11 workouts Maya has not finished. Finished ones stay in the history. ${TAKES}`],
])('the question for a program with %s', async (_case, extra, text) => {
  await tap(await open(plan([program(extra)])), 'Remove');
  expect(question()).toEqual(["Remove Strength Base from Maya's plan?", text, [expect.objectContaining({ text: 'Keep', style: 'cancel' }), expect.objectContaining({ text: 'Remove', style: 'destructive' })]]);
});

it('the question for a single workout, ahead and gone by, and for all; Keep changes nothing; VoiceOver hears what each Remove takes off', async () => {
  const v = await open(plan([program()], [single(1), single(2, { planned_on: '2026-12-14' }), ...singles(12).slice(2)]));
  await tap(v, 'Show all 12');
  expect(v.getAllByRole('button').slice(0, 14).map((b) => b.props.accessibilityHint)).toEqual(
    ['Strength Base', ...singles(12).map((s) => s.name), '12 single workouts'].map((what) => `Takes ${what} off Maya's plan`));
  for (const [name, n, title, text] of [
    ['Remove', 1, 'Workout 1', `It is planned for ${DAY}. ${COUNTED}`], ['Remove', 2, 'Workout 2', `It was planned for Monday, December 14. ${COUNTED}`],
    ['Remove all 12', 0, '12 single workouts', 'Maya has not finished any of them. This cannot be undone.'],
  ] as const) {
    await tap(v, name, n);
    expect(question().slice(0, 2)).toEqual([`Remove ${title} from Maya's plan?`, text]);
    await answer('Keep');
  }
  expect([mockPost.mock.calls.length, mockGet.mock.calls.length]).toEqual([0, 1]);
});

const [OFF, W1] = ["Strength Base is off Maya's plan.", "Workout 1 is off Maya's plan."];
it.each<[string, number | RegExp, Row, string, string[]]>([
  ['a program', 0, { removed: 11, kept: 5 }, `${OFF} 11 workouts were taken away, 5 finished ones stay.`, ONE],
  ['a program, one and one', 0, { removed: 1, kept: 1 }, `${OFF} 1 workout was taken away, 1 finished one stays.`, ONE],
  ['a program without a finished day', 0, { removed: 3, kept: 0 }, `${OFF} 3 workouts were taken away.`, ONE],
  ['a program that another phone took off', 0, { removed: 0, kept: 0 }, OFF, ONE],
  ['a program that another phone took off, with finished days', 0, { removed: 0, kept: 5 }, OFF, ONE],
  ['a single workout', 1, { removed: 1, kept: 0 }, W1, []],
  ['a single workout that another phone took off', 1, { removed: 0, kept: 0 }, W1, []],
  ['a single workout that is finished by now', 1, { removed: 0, kept: 1 }, 'Maya has already finished this one, so it stays.', []],
  ['all twelve', /all/, { removed: 12, kept: 0 }, "12 single workouts are off Maya's plan.", []],
  ['all twelve, two of them off before', /all/, { removed: 10, kept: 0 }, "12 single workouts are off Maya's plan.", []],
  ['all twelve, two of them finished', /all/, { removed: 10, kept: 2 }, "10 single workouts are off Maya's plan. Maya has already finished 2 others, so they stay.", []],
  ['all twelve, one of them finished', /all/, { removed: 11, kept: 1 }, "11 single workouts are off Maya's plan. Maya has already finished 1 other, so it stays.", []],
  ['all twelve, every one finished', /all/, { removed: 0, kept: 12 }, 'Maya has already finished these, so they stay.', []],
])('off: %s, %#: one request, the row goes, and the line in its place says what the server did', async (_case, which, numbers, line, after) => {
  const v = await open(plan([program()], singles(which === 0 || which === 1 ? 1 : 12), { programs_on_same_days: 2 }));
  mockPost.mockResolvedValue({ data: numbers });
  mockGet.mockReturnValue(never()); // the new list is not here yet
  if (typeof which === 'number') await remove(v, 'Remove', which); else { await tap(v, 'Show all 12'); await remove(v, 'Remove all 12'); }
  const body = [{ program_id: 'copy-1' }, { workout_ids: ['day-1'] }][Number(which)] ?? { workout_ids: ids(12) };
  expect(sent()).toEqual([{ url: '/coach/clients/client-a/planned-workouts/remove', body, key: expect.stringMatching(/.{16}/) }]);
  expect(words(v)).toEqual(which === 0 ? [HEAD, line, ...after] : [HEAD, 'Two programs have workouts on the same days.', ...BASE, line]);
});

it('more than one request can take: the 200 that are shown, by name', async () => {
  const v = await open(plan([], singles(200), { single_workouts_total: 240 }));
  await tap(v, 'Show 200 of 240');
  expect(words(v).slice(-2)).toEqual(['Showing 200 of 240', 'Remove these 200']);
  mockPost.mockResolvedValue({ data: { removed: 200, kept: 0 } });
  mockGet.mockReturnValue(never());
  await remove(v, 'Remove these 200');
  expect([question()[0], sent()[0].body.workout_ids.length]).toEqual(["Remove 200 single workouts from Maya's plan?", 200]);
  expect(words(v)).toEqual([HEAD, "200 single workouts are off Maya's plan."]); // never "Nothing planned": forty are left
});

it('two fast taps ask once and send once; while it runs that one says Removing and every other one waits', async () => {
  const v = await open(plan([program(), program({ id: 'copy-2' })], singles(12)));
  const run = later();
  mockPost.mockReturnValue(run.answer);
  await twice(v.getAllByRole('button', { name: 'Remove' })[0].props.onClick);
  expect(ask).toHaveBeenCalledTimes(1);
  await twice(question()[2][1].onPress);
  expect(mockPost).toHaveBeenCalledTimes(1);
  const buttons = () => v.getAllByRole('button', { name: /^Remov/ }).map((b) => [say(b as never), b.props.accessibilityState.disabled]);
  expect(buttons()).toEqual([['Removing', true], ...Array.from({ length: 6 }, () => ['Remove', true])]);
  await run.give({ removed: 11, kept: 5 });
  expect(buttons()).toEqual(Array.from({ length: 7 }, () => ['Remove', false]));
  await remove(v);
  expect(new Set(sent().map(({ key }) => key)).size).toBe(2); // each removal has a key of its own
});

it('afterwards the list, the week of the file and the Programs lists are read again; an older read changes nothing', async () => {
  const v = await open(plan([program()], singles(1)));
  const old = later();
  mockGet.mockReturnValueOnce(old.answer).mockResolvedValue({ data: plan([], [single(7)]) });
  await again(v);
  mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
  await remove(v);
  expect([mockGet.mock.calls.length, changed.mock.calls.length]).toEqual([3, 1]);
  expect(lists).toHaveBeenCalledWith({ queryKey: ['coach', 'programs'] });
  await old.give(plan([program()]));
  expect(words(v)).toEqual([HEAD, OFF, 'Workout 7', DAY, 'Remove']);
});

it('the list does not come back after a removal: it says so, and the line and the other rows stay', async () => {
  const v = await open(plan([program()], singles(1)));
  mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
  mockGet.mockRejectedValue(lost());
  await remove(v);
  expect(words(v)).toEqual([HEAD, 'The plan did not load.', 'Try again', OFF, ...ONE]);
});

describe('SMALL-TRUTHS-5-M: how long "is off the plan" stands', () => {
  const NEW = program({ id: 'copy-9', first_on: '2026-12-28', last_on: '2027-02-21', done: 0, left: 16 });
  const taken = async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await remove(v);
    return v;
  };
  it('the same program is given again and the coach comes back to the file: the list says so alone', async () => {
    const v = await taken();
    expect(words(v)).toEqual([HEAD, OFF, ...ONE]);
    mockGet.mockResolvedValue({ data: plan([NEW], singles(1)) });
    await again(v);
    expect(words(v)).toEqual([HEAD, 'Strength Base', 'Dec 28 to Feb 21', '0 of 16 workouts done, 16 left', 'Remove', ...ONE]);
  });
  it('the way back without a signal: the line stays until the list has been read again', async () => {
    const v = await taken();
    mockGet.mockRejectedValue(lost());
    await again(v);
    expect(words(v)).toEqual([HEAD, 'The plan did not load.', 'Try again', OFF, ...ONE]);
    mockGet.mockResolvedValue({ data: plan([NEW], singles(1)) });
    await tap(v, 'Try again');
    expect(words(v)).not.toContain(OFF);
    expect(words(v)).toContain('Strength Base');
  });
  it('the coach came back while the removal ran: its line stands, also once the list of after it is there', async () => {
    const v = await open(plan([program()], singles(1)));
    const [gone, list] = [later(), later()];
    mockPost.mockReturnValue(gone.answer);
    await remove(v);
    await again(v);
    mockGet.mockReturnValue(list.answer);
    await gone.give({ removed: 0, kept: 0 });
    expect(words(v)).toEqual([HEAD, OFF, ...ONE]);
    await list.give(plan([], singles(1)));
    expect(words(v)).toEqual([HEAD, OFF, ...ONE]);
  });
  it('a removal that failed keeps its Try again when the list is read again', async () => {
    const v = await open(plan([program()]));
    mockPost.mockRejectedValue(lost());
    await remove(v);
    await again(v);
    expect(words(v)).toEqual(expect.arrayContaining(['Strength Base', 'Try again']));
    expect(v.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});

describe('a removal without an answer', () => {
  it.each<[string, Error, string | RegExp]>([
    ['lost signal', lost(), 'No answer from the server, so this may still be on the plan. Check your connection, then try again.'],
    ['a broken server', refused(500), /^Could not take this off the plan because of a problem on the server\./],
  ])('%s: Try again, tapped twice, sends the same key and body once and tells the first numbers', async (_case, error, line) => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockRejectedValueOnce(error).mockResolvedValue({ data: { removed: 11, kept: 5 } });
    await remove(v);
    expect(words(v)).toEqual([HEAD, ...BASE.slice(0, 3), expect.stringMatching(line), 'Try again', ...ONE]); // one way on, not two
    expect(JSON.stringify(mockCapture.mock.calls)).not.toMatch(/Maya|Lopez|Strength|client-a|copy-1/); // telemetry gets no names
    await twice(v.getByRole('button', { name: 'Try again' }).props.onClick);
    await settle();
    expect([ask.mock.calls.length, mockPost.mock.calls.length]).toEqual([1, 2]);
    expect(sent()[1]).toEqual(sent()[0]);
    expect(words(v)).toContain(`${OFF} 11 workouts were taken away, 5 finished ones stay.`);
  });

  it('the list of a retry is the one that was sent, also when the page has another one by then', async () => {
    const v = await open(plan([], singles(12)));
    await tap(v, 'Show all 12');
    mockPost.mockRejectedValueOnce(lost()).mockResolvedValue({ data: { removed: 12, kept: 0 } });
    await remove(v, 'Remove all 12');
    mockGet.mockResolvedValue({ data: plan([], [single(13), ...singles(12).reverse()]) });
    await again(v);
    expect(words(v)[1]).toBe('Workout 13');
    await tap(v, 'Try again');
    expect(sent()[0].body).toEqual({ workout_ids: ids(12) });
    expect(sent()[1]).toEqual(sent()[0]);
    expect(words(v)).toContain("12 single workouts are off Maya's plan.");
  });

  it('the row is gone when the list is read again: so is the failure', async () => {
    const v = await open(plan([program()]));
    mockPost.mockRejectedValue(lost());
    await remove(v);
    mockGet.mockResolvedValue({ data: plan([]) });
    await again(v);
    expect(words(v)).toEqual([HEAD, 'Nothing planned right now.']);
  });

  it.each([403, 404])('a refusal, %s, as for a client who has another coach by now: it says so and offers no second try', async (status) => {
    const v = await open(plan([program()]));
    mockPost.mockRejectedValue(refused(status));
    await remove(v);
    expect(words(v)).toEqual([HEAD, ...BASE.slice(0, 3), expect.stringMatching(/^Could not take this off the plan: /), 'Remove']);
  });
});

it('the list of one client never stands under the next one, neither what was drawn nor a late answer', async () => {
  const v = await open(plan([program()]));
  const late = later();
  mockGet.mockReturnValueOnce(late.answer).mockReturnValue(never());
  await again(v);
  await again(v, { client: 'client-b', name: 'Noah Kim' });
  expect(words(v)).toEqual(["Loading Noah's plan"]);
  await late.give(plan([program()]));
  expect(words(v)).toEqual(["Loading Noah's plan"]);
});

it.each([[300, null], [-400, 122], [60, 122], [640, 594]])('the line stands at %s of a window from 50 to 650: the page moves once, just enough, to %s', async (y, to) => {
  const scrollTo = jest.fn();
  const file = { current: { measureInWindow: (cb: (...a: number[]) => void) => cb(0, 50, 390, 600), getInnerViewRef: () => ({}), scrollTo } as unknown as ScrollView };
  const view = View.prototype as unknown as { measureInWindow: (cb: (...a: number[]) => void) => void; measureLayout: (on: unknown, cb: (...a: number[]) => void) => void };
  jest.spyOn(view, 'measureInWindow').mockImplementation((cb) => cb(0, y as number, 342, 44));
  jest.spyOn(view, 'measureLayout').mockImplementation((_on, cb) => cb(0, 900, 342, 44));
  const v = await open(plan([program()]), { on: { page: file } });
  mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
  await remove(v);
  // The phone tells of later changes of its place too.
  for (let i = 0; i < 2; i += 1) await fireEvent(v.getByTestId('client-plan-now-answer'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 44 } } });
  expect(scrollTo.mock.calls.map(([at]) => 50 + 900 - at.y)).toEqual(to === null ? [] : [to]);
});

it('an iPhone reads the failure and the line out; a client without a name is named in words', async () => {
  const heard = jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  const v = await open(plan([], [single(1)]), { name: '' });
  expect(words(v)[0]).toBe("On this client's plan now");
  mockPost.mockRejectedValueOnce(lost()).mockResolvedValue({ data: { removed: 0, kept: 1 } });
  await remove(v);
  await tap(v, 'Try again');
  expect(heard.mock.calls.map(([t]) => t)).toEqual([expect.stringMatching(/^No answer/), 'This client has already finished this one, so it stays.']);
});

const LONG = `Strength Base for ${'very '.repeat(20)}`.slice(0, 116).concat('LONG');
it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].flatMap((scale) => [['short', 'Push'], ['long', LONG]].map(([kind, name]) => [width, scale, kind, name] as const))))(
  'on a phone %s wide with text at %s and a %s name nothing is cut and a second button fits', async (width, fontScale, _kind, name) => {
    const v = await open(plan([program({ name, missed: 2, from: 'former_coach' })], singles(12)));
    await tap(v, 'Show all 12');
    const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
    const texts = placed.filter(({ part }) => part.type === 'Text');
    for (const t of texts) expect([t.x >= 24, t.x + t.width <= width - 23.5]).toEqual([true, true]);
    const buttons = placed.filter(({ part }) => /^Remove/.test(String(part.props.accessibilityLabel)));
    expect(buttons.map((b) => [b.height > 43.9, Math.round(b.x + b.width)])).toEqual(Array.from({ length: 14 }, () => [true, width - 24]));
    // The words stand over the button, which has a line of its own with room for its like; with text at 200 percent that one turns.
    const [from, next] = ['From a former coach', 'Workout 1'].map((word) => texts.find(({ part }) => say(part as never) === word)!);
    expect([from.y + from.height <= buttons[0].y, buttons[0].y + buttons[0].height <= next.y]).toEqual([true, true]);
    if (fontScale < 2) expect(buttons[0].width * 2 + 8).toBeLessThanOrEqual(width - 48);
  });

describe('LO1232: the line about the plan', () => {
  const NEW = program({ id: 'copy-9', first_on: '2026-12-28', last_on: '2027-02-21', done: 0, left: 16 });
  const OFF = "Strength Base is off Maya's plan.";
  it.only('P1: given again, taken off again: the second answer is said again, and goes on the next visit', async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await remove(v);
    mockGet.mockResolvedValue({ data: plan([NEW], singles(1)) });
    await again(v);
    expect(words(v)).not.toContain(OFF);
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await remove(v);
    expect(words(v)).toEqual([HEAD, OFF, ...ONE]);
    await again(v, { on: { reload: 2 } });
    expect(words(v)).toEqual([HEAD, ...ONE]);
  });
  it.only('P2: all single workouts taken off, one is given again: the line of all goes too', async () => {
    const v = await open(plan([], singles(6)));
    await tap(v, /^Show all/);
    mockPost.mockResolvedValue({ data: { removed: 6, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], []) });
    await remove(v, /^Remove all/);
    expect(words(v)).toEqual([HEAD, "6 single workouts are off Maya's plan.", 'Nothing planned right now.']);
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await again(v);
    expect(words(v)).toEqual([HEAD, ...ONE]);
  });
  it.only('P3: the removal answers after the way back, the list fails, Try again, then the next visit', async () => {
    const v = await open(plan([program()], singles(1)));
    const gone = later();
    mockPost.mockReturnValue(gone.answer);
    await remove(v);
    await again(v, { on: { reload: 1 } });
    mockGet.mockRejectedValue(lost());
    await gone.give({ removed: 0, kept: 0 });
    expect(words(v)).toEqual([HEAD, 'The plan did not load.', 'Try again', OFF, ...ONE]);
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await tap(v, 'Try again');
    expect(words(v)).toEqual([HEAD, OFF, ...ONE]);
    mockGet.mockResolvedValue({ data: plan([NEW], singles(1)) });
    await again(v, { on: { reload: 2 } });
    expect(words(v)).toEqual([HEAD, 'Strength Base', 'Dec 28 to Feb 21', '0 of 16 workouts done, 16 left', 'Remove', ...ONE]);
  });
  it.only('P4: two ways back in a row, the first answer comes last: the older list is not drawn and the line is gone', async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await remove(v);
    const [old, now] = [later(), later()];
    mockGet.mockReturnValue(old.answer);
    await again(v, { on: { reload: 1 } });
    expect(words(v)).toContain(OFF);
    mockGet.mockReturnValue(now.answer);
    await again(v, { on: { reload: 2 } });
    await now.give(plan([NEW], singles(1)));
    await old.give(plan([], singles(1)));
    expect(words(v)).not.toContain(OFF);
    expect(words(v)).toContain('Strength Base');
  });
});
