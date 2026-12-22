/**
 * FIX-1096-1 (m#1096 audit round 1, LO B1, C1 and F1, LS B1 and B2) and VOLUME-8-WEEKS-M (owner #ALM-E167, "all 8 weeks
 * no side numbers"): every number on the Train tab's Training volume chart can be read on a phone, and all eight weeks are
 * in view. On 390, 375, 360 and 320 pt wide phones, with text at 100% and 130%, for a steady client (24,000 to 27,000 lb
 * every week), weeks at 50 to 80% of the best one, a client under 10,000 lb a week, six-digit weeks, a first week, two
 * weeks in, an empty week, a best week that was the first of the eight, a client back after six weeks off, and weeks that
 * cross 10,000 lb:
 * r1: no two numbers are closer than 3 pt;
 * r2: each number sits on its own bar (within 3 pt), and no bar is drawn over its number;
 * r3: no number is drawn under 9 pt;
 * r4: no number is cut by the chart's edges, and this week (W8) is on show when the tab opens;
 * r5: the chart opens at its right end and comes to rest on whole weeks;
 * r6: all eight weeks are in view, but where a number would go under 9 pt: over 100,000 lb a week at 375 and 360 wide
 *     (seven), and at 320 wide over 10,000 lb (seven) and over 100,000 lb (six);
 * r7: with all eight in view the chart fills the card and does not slide or spring under a finger;
 * r8: the chart draws, and a screen reader reads, each week's number and then its name, W1 to W8, and nothing else;
 * r9 (FIX-977-2, LO C1): all the week numbers are drawn at one size, the one the longest needs, at any text size, so a
 *     lighter week never reads bigger than a heavier one ("98,760" at 11 pt beside "104,220" at 9.3 pt);
 * r10 (FIX-977-2): with smaller text on the phone (85%) no number goes under 9 pt either;
 * r11 (FIX-977-2): the space beside the numbers takes nothing from the week names, so larger text breaks "W8" no sooner;
 * r12 (FIX-977-2, LO N): this week's bar is the green one and the seven others are not.
 *
 * The phone's layout, not the web preview's (the web places this chart differently): React Native 0.85.3 lays a screen
 * out with Yoga and YGErrataAll (YogaLayoutableShadowNode.cpp:604), so a week's column that holds a `flex: 1` child is as
 * tall as the row's room, its number at the top, and the bar runs up from the bottom of its track whatever is above it.
 * A column with no `flex` child is as tall as its parts and stands on the row's bottom edge. `placed` below does that sum
 * from the rendered styles; it was checked against the engine itself, compiled from node_modules, for these clients.
 *
 * A number's width is its Inter Medium tabular advances (digit 0.648 em, comma 0.269 em) at its own size x the text size (no
 * more than its maxFontSizeMultiplier), or the room it has when that is less (adjustsFontSizeToFit). A phone shrinks as far as that takes: it does not read
 * minimumFontScale, so the 9 pt floor has to come from the room.
 */
import React from 'react';
import * as ReactNative from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { lightTokens } from '../../../theme/tokens';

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

const { AppState, ScrollView, StyleSheet } = ReactNative;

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
  ['50 to 80% of the best', [15200, 17850, 16400, 18900, 17300, 24600, 16900, 16850]],
  ['six digits', [98760, 104220, 110045, 99310, 120400, 126415, 118900, 122350]],
  ['first week', [0, 0, 0, 0, 0, 0, 0, 3240]],
  ['an empty week', [24000, 25350, 26100, 0, 26250, 24600, 26900, 27000]],
  ['under 10,000 lb', [7980, 8450, 9120, 8875, 9990, 9015, 8760, 9340]],
  ['two weeks in', [0, 0, 0, 0, 0, 0, 15200, 16850]],
  ['best week first', [24600, 15200, 14100, 13900, 15000, 14200, 13800, 14500]],
  ['back after six weeks off', [21000, 24600, 0, 0, 0, 0, 0, 0]],
  ['weeks that cross 10,000 lb', [8450, 9120, 9990, 10240, 11020, 9760, 10870, 9990]],
];
/** Weeks in view when the tab opens, by phone width: heaviest week under 10,000 lb, under 100,000 lb, and over. */
const IN_VIEW: Record<number, [number, number, number]> = { 390: [8, 8, 8], 375: [8, 8, 7], 360: [8, 8, 7], 320: [8, 7, 6] };
const weeksInView = (width: number, lbs: number[]) => IN_VIEW[width][Math.max(...lbs) < 10000 ? 0 : Math.max(...lbs) < 100000 ? 1 : 2];

