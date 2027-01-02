/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-C-M: one booked session on a page of its own for the coach, the doors to it, and the note the client reads.
 * The pages are the real ones; only the server is a stand-in. The number at the head of a case is the point of the order it holds.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Keyboard } from 'react-native';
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

describe('1, 2: the page', () => {
  it('says what, who and when in the green top; Back goes back and the chat sign opens the chat', async () => {
    take({ client_time_zone: 'America/Los_Angeles' });
    const p = await mount();
    expect(top(p)).toEqual(['Check-in call \u00B7 confirmed', 'Jordan Fox', 'Friday, October 16 | 1:00 to 1:30 PM'.replace(' | ', ' \u00B7 ')]);
    expect(p.text('session-their-time')).toBe('10:00 AM for Jordan, Pacific');
    expect(p.view.getAllByRole('header').map((n) => wordsOf(n as unknown as Node))[0]).toBe('Jordan Fox');
    await p.tap('Back');
    expect(p.navigation.goBack).toHaveBeenCalledTimes(1);
    await p.tap('Message Jordan');
    expect(p.navigation.navigate).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ screen: 'ClientMessages', params: { clientId: 'c1', clientName: 'Jordan Fox', initialDraft: undefined } }));
  });

  it.each([['no zone', {}], ['the same clock', { client_time_zone: 'America/Toronto' }]])('no line of the client\'s own time: %s', async (_name, change) => {
    take(change);
    expect((await mount()).has('session-their-time')).toBe(false);
  });

  it.each([['no name', null], ['an address for a name', 'jordan@example.com']])('%s: "Your client", never the address; the kind falls back to the title', async (_name, client_name) => {
    take({ client_name, session_type: null, title: 'Intro' });
    const p = await mount();
    expect(top(p).slice(0, 2)).toEqual(['Intro \u00B7 confirmed', 'Your client']);
    expect(p.buttons()).toContain('Message your client');
    expect(JSON.stringify(p.view.toJSON())).not.toContain('@');
  });
});

