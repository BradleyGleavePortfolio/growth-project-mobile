/**
 * VOLUME-EXACT-M t5 (fit): on a 320 pt wide phone, with seven weeks of six-digit volume, every label on the Train tab's
 * Training volume chart stays on one line inside its column: numberOfLines 1, and the label shrinks to fit
 * (adjustsFontSizeToFit) no further than minimumFontScale. Since FIX-977-2 all eight start at the size the longest needs. The columns take the card's whole 272 pt, as many whole weeks as
 * fit at 42 pt or more (VOLUME-8-WEEKS-M; volumeExactLayout.test.tsx has the drawn sizes and gaps).
 *
 * How the fit is proved: a label's width is its characters' advances in Inter Medium (typography.eyebrow's font, the
 * chart's 11 pt tabular figures), measured from `@expo-google-fonts/inter` Inter_500Medium.ttf: a digit is at most
 * 0.656 em (every tabular digit 0.648 em; the widest proportional digit, "4", 0.656 em), a comma at most 0.304 em
 * (0.269 em tabular). At the smallest size the label may shrink to, it must fit its column. The renders of this job
 * (web previews at 320 and 390 wide) show the same labels drawn.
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

// The chart reads the window width once, when WorkoutScreen loads: a 320 pt phone (iPhone SE, 1st generation).
const PHONE = { width: 320, height: 568, scale: 2, fontScale: 1 };
jest.spyOn(Dimensions, 'get').mockReturnValue(PHONE);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WorkoutScreen: React.ComponentType = require('../WorkoutScreen').default;

const DAY = 24 * 60 * 60 * 1000;
/** Weeks W1..W8 by their lb (one session three and a half days into the week, one set of N lb x 1); 0 is empty. */
const weeks = (lbs: number[]) => lbs.flatMap((lb, i) => {
  const w = lbs.length - 1 - i;
  return lb > 0 ? [{
    id: `s${w}`, date: new Date(Date.now() - (w * 7 + 3.5) * DAY).toISOString(), workout_name: `Session ${w}`,
    duration_minutes: 30, notes: '',
    exercises: [{ muscle_group: 'chest', exercise_name: 'Bench Press', sets_completed: 1, weight_per_set: [lb], reps_per_set: [1] }],
  }] : [];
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
const flat = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as { width?: number; fontSize?: number; letterSpacing?: number };

/** Inter Medium advances (em), upper bounds: a digit 0.656, a comma 0.304 (see the header). */
const EM: Record<string, number> = { ',': 0.304 };
for (const d of '0123456789') EM[d] = 0.656;
/** The label's width in pt at font size `size` (any other character fails the fit, as it has no measure here). */
const widthAt = (text: string, size: number, spacing: number) =>
  [...text].reduce((w, ch) => w + (EM[ch] ?? Infinity) * size + spacing, 0);

type Label = { text: string; box: number; node: Node };
/** Every number label of the chart: each week's, and any beside the bars (its box is the room its own block has). */
function labels(view: { toJSON: () => unknown }): Label[] {
  const isBars = (n: Node) => n.props?.horizontal === true && texts(n).some((t) => /^W\d$/.test(t));
  const found = all(view.toJSON() as Node).filter((n) => kids(n).some(isBars));
  expect(found).toHaveLength(1);
  const bars = kids(found[0]).find(isBars) as Node;
  const beside = kids(found[0]).filter((n) => n !== bars);
  const columns = all(bars).filter((n) => kids(n).length === 3 && /^W\d$/.test(texts(kids(n)[2]).join('')));
  expect(columns).toHaveLength(8);
  return [
    ...beside.flatMap((b) => kids(b).map((t) => ({ text: texts(t).join(''), box: flat(b).width ?? NaN, node: t }))),
    ...columns.map((c) => ({ text: texts(kids(c)[0]).join(''), box: flat(c).width ?? NaN, node: kids(c)[0] })),
  ];
}

// Seven weeks of six-digit volume (W1 empty), the heaviest 999,999 lb.
const SIX_DIGITS = [0, 100000, 234567, 345678, 456789, 567890, 678901, 999999];

async function show() {
  mockGetAll.mockResolvedValue({ data: weeks(SIX_DIGITS) });
  const view = await render(<WorkoutScreen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy());
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

describe('VOLUME-EXACT-M t5: at 320 pt wide, six-digit labels stay on one line in their columns', () => {
  // FIX-1096-1 (LO B1, C1): 32 pt left no space between two weeks and drew six digits at 7.7 pt.
  // VOLUME-8-WEEKS-M: with no side axis the weeks have the card's whole 272 pt, six of them at 42 pt or more.
  it('member (layout): nothing stands beside the weeks and each week\'s column is 45.3 pt (six whole weeks in 272 pt)', async () => {
    const view = await show();
    expect(labels(view).map((x) => x.box)).toEqual(Array(8).fill(272 / 6));
  });

  it('member (t5): every label is one line and shrinks to fit, never below a size where it would not fit', async () => {
    const view = await show();
    const l = labels(view);
    expect(l.map((x) => x.text)).toEqual([
      '', '100,000', '234,567', '345,678', '456,789', '567,890', '678,901', '999,999',
    ]);
    let shrinks = 0;
    for (const { text, box, node } of l) {
      if (!text) continue;
      const p = node.props ?? {};
      const s = flat(node);
      // HOME-NUMBERS-M: never on an iPhone, which can draw a text that shrinks at 4 pt (ui/text/FitText).
      expect({ text, numberOfLines: p.numberOfLines, adjustsFontSizeToFit: p.adjustsFontSizeToFit })
        .toEqual({ text, numberOfLines: 1, adjustsFontSizeToFit: false });
      const min = p.minimumFontScale as number;
      expect(min).toBeGreaterThan(0);
      expect(min).toBeLessThanOrEqual(1);
      const size = s.fontSize ?? NaN;
      // FIX-977-2 (LO C1): the size the longest number needs in its week less 4 pt (9.9 pt), not 11 for each to shrink from.
      expect(size).toBeCloseTo((272 / 6 - 4) / (6 * 0.648 + 0.269), 6);
      expect(p.maxFontSizeMultiplier).toBe(1);
      expect(widthAt(text, size, s.letterSpacing ?? 0)).toBeLessThanOrEqual(box);
      // At the smallest size it may reach, the label fits its column.
      expect(widthAt(text, size * min, s.letterSpacing ?? 0)).toBeLessThanOrEqual(box);
      if (widthAt(text, 11, s.letterSpacing ?? 0) > box) shrinks += 1;
    }
    // The seven six-digit labels are wider than their 45.3 pt boxes at 11 pt, so the smaller size is what keeps them whole.
    expect(shrinks).toBe(7);
  });
});
