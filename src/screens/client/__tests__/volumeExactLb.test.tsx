/**
 * VOLUME-EXACT-M (owner #ALM-E132 item 11, "the volume total should be to the exact lb - not rounding"): every number
 * on the Train tab's Training volume chart is the exact whole lb with thousands commas (formatVolume in
 * utils/weekUtils.ts), never a "k" form and never a decimal. Each row mounts the real WorkoutScreen with sessions in
 * chosen weeks and reads the chart: each week's bar label, W1 to W8, and any text beside the bars.
 * t1: the heaviest week, and no side labels (VOLUME-8-WEEKS-M, owner #ALM-E167). t2: bar labels. t3: a week logged in kg
 * (saved as fractional lb) reads a whole lb. t6: the badge and the muscle rows read the chart's number style on a phone
 * set to another region.
 */
import React from 'react';
import { AppState, StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, clientTutorial: false, clientTrainV2: false } }));
const mockFlags: { clientTrainV2: boolean } = jest.requireMock('../../../config/featureFlags').featureFlags;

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
// The Train top (clientTrainV2) reads the client's coaches and exercise names; as WorkoutScreen.trainV2159.test.tsx.
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: {}, loading: false }) }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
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

const DAY = 24 * 60 * 60 * 1000;
/** 20 kg in lb, as a kg set is saved. */
const KG20 = 20 / 0.45359237;

/**
 * One session in week `w` (0 is this week, W8; 7 is W1), three and a half days into it, with the given sets
 * (weight lb x reps). An empty week has no session.
 */
const session = (w: number, sets: Array<[number, number]>) => ({
  id: `s${w}`, date: new Date(Date.now() - (w * 7 + 3.5) * DAY).toISOString(), workout_name: `Session ${w}`,
  duration_minutes: 30, notes: '',
  exercises: [{
    muscle_group: 'chest', exercise_name: 'Bench Press', sets_completed: sets.length, asked_unit: 'reps',
    weight_per_set: sets.map(([lb]) => lb), reps_per_set: sets.map(([, reps]) => reps),
  }],
});
/** Weeks W1..W8 by their lb (one set of N lb x 1), 0 for an empty week. */
const weeks = (lbs: number[]) => lbs.flatMap((lb, i) => (lb > 0 ? [session(lbs.length - 1 - i, [[lb, 1]])] : []));

type Node = { type?: string; props?: Record<string, unknown>; children?: Array<Node | string> | null };
const all = (node: Node | string | null | undefined, out: Node[] = []): Node[] => {
  if (!node || typeof node === 'string') return out;
  out.push(node);
  (node.children ?? []).forEach((c) => all(c, out));
  return out;
};
const texts = (n: Node): string[] => all(n).flatMap((x) => (x.children ?? []).filter((c): c is string => typeof c === 'string'));
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');

/** The volume chart: the box that holds the horizontal bar scroller, and any text beside the bars (`side`). */
function chart(view: { toJSON: () => unknown }) {
  const isBars = (n: Node) => n.props?.horizontal === true && texts(n).some((t) => /^W\d$/.test(t));
  const found = all(view.toJSON() as Node).filter((n) => kids(n).some(isBars));
  expect(found).toHaveLength(1);
  const bars = kids(found[0]).find(isBars) as Node;
  // Each week: [bar label, bar track, week label "W<n>"].
  const columns = all(bars).filter((n) => kids(n).length === 3 && /^W\d$/.test(texts(kids(n)[2]).join('')));
  return {
    side: kids(found[0]).filter((n) => n !== bars).flatMap(texts),
    bars: columns.map((c) => texts(kids(c)[0]).join('')),
    weeks: columns.map((c) => texts(kids(c)[2]).join('')),
    heights: columns.map((c) => {
      const track = kids(c)[1];
      return StyleSheet.flatten(kids(track)[0]?.props?.style as never) as { height?: number };
    }).map((s) => s?.height),
  };
}

async function show(sessions: unknown[]) {
  mockGetAll.mockResolvedValue({ data: sessions });
  const view = await render(<WorkoutScreen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy());
  return view;
}

