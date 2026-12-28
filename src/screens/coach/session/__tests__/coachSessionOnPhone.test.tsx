/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-C-M: the page of one session and the sheet that cancels it, laid out as a phone lays them out (testSupport/phoneScreen.ts):
 * in the room the app has between its bars on three phones, with the text as large as a person can set it.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Platform, View } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: { getClientTimeline: jest.fn(), getClientWeek: jest.fn() } }));
jest.mock('../../../../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: Object.fromEntries(['getSession', 'cancelSession', 'getMyBookingOptions'].map((name) => [name, jest.fn()])),
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { coachApi } from '../../../../services/api';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachSessionScreen from '../CoachSessionScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const reads = coachApi as unknown as { getClientTimeline: jest.Mock; getClientWeek: jest.Mock };
const at = (local: string) => new Date(`2026-10-${local}:00-04:00`).toISOString();
const one = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: 's1', coach_id: 'coach-1', client_id: 'c1', status: 'scheduled', title: 'Check-in call', session_type: { id: 'k', name: 'Check-in call', duration_minutes: 30, archived: false },
  start_at: at('16T13:00'), end_at: at('16T13:30'), video_url: 'https://meet.example.com/a', meeting_link_status: 'ready', client_name: 'Alexandrina Featherstonehaugh', coach_name: 'Sam Doe',
  ended_at: null, end_reason: null, reschedulable: true, cancellable: true, created_at: at('12T09:00'), updated_at: at('12T09:00'), client_time_zone: 'America/Los_Angeles',
  moved_from_start_at: at('15T13:00'), moved_by_role: 'coach', ...over,
}) as CoachingSession;

let client: QueryClient;
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-10-14T13:41:00Z') });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  api.getMyBookingOptions.mockResolvedValue({ coach_id: 'coach-1', cancel_notice_hours: 24 } as never);
  reads.getClientWeek.mockResolvedValue({ data: { week_start: '2026-10-12', today: '2026-10-14', shared: true, assignments: ['12', '13', '14', '16'].map((d) => ({ day: `2026-10-${d}`, completed_at: d === '12' ? at('12T18:00') : null })) } });
  reads.getClientTimeline.mockResolvedValue({ data: { meals: [{ id: 'm', date: '2026-10-13' }], checkIns: [], consent: { food_macros: true } } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

/** The room between the top of the phone and its tabs, and the whole phone, on which the sheet stands. */
const PHONES = [
  { name: 'Android 360 x 640', room: { width: 360, height: 580 }, whole: { width: 360, height: 640 }, insets: { top: 24, bottom: 0, left: 0, right: 0 } },
  { name: 'iPhone SE', room: { width: 375, height: 607 }, whole: { width: 375, height: 667 }, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { name: 'iPhone 14', room: { width: 390, height: 750 }, whole: { width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
];
const SIZES = PHONES.flatMap((phone) => [1, 1.3, 2].map((fontScale) => [`${phone.name}, text at ${fontScale}`, phone, fontScale] as const));

async function mount(session: CoachingSession, phone: (typeof PHONES)[number], fontScale: number, sheet = false) {
  const size = { ...(sheet ? phone.whole : phone.room), scale: 2, fontScale };
  const insets = sheet ? phone.insets : { ...phone.insets, bottom: 0 }; // the tabs keep the edge at the bottom for themselves
  Dimensions.set({ window: size, screen: size });
  api.getSession.mockResolvedValue(session);
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), getState: () => ({ routes: [] }), getParent: () => undefined, addListener: () => () => undefined };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width: size.width, height: size.height } }}>
      <QueryClientProvider client={client}><CoachSessionScreen {...({ navigation, route: { params: { sessionId: 's1' } } } as unknown as React.ComponentProps<typeof CoachSessionScreen>)} /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  const lay = () => onPhone([view.toJSON() as unknown as Part], { ...size, insets });
  const press = async (id: string) => { await fireEvent.press(view.getByTestId(id)); await act(async () => { await jest.advanceTimersByTimeAsync(500); }); };
  return { view, size, lay, press };
}
const within = (all: Placed[], box: Placed) => {
  const own = new Set<unknown>();
  const take = (p: Part | string) => { if (typeof p !== 'string') { own.add(p); (p.children ?? []).forEach(take); } };
  take(box.part);
  return all.filter((p) => own.has(p.part));
};
const named = (all: Placed[], id: string) => all.find((p) => p.part.props.testID === id)!;
const slop = (p: Placed) => { const s = p.part.props.hitSlop as number | { top?: number; bottom?: number } | undefined; return typeof s === 'number' ? 2 * s : (s?.top ?? 0) + (s?.bottom ?? 0); };
const buttons = (all: Placed[]) => all.filter((p) => p.part.props.accessibilityRole === 'button' && p.part.props.accessibilityLabel !== 'Close');
/** Every button is large enough for a finger, and nothing stands over the side of the phone. */
const fits = (all: Placed[], width: number) => {
  expect(buttons(all).filter((b) => b.height + slop(b) < 44 || b.width < 44).map((b) => [b.part.props.accessibilityLabel, b.width, b.height])).toEqual([]);
  expect(all.filter((p) => p.part.type === 'Text' && (p.x < 0 || p.x + p.width > width + 0.5)).map((p) => [p.part.children, p.x, p.width])).toEqual([]);
};
/** How high the words of a refusal in the sheet are, and how much of them stands in sight. */
const refusal = (all: Placed[]) => {
  const words = named(all, 'cancel-refused');
  return [words.height, all.filter((p) => /ScrollView/.test(p.part.type) && within(all, p).includes(words)).slice(-1)[0].height];
};
/** The room the scroll area has for what does not stand still. */
const scroll = (all: Placed[]) => all.find((p) => /ScrollView/.test(p.part.type))!;