type Node = { props?: Record<string, unknown>; children?: Array<Node | string> | null };
type Style = Record<string, number | undefined>;
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
const all = (n: Node): Node[] => [n, ...kids(n).flatMap(all)];
const text = (n: Node) => (n.children ?? []).filter((c): c is string => typeof c === 'string').join('');
const flat = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as Style;
const side = (s: Style, k: 'padding' | 'margin', edge: 'Left' | 'Right' | 'Top' | 'Bottom') =>
  s[`${k}${edge}`] ?? s[`${k}${edge === 'Left' || edge === 'Right' ? 'Horizontal' : 'Vertical'}`] ?? s[k] ?? 0;
const across = (s: Style, k: 'padding' | 'margin') => side(s, k, 'Left') + side(s, k, 'Right');

const em = (t: string) => [...t].reduce((w, ch) => w + (ch === ',' ? 0.269 : 0.648), 0);
/** The text size as this text takes it: a cap (maxFontSizeMultiplier) holds larger text, and its line, down. */
const taken = (n: Node, scale: number) => Math.min(scale, (n.props?.maxFontSizeMultiplier as number | undefined) || Infinity);
/** A number's drawn width and size in `room` pt. */
function drawn(label: Node, room: number, scale: number) {
  const s = flat(label);
  const own = Math.min(room - across(s, 'margin'), s.width ?? Infinity, s.maxWidth ?? Infinity) - across(s, 'padding');
  const natural = em(text(label)) * (s.fontSize ?? NaN) * taken(label, scale);
  const width = label.props?.adjustsFontSizeToFit ? Math.min(natural, own) : natural;
  return { width, size: width / em(text(label)) };
}
/** A part of a column down the page: a line of text at the text size, a set height, or its children. */
function tall(n: Node, scale: number): number {
  const s = flat(n);
  if (typeof s.height === 'number') return s.height;
  const inside = typeof s.lineHeight === 'number' ? (text(n) ? s.lineHeight * taken(n, scale) : 0) : kids(n).reduce((h, k) => h + tall(k, scale), 0);
  return Math.max(s.minHeight ?? 0, inside + side(s, 'padding', 'Top') + side(s, 'padding', 'Bottom'));
}

