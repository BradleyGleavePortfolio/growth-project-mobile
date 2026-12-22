/**
 * LS-1096 round 2, review tests for VOLUME-EXACT-M (growth-project-mobile#1096), red at head 94605767. None blocks the merge.
 *
 * C1: a client under 10,000 lb a week has numbers of 31.5 pt ("9,990" at 11 pt), so eight weeks fit side by side on a
 *     390 pt wide phone; the chart shows six of the "Last 8 weeks" it names, with nothing to say two more are a slide away.
 * C2: at 164% text (the iPhone's first accessibility size) the heaviest week's number goes over the chart's top edge.
 * C3: the chart keeps the window's width from when the file loaded. A folding phone opened on its 673 pt screen and
 *     closed to its 360 pt one keeps 72.6 pt weeks, so a week is cut at the left edge ("26,250" can read "6,250").
 *
 * Widths are Inter Medium's tabular advances (digit 0.648 em, comma 0.269 em); heights are the styles' line heights at the
 * text size, no larger than the label's maxFontSizeMultiplier.
 */
import React from 'react';
import * as ReactNative from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, clientTutorial: false } }));

const mockUser: { id: string; role: string } = { id: 'c1', role: 'client' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));

const mockNavigation = { navigate: jest.fn(), setParams: jest.fn(), getParent: () => ({ navigate: jest.fn() }) };
jest.mock('@react-navigation/native', () => {
  const ReactLib = require('react');
  return {
    NavigationContext: ReactLib.createContext(undefined),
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

const { AppState, StyleSheet } = ReactNative;
const window = (width: number) =>
  jest.spyOn(ReactNative.Dimensions, 'get').mockReturnValue({ width, height: 844, scale: 3, fontScale: 1 });
/** WorkoutScreen, its file loaded while the window is `width` pt wide. */
function loadedAt(width: number): React.ComponentType {
  let screen: React.ComponentType | undefined;
  jest.isolateModules(() => {
    jest.doMock('react', () => React);
    jest.doMock('react-native', () => ReactNative);
    window(width);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    screen = require('../WorkoutScreen').default;
  });
  window(width); // The hooks read react-native's own copy of Dimensions, outside isolateModules.
  return screen as React.ComponentType;
}

const DAY = 24 * 60 * 60 * 1000;
/** Weeks W1..W8 by their lb: one session three and a half days into the week, one set of N lb x 1. */
const weeks = (lbs: number[]) => lbs.map((lb, i) => {
  const w = lbs.length - 1 - i;
  return {
    id: `s${w}`, date: new Date(Date.now() - (w * 7 + 3.5) * DAY).toISOString(), workout_name: `Session ${w}`,
    duration_minutes: 30, notes: '',
    exercises: [{ muscle_group: 'chest', exercise_name: 'Bench Press', sets_completed: 1, weight_per_set: [lb], reps_per_set: [1] }],
  };
});

type Node = { props?: Record<string, unknown>; children?: Array<Node | string> | null };
type Style = Record<string, number | undefined>;
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
const all = (n: Node): Node[] => [n, ...kids(n).flatMap(all)];
const text = (n: Node) => (n.children ?? []).filter((c): c is string => typeof c === 'string').join('');
const flat = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as Style;

/** The chart: the side axis's width and the eight weeks' columns. */
async function chart(Screen: React.ComponentType, lbs: number[]) {
  mockGetAll.mockResolvedValue({ data: weeks(lbs) });
  const view = await render(<Screen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy(), { timeout: 10000 });
  const nodes = all(view.toJSON() as unknown as Node);
  const row = nodes.find((n) => kids(n).length === 8 && kids(n).every((c) => kids(c).some((k) => /^W\d$/.test(text(k))))) as Node;
  const box = nodes.find((n) => kids(n).length === 2 && kids(n)[1].props?.horizontal === true && all(n).includes(row)) as Node;
  return { axis: flat(kids(box)[0]).width as number, row, columns: kids(row) };
}

jest.setTimeout(60000);
beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

it('LS-1096 r2 C1: at 390 pt wide, a client under 10,000 lb a week sees all of the last 8 weeks', async () => {
  const { axis, columns } = await chart(loadedAt(390), [7980, 8450, 9120, 8875, 9990, 9015, 8760, 9340]);
  const view = 390 - 48 - axis;
  const wide = columns.reduce((w, c) => w + (flat(c).width as number), 0);
  expect({ weeksInView: Math.floor((view / wide) * columns.length + 0.01) }).toEqual({ weeksInView: 8 });
});

it('LS-1096 r2 C2: at 164% text, the heaviest week\'s number stays under the chart\'s top edge', async () => {
  const { row, columns } = await chart(loadedAt(390), [24000, 25350, 26100, 26400, 26250, 24600, 26900, 27000]);
  const line = (n: Node) => (flat(n).lineHeight as number) * Math.min(1.64, (n.props?.maxFontSizeMultiplier as number) ?? Infinity);
  const [number, track, week] = kids(columns[7]);
  const need = Math.max(flat(number).minHeight ?? 0, line(number)) + (flat(kids(track)[0]).height as number) + line(week)
    + (flat(week).marginTop ?? 0) + (flat(columns[7]).gap as number) * 2;
  const room = (flat(row).height as number) - (flat(row).paddingBottom as number);
  expect(+(need - room).toFixed(1)).toBeLessThanOrEqual(0);
});

it('LS-1096 r2 C3: opened 673 pt wide and folded to 360, the chart still shows whole weeks', async () => {
  const Screen = loadedAt(673);
  window(360);
  const { axis, columns } = await chart(Screen, [24000, 25350, 26100, 26400, 26250, 24600, 26900, 27000]);
  const inView = (360 - 48 - axis) / (flat(columns[0]).width as number);
  expect(inView).toBeCloseTo(Math.round(inView), 4);
});
