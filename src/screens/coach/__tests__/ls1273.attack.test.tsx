/**
 * PACKAGE-DAYS-M: a coach plans the messages and the check-ins of a package by day and hour, with the client's name in them.
 * The real page, its form and its two sheets; only the server, the phone's pickers and the signs are stood in, and what a phone
 * does with the room is asked of its own layout engine (phoneScreen.ts). Each case carries the number of its point; the two
 * rules themselves are held whole in src/__tests__/packageDays.words.test.ts.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, lightTokens, radius } from '../../../theme/tokens';

jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size, ...rest }: { name: string; size: number }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').View, { ...rest, testID: `sign-${name}`, style: { width: size, height: size } }) }));
/** jest's own stand-in for Modal, with the one thing it leaves out: an iPhone says when a sheet is gone (packageSendSure.test.tsx drives the real one). */
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const R = jest.requireActual('react');
  class Modal extends R.Component {
    componentDidUpdate(was: { visible?: boolean }) {
      if (jest.requireActual('react-native').Platform.OS === 'ios' && was.visible !== false && this.props.visible === false) this.props.onDismiss?.();
    }
    render() { return this.props.visible === false ? null : R.createElement('Modal', this.props, this.props.children); }
  }
  return { __esModule: true, default: Modal };
});
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: Object.create(actual.featureFlags, { mwbPrograms: { get: () => true } }) };
});
const mockSay = jest.fn();
const mockClients = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown) => mockSay(method, url, body);
  return { __esModule: true, coachApi: { getClients: () => mockClients() }, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
type Picker = { mode: string; display?: string; minuteInterval?: number; value: Date; onChange?: (e: { type: string }, d?: Date) => void; onValueChange?: (e: object, d: Date) => void };
const mockPickers: Record<string, Picker> = {};
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: Picker & { style?: object }) => {
  mockPickers[props.mode] = props;
  return jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: `phone-${props.mode}`, style: [{ height: props.mode === 'time' ? 216 : 330 }, props.style] });
} }));
const mockSight = jest.fn();
jest.mock('../../../ui/pickers/PhonePicker', () => ({ ...jest.requireActual('../../../ui/pickers/PhonePicker'), bringInSight: (box: unknown) => mockSight(box) }));

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

jest.setTimeout(120000);
const AT = '/v1/coach/packages/pkg1/contents';
type Row = Record<string, unknown>;
const piece = (id: string, over: Row = {}): Row => ({
  id, package_id: 'pkg1', asset_type: 'pdf', asset_id: `asset-${id}`, asset_revision_id: null, display_order: 0, cadence_kind: 'immediate',
  cadence_payload: {}, display_title: `Piece ${id}`, display_caption: null, created_at: 'a', updated_at: 'b', removed_at: null, ...over,
});
const day = (n: number, more: Row = {}) => ({ cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: n - 1, ...more } });
const date = (at: Date, more: Row = {}) => ({ cadence_kind: 'fixed_calendar', cadence_payload: { release_at: at.toISOString(), ...more } });
const text = (id: string, display_caption: string, over: Row = {}): Row => piece(id, { asset_type: 'auto_message', asset_id: 'message', display_title: null, display_caption, ...over });
const checkIn = (id: string, words: string, over: Row = {}): Row => text(id, words, { asset_id: 'check_in', ...over });
const legs = (id: string, over: Row = {}) => piece(id, { asset_type: 'workout_plan', display_title: 'Leg day', ...over });
const SORE = 'Hey {first_name}, today you might feel pretty sore. If so, let me know and I will adjust your next workout.';
const WEEK = 'Hey {first_name}, how did this week go? Take a minute to check in.';
const JAN4 = new Date(2027, 0, 4, 9);
const NOON = new Date(2026, 11, 30, 12);
const UNKNOWN = '{plan name} cannot be filled in. Write {first name} for the client\'s name, or take the brackets out.';

let rows: Row[];
let answers: Record<string, () => Promise<unknown>>;
const known: Record<string, () => unknown> = {
  [AT]: () => ({ contents: rows }),
  '/coach/daily-meal-plans': () => [{ id: 'd1', name: 'Training day', notes: null, slots: [{ id: 's' }] }],
  '/v1/coach/programs': () => ({ items: [{ id: 'p1', name: 'Strength', filled_days: 24 }], next_cursor: null, goal_tags: [] }),
  '/v1/coach/programs/saved-workouts': () => ({ items: [{ id: 'w1', name: 'Leg day', exercise_count: 3 }], next_cursor: null }),
  '/v1/coach/media': () => ({ media: [{ id: 'm1', kind: 'pdf', title: 'House rules', status: 'ready' }] }),
};
const refused = (status: number, data: Row = {}) => Object.assign(new Error('refused'), { response: { status, data } });
const sent = (end = '/contents') => mockSay.mock.calls.filter(([method, url]) => method !== 'get' && (String(url).endsWith(end) || /contents\/[a-z0-9]+$/.test(String(url)))).map(([, , body]) => body as Row);

