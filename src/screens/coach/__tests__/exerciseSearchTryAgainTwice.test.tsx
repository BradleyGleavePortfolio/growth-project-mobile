/**
 * LS-1103-1 B1 (red at b76355c3): two quick taps on "Try again" must not save the workout.
 *
 * The first tap swaps the 126 pt notice for a 24 pt searching line, so "Create plan" (or "Save changes")
 * moves up to where "Try again" was. The second tap of the same thumb lands on it: the plan is saved as it
 * stands and the builder closes.
 *
 * Jest draws no layout, so this adds up the heights in the real styles, from the search box down. The second
 * tap is sent to whatever is drawn at the first tap's place. A fix may hold the space or ignore the tap.
 *
 * FIX-1103-1 adds: h, nothing below the search box moves while Try again runs; e, what ends that; t, five quick
 * taps are one Try again and never a save or an added exercise, whenever the answer lands; s, a later tap still does
 * what it says.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const mockSearch = jest.fn();
const mockCreatePlan = jest.fn();
const mockUpdatePlan = jest.fn();
const mockRoute: { params: { planId?: string } } = { params: {} };
const mockSavedPlan = {
  id: 'plan-1', coach_id: 'coach-1', name: 'Push day A', type: 'strength', duration_estimate_minutes: 45, exercises: [],
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', archived_at: null,
};
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    search: (...args: unknown[]) => mockSearch(...args),
    getById: jest.fn().mockRejectedValue(new Error('no catalog in this test')),
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({
  ...jest.requireActual('../../../api/aiBuilderApi'),
  aiBuilderApi: { getStatus: jest.fn().mockResolvedValue({ state: 'off' }), propose: jest.fn(), apply: jest.fn(), discard: jest.fn() },
}));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  usePreventRemove: jest.fn(),
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: mockRoute.params }),
  useNavigation: () => ({
    goBack: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    addListener: jest.fn(() => jest.fn()),
    setOptions: jest.fn(),
    canGoBack: () => true,
  }),
}));
jest.mock('../../../hooks/useWorkoutBuilder', () => {
  const idle = () => ({ mutateAsync: jest.fn(), isPending: false });
  return {
    __esModule: true,
    useWorkoutPlan: (planId?: string) => ({ data: planId ? mockSavedPlan : undefined, refetch: jest.fn().mockResolvedValue({}) }),
    useCreateWorkoutPlan: () => ({ mutateAsync: (...args: unknown[]) => mockCreatePlan(...args), isPending: false }),
    useUpdateWorkoutPlan: () => ({ mutateAsync: (...args: unknown[]) => mockUpdatePlan(...args), isPending: false }),
    useSetWorkoutExercises: idle,
    useAssignWorkoutPlan: idle,
  };
});

type Node = { type: string; props: { style?: unknown }; parent: Node | null; children: (Node | string)[] };
const num = (value: unknown) => (typeof value === 'number' ? value : 0);
const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const inner = (node: Node) => node.children.filter((child): child is Node => typeof child !== 'string');
const edge = (s: Record<string, unknown>, kind: 'margin' | 'padding', side: 'Top' | 'Bottom') =>
  num(s[`${kind}${side}`] ?? s[`${kind}Vertical`] ?? s[kind]);

/** The phone's text size: 1.3 is large text. */
let textScale = 1;

/** The height a node takes in a column, its margins included. One line per Text: both sentences fit one line at 390. */
function heightOf(node: Node): number {
  const s = styleOf(node);
  if (s.position === 'absolute') return 0; // drawn over its neighbours, takes no room
  const kids = inner(node).map(heightOf);
  let body = 0;
  if (node.type === 'Text') body = (num(s.lineHeight) || num(s.fontSize) * 1.25) * textScale;
  else if (node.type === 'ActivityIndicator') body = 20;
  else if (kids.length) body = s.flexDirection === 'row' ? Math.max(...kids) : kids.reduce((a, b) => a + b, 0);
  const box = Math.max(body + edge(s, 'padding', 'Top') + edge(s, 'padding', 'Bottom'), num(s.minHeight), num(s.height));
  return box + edge(s, 'margin', 'Top') + edge(s, 'margin', 'Bottom');
}

