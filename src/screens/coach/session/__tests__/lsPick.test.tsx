/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-C-M: one booked session on a page of its own for the coach, the doors to it, and the note the client reads.
 * The pages are the real ones; only the server is a stand-in. The number at the head of a case is the point of the order it holds.
 */
import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: { getClientTimeline: jest.fn(), getClientWeek: jest.fn() } }));
jest.mock('../../../../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: Object.fromEntries(['getSession', 'cancelSession', 'approveSession', 'declineSession', 'completeSession', 'markNoShow', 'attachManualVideoLink', 'rescheduleSession',
    'getMyBookingOptions', 'getCoachCalendar', 'listMySessions', 'getOpenSlots', 'getAvailability', 'listSessionTypes', 'listMyCoaches'].map((name) => [name, jest.fn()])),
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { coachApi } from '../../../../services/api';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import CalendarSessionScreen from '../../../client/calendar/CalendarSessionScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';
import CoachSessionScreen from '../CoachSessionScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const reads = coachApi as unknown as { getClientTimeline: jest.Mock; getClientWeek: jest.Mock };
const NOW = new Date('2026-10-14T13:41:00Z'); // Wednesday, October 14, 9:41 AM on the coach's phone
const at = (local: string) => new Date(`2026-10-${local}:00-04:00`).toISOString();
const LINK = 'https://meet.example.com/a';
const one = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: 's1', coach_id: 'coach-1', client_id: 'c1', status: 'scheduled', title: 'Check-in call', session_type: { id: 'k', name: 'Check-in call', duration_minutes: 30, archived: false },
  start_at: at('16T13:00'), end_at: at('16T13:30'), video_url: LINK, meeting_link_status: 'ready', client_name: 'Jordan Fox', coach_name: 'Sam Doe', ended_at: null, end_reason: null,
  reschedulable: true, cancellable: true, created_at: at('12T09:00'), updated_at: at('12T09:00'), ...over,
}) as CoachingSession;
const over = { start_at: at('14T09:00'), end_at: at('14T09:30') }; // it ended eleven minutes ago
const refused = (status: number, code?: string) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { code } } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });

let held: CoachingSession; // what the server has
const take = (change: Partial<CoachingSession>) => { held = { ...held, ...change }; return held; };
let clients: QueryClient[] = [];
let asked: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  held = one();
  api.getSession.mockImplementation(async () => held);
  api.cancelSession.mockImplementation(async (_id, input) => take({ status: 'canceled', ended_at: new Date().toISOString(), end_reason: input?.reason ?? null }));
  api.approveSession.mockImplementation(async () => take({ status: 'scheduled' }));
  api.declineSession.mockImplementation(async () => take({ status: 'declined' }));
  api.completeSession.mockImplementation(async () => take({ status: 'completed' }));
  api.markNoShow.mockImplementation(async () => take({ status: 'no_show' }));
  api.attachManualVideoLink.mockImplementation(async (_id, { video_url }) => take({ video_url, status: 'scheduled', meeting_link_status: 'ready' }));
  api.getMyBookingOptions.mockResolvedValue({ coach_id: 'coach-1', cancel_notice_hours: 24 } as never);
  api.getCoachCalendar.mockRejectedValue(refused(404));
  api.listMySessions.mockResolvedValue([]);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'UTC', generated_at: '', slots: [{ start_at: at('15T10:00'), end_at: at('15T10:30') }] } as never);
  api.getAvailability.mockResolvedValue([]);
  api.listSessionTypes.mockResolvedValue([]);
  api.listMyCoaches.mockResolvedValue([]);
  const days = ['12', '13', '14', '16'];
  reads.getClientWeek.mockResolvedValue({ data: { week_start: '2026-10-12', today: '2026-10-14', shared: true, assignments: days.map((d) => ({ day: `2026-10-${d}`, completed_at: d === '12' ? at('12T18:00') : null })) } });
  reads.getClientTimeline.mockResolvedValue({ data: { meals: ['08', '09', '10', '11', '12', '13'].map((d) => ({ id: d, date: `2026-10-${d}` })), checkIns: [], consent: { food_macros: true } } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); clients.forEach((c) => c.clear()); clients = []; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const plain = (words: string) => words.replace(/[\u00A0\u202F]/g, ' ').replace(/\n/g, ' | ');
const hidden = { includeHiddenElements: true };
type Node = { props: { children?: unknown; accessibilityLabel?: string } };
const wordsOf = (n: Node): string => plain([n.props.children].flat(9).map((c) => (React.isValidElement(c) ? wordsOf(c as unknown as Node) : c ?? '')).join(''));
const store = () => { const c = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(c); return c; };

async function mount(Page: unknown = CoachSessionScreen, params: object | undefined = { sessionId: 's1' }, client = store()) {
  const heard: Record<string, Set<() => void>> = { focus: new Set(), blur: new Set() };
  const tabs = { navigate: jest.fn() };
  const navigation = {
    navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), setOptions: jest.fn(), dispatch: jest.fn(), getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), getParent: () => tabs,
    addListener: (event: string, f: () => void) => { heard[event]?.add(f); return () => { heard[event]?.delete(f); }; },
  };
  const Drawn = Page as React.ComponentType<Record<string, unknown>>;
  const view = await render(<QueryClientProvider client={client}><Drawn navigation={navigation} route={{ key: 'k', name: 'CoachSession', params }} /></QueryClientProvider>);
  await wait();
  const has = (id: string) => !!view.queryByTestId(id);
  return {
    view, navigation, tabs, client, has,
    press: async (id: string) => { await fireEvent.press(view.getByTestId(id)); await wait(500); },
    tap: async (label: string) => { await fireEvent.press(view.getByLabelText(label)); await wait(500); },
    text: (id: string) => wordsOf(view.getByTestId(id) as unknown as Node),
    /** Every word in a part of the page, in order; an icon is a letter of its own font and no word. */
    words: (id: string) => (has(id) ? within(view.getByTestId(id)).queryAllByText(/./, hidden).map((n) => wordsOf(n as unknown as Node)).filter((w) => !/^[\uE000-\uF8FF]*$/.test(w)) : []),
    buttons: () => view.queryAllByRole('button').map((n) => plain(String(n.props.accessibilityLabel))),
    away: (event: 'blur' | 'focus') => act(async () => { heard[event].forEach((f) => f()); await jest.advanceTimersByTimeAsync(0); }),
  };
}
type Page = Awaited<ReturnType<typeof mount>>;
const top = (p: Page) => [p.text('session-line'), p.text('session-client'), p.text('session-when')];
const foot = (p: Page) => p.buttons().filter((b) => !['Back', 'Close', 'Cancel session'].includes(b) && !/^(Before the call|Change|Add a call link)/.test(b)).slice(1); // the chat sign in the green goes first