const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
let size: { width: number; height: number; fontScale: number };
const phone = (width: number, height: number, fontScale = 1) => { size = { width, height, fontScale }; Dimensions.set({ window: { ...size, scale: 3 } }); };
const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const clock = (now: Date) => jest.useFakeTimers({ now, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
/** Node reads the zone of the real process, not of the test's copy. */
const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
const realZone = process.env.TZ;

let alert: jest.SpyInstance;
let client: QueryClient;
beforeEach(() => {
  rows = []; answers = {};
  for (const mode of Object.keys(mockPickers)) delete mockPickers[mode];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockClients.mockReset().mockImplementation(async () => ({ data: [{ id: 'c1', name: 'Maya Lopez', email: 'maya@example.com' }] }));
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => {
    if (answers[`${method} ${url}`]) return answers[`${method} ${url}`]();
    if (/preview$/.test(url)) return { data: { count: 12, audience: 'active', already_delivered: 0 } };
    if (/push$/.test(url)) return { data: { scheduled: 12 } };
    return { data: method === 'get' ? known[url]?.() ?? {} : {} };
  });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  as('ios');
  phone(390, 844);
});
afterEach(async () => { jest.useRealTimers(); client.clear(); jest.restoreAllMocks(); as(realOS); zone(realZone); Dimensions.set({ window: realWindow }); });

async function open(): Promise<RenderResult> {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: size.width, height: size.height }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength, 12 weeks' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.queryByTestId('content-loading')).toBeNull());
  return view;
}
const kind = (view: RenderResult, name: string) => view.getAllByRole('button', { name })[0];
const tapKind = async (view: RenderResult, name: string) => { await fireEvent.press(kind(view, name)); await act(async () => undefined); };
const add = async (name?: string) => { const view = await open(); await fireEvent.press(view.getByTestId('content-add-button')); if (name) await tapKind(view, name); return view; };
const edit = async (id: string) => { const view = await open(); await fireEvent.press(view.getByTestId(`content-row-edit-${id}`)); await act(async () => undefined); return view; };
const box = (view: RenderResult) => view.getByTestId('content-attach-message');
const write = (view: RenderResult, words: string) => fireEvent.changeText(box(view), words);
const tap = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id));
const press = (view: RenderResult, name: string) => fireEvent.press(view.getByLabelText(name));
const save = (view: RenderResult) => tap(view, 'content-attach-submit');
const daysField = (view: RenderResult) => view.getByTestId('content-attach-relative-days');
const cursor = (view: RenderResult, start: number, end = start) => fireEvent(box(view), 'selectionChange', { nativeEvent: { selection: { start, end } } });
const turn = (h: number, m = 0) => act(async () => { mockPickers.time.onValueChange!({}, new Date(2001, 0, 1, h, m)); });
const pickDate = async (view: RenderResult, to: Date) => { await tap(view, 'content-attach-day'); await act(async () => { mockPickers.date.onChange!({ type: 'set' }, to); }); };
const picked = (view: RenderResult) => ['Workout program', 'Workout plan', 'Meal plan', 'PDF', 'Video', 'Message', 'Check-in'].filter((name) => view.queryAllByRole('button', { name })[0]?.props.accessibilityState?.selected);
const time = (view: RenderResult) => ['Right away', 'On a day', 'On a date', 'On completion'].filter((name) => view.queryByRole('button', { name })?.props.accessibilityState?.selected);
const reads = (view: RenderResult) => { const all = view.queryByTestId('content-attach-reads'); return all ? said(all as unknown as Part) : null; };
const message = (over: Row): Row => ({ asset_type: 'auto_message', asset_id: 'message', display_title: null, ...over });