/** Where a node's box starts and ends, measured from the bottom of the search box. */
function bandBelowBox(target: Node, box: Node): [number, number] {
  const above = new Set<Node>();
  for (let n: Node | null = box; n; n = n.parent) above.add(n);
  let top = 0;
  let node = target;
  while (node.parent && !above.has(node.parent)) {
    const siblings = inner(node.parent);
    const before = styleOf(node.parent).flexDirection === 'row' ? [] : siblings.slice(0, siblings.indexOf(node));
    top += edge(styleOf(node), 'margin', 'Top') + before.map(heightOf).reduce((a, b) => a + b, 0) + edge(styleOf(node.parent), 'padding', 'Top');
    node = node.parent;
  }
  const column = inner(node.parent as Node);
  const from = column.findIndex((child) => above.has(child));
  top += edge(styleOf(node), 'margin', 'Top') + column.slice(from + 1, column.indexOf(node)).map(heightOf).reduce((a, b) => a + b, 0);
  const s = styleOf(target);
  return [top, top + heightOf(target) - edge(s, 'margin', 'Top') - edge(s, 'margin', 'Bottom')];
}

const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let client: QueryClient;
beforeEach(() => {
  jest.useFakeTimers();
  mockSearch.mockReset();
  mockCreatePlan.mockReset().mockResolvedValue({ id: 'plan-1' });
  mockUpdatePlan.mockReset().mockResolvedValue({ id: 'plan-1' });
  mockRoute.params = {};
  textScale = 1;
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

it('B1 a second tap where Try again was does not save the workout', async () => {
  mockSearch.mockRejectedValueOnce({ response: { status: 403, data: {} } });
  mockSearch.mockReturnValue(new Promise(() => undefined)); // the search Try again sends is still running
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}>
        <CoachWorkoutBuilderScreen />
      </QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await wait(10);
  await act(async () => { await fireEvent.changeText(view.getByPlaceholderText('e.g. Push day A'), 'Upper body, day 1'); });
  await act(async () => { await fireEvent.changeText(view.getByLabelText('Search exercise catalog'), 'bench press'); });
  await wait(400);
  await wait(1);
  const band = (id: string) =>
    bandBelowBox(view.getByTestId(id) as unknown as Node, view.getByLabelText('Search exercise catalog') as unknown as Node);

  const [top, bottom] = band('exercise-search-error-retry');
  const thumb = (top + bottom) / 2;
  await act(async () => { await fireEvent.press(view.getByLabelText('Try again')); });
  await wait(150);
  expect(mockSearch).toHaveBeenCalledTimes(2);

  const [saveTop, saveBottom] = band('builder-save');
  if (thumb >= saveTop && thumb <= saveBottom) {
    await act(async () => { await fireEvent.press(view.getByTestId('builder-save')); });
    await wait(10);
  }
  expect(mockCreatePlan).not.toHaveBeenCalled();
});

const RETRY = 'exercise-search-error-retry';
const SEARCHING = 'Searching exercises\u2026';
const FAILED = 'Exercises did not load.';
const refused = (status: number) => ({ response: { status, data: {} } });
const NO_MATCH = { data: { items: [] as { id: string; name: string }[], nextCursor: null, total: 0 } };
const THREE_ROWS = { data: { items: ['Front squat', 'Back squat', 'Goblet squat'].map((name) => ({ id: name, name })), nextCursor: null, total: 3 } };

/** Every search from here on is answered after `ms`: a number is a refusal with that status. */
function answerAfter(ms: number, answer: number | typeof NO_MATCH) {
  mockSearch.mockImplementation(() => new Promise((resolve, reject) => {
    setTimeout(() => (typeof answer === 'number' ? reject(refused(answer)) : resolve(answer)), ms);
  }));
}

/** The builder, ready to be saved, with "squat" typed and its search refused. */
async function openWithFailedSearch(plan: 'a new plan' | 'a saved plan' = 'a new plan') {
  if (plan === 'a saved plan') mockRoute.params = { planId: 'plan-1' };
  mockSearch.mockRejectedValueOnce(refused(403));
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}>
        <CoachWorkoutBuilderScreen />
      </QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await wait(10);
  if (plan === 'a new plan') await fireEvent.changeText(view.getByPlaceholderText('e.g. Push day A'), 'Upper body, day 1');
  const box = view.getByLabelText('Search exercise catalog');
  const type = (text: string) => fireEvent.changeText(box, text);
  // A finger also reaches a covered button, but on an iPhone not one inside a view with opacity 0.
  const button = (id: string) => {
    const found = view.queryByTestId(id, { includeHiddenElements: true });
    for (let n = found as unknown as Node | null; n; n = n.parent) if (styleOf(n).opacity === 0) return null;
    return found;
  };
  const band = (id: string) => bandBelowBox(button(id) as unknown as Node, box as unknown as Node);
  const saveTop = () => band('builder-save')[0];
  const rows = () => view.queryAllByRole('button').filter((node) => THREE_ROWS.data.items.some(({ name }) => within(node).queryByText(name)));
  const covers = (node: unknown, y: number) => {
    const [from, to] = bandBelowBox(node as Node, box as unknown as Node);
    return from <= y && y <= to;
  };
  /** A tap at this height below the search box presses whatever button is there now. */
  const tapAt = async (y: number) => {
    const hit = [button(RETRY), ...rows(), button('builder-save')].find((node) => node && covers(node, y));
    if (hit) await fireEvent.press(hit);
  };
  const emptyTop = saveTop();
  await type('squat');
  const searchingTop = saveTop();
  await wait(400);
  await wait(1);
  expect(view.getByText(FAILED)).toBeTruthy();
  const [top, bottom] = band(RETRY);
  mockSearch.mockClear();
  return { ...view, type, tapAt, saveTop, emptyTop, searchingTop, thumb: (top + bottom) / 2 };
}
const saves = () => mockCreatePlan.mock.calls.length + mockUpdatePlan.mock.calls.length;