/** No label on the chart is a "k" form or carries a decimal point. */
const noRounding = (labels: string[]) => {
  for (const l of labels) {
    expect(l).not.toMatch(/k$/);
    expect(l).not.toMatch(/\./);
  }
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.clientTrainV2 = false;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

// VOLUME-8-WEEKS-M (owner #ALM-E167, "all 8 weeks no side numbers"): the side scale is gone. The heaviest week's number,
// which was the scale's top, reads on its own bar; the half and the 0 were marks of the scale and belong to no week.
describe('VOLUME-EXACT-M t1: the heaviest week reads the exact lb with commas on its bar, and no number stands beside the bars', () => {
  it('member (t1): a 12,345 lb top week reads "12,345" on its bar, with no "12,345", "6,173" and "0" at the side, never "12k"', async () => {
    const view = await show(weeks([0, 0, 0, 0, 0, 0, 0, 12345]));
    const c = chart(view);
    expect({ side: c.side, bars: c.bars }).toEqual({ side: [], bars: ['', '', '', '', '', '', '', '12,345'] });
    expect(view.queryByText('6,173')).toBeNull();
    expect(view.queryByText('12k')).toBeNull();
    expect(view.queryByText('6k')).toBeNull();
    noRounding(c.bars);
  });

  it('member (t1): the same with the Train top on (clientTrainV2, as the store profile sets it)', async () => {
    mockFlags.clientTrainV2 = true;
    const view = await show(weeks([0, 0, 0, 0, 0, 0, 0, 12345]));
    const c = chart(view);
    expect({ side: c.side, bars: c.bars }).toEqual({ side: [], bars: ['', '', '', '', '', '', '', '12,345'] });
  });

  it.each([
    // heaviest week (lb) | its number
    [1000, '1,000'],
    [1999, '1,999'],
    [123456, '123,456'],
    [999, '999'], // under 1,000 there is no comma
  ] as const)('member (t1): a %s lb top week reads %j on its bar and nothing at the side', async (lb, number) => {
    const view = await show(weeks([0, 0, 0, 0, 0, 0, 0, lb]));
    const c = chart(view);
    expect({ side: c.side, bars: c.bars }).toEqual({ side: [], bars: ['', '', '', '', '', '', '', number] });
  });
});

describe('VOLUME-EXACT-M t2: each bar label reads the exact lb with commas', () => {
  it('member (t2): weeks of 999, 1,000, 1,500, 12,345 and 0 lb read "999", "1,000", "1,500", "12,345" and nothing', async () => {
    const view = await show(weeks([0, 0, 0, 999, 1000, 1500, 12345, 0]));
    const c = chart(view);
    expect(c.weeks).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8']);
    expect(c.bars).toEqual(['', '', '', '999', '1,000', '1,500', '12,345', '']);
    expect(view.queryByText('12.3k')).toBeNull();
    expect(view.queryByText('1.0k')).toBeNull();
    noRounding(c.bars);
  });

  // FIX-1096-1 (LO F1, LS B2): 98, not 136, so the heaviest week's number, gaps and week name fit above it at 130% text.
  it('control (bars): each bar is max(4, volume / top x 98) high', async () => {
    const view = await show(weeks([0, 0, 0, 999, 1000, 1500, 12345, 0]));
    const top = 12345;
    expect(chart(view).heights).toEqual([0, 0, 0, 999, 1000, 1500, 12345, 0].map((v) => Math.max(4, (v / top) * (160 - 62))));
  });
});

describe('VOLUME-EXACT-M t3: a week logged in kg reads a whole lb, no decimal', () => {
  it('member (t3): 3 sets of 20 kg x 10 (1,322.77 lb) read "1,323" on the bar and nothing at the side', async () => {
    const view = await show([session(0, [[KG20, 10], [KG20, 10], [KG20, 10]])]);
    const c = chart(view);
    expect(c.bars[7]).toBe('1,323');
    expect(c.side).toEqual([]);
    noRounding(c.bars);
    // The week's badge and the muscle breakdown's chest row already read the whole lb with commas; they still do.
    expect(view.getAllByText('1,323 lb')).toHaveLength(2);
  });

  it('member (t3): a light kg week, 2 sets of 2.5 kg x 3 (33.07 lb), reads "33" with no decimal, and nothing at the side', async () => {
    const view = await show([session(0, [[2.5 / 0.45359237, 3], [2.5 / 0.45359237, 3]])]);
    const c = chart(view);
    expect(c.bars[7]).toBe('33');
    expect(c.side).toEqual([]);
    noRounding(c.bars);
  });
});

describe('VOLUME-EXACT-M t6: the badge and the muscle rows read the chart\'s number style (LS C2)', () => {
  it('member (t6): on a phone set to Germany, a 12,345 lb week reads "12,345 lb" in both, as the chart does', async () => {
    // The phone's own number style is what toLocaleString() uses when no region is named.
    const real = Number.prototype.toLocaleString;
    const spy = jest.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (this: number, region, options) {
      return real.call(this, region ?? 'de-DE', options);
    });
    try {
      expect((12345).toLocaleString()).toBe('12.345');
      const view = await show(weeks([0, 0, 0, 0, 0, 0, 0, 12345]));
      expect(chart(view).bars[7]).toBe('12,345');
      const lb = all(view.toJSON() as unknown as Node).map((n) => (n.children ?? []).filter((c) => typeof c === 'string').join(''))
        .filter((t) => /^[\d.,]+ lb$/.test(t));
      expect(lb).toEqual(['12,345 lb', '12,345 lb']); // the badge, then the chest row
    } finally {
      spy.mockRestore();
    }
  });
});