/** The chart in the card's `chartWidth` pt, as the phone's layout engine places it (y 0 is the top edge of the bars). */
function placed(root: Node, chartWidth: number, scale: number, atEnd: boolean) {
  const isWeek = (n: Node) => kids(n).some((k) => /^W\d$/.test(text(k)));
  const row = all(root).find((n) => kids(n).length === 8 && kids(n).every(isWeek)) as Node;
  const scroller = all(root).find((n) => n.props?.horizontal === true && all(n).includes(row)) as Node;
  const chart = all(root).find((n) => kids(n).includes(scroller)) as Node;
  // The scroller has the room its neighbours in the chart, the chart's padding and its own margin leave (since the side
  // numbers went, that is the card's whole width).
  const view = chartWidth - across(flat(chart), 'padding') - across(flat(scroller), 'margin')
    - kids(chart).filter((n) => n !== scroller).reduce((w, n) => w + (flat(n).width ?? NaN), 0);
  const r = flat(row);
  const room = (r.height as number) - side(r, 'padding', 'Top') - side(r, 'padding', 'Bottom');
  const between = r.columnGap ?? r.gap ?? 0;
  const pitch = (flat(kids(row)[0]).width as number) + between;
  const content = pitch * 8 - between;
  const offset = atEnd ? Math.max(0, content - view) : 0;

  const numbers = kids(row).map((column, i) => {
    const s = flat(column);
    const parts = kids(column);
    const week = parts.findIndex((k) => /^W\d$/.test(text(k)));
    const [label, track] = [parts[0], parts[week - 1]];
    const gap = s.rowGap ?? s.gap ?? 0;
    const heights = parts.map((p) => tall(p, scale));
    const outer = parts.map((p, k) => heights[k] + side(flat(p), 'margin', 'Top') + side(flat(p), 'margin', 'Bottom'));
    const stretch = parts.findIndex((p) => (flat(p).flex ?? flat(p).flexGrow ?? 0) > 0);
    if (stretch >= 0) {
      const rest = outer.reduce((h, x, k) => h + (k === stretch ? 0 : x), 0) + gap * (parts.length - 1);
      outer[stretch] = Math.max(0, room - rest);
    }
    const height = outer.reduce((h, x) => h + x, 0) + gap * (parts.length - 1);
    const top = room - height;
    const trackBottom = top + outer.slice(0, week).reduce((h, x) => h + x, 0) + gap * (week - 1);
    const roomFor = (s.width as number) - across(s, 'padding');
    const d = drawn(label, roomFor, scale);
    const middle = i * pitch + (s.width as number) / 2 - offset;
    return {
      text: text(label), size: d.size, sizeAt: (k: number) => drawn(label, roomFor, k).size, left: middle - d.width / 2, right: middle + d.width / 2,
      top, bottom: top + heights[0], barTop: trackBottom - (flat(kids(track)[0]).height as number),
    };
  });
  const inView = kids(row).flatMap((c, i) => (i * pitch - offset > -0.01 && i * pitch + (flat(c).width as number) - offset < view + 0.01 ? [`W${i + 1}`] : []));
  // Every line of text in the chart, in the order a screen reader takes them (an empty one is not read), and what is hidden from it.
  const read = all(chart).map(text).filter((t) => t !== '');
  const hidden = all(chart).filter(({ props: p = {} }) => p.accessible === false || p.accessibilityElementsHidden === true || p['aria-hidden'] === true
    || /^no/.test(String(p.importantForAccessibility ?? ''))).length;
  // What a week name has across before it breaks onto a second line.
  const nameRooms = kids(row).map((column) => {
    const name = flat(kids(column).find((k) => /^W\d$/.test(text(k))) as Node);
    return (flat(column).width as number) - across(flat(column), 'padding') - across(name, 'margin') - across(name, 'padding');
  });
  const colours = kids(row).map((column) => {
    const parts = kids(column);
    const bar = kids(parts[parts.findIndex((k) => /^W\d$/.test(text(k))) - 1])[0];
    return (StyleSheet.flatten(bar.props?.style as never) as { backgroundColor?: string }).backgroundColor;
  });
  return { numbers: numbers.filter((n) => n.text !== ''), view, pitch, content, inView, read, hidden, nameRooms, colours };
}

const PHONES = [390, 375, 360, 320];
type Shot = { client: string; lbs: number[]; scale: number; chart: ReturnType<typeof placed> };
type Opened = { toEnd: unknown[][]; snap: unknown; springs: unknown };
const seen = new Map<number, Promise<{ shots: Shot[]; opened: Opened[] }>>();
// The first test of each width loads the screen again and renders ten clients; the default 5 s is short on a busy machine.
jest.setTimeout(60000);