describe('h nothing below the search box moves from a tap on Try again until its answer is drawn', () => {
  it.each([
    ['a new plan', 1],
    ['a saved plan', 1],
    ['a new plan', 1.3],
  ] as const)('h1 %s, text size %s: the save button keeps its place through both tries of a 500', async (plan, scale) => {
    textScale = scale;
    const view = await openWithFailedSearch(plan);
    const place = view.saveTop();
    answerAfter(100, 500);
    await view.tapAt(view.thumb);
    for (const ms of [1, 49, 100, 500, 450]) { // the first try, its answer, the second between them, the second try
      await wait(ms);
      expect(view.getByText(SEARCHING)).toBeTruthy();
      expect(view.queryByText(FAILED)).toBeNull();
      expect(view.saveTop()).toBe(place);
    }
    await wait(200);
    expect(mockSearch).toHaveBeenCalledTimes(2);
    expect(view.getByText(FAILED)).toBeTruthy();
    expect(view.saveTop()).toBe(place);
  });
});

describe('e the place is held for that one search only', () => {
  it('e1 it ends when the text changes, and does not come back with the old text', async () => {
    const view = await openWithFailedSearch();
    answerAfter(60_000, NO_MATCH);
    await view.tapAt(view.thumb);
    await wait(10);
    await view.type('squat j');
    expect(view.saveTop()).toBe(view.searchingTop);
    await view.type('squat');
    expect(view.getByText(SEARCHING)).toBeTruthy();
    expect(view.saveTop()).toBe(view.searchingTop);
  });

  it('e2 it ends when the box is cleared', async () => {
    const view = await openWithFailedSearch();
    answerAfter(60_000, NO_MATCH);
    await view.tapAt(view.thumb);
    await wait(10);
    await view.type('');
    expect(view.saveTop()).toBe(view.emptyTop);
  });

  it('e3 it ends with the answer, and a later read of the same text holds nothing', async () => {
    const view = await openWithFailedSearch();
    answerAfter(100, NO_MATCH);
    await view.tapAt(view.thumb);
    await wait(150);
    expect(view.getByText(/No exercise matches/)).toBeTruthy();
    expect(view.saveTop()).toBe(view.searchingTop); // one line of words, as the searching line is
    await act(async () => { void client.invalidateQueries({ queryKey: ['exercises', 'search'] }); });
    await wait(10);
    expect(view.getByText(SEARCHING)).toBeTruthy();
    expect(view.saveTop()).toBe(view.searchingTop);
  });
});

