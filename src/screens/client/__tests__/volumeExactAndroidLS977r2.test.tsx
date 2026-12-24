/**
 * LS-977-r2 B1 (growth-project-mobile#977): on an Android phone, a week number that has to shrink must still be drawn whole.
 * Red at head bcf04770: a client at 24,000 to 27,000 lb a week on a 360 dp wide phone reads "24,00", "25,35" ... "27,00".
 *
 * Why: React Native 0.85.3 shrinks a number twice on Android. While it lays the screen out it fits the number to the room
 * inside the label's padding (TextLayoutManager.kt, measureText). When it draws, it starts again from the full size and
 * fits the number to getWidth(), the label's whole width with its own padding counted in (ReactTextView.java:350-352), and
 * then draws it inside the padding. The label has 2 pt of padding on each side, so the number is drawn up to 4 pt too wide
 * for its line, breaks, and only the first line is on show: the last digit is gone. An iPhone draws inside the padding.
 *
 * `drawnOnAndroid` below is that arithmetic: whole pixels, the halving search and its rounding, one advance per digit. It was
 * checked against React Native's own compiled classes (react-android 0.85.3) drawing with Android 14's text engine: the same
 * numbers whole and the same numbers cut in 264 of 264 cases. Room set aside outside the label (padding on the week's
 * column, or a margin on the label) passes.
 *
 * FIX-977-2: the week numbers now start at a size that fits, which hides that fault wherever the pixels happen to agree, so the
 * last test holds the rule itself: on this screen, a text that shrinks to fit has no side padding of its own.
 */
import React from 'react';
import * as ReactNative from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, clientTutorial: false } }));

const mockUser: { id: string; role: string } = { id: 'c1', role: 'client' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));