const out = (name: string, value: unknown) => process.stdout.write(`LS ${name}: ${JSON.stringify(value)}\n`);
it('A19 the picker is open, the client moves it, the coach confirms: does the picker come back', async () => {
  const p = await mount(); await p.press('coach-move-session-s1');
  take({ status: 'requested', start_at: at('17T13:00'), end_at: at('17T13:30'), moved_from_start_at: at('16T13:00'), moved_by_role: 'client', reschedulable: true });
  await wait(61_000);
  out('A19 request', [top(p), foot(p)]);
  await p.press('coach-approve-s1');
  out('A19 after Confirm', [top(p), foot(p), p.has('session-said') && p.text('session-said'), p.buttons()]);
});
it('A20 a second cancel sheet after Keep it starts afresh', async () => {
  const p = await mount(); await p.press('coach-cancel-session-s1');
  await fireEvent.changeText(p.view.getByTestId('cancel-note'), 'Sick today');
  await p.tap('Keep it'); await p.press('coach-cancel-session-s1');
  out('A20 note after Keep it', p.view.getByTestId('cancel-note').props.value);
  await fireEvent.changeText(p.view.getByTestId('cancel-note'), 'Sick today');
  await p.away('blur'); await p.away('focus');
  out('A20 note after the chat', [p.has('cancel-sheet'), p.has('cancel-note') && p.view.getByTestId('cancel-note').props.value]);
});
it('A21 two presses in one moment on Confirm and on Cancel', async () => {
  take({ status: 'requested' });
  const p = await mount();
  const b = p.view.getByTestId('coach-approve-s1');
  await act(async () => { b.props.onClick?.(); }); 
  await fireEvent.press(b); await fireEvent.press(p.view.getByTestId('coach-decline-s1').parent ? p.view.getByTestId('coach-decline-s1') : b).catch(() => undefined);
  await wait();
  out('A21', [api.approveSession.mock.calls.length, api.declineSession.mock.calls.length]);
});
it('A22 the coach says done on a session the client cancelled a moment ago', async () => {
  take(over); const p = await mount();
  api.completeSession.mockRejectedValue(refused(409, 'SESSION_STATE_CHANGED')); take({ status: 'canceled', ended_at: at('14T08:50') });
  await p.press('coach-complete-s1');
  out('A22', [top(p), p.has('session-said') && p.text('session-said'), foot(p), p.has('session-told')]);
});