/** Every client on a phone `width` pt wide, at 100% and 130% text (rendered once per width, shared by all but r10). */
function phone(width: number) {
  const shared = seen.get(width) ?? renderAll(width);
  seen.set(width, shared);
  return shared;
}
async function renderAll(width: number) {
  const Screen = screenAt(width);
  const shots: Shot[] = [];
  const opened: Opened[] = [];
  for (const [client, lbs] of CLIENTS) {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockClear();
    mockGetAll.mockResolvedValue({ data: weeks(lbs) });
    const view = await render(<Screen />);
    await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy(), { timeout: 10000 });
    const root = view.toJSON() as unknown as Node;
    const scroller = all(root).find((n) => n.props?.horizontal === true && all(n).some((k) => text(k) === 'W8')) as Node;
    // The phone reports the row's size once it is laid out.
    await fireEvent(view.getByText('W8'), 'contentSizeChange', 0, 0);
    const calls = toEnd.mock.calls.map((c) => [...c]);
    // Not set, a sideways list springs under a finger on an iPhone even when it has nowhere to go (ScrollView.js:1753).
    opened.push({ toEnd: calls, snap: scroller.props?.snapToInterval, springs: scroller.props?.alwaysBounceHorizontal ?? true });
    for (const scale of [1, 1.3]) shots.push({ client, lbs, scale, chart: placed(root, width - 48, scale, calls.length > 0) });
    await view.unmount();
  }
  return { shots, opened };
}
const faults = (shots: Shot[], find: (c: Shot['chart']) => string[]) =>
  shots.flatMap(({ client, scale, chart }) => find(chart).map((f) => `${client}, ${scale * 100}% text: ${f}`));
const pt = (n: number) => `${n.toFixed(1)} pt`;
/** The numbers in view when the tab opens (0 to `view` across). */
const onShow = (c: Shot['chart']) => c.numbers.filter((n) => n.right > 0.01 && n.left < c.view - 0.01);

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