const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate, setParams: jest.fn(), getParent: () => ({ navigate: mockNavigate }) };
jest.mock('@react-navigation/native', () => {
  // require, not requireActual: screenAt loads the screen again per width with this file's React.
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

/** WorkoutScreen as a phone `width` pt wide loads it: the chart reads the window's width once, when the file loads. */
function screenAt(width: number): React.ComponentType {
  let screen: React.ComponentType | undefined;
  jest.isolateModules(() => {
    jest.doMock('react', () => React);
    jest.doMock('react-native', () => ReactNative);
    // Read here, inside isolateModules: react-native loads Dimensions on first use, so this is the copy the screen reads.
    jest.spyOn(ReactNative.Dimensions, 'get').mockReturnValue({ width, height: 844, scale: 3, fontScale: 1 });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    screen = require('../WorkoutScreen').default;
  });
  return screen as React.ComponentType;
}

const DAY = 24 * 60 * 60 * 1000;
/** Weeks W1..W8 by their lb: one session three and a half days into the week, one set of N lb x 1; 0 is empty. */
const weeks = (lbs: number[]) => lbs.flatMap((lb, i) => {
  const w = lbs.length - 1 - i;
  return lb > 0 ? [{
    id: `s${w}`, date: new Date(Date.now() - (w * 7 + 3.5) * DAY).toISOString(), workout_name: `Session ${w}`,
    duration_minutes: 30, notes: '',
    exercises: [{ muscle_group: 'chest', exercise_name: 'Bench Press', sets_completed: 1, weight_per_set: [lb], reps_per_set: [1] }],
  }] : [];
});
const CLIENTS: Array<[string, number[]]> = [
  ['steady', [24000, 25350, 26100, 26400, 26250, 24600, 26900, 27000]],
  ['six digits', [98760, 104220, 110045, 99310, 120400, 126415, 118900, 122350]],
  ['under 10,000 lb', [7980, 8450, 9120, 8875, 9990, 9015, 8760, 9340]],
];

type Node = { props?: Record<string, unknown>; children?: Array<Node | string> | null };
type Style = Record<string, number | undefined>;
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
const all = (n: Node): Node[] => [n, ...kids(n).flatMap(all)];
const text = (n: Node) => (n.children ?? []).filter((c): c is string => typeof c === 'string').join('');
const flat = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as Style;
const across = (s: Style, k: 'padding' | 'margin') => (s[`${k}Left`] ?? s[`${k}Horizontal`] ?? s[k] ?? 0) + (s[`${k}Right`] ?? s[`${k}Horizontal`] ?? s[k] ?? 0);

/** Inter Medium tabular advances in whole pixels, as Android lays a line of digits out. */
const advance = (t: string, px: number) => [...t].reduce((w, ch) => w + Math.round((ch === ',' ? 0.2685547 : 0.6479492) * px), 0);
const f32 = Math.fround;
/** TextLayoutManager.adjustSpannableFontToFit: the size in pixels a one-line number ends at for `width` pixels. */
function fit(t: string, start: number, width: number, least: number): number {
  let [low, high, last, size] = [least, start, start, start];
  for (;;) {
    const now = Math.floor((low + high + 1) / 2);
    size = Math.max(Math.trunc(f32(f32(size) * f32(f32(now) / f32(last)))), least);
    if (low === high) return size;
    if (now > least && advance(t, size) > Math.floor(width)) high = high - low === 1 ? low : now;
    else low = now;
    last = now;
  }
}

/** What an Android phone of `density` draws of a week's number at the text size `scale`. */
function drawnOnAndroid(column: Node, label: Node, density: number, scale: number): string {
  const t = text(label);
  const s = flat(label);
  // Room set aside between the column and the label, but the label's own padding.
  const outside = all(column).filter((n) => n !== label && all(n).includes(label)).reduce((w, n) => w + across(flat(n), 'padding'), 0);
  const room = (flat(column).width as number) - outside - across(s, 'margin');
  const pad = across(s, 'padding');
  const start = Math.ceil(f32((s.fontSize as number) * Math.min(scale, (label.props?.maxFontSizeMultiplier as number) || Infinity) * density) - 0.001);
  const least = Math.trunc(4 * density);
  const shrinks = label.props?.adjustsFontSizeToFit === true;
  // The layout: the number's width at the size that fits inside the padding, and the label's width around it.
  const laidOut = shrinks ? fit(t, start, (room - pad) * density, least) : start;
  const width = Math.min(advance(t, laidOut), Math.floor((room - pad) * density)) + Math.ceil(pad * density);
  const inside = width - 2 * Math.floor((pad / 2) * density);
  // The drawing: fitted to the label's whole width, then broken into lines inside its padding.
  const size = shrinks ? fit(t, start, width, least) : start;
  let shown = t;
  if (advance(t, size) > inside) while (advance(shown, size) > inside) shown = shown.slice(0, -1);
  return shown;
}

// Everyday Android phones: width in dp, pixels per dp.
const PHONES: Array<[number, number]> = [[360, 2], [360, 3], [360, 4], [384, 3.75], [392.7272727, 2.75], [411.4285714, 2.625]];
jest.setTimeout(60000);

beforeEach(() => {
  jest.replaceProperty(ReactNative.Platform, 'OS', 'android'); // the number shrinks on Android only (HOME-NUMBERS-M)
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

describe('LS-977-r2 B1: an Android phone draws every week number whole', () => {
  it.each(PHONES)('a phone %d dp wide with %d pixels per dp, text at 100%%, 115%% and 130%%', async (width, density) => {
    const Screen = screenAt(width);
    const cut: string[] = [];
    for (const [client, lbs] of CLIENTS) {
      mockGetAll.mockResolvedValue({ data: weeks(lbs) });
      const view = await render(<Screen />);
      await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy(), { timeout: 10000 });
      const row = all(view.toJSON() as unknown as Node).find((n) => kids(n).length === 8 && kids(n).every((c) => all(c).some((k) => /^W\d$/.test(text(k))))) as Node;
      const numbers = kids(row).map((column) => ({ column, label: all(column).find((n) => /^[\d,]+$/.test(text(n))) as Node }));
      expect(numbers.map((n) => text(n.label))).toEqual(lbs.map((lb) => lb.toLocaleString('en-US')));
      for (const scale of [1, 1.15, 1.3]) {
        for (const { column, label } of numbers) {
          const shown = drawnOnAndroid(column, label, density, scale);
          if (shown !== text(label)) cut.push(`${client}, ${Math.round(scale * 100)}% text: ${text(label)} is drawn as ${shown}`);
        }
      }
      await view.unmount();
    }
    expect(cut).toEqual([]);
  });
});

it('FIX-977-2 guard: on this screen, no text that shrinks to fit has side padding of its own', async () => {
  const Screen = screenAt(360);
  mockGetAll.mockResolvedValue({ data: weeks(CLIENTS[0][1]) });
  const view = await render(<Screen />);
  await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy(), { timeout: 10000 });
  const shrinking = all(view.toJSON() as unknown as Node).filter((n) => n.props?.adjustsFontSizeToFit === true);
  expect(shrinking.length).toBeGreaterThanOrEqual(8);
  const padded = shrinking.flatMap((n) => Object.entries(flat(n))
    .filter(([k, v]) => /^padding(|Horizontal|Left|Right|Start|End|Inline|InlineStart|InlineEnd)$/.test(k) && v !== 0)
    .map(([k, v]) => `${text(n)}: ${k} ${v}`));
  expect(padded).toEqual([]);
});