describe('3: every status has an answer', () => {
  const MESSAGE = ['Message Jordan'];
  it.each<[string, Partial<CoachingSession>, string, string[], boolean]>([
    ['requested', { status: 'requested' }, 'requested', ["Decline Jordan's request", "Confirm Jordan's request"], false],
    ['requested, its start has gone by', { status: 'requested', ...over }, 'request closed', MESSAGE, false],
    ['requested, its time to answer has gone by', { status: 'requested', request_expires_at: at('14T09:30') }, 'request closed', MESSAGE, false],
    ['confirmed', {}, 'confirmed', ['Move session'], true],
    ['confirmed, the server lets nobody move it', { reschedulable: false }, 'confirmed', [], true],
    ['confirmed and under way', { start_at: at('14T09:30'), end_at: at('14T10:00') }, 'confirmed', [], true],
    ['its link is being prepared', { status: 'pending_provider', video_url: null, meeting_link_status: 'pending' }, 'confirmed', [], true],
    ['over', over, 'ended', ['Mark Check-in call missed', 'Mark Check-in call done'], false],
    ['over without its link', { ...over, status: 'pending_provider' }, 'ended', MESSAGE, false],
    ['completed', { ...over, status: 'completed' }, 'completed', MESSAGE, false],
    ['missed', { ...over, status: 'no_show' }, 'missed', MESSAGE, false],
    ['declined', { status: 'declined' }, 'not accepted', MESSAGE, false],
    ['expired', { status: 'expired' }, 'request closed', MESSAGE, false],
    ['a status this app does not know', { status: 'paused' as never }, '', MESSAGE, false],
  ])('%s', async (_name, change, word, buttons, cancels) => {
    take(change);
    const p = await mount();
    expect(p.text('session-line')).toBe(word ? `Check-in call \u00B7 ${word}` : 'Check-in call');
    expect([foot(p), p.has('coach-cancel-session-s1'), p.has('session-call-link')]).toEqual([buttons, cancels, cancels]);
  });

  it('a client who is gone from the session has no chat to open', async () => {
    take({ client_id: null, status: 'completed', ...over });
    expect((await mount()).buttons()).toEqual(['Back']);
  });

  it('Confirm: once, with the start the coach sees; the page is the confirmed one at once and says so over its foot', async () => {
    take({ status: 'requested' });
    const p = await mount();
    const button = p.view.getByTestId('coach-approve-s1');
    await act(async () => { button.props.onClick?.(); void fireEvent.press(button); void fireEvent.press(button); });
    await wait(500);
    expect(api.approveSession.mock.calls).toEqual([['s1', { expected_start_at: at('16T13:00') }]]);
    expect([p.text('session-line'), p.text('session-said')]).toEqual(['Check-in call \u00B7 confirmed', "Confirmed. Check-in call is now in your Calendar and in Jordan's."]);
  });

  it('Decline, and a refusal: the words of the list, and the session is read again', async () => {
    take({ status: 'requested' });
    const p = await mount();
    api.approveSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    take({ start_at: at('16T15:00'), end_at: at('16T15:30') });
    await p.press('coach-approve-s1');
    expect([p.text('session-said'), p.text('session-when')]).toEqual([
      'Your client moved this request to a new time a moment ago. Refresh the inbox, check the new time, then confirm or decline it.', 'Friday, October 16 \u00B7 3:00 to 3:30 PM']);
    await p.press('coach-decline-s1');
    expect(api.declineSession.mock.calls).toEqual([['s1', { expected_start_at: at('16T15:00') }]]);
    expect([p.text('session-line'), p.text('session-said')]).toEqual(['Check-in call \u00B7 not accepted', 'Declined. Jordan sees the request as not accepted and can pick another time.']);
  });

  it.each([['approve', 'Check-in call \u00B7 confirmed', /^Confirmed\. /], ['decline', 'Check-in call \u00B7 not accepted', /^Declined\. /]])('%s: the answer stands on the page before the read behind it has come', async (press, line, said) => {
    take({ status: 'requested' });
    const p = await mount();
    api.getSession.mockImplementation(() => new Promise(() => undefined));
    await p.press(`coach-${press}-s1`);
    expect(p.text('session-line')).toBe(line);
    expect(p.text('session-said')).toMatch(said);
  });

  describe('what was said in the foot is of the session as it stood: it goes when the status changes, whoever changed it', () => {
    const confirm = async (answer: Partial<CoachingSession> = {}) => {
      take({ status: 'requested' });
      api.approveSession.mockImplementationOnce(async () => take({ status: 'scheduled', ...answer }));
      const p = await mount();
      await p.press('coach-approve-s1');
      expect(p.text('session-said')).toMatch(/^Confirmed\. /);
      return p;
    };
    const cancel = async (p: Page) => { await p.press('coach-cancel-session-s1'); await p.press('coach-cancel-send-s1'); };
    it('Confirm, then the coach cancels', async () => {
      const p = await confirm();
      await cancel(p);
      expect([p.text('session-line'), p.has('session-told'), p.has('session-said')]).toEqual(['Cancelled by you \u00B7 today 9:41 AM', true, false]);
    });
    it('a move, then the coach cancels', async () => {
      const p = await mount();
      api.rescheduleSession.mockImplementation(async (_id, { start_at, end_at }) => take({ start_at, end_at }));
      await p.press('coach-move-session-s1');
      await p.press(`time-${at('15T10:00')}`);
      await p.press('coach-move-send-s1');
      expect(p.text('session-said')).toBe('Moved to Thu, Oct 15, 10:00 AM.');
      await cancel(p);
      expect([p.has('session-told'), p.has('session-said')]).toEqual([true, false]);
    });
    it('Confirm, then the client cancels and the page reads it', async () => {
      const p = await confirm();
      take({ status: 'canceled', ended_at: NOW.toISOString() });
      await wait(61_000);
      expect([p.text('session-line'), p.has('session-said'), foot(p)]).toEqual(['Cancelled \u00B7 today 9:41 AM', false, MESSAGE]);
    });
    it('a refusal, once the read behind it shows what the session has become', async () => {
      take({ status: 'requested' });
      const p = await mount();
      api.approveSession.mockRejectedValueOnce(refused(409, 'SESSION_STATE_CHANGED'));
      take({ status: 'canceled', ended_at: NOW.toISOString() });
      await p.press('coach-approve-s1');
      expect([p.text('session-line'), p.has('session-said')]).toEqual(['Cancelled \u00B7 today 9:41 AM', false]);
    });
    it('a call link that is still being prepared and then is there changes nothing for the coach: the words stay', async () => {
      const p = await confirm({ status: 'pending_provider', video_url: null });
      take({ status: 'scheduled', video_url: LINK });
      await wait(61_000);
      expect([p.words('session-call-link')[0], p.text('session-said')]).toEqual(['Call link added', "Confirmed. Check-in call is now in your Calendar and in Jordan's."]);
    });
  });

  it('Mark done and Mark missed are the list\'s own; the page follows at once', async () => {
    take(over);
    const p = await mount();
    api.getSession.mockImplementation(() => new Promise(() => undefined)); // the read behind it takes its time
    await p.press('coach-complete-s1');
    expect([p.text('session-line'), p.text('session-said'), foot(p)]).toEqual(['Check-in call \u00B7 completed', 'Marked done. Check-in call shows as completed in Calendar for Jordan Fox.', MESSAGE]);
  });

  it('Move session: the picker that exists stands in the place of the cards; Keep it brings them back; a move is said and the new time stands', async () => {
    const p = await mount();
    api.rescheduleSession.mockImplementation(async (_id, { start_at, end_at }) => take({ moved_from_start_at: held.start_at, moved_by_role: 'coach', start_at, end_at }));
    await p.press('coach-move-session-s1');
    expect([p.has('coach-move-s1'), p.has('session-call-link'), p.has('coach-cancel-session-s1')]).toEqual([true, false, false]);
    await p.press('coach-move-keep-s1');
    expect([p.has('coach-move-s1'), p.has('session-call-link')]).toEqual([false, true]);
    await p.press('coach-move-session-s1');
    await p.press(`time-${at('15T10:00')}`);
    await p.press('coach-move-send-s1');
    expect(api.rescheduleSession.mock.calls).toEqual([['s1', { start_at: at('15T10:00'), end_at: at('15T10:30'), expected_start_at: at('16T13:00') }]]);
    expect([p.text('session-when'), p.text('session-said'), p.words('session-moved')]).toEqual(['Thursday, October 15 \u00B7 10:00 to 10:30 AM', 'Moved to Thu, Oct 15, 10:00 AM.', ['Moved by you from Fri 1:00 PM']]);
  });
});

