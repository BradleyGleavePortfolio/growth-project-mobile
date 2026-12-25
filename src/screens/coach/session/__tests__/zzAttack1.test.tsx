/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Pacific/Auckland"}
 *
 * COACH-BOOK-M: a coach books a session with a client, on the real page. Only the server and the phone's own picker are
 * stand-ins. The number at the head of each case is the point of the order it holds; the last cases are laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BookingDate, BookingDates, BookedSessions, SessionType } from '../../../../api/schedulingApi';
import type { AssignableClient } from '../../../../api/programsApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useFocusEffect: (run: () => void) => require('react').useEffect(run, [run]) })); // the page stands in no navigator here
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 310, height: props.display === 'inline' ? 380 : 216 }] }) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() }, coachApi: {} }));
jest.mock('../../../../api/programsApi', () => ({ ...jest.requireActual('../../../../api/programsApi'), programsApi: { assignableClients: jest.fn() } }));

import api from '../../../../services/api';
import { programsApi } from '../../../../api/programsApi';
import { jan, NOW } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import * as picker from '../../../../ui/pickers/PhonePicker';
import CoachBookScreen from '../CoachBookScreen';

jest.setTimeout(300_000);
const [get, post] = [api.get as jest.Mock, api.post as jest.Mock];
const roster = programsApi.assignableClients as jest.Mock;
const iso = (at: string) => jan(at).toISOString();
const later = (at: string, minutes = 60) => new Date(+jan(at) + minutes * 60_000).toISOString();
const type = (id: string, name: string, over: Partial<SessionType> = {}) => ({ id, name, duration_minutes: 60, archived_at: null, is_welcome: false, ...over }) as SessionType;
const person = (id: string, name: string): AssignableClient => ({ id, name, email: '' });
const refused = (status: number, code?: string, more = {}) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { code, ...more } } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const never = () => new Promise<never>(() => undefined);

/** What the server holds. A date it does not name is open. */
let clients: AssignableClient[];
let kinds: SessionType[];
let open: Record<string, string[]>;
let states: Record<string, Partial<BookingDate>>;
let zone: string | null;
let link: string;
type Params = { client_id: string; session_type_id: string; start_at: string; count: number };
type Body = { id: string; client_id: string; session_type_id: string; starts: string[] };
const looks = () => get.mock.calls.filter(([path]) => path === '/scheduling/coach/bookings/dates').map(([, o]) => o.params as Params);
const slots = () => get.mock.calls.filter(([path]) => String(path).includes('open-slots')).map(([, o]) => o.params as Record<string, string>);
const presses = () => post.mock.calls.map(([, body]) => body as Body);
const dates = async (p: Params): Promise<BookingDates> => ({ timezone: 'America/Los_Angeles', client_time_zone: zone,
  dates: [{ start_at: p.start_at, end_at: p.start_at, state: 'open', skipped: false, taken_by: null, ...states[p.start_at] }] });
const booked = async (b: Body): Promise<BookedSessions> => ({ count: b.starts.length, last_start_at: b.starts[b.starts.length - 1],
  session: { id: b.id, start_at: b.starts[0], meeting_link_status: link } as BookedSessions['session'] });
let look: (p: Params) => Promise<unknown>;
let book: (b: Body) => Promise<unknown>;
let queries: QueryClient[] = [];
let aloud: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW }); // Wednesday, January 13, 9:41 AM
  clients = [person('ana', 'Ana Reyes'), person('jordan', 'Jordan Fox'), person('leo', 'Leo Park')];
  kinds = [type('old', 'Old talk', { archived_at: '2026-01-01' }), type('hello', 'Welcome call', { is_welcome: true, duration_minutes: 20 }), type('strength', 'Strength session'), type('form', 'Form review', { duration_minutes: 45 })];
  open = { strength: ['13 16:00', '18 9:00', '18 10:00', '19 9:00'], form: ['14 8:00', '18 9:00'], hello: ['15 9:00'] };
  [states, zone, link, look, book] = [{}, 'America/New_York', 'pending', dates, booked];
  roster.mockImplementation(async () => clients);
  get.mockImplementation(async (path: string, o: { params: Record<string, string> }) => {
    if (path === '/scheduling/coach/bookings/dates') return { data: await look(o.params as unknown as Params) };
    if (path.includes('open-slots')) {
      return { data: { timezone: 'America/Los_Angeles', slots: (open[o.params.session_type_id] ?? []).map((at) => ({ start_at: iso(at), end_at: later(at) })).filter((s) => s.start_at >= o.params.from && s.start_at < o.params.to) } };
    }
    return { data: kinds };
  });
  post.mockImplementation(async (_path: string, body: Body) => ({ data: await book(body) }));
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); queries.forEach((c) => c.clear()); queries = []; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

