/**
 * C1-935-FOLLOWUPS-M (agent 203), class-first [R24]: the Train tab's Training volume chart never prints "0k". On main its
 * side labels did for a light week; the owner then took the side labels out (#ALM-E167). Each row mounts the real
 * WorkoutScreen with one session this week whose volume is N lb (one set of N lb x 1) and reads every number of the chart:
 * the week's own, on its bar, and none beside the bars.
 */
import React from 'react';
import { AppState } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, clientTutorial: false } }));

const mockUser: { id: string; email: string; role: string } = { id: 'c1', email: 'c1@example.test', role: 'client' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));

const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate, setParams: jest.fn(), getParent: () => ({ navigate: mockNavigate }) };
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: require('react').createContext(undefined),
    useNavigation: () => mockNavigation,
    useRoute: () => ({ params: {} }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      ReactLib.useEffect(() => {
        const cleanup = cb();
        return typeof cleanup === 'function' ? cleanup : undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
    },
  };
});

const mockGetAll = jest.fn();
jest.mock('../../../services/api', () => ({
  workoutApi: {
    getRoutines: async () => ({ data: [] }),
    getAll: (...a: unknown[]) => mockGetAll(...a),
    getVolume: async () => ({ data: [] }),
    deleteWorkout: jest.fn(async () => ({})),
  },
}));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: [], refetch: async () => ({}) }),
}));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../offline', () => ({
  countQueuedWorkouts: async () => 0,
  pushQueuedWorkouts: async () => undefined,
  workoutSyncEvents: { on: () => undefined, off: () => undefined },
  listRefusedWorkouts: async () => [],
  deadLetterEvents: { on: () => undefined, off: () => undefined },
}));
jest.mock('../../../components/workout/WorkoutSyncCards', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);

import WorkoutScreen from '../WorkoutScreen';

/** One session a minute ago (this week's bar), one set of `lb` lb x 1: the week's volume is `lb`. */
const session = (lb: number) => ({
  id: 's1', date: new Date(Date.now() - 60_000).toISOString(), workout_name: 'Session s1', duration_minutes: 30, notes: '',
  exercises: [{ muscle_group: 'chest', exercise_name: 'Bench Press', sets_completed: 1, weight_per_set: [lb], reps_per_set: [1] }],
});

type Node = { type?: string; props?: Record<string, unknown>; children?: Array<Node | string> | null };
const all = (node: Node | string | null | undefined, out: Node[] = []): Node[] => {
  if (!node || typeof node === 'string') return out;
  out.push(node);
  (node.children ?? []).forEach((c) => all(c, out));
  return out;
};
const texts = (n: Node): string[] => all(n).flatMap((x) => (x.children ?? []).filter((c): c is string => typeof c === 'string'));
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
/** The volume chart: the box that holds the horizontal bar scroller; `side` is any text beside the bars. */
function charts(view: { toJSON: () => unknown }): Array<{ side: string[]; bars: string[] }> {
  const isBars = (n: Node) => n.props?.horizontal === true && texts(n).some((t) => /^W\d$/.test(t));
  return all(view.toJSON() as Node).filter((n) => kids(n).some(isBars)).map((n) => ({
    side: kids(n).filter((k) => !isBars(k)).flatMap(texts),
    bars: kids(n).filter(isBars).flatMap(texts).filter((t) => t !== '' && !/^W\d$/.test(t)),
  }));
}

async function show(lb: number | null) {
  mockGetAll.mockResolvedValue({ data: lb === null ? [] : [session(lb)] });
  const view = await render(<WorkoutScreen />);
  if (lb === null) await waitFor(() => expect(view.getByText('Complete workouts to see volume data')).toBeTruthy());
  else await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy());
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

// VOLUME-8-WEEKS-M (owner #ALM-E167, "all 8 weeks no side numbers"): the side labels are gone, so each row holds that
// nothing stands beside the bars and the week's own number reads the exact lb.
describe('C1-935-FOLLOWUPS-M: the Train volume chart has no side labels and never reads "0k"', () => {
  it.each([
    // case | the one week (lb) | its number, the chart's only one
    ['member (e): a 400 lb week', 400, '400'],
    ['member (f): a 900 lb week', 900, '900'],
    ['member (g): a 999 lb week', 999, '999'],
    // VOLUME-EXACT-M (owner #ALM-E132 item 11): a number of 1,000 or more reads the exact lb with commas, no "k".
    ['member (h): a 1,000 lb week', 1000, '1,000'],
    ['member (i): a 12,345 lb week reads the exact lb', 12345, '12,345'],
    ['member (i): a 1,999 lb week', 1999, '1,999'],
  ] as const)('%s', async (_name, lb, number) => {
    const view = await show(lb);
    const found = charts(view);
    expect(found).toHaveLength(1);
    expect(found[0]).toEqual({ side: [], bars: [number] });
    expect(view.queryAllByText('0k')).toEqual([]);
  });

  it.each([
    ['control (i): the bar label for 400 lb reads "400"', 400, '400'],
    ['control (i): the bar label for 12,345 lb reads "12,345"', 12345, '12,345'],
  ] as const)('%s', async (_name, lb, bar) => {
    const view = await show(lb);
    expect(charts(view)[0].bars).toEqual([bar]);
  });

  it('control (i): no session gives the empty line and no chart labels', async () => {
    const view = await show(null);
    expect(charts(view)).toEqual([]);
    expect(view.queryByText('Training volume')).toBeNull();
  });
});
