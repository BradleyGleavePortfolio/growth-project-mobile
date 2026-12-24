/**
 * EXERCISE-SEARCH-M: the coach's exercise search in the workout builder.
 *
 * The exercise service allows a few hundred searches a month, so a search is
 * sent once typing has paused, never on every letter. A search that fails says
 * so and offers Try again; it used to leave an empty space.
 *
 * The real screen, the real hook and React Query with the app's own defaults
 * run here. Only the network and the screen's other data are stand-ins.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const mockSearch = jest.fn();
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
    useCreateWorkoutPlan: idle,
    useUpdateWorkoutPlan: idle,
    useSetWorkoutExercises: idle,
    useAssignWorkoutPlan: idle,
  };
});

const PAUSE_MS = 400;
const SEARCHING = 'Searching exercises…';
const FAILED = 'Exercises did not load.';

const found = (...names: string[]) => ({
  data: {
    items: names.map((name) => ({
      id: name, name, bodyPart: '', equipment: '', target: '', secondaryMuscles: [], instructions: [], gifUrl: '',
    })),
    nextCursor: null,
    total: names.length,
  },
});
const refused = (status: number, code?: string) => ({ response: { status, data: code ? { code } : {} } });

/** An answer the case lands by hand. */
function held() {
  let give!: (value: unknown) => void;
  const promise = new Promise((resolve) => { give = resolve; });
  return { promise, give };
}

let client: QueryClient;
beforeEach(() => {
  jest.useFakeTimers();
  mockSearch.mockReset();
  mockSearch.mockImplementation(({ q }: { q: string }) => Promise.resolve(found(`${q} row`)));
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** Lets an answer that has landed reach the screen (React Query tells its readers on the next tick). */
const land = () => wait(1);

async function openBuilder() {
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}>
        <CoachWorkoutBuilderScreen />
      </QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await wait(10);
  const type = (text: string) =>
    act(async () => { await fireEvent.changeText(view.getByLabelText('Search exercise catalog'), text); });
  return { ...view, type };
}

const asked = () => mockSearch.mock.calls.map(([params]) => params);

describe('EXERCISE-SEARCH-M: a search is sent once typing has paused', () => {
  it('p1 ten letters typed quickly make one search, 400 ms after the last letter', async () => {
    const view = await openBuilder();
    const text = 'bench pres';
    for (let end = 1; end <= text.length; end += 1) {
      await view.type(text.slice(0, end));
      await wait(60);
    }
    await wait(PAUSE_MS - 60 - 1);
    expect(asked()).toEqual([]);
    await wait(1);
    expect(asked()).toEqual([{ q: 'bench pres', limit: 8 }]);
    await wait(5_000);
    expect(asked()).toHaveLength(1);
    expect(view.getByText('bench pres row')).toBeTruthy();
  });

  it('p2 each pause makes one search', async () => {
    const view = await openBuilder();
    await view.type('be');
    expect(asked()).toEqual([]);
    await wait(PAUSE_MS);
    expect(asked()).toEqual([{ q: 'be', limit: 8 }]);
    await view.type('ben');
    await view.type('bench');
    expect(asked()).toHaveLength(1);
    await wait(PAUSE_MS);
    expect(asked()).toEqual([{ q: 'be', limit: 8 }, { q: 'bench', limit: 8 }]);
  });

  it('p3 the trimmed text is sent, and a space typed after it sends nothing more', async () => {
    const view = await openBuilder();
    await view.type('  be');
    expect(asked()).toEqual([]);
    await wait(PAUSE_MS);
    await view.type('  be ');
    expect(view.getByText('be row')).toBeTruthy();
    await wait(PAUSE_MS);
    expect(asked()).toEqual([{ q: 'be', limit: 8 }]);
  });

  it('p4 one letter, with or without spaces, is never sent', async () => {
    const view = await openBuilder();
    await view.type('b');
    await wait(PAUSE_MS);
    await view.type(' b ');
    await wait(PAUSE_MS);
    expect(asked()).toEqual([]);
    expect(view.queryByText(SEARCHING)).toBeNull();
  });

  it('p5 text cleared before the pause ends is never sent', async () => {
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS - 1);
    await view.type('');
    await wait(5_000);
    expect(asked()).toEqual([]);
  });

  it('p6 clearing the box clears the list at once', async () => {
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await land();
    expect(view.getByText('squat row')).toBeTruthy();
    await view.type('');
    expect(view.queryByText('squat row')).toBeNull();
    expect(view.queryByText(SEARCHING)).toBeNull();
  });

  it('p7 the searching line shows from the second letter, through the pause and the search', async () => {
    const answer = held();
    mockSearch.mockReturnValue(answer.promise);
    const view = await openBuilder();
    await view.type('sq');
    expect(asked()).toEqual([]);
    expect(view.getByText(SEARCHING)).toBeTruthy();
    await wait(PAUSE_MS);
    expect(asked()).toHaveLength(1);
    expect(view.getByText(SEARCHING)).toBeTruthy();
    answer.give(found('Squat'));
    await land();
    expect(view.getByText('Squat')).toBeTruthy();
    expect(view.queryByText(SEARCHING)).toBeNull();
  });
});