/** Time goes by in steps, for what is drawn after an answer asks for the next one. */
async function wait(ms = 0) {
  const step = Math.max(50, ms / 10);
  for (const by of [0, 0, 0, ...Array.from({ length: Math.ceil(ms / step) }, (_, i) => Math.min(step, ms - i * step)), 0]) await act(async () => { await jest.advanceTimersByTimeAsync(by); });
}
const plain = (words: string) => words.replace(/\u00A0/g, ' ');
const css = (p?: Part) => (StyleSheet.flatten(p?.props.style as object) ?? {}) as { position?: string; flexShrink?: number; opacity?: number };
const drawn = (p: Part | string): string => (typeof p === 'string' ? plain(p) : (p.children ?? []).map(drawn).join(''));

async function mount(params?: { clientId?: string; startAt?: string }, [width, height, fontScale] = [390, 746, 1], settle = 400) {
  const size = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  queries.push(client);
  const heard: Record<string, () => void> = {};
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (event: string, run: () => void) => { heard[event] = run; return () => undefined; } };
  const view = await render(<QueryClientProvider client={client}><CoachBookScreen route={{ params }} navigation={navigation} /></QueryClientProvider>);
  await wait();
  if (settle) await wait(settle);
  const label = (id: string) => plain(view.getByTestId(id).props.accessibilityLabel);
  const texts = (id: string) => { const part = view.queryByTestId(id); return part ? within(part).queryAllByText(/./).map((n) => plain([n.props.children].flat(9).join(''))).filter((words) => !/^[\uE000-\uF8FF\u{F0000}-\u{FFFFD}]$/u.test(words)) : []; }; // without the drawn signs
  const press = async (id: string, ms = 500) => { await fireEvent.press(view.getByTestId(id)); await wait(ms); };
  return {
    view, client, navigation, press, texts, label,
    rows: () => ['client', 'kind', 'time'].map((r) => label(`book-${r}`)),
    /** The rows that stand open. */
    opened: () => ['client', 'kind', 'time'].filter((r) => view.getByTestId(`book-${r}`).props.accessibilityState?.expanded),
    /** The words of the button, in brackets while it takes no press. */
    button: () => { const { accessibilityLabel: words, accessibilityState: state } = view.getByTestId('book-press').props; return state.disabled ? `(${words})` : words as string; },
    line: () => texts('book-line')[0] ?? null,
    pale: () => css(view.getByTestId('book-line') as unknown as Part).opacity === 0.5,
    said: () => (view.queryByTestId('book-said')?.props.children as string | undefined) ?? null,
    has: (words: string | RegExp) => view.queryAllByText(words).length > 0,
    there: (id: string) => !!view.queryByTestId(id),
    time: async (day: number, at: string) => { if (view.queryByTestId(`time-day-2027-01-${day}`)) await press(`time-day-2027-01-${day}`, 0); await press(`time-${iso(`${day} ${at}`)}`); },
    /** A moment by the phone's own calendar and wheels; without `done` the wheels stay open. */
    wheels: async (at: string, done = true) => {
      await press('time-other');
      for (let i = 0; i < 2; i++) { await act(async () => view.getByTestId('time-wheels').props.onValueChange({}, jan(at))); if (i === 0 || done) await press('time-wheels-done'); }
    },
    focus: async (event: 'focus' | 'blur') => { await act(async () => heard[event]()); await wait(); },
    lay: () => onPhone([view.toJSON() as unknown as Part], size),
  };
}

