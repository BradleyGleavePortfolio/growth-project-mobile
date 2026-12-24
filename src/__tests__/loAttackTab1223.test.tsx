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
const OFFLINE = expect.stringMatching(/^Strength Base is off Maya's plan\./);
it('A1 the same program is given again: the old line does not stand beside its new row', async () => {
  const v = await open(plan([program()]));
  mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
  mockGet.mockResolvedValue({ data: plan([]) });
  await remove(v);
  expect(words(v)).toContainEqual(OFFLINE);
  mockGet.mockResolvedValue({ data: plan([program({ id: 'copy-9', first_on: '2027-01-04', last_on: '2027-02-28', done: 0, left: 16 })]) });
  await again(v);
  expect(words(v)).toContain('Strength Base');
  expect(words(v)).not.toContainEqual(OFFLINE);
});
it('A2 two runs of one program: the second run stays under its own Remove, the line has its numbers', async () => {
  const v = await open(plan([program(), program({ id: 'copy-2', first_on: '2027-02-01', last_on: '2027-03-28', done: 0, left: 16 })]));
  mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
  mockGet.mockReturnValue(never());
  await remove(v, 'Remove', 1);
  expect(sent()[0].body).toEqual({ program_id: 'copy-2' });
  expect(words(v)).toEqual([HEAD, 'Strength Base', 'Dec 1 to Jan 25', '5 of 16 workouts done, 11 left', 'Remove', OFFLINE]);
});
it('A3 lost signal on one row, then another row goes: the first one can still be taken off', async () => {
  const v = await open(plan([program(), program({ id: 'copy-2', name: 'Winter Cut' })]));
  mockPost.mockRejectedValueOnce(lost()).mockResolvedValue({ data: { removed: 0, kept: 5 } });
  mockGet.mockResolvedValue({ data: plan([program()]) });
  await remove(v);
  expect(v.getAllByRole('button', { name: 'Remove' })).toHaveLength(1);
  await remove(v);
  expect(sent()[1].body).toEqual({ program_id: 'copy-2' });
  await remove(v);
  expect(sent()[2].body).toEqual({ program_id: 'copy-1' });
  expect(words(v)).toContain("Strength Base is off Maya's plan.");
});
it('A4 the list is read again under an open question: the yes still takes what was asked', async () => {
  const v = await open(plan([], singles(12)));
  await tap(v, 'Show all 12');
  await tap(v, 'Remove all 12');
  mockGet.mockResolvedValue({ data: plan([], [single(20), ...singles(12)]) });
  await again(v);
  mockPost.mockResolvedValue({ data: { removed: 12, kept: 0 } });
  await answer('Remove');
  expect(sent()[0].body).toEqual({ workout_ids: ids(12) });
});
it('A5 the coach loses the client between the removal and the new list: no part, no name of a program', async () => {
  const v = await open(plan([program()], singles(2)));
  mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
  mockGet.mockRejectedValue(refused(403));
  await remove(v);
  expect(v.queryByTestId('client-plan-now')).toBeNull();
});
it('A6 Keep, then Remove again on the same row: a new question, one request', async () => {
  const v = await open(plan([program()]));
  await tap(v, 'Remove'); await answer('Keep');
  await tap(v, 'Remove'); await tap(v, 'Remove');
  expect(ask).toHaveBeenCalledTimes(2);
  mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
  await answer('Remove');
  expect(mockPost).toHaveBeenCalledTimes(1);
});
it('A7 the order of the server is kept, ahead first and then the days gone by', async () => {
  const v = await open(plan([program({ id: 'z', name: 'Zed' }), program({ id: 'a', name: 'Alpha' })], [single(3, { planned_on: '2026-12-26' }), single(1, { planned_on: '2026-12-22' }), single(2, { planned_on: '2026-12-20' })]));
  expect(words(v).filter((w) => /^(Zed|Alpha|Workout \d)$/.test(w))).toEqual(['Zed', 'Alpha', 'Workout 3', 'Workout 1', 'Workout 2']);
});
it('A8 a refusal offers support only where it can be opened, and 429 a second try with the same key', async () => {
  const v = await open(plan([program()]));
  mockPost.mockRejectedValueOnce(refused(429)).mockResolvedValue({ data: { removed: 11, kept: 5 } });
  await remove(v);
  expect(v.queryByText('Contact support')).toBeNull();
  await tap(v, 'Try again');
  expect(sent()[1]).toEqual(sent()[0]);
});
it('A9 refused after it was shown, then a server fault: the old list does not come back', async () => {
  const v = await open(plan([program()]));
  mockGet.mockRejectedValue(refused(403));
  await again(v);
  expect(v.queryByTestId('client-plan-now')).toBeNull();
  mockGet.mockRejectedValue(refused(500));
  await again(v, { on: { reload: 2 } });
  expect(words(v)).toEqual(['The plan did not load.', 'Try again']);
});