describe.each(SIZES)('%s', (_name, phone, fontScale) => {
  it.each<[string, Partial<CoachingSession>, string[]]>([
    ['confirmed', {}, ['coach-move-session-s1']],
    ['requested', { status: 'requested', moved_by_role: 'client' }, ['coach-decline-s1', 'coach-approve-s1']],
    ['ended', { start_at: at('14T09:00'), end_at: at('14T09:30') }, []],
  ])('the page, %s: its buttons stand on the screen, and there is room to scroll over them', async (_state, change, ids) => {
    const p = await mount(one(change), phone, fontScale);
    const all = p.lay();
    fits(all, p.size.width);
    const list = scroll(all);
    expect(list.height).toBeGreaterThan(p.size.height * 0.4);
    const moving = within(all, list);
    const foot = buttons(all).filter((b) => !moving.includes(b));
    expect(foot.length).toBe(ids.length || 2);
    for (const id of ids) expect(foot).toContain(named(all, id));
    expect(foot.filter((b) => b.y < list.y + list.height || b.y + b.height > p.size.height)).toEqual([]);
  });

  it('the sheet: Keep it and Cancel session stand on the screen, also under a refusal; its words scroll', async () => {
    const p = await mount(one(), phone, fontScale, true);
    await p.press('coach-cancel-session-s1');
    const look = () => {
      const all = p.lay();
      const sheet = named(all, 'cancel-sheet');
      const inner = within(all, sheet);
      fits(inner, p.size.width);
      expect(sheet.y).toBeGreaterThanOrEqual(p.size.height * 0.1 - 1);
      expect(sheet.y + sheet.height).toBeLessThanOrEqual(p.size.height + 0.5);
      const [send, list] = [named(all, 'coach-cancel-send-s1'), scroll(inner)];
      expect(send.y).toBeGreaterThanOrEqual(list.y + list.height);
      expect(send.y + send.height).toBeLessThanOrEqual(p.size.height - phone.insets.bottom);
      return list.height;
    };
    expect(look()).toBeGreaterThan(150);
    api.cancelSession.mockRejectedValue(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { code: 'SESSION_MOVED' } } }));
    await p.press('coach-cancel-send-s1');
    expect(look()).toBeGreaterThan(80);
    const [words, room] = refusal(p.lay());
    expect(room).toBeCloseTo(Math.min(words, p.size.height * 0.3), 0); // whole; at 200 percent as much as it may have, and it scrolls
    if (fontScale < 2) expect(words).toBeLessThanOrEqual(p.size.height * 0.3);
  });

  it('the sheet: back in the note under a refusal, with the keyboard up, the line that is typed and the buttons stay in sight', async () => {
    const os = Object.getOwnPropertyDescriptor(Platform, 'OS')!;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    try {
      const p = await mount(one(), phone, fontScale, true);
      jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, p.size.width, p.size.height, 0, 0));
      await p.press('coach-cancel-session-s1');
      api.cancelSession.mockRejectedValue(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { code: 'SESSION_MOVED' } } }));
      await p.press('coach-cancel-send-s1');
      await fireEvent(p.view.getByTestId('cancel-note'), 'focus');
      const keys = p.size.height * 0.42;
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: p.size.height - keys, width: p.size.width, height: keys }, duration: 0, easing: 'keyboard' }); });
      const all = p.lay();
      const send = named(all, 'coach-cancel-send-s1');
      expect(scroll(within(all, named(all, 'cancel-sheet'))).height).toBeGreaterThan(63); // a line of the note at 200 percent is 50 high
      expect(refusal(all)[1]).toBeGreaterThan(30);
      expect(send.y + send.height).toBeLessThanOrEqual(p.size.height - keys);
      await fireEvent(p.view.getByTestId('cancel-note'), 'blur');
      await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { endCoordinates: { screenX: 0, screenY: p.size.height, width: p.size.width, height: 0 }, duration: 0, easing: 'keyboard' }); });
      const [words, room] = refusal(p.lay());
      expect(room).toBeCloseTo(Math.min(words, p.size.height * 0.3), 0);
    } finally { Object.defineProperty(Platform, 'OS', os); }
  });
});
