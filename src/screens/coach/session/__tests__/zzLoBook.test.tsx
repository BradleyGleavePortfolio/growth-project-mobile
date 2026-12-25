/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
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
    /** Whether a cover lies over it, which takes a tap and does nothing. */
    covered: (testID: string) => {
      const all = onPhone([view.toJSON() as unknown as Part], size);
      const it_ = all.find((q) => q.part.props.testID === testID)!;
      return all.some((c) => !!c.part.props.onStartShouldSetResponder && css(c.part).position === 'absolute' && c.y <= it_.y && c.y + c.height >= it_.y + it_.height - 0.01);
    },
  };
}
const MON = 'Time, Mon, Jan 18, 9:00 AM, 12:00 PM for Jordan';
const BOOK = 'Book Mon, Jan 18, 9:00 AM';

/* ---- LO lens, round 1: attack cases. `tell` writes what was seen into the log of the run. ---- */
const SEEN: string[] = [];
const tell = (name: string, what: unknown) => { SEEN.push(`${name}: ${JSON.stringify(what)}`); };
const all = (p: { view: { toJSON: () => unknown } }) => { const out: string[] = []; const walk = (n: Part | string) => { if (typeof n === 'string') out.push(plain(n)); else (n.children ?? []).forEach(walk); }; walk(p.view.toJSON() as Part); return out.filter((w) => !/^[\uE000-\uF8FF\u{F0000}-\u{FFFFD}]$/u.test(w)); };
const has9 = { state: 'taken' as const, skipped: true, taken_by: { client_name: 'Ana Reyes', start_at: iso('18 9:00'), end_at: later('18 9:00') } };

/** A server that keeps what was booked: one id one booking, no two at one time, and it says what stands there. */
function realServer() {
  const held = new Map<string, Body & { who: string }>();
  const told: string[] = [];
  const at = (start: string) => [...held.values()].find((b) => b.starts[0] === start);
  look = async (p: Params) => {
    const by = at(p.start_at);
    return { timezone: 'America/Los_Angeles', client_time_zone: zone, dates: [{ start_at: p.start_at, end_at: p.start_at, skipped: !!by, state: by ? 'taken' : 'open',
      taken_by: by ? { client_name: clients.find((c) => c.id === by.client_id)!.name, start_at: p.start_at, end_at: p.start_at } : null }] };
  };
  const take = async (b: Body) => {
    if (held.has(b.id)) return booked(held.get(b.id)!);
    if (at(b.starts[0])) throw refused(409, 'SLOT_TAKEN', { starts: b.starts });
    held.set(b.id, { ...b, who: b.client_id }); told.push(`${b.client_id} ${b.starts[0]}`);
    return booked(b);
  };
  book = take;
  return { held, told, take };
}