describe('4: before the call', () => {
  const week = (change: object) => reads.getClientWeek.mockResolvedValue({ data: { week_start: '2026-10-12', today: '2026-10-14', assignments: [], ...change } });
  const food = (food_macros?: boolean) => reads.getClientTimeline.mockResolvedValue({ data: { meals: [], checkIns: [], ...(food_macros === undefined ? null : { consent: { food_macros } }) } });
  it('both lines; the card is one button that opens the client\'s file over the list of clients', async () => {
    const p = await mount();
    expect(p.words('session-before')).toEqual(['Before the call', 'Workouts', '1 of 4 \u00B7 missed Tue', 'Food', 'Logged 6 of 7 days']);
    await p.tap("Before the call: workouts 1 of 4, missed Tue, food logged 6 of 7 days. Opens Jordan's file.");
    expect(p.tabs.navigate.mock.calls).toEqual([['ClientsStack', { screen: 'ClientDetail', params: { clientId: 'c1', clientName: 'Jordan Fox', from: 'calendar' }, initial: false }]]);
  });
  it.each<[string, () => void, string[]]>([
    ['only workouts', () => food(false), ['Before the call', 'Workouts', '1 of 4 \u00B7 missed Tue']],
    ['only food', () => { week({ shared: false }); food(true); }, ['Before the call', 'Food', 'Logged 0 of 7 days']],
    ['neither', () => { week({ shared: false }); food(false); }, []],
    ['nothing planned, from a server that says no signs', () => { week({}); food(); }, ['Before the call', 'Workouts', 'Nothing planned this week', 'Food', 'Logged 0 of 7 days']],
    ['a read that failed', () => { reads.getClientWeek.mockRejectedValue(refused(404)); }, []],
  ])('%s: a line only for what the client shares', async (_name, set, words) => {
    set();
    expect((await mount()).words('session-before')).toEqual(words);
  });
  it('CALL-PAGE: with a session today or tomorrow the card opens the page before the call, where the server has it; later, or on an older server, the file', async () => {
    const door = () => week({ call_page: true });
    take({ start_at: at('15T13:00'), end_at: at('15T13:30') });
    door();
    let p = await mount();
    expect(p.words('session-before').slice(-1)).toEqual(['Your notes and the numbers']);
    await p.press('session-before');
    expect([p.navigation.navigate.mock.calls, p.tabs.navigate.mock.calls]).toEqual([[['CallPage', { clientId: 'c1', clientName: 'Jordan Fox' }]], []]);
    await cleanup();
    for (const [day, server] of [['16', door], ['15', () => week({})]] as const) {
      take({ start_at: at(`${day}T13:00`), end_at: at(`${day}T13:30`) });
      server();
      p = await mount();
      expect(p.has('session-call-page')).toBe(false);
      await p.press('session-before');
      expect([p.navigation.navigate.mock.calls.length, p.tabs.navigate.mock.calls.length]).toEqual([0, 1]);
      await cleanup();
    }
  });
  it('CALL-PAGE: a client who shares neither still has the door to the coach\'s own notes', async () => {
    week({ shared: false, call_page: true });
    food(false);
    take({ start_at: at('14T13:00'), end_at: at('14T13:30') });
    const p = await mount();
    expect(p.words('session-before')).toEqual(['Before the call', 'Your notes and the numbers']);
    expect(p.buttons()).toContain('Before the call: Opens your notes and the numbers.');
  });
  it('while the read is under way only the head stands, and says nothing of the week', async () => {
    reads.getClientWeek.mockImplementation(() => new Promise(() => undefined));
    expect((await mount()).words('session-before')).toEqual(['Before the call']);
  });
  it('is read again when the coach comes back to the page', async () => {
    const p = await mount();
    await p.away('blur');
    week({ shared: true, assignments: [{ day: '2026-10-16' }] });
    await p.away('focus');
    expect(p.words('session-before')[2]).toBe('0 of 1');
  });
});

