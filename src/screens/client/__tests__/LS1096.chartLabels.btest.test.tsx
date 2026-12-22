/**
 * LS-1096-r1, review tests for VOLUME-EXACT-M (growth-project-mobile#1096). Red at head f31eb45b.
 *
 * The Train tab's Training volume chart, mounted on a 390 pt wide phone with everyday five-digit weeks.
 * B1: two weeks side by side must read as two numbers. Each label shrinks to fill its whole column, and the columns
 *     touch, so nothing is left between "11,230" and "12,345".
 * B2: every week's number must be on show. A column is its number, its bar and its week name; when these are taller
 *     than the room in the chart, the number is hidden: on a phone the bar is drawn over it (the column keeps to the
 *     room and the bar runs up past its track), in the web previews it is pushed out above the top edge. Either way
 *     the number is lost by the points the column is over.
 *
 * How a label's width is known: Inter Medium's tabular advances (the chart's font), read from Inter_500Medium.ttf:
 * a digit 0.648 em, a comma 0.269 em, a space 0.267 em. A label draws at its own size, or shrinks to the room it has
 * (adjustsFontSizeToFit), and is centred in its column.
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

// The chart reads the window width once, when WorkoutScreen loads: an everyday iPhone.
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

type Node = { type?: string; props?: Record<string, unknown>; children?: Array<Node | string> | null };
type Box = Record<string, number | undefined>;
const all = (node: Node | string | null | undefined, out: Node[] = []): Node[] => {
  if (!node || typeof node === 'string') return out;
  out.push(node);
  (node.children ?? []).forEach((c) => all(c, out));
  return out;
};
const texts = (n: Node): string[] => all(n).flatMap((x) => (x.children ?? []).filter((c): c is string => typeof c === 'string'));
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
const flat = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as Box;
/** The two sides' worth of a horizontal margin or padding. */
const sides = (s: Box, k: 'margin' | 'padding') =>
  (s[`${k}Left`] ?? s[`${k}Horizontal`] ?? s[k] ?? 0) + (s[`${k}Right`] ?? s[`${k}Horizontal`] ?? s[k] ?? 0);

/** The height a node needs: its own height, a line of text, or its children down the page with their gaps. */
function need(n: Node): number {
  const s = flat(n);
  const outside = (s.marginTop ?? s.marginVertical ?? s.margin ?? 0) + (s.marginBottom ?? s.marginVertical ?? s.margin ?? 0);
  if (typeof s.height === 'number') return outside + s.height;
  const inside = (s.paddingTop ?? s.paddingVertical ?? s.padding ?? 0) + (s.paddingBottom ?? s.paddingVertical ?? s.padding ?? 0);
  const c = kids(n);
  const content = c.length === 0 ? s.lineHeight ?? 0 : c.reduce((h, k) => h + need(k), 0) + (c.length - 1) * (s.rowGap ?? s.gap ?? 0);
  return outside + Math.max(content + inside, s.minHeight ?? 0);
}

const DIGIT = 0.648;
const COMMA = 0.269;
const SPACE = 0.267;
const em = (text: string) => [...text].reduce((w, ch) => w + (ch === ',' ? COMMA : DIGIT), 0);

/** The chart's row of week columns and, in each, the volume number. */
function chart(view: { toJSON: () => unknown }) {
  const tree = all(view.toJSON() as Node);
  const isWeek = (n: Node) => kids(n).length > 1 && kids(n).some((c) => /^W\d$/.test(texts(c).join('')));
  const row = tree.find((n) => kids(n).length === 8 && kids(n).every(isWeek));
  if (!row) throw new Error('the row of eight week columns was not found');
  const columns = kids(row).map((column) => {
    const label = all(column).find((n) => kids(n).length === 0 && /^[\d,]+$/.test(texts(n).join('')));
    if (!label) throw new Error('a week column has no volume number');
    return { column, label, text: texts(label).join('') };
  });
  return { row, columns };
}

async function show(lbs: number[]) {
  mockGetAll.mockResolvedValue({ data: weeks(lbs) });
  const view = await render(<WorkoutScreen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy());
  return chart(view);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

describe('LS-1096-r1 B1: neighbouring weeks read as separate numbers', () => {
  // One heavy week (18,400), the rest 10,000 to 12,500 lb.
  const LBS = [10450, 11230, 12345, 11980, 10875, 18400, 11605, 12120];

  it('at 390 pt wide, at least the width of a space is left between one week\'s number and the next', async () => {
    const { row, columns } = await show(LBS);
    expect(columns.map((c) => c.text)).toEqual(['10,450', '11,230', '12,345', '11,980', '10,875', '18,400', '11,605', '12,120']);
    const drawn = columns.map(({ column, label, text }) => {
      const c = flat(column);
      const l = flat(label);
      const width = c.width ?? NaN;
      const room = Math.min(width - sides(c, 'padding') - sides(l, 'margin'), l.maxWidth ?? Infinity, l.width ?? Infinity) - sides(l, 'padding');
      const natural = em(text) * (l.fontSize ?? NaN);
      const text_ = label.props?.adjustsFontSizeToFit ? Math.min(natural, room) : natural;
      return { text, width, drawn: text_, size: text_ / em(text) };
    });
    const between = flat(row).columnGap ?? flat(row).gap ?? 0;
    const touching = drawn.slice(1).flatMap((b, i) => {
      const a = drawn[i];
      const left = between + (a.width - a.drawn) / 2 + (b.width - b.drawn) / 2;
      return left < SPACE * Math.min(a.size, b.size) ? [`${a.text}|${b.text}: ${left.toFixed(1)} pt apart`] : [];
    });
    expect(touching).toEqual([]);
  });
});

describe('LS-1096-r1 B2: every week\'s number is on show', () => {
  /** Each week's number that is hidden, and by how much. */
  const hidden = ({ row, columns }: ReturnType<typeof chart>) => {
    const r = flat(row);
    const room = (r.height ?? NaN) - (r.paddingTop ?? r.paddingVertical ?? r.padding ?? 0) - (r.paddingBottom ?? r.paddingVertical ?? r.padding ?? 0);
    expect(room).toBeGreaterThan(0);
    return columns.flatMap(({ column, text }) => {
      const over = need(column) - room;
      return over > 0 ? [`${text}: ${over.toFixed(1)} pt over`] : [];
    });
  };

  it('a client who trains evenly (11,800 to 12,600 lb a week) can read every week\'s number', async () => {
    const c = await show([11800, 12100, 12400, 11900, 12600, 12200, 12000, 12500]);
    expect(hidden(c)).toEqual([]);
  });

  it('the heaviest week\'s number, "18,400", is on show above its bar', async () => {
    const c = await show([10450, 11230, 12345, 11980, 10875, 18400, 11605, 12120]);
    expect(hidden(c)).toEqual([]);
  });
});
