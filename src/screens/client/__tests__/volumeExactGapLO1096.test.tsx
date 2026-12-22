/**
 * LO-1096 round 1, B1: on a 390 pt wide iPhone, the Training volume chart's week numbers must not run into each other.
 * Each week's number may shrink to its column (adjustsFontSizeToFit), but the column has no gutter, so a five-digit week
 * (38.6 pt at 11 pt, in a 36 pt column) fills its column edge to edge and two neighbours read as one number
 * ("15,20015,350"). Near-equal weeks share a line in any layout,
 * and the phone's layout engine draws every week's number on one line at the top of the chart.
 *
 * The drawn width is the text's advance in Inter Medium with tabular figures (digit 0.648 em, comma and point 0.269 em,
 * "k" 0.56 em), no wider than the room the label is given: the column less its own and the label's side padding and
 * margin, or the label's own width or maxWidth. At least 3 pt must stay clear between two neighbours.
 * Green on m#977's head (a03974c6: "15.2k" leaves 5 pt), red on m#1096's head (f31eb45b: 0 pt).
 */
import React from 'react';
import { AppState, Dimensions, StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, clientTutorial: false } }));

const mockUser: { id: string; role: string } = { id: 'c1', role: 'client' };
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

// The chart reads the window width once, when WorkoutScreen loads.
jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WorkoutScreen: React.ComponentType = require('../WorkoutScreen').default;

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
type Box = Partial<Record<'width' | 'maxWidth' | 'fontSize' | 'gap' | 'columnGap' | 'padding' | 'paddingHorizontal' | 'paddingLeft'
  | 'paddingRight' | 'margin' | 'marginHorizontal' | 'marginLeft' | 'marginRight', number>>;
const all = (node: Node | string | null | undefined, out: Node[] = []): Node[] => {
  if (!node || typeof node === 'string') return out;
  out.push(node);
  (node.children ?? []).forEach((c) => all(c, out));
  return out;
};
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
const text = (n: Node) => (n.children ?? []).filter((c): c is string => typeof c === 'string').join('');
const box = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as Box;
const padding = (s: Box) => {
  const both = s.paddingHorizontal ?? s.padding ?? 0;
  return (s.paddingLeft ?? both) + (s.paddingRight ?? both);
};
const margin = (s: Box) => {
  const both = s.marginHorizontal ?? s.margin ?? 0;
  return (s.marginLeft ?? both) + (s.marginRight ?? both);
};

const EM: Record<string, number> = { ',': 0.269, '.': 0.269, k: 0.56 };
for (const d of '0123456789') EM[d] = 0.648;
const natural = (t: string, size: number) => [...t].reduce((w, ch) => w + (EM[ch] ?? NaN) * size, 0);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

it('LO-1096 B1: at 390 pt wide, five-digit week numbers keep at least 3 pt clear of their neighbours', async () => {
  mockGetAll.mockResolvedValue({ data: weeks([15200, 15350, 15100, 16400, 16250, 24600, 16900, 16850]) });
  const view = await render(<WorkoutScreen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy());
  const nodes = all(view.toJSON() as unknown as Node);
  // Each week's column holds its number and its week name ("W1".."W8").
  const columns = nodes.filter((n) => kids(n).some((k) => /^W\d$/.test(text(k))));
  expect(columns).toHaveLength(8);
  const row = nodes.find((n) => kids(n).includes(columns[0])) as Node;
  const between = box(row).columnGap ?? box(row).gap ?? 0;

  const drawn = columns.map((c) => {
    const label = all(c).find((n) => /^[\d.,]+k?$/.test(text(n))) as Node;
    expect(label).toBeTruthy();
    const col = box(c);
    const own = box(label);
    const room = Math.min((col.width ?? NaN) - padding(col) - margin(own), own.width ?? Infinity, own.maxWidth ?? Infinity) - padding(own);
    const wide = Math.min(natural(text(label), own.fontSize ?? NaN), label.props?.adjustsFontSizeToFit ? room : Infinity);
    return { text: text(label), clear: ((col.width ?? NaN) - wide) / 2 + margin(col) / 2 };
  });
  const gaps = drawn.slice(1).map((d, i) => ({ pair: `${drawn[i].text} | ${d.text}`, clear: +(drawn[i].clear + d.clear + between).toFixed(1) }));
  expect(gaps.filter((g) => !(g.clear >= 3))).toEqual([]);
});