describe('5: the facts', () => {
  it.each<[string, Partial<CoachingSession>, string[]]>([
    ['nobody moved it', {}, []], ['the coach', { moved_from_start_at: at('15T13:00'), moved_by_role: 'coach' }, ['Moved by you from Thu 1:00 PM']],
    ['the client', { moved_from_start_at: at('15T13:00'), moved_by_role: 'client' }, ['Moved by Jordan from Thu 1:00 PM']],
    ['the client, on a request', { status: 'requested', moved_from_start_at: at('23T13:00'), moved_by_role: 'client' }, ['Moved by Jordan from Fri, Oct 23, 1:00 PM']],
  ])('moved: %s', async (_name, change, words) => {
    take(change);
    const p = await mount();
    expect(p.words('session-moved')).toEqual(words);
    if (change.status) expect([p.has('session-until'), p.has('session-call-link')]).toEqual([false, false]);
  });
  it.each<[string, number | undefined, string[]]>([['24 hours', 24, ['Jordan can change it until Thu 1:00 PM']], ['0 hours', 0, ['Jordan can change it until Fri 1:00 PM']],
    ['no answer from the server', undefined, []], ['a moment that has gone by', 72, []]])('until when the client can change it: %s', async (_name, hours, words) => {
    api.getMyBookingOptions.mockResolvedValue({ coach_id: 'coach-1', cancel_notice_hours: hours } as never);
    expect((await mount()).words('session-until')).toEqual(words);
  });
});