describe.each(PHONES)('FIX-1096-1, VOLUME-8-WEEKS-M: the Training volume chart on a phone %i pt wide', (width) => {
  it('r1: no two numbers are closer than 3 pt', async () => {
    const { shots } = await phone(width);
    expect(faults(shots, (c) => {
      const n = c.numbers;
      const pairs = n.slice(1).map((b, i) => ({ pair: `${n[i].text} | ${b.text}`, apart: b.left - n[i].right }));
      return pairs.filter((p) => !(p.apart >= 2.99)).map((p) => `${p.pair} ${pt(p.apart)} apart`);
    })).toEqual([]);
  });

  it('r2: each number sits on its own bar, and no bar is drawn over its number', async () => {
    const { shots } = await phone(width);
    expect(faults(shots, (c) => c.numbers.flatMap((n) => {
      const above = n.barTop - n.bottom;
      if (above < -0.01) return [`the bar covers ${pt(-above)} of ${n.text}`];
      return above <= 3 ? [] : [`${n.text} is ${pt(above)} above its bar`];
    }))).toEqual([]);
  });

  it('r3: no number is drawn under 9 pt', async () => {
    const { shots } = await phone(width);
    expect(faults(shots, (c) => c.numbers.filter((n) => !(n.size >= 9)).map((n) => `${n.text} at ${pt(n.size)}`))).toEqual([]);
  });

  it('r4: no number is cut by the chart\'s edges, and this week is on show', async () => {
    const { shots } = await phone(width);
    expect(faults(shots, (c) => [
      ...c.numbers.filter((n) => !(n.top >= -0.01)).map((n) => `${n.text} cut at the top by ${pt(-n.top)}`),
      ...onShow(c).filter((n) => n.left < -0.01 || n.right > c.view + 0.01).map((n) => `${n.text} cut at the side`),
      ...(c.inView.includes('W8') ? [] : ['this week is not on show']),
    ])).toEqual([]);
  });

  it('r5: the chart opens at its right end, without a slide, and rests on whole weeks', async () => {
    const { shots, opened } = await phone(width);
    const at100 = shots.filter((s) => s.scale === 1);
    expect(opened.map(({ toEnd, snap }) => ({ toEnd, snap }))).toEqual(at100.map((s) => ({ toEnd: [[{ animated: false }]], snap: s.chart.pitch })));
    for (const { chart: { view, pitch } } of shots) expect(view / pitch).toBeCloseTo(Math.round(view / pitch), 6);
  });

  it('r6: all eight weeks are in view, but where a number would go under 9 pt', async () => {
    const { shots } = await phone(width);
    const from = (n: number) => ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'].slice(8 - n);
    expect(shots.map(({ client, scale, chart }) => ({ client, scale, inView: chart.inView })))
      .toEqual(shots.map(({ client, scale, lbs }) => ({ client, scale, inView: from(weeksInView(width, lbs)) })));
  });

  it('r7: with all eight in view, the weeks fill the card and nothing slides or springs', async () => {
    const { shots, opened } = await phone(width);
    const all8 = shots.filter((s) => weeksInView(width, s.lbs) === 8);
    expect(all8.length).toBeGreaterThan(0);
    expect(all8.map((s) => ({ client: s.client, view: s.chart.view, content: +s.chart.content.toFixed(6) })))
      .toEqual(all8.map((s) => ({ client: s.client, view: width - 48, content: width - 48 })));
    expect(opened.map((o) => o.springs)).toEqual(CLIENTS.map(() => false));
  });

  it('r8: the chart reads each week\'s number and then its name, W1 to W8, and nothing else', async () => {
    const { shots } = await phone(width);
    expect(shots.map(({ client, chart }) => ({ client, read: chart.read, hidden: chart.hidden }))).toEqual(shots.map(({ client, lbs }) => ({
      client, read: lbs.flatMap((lb, i) => [...(lb > 0 ? [lb.toLocaleString('en-US')] : []), `W${i + 1}`]), hidden: 0,
    })));
  });

  it('r9: all the week numbers are drawn at one size, the one the longest needs, at any text size', async () => {
    const { shots } = await phone(width);
    const at100 = shots.filter((s) => s.scale === 1);
    expect(at100.flatMap(({ client, chart: { numbers, pitch } }) => {
      const longest = Math.max(...numbers.map((n) => em(n.text)));
      return [1, 1.15, 1.3, 1.5, 2].flatMap((k) => {
        // The longest number's own size, as before this round: 11 pt x the text size, or its week less 4 pt when that is less.
        const size = Math.min(11 * k, (pitch - 4) / longest);
        return numbers.filter((n) => !(Math.abs(n.sizeAt(k) - size) < 0.01))
          .map((n) => `${client}, ${Math.round(k * 100)}% text: ${n.text} at ${pt(n.sizeAt(k))}, not ${pt(size)}`);
      });
    })).toEqual([]);
  });

  it('r10: with smaller text on the phone (85%), no number is drawn under 9 pt', async () => {
    const small = jest.spyOn(ReactNative.PixelRatio, 'getFontScale').mockReturnValue(0.85);
    const Screen = screenAt(width);
    for (const [client, lbs] of CLIENTS.filter(([c]) => c === 'steady' || c === 'six digits')) {
      mockGetAll.mockResolvedValue({ data: weeks(lbs) });
      const view = await render(<Screen />);
      await waitFor(() => expect(view.getByText('Training volume')).toBeTruthy(), { timeout: 10000 });
      const { numbers } = placed(view.toJSON() as unknown as Node, width - 48, 0.85, false);
      expect(numbers).toHaveLength(8);
      expect(numbers.filter((n) => !(n.size >= 9)).map((n) => `${client}: ${n.text} at ${pt(n.size)}`)).toEqual([]);
      await view.unmount();
    }
    small.mockRestore();
  });

  it('r11: each week name has its week\'s whole width', async () => {
    const { shots } = await phone(width);
    expect(shots.map(({ client, chart }) => ({ client, rooms: chart.nameRooms })))
      .toEqual(shots.map(({ client, chart }) => ({ client, rooms: Array(8).fill(chart.pitch) })));
  });
});

it('r12: this week\'s bar is the green one and the seven others are not', async () => {
  const { shots } = await phone(390);
  const { accent, textMuted } = lightTokens;
  expect(accent).not.toBe(textMuted);
  expect(shots.map(({ client, chart }) => ({ client, colours: chart.colours })))
    .toEqual(shots.map(({ client }) => ({ client, colours: [...Array(7).fill(textMuted), accent] })));
});
