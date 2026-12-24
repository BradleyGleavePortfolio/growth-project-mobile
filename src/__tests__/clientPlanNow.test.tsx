/**
 * COACH-REMOVES-ANY-M: "On Maya's plan now" in the client's file, Workouts. The real tab over the real calls, with the
 * server's answers of growth-project-backend#1382 (the list) and #1367 (the removal) at the edge of the app:
 * - everything that is not finished stands there with who made it, in the server's order and with its numbers;
 * - Remove says what happens, sends one request, says what the server did and has the list read again;
 * - a server without the list, or one that refuses it, leaves the tab as it was.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform, ScrollView, View } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkoutsTab } from '../screens/coach/client-detail/WorkoutsTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import { testColors } from '../screens/client/wearables/recoveryTestColors';
import { onPhone, type Part } from '../testSupport/phoneScreen';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockCapture = jest.fn();
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../services/api', () => ({
  __esModule: true, coachApi: {},
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock('../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }));

type Row = Record<string, unknown>;
const program = (extra: Row = {}): Row => ({
  id: 'copy-1', name: 'Strength Base', library_program_id: 'lib-1', from: 'you', first_on: '2026-12-01', last_on: '2027-01-25',
  workouts: 16, done: 5, left: 11, missed: 0, upcoming: 11, ...extra,
});
const single = (n: number, extra: Row = {}): Row => ({ id: `day-${n}`, name: `Workout ${n}`, from: 'you', planned_on: '2026-12-24', ...extra });
const singles = (n: number) => Array.from({ length: n }, (_, i) => single(i + 1));
const plan = (programs: Row[], single_workouts: Row[] = [], extra: Row = {}) => ({
  programs, single_workouts, single_workouts_total: single_workouts.length, programs_on_same_days: 0, ...extra,
});
const refused = (status: number, data: unknown = {}) => Object.assign(new Error('refused'), { response: { status, data } });
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

const URL_OF = (client: string) => `/coach/clients/${client}/planned-workouts`;
const changed = jest.fn();
let lists: jest.SpyInstance;
/** The tab as the file draws it. `plan: null`: the file hands nothing over. */
const Tab = ({ client = 'client-a', name = 'Maya Lopez', on = {} }: { client?: string; name?: string; on?: Row | null }) => {
  const props = { plan: on && { clientId: client, today: '2026-12-24', reload: 0, onChanged: changed, ...on } } as object;
  return (
    <View style={{ flex: 1, paddingHorizontal: 24 }}>
      <WorkoutsTab {...props} colors={testColors} styles={makeStyles(testColors)} clientName={name} workoutSessions={[]} onBuildWithAi={() => undefined} />
    </View>
  );
};
let cache: QueryClient;
const page = (props: React.ComponentProps<typeof Tab> = {}) => <QueryClientProvider client={cache}><Tab {...props} /></QueryClientProvider>;
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
const open = async (answer: unknown, props: React.ComponentProps<typeof Tab> = {}) => {
  if (answer instanceof Error) mockGet.mockRejectedValue(answer); else mockGet.mockResolvedValue({ data: answer });
  const v = await render(page(props));
  await settle();
  return v;
};
type Opened = Awaited<ReturnType<typeof open>>;
const say = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
/** Every word of the part, in the order VoiceOver reads them. */
const words = (v: Opened) => within(v.getByTestId('client-plan-now')).getAllByText(/[\s\S]/).map((t) => say(t as never));
const HEAD = "On Maya's plan now";
const removes = (v: Opened) => v.getAllByRole('button', { name: /^(Remove|Removing)$/ });

const ask = jest.spyOn(Alert, 'alert');
type Question = [string, string, { text: string; style?: string; onPress?: () => void }[]];
const question = (n = -1) => ask.mock.calls.at(n) as unknown as Question;
const answerWith = async (text: 'Keep' | 'Remove', n = -1) => { await act(async () => { question(n)[2].find((b) => b.text === text)!.onPress?.(); }); await settle(); };
const remove = async (v: Opened, row = 0) => { await fireEvent.press(removes(v)[row]); await answerWith('Remove'); };
const sent = (n: number) => { const [url, body, config] = mockPost.mock.calls[n]; return { url, body, key: config.headers['Idempotency-Key'] as string }; };

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockReset(); mockPost.mockReset();
  ask.mockImplementation(() => undefined);
  cache = new QueryClient();
  lists = jest.spyOn(cache, 'invalidateQueries');
});

