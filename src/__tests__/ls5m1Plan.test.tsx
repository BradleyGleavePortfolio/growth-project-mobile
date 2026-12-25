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


/** LS lens, SMALL-TRUTHS-5-M: how long a line about the plan stands. */
describe('LS lens: the line about the plan', () => {
  const OFF = "Strength Base is off Maya's plan.";
  const NEW = program({ id: 'copy-9', first_on: '2026-12-28', last_on: '2027-02-21', done: 0, left: 16 });
  const lines = (v: Opened) => words(v).filter((w) => /off Maya's plan/.test(w));
  it('P1: the coach comes back while the removal runs, twice, and its list is asked for by the older page: the line stands once and goes at the next way back', async () => {
    const v = await open(plan([program()], singles(1)));
    const gone = later();
    mockPost.mockReturnValue(gone.answer);
    await remove(v);
    await again(v, { on: { reload: 1 } });
    await again(v, { on: { reload: 2 } });
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await gone.give({ removed: 0, kept: 0 });
    expect(lines(v)).toEqual([OFF]);
    mockGet.mockResolvedValue({ data: plan([NEW], singles(1)) });
    await again(v, { on: { reload: 3 } });
    expect(lines(v)).toEqual([]);
    expect(words(v)).toContain('Dec 28 to Feb 21');
  });
  it('P2: two removals with a way back between them: each line stands for its own time', async () => {
    const v = await open(plan([program()], singles(2)));
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], singles(2)) });
    await remove(v);
    expect(lines(v)).toEqual([OFF]);
    await again(v, { on: { reload: 1 } });
    expect(lines(v)).toEqual([]);
    mockGet.mockResolvedValue({ data: plan([], [single(2)]) });
    await remove(v);
    expect(lines(v)).toEqual(["Workout 1 is off Maya's plan."]);
    await again(v, { on: { reload: 2 } });
    expect(lines(v)).toEqual([]);
  });
  it('P3: an answer of the list from before the removal that comes in late does not bring the program back, nor take the line', async () => {
    const v = await open(plan([program()], singles(1)));
    const old = later();
    mockGet.mockReturnValue(old.answer);
    await again(v, { on: { reload: 1 } });
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await remove(v);
    await old.give(plan([program()], singles(1)));
    expect(lines(v)).toEqual([OFF]);
    expect(words(v)).not.toContain('Strength Base');
  });
  it('P4: the first list never came, "Try again" brings it; a removal then says so', async () => {
    const v = await open(lost());
    mockGet.mockRejectedValue(lost());
    await again(v, { on: { reload: 1 } });
    mockGet.mockResolvedValue({ data: plan([program()]) });
    await tap(v, 'Try again');
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([]) });
    await remove(v);
    expect(lines(v)).toEqual([OFF]);
  });
  it('P5: the program is given again by another coach of the team while the line stands, and the list is read again by another removal', async () => {
    const v = await open(plan([program()], singles(1)));
    mockPost.mockResolvedValue({ data: { removed: 0, kept: 0 } });
    mockGet.mockResolvedValue({ data: plan([], singles(1)) });
    await remove(v);
    mockGet.mockResolvedValue({ data: plan([NEW]) });
    await remove(v);
    expect(lines(v)).toEqual(["Workout 1 is off Maya's plan."]);
    expect(words(v)).toContain('Strength Base');
  });
});
