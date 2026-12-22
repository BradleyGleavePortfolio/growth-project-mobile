/**
 * LS-1103-1 B1 (red at b76355c3): two quick taps on "Try again" must not save the workout.
 *
 * The first tap swaps the 126 pt notice for a 24 pt searching line, so "Create plan" (or "Save changes")
 * moves up to where "Try again" was. The second tap of the same thumb lands on it: the plan is saved as it
 * stands and the builder closes.
 *
 * Jest draws no layout, so this adds up the heights in the real styles, from the search box down. The second
 * tap is sent to whatever is drawn at the first tap's place. A fix may hold the space or ignore the tap.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const mockSearch = jest.fn();
const mockCreatePlan = jest.fn();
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
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: {} }),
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
    useWorkoutPlan: () => ({ data: undefined, refetch: jest.fn().mockResolvedValue({}) }),
    useCreateWorkoutPlan: () => ({ mutateAsync: (...args: unknown[]) => mockCreatePlan(...args), isPending: false }),
    useUpdateWorkoutPlan: idle,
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

/** The height a node takes in a column, its margins included. One line per Text: both sentences fit one line at 390. */
function heightOf(node: Node): number {
  const s = styleOf(node);
  const kids = inner(node).map(heightOf);
  let body = 0;
  if (node.type === 'Text') body = num(s.lineHeight) || num(s.fontSize) * 1.25;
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