describe('what stands there', () => {
  it('stands under THIS WEEK and over the first button, and asks for this client alone', async () => {
    const v = await open(plan([program()]));
    expect(mockGet.mock.calls.map(([url]) => url)).toEqual([URL_OF('client-a')]);
    const all = v.getAllByText(/[\s\S]/).map((t) => say(t as never));
    expect(all.slice(0, 4)).toEqual(['THIS WEEK', '0 shared workouts this week', HEAD, 'Strength Base']);
    expect(all.indexOf('Remove')).toBe(all.indexOf('Build a program for Maya with AI') - 1);
    expect(v.getByRole('header', { name: HEAD })).toBeTruthy();
  });

  it.each([
    ['sign_up', ['From sign-up']], ['former_coach', ['From a former coach']], ['team', ['From your team']], ['you', []],
    ['robot', []], ['constructor', []], [undefined, []],
  ])('made by %s', async (from, line) => {
    const v = await open(plan([program({ from })], [single(1, { from })]));
    expect(words(v)).toEqual([
      HEAD, 'Strength Base', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', ...line, 'Remove',
      'Workout 1', 'Thursday, December 24', ...line, 'Remove',
    ]);
  });

  it.each<[string, Row, string[]]>([
    ['missed days', { missed: 2 }, ['Dec 1 to Jan 25', '5 of 16 workouts done, 11 left, 2 of them missed']],
    ['only missed days', { left: 3, missed: 3, done: 13 }, ['Dec 1 to Jan 25', '13 of 16 workouts done, 3 left, 3 of them missed']],
    ['one left, and that one missed', { left: 1, missed: 1, done: 15 }, ['Dec 1 to Jan 25', '15 of 16 workouts done, 1 left, missed']],
    ['results that are not shown', { done: null, missed: 2 }, ['Dec 1 to Jan 25', '11 left']],
    ['one day', { workouts: 1, done: 0, left: 1, last_on: '2026-12-01' }, ['Dec 1', '0 of 1 workout done, 1 left']],
    ['a whole year', { first_on: '2026-12-28', last_on: '2027-12-26' }, ['Dec 28 to Dec 26, 2027', '5 of 16 workouts done, 11 left']],
  ])('a program with %s', async (_case, extra, lines) => {
    expect(words(await open(plan([program(extra)])))).toEqual([HEAD, 'Strength Base', ...lines, 'Remove']);
  });

  it('a workout of a day gone by was planned for it; the day is the one of the client, never moved by a clock', async () => {
    const v = await open(plan([], [single(1), single(2, { planned_on: '2026-12-14' }), single(3, { planned_on: '2025-12-15' })]));
    expect(words(v).filter((t) => /December/.test(t))).toEqual([
      'Thursday, December 24', 'Was planned for Monday, December 14', 'Was planned for Monday, December 15, 2025',
    ]);
    // For a client who is a day ahead the same workout is over.
    const w = await open(plan([], [single(1)]), { on: { today: '2026-12-25' } });
    expect(words(w)).toContain('Was planned for Thursday, December 24');
  });

  it.each<[number, string[]]>([
    [0, []], [2, ['Two programs have workouts on the same days.']], [3, ['Three programs have workouts on the same days.']],
    [12, ['12 programs have workouts on the same days.']],
  ])('programs on the same days, %s of them by the server', async (n, line) => {
    const both = [program(), program({ id: 'copy-2', name: 'Starter', from: 'former_coach' })];
    const v = await open(plan(both, [], { programs_on_same_days: n }));
    expect(words(v).slice(0, 2 + line.length)).toEqual([HEAD, ...line, 'Strength Base']);
  });

  it('the same program twice is two rows, in the order of the server', async () => {
    const v = await open(plan([program({ id: 'b', first_on: '2026-12-28' }), program({ id: 'a' })]));
    expect(words(v).filter((t) => / to /.test(t))).toEqual(['Dec 28 to Jan 25', 'Dec 1 to Jan 25']);
    await remove(v, 1);
    expect(sent(0).body).toEqual({ program_id: 'a' });
  });

  it('five single workouts are all there; of twelve the first five, and the rest when asked for', async () => {
    const few = await open(plan([], singles(5)));
    expect(words(few)).toHaveLength(1 + 5 * 3);
    expect(few.queryByText(/^Show|^Remove all/)).toBeNull();
    const v = await open(plan([program()], singles(12)));
    const names = () => words(v).filter((t) => /^Workout \d/.test(t));
    expect(names()).toEqual(['Workout 1', 'Workout 2', 'Workout 3', 'Workout 4', 'Workout 5']);
    expect(v.queryByText('Remove all 12')).toBeNull();
    await fireEvent.press(v.getByRole('button', { name: 'Show all 12' }));
    expect(names()).toHaveLength(12);
    expect(words(v).slice(-1)).toEqual(['Remove all 12']);
    expect(v.queryByText(/^Show/)).toBeNull();
  });

  it('nothing planned: one line and nothing else', async () => {
    expect(words(await open(plan([])))).toEqual([HEAD, 'Nothing planned right now.']);
  });

  it('while it loads there is one quiet line, and the tab under it stands', async () => {
    mockGet.mockReturnValue(new Promise(() => undefined));
    const v = await render(page());
    expect(words(v)).toEqual(["Loading Maya's plan"]);
    expect(v.getByText('No shared workout sessions to show')).toBeTruthy();
  });

  it.each<[string, unknown]>([['no signal', lost()], ['a broken server', refused(500)], ['an answer that is no list', '<html>']])(
    '%s: it says so, the tab under it stands, and Try again reads it', async (_case, answer) => {
      const v = await open(answer);
      expect(words(v)).toEqual(['The plan did not load.', 'Try again']);
      expect(v.getByText('No shared workout sessions to show')).toBeTruthy();
      mockGet.mockResolvedValue({ data: plan([program()]) });
      await fireEvent.press(v.getByRole('button', { name: 'Try again' }));
      await settle();
      expect(words(v)).toContain('Strength Base');
    });

  it.each([403, 404])('a server that answers %s: no part, and the tab is as it was', async (status) => {
    const today = (await open(plan([]), { on: null })).toJSON();
    expect(mockGet).not.toHaveBeenCalled();
    const v = await open(refused(status));
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(v.queryByTestId('client-plan-now')).toBeNull();
    expect(JSON.stringify(v.toJSON())).toBe(JSON.stringify(today));
  });

  it('a client without a name', async () => {
    const v = await open(plan([], [single(1)]), { name: '' });
    expect(words(v)[0]).toBe("On this client's plan now");
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 1 } });
    await remove(v);
    expect(words(v)).toContain('This client has already finished this one, so it stays.');
  });

  it('nothing on it can be edited yet, and a row is no button', async () => {
    const v = await open(plan([program()], singles(2)));
    expect(within(v.getByTestId('client-plan-now')).getAllByRole('button')).toHaveLength(3);
    expect(v.queryByText(/edit|soon/i)).toBeNull();
  });
});

