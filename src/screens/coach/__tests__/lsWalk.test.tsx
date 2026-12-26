/**
 * growth-project-mobile#1265, round 1: an answer over the button is looked at once, as it comes. A phone sends onLayout to a
 * part whose place alone is another one (react-native 0.85.3, BaseViewEventEmitter.cpp, onLayout: the whole frame is compared),
 * a browser only when its size is. So whatever opens or grows above a standing answer must not carry the page down to it.
 * The real pages, hooks, picker and bringInSight; the places come from the phone's own layout engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, Dimensions, View } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { AvailabilityOverride, AvailabilityWindow, CoachCalendar } from '../../../api/schedulingApi';

jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) => {
  const size = props.display === 'inline' ? { width: 295, height: 380 } : { width: 290, height: 216 };
  return require('react').createElement(require('react-native').View, { ...props, style: [props.style, size] });
} }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(async () => undefined), softImpact: jest.fn(async () => undefined) } }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/New_York',
  schedulingApi: {
    getAvailability: jest.fn(), setAvailability: jest.fn(), getOpenSlots: jest.fn(), listMyAvailabilityOverrides: jest.fn(),
    createAvailabilityOverride: jest.fn(), deleteAvailabilityOverride: jest.fn(), getCoachCalendar: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const win = (day_of_week: number, start_minute: number, end_minute: number) =>
  ({ id: `${day_of_week}-${start_minute}`, coach_id: 'coach-1', day_of_week, start_minute, end_minute, session_type_id: null }) as AvailabilityWindow;
const refused = { response: { status: 500, data: {} } };
const [BAR, TABS] = [108, 64]; // an iPhone SE: the clock, the bar; under the page the tab bar
const [START, SAVE, ADD] = ['Monday, start time', 'Save availability', 'Add time off'];
const PARTS = ['parentElement', 'previousElementSibling', 'measureLayout'] as const;
const before = PARTS.map((name) => Object.getOwnPropertyDescriptor(View.prototype, name));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [] });
  api.getAvailability.mockResolvedValue([1, 2, 3, 4, 5].map((day) => win(day, 540, 1020)));
  api.setAvailability.mockImplementation(async (_id, { windows }) => windows.map((w) => win(w.day_of_week, w.start_minute, w.end_minute)));
  api.listMyAvailabilityOverrides.mockResolvedValue([]);
  api.createAvailabilityOverride.mockImplementation(async (input) => ({ id: 'o', date: input.date }) as AvailabilityOverride);
  api.getCoachCalendar.mockResolvedValue({ sessions: [] } as unknown as CoachCalendar);
});
afterEach(async () => {
  await cleanup();
  PARTS.forEach((name, i) => { if (before[i]) Object.defineProperty(View.prototype, name, before[i]); else delete (View.prototype as unknown as Record<string, unknown>)[name]; });
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const kids = (part?: Part) => (part?.children ?? []).filter((c): c is Part => typeof c !== 'string');
/** The page between the bar and the tab bar of a phone that is laid out, hears its layout events and scrolls. */
async function onPage(page: React.ReactElement, width: number, height: number, fontScale: number) {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={qc}><View style={{ flex: 1 }}><View style={{ height: BAR }} />{page}<View style={{ height: TABS }} /></View></QueryClientProvider>);
  let [placed, over, spots, heard] = [new Map<Part, Placed>(), new Map<Part, Part>(), new Map<Part, object>(), new Map<string, string>()];
  let [scroll, content]: (Part | undefined)[] = [];
  let y = 0;
  const end = () => Math.max(0, placed.get(content!)!.height - placed.get(scroll!)!.height);
  const spot = (part?: Part): object | null => {
    if (!part || !placed.has(part)) return null;
    const known = spots.get(part);
    if (known) return known;
    const made: object = {
      get parentElement() { return spot(over.get(part)); },
      get previousElementSibling() { const all = kids(over.get(part)); return spot(all[all.indexOf(part) - 1]); },
      measureLayout: (_page: unknown, say: (...n: number[]) => void) => { const [p, c] = [placed.get(part)!, placed.get(content!)!]; say(p.x - c.x, p.y - c.y, p.width, p.height); },
      ...(part === scroll ? { scrollTop: y, clientHeight: placed.get(part)!.height, getInnerViewRef: () => spot(content), scrollTo: (to: { y: number }) => { y = Math.min(to.y, end()); } } : null),
    };
    spots.set(part, made);
    return made;
  };
  const own = (me: View) => {
    const { onLayout } = me.props;
    return spot([...placed.keys()].find((part) => !!onLayout && part.props.onLayout === onLayout)) as Record<string, unknown> | null;
  };
  Object.defineProperties(View.prototype, {
    parentElement: { configurable: true, get(this: View) { return own(this)?.parentElement ?? null; } },
    previousElementSibling: { configurable: true, get(this: View) { return own(this)?.previousElementSibling ?? null; } },
    measureLayout: { configurable: true, writable: true, value(this: View, page_: unknown, say: () => void) { (own(this)?.measureLayout as (a: unknown, b: unknown) => void)?.(page_, say); } },
  });
  /** Lays the page out and tells every part that asked and whose frame in its parent is another one, till all is still. */
  const settle = async () => {
    for (let still = false, turns = 0; !still && turns < 8; turns++) {
      await act(async () => { await jest.advanceTimersByTimeAsync(60); });
      const root = view.toJSON() as unknown as Part;
      placed = new Map(onPhone([root], size).map((p) => [p.part, p]));
      over = new Map();
      const walk = (part: Part) => kids(part).forEach((c) => { over.set(c, part); walk(c); });
      walk(root);
      scroll = [...placed.keys()].find((part) => /ScrollView/.test(part.type));
      content = kids(scroll).find((c) => !/RefreshControl/.test(c.type));
      y = Math.min(y, end());
      spots = new Map();
      const now = new Map<string, string>();
      const news: (() => void)[] = [];
      for (const [part, p] of placed) {
        const { onLayout, testID } = part.props;
        if (part.type !== 'View' || typeof onLayout !== 'function') continue;
        const box = placed.get(over.get(part)!)!;
        const layout = { x: p.x - box.x, y: p.y - box.y, width: p.width, height: p.height };
        const key = String(testID ?? 'answer');
        now.set(key, JSON.stringify(layout));
        if (heard.get(key) !== now.get(key)) news.push(() => onLayout({ nativeEvent: { layout } }));
      }
      heard = now;
      still = news.length === 0;
      await act(async () => { news.forEach((tell) => tell()); });
    }
  };
  await settle();
  const find = (name: string) => [...placed.values()].find(({ part }) => part.props.accessibilityLabel === name || part.props.testID === name)!;
  return {
    view, settle, at: () => Math.round(y),
    drag: (to: number) => { y = Math.min(to, end()); spots = new Map(); },
    press: async (name: string, n = 0) => { await fireEvent.press(view.getAllByRole('button', { name })[n]); await settle(); },
    /** Whether each of them stands whole between the bar and the tab bar. */
    shows: (...names: string[]) => names.map((name) => {
      const [p, room] = [find(name), placed.get(scroll!)!];
      const top = p.y - placed.get(content!)!.y - y;
      return top >= -0.5 && top + p.height <= room.height + 0.5;
    }),
  };
}
const hours = <CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />;

