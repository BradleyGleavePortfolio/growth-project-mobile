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
  jest.clearAllMocks();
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
    /** A new box of the phone's own is told its layout even in the old place; the harness knows a box by its name alone. */
    forget: () => { heard.delete('answer'); },
    sees: (words: RegExp) => {
      const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
      const [p] = [...placed.values()].filter(({ part }) => part.type === 'Text' && words.test(said(part))).slice(-1);
      if (!p) return 'not there';
      const top = p.y - placed.get(content!)!.y - y;
      return top >= -0.5 && top + p.height <= placed.get(scroll!)!.height + 0.5 ? 'in sight' : 'out of sight';
    },
    turn: async (id: string, date: Date) => { await act(async () => { view.getByTestId(id).props.onValueChange(null, date); }); await settle(); },
    done: async (id: string) => { await act(async () => { await jest.advanceTimersByTimeAsync(500); }); await fireEvent.press(view.getByTestId(`${id}-done`)); await settle(); },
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


const clock = (hour: number) => new Date(2000, 0, 1, hour, 0);
const REFUSAL = /save weekly availability/;
describe.each([[375, 667, 1], [390, 844, 1.3]])('LO walk, %i by %i, text at %d', (...phone) => {
  it('LO-1 a refusal stands: a window added and removed above, wheels opened, turned and closed: the page stays; the same words again come in sight', async () => {
    api.setAvailability.mockRejectedValue(refused);
    const p = await onPage(hours, ...phone);
    await p.press(SAVE);
    expect(p.sees(REFUSAL)).toBe('in sight');
    p.drag(0);
    const at: number[] = [];
    await p.press('Add window'); at.push(p.at());
    await p.press('Remove window'); at.push(p.at());
    expect(at).toEqual([0, 0]);
    await p.press(START);
    const opened = p.at();
    expect(p.shows(START, 'hours-wheels-done')).toEqual([true, true]);
    await p.turn('hours-wheels', clock(8)); at.push(p.at() - opened);
    await p.done('hours-wheels'); at.push(p.at() - opened);
    expect([at, p.sees(REFUSAL)]).toEqual([[0, 0, 0, 0], 'out of sight']);
    p.forget();
    await p.press(SAVE);
    expect(p.sees(REFUSAL)).toBe('in sight');
  });

  it('LO-2 "Saved.": in sight; wheels opened and closed above it leave the page; the next Save says it in sight again', async () => {
    const p = await onPage(hours, ...phone);
    await p.press(START); await p.turn('hours-wheels', clock(8)); await p.done('hours-wheels');
    await p.press(SAVE);
    expect(p.sees(/^Saved\.$/)).toBe('in sight');
    p.drag(0);
    await p.press(START);
    const opened = p.at();
    await p.done('hours-wheels');
    expect([p.at(), p.sees(/^Saved\.$/)]).toEqual([opened, 'out of sight']);
    await p.press('Add window');
    expect([p.at(), p.sees(/^Saved\.$/)]).toEqual([opened, 'not there']);
    p.forget();
    await p.press(SAVE);
    expect(p.sees(/^Saved\.$/)).toBe('in sight');
  });

  it('LO-3 suspect: refused by the server, then "Fix the times": Remove on the wrong row brings the old refusal back; the page stays', async () => {
    api.setAvailability.mockRejectedValue(refused);
    const p = await onPage(hours, ...phone);
    await p.press(SAVE);
    p.drag(0);
    await p.press('Monday, end time'); await p.turn('hours-wheels', clock(8)); await p.done('hours-wheels');
    p.forget();
    await p.press(SAVE);
    expect(p.sees(/^Fix the times/)).toBe('in sight');
    p.drag(0);
    p.forget();
    await p.press('Remove window');
    expect([p.at(), p.sees(REFUSAL)]).toEqual([0, 'out of sight']);
  });

  const three = { sessions: Array(3).fill({ status: 'scheduled', start_at: '2026-12-23T18:00:00Z', end_at: '2026-12-23T19:00:00Z' }) } as unknown as CoachCalendar;
  it('LO-4 Time off: the sessions come while the calendar is open: calendar, date and Done stay in sight, after Done too', async () => {
    let answer: (c: CoachCalendar) => void = () => undefined;
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const p = await onPage(<CoachTimeOffScreen />, ...phone);
    await p.press(ADD);
    expect(p.shows('time-off-told')).toEqual([true]);
    p.drag(0);
    await p.press('Date');
    const opened = p.at();
    await act(async () => answer(three));
    await p.settle();
    expect([p.at(), p.shows('Date', 'time-off-picker-done'), p.view.queryAllByText(/3.sessions still stand that day\. Move or cancel them in Calendar\.$/).length]).toEqual([opened, [true, true], 1]);
    await p.done('time-off-picker');
    expect(p.at()).toBeLessThanOrEqual(opened);
  });

  it('LO-5 Time off: the longer answer is whole in sight; the same day twice more says "is off already." in sight each time', async () => {
    api.getCoachCalendar.mockResolvedValue(three);
    api.createAvailabilityOverride.mockImplementation(async (input) => {
      const row = { id: 'o', coach_id: 'coach-1', date: input.date, kind: 'holiday', start_minute: null, end_minute: null, note: null } as unknown as AvailabilityOverride;
      api.listMyAvailabilityOverrides.mockResolvedValue([row]);
      return row;
    });
    const p = await onPage(<CoachTimeOffScreen />, ...phone);
    await p.press(ADD);
    expect([p.shows('time-off-told'), p.sees(/still stand that day/)]).toEqual([[true], 'in sight']);
    for (let n = 0; n < 2; n++) {
      p.drag(0);
      p.forget();
      await p.press(ADD);
      expect([p.sees(/^Wed, Dec 23 is off already\.$/), api.createAvailabilityOverride.mock.calls.length]).toEqual(['in sight', 1]);
    }
  });
});
