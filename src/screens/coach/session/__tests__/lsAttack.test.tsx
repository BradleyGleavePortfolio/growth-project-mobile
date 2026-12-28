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

const timeout = () => Object.assign(new Error('timeout of 15000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });
const send = 'coach-cancel-send-s1';
const appStore = () => { const c = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, gcTime: 600_000, retry: (n: number) => n < 2, retryDelay: (a) => Math.min(1000 * 2 ** a, 8000) }, mutations: { retry: false } } }); clients.push(c); return c; };
const out = (name: string, value: unknown) => process.stdout.write(`LS ${name}: ${JSON.stringify(value)}\n`);

describe('LS', () => {
  it('A1 confirm: the answer is lost, the server took it', async () => {
    take({ status: 'requested' });
    const p = await mount();
    api.approveSession.mockImplementationOnce(async () => { take({ status: 'scheduled' }); throw timeout(); });
    await p.press('coach-approve-s1');
    out('A1', [p.text('session-line'), p.text('session-said'), foot(p)]);
  });
  it('A2 link: the answer is lost, the server took it', async () => {
    take({ video_url: null });
    const p = await mount();
    api.attachManualVideoLink.mockImplementationOnce(async (_i, { video_url }) => { take({ video_url }); throw timeout(); });
    await p.press('session-call-link-open');
    await fireEvent.changeText(p.view.getByTestId('coach-call-link-s1'), LINK);
    await p.press('coach-save-link-s1');
    out('A2', p.words('session-call-link'));
  });
  it('A3 cancel: 404, the client left', async () => {
    const p = await mount(); await p.press('coach-cancel-session-s1');
    api.cancelSession.mockRejectedValue(refused(404, 'SESSION_NOT_FOUND')); api.getSession.mockRejectedValue(refused(404, 'SESSION_NOT_FOUND'));
    await p.press(send);
    out('A3 sheet', p.words('cancel-sheet'));
    await p.tap('Keep it');
    out('A3 page after Keep it', [p.has('session-gone'), p.has('session-client') && p.text('session-client'), p.has('coach-cancel-session-s1')]);
    await wait(61_000);
    out('A3 a minute later', [p.has('session-gone'), p.has('session-client')]);
  });
  it('A4 cancel while a read of the old state is on its way', async () => {
    const p = await mount(CoachSessionScreen, { sessionId: 's1' }, appStore());
    let old = (_s: CoachingSession) => undefined as void;
    const before = held;
    api.getSession.mockImplementationOnce(() => new Promise((ok) => { old = ok; }));
    await wait(60_000);
    await p.press('coach-cancel-session-s1');
    await p.press(send);
    await act(async () => { old(before); await jest.advanceTimersByTimeAsync(0); });
    out('A4', top(p));
    await wait(120_000);
    out('A4 later', top(p));
  });
  it('A5 the sheet, a session that ends and is marked done elsewhere', async () => {
    const p = await mount(); await p.press('coach-cancel-session-s1');
    take({ status: 'completed' });
    await wait(61_000);
    out('A5', [p.has('cancel-sheet'), p.text('session-line')]);
    api.cancelSession.mockRejectedValue(refused(409, 'SESSION_STATE_CHANGED'));
    await p.press(send);
    out('A5 sheet', [p.text('cancel-refused'), p.view.getByTestId(send).props.accessibilityState]);
  });
  it('A6 cancel answers after the coach went to the chat', async () => {
    const p = await mount(); await p.press('coach-cancel-session-s1');
    let done = (_s: CoachingSession) => undefined as void;
    api.cancelSession.mockImplementationOnce(() => new Promise((ok) => { done = ok; }));
    await p.press(send);
    await p.away('blur');
    await act(async () => { done(take({ status: 'canceled', ended_at: new Date().toISOString() })); await jest.advanceTimersByTimeAsync(0); });
    await p.away('focus');
    out('A6', [p.has('cancel-sheet'), top(p), p.words('session-told')]);
  });
  it('A7 the first press had no answer and was not taken; then the client cancels; the second press', async () => {
    const p = await mount(); await p.press('coach-cancel-session-s1');
    api.cancelSession.mockRejectedValueOnce(timeout());
    await p.press(send);
    out('A7 after the first', p.text('cancel-refused'));
    take({ status: 'canceled', ended_at: new Date().toISOString() });
    api.cancelSession.mockRejectedValue(refused(409, 'SESSION_STATE_CHANGED'));
    await p.press(send);
    out('A7', [top(p), p.words('session-told')]);
  });
  it('A8 a client who is gone from the session, a session ahead', async () => {
    take({ client_id: null, client_name: null });
    const p = await mount();
    out('A8 page', [top(p), p.buttons(), p.has('session-before'), p.words('session-until')]);
    await p.press('coach-cancel-session-s1');
    out('A8 sheet', p.words('cancel-sheet'));
    await p.press(send);
    out('A8 after', [top(p), p.words('session-told'), foot(p)]);
  });
  it('A9 over midnight, over the change of the clocks, Sydney', async () => {
    take({ start_at: at('16T23:30'), end_at: at('17T00:15'), client_time_zone: 'Australia/Sydney' });
    const p = await mount();
    out('A9 midnight', [top(p), p.text('session-their-time')]);
    await cleanup();
    take({ start_at: '2026-11-01T05:30:00.000Z', end_at: '2026-11-01T06:15:00.000Z', client_time_zone: 'America/New_York' });
    const q = await mount();
    out('A9 clocks', [top(q), q.has('session-their-time')]);
    await q.press('coach-cancel-session-s1');
    out('A9 sheet', q.words('cancel-sheet'));
  });
  it('A10 a name of sixty letters, a zone the phone does not know, a zone Intl has no word for', async () => {
    take({ client_name: 'Wolfeschlegelsteinhausenbergerdorff Maximilian Alexander Theodor', client_time_zone: 'Mars/Olympus' });
    const p = await mount();
    out('A10', [top(p), p.has('session-their-time')]);
    await p.press('coach-cancel-session-s1');
    out('A10 sheet', p.words('cancel-sheet').slice(0, 3));
    await cleanup();
    take({ client_time_zone: 'Asia/Kathmandu' });
    const q = await mount();
    out('A10 Kathmandu', q.text('session-their-time'));
  });
  it('A11 the app store: a 404 at the first answer, then the session is there again', async () => {
    const p0 = appStore(); p0.setQueryData(['scheduling', 'sessions', 's1'], one());
    api.getSession.mockRejectedValue(refused(404, 'SESSION_NOT_FOUND'));
    const p = await mount(CoachSessionScreen, { sessionId: 's1' }, p0);
    out('A11 gone', p.has('session-gone'));
    api.getSession.mockImplementation(async () => held);
    await wait(61_000);
    out('A11 back', [p.has('session-gone'), p.has('session-client')]);
  });
  it('A12 a refusal with no known code, as 500 on the cancel, and a 500 that was taken', async () => {
    const p = await mount(); await p.press('coach-cancel-session-s1');
    api.cancelSession.mockRejectedValueOnce(refused(500));
    await p.press(send);
    out('A12 not taken', p.text('cancel-refused'));
    api.cancelSession.mockImplementationOnce(async () => { take({ status: 'canceled', ended_at: new Date().toISOString() }); throw refused(502); });
    await p.press(send);
    out('A12 taken', top(p));
  });
  it('A13 the client moves a confirmed session: it is a request again while the page stands open; the picker is open', async () => {
    const p = await mount(); await p.press('coach-move-session-s1');
    take({ status: 'requested', start_at: at('17T13:00'), end_at: at('17T13:30'), moved_from_start_at: at('16T13:00'), moved_by_role: 'client', reschedulable: true });
    await wait(61_000);
    out('A13', [top(p), foot(p), p.has('coach-move-s1'), p.words('session-moved')]);
  });
  it('A14 the sheet is open and the client asks to move: a request now', async () => {
    const p = await mount(); await p.press('coach-cancel-session-s1');
    take({ status: 'requested', start_at: at('17T13:00'), end_at: at('17T13:30'), moved_from_start_at: at('16T13:00'), moved_by_role: 'client' });
    api.cancelSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    await p.press(send);
    out('A14 sheet', p.words('cancel-sheet'));
    await p.press(send);
    out('A14 after', [api.cancelSession.mock.calls.map(([, i]) => i), top(p), p.words('session-told')]);
  });
  it('A15 no signal at all: a session never seen, the app store', async () => {
    api.getSession.mockRejectedValue(offline());
    const p = await mount(CoachSessionScreen, { sessionId: 's1' }, appStore());
    out('A15 at first', p.buttons());
    await wait(4_000);
    out('A15 after four seconds', [p.buttons(), p.words('session-failed')]);
  });
  it('A16 the week read fails on the way back: does the card go', async () => {
    const p = await mount();
    await p.away('blur'); reads.getClientWeek.mockRejectedValue(offline()); await p.away('focus');
    out('A16', p.words('session-before'));
  });
  it('A17 confirm refused as closed (REQUEST_EXPIRED)', async () => {
    take({ status: 'requested', request_expires_at: at('14T12:00') });
    const p = await mount();
    api.approveSession.mockRejectedValue(refused(409, 'REQUEST_EXPIRED')); take({ status: 'expired' });
    await p.press('coach-approve-s1');
    out('A17', [top(p), p.text('session-said'), foot(p)]);
  });
  it('A18 mark missed asks first; the answer after the page was left', async () => {
    take(over);
    const p = await mount();
    await p.press('coach-no-show-s1');
    const [, , buttons] = asked.mock.calls[0] as [string, string, { text: string; onPress?: () => void }[]];
    await act(async () => { buttons[1].onPress?.(); }); await wait();
    out('A18', [api.markNoShow.mock.calls, top(p), p.text('session-said'), foot(p)]);
  });
});