const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const parts = (tree: (Part | string)[]): Part[] => tree.flatMap((p) => (typeof p === 'string' ? [] : [p, ...parts(p.children ?? [])]));
const drawn = (view: RenderResult) => [view.toJSON()].flat() as unknown as Part[];
const sheet = (view: RenderResult) => parts(drawn(view)).find((p) => p.type === 'Modal')!.children as Part[];
const style = (n: unknown) => (StyleSheet.flatten((n as Part).props.style as never) ?? {}) as Record<string, number | string | undefined>;
const at = (all: Placed[], id: string) => all.find((a) => a.part.props.testID === id)!;
const end = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;
/** The words of a text that are wider than the room it has: a phone breaks them by letters. */
const cut = (t: Placed) => said(t.part).split(/\s/).filter((word) => word && onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [
  { ...t.part, props: { ...t.part.props, numberOfLines: undefined, style: { ...(StyleSheet.flatten(t.part.props.style as never) as object), flex: undefined } }, children: [word] }] }], { ...size, width: 5000 })[2].width > t.width + 0.5);

/** What growth-project-backend#1430 at 194c38cb takes: package-contents.dto.ts and assertHourOfText, written again. */
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
function serverTakes(body: Row, assetType: string): string | null {
  const payload = body.cadence_payload as Row;
  const keys = Object.keys(payload);
  const allowed: Record<string, string[]> = { immediate: [], relative_to_purchase: ['offset_days', 'at'], fixed_calendar: ['release_at', 'at'], on_completion: ['depends_on_content_id'], on_milestone: ['milestone_key'] };
  const kindOfTime = String(body.cadence_kind);
  const strange = keys.filter((k) => !allowed[kindOfTime].includes(k));
  if (strange.length) return `unknown ${strange}`;
  if (kindOfTime === 'relative_to_purchase' && !(Number.isInteger(payload.offset_days) && Number(payload.offset_days) >= 0)) return 'offset_days';
  if (kindOfTime === 'fixed_calendar' && Number.isNaN(Date.parse(String(payload.release_at)))) return 'release_at';
  if ('at' in payload && (assetType !== 'auto_message' || !HOUR.test(String(payload.at)))) return 'at';
  if (assetType === 'auto_message' && !String(body.display_caption ?? body.display_title ?? '').trim()) return 'no words';
  if (/\{(?!first_name\})[^{}]*[^{}\s_-][^{}]*\}/.test(String(assetType === 'auto_message' ? body.display_caption : ''))) return 'a word nobody can fill in';
  if (String(body.display_caption ?? '').length > 2000 || String(body.display_title ?? '').length > 200) return 'too long';
  return null;
}
const THING: Record<string, [string, string, string]> = { 'Workout program': ['workout_program', 'p1', 'Strength, 24 workouts'], 'Workout plan': ['workout_plan', 'w1', 'Leg day, 3 exercises'], 'Meal plan': ['meal_plan', 'd1', 'Training day, 1 meal'], PDF: ['pdf', 'm1', 'House rules, PDF'] };
const TEXTS: Record<string, string> = { Message: 'message', 'Check-in': 'check_in' };