const TAKES = 'If Maya has one open right now, it leaves the plan too, and it still counts when Maya finishes it. This cannot be undone.';
const OPEN_ONE = 'If Maya has it open right now, it still counts when Maya finishes it. This cannot be undone.';
describe('the question', () => {
  it.each<[string, Row, string]>([
    ['missed days', { missed: 2 }, `This takes away the 11 workouts Maya has not finished, missed ones included. The 5 finished ones stay in the history. ${TAKES}`],
    ['no missed day', {}, `This takes away the 11 workouts Maya has not finished. The 5 finished ones stay in the history. ${TAKES}`],
    ['one left and one done', { left: 1, missed: 1, done: 1 }, `This takes away the one workout Maya has not finished. The finished one stays in the history. ${TAKES}`],
    ['none done', { done: 0 }, `This takes away the 11 workouts Maya has not finished. ${TAKES}`],
    ['results that are not shown', { done: null }, `This takes away the 11 workouts Maya has not finished. Finished ones stay in the history. ${TAKES}`],
  ])('a program with %s', async (_case, extra, text) => {
    const v = await open(plan([program(extra)]));
    await fireEvent.press(removes(v)[0]);
    expect(question().slice(0, 2)).toEqual(["Remove Strength Base from Maya's plan?", text]);
    expect(question()[2].map((b) => [b.text, b.style])).toEqual([['Keep', 'cancel'], ['Remove', 'destructive']]);
  });

  it('a single workout, ahead and gone by, and all of them', async () => {
    const v = await open(plan([], [single(1, { name: 'Push day' }), single(2, { name: 'Pull day', planned_on: '2026-12-14' }), ...singles(12).slice(2)]));
    await fireEvent.press(removes(v)[0]);
    expect(question().slice(0, 2)).toEqual(["Remove Push day from Maya's plan?", `It is planned for Thursday, December 24. ${OPEN_ONE}`]);
    await answerWith('Keep');
    await fireEvent.press(removes(v)[1]);
    expect(question().slice(0, 2)).toEqual(["Remove Pull day from Maya's plan?", `It was planned for Monday, December 14. ${OPEN_ONE}`]);
    await answerWith('Keep');
    await fireEvent.press(v.getByText('Show all 12'));
    await fireEvent.press(v.getByText('Remove all 12'));
    expect(question().slice(0, 2)).toEqual(["Remove 12 single workouts from Maya's plan?", 'Maya has not finished any of them. This cannot be undone.']);
    await answerWith('Keep');
    expect([mockPost.mock.calls.length, mockGet.mock.calls.length]).toEqual([0, 1]);
  });

  it('VoiceOver hears at each Remove what it takes off', async () => {
    const v = await open(plan([program()], singles(6)));
    await fireEvent.press(v.getByText('Show all 6'));
    expect(v.getAllByRole('button', { name: /^Remove/ }).map((b) => b.props.accessibilityHint)).toEqual([
      "Takes Strength Base off Maya's plan", ...singles(6).map((s) => `Takes ${s.name} off Maya's plan`), "Takes 6 single workouts off Maya's plan",
    ]);
  });
});