void [within, View, DeviceEventEmitter, Keyboard, ScrollView, TextInput, picker, refused, offline, never, later];
type Row = { by: string; start: string };
/** A server that holds what was booked, by its rules: an id is answered once, a time is given once, nothing in the past. */
function server(taken: Row[] = []) {
  const ids = new Map<string, unknown>();
  look = async (q) => {
    if (Date.parse(q.start_at) < Date.now() + 5 * 60_000) throw refused(400, 'SESSION_IN_PAST');
    const by = taken.find((t) => t.start === q.start_at);
    return { ...(await dates(q)), dates: [{ start_at: q.start_at, end_at: q.start_at, state: by ? 'taken' : 'open', skipped: !!by, taken_by: by ? { client_name: by.by, start_at: q.start_at, end_at: q.start_at } : null }] };
  };
  book = async (b) => {
    if (ids.has(b.id)) return ids.get(b.id);
    if (Date.parse(b.starts[0]) < Date.now() + 5 * 60_000) throw refused(400, 'SESSION_IN_PAST');
    if (taken.some((t) => t.start === b.starts[0])) throw refused(409, 'SLOT_TAKEN', { starts: b.starts });
    taken.push({ by: clients.find((c) => c.id === b.client_id)!.name, start: b.starts[0] });
    ids.set(b.id, await booked(b));
    return ids.get(b.id);
  };
  return taken;
}
const BOOK_NOW = 'Book Mon, Jan 18, 9:00 AM';
it('two phones at once: one booking, the other hears that the time was taken and books another', async () => {
  const taken = server(); const real = book;
  book = async (body) => { const answer = Promise.resolve(real(body)); answer.catch(() => undefined); await new Promise((r) => setTimeout(r, 300)); return answer; };
  const size = { width: 390, height: 746, scale: 2, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const phone = (clientId: string) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    queries.push(client);
    return <QueryClientProvider client={client}><View testID={`phone-${clientId}`}><CoachBookScreen route={{ params: { clientId } }} navigation={navigation} /></View></QueryClientProvider>;
  };
  const [one, two] = [phone('jordan'), phone('ana')];
  const view = await render(<View>{one}{two}</View>);
  await wait(); await wait(400);
  const on = (id: string) => within(view.getByTestId(`phone-${id}`));
  await fireEvent.press(on('jordan').getByTestId('book-press'));
  await fireEvent.press(on('ana').getByTestId('book-press'));
  await wait();
  expect(presses().map((b) => [b.client_id, b.starts])).toEqual([['jordan', [iso('18 9:00')]], ['ana', [iso('18 9:00')]]]);
  expect(new Set(presses().map((b) => b.id)).size).toBe(2);
  expect(view.queryAllByTestId('coach-booked')).toHaveLength(0); // both are on their way
  await wait(800);
  expect([!!on('jordan').queryByTestId('coach-booked'), on('ana').getByTestId('book-said').props.children, taken.length]).toEqual([true, '9:00 AM was just taken. Pick a different time.', 1]);
  await fireEvent.press(on('ana').getByTestId(`time-${iso('18 10:00')}`));
  await wait(800);
  await fireEvent.press(on('ana').getByTestId('book-press'));
  await wait(800);
  expect([!!on('ana').queryByTestId('coach-booked'), taken.map((x) => x.by)]).toEqual([true, ['Jordan Fox', 'Ana Reyes']]);
});
it('a page that has stood for ten minutes still books', async () => {
  const taken = server();
  const p = await mount({ clientId: 'jordan' });
  await wait(600_000);
  expect(p.button()).toBe(BOOK_NOW);
  await p.press('book-press');
  expect([p.there('coach-booked'), taken.length]).toEqual([true, 1]);
});
it('the time passes while the page stands: the server says so, nothing is booked, and the next one can be', async () => {
  open.strength = ['13 9:50', '13 16:00'];
  const taken = server();
  const p = await mount({ clientId: 'jordan', startAt: '2027-01-13' });
  expect(p.button()).toBe('Book Wed, Jan 13, 9:50 AM');
  jest.setSystemTime(jan('13 9:49'));
  await p.press('book-press');
  expect([p.said(), taken.length, p.button()]).toEqual(['Pick a time at least 5 minutes from now.', 0, 'Book Wed, Jan 13, 9:50 AM']);
  await p.press('book-time');
  await p.time(13, '16:00');
  await p.press('book-press');
  expect([p.there('coach-booked'), taken.length]).toEqual([true, 1]);
});
it('the answer is lost after the server has booked, the coach looks at the time once more, and then presses', async () => {
  const taken = server();
  const real = book; let lose = true;
  book = async (b) => { const answer = await real(b); if (lose) { lose = false; throw offline(); } return answer; };
  const p = await mount({ clientId: 'jordan' });
  await p.press('book-press');
  await p.press('book-time'); await p.press('book-time');
  await p.press('book-press');
  expect([p.there('coach-booked'), taken.length]).toEqual([true, 1]);
});
it('the client has left or is in a block: said before the press, and another client can be booked', async () => {
  const taken = server(); const real = look;
  look = async (q) => { if (q.client_id === 'jordan') throw refused(403, 'COACH_NOT_BOOKABLE'); return real(q); };
  const p = await mount({ clientId: 'jordan' });
  expect([p.line(), p.button()]).toEqual(['This client cannot book sessions with you.', `(Book Mon, Jan 18, 9:00 AM)`]);
  await p.press('book-client'); await p.press('book-client-ana'); await p.press('book-press');
  expect(taken.map((t) => t.by)).toEqual(['Ana Reyes']);
});
it('no hours: any other time is the way, and it is booked', async () => {
  open = {}; const taken = server();
  const p = await mount({ clientId: 'jordan' });
  expect([p.opened(), p.has('No open times in the next 14 days.')]).toEqual([['time'], true]);
  await p.wheels('20 7:05');
  await p.press('book-press');
  expect(taken).toEqual([{ by: 'Jordan Fox', start: iso('20 7:05') }]);
});
it('a day alone is that day on this phone: the list starts at its own midnight', async () => {
  const p = await mount({ clientId: 'jordan', startAt: '2027-01-19' });
  expect([slots()[0].from, p.button()]).toEqual([new Date(2027, 0, 19).toISOString(), 'Book Tue, Jan 19, 9:00 AM']);
});
it('every tap in a hurry: no request too many, no page that is lost', async () => {
  const taken = server();
  const p = await mount({ clientId: 'jordan' });
  for (const id of ['book-time', 'book-client', 'book-client', 'book-kind', 'book-kind', 'book-time', 'book-time']) await p.press(id, 20);
  await wait(400);
  for (let i = 0; i < 4; i++) if (p.there('book-press')) await p.press('book-press', 5);
  await wait(400);
  expect([taken.length, presses().length, p.there('coach-booked')]).toEqual([1, 1, true]);
});