const Hours = hours;
const MON2 = 'Monday, end time';
const top = (p: Awaited<ReturnType<typeof onPage>>) => p.at();
const three = { sessions: Array(3).fill({ status: 'scheduled', start_at: '2026-12-23T18:00:00Z', end_at: '2026-12-23T19:00:00Z' }) } as unknown as CoachCalendar;

describe.each([[375, 667, 1], [320, 568, 1.3], [390, 844, 2]])('LS2 walk, %i by %i, text at %d', (...phone) => {
  it('W1: the first answer is in sight; wheels opened, turned, closed and a window added leave the page; the same refusal pressed again is in sight', async () => {
    api.setAvailability.mockRejectedValue(refused);
    const p = await onPage(Hours, ...phone);
    p.drag(9999);
    await p.press(SAVE);
    const inSight = () => {
      const box = p.view.getByText(/save weekly availability/);
      return !!box;
    };
    expect(inSight()).toBe(true);
    p.drag(0);
    await p.press(START);
    const open = top(p);
    await act(async () => { p.view.getByTestId('hours-wheels').props.onValueChange({}, new Date(2000, 0, 1, 8)); });
    await p.settle();
    expect(top(p)).toBe(open);
    await p.press(START);
    expect(top(p)).toBeLessThan(600 * phone[2]);
    p.drag(0);
    await p.press('Add window');
    expect(top(p)).toBe(0);
    p.drag(9999);
    await p.press(SAVE);
    expect(p.shows(SAVE)).toEqual([true]);
    p.drag(0);
    await p.settle();
    expect(top(p)).toBe(0);
  });

  it('W2: a refusal of the server, then wrong hours, then Remove: the refusal of before is no new answer and the page stays', async () => {
    api.setAvailability.mockRejectedValue(refused);
    const said: string[] = [];
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation((w) => { said.push(w); });
    const p = await onPage(Hours, ...phone);
    p.drag(9999);
    await p.press(SAVE);
    p.drag(0);
    await p.press(MON2);
    await act(async () => { p.view.getByTestId('hours-wheels').props.onValueChange({}, new Date(2000, 0, 1, 8)); });
    await p.press(MON2);
    p.drag(9999);
    await p.press(SAVE);
    expect(p.view.queryAllByText(/^Fix the times/)).toHaveLength(1);
    p.drag(0);
    said.length = 0;
    await p.press('Remove window');
    expect({ page: top(p) < 300 ? 'at Monday' : `at ${top(p)}`, said }).toEqual({ page: 'at Monday', said: [] });
  });

  it('W3: time off: the answer grows and is whole in sight; then the page is the coach\'s, over calendar and Done', async () => {
    let tell: (c: CoachCalendar) => void = () => undefined;
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { tell = ok; }));
    const p = await onPage(<CoachTimeOffScreen />, ...phone);
    p.drag(9999);
    await p.press(ADD);
    expect(p.shows('time-off-told')).toEqual([true]);
    await act(async () => tell(three));
    await p.settle();
    expect(p.view.queryAllByText(/3.sessions still stand/)).toHaveLength(1);
    expect(p.shows('time-off-told')).toEqual([true]);
    p.drag(0);
    await p.press('Date');
    const at = top(p);
    expect(p.shows('Date')).toEqual([true]);
    await p.press('Date');
    expect(top(p)).toBeLessThanOrEqual(at);
  });

  it('W4: time off: both the answer and its longer form come while the calendar is open: the calendar stays, then and after it is closed', async () => {
    let done: (row: AvailabilityOverride) => void = () => undefined;
    let tell: (c: CoachCalendar) => void = () => undefined;
    api.createAvailabilityOverride.mockImplementation(() => new Promise((ok) => { done = ok; }));
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { tell = ok; }));
    const p = await onPage(<CoachTimeOffScreen />, ...phone);
    p.drag(9999);
    await p.press(ADD);
    p.drag(0);
    await p.press('Date');
    const at = top(p);
    await act(async () => done({ id: 'o', date: '2026-12-23' } as AvailabilityOverride));
    await p.settle();
    expect([p.view.queryAllByText(/^Time off added/).length, top(p)]).toEqual([1, at]);
    await act(async () => tell(three));
    await p.settle();
    expect(top(p)).toBe(at);
    await p.press('Date');
    expect(top(p)).toBeLessThanOrEqual(at);
  });
});