describe('the removal', () => {
  it.each<[string, Row, Row, string[]]>([
    ['a program', {}, { removed: 11, kept: 5 }, ["Strength Base is off Maya's plan. 11 workouts were taken away, 5 finished ones stay."]],
    ['a program, one and one', {}, { removed: 1, kept: 1 }, ["Strength Base is off Maya's plan. 1 workout was taken away, 1 finished one stays."]],
    ['a program without a finished day', {}, { removed: 3, kept: 0 }, ["Strength Base is off Maya's plan. 3 workouts were taken away."]],
    ['a program that another phone took off, 0 and 0', {}, { removed: 0, kept: 0 }, ["Strength Base is off Maya's plan."]],
    ['a program that another phone took off, 0 and 5', {}, { removed: 0, kept: 5 }, ["Strength Base is off Maya's plan."]],
  ])('%s: the row goes and the line says what the server did', async (_case, extra, answer, line) => {
    const v = await open(plan([program(extra), program({ id: 'copy-2', name: 'Starter' })], [], { programs_on_same_days: 2 }));
    mockPost.mockResolvedValue({ data: answer });
    mockGet.mockReturnValue(new Promise(() => undefined)); // the list is not back yet
    await remove(v);
    expect(sent(0)).toEqual({ url: `${URL_OF('client-a')}/remove`, body: { program_id: 'copy-1' }, key: expect.stringMatching(/.{16}/) });
    expect(words(v)).toEqual([HEAD, ...line, 'Starter', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', 'Remove']);
  });

  it.each<[Row, string]>([
    [{ removed: 1, kept: 0 }, "Push day is off Maya's plan."],
    [{ removed: 0, kept: 0 }, "Push day is off Maya's plan."],
    [{ removed: 0, kept: 1 }, 'Maya has already finished this one, so it stays.'],
  ])('a single workout, %j', async (answer, line) => {
    const v = await open(plan([program()], [single(1), single(2, { name: 'Push day' }), single(3)]));
    mockPost.mockResolvedValue({ data: answer });
    mockGet.mockResolvedValue({ data: plan([program()], [single(1), single(3)]) });
    await remove(v, 2);
    expect(sent(0).body).toEqual({ workout_ids: ['day-2'] });
    expect(words(v).filter((t) => /^Workout|day/.test(t) && !/workouts done|Thursday/.test(t) || t === line)).toEqual(['Workout 1', line, 'Workout 3']);
  });

  it.each<[Row, string]>([
    [{ removed: 12, kept: 0 }, "12 single workouts are off Maya's plan."],
    [{ removed: 10, kept: 0 }, "12 single workouts are off Maya's plan."], // two were taken off on another phone
    [{ removed: 10, kept: 2 }, "10 single workouts are off Maya's plan. Maya has already finished 2 others, so they stay."],
    [{ removed: 11, kept: 1 }, "11 single workouts are off Maya's plan. Maya has already finished 1 other, so it stays."],
    [{ removed: 0, kept: 12 }, 'Maya has already finished these, so they stay.'],
  ])('all twelve at once, %j', async (answer, line) => {
    const v = await open(plan([program()], singles(12)));
    mockPost.mockResolvedValue({ data: answer });
    mockGet.mockResolvedValue({ data: plan([program()]) });
    await fireEvent.press(v.getByText('Show all 12'));
    await fireEvent.press(v.getByText('Remove all 12'));
    await answerWith('Remove');
    expect(sent(0).body).toEqual({ workout_ids: singles(12).map((s) => s.id) });
    expect(words(v).slice(-2)).toEqual(['Remove', line]);
  });

  it('more than one request can take: the 200 that are shown, by name', async () => {
    const v = await open(plan([], singles(200), { single_workouts_total: 240 }));
    await fireEvent.press(v.getByText('Show 200 of 240'));
    expect(words(v).slice(-2)).toEqual(['Showing 200 of 240', 'Remove these 200']);
    await fireEvent.press(v.getByText('Remove these 200'));
    expect(question()[0]).toBe("Remove 200 single workouts from Maya's plan?");
    mockPost.mockResolvedValue({ data: { removed: 200, kept: 0 } });
    mockGet.mockReturnValue(new Promise(() => undefined));
    await answerWith('Remove');
    expect(sent(0).body.workout_ids).toHaveLength(200);
    expect(words(v)).toEqual([HEAD, "200 single workouts are off Maya's plan."]); // never "Nothing planned": forty are left
  });

  it('while it runs the button says Removing and every other one waits; two fast taps ask once and send once', async () => {
    const v = await open(plan([program(), program({ id: 'copy-2' })], singles(12)));
    let done: (r: unknown) => void = () => undefined;
    mockPost.mockReturnValue(new Promise((yes) => { done = yes; }));
    const first = removes(v)[0];
    await fireEvent.press(first); await fireEvent.press(first); await fireEvent.press(removes(v)[1]);
    expect(ask).toHaveBeenCalledTimes(1);
    const press = question()[2][1].onPress!;
    await act(async () => { press(); press(); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(removes(v).map((b) => [say(b as never), b.props.accessibilityState?.disabled])).toEqual([
      ['Removing', true], ...Array.from({ length: 6 }, () => ['Remove', true]),
    ]);
    await act(async () => { done({ data: { removed: 11, kept: 5 } }); });
    await settle();
    expect(removes(v).every((b) => !b.props.accessibilityState?.disabled)).toBe(true);
    await remove(v);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(sent(1).key).not.toBe(sent(0).key);
  });

  it('afterwards the list, the week of the file and the Programs lists are read again', async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
    mockGet.mockResolvedValue({ data: plan([program({ id: 'copy-9', name: 'New from another phone' })]) });
    await remove(v);
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(lists).toHaveBeenCalledWith({ queryKey: ['programs'] });
    expect(words(v)).toEqual([HEAD, "Strength Base is off Maya's plan. 11 workouts were taken away, 5 finished ones stay.",
      'New from another phone', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', 'Remove']);
  });

  it('an older read that comes in after the removal does not bring the row back', async () => {
    const v = await open(plan([program()]));
    let late: (r: unknown) => void = () => undefined;
    mockGet.mockReturnValueOnce(new Promise((yes) => { late = yes; })).mockReturnValue(new Promise(() => undefined));
    await v.rerender(page({ on: { reload: 1 } }));
    mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
    await remove(v);
    await act(async () => { late({ data: plan([program()]) }); });
    await settle();
    expect(words(v)).not.toContain('Strength Base');
  });

  it('the list does not come back after a removal: the line stays, what was read stays, and it says so', async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
    mockGet.mockRejectedValue(lost());
    await remove(v);
    expect(words(v)).toEqual([HEAD, 'The plan did not load.', 'Try again',
      "Strength Base is off Maya's plan. 11 workouts were taken away, 5 finished ones stay.", 'Workout 1', 'Thursday, December 24', 'Remove']);
  });
});

describe('a removal without an answer', () => {
  const NO_ANSWER = 'No answer from the server, so this may still be on the plan. Check your connection, then try again.';
  it.each<[string, Error, string | RegExp]>([
    ['lost signal', lost(), NO_ANSWER], ['a broken server', refused(500), /^Could not take this off the plan because of a problem on the server\./],
  ])('%s: Try again sends the same key and the same body, and tells the first numbers', async (_case, error, line) => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockRejectedValueOnce(error).mockResolvedValue({ data: { removed: 11, kept: 5 } });
    await remove(v);
    const all = words(v);
    expect(all.slice(0, 4)).toEqual([HEAD, 'Strength Base', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left']);
    expect(all[4]).toMatch(line);
    expect(all.slice(5)).toEqual(['Try again', 'Workout 1', 'Thursday, December 24', 'Remove']); // one way on, not two
    expect(ask).toHaveBeenCalledTimes(1);
    const again = v.getByRole('button', { name: 'Try again' });
    await act(async () => { void fireEvent.press(again); void fireEvent.press(again); });
    await settle();
    expect([ask.mock.calls.length, mockPost.mock.calls.length]).toEqual([1, 2]); // a second fast tap sends nothing
    expect(sent(1)).toEqual(sent(0));
    expect(words(v)).toContain("Strength Base is off Maya's plan. 11 workouts were taken away, 5 finished ones stay.");
  });

  it('the list of a retry is the one that was sent, also when the page has another one by then', async () => {
    const v = await open(plan([], singles(12)));
    await fireEvent.press(v.getByText('Show all 12'));
    await fireEvent.press(v.getByText('Remove all 12'));
    mockPost.mockRejectedValueOnce(lost()).mockResolvedValue({ data: { removed: 12, kept: 0 } });
    await answerWith('Remove');
    mockGet.mockResolvedValue({ data: plan([], [single(13), ...singles(12).reverse()]) });
    await v.rerender(page({ on: { reload: 1 } }));
    await settle();
    expect(words(v)[1]).toBe('Workout 13');
    await fireEvent.press(v.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(sent(0).body).toEqual({ workout_ids: singles(12).map((s) => s.id) });
    expect(sent(1)).toEqual(sent(0));
    expect(words(v)).toContain("12 single workouts are off Maya's plan.");
  });

  it('the row is gone when the list is read again: so is the failure', async () => {
    const v = await open(plan([program()]));
    mockPost.mockRejectedValue(lost());
    await remove(v);
    mockGet.mockResolvedValue({ data: plan([]) });
    await v.rerender(page({ on: { reload: 1 } }));
    await settle();
    expect(words(v)).toEqual([HEAD, 'Nothing planned right now.']);
  });

  it.each([403, 404])('a refusal, %s, as for a client who has another coach by now: it says so and offers no second try', async (status) => {
    const v = await open(plan([program()]));
    mockPost.mockRejectedValue(refused(status));
    await remove(v);
    expect(words(v)[4]).toMatch(/^Could not take this off the plan: /);
    expect(v.queryByText('Try again')).toBeNull();
    expect(removes(v)).toHaveLength(1);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('telemetry gets no name of a client or of a program', async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockRejectedValue(lost());
    await remove(v);
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockCapture.mock.calls)).not.toMatch(/Maya|Lopez|Strength|client-a|copy-1/);
  });
});

describe('another client', () => {
  it('the list of the first one never stands under the second one, neither what was drawn nor a late answer', async () => {
    const v = await open(plan([program()]));
    let late: (r: unknown) => void = () => undefined;
    mockGet.mockReturnValueOnce(new Promise((yes) => { late = yes; }));
    await v.rerender(page({ on: { reload: 1 } }));
    mockGet.mockReturnValue(new Promise(() => undefined));
    await v.rerender(page({ client: 'client-b', name: 'Noah Kim' }));
    expect(words(v)).toEqual(["Loading Noah's plan"]);
    await act(async () => { late({ data: plan([program()]) }); });
    await settle();
    expect(words(v)).toEqual(["Loading Noah's plan"]);
    expect(mockGet.mock.calls.at(-1)?.[0]).toBe(URL_OF('client-b'));
  });

  it('a removal that ends under the second one says nothing there, and the Programs lists still hear of it', async () => {
    const v = await open(plan([program()]));
    let done: (r: unknown) => void = () => undefined;
    mockPost.mockReturnValue(new Promise((yes) => { done = yes; }));
    await remove(v);
    mockGet.mockResolvedValue({ data: plan([program({ id: 'copy-b', name: 'Hypertrophy' })]) });
    await v.rerender(page({ client: 'client-b', name: 'Noah Kim' }));
    await settle();
    await act(async () => { done({ data: { removed: 11, kept: 5 } }); });
    await settle();
    expect(words(v)).toEqual(["On Noah's plan now", 'Hypertrophy', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', 'Remove']);
    expect(sent(0).url).toBe(`${URL_OF('client-a')}/remove`);
    expect(lists).toHaveBeenCalledWith({ queryKey: ['programs'] });
  });
});

describe('the answer is seen and heard', () => {
  /** The file's scroll view shows the window from 50 to 650; the line stands at `y` there and at 900 on the page. */
  const seenAt = async (y: number) => {
    const scrollTo = jest.fn();
    const file = { current: { measureInWindow: (cb: (...a: number[]) => void) => cb(0, 50, 390, 600), getInnerViewRef: () => ({}), scrollTo } as unknown as ScrollView };
    const view = View.prototype as unknown as Record<string, unknown>;
    jest.spyOn(view as never, 'measureInWindow' as never).mockImplementation(((cb: (...a: number[]) => void) => cb(0, y, 342, 44)) as never);
    jest.spyOn(view as never, 'measureLayout' as never).mockImplementation(((_in: unknown, cb: (...a: number[]) => void) => cb(0, 900, 342, 44)) as never);
    const v = await open(plan([program()]), { on: { page: file } });
    mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
    await remove(v);
    const line = v.getByTestId('client-plan-now-answer');
    const event = { nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 44 } } };
    await fireEvent(line, 'layout', event);
    await fireEvent(line, 'layout', event); // the phone tells of later changes of its place too
    return scrollTo.mock.calls.map(([to]) => to.y as number);
  };
  afterEach(() => { jest.restoreAllMocks(); });

  it('a line in sight leaves the page where it is; one that is not, over or under it, brings the page there once', async () => {
    expect(await seenAt(300)).toEqual([]);
    for (const y of [-400, 60, 640]) { // 60: under the tabs that stay at the top
      const moved = await seenAt(y);
      expect(moved).toHaveLength(1);
      const now = 50 + 900 - moved[0]; // where the line stands in the window after it
      expect(now).toBeGreaterThanOrEqual(50 + 60);
      expect(now + 44).toBeLessThanOrEqual(650);
    }
  });

  it('an iPhone reads the line and the failure out', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    const heard = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    ask.mockImplementation(() => undefined);
    const v = await open(plan([program()]));
    mockPost.mockRejectedValueOnce(lost()).mockResolvedValue({ data: { removed: 0, kept: 0 } });
    await remove(v);
    await fireEvent.press(v.getByRole('button', { name: 'Try again' }));
    await settle();
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    expect(heard.mock.calls.map(([t]) => t)).toEqual([expect.stringMatching(/^No answer/), "Strength Base is off Maya's plan."]);
  });
});

const LONG = `Strength Base for ${'very '.repeat(20)}`.slice(0, 116).concat('LONG');
it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].flatMap((fontScale) => ['Push', LONG].map((name) => [width, fontScale, name.length, name] as const))))(
  'on a phone %s wide with text at %s and a name of %s letters nothing is cut and a second button fits', async (width, fontScale, _n, name) => {
    const v = await open(plan([program({ name, missed: 2, from: 'former_coach' })], singles(12)));
    await fireEvent.press(v.getByText('Show all 12'));
    const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
    const texts = placed.filter(({ part }) => part.type === 'Text');
    const at = (word: string) => texts.find(({ part }) => say(part as never) === word)!;
    for (const { x, width: wide } of texts) { expect(x).toBeGreaterThanOrEqual(24); expect(x + wide).toBeLessThanOrEqual(width - 24 + 0.5); }
    const buttons = placed.filter(({ part }) => part.props.accessibilityRole === 'button' && /^Remove/.test(String(part.props.accessibilityLabel)));
    expect(buttons).toHaveLength(14);
    for (const b of buttons) { expect(b.height).toBeGreaterThanOrEqual(44); expect(b.x + b.width).toBeCloseTo(width - 24, 0); }
    const [first] = buttons;
    // The name has the whole width, the words stand over each other, and the button has a line of its own with room for its like.
    expect(at(name).width).toBeLessThanOrEqual(width - 48);
    expect(at('From a former coach').y + at('From a former coach').height).toBeLessThanOrEqual(first.y);
    expect(first.y + first.height).toBeLessThanOrEqual(at('Workout 1').y);
    expect(first.width * 2 + 8).toBeLessThanOrEqual(width - 48);
  });