describe('6: the call link', () => {
  it.each<[string, Partial<CoachingSession>, string[]]>([
    ['a link', {}, ['Call link added', 'Change']], ['a phone number', { video_url: 'tel:+14255550100' }, ['Phone call on +14255550100', 'Change']],
    ['none', { video_url: null }, ['Add a call link']], ['being prepared', { status: 'pending_provider', video_url: null }, ['Call link is being prepared.', 'Add a call link']],
  ])('%s', async (_name, change, words) => {
    take(change);
    expect((await mount()).words('session-call-link')).toEqual(words);
  });
  it.each([[LINK, 'Call link saved. Your client can open it from their session.', 'Call link added'], ['+1 425 555 0100', 'Phone number saved. Your client can call it from their session.', 'Phone call on +14255550100']])(
    'saves %s, says so under the row, and the answer stays until the page is left', async (typed, answer, row) => {
      take({ video_url: null });
      const p = await mount();
      await p.press('session-call-link-open');
      await fireEvent.changeText(p.view.getByTestId('coach-call-link-s1'), typed);
      await p.press('coach-save-link-s1');
      expect(p.words('session-call-link')).toEqual([row, 'Change', answer]);
      await wait(61_000);
      expect(p.words('session-call-link')).toContain(answer);
      await p.away('blur');
      expect(p.words('session-call-link')).toEqual([row, 'Change']);
    });
  it('what is no link is refused here, a refusal of the server stands under the button, and what was typed stays, also over a visit to the chat', async () => {
    take({ video_url: null });
    const p = await mount();
    await p.press('session-call-link-open');
    await fireEvent.changeText(p.view.getByTestId('coach-call-link-s1'), 'meet');
    await p.press('coach-save-link-s1');
    expect(p.words('session-call-link').pop()).toMatch(/^Enter a complete https call link/);
    expect(api.attachManualVideoLink).not.toHaveBeenCalled();
    await fireEvent.changeText(p.view.getByTestId('coach-call-link-s1'), LINK);
    api.attachManualVideoLink.mockRejectedValueOnce(offline());
    await p.press('coach-save-link-s1');
    expect(p.words('session-call-link').pop()).toBe('The connection dropped before the app could save the call link. Reconnect and refresh your schedule before trying again.');
    await p.away('blur');
    await p.away('focus');
    expect(p.view.getByTestId('coach-call-link-s1').props.value).toBe(LINK);
    await p.press('session-call-link-open');
    expect(p.has('coach-call-link-s1')).toBe(false);
    await p.press('session-call-link-open');
    expect(p.view.getByTestId('coach-call-link-s1').props.value).toBe(LINK);
  });
});