describe('t five quick taps where Try again is are one Try again and never a save', () => {
  const answers: [string, number, number | typeof NO_MATCH, number][] = [
    ['a refusal after the last tap', 2_000, 403, 1],
    ['a refusal at once', 100, 403, 1],
    ['a 500 at once, twice', 100, 500, 2],
    ['no match at once', 100, NO_MATCH, 1],
    ['no match after 550 ms', 550, NO_MATCH, 1],
    ['three rows at once', 100, THREE_ROWS, 1],
  ];
  const cases = (['a new plan', 'a saved plan'] as const).flatMap((plan) => [50, 150, 300].flatMap((gap) =>
    answers.map(([name, ms, answer, searches]) => ({ plan, gap, name, ms, answer, searches }))));
  it.each(cases)('t1 $plan, $gap ms apart, $name: $searches more and no save', async ({ plan, gap, ms, answer, searches }) => {
    const view = await openWithFailedSearch(plan);
    answerAfter(ms, answer);
    for (let tap = 1; tap <= 5; tap += 1) {
      await view.tapAt(view.thumb);
      await wait(gap);
    }
    await wait(20_000);
    expect(saves()).toBe(0);
    expect(view.queryAllByTestId(/^row-\d+-header$/)).toHaveLength(0);
    expect(mockSearch).toHaveBeenCalledTimes(searches);
  });
});

describe('s a tap that is not one of those quick taps does what it says', () => {
  it.each([['a new plan'], ['a saved plan']] as const)('s1 %s: the save button saves half a second after the last of them', async (plan) => {
    const view = await openWithFailedSearch(plan);
    answerAfter(100, NO_MATCH);
    await view.tapAt(view.thumb);
    await wait(150);
    await view.tapAt(view.saveTop());
    const early = saves();
    await wait(500);
    await view.tapAt(view.saveTop());
    await wait(10);
    expect(saves()).toBe(early + 1);
  });

  it('s2 a row adds its exercise half a second after the last of them', async () => {
    const view = await openWithFailedSearch();
    answerAfter(100, THREE_ROWS);
    await view.tapAt(view.thumb);
    await wait(500);
    await view.tapAt(view.thumb);
    expect(view.getAllByTestId(/^row-\d+-header$/)).toHaveLength(1);
  });

  it('s3 Try again searches again half a second after the last of them', async () => {
    const view = await openWithFailedSearch();
    answerAfter(100, 403);
    await view.tapAt(view.thumb);
    await wait(500);
    await view.tapAt(view.thumb);
    await wait(500);
    expect(mockSearch).toHaveBeenCalledTimes(2);
    expect(saves()).toBe(0);
  });

  it('s4 a slower second tap while it still searches sends nothing more, and counts as a tap on Try again', async () => {
    const view = await openWithFailedSearch();
    answerAfter(900, NO_MATCH);
    await view.tapAt(view.thumb);
    await wait(700);
    await view.tapAt(view.thumb);
    await wait(300);
    expect(view.getByText(/No exercise matches/)).toBeTruthy();
    await view.tapAt(view.thumb); // the save button is here now
    await wait(5_000);
    expect(saves()).toBe(0);
    expect(mockSearch).toHaveBeenCalledTimes(1);
  });

  it('s5 the save button saves at once when Try again was never tapped', async () => {
    const view = await openWithFailedSearch();
    await view.tapAt(view.saveTop());
    await wait(10);
    expect(saves()).toBe(1);
  });
});