describe('LS 2: every kind at every time, the whole body', () => {
  const kinds = [...Object.keys(THING), ...Object.keys(TEXTS)];
  it.each(kinds.flatMap((k) => ['Right away', 'On a day', 'On a date', 'On completion'].map((t) => [k, t])))('LS 2: %s, %s', async (name, when) => {
    clock(NOON);
    rows = [legs('z')];
    const view = await add();
    if (name !== 'Workout program') await tapKind(view, name);
    const isT = name in TEXTS;
    if (isT) await write(view, '  Hey [Name], hi  ');
    else { await act(async () => { jest.advanceTimersByTime(50); }); await fireEvent.press(view.getByLabelText(THING[name][2])); await tap(view, 'content-attach-cadence-disclosure'); }
    await press(view, when);
    if (when === 'On a day') await fireEvent.changeText(daysField(view), '1');
    if (when === 'On a date') await pickDate(view, new Date(2027, 0, 4, 15, 20));
    if (isT && (when === 'On a day' || when === 'On a date')) { await tap(view, 'content-attach-time'); await turn(0, 5); }
    await save(view);
    const at = isT ? { at: '00:05' } : {};
    const time = { 'Right away': ['immediate', {}], 'On a day': ['relative_to_purchase', { offset_days: 0, ...at }], 'On a date': ['fixed_calendar', { release_at: JAN4.toISOString(), ...at }], 'On completion': ['on_completion', {}] }[when] as [string, Row];
    const body = sent()[0];
    expect(body).toEqual({ asset_type: isT ? 'auto_message' : THING[name][0], asset_id: isT ? TEXTS[name] : THING[name][1], display_title: isT ? null : THING[name][2].split(',')[0], display_caption: isT ? 'Hey {first_name}, hi' : null, cadence_kind: time[0], cadence_payload: time[1] });
    expect(serverTakes(body, String(body.asset_type))).toBeNull();
  });

  it.each(['a', 'b', 'c'].flatMap((id) => ['Right away', 'On a day', 'On a date', 'On completion'].map((t) => [id, t])))('LS 2: edit of %s to %s', async (id, when) => {
    clock(NOON);
    const own = { a: text('a', 'Hey {first_name}', day(9, { at: '18:30' })), b: checkIn('b', WEEK, date(JAN4, { at: '05:00' })), c: piece('c', { ...day(9), display_caption: 'Read it' }) }[id]!;
    rows = [legs('z'), own];
    const view = await edit(id);
    await press(view, when);
    if (when === 'On a day') await fireEvent.changeText(daysField(view), '366');
    if (when === 'On a date' && id !== 'b') await pickDate(view, new Date(2027, 0, 5));
    await save(view);
    const at = id === 'c' ? {} : { at: id === 'a' ? '18:30' : '05:00' };
    const time = { 'Right away': ['immediate', {}], 'On a day': ['relative_to_purchase', { offset_days: 365, ...at }], 'On a date': ['fixed_calendar', { release_at: (id === 'b' ? JAN4 : new Date(2027, 0, 5, 9)).toISOString(), ...at }], 'On completion': ['on_completion', {}] }[when] as [string, Row];
    expect(sent()).toEqual([{ display_title: own.display_title, display_caption: own.display_caption, cadence_kind: time[0], cadence_payload: time[1] }]);
    expect(serverTakes(sent()[0], String(own.asset_type))).toBeNull();
  });
});

describe('LS 3: the hour', () => {
  it.each([[0, 0, '12 AM', '00:00', true], [0, 5, '12:05 AM', '00:05', true], [7, 55, '7:55 AM', '07:55', true], [8, 0, '8 AM', '08:00', false], [12, 0, '12 PM', '12:00', false], [20, 55, '8:55 PM', '20:55', false], [21, 0, '9 PM', '21:00', true], [23, 55, '11:55 PM', '23:55', true]])('LS 3: %i:%i', async (h, m, said_, at_, quiet) => {
    const view = await add('Check-in');
    await write(view, 'Hello');
    await tap(view, 'content-attach-time');
    await turn(h, m);
    expect(view.getByTestId('content-attach-time').props.accessibilityLabel).toBe(`Time, ${said_}`);
    expect(view.getByText(`On Day 7 at ${said_}, each client's time.`)).toBeTruthy();
    expect(view.queryByText(`In the chat at ${said_}. The phone stays quiet until 8 AM.`) !== null).toBe(quiet);
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({ offset_days: 6, at: at_ });
  });
});

describe('LS 3b: the nights the clocks change', () => {
  it.each([['2027-03-14T05:30:00Z', new Date(2027, 2, 14), 'Sunday, March 14', '2027-03-14T13:00:00.000Z'], ['2027-11-07T04:30:00Z', new Date(2027, 10, 7), 'Sunday, November 7', '2027-11-07T14:00:00.000Z']])('LS 3b: %s', async (now, _picked, says, release_at) => {
    zone('America/New_York');
    clock(new Date(now));
    const view = await add('Message');
    await write(view, 'Hello');
    await press(view, 'On a date');
    const d = new Date(now);
    await pickDate(view, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 40));
    await tap(view, 'content-attach-time');
    await turn(2, 30);
    expect(view.getByText(`On ${says} at 2:30 AM, each client's time.`)).toBeTruthy();
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({ release_at, at: '02:30' });
  });
});