describe('EXERCISE-SEARCH-M: an answer for older text never shows under newer text', () => {
  it('o1 rows go as soon as the text changes, and stay away through the pause', async () => {
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await land();
    expect(view.getByText('squat row')).toBeTruthy();
    await view.type('squat j');
    expect(view.queryByText('squat row')).toBeNull();
    await wait(PAUSE_MS - 1);
    expect(asked()).toHaveLength(1);
    expect(view.queryByText('squat row')).toBeNull();
    await wait(1);
    await land();
    expect(view.getByText('squat j row')).toBeTruthy();
    expect(view.queryByText('squat row')).toBeNull();
  });

  it('o2 an old answer that lands late is not drawn, during the pause or after it', async () => {
    const old = held();
    const next = held();
    mockSearch.mockImplementation(({ q }: { q: string }) => (q === 'squat' ? old.promise : next.promise));
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await view.type('bench');
    old.give(found('Squat'));
    await land();
    expect(asked()).toHaveLength(1);
    expect(view.queryByText('Squat')).toBeNull();
    await wait(PAUSE_MS);
    expect(view.queryByText('Squat')).toBeNull();
    next.give(found('Bench press'));
    await land();
    expect(view.getByText('Bench press')).toBeTruthy();
    expect(view.queryByText('Squat')).toBeNull();
  });

  it('o3 an old empty answer never says the newer text has no match', async () => {
    mockSearch.mockImplementation(({ q }: { q: string }) => Promise.resolve(q === 'squatt' ? found() : found('Squat')));
    const view = await openBuilder();
    await view.type('squatt');
    await wait(PAUSE_MS);
    await land();
    expect(view.getByText('No exercise matches “squatt”. Try a shorter word.')).toBeTruthy();
    await view.type('squat');
    await wait(PAUSE_MS - 1);
    expect(asked()).toHaveLength(1);
    expect(view.queryByText(/No exercise matches/)).toBeNull();
    await wait(1);
    await land();
    expect(view.getByText('Squat')).toBeTruthy();
  });
});