describe('7, 8: cancelling', () => {
  const open = async (change: Partial<CoachingSession> = {}) => { take(change); const p = await mount(); await p.press('coach-cancel-session-s1'); return p; };
  const send = 'coach-cancel-send-s1';
  it('says what the client gets, in the server\'s words, and what happens to the time', async () => {
    const p = await open({ client_time_zone: 'America/Los_Angeles' });
    expect(p.words('cancel-sheet')).toEqual(["Cancel Friday's call with Jordan?", 'Check-in call \u00B7 Fri, Oct 16 \u00B7 1:00 PM', 'Jordan gets',
      'Session cancelled.', 'Add a note for Jordan \u00B7 optional', 'Jordan sees it on the session.',
      'Friday 1:00 PM will be free again. Calendar copies must be removed in the calendar app.', 'Keep it', 'Cancel session']);
    expect(p.text('cancel-notice')).toBe('Session cancelled. Sam Doe cancelled the Check-in call on Fri, Oct 16, 10:00 AM PDT. You can book a new time in Calendar.');
    expect(p.view.getByLabelText('Note to Jordan, optional').props).toMatchObject({ maxLength: 500, placeholder: 'In your words\u2026' });
  });
  it('without the client\'s zone no message is made up; a session is no call; beyond six days the date stands; one under way frees no time', async () => {
    const p = await open({ session_type: { id: 'k', name: 'Form review' } as never, start_at: at('23T13:00'), end_at: at('23T13:30') });
    expect(p.words('cancel-sheet').slice(0, 3)).toEqual(['Cancel the session on Friday, October 23 with Jordan?', 'Form review \u00B7 Fri, Oct 23 \u00B7 1:00 PM', 'Jordan will be told.']);
    await cleanup();
    const q = await open({ session_type: null, client_name: null, start_at: at('14T09:30'), end_at: at('14T10:00') });
    expect(q.words('cancel-sheet')).toEqual(["Cancel Wednesday's call with your client?", 'Check-in call \u00B7 Wed, Oct 14 \u00B7 9:30 AM', 'Your client will be told.',
      'Add a note for your client | optional', 'Your client sees it on the session.', 'Calendar copies must be removed in the calendar app.', 'Keep it', 'Cancel session']);
  });
  it('Keep it and the ground behind the sheet close it, and nothing is sent', async () => {
    const p = await open();
    await p.tap('Keep it');
    expect(p.has('cancel-sheet')).toBe(false);
    await p.press('coach-cancel-session-s1');
    await fireEvent.press(p.view.getByLabelText('Close', hidden)); // a screen reader stays in the sheet: it has Keep it
    await wait(500);
    expect([p.has('cancel-sheet'), api.cancelSession.mock.calls]).toEqual([false, []]);
  });
  it.each([['  Sick today, sorry ', { reason: 'Sick today, sorry' }], ['   ', {}]])('one request for two presses, with the start the sheet shows; a note "%s" goes along only when there is one', async (note, reason) => {
    const p = await open();
    await fireEvent.changeText(p.view.getByLabelText('Note to Jordan, optional'), note);
    const button = p.view.getByTestId(send);
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    await wait(500);
    expect(api.cancelSession.mock.calls).toEqual([['s1', { ...reason, expected_start_at: at('16T13:00') }]]);
  });
  it('the press takes the keyboard down: what came of it needs the room', async () => {
    const p = await open();
    const down = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    api.cancelSession.mockRejectedValueOnce(offline());
    await p.press(send);
    expect([down.mock.calls.length, p.has('cancel-refused')]).toEqual([1, true]);
  });
  it('while the cancel is on its way nothing closes the sheet; the answer does', async () => {
    const p = await open();
    let done = (_s: CoachingSession) => undefined as void;
    api.cancelSession.mockImplementationOnce(() => new Promise((ok) => { done = ok; }));
    await p.press(send);
    await fireEvent.press(p.view.getByLabelText('Close', hidden));
    await p.tap('Keep it');
    expect([p.has('cancel-sheet'), api.cancelSession.mock.calls.length]).toEqual([true, 1]);
    await act(async () => { done(take({ status: 'canceled', ended_at: NOW.toISOString() })); await jest.advanceTimersByTimeAsync(0); });
    expect([p.has('cancel-sheet'), p.text('session-line')]).toEqual([false, 'Cancelled by you \u00B7 today 9:41 AM']);
  });
  it('another page opens over this one (a push): the sheet does not lie over that one, and stands again with its note on the way back', async () => {
    const p = await open();
    await fireEvent.changeText(p.view.getByTestId('cancel-note'), 'Sick today');
    await p.away('blur');
    expect(p.has('cancel-sheet')).toBe(false);
    await p.away('focus');
    expect(p.view.getByTestId('cancel-note').props.value).toBe('Sick today');
  });
  it('8: cancelled here: by whom and when, the time struck through, what the client was told, the chat; the week in hand knows it', async () => {
    const p = await open();
    api.getSession.mockImplementation(() => new Promise(() => undefined));
    await p.press(send);
    expect([p.has('cancel-sheet'), top(p)]).toEqual([false, ['Cancelled by you \u00B7 today 9:41 AM', 'Jordan Fox', 'Friday, October 16 \u00B7 1:00 to 1:30 PM']]);
    expect(p.view.getByTestId('session-when').props).toMatchObject({ accessibilityLabel: 'was Friday, October 16, 1:00 to 1:30 PM' });
    expect(p.words('session-told')).toEqual(['Jordan was told and can book a new time in Calendar. Friday 1:00 PM is free again.']);
    expect([p.words('session-before').length, foot(p), p.has('coach-cancel-session-s1'), p.has('session-call-link')]).toEqual([5, ['Message Jordan'], false, false]);
    expect(HapticService.success).toHaveBeenCalled();
  });
  it('8: opened later nobody is named, for the server does not say who cancelled', async () => {
    take({ status: 'canceled', ended_at: at('13T09:38') });
    const p = await mount();
    expect([p.text('session-line'), p.has('session-told'), p.has('session-before'), foot(p)]).toEqual(['Cancelled \u00B7 Oct 13, 9:38 AM', false, false, ['Message Jordan']]);
  });
  it('the client moves it while the sheet is open: refused in the sheet, in words of its own, the new time stands, and only then a second press goes to that', async () => {
    const p = await open();
    take({ start_at: at('16T15:00'), end_at: at('16T15:30') });
    await wait(61_000); // the page has read the new time behind the sheet: the sheet still says and sends what the coach was asked
    expect(p.words('cancel-sheet')[1]).toContain('1:00 PM');
    api.cancelSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    await p.press(send);
    expect(p.text('cancel-refused')).toBe('Your client moved this session to a new time a moment ago. Check the new time, then cancel if you still want to.');
    expect(p.words('cancel-sheet')[1]).toContain('3:00 PM');
    await p.press(send);
    expect(api.cancelSession.mock.calls.map(([, input]) => input?.expected_start_at)).toEqual([at('16T13:00'), at('16T15:00')]);
  });
  it('the connection drops: the session is read first; cancelled there, that is the answer; not cancelled, or not read, the sheet says so and keeps the note', async () => {
    const p = await open();
    await fireEvent.changeText(p.view.getByLabelText('Note to Jordan, optional'), 'Sick');
    api.cancelSession.mockRejectedValue(offline());
    await p.press(send);
    expect(p.text('cancel-refused')).toBe('The connection dropped before the app could cancel the session. Reconnect and refresh your schedule before trying again.');
    expect(p.view.getByLabelText('Note to Jordan, optional').props.value).toBe('Sick');
    api.getSession.mockRejectedValueOnce(offline());
    await p.press(send);
    expect(p.has('cancel-refused')).toBe(true);
    take({ status: 'canceled', ended_at: NOW.toISOString() });
    await p.press(send);
    expect([p.has('cancel-sheet'), p.text('session-line').startsWith('Cancelled by you')]).toEqual([false, true]);
  });
  it('the client has cancelled it meanwhile: the sheet says that it changed, and offers no second cancel', async () => {
    const p = await open();
    take({ status: 'canceled', ended_at: NOW.toISOString() });
    api.cancelSession.mockRejectedValue(refused(409, 'SESSION_STATE_CHANGED'));
    await p.press(send);
    expect([p.text('cancel-refused'), p.view.getByTestId(send).props.accessibilityState.disabled]).toEqual([
      'This changed a moment ago, on another device or by your client. Refresh this screen to see where it stands now.', true]);
    await p.tap('Keep it');
    expect([p.text('session-line'), p.has('session-told')]).toEqual(['Cancelled \u00B7 today 9:41 AM', false]);
  });
});