describe('LS 6: what is left over, what is lost', () => {
  it('LS 6: A with words, a cursor, an open wheel and an error, closed; then B; then a new one', async () => {
    rows = [text('a', 'Hey {first_name}, one', day(9, { at: '05:00' })), text('b', 'Two words', { cadence_kind: 'immediate' }), piece('c', { display_caption: 'Of a file' })];
    const view = await edit('a');
    await write(view, 'Bad {word}');
    await cursor(view, 2);
    await fireEvent.changeText(daysField(view), '400');
    await tap(view, 'content-attach-time');
    await turn(23, 55);
    await save(view);
    expect(view.getByText(/^\{word\} cannot be filled in/)).toBeTruthy();
    await press(view, 'Cancel');
    await tap(view, 'content-row-edit-b');
    await act(async () => undefined);
    expect([view.queryByTestId('content-attach-error'), view.queryByTestId('phone-time'), box(view).props.value, time(view)]).toEqual([null, null, 'Two words', ['Right away']]);
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('Two words {first name}');
    await press(view, 'On a day');
    expect([daysField(view).props.value, view.getByTestId('content-attach-time').props.accessibilityLabel]).toEqual(['3', 'Time, 9 AM']);
    await press(view, 'Cancel');
    await tap(view, 'content-row-edit-c');
    await act(async () => undefined);
    await save(view);
    expect(sent()).toEqual([{ display_title: 'Piece c', display_caption: 'Of a file', cadence_kind: 'immediate', cadence_payload: {} }]);
    await tap(view, 'content-add-button');
    await tapKind(view, 'Check-in');
    expect([box(view).props.value, daysField(view).props.value, view.queryByTestId('content-attach-reads'), view.queryByText('Start from a ready text') !== null]).toEqual(['', '7', null, true]);
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('{first name}');
  });

  it('LS 6: a save that fails keeps the words, the day, the hour and the kind', async () => {
    answers[`post ${AT}`] = async () => { throw refused(500); };
    const view = await add('Check-in');
    await write(view, 'Hey {name}');
    await fireEvent.changeText(daysField(view), '14');
    await tap(view, 'content-attach-time');
    await turn(18, 30);
    await save(view);
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect([picked(view), box(view).props.value, daysField(view).props.value, view.getByTestId('content-attach-time').props.accessibilityLabel]).toEqual([['Check-in'], 'Hey {name}', '14', 'Time, 6:30 PM']);
  });

  it('LS 6: the cursor of the message, a look at a PDF and back, a ready text after it', async () => {
    const view = await add('Message');
    await write(view, 'Hello you');
    await cursor(view, 5);
    await write(view, '');
    await press(view, 'Day 3 soreness');
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('Hey {first name}, today you might feel pretty sore. If so, let me know and I will adjust your next workout. {first name}');
  });

  it('LS 6: PROBE half a name after one backspace is saved as it stands, and the line that says what is read is gone', async () => {
    const view = await add('Message');
    await write(view, 'Hey {first name');
    expect(reads(view)).toBeNull();
    await write(view, 'Hey {first name, today you might feel sore.');
    expect(reads(view)).toBeNull();
    await save(view);
    expect(sent().map((b) => b.display_caption)).toEqual(['Hey {first name, today you might feel sore.']);
  });
});

describe('LS 7: the list and the server order', () => {
  it('LS 7: each sign of a row in the shown order acts on that row', async () => {
    rows = [text('d', 'Late', day(30, { at: '09:00' })), legs('w', day(5)), checkIn('c', 'After the legs', { cadence_kind: 'on_completion' }), text('b', 'Early', day(1, { at: '00:00' })), piece('a')];
    const view = await open();
    expect(view.getAllByTestId(/^content-row-[a-z]$/).map((r) => String(r.props.testID).slice(-1)).join('')).toBe('abwcd');
    await tap(view, 'content-row-edit-c');
    await act(async () => undefined);
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    expect(picked(view)).toEqual(['Check-in']);
    await save(view);
    expect(mockSay.mock.calls.filter(([m]) => m === 'patch').map(([, url]) => url)).toEqual([`${AT}/c`]);
    await tap(view, 'content-row-remove-b');
    await act(async () => { await alert.mock.calls.at(-1)![2][1].onPress(); });
    expect(mockSay.mock.calls.filter(([m]) => m === 'delete').map(([, url]) => url)).toEqual([`${AT}/b`]);
    await tap(view, 'content-row-edit-b'); // the first in time, the fourth on the server: nothing it could wait for stands before it
    await act(async () => undefined);
    expect(view.queryByLabelText('On completion')).toBeNull();
  });
});