describe('LO', () => {
  it('9: content with the suggested time while the row Time stands open: one tap, on the time itself or on the row', async () => {
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-time');
    tell('9 open', { rows: p.rows(), button: p.button(), told: p.has('Jordan will be told.'), words: all(p) });
    const chip = p.view.getByTestId(`time-${iso('18 9:00')}`).props;
    tell('9 chip', [chip.accessibilityLabel, chip.accessibilityState, chip.accessibilityRole]);
    await p.press(`time-${iso('18 9:00')}`);
    expect([p.opened(), p.button(), looks().length]).toEqual([[], BOOK, 1]);
    await p.press('book-time');
    await p.press('book-time');
    expect([p.opened(), p.button()]).toEqual([[], BOOK]);
    // Another day looked at, then the first time after all.
    await p.press('book-time');
    await p.press('time-day-2027-01-19');
    tell('9 other day', { button: p.button(), row: p.rows()[2] });
    await p.press('book-time');
    expect(p.button()).toBe(BOOK);
  });

  it('5: a first look that is slow: what the page says meanwhile', async () => {
    look = never;
    const p = await mount({ clientId: 'jordan' });
    await wait(25_000);
    tell('5 slow look', { button: p.button(), line: p.line(), words: all(p), aloud: aloud.mock.calls.flat() });
  });

  it('5: some hours of the day are off (a dentist), the rest of it is open: the page does not call it a day off', async () => {
    // Server: test/coach-booking-dates.spec.ts "a blocked piece over a part of it" answers time_off.
    open.strength = ['18 13:00', '18 14:00'];
    states[iso('18 9:00')] = { state: 'time_off' };
    const p = await mount({ clientId: 'jordan', startAt: iso('18 9:00') });
    tell('5 partial', { line: p.line(), button: p.button() });
    await p.press('book-time');
    tell('5 partial open', { words: all(p) });
    expect(p.line()).not.toMatch(/day off/);
  });

  it.each<[string, () => void]>([
    ['the client left', () => { look = async () => { throw refused(403, 'COACH_NOT_BOOKABLE'); }; }], ['no route', () => { look = async () => { throw refused(404); }; }],
    ['taken', () => { states[iso('18 9:00')] = has9; }], ['welcome', () => { look = async () => { throw refused(409, 'WELCOME_ALREADY_BOOKED'); }; }], ['not checked', () => { look = async () => { throw offline(); }; }],
  ])('6: %s: is the client told?', async (name, set) => {
    set();
    const p = await mount({ clientId: 'jordan' });
    tell(`6 ${name}`, { words: all(p).slice(-6), button: p.button(), aloud: aloud.mock.calls.flat() });
  });

  it('3: the file of a client who came a minute ago, with an older roster kept', async () => {
    let answer: () => void = () => undefined;
    const p0 = await mount(undefined);
    await p0.view.unmount();
    const client = p0.client;
    client.setQueryData(['coach', 'programs', 'assignable-clients'], [clients[0], clients[2]], { updatedAt: Date.now() - 60_000 });
    roster.mockImplementation(() => new Promise((done) => { answer = () => done(clients); }));
    const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
    const view = await render(<QueryClientProvider client={client}><CoachBookScreen route={{ params: { clientId: 'jordan' } }} navigation={navigation as never} /></QueryClientProvider>);
    await wait(400);
    const see = () => [plain(view.getByTestId('book-client').props.accessibilityLabel), view.getByTestId('book-client').props.accessibilityState.expanded, view.queryAllByRole('radio').map((r) => r.props.accessibilityLabel)];
    tell('3 older roster, read under way', see());
    await act(async () => answer());
    await wait(600);
    tell('3 older roster, read', see());
  });

  it.each(['at the request', 'at the answer', 'at the answer, twice'])('6: the answer is lost %s: one booking, the client told once', async (how) => {
    const s = realServer();
    let lost = how.endsWith('twice') ? 2 : 1;
    book = async (b) => { if (lost > 0) { lost--; if (how !== 'at the request') await s.take(b); throw offline(); } return s.take(b); };
    const p = await mount({ clientId: 'jordan' });
    for (let i = 0; i < 4 && !p.there('coach-booked'); i++) { await p.press('book-press'); tell(`6 ${how} press ${i + 1}`, [p.said(), p.button === undefined ? '' : p.there('book-press') ? p.button() : 'booked', s.held.size]); }
    expect([p.there('coach-booked'), s.held.size, s.told.length]).toEqual([true, 1, 1]);
  });

  it('6: after an answer that was lost the coach leaves, opens the page anew and books the same', async () => {
    const s = realServer();
    let lost = 1;
    book = async (b) => { const r = await s.take(b); if (lost-- > 0) throw offline(); return r; };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.view.unmount();
    const again = await mount({ clientId: 'jordan' });
    tell('6 opened anew', { line: again.line(), button: again.button(), held: s.held.size });
    expect(s.held.size).toBe(1);
  });

  it('6: after an answer that was lost the coach picks another time: what is said, what is held', async () => {
    const s = realServer();
    let lost = 1;
    book = async (b) => { const r = await s.take(b); if (lost-- > 0) throw offline(); return r; };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    await p.press('book-time');
    await p.time(18, '10:00');
    tell('6 other time after a lost answer', { said: p.said(), line: p.line(), button: p.button() });
    await p.press('book-press');
    tell('6 other time after a lost answer, booked', { words: all(p), held: [...s.held.values()].map((b) => b.starts[0]) });
  });

  it('6: after an answer that was lost the coach picks another kind for the same time: the look says who has it', async () => {
    const s = realServer();
    let lost = 1;
    book = async (b) => { const r = await s.take(b); if (lost-- > 0) throw offline(); return r; };
    const p = await mount({ clientId: 'jordan', startAt: iso('18 9:00') });
    await p.press('book-press');
    await p.press('book-kind');
    await p.press('book-kind-form');
    tell('6 other kind after a lost answer', { said: p.said(), line: p.line(), button: p.button() });
    expect([s.held.size, p.button()]).toEqual([1, `(${BOOK})`]);
  });

  it.each<[string, () => Error]>([
    ['400', () => refused(400)], ['401', () => refused(401)], ['403', () => refused(403)], ['404', () => refused(404)], ['409', () => refused(409)], ['429', () => refused(429)], ['500', () => refused(500)], ['502', () => refused(502)],
    ['timeout', () => Object.assign(new Error('timeout'), { isAxiosError: true, code: 'ECONNABORTED' })],
  ])('7: a press answered with %s and no word of its own', async (name, err) => {
    book = async () => { throw err(); };
    const p = await mount({ clientId: 'jordan' });
    await p.press('book-press');
    tell(`7 ${name}`, [p.said(), p.button(), p.opened()]);
  });

  it('5: Monday at 9:00 is not in the list because the coach has Ana then: the wheels say it before the press', async () => {
    open.strength = ['14 9:00', '18 10:00'];
    states[iso('18 9:00')] = has9;
    const p = await mount();
    await p.press('book-client-jordan');
    await p.press('book-time');
    await p.press('time-day-2027-01-18');
    tell('5 Monday without 9:00', { words: all(p) });
    await p.wheels('18 9:00');
    expect([p.opened(), p.line(), p.button()]).toEqual([[], 'Ana has 9:00 AM.', `(${BOOK})`]);
  });

  it('LENS: from the plus, Monday at 9:00 with Jordan: six presses, one booking', async () => {
    open.strength = ['14 9:00', '15 9:00', '18 9:00', '18 10:00'];
    const s = realServer();
    const p = await mount();
    let taps = 1; // the plus
    for (const id of ['book-client-jordan', 'book-time', 'time-day-2027-01-18', `time-${iso('18 9:00')}`, 'book-press']) { await p.press(id); taps++; }
    tell('LENS', { taps, words: all(p), sent: presses(), reads: get.mock.calls.length });
    expect([p.there('coach-booked'), s.told]).toEqual([true, [`jordan ${iso('18 9:00')}`]]);
  });

  it('12: what a screen reader meets, from top to bottom', async () => {
    const p = await mount({ clientId: 'jordan' });
    const list = () => { const out: unknown[] = []; const walk = (n: Part | string) => { if (typeof n === 'string') return; const a = n.props as Record<string, unknown>;
      if (a.accessible || a.accessibilityRole || a.accessibilityLabel) out.push([a.accessibilityRole ?? '-', a.accessibilityLabel ? plain(String(a.accessibilityLabel)) : drawn(n).slice(0, 60), a.accessibilityState]);
      if (!a.accessible && a.accessibilityRole !== 'button' && a.accessibilityRole !== 'radio') (n.children ?? []).forEach(walk); }; walk(p.view.toJSON() as unknown as Part); return out; };
    tell('12 closed', list());
    await p.press('book-client');
    tell('12 client open', list());
    await p.press('book-client');
    await p.press('book-press');
    tell('12 booked', list());
  });

  it('12: the look fails: is it read out on an iPhone?', async () => {
    look = async () => { throw offline(); };
    const p = await mount({ clientId: 'jordan' });
    tell('12 not checked, aloud', aloud.mock.calls.flat());
    expect(p.has('The time could not be checked.')).toBe(true);
  });

  it.each([[320, 503, 1], [320, 503, 1.3], [375, 583, 1], [375, 583, 1.3], [390, 699, 1]])('11: at %i by %i, text at %d: how much of the page is seen over the foot, in each state', async (width, height, scale) => {
    clients = Array.from({ length: 45 }, (_, i) => person(`c${i}`, `Client ${i}`)).concat(person('jordan', 'Jordan Fox'));
    const p = await mount({ clientId: 'jordan' }, [width, height, scale]);
    const see = () => { const q = p.lay(); const f = q.find((x) => x.part.props.testID === 'coach-book-footer')!; const card = q.find((x) => x.part.props.testID === 'book-card')!; const line = q.find((x) => x.part.props.testID === 'book-line'); const t = q.find((x) => x.part.props.testID === 'book-time')!; return { room: Math.round(f.y), cardEnds: Math.round(card.y + card.height), time: Math.round(t.y), line: line ? Math.round(line.y + line.height) : null }; };
    states[iso('18 9:00')] = has9;
    const first = see();
    await p.press('book-time');
    await p.wheels('20 7:00');
    const taken = await (async () => { await p.press('book-time'); await p.wheels('18 9:00'); return { ...see(), says: p.line() }; })();
    look = async () => { throw offline(); };
    await p.press('book-client'); await p.press('book-client-c1');
    const cut = see();
    const q = p.lay(); const err = q.find((x) => x.part.props.testID === 'book-look-error');
    tell(`11 ${width}x${height} ${scale}`, { first, taken, cut, error: err ? [Math.round(err.y), Math.round(err.y + err.height)] : null });
  });
});

it('LO: what was seen', () => { throw new Error(`\n${SEEN.map((s) => `\u25CF SEEN ${s}`).join('\n')}\n`); });