describe('11: reads and failures', () => {
  it('the first read: Back, and no name yet', async () => {
    api.getSession.mockImplementation(() => new Promise(() => undefined));
    const p = await mount();
    expect([p.buttons(), !!p.view.queryByLabelText('Loading this session'), p.has('session-client')]).toEqual([['Back'], true, false]);
  });
  it('a failed read: what failed, Try again and Back', async () => {
    api.getSession.mockRejectedValueOnce(offline());
    const p = await mount();
    expect(p.buttons()).toEqual(['Back', 'Try again']);
    expect(p.words('session-failed')[0]).toBe('The connection dropped before the app could load this session. Reconnect and refresh your schedule before trying again.');
    await p.tap('Try again');
    expect(p.text('session-client')).toBe('Jordan Fox');
  });
  it.each([[404, 'SESSION_NOT_FOUND'], [403, 'NOT_SESSION_PARTICIPANT']])('%i, a client who left or a session of another coach: nothing old from the phone, and a way to the Calendar', async (status, code) => {
    const client = store();
    client.setQueryData(['scheduling', 'sessions', 's1'], one());
    api.getSession.mockRejectedValue(refused(status, code));
    const p = await mount(CoachSessionScreen, { sessionId: 's1' }, client);
    expect([p.buttons(), p.has('session-client')]).toEqual([['Back', 'Open calendar'], false]);
    await p.tap('Open calendar');
    expect(p.navigation.popTo).toHaveBeenCalledWith('CoachBookingInbox');
  });
  it('is read again when the coach comes back from the chat', async () => {
    const p = await mount();
    await p.away('blur');
    take({ start_at: at('16T15:00'), end_at: at('16T15:30') });
    await p.away('focus');
    expect(p.text('session-when')).toBe('Friday, October 16 \u00B7 3:00 to 3:30 PM');
  });
  it('a session read before stands at once, and stays with its buttons when the read behind it fails', async () => {
    const client = store();
    client.setQueryData(['scheduling', 'sessions', 's1'], one());
    api.getSession.mockRejectedValue(offline());
    const p = await mount(CoachSessionScreen, { sessionId: 's1' }, client);
    expect([p.text('session-client'), p.has('session-failed'), p.has('coach-cancel-session-s1')]).toEqual(['Jordan Fox', false, true]);
  });
  it('a link without a session says so, and reads nothing', async () => {
    const p = await mount(CoachSessionScreen, {});
    expect([p.buttons(), api.getSession.mock.calls]).toEqual([['Back', 'Open calendar'], []]);
  });
});