describe('LS 8: by hand, late in the evening', () => {
  it.each([['America/Los_Angeles', '2026-12-31T05:30:00Z'], ['Pacific/Honolulu', '2026-12-31T05:30:00Z']])('LS 8: PROBE %s, the evening of December 30: what the sheet says and which day is sent', async (tz, now) => {
    zone(tz);
    clock(new Date(now));
    rows = [text('a', 'Hello', day(3, { at: '18:30' }))];
    const view = await open();
    await tap(view, 'content-row-push-a');
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined);
    expect(view.getByText('This delivers “Hello” to 12 active clients on Wednesday, December 30.')).toBeTruthy();
    expect(view.getByText('Goes out now.')).toBeTruthy();
    await later(1100);
    await tap(view, 'push-confirm-submit');
    const day_ = (z: string) => new Date(String(sent('/push').at(-1)!.fire_at)).toLocaleDateString('en-US', { timeZone: z });
    expect([day_(tz), day_('America/New_York')]).toEqual(['12/30/2026', '12/31/2026']);
  });
});

describe('LS 10: what a screen reader meets, in order', () => {
  it('LS 10: the form of a check-in from top to foot', async () => {
    const view = await add('Message');
    await press(view, 'Day 7 check-in');
    const all = parts(sheet(view)).filter((p) => p.props.accessibilityLabel || p.type === 'Text').map((p) => String(p.props.accessibilityLabel ?? said(p)));
    const place = (words: string) => all.findIndex((w) => w.startsWith(words));
    const order = ['Add content', 'What are you adding?', 'Workout program', 'Check-in', 'Add first name', 'Maya reads: ', 'Your client gets', 'Delivery timing', 'Right away', 'On a day', 'Day', 'Time, 9 AM', 'On Day 7 at 9 AM'].map(place);
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('LS 12: in the phone\'s own engine', () => {
  const small = (all: Placed[]) => all.filter((a) => a.part.props.accessibilityRole === 'button' && (a.height < 43.5 || a.width < 43.5)).map((a) => String(a.part.props.accessibilityLabel));
  const wrongOf = (all: Placed[], width: number) => [
    ...all.filter((a) => a.part.type === 'Text').flatMap((t) => cut(t).map((word) => `"${word}" is broken by letters`)),
    ...all.filter((a) => a.part.type === 'Text' && right(a) > width + 0.5).map((t) => `"${said(t.part)}" runs off the page`),
    ...small(all).map((label) => `${label} is smaller than 44`),
  ];
  it.each([320, 360, 375, 390])('LS 12: %i wide: a text on the longest date in edit, a client without a name; one that waits; the last sheet', async (width) => {
    clock(NOON);
    mockClients.mockImplementation(async () => ({ data: [] }));
    for (const fontScale of [1, 1.3, 2]) {
      phone(width, 844, fontScale);
      rows = [checkIn('a', WEEK, date(new Date(2027, 8, 29, 9), { at: '23:55' })), legs('w', { display_title: 'Lower body transformation, week one' }), text('b', 'Well done {first_name}', { cadence_kind: 'on_completion' })];
      const view = await edit('a');
      expect(view.getByText('On Wednesday, September 29 at 11:55 PM, each client\'s time.')).toBeTruthy();
      expect([fontScale, wrongOf(onPhone(sheet(view), { ...size, height: 5000 }), width)]).toEqual([fontScale, []]);
      await press(view, 'Cancel');
      await tap(view, 'content-row-edit-b');
      await act(async () => undefined);
      expect([fontScale, wrongOf(onPhone(sheet(view), { ...size, height: 5000 }), width)]).toEqual([fontScale, []]);
      await press(view, 'Cancel');
      await tap(view, 'content-row-push-a');
      await tap(view, 'push-prompt-existing');
      await act(async () => undefined);
      const line = view.getByTestId('push-confirm-hour');
      expect(said(line as unknown as Part)).toBe('Goes out at 11:55 PM, each client\'s time.');
      await view.unmount();
      client.clear();
    }
  });
});

describe('LS 13: a word of 40, a word in brackets', () => {
  it('LS 13: the error goes when the word goes, and what was typed is what is sent', async () => {
    const view = await add('Message');
    for (const typed of ['Hey {cleitnname}', 'Hey {First Name}, see {Coach}', '{{plan}}']) {
      await write(view, typed);
      await save(view);
      expect(view.getByTestId('content-attach-error')).toBeTruthy();
      expect(box(view).props.value).toBe(typed);
    }
    expect(sent()).toEqual([]);
    await write(view, `{name}${'x'.repeat(1994)}`);
    await save(view);
    expect(view.getByText('Too long by 6 characters. Shorten the message.')).toBeTruthy();
    await write(view, `{name}${'x'.repeat(1988)}`);
    await save(view);
    expect([sent().length, String(sent()[0].display_caption).length]).toEqual([1, 2000]);
  });
});
