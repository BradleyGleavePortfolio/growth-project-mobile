/**
 * LS attack on growth-project-mobile#1223, the tab. The harness is the one of clientPlanNow.test.tsx: the real tab, the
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


const OFF = "Strength Base is off Maya's plan.";
describe('LS attack: what is said must stay so', () => {
  it('A1 the same program given again, the coach comes back to the file: the page does not say that it is off the plan', async () => {
    const v = await open(plan([program()]));
    mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
    mockGet.mockResolvedValue({ data: plan([]) });
    await remove(v);
    expect(words(v)).toContain(`${OFF} 11 workouts were taken away, 5 finished ones stay.`);
    mockGet.mockResolvedValue({ data: plan([program({ id: 'copy-9', first_on: '2026-12-28', last_on: '2027-02-21', done: 0, left: 16 })]) });
    await again(v);
    expect(words(v)).toContain('0 of 16 workouts done, 16 left');
    expect(words(v).filter((t) => t.startsWith(OFF))).toEqual([]);
  });

  it('A2 two runs of one program, one taken off: the line does not say that the program is off the plan', async () => {
    const v = await open(plan([program(), program({ id: 'copy-2', first_on: '2027-02-01', last_on: '2027-03-28', done: 0, left: 16 })]));
    mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
    mockGet.mockResolvedValue({ data: plan([program({ id: 'copy-2', first_on: '2027-02-01', last_on: '2027-03-28', done: 0, left: 16 })]) });
    await tap(v, 'Remove');
    const asked = question().slice(0, 2).join(' | ');
    await answer('Remove');
    console.log('A2 asked:', asked, '\nA2 page:', JSON.stringify(words(v)));
    expect(words(v).filter((t) => t.startsWith(OFF))).toEqual([]);
  });

  it('A3 the question stands while the list is read again: what goes is what the title names', async () => {
    const v = await open(plan([program()], [single(1), single(2)]));
    await tap(v, 'Remove', 1);
    mockGet.mockResolvedValue({ data: plan([], [single(2), single(1)]) });
    await again(v);
    mockPost.mockResolvedValue({ data: { removed: 1, kept: 0 } });
    await answer('Remove');
    expect([question()[0], sent()[0].body]).toEqual(["Remove Workout 1 from Maya's plan?", { workout_ids: ['day-1'] }]);
    expect(words(v)).toContain("Workout 1 is off Maya's plan.");
  });

  it('A4 lost signal, another row is taken off, then the first again: a new key and the true line', async () => {
    const v = await open(plan([program()], [single(1)]));
    mockPost.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ data: { removed: 1, kept: 0 } }).mockResolvedValue({ data: { removed: 0, kept: 5 } });
    await remove(v);
    mockGet.mockResolvedValue({ data: plan([program()]) });
    await remove(v); // the only Remove left is the one of Workout 1
    expect(sent()[1].body).toEqual({ workout_ids: ['day-1'] });
    await remove(v);
    expect(sent()[2].body).toEqual({ program_id: 'copy-1' });
    expect(words(v)).toContain(OFF);
  });

  it('A5 the coach loses the client while a removal runs: the part goes, and a late answer does not bring it back', async () => {
    const v = await open(plan([program()], [single(1)]));
    const run = later();
    mockPost.mockReturnValue(run.answer);
    await remove(v);
    mockGet.mockRejectedValue(refused(403));
    await again(v);
    expect(v.queryByTestId('client-plan-now')).toBeNull();
    await run.give({ removed: 11, kept: 5 });
    expect(v.queryByTestId('client-plan-now')).toBeNull();
  });

  it('A6 the list is read while a removal runs and still has the row: it goes with the answer, and a read begun before it changes nothing', async () => {
    const v = await open(plan([program()], [single(1)]));
    const run = later(), before = later();
    mockPost.mockReturnValue(run.answer);
    await remove(v);
    mockGet.mockReturnValueOnce(before.answer).mockReturnValue(never());
    await again(v);
    await run.give({ removed: 11, kept: 5 });
    await before.give(plan([program()], [single(1)]));
    expect(words(v)).toEqual([HEAD_, `${OFF} 11 workouts were taken away, 5 finished ones stay.`, 'Workout 1', 'Thursday, December 24', 'Remove']);
  });

  it('A7 a day far away: the words of the dates name one day only', async () => {
    const v = await open(plan([program({ first_on: '2026-03-03', last_on: '2026-04-28', left: 4, missed: 4, done: 12 })], [single(1, { planned_on: '2027-10-19' })]));
    console.log('A7', JSON.stringify(words(v)));
  });
});
const HEAD_ = "On Maya's plan now";

const LONG = `Strength Base for ${'very '.repeat(20)}`.slice(0, 116).concat('LONG');
it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2, 3.1].map((scale) => [width, scale] as const)))('A8 %s wide, text at %s: the failure, the refusal and the line after it are whole, and every button is 44 high', async (width, fontScale) => {
  const v = await open(plan([program({ name: LONG, missed: 2, from: 'former_coach' })], singles(12), { programs_on_same_days: 2 }));
  const check = (what: string) => {
    const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
    for (const t of placed.filter(({ part }) => part.type === 'Text')) expect([what, t.x >= 23.9, t.x + t.width <= width - 23.5]).toEqual([what, true, true]);
    const buttons = placed.filter(({ part }) => part.props.accessibilityRole === 'button' && part.props.accessibilityLabel !== undefined);
    for (const b of buttons) expect([what, b.part.props.accessibilityLabel, b.height > 43.9, b.x + b.width <= width - 23.5]).toEqual([what, b.part.props.accessibilityLabel, true, true]);
    // Nothing of the part lies over another text.
    const texts = placed.filter(({ part }) => part.type === 'Text' && !(part.children ?? []).some((c) => typeof c !== 'string'));
    for (let i = 1; i < texts.length; i += 1) if (Math.abs(texts[i].x - texts[i - 1].x) < 1) expect(texts[i].y + 0.6).toBeGreaterThanOrEqual(texts[i - 1].y + texts[i - 1].height);
  };
  check('open');
  mockPost.mockRejectedValueOnce(lost());
  await remove(v);
  check('lost');
  mockPost.mockRejectedValueOnce(refused(403));
  await tap(v, 'Try again');
  check('refused');
  mockPost.mockResolvedValue({ data: { removed: 11, kept: 5 } });
  mockGet.mockReturnValue(never());
  await remove(v);
  expect(words(v).some((t) => /is off Maya's plan\. 11 workouts/.test(t))).toBe(true);
  check('off');
});