describe('9: the doors in the Calendar tab', () => {
  const list = (sessions: CoachingSession[]) => api.listMySessions.mockImplementation(async (_n, o) => (o?.scope === 'past' ? [] : sessions.filter((s) => o?.status?.includes(s.status))));
  it('an upcoming card of the list is one button to the page, with or without a link', async () => {
    list([one(), one({ id: 's2', video_url: null, meeting_link_status: 'pending' })]);
    const p = await mount(CoachBookingInboxScreen);
    expect(p.words('coach-agenda-s2')).toContain('Confirmed with Jordan Fox. No call link yet. Open the session to add a call link or phone number.');
    expect(within(p.view.getByTestId('coach-agenda-s1')).queryAllByRole('button')).toHaveLength(0); // no button in the button
    expect(plain(p.view.getByTestId('coach-agenda-s1').props.accessibilityLabel)).toBe('Check-in call. Friday, October 16 at 1:00 PM. Confirmed with Jordan Fox. Call link ready.');
    expect(p.has('coach-cancel-session-s1')).toBe(false);
    await p.press('coach-agenda-s2');
    expect(p.navigation.navigate.mock.calls).toEqual([['CoachSession', { sessionId: 's2' }]]);
  });
  it('every session of the week opens its page, also one that is done or missed; a request still leads to the requests', async () => {
    const sessions = [one(), one({ id: 'done', status: 'completed', ...over }), one({ id: 'missed', status: 'no_show', start_at: at('14T08:00'), end_at: at('14T08:30') }), one({ id: 'asks', status: 'requested', start_at: at('17T13:00'), end_at: at('17T13:30') })];
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: '', stretches: [], full_days: [], sessions }) as never);
    list(sessions);
    const p = await mount(CoachBookingInboxScreen);
    for (const id of ['s1', 'done', 'missed']) await p.press(`calendar-row-${id}`);
    expect(p.navigation.navigate.mock.calls).toEqual(['s1', 'done', 'missed'].map((sessionId) => ['CoachSession', { sessionId }]));
    expect(p.has('calendar-open')).toBe(false);
    await p.press('calendar-row-asks');
    expect(p.navigation.navigate).toHaveBeenCalledTimes(3);
  });
});

describe('10: the client reads the note', () => {
  const lines = async (change: Partial<CoachingSession>) => {
    take({ status: 'canceled', ended_at: NOW.toISOString(), ...change });
    const p = await mount(CalendarSessionScreen);
    return p.view.queryAllByText(/./, hidden).map((n) => wordsOf(n as unknown as Node));
  };
  it.each([['Sam Doe', 'Note from Sam Doe'], [null, 'Note from your coach']])('after When, under the coach\'s name (%s)', async (coach_name, head) => {
    const all = await lines({ end_reason: 'Sick today, sorry', coach_name });
    expect(all.slice(all.indexOf(head), all.indexOf(head) + 3)).toEqual([head, 'Sick today, sorry', 'This session']);
  });
  it.each<[string, Partial<CoachingSession>]>([['none', {}], ['spaces', { end_reason: '  ' }], ['the server\'s own mark', { end_reason: 'client_moved' }], ['not cancelled', { status: 'declined', end_reason: 'No' }]])(
    'no head: %s', async (_name, change) => { expect((await lines(change)).join()).not.toContain('Note from'); });
  it('the client\'s own cancel goes out without a reason, so that a filled one is the coach\'s', async () => {
    const p = await mount(CalendarSessionScreen);
    await p.press('calendar-cancel');
    const [, , buttons] = asked.mock.calls[0] as [string, string, { text: string; onPress?: () => void }[]];
    await act(async () => buttons.find((b) => b.text === 'Cancel session')?.onPress?.());
    await wait();
    expect(api.cancelSession.mock.calls).toEqual([['s1', undefined]]);
  });
});