describe('EXERCISE-SEARCH-M: a failed search says so and offers Try again', () => {
  // An answer that will not change is asked once. A server error or no answer at all is asked once more, as in
  // catalogReadRetry. A 429 is the search allowance, so for a search it is final too.
  it.each([
    ['a rate or quota limit (429)', refused(429), 1],
    ['payment needed (402)', refused(402), 1],
    ['refused (403)', refused(403), 1],
    ['no catalog key on the server (503)', refused(503, 'EXERCISEDB_NOT_CONFIGURED'), 1],
    ['a server error (500)', refused(500), 2],
    ['a slow catalog (503)', refused(503, 'EXERCISEDB_TIMEOUT'), 2],
    ['no connection', Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }), 2],
  ])('f1 %s: the notice shows after the right number of tries', async (_name, error, tries) => {
    mockSearch.mockRejectedValue(error);
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await wait(20_000);
    expect(asked()).toHaveLength(tries);
    expect(view.getByText(FAILED)).toBeTruthy();
    expect(view.getByLabelText('Try again')).toBeTruthy();
    expect(view.queryByText(SEARCHING)).toBeNull();
    expect(view.queryByText(/No exercise matches/)).toBeNull();
  });

  it('f2 Try again runs the same search once, with the searching line while it runs', async () => {
    mockSearch.mockRejectedValueOnce(refused(403));
    const view = await openBuilder();
    await view.type('squat ');
    await wait(PAUSE_MS);
    await land();
    const answer = held();
    mockSearch.mockReturnValueOnce(answer.promise);
    await act(async () => { await fireEvent.press(view.getByLabelText('Try again')); });
    await wait(1);
    expect(asked()).toEqual([{ q: 'squat', limit: 8 }, { q: 'squat', limit: 8 }]);
    expect(view.getByText(SEARCHING)).toBeTruthy();
    expect(view.queryByText(FAILED)).toBeNull();
    answer.give(found('Squat'));
    await wait(5_000);
    expect(asked()).toHaveLength(2);
    expect(view.getByText('Squat')).toBeTruthy();
    expect(view.queryByText(FAILED)).toBeNull();
  });

  it('f3 the notice goes as soon as the text changes, and typing back to the failed text sends nothing', async () => {
    mockSearch.mockRejectedValue(refused(403));
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await land();
    expect(view.getByText(FAILED)).toBeTruthy();
    await view.type('squat j');
    expect(view.queryByText(FAILED)).toBeNull();
    await wait(PAUSE_MS - 1);
    await view.type('squat');
    await wait(PAUSE_MS);
    expect(view.getByText(FAILED)).toBeTruthy();
    expect(asked()).toHaveLength(1);
    await view.type('');
    expect(view.queryByText(FAILED)).toBeNull();
  });
});

describe('EXERCISE-SEARCH-M: a search that works looks as it did', () => {
  it('c1 an empty answer still says no exercise matches, with no failure notice', async () => {
    mockSearch.mockResolvedValue(found());
    const view = await openBuilder();
    await view.type('  lunge twst ');
    await wait(PAUSE_MS);
    await land();
    expect(view.getByText('No exercise matches “lunge twst”. Try a shorter word.')).toBeTruthy();
    expect(view.queryByText(FAILED)).toBeNull();
    expect(view.queryByText(SEARCHING)).toBeNull();
  });

  it('c2 a row still adds the exercise to the workout', async () => {
    mockSearch.mockResolvedValue(found('Walking lunge'));
    const view = await openBuilder();
    await view.type('lunge');
    await wait(PAUSE_MS);
    await land();
    await act(async () => { await fireEvent.press(view.getByText('Walking lunge')); });
    expect(view.getAllByTestId(/^row-\d+-header$/)).toHaveLength(1);
  });

  it('c3 rows already listed stay when a later read of the same text fails', async () => {
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await land();
    mockSearch.mockRejectedValue(refused(403));
    await act(async () => { void client.invalidateQueries({ queryKey: ['exercises', 'search'] }); });
    await wait(5_000);
    expect(asked().length).toBeGreaterThan(1);
    expect(view.getByText('squat row')).toBeTruthy();
    expect(view.queryByText(FAILED)).toBeNull();
  });

  it('c4 text searched a minute ago costs no second search', async () => {
    const view = await openBuilder();
    await view.type('squat');
    await wait(PAUSE_MS);
    await view.type('');
    await wait(60_000);
    await view.type('squat');
    await wait(PAUSE_MS);
    await land();
    expect(asked()).toHaveLength(1);
    expect(view.getByText('squat row')).toBeTruthy();
  });
});
