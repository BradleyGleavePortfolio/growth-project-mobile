/**
 * LO-977 round 2, B1: on an Android phone, each week's exact number in the Training volume chart must keep its last digit.
 * Android picks a shrinking number's size twice. Layout picks it for the room inside the text's own padding; drawing picks
 * it again for the text's whole box, padding included (react-native 0.85.3, ReactTextView.java:350-365, getWidth()), and
 * then draws in the room inside the padding (setPadding, ReactTextViewManager.kt:229). So a number that had to shrink is
 * drawn too big for its room, breaks onto a second line, and only the first line shows: "27,000" reads "27,00". The fixed
 * line height (13) keeps the height the same at every size, so the height check never helps.
 * Side space that is not the text's own padding (its margin, or a padded box around it) is safe: both sizes then agree.
 *
 * This test replays those two steps in whole pixels, with Inter Medium's tabular widths (digit 0.648 em, comma 0.2686 em),
 * at 360 pt wide and 3 px a pt, a common Android phone.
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

const PX = 3;
// The chart reads the window width once, when WorkoutScreen loads.
jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 360, height: 800, scale: 3, fontScale: 1 });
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

const EM: Record<string, number> = { ',': 0.2685625 };
for (const d of '0123456789') EM[d] = 0.647953125;
const wide = (t: string, px: number) => [...t].reduce((w, ch) => w + (EM[ch] ?? NaN) * px, 0);
/** The largest whole-pixel size, from `full` down, at which `t` stays on one line in `room` pixels. */
const fit = (t: string, full: number, room: number) => {
  let px = full;
  while (px > 4 * PX && wide(t, px) > Math.floor(room + 0.001)) px -= 1;
  return px;
};
/** The nodes from `from` down to `to`, both included. */
const path = (from: Node, to: Node): Node[] | null => {
  if (from === to) return [from];
  for (const k of kids(from)) {
    const rest = path(k, to);
    if (rest) return [from, ...rest];
  }
  return null;
};

/** What an Android phone shows of a week's number: the part that stays on its one line. */
const shown = (column: Node) => {
  const label = all(column).find((n) => /^[\d,]+$/.test(text(n))) as Node;
  const t = text(label);
  const own = box(label);
  const around = (path(column, label) as Node[]).slice(1, -1).reduce((n, v) => n + padding(box(v)) + margin(box(v)), 0);
  const outer = Math.min((box(column).width ?? NaN) - padding(box(column)) - around - margin(own), own.width ?? Infinity, own.maxWidth ?? Infinity) * PX;
  const pad = padding(own) * PX;
  const full = Math.ceil((own.fontSize ?? NaN) * PX);
  const laid = Math.min(Math.ceil(wide(t, fit(t, full, outer - pad))), Math.floor(outer - pad));
  const whole = Math.ceil(laid + pad);
  const drawn = fit(t, full, whole);
  let n = t.length;
  while (n > 0 && wide(t.slice(0, n), drawn) > whole - pad) n -= 1;
  return t.slice(0, n);
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

it.each([
  ['five digits', [15200, 17850, 16400, 18900, 17300, 24600, 16900, 27000]],
  ['six digits', [104220, 110045, 120400, 118900, 122350, 108700, 126415, 121800]],
])('LO-977 B1: at 360 pt wide on Android, every week keeps its last digit (%s)', async (_, lbs) => {
  mockGetAll.mockResolvedValue({ data: weeks(lbs) });
  const view = await render(<WorkoutScreen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy());
  const columns = all(view.toJSON() as unknown as Node).filter((n) => kids(n).some((k) => /^W\d$/.test(text(k))));
  expect(columns).toHaveLength(8);
  expect(columns.map(shown)).toEqual(lbs.map((n) => n.toLocaleString('en-US')));
});
