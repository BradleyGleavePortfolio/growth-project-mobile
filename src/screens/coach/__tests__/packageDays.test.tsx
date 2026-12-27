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

describe('the list of the package', () => {
  it('1: stands in the order of days: Right away, the days, inside a day by hour, then the dates; what waits stays under its workout', async () => {
    rows = [text('g', 'Week done', day(7, { at: '09:00' })), text('d', 'Evening', day(3, { at: '18:30' })), legs('e', day(5)), text('f', 'Well done', { cadence_kind: 'on_completion' }),
      text('i', 'New year', date(JAN4, { at: '05:00' })), text('c', 'Morning', day(3, { at: '09:00' })), piece('b', day(3)), piece('h', date(JAN4)), piece('a')];
    const view = await open();
    expect(view.getAllByTestId(/^content-row-[a-z]$/).map((r) => String(r.props.testID).slice(-1)).join('')).toBe('abcdefghi');
  });

  it('1: "On completion" reads the server\'s order, not the shown one: the last piece saved is a workout that stands first in the list', async () => {
    rows = [piece('a', day(4)), legs('b')];
    const view = await add('Message');
    await press(view, 'On completion');
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
  });

  it('1: and is not offered when a workout is only shown last', async () => {
    rows = [legs('b', day(9)), piece('a')];
    const view = await add('Message');
    expect(view.queryByLabelText('On completion')).toBeNull();
  });

  it('2: the second line says the kind, the day and the hour', async () => {
    rows = [text('a', 'One'), piece('b', { asset_type: 'workout_program', ...day(1) }), text('c', 'Two', day(3, { at: '09:00' })), checkIn('d', 'Three', day(7, { at: '05:00' })), text('e', 'Four', date(JAN4, { at: '18:30' }))];
    const view = await open();
    const lines = { a: ['Message', 'Right away'], b: ['Workout program', 'Day 1'], c: ['Message', 'Day 3 at 9 AM'], d: ['Check-in', 'Day 7 at 5 AM'], e: ['Message', 'Monday, January 4, 2027 at 6:30 PM'] };
    for (const [id, line] of Object.entries(lines)) for (const words of line) expect(within(view.getByTestId(`content-row-${id}`)).getByText(words)).toBeTruthy();
  });

  it('3: a text is named by its first words in the row, in its three spoken labels and in both sheets', async () => {
    clock(NOON);
    rows = [text('a', SORE, { display_title: 'An old title', ...day(3, { at: '09:00' }) })];
    const view = await open();
    const [name, heard] = ['Hey {first name}, today you might...', 'Hey first name, today you might...'];
    const title = within(view.getByTestId('content-row-a')).getByText(name);
    expect([title.props.numberOfLines, title.props.accessibilityLabel]).toEqual([2, heard]);
    expect(['push', 'edit', 'remove'].map((sign) => view.getByTestId(`content-row-${sign}-a`).props.accessibilityLabel)).toEqual([`Send ${heard} to existing clients`, `Edit ${heard}`, `Remove ${heard}`]);
    await tap(view, 'content-row-push-a');
    expect(view.getByText(`Send “${name}” to the clients who already own this package, or add it for future clients only.`)).toBeTruthy();
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined);
    expect(view.getByText(`This delivers “${name}” to 12 active clients on Wednesday, December 30.`)).toBeTruthy();
  });

  it('4: nothing there yet: the sentence names a message and a check-in, and no video', async () => {
    const view = await open();
    expect(view.getByText('Attach a workout, plan, PDF, message or check-in and choose when clients receive it.')).toBeTruthy();
  });

  it.each([['a', 'Remove this message?', 'Nobody gets it from now on. Messages already sent stay in the chat.'], ['b', 'Remove this check-in?', 'Nobody gets it from now on. Messages already sent stay in the chat.'],
    ['c', 'Remove this content?', 'Clients who already received it keep it. New clients will no longer get it.']])('5: removing %s asks "%s"', async (id, title, words) => {
    rows = [text('a', 'Hello'), checkIn('b', WEEK), piece('c')];
    const view = await open();
    await tap(view, `content-row-remove-${id}`);
    expect(alert.mock.calls.at(-1)!.slice(0, 2)).toEqual([title, words]);
  });
});

describe('the form: the words', () => {
  it('6: the kinds; Video is not offered (it waits for the first update), PDF is', async () => {
    const view = await add();
    for (const name of ['Workout program', 'Workout plan', 'Meal plan', 'PDF', 'Message', 'Check-in']) expect(kind(view, name).props.accessibilityState).toEqual({ selected: name === 'Workout program', disabled: false });
    expect(view.queryByLabelText('Video')).toBeNull();
  });

  it('6: a video that a package holds is shown, can be moved and taken out', async () => {
    rows = [piece('a', { asset_type: 'video', display_title: 'Squat form' })];
    const view = await edit('a');
    expect(picked(view)).toEqual(['Video']);
    await tap(view, 'content-attach-cadence-disclosure');
    await press(view, 'On a day');
    await fireEvent.changeText(daysField(view), '2');
    await save(view);
    expect(sent()).toEqual([{ display_title: 'Squat form', display_caption: null, cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 1 } }]);
    await tap(view, 'content-row-remove-a');
    expect(alert.mock.calls.at(-1)![0]).toBe('Remove this content?');
  });

  it.each([['a', 'Message'], ['b', 'Check-in'], ['c', 'PDF']])('6: in edit of %s the kind %s is on, and all are locked', async (id, name) => {
    rows = [text('a', 'Hello'), checkIn('b', WEEK), piece('c')];
    const view = await edit(id);
    expect(picked(view)).toEqual([name]);
    for (const other of ['Workout program', 'PDF', 'Message', 'Check-in']) expect(kind(view, other).props.accessibilityState.disabled).toBe(true);
  });

  it.each([['Message', 'message', 2], ['Check-in', 'check_in', 6]])('7: a %s has no title and one box called Message; it goes out as %s', async (name, asset_id, offset_days) => {
    const view = await add(name);
    expect(view.queryByTestId('content-attach-title')).toBeNull();
    expect(view.queryByText('Caption (optional)')).toBeNull();
    expect(box(view).props.accessibilityLabel).toBe('Message');
    await write(view, ' Hello ');
    await save(view);
    expect(sent()).toEqual([message({ asset_id, display_caption: 'Hello', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days, at: '09:00' } })]);
  });

  it('8: "Add first name" writes at the cursor and puts the cursor behind it', async () => {
    const view = await add('Message');
    await write(view, 'Hey, today');
    await cursor(view, 3);
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('Hey {first name}, today');
    // The next one goes where the first one left the cursor.
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('Hey {first name} {first name}, today');
  });

  it('8: with the keyboard closed, in a box nobody has been in, it goes to the end; at 1,990 characters nothing goes in', async () => {
    const view = await add('Message');
    await write(view, 'Good morning');
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('Good morning {first name}');
    await write(view, 'x'.repeat(1990));
    await cursor(view, 1990);
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe('x'.repeat(1990));
  });

  it('8: it stands at the right of the label in forest, 44 to touch, and takes its own line where there is no room', async () => {
    for (const [width, fontScale, own] of [[390, 1, false], [320, 1.3, false], [320, 2, true]] as const) {
      phone(width, 844, fontScale);
      const view = await add('Message');
      const all = onPhone(sheet(view), size);
      const [link, field] = [at(all, 'content-attach-name'), at(all, 'content-attach-message')];
      const label = all.find((a) => a.part.type === 'Text' && said(a.part) === 'Message' && a.y > link.y - 60 && a.x < 30)!;
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(link.y >= end(label) - 12).toBe(own);
      if (!own) expect(right(link)).toBeGreaterThan(width - 24 - 5);
      expect(end(link)).toBeLessThanOrEqual(field.y + 0.5);
      expect(style(within(view.getByTestId('content-attach-name')).getByText('Add first name')).color).toBe(lightTokens.accentText);
      await view.unmount();
    }
  });

  it('9: the box holds plain words, as the phone types, corrects and undoes them; the name is forest in the preview', async () => {
    const view = await add('Message');
    await write(view, 'Hey {first name}, hi');
    await act(async () => undefined);
    expect([box(view).props.value, box(view).props.children ?? null]).toEqual(['Hey {first name}, hi', null]);
    const name = within(view.getByTestId('content-attach-reads')).getByText('Maya');
    expect(style(name).color).toBe(lightTokens.accentText);
  });

  it('10: under the box stands what the first client with a name will read, letter by letter, and it is gone with the name', async () => {
    mockClients.mockImplementation(async () => ({ data: [{ id: '1', name: 'one@example.com', email: 'one@example.com' }, { id: '2', name: 'two', email: 'two@example.com' }, null, { id: '3', name: '' }, { id: '4', name: 'Maya Lopez' }, { id: '5', name: 'Ben' }] }));
    const view = await add('Message');
    expect(reads(view)).toBeNull();
    for (const [typed, line] of [['Hey {first name}', 'Maya reads: Hey Maya'], ['Hey {first name}, t', 'Maya reads: Hey Maya, t'], ['Hey [Name], to {plan name}', 'Maya reads: Hey Maya, to {plan name}'], ['Hey', null]] as const) {
      await write(view, typed);
      expect(reads(view)).toBe(line);
    }
    await write(view, 'Hey {first name}');
    expect(view.getByTestId('content-attach-reads').props.numberOfLines).toBe(4);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['never comes', () => new Promise(() => undefined)],
    ['could not be read', async () => { throw refused(500); }],
    ['is no list', async () => ({ data: { items: [] } })],
    ['is empty', async () => ({ data: [] })],
    ['has only addresses', async () => ({ data: [{ id: '1', name: 'one@example.com', email: 'one@example.com' }] })],
  ])('10: while the list of clients %s, a client without a name reads it', async (_what, answer) => {
    mockClients.mockImplementation(answer);
    const view = await add('Message');
    await write(view, 'Hey {first name}, how did it go?');
    expect(reads(view)).toBe('A client without a name reads: Hey there, how did it go?');
  });

  it('10: a list that comes late changes the line, not the words', async () => {
    let come: (v: unknown) => void = () => undefined;
    mockClients.mockImplementation(() => new Promise((r) => { come = r; }));
    const view = await add('Message');
    await write(view, 'Hey {first name}');
    expect(reads(view)).toBe('A client without a name reads: Hey there');
    await act(async () => { come({ data: [{ id: '1', name: 'Ana Ruiz' }] }); });
    await waitFor(() => expect(reads(view)).toBe('Ana reads: Hey Ana'));
    expect(box(view).props.value).toBe('Hey {first name}');
  });

  it.each([
    ['Day 1 welcome', 'Message', 'message', 0, 'Hi {first name}, good to have you here. Have a look around, and write me if anything is unclear.'],
    ['Day 3 soreness', 'Message', 'message', 2, 'Hey {first name}, today you might feel pretty sore. If so, let me know and I will adjust your next workout.'],
    ['Day 7 check-in', 'Check-in', 'check_in', 6, 'Hey {first name}, how did this week go? Take a minute to check in.'],
  ])('11: one tap on "%s" sets the kind, the day and the words, and four taps save it', async (label, name, asset_id, offset_days, words) => {
    const view = await add('Message');
    expect(view.getByText('Start from a ready text')).toBeTruthy();
    await press(view, label);
    expect([picked(view), box(view).props.value, daysField(view).props.value]).toEqual([[name], words, String(offset_days + 1)]);
    for (const other of ['Day 1 welcome', 'Day 3 soreness', 'Day 7 check-in']) expect(view.queryByLabelText(other)).toBeNull();
    expect(view.queryByText('Start from a ready text')).toBeNull();
    await save(view);
    expect(sent()).toEqual([message({ asset_id, display_caption: words.replace('{first name}', '{first_name}'), cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days, at: '09:00' } })]);
  });

  it('11: a ready text goes to a day from any time and keeps the hour the coach picked; nothing is offered in edit or for another kind', async () => {
    const view = await add('Check-in');
    await tap(view, 'content-attach-time');
    await turn(5);
    await press(view, 'Right away');
    await press(view, 'Day 1 welcome');
    await save(view);
    expect(sent()[0]).toMatchObject({ asset_id: 'message', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 0, at: '05:00' } });
    await tap(view, 'content-add-button');
    expect(view.queryByText('Start from a ready text')).toBeNull();
    await press(view, 'Cancel');
    rows = [text('a', 'Hello')];
    await view.unmount();
    const again = await edit('a');
    await write(again, '');
    expect(again.queryByText('Start from a ready text')).toBeNull();
  });

  it('12: under a check-in stands what the client gets, under a message not', async () => {
    const line = 'Your client gets these words with a Check in button. It is not sent on a day the client has already checked in.';
    const view = await add('Check-in');
    expect(view.getByText(line)).toBeTruthy();
    await tapKind(view, 'Message');
    expect(view.queryByText(line)).toBeNull();
  });

  it('13: the name is saved as {first_name} and shown as {first name}; another word in brackets stops the save and is said', async () => {
    const view = await add('Message');
    await write(view, 'Hey [Name], welcome to {plan name}');
    await save(view);
    expect(view.getByText(UNKNOWN)).toBeTruthy();
    expect(sent()).toEqual([]);
    await write(view, 'Hey [Name], welcome');
    await save(view);
    expect(sent()[0].display_caption).toBe('Hey {first_name}, welcome');
  });

  it('13: the same sentence from the server is shown too, and the form keeps the words', async () => {
    answers[`post ${AT}`] = async () => { throw refused(400, { error: 'MESSAGE_WORD_UNKNOWN', code: 'MESSAGE_WORD_UNKNOWN', word: '{plan name}', message: UNKNOWN }); };
    const view = await add('Message');
    await write(view, 'Hello');
    await save(view);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not add content', UNKNOWN));
    expect(box(view).props.value).toBe('Hello');
  });
});

describe('the form: when', () => {
  it('14: a text has its card open and starts on a day, 3 or 7, until the coach touches the timing; another kind has its closed default back', async () => {
    const view = await add('Message');
    expect(view.queryByLabelText('Advanced delivery timing')).toBeNull(); // no arrow
    expect(view.getByText('Delivery timing')).toBeTruthy();
    expect([time(view), daysField(view).props.value]).toEqual([['On a day'], '3']);
    await tapKind(view, 'Check-in');
    expect([time(view), daysField(view).props.value]).toEqual([['On a day'], '7']);
    await tapKind(view, 'Message');
    expect(daysField(view).props.value).toBe('3');
    await fireEvent.changeText(daysField(view), '5');
    await tapKind(view, 'Check-in');
    expect(daysField(view).props.value).toBe('5');
    await tapKind(view, 'PDF');
    expect(view.getByText('Default · Right away')).toBeTruthy();
    expect(view.queryByTestId('content-attach-cadence-advanced')).toBeNull();
    await fireEvent.press(await view.findByLabelText('House rules, PDF'));
    await save(view);
    expect(sent()[0]).toMatchObject({ asset_type: 'pdf', cadence_kind: 'immediate', cadence_payload: {} });
  });

  it('14: the time a coach set for a workout goes with it to a message', async () => {
    const view = await add('Meal plan');
    await tap(view, 'content-attach-cadence-disclosure');
    await press(view, 'On a day');
    await fireEvent.changeText(daysField(view), '12');
    await tapKind(view, 'Message');
    expect([time(view), daysField(view).props.value]).toEqual([['On a day'], '12']);
  });

  it('15: Day N is saved as N - 1 and opened as N, for a workout too; no hour goes out with it', async () => {
    const view = await add('Workout plan');
    await fireEvent.press(await view.findByLabelText('Leg day, 3 exercises'));
    await tap(view, 'content-attach-cadence-disclosure');
    await press(view, 'On a day');
    expect(view.queryByText(/after purchase/i)).toBeNull();
    for (const [typed, offset_days] of [['1', 0], ['2', 1], ['366', 365]] as const) {
      await fireEvent.changeText(daysField(view), typed);
      await save(view);
      expect(sent().at(-1)).toMatchObject({ cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days } });
      expect(Object.keys(sent().at(-1)!.cadence_payload as Row)).toEqual(['offset_days']);
      await tap(view, 'content-add-button');
      await tapKind(view, 'Workout plan');
      await fireEvent.press(await view.findByLabelText('Leg day, 3 exercises'));
      await tap(view, 'content-attach-cadence-disclosure');
      await press(view, 'On a day');
    }
    await view.unmount();
    rows = [legs('a', day(1))];
    const again = await edit('a');
    expect(daysField(again).props.value).toBe('1');
  });

  it.each(['0', '367', '', '1.5', '-1', 'two'])('15: a day "%s" is refused, and no sentence promises it', async (typed) => {
    const view = await add('Message');
    await write(view, 'Hello');
    await fireEvent.changeText(daysField(view), typed);
    expect(view.queryByText(/^On Day/)).toBeNull();
    await save(view);
    expect(view.getByText('Pick a day from 1 to 366.')).toBeTruthy();
    expect(sent()).toEqual([]);
  });

  it('16: one row holds the hour; a tap opens the phone\'s own wheel right under it, in steps of five, and the next closes it', async () => {
    const view = await add('Message');
    const row = view.getByTestId('content-attach-time');
    expect([row.props.accessibilityLabel, row.props.accessibilityState, style(row).minHeight]).toEqual(['Time, 9 AM', { expanded: false }, 52]);
    expect(view.queryByTestId('phone-time')).toBeNull();
    await tap(view, 'content-attach-time');
    expect(mockPickers.time).toMatchObject({ mode: 'time', display: 'spinner', minuteInterval: 5 });
    expect([mockPickers.time.value.getHours(), mockPickers.time.value.getMinutes()]).toEqual([9, 0]);
    const all = onPhone(sheet(view), { ...size, height: 3000 });
    expect(at(all, 'phone-time').y - end(at(all, 'content-attach-time'))).toBeLessThan(1);
    await turn(18, 30);
    expect(view.getByTestId('content-attach-time').props.accessibilityLabel).toBe('Time, 6:30 PM');
    await tap(view, 'content-attach-time');
    expect(view.queryByTestId('phone-time')).toBeNull();
    await write(view, 'Hello');
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({ offset_days: 2, at: '18:30' });
  });

  it('16: no row for Right away or On completion; an hour saved in another way is shown as it is', async () => {
    rows = [text('a', 'Hello', day(3, { at: '09:02' })), legs('b')];
    const view = await edit('a');
    expect(view.getByTestId('content-attach-time').props.accessibilityLabel).toBe('Time, 9:02 AM');
    await press(view, 'Right away');
    expect(view.queryByTestId('content-attach-time')).toBeNull();
    await save(view);
    expect(sent()[0]).toMatchObject({ cadence_kind: 'immediate', cadence_payload: {} });
  });

  it.each([['Pacific/Honolulu', NOON], ['America/New_York', new Date(2027, 2, 14, 1, 30)], ['America/New_York', new Date(2027, 10, 7, 1, 30)]])(
    '16: the hour is read on this phone and only the hour goes out: %s, %s', async (tz, now) => {
      zone(tz);
      clock(now);
      const view = await add('Message');
      await write(view, 'Hello');
      await tap(view, 'content-attach-time');
      for (const [h, m, hour] of [[2, 30, '02:30'], [0, 0, '00:00'], [23, 55, '23:55']] as const) {
        await act(async () => { const d = new Date(mockPickers.time.value); d.setHours(h, m); mockPickers.time.onValueChange!({}, d); });
        expect([mockPickers.time.value.getHours(), mockPickers.time.value.getMinutes()]).toEqual([h, m]);
        await save(view);
        expect(sent().at(-1)!.cadence_payload).toEqual({ offset_days: 2, at: hour });
        await tap(view, 'content-add-button');
        await tapKind(view, 'Message');
        await write(view, 'Hello');
        await tap(view, 'content-attach-time');
      }
    });

  it('17: from 9 PM on and before 8 AM one quiet line stands under the hour', async () => {
    const view = await add('Message');
    await tap(view, 'content-attach-time');
    for (const [h, m, line] of [[5, 0, 'In the chat at 5 AM. The phone stays quiet until 8 AM.'], [8, 0, null], [20, 55, null], [21, 0, 'In the chat at 9 PM. The phone stays quiet until 8 AM.']] as const) {
      await turn(h, m);
      expect(view.queryByText(/^In the chat at/)?.props.children ?? null).toBe(line);
    }
  });

  it('18: the sentence at the foot follows what will be saved', async () => {
    clock(NOON);
    rows = [legs('b')];
    const view = await add('Message');
    expect(view.getByText('On Day 3 at 9 AM, each client\'s time.')).toBeTruthy();
    expect(view.getByText('Day 1 is the day the client joins.')).toBeTruthy();
    await fireEvent.changeText(daysField(view), '05');
    await tap(view, 'content-attach-time');
    await turn(18, 30);
    expect(view.getByText('On Day 5 at 6:30 PM, each client\'s time.')).toBeTruthy();
    await press(view, 'On a date');
    await pickDate(view, new Date(2027, 0, 4));
    expect(view.getByText('On Monday, January 4 at 6:30 PM, each client\'s time.')).toBeTruthy();
    expect(view.queryByText('Day 1 is the day the client joins.')).toBeNull();
    await press(view, 'Right away');
    expect(view.getByText('As soon as the client joins.')).toBeTruthy();
    await press(view, 'On completion');
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    await press(view, 'On a date');
    await write(view, 'Hello');
    await save(view);
    expect(sent()[0]).toMatchObject({ cadence_kind: 'fixed_calendar', cadence_payload: { release_at: JAN4.toISOString(), at: '18:30' } });
  });

  it('18: the calendar of a text comes into sight as a whole, however much stands under it; any other form goes to its end', async () => {
    const calendar = async (view: RenderResult) => {
      await press(view, 'On a date');
      await tap(view, 'content-attach-day');
      const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined).mockClear();
      mockSight.mockClear();
      for (const height of [0, 330, 370]) await fireEvent(view.getByTestId('content-attach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 326, height } } });
      return [mockSight.mock.calls.length, toEnd.mock.calls.length];
    };
    const view = await add('Message');
    expect(await calendar(view)).toEqual([1, 0]);
    await tapKind(view, 'PDF');
    await tap(view, 'content-attach-cadence-disclosure');
    expect(await calendar(view)).toEqual([0, 1]);
  });

  it('18: a workout on a day says the start of that day', async () => {
    const view = await add('Meal plan');
    await tap(view, 'content-attach-cadence-disclosure');
    await press(view, 'On a day');
    await fireEvent.changeText(daysField(view), '2');
    expect(view.getByText('On Day 2, from the start of the day.')).toBeTruthy();
    expect(view.queryByTestId('content-attach-time')).toBeNull();
  });

  it('19: in edit of a text stands who gets a change; not for a new one, not for a PDF', async () => {
    const line = 'New words go to everyone who has not had this yet. A new day or time counts for new clients.';
    rows = [text('a', 'Hello'), piece('b')];
    const view = await edit('a');
    expect(view.getByText(line)).toBeTruthy();
    await press(view, 'Cancel');
    await tap(view, 'content-row-edit-b');
    expect(view.queryByText(line)).toBeNull();
    await press(view, 'Cancel');
    await tap(view, 'content-add-button');
    await tapKind(view, 'Message');
    expect(view.queryByText(line)).toBeNull();
  });
});

describe('the paper plane', () => {
  const plane = async (id = 'a') => {
    const view = await open();
    await tap(view, `content-row-push-${id}`);
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined);
    return view;
  };
  const confirm = async (view: RenderResult) => { await later(1100); await tap(view, 'push-confirm-submit'); return sent('/push').at(-1); };
  const pick = (to: Date) => act(async () => { mockPickers.date.onChange!({ type: 'set' }, to); });

  it('20: a text has no switch, says its hour, and goes as nine in the morning of the picked day with the notice on', async () => {
    clock(NOON);
    rows = [text('a', SORE, day(3, { at: '18:30' }))];
    const view = await plane();
    expect(view.queryByTestId('push-confirm-notify')).toBeNull();
    expect(view.queryByText('Notify these clients')).toBeNull();
    expect(view.getByText('Goes out at 6:30 PM, each client\'s time.')).toBeTruthy();
    await pick(new Date(2027, 0, 4));
    expect(await confirm(view)).toEqual({ audience: 'active', mode: 'push_existing', notify: true, fire_at: JAN4.toISOString() });
  });

  it('20: today, when its hour has gone by here, it goes out now', async () => {
    clock(NOON);
    rows = [checkIn('a', WEEK, day(7, { at: '09:00' }))];
    const view = await plane();
    expect(view.getByText('Goes out now.')).toBeTruthy();
    const body = await confirm(view);
    expect(body).toMatchObject({ notify: true, fire_at: new Date(NOON.getTime() + 1100).toISOString() });
  });

  it('20: early in the morning today is still nine o\'clock', async () => {
    clock(new Date(2026, 11, 30, 6));
    rows = [text('a', 'Hello', day(3, { at: '09:00' }))];
    const view = await plane();
    expect(view.getByText('Goes out at 9 AM, each client\'s time.')).toBeTruthy();
    expect(await confirm(view)).toMatchObject({ fire_at: new Date(2026, 11, 30, 9).toISOString() });
  });

  it('20: a workout goes as before: with its switch, from the start of the picked day', async () => {
    clock(NOON);
    rows = [legs('a')];
    const view = await plane();
    expect(view.queryByTestId('push-confirm-hour')).toBeNull();
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await pick(new Date(2027, 0, 4));
    expect(await confirm(view)).toEqual({ audience: 'active', mode: 'push_existing', notify: false, fire_at: new Date(2027, 0, 4).toISOString() });
  });

  it('20: a text right after a workout whose switch was turned off is sent with the notice on', async () => {
    clock(NOON);
    rows = [legs('b'), text('a', 'Hello')];
    const view = await plane('b');
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await tap(view, 'push-confirm-cancel');
    await later(600);
    await tap(view, 'content-row-push-a');
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined);
    expect(await confirm(view)).toMatchObject({ notify: true });
  });
});

describe('attacks', () => {
  const NAMES = ['Workout program', 'Workout plan', 'Meal plan', 'PDF', 'Message', 'Check-in'];
  const FIRST: Record<string, string> = { 'Workout program': 'Strength, 24 workouts', 'Workout plan': 'Leg day, 3 exercises', 'Meal plan': 'Training day, 1 meal', PDF: 'House rules, PDF' };
  const isText = (name: string) => name === 'Message' || name === 'Check-in';
  it.each(NAMES.flatMap((from) => NAMES.filter((to) => to !== from).map((to) => [from, to])))('a: %s changed to %s: nothing of the one goes out with the other, and no typed word is lost', async (from, to) => {
    const view = await add();
    const fill = async (name: string, mark: string) => {
      if (name !== 'Workout program' || mark === 'to') await tapKind(view, name);
      if (isText(name)) return;
      await fireEvent.press(await view.findByLabelText(FIRST[name]));
    };
    await fill(from, 'from');
    if (isText(from)) {
      await write(view, 'Words of a text');
      await tap(view, 'content-attach-time');
      await turn(18, 30);
    } else {
      await fireEvent.changeText(view.getByTestId('content-attach-title'), 'My title');
      await fireEvent.changeText(view.getByTestId('content-attach-caption'), 'My caption');
      await tap(view, 'content-attach-cadence-disclosure');
      await press(view, 'On a day');
    }
    await fireEvent.changeText(daysField(view), '5');
    await fill(to, 'to');
    if (isText(to) && !isText(from)) await write(view, 'Other words');
    await save(view);
    const body = sent()[0];
    if (isText(to)) {
      expect(body).toEqual(message({ asset_id: to === 'Message' ? 'message' : 'check_in', display_caption: isText(from) ? 'Words of a text' : 'Other words', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 4, at: isText(from) ? '18:30' : '09:00' } }));
    } else if (isText(from)) {
      expect(body).toMatchObject({ display_title: FIRST[to].split(',')[0], display_caption: null, cadence_kind: 'immediate', cadence_payload: {} });
    } else {
      expect(body).toMatchObject({ display_title: 'My title', display_caption: 'My caption', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 4 } });
    }
  });

  it('a: the words of a text are still there after a look at another kind', async () => {
    const view = await add('Message');
    await write(view, 'Words of a text');
    await tapKind(view, 'PDF');
    await tapKind(view, 'Message');
    expect(box(view).props.value).toBe('Words of a text');
  });

  const SAVED: [string, Row][] = [
    ['a message on a day', text('a', SORE, day(3, { at: '18:30' }))],
    ['a check-in on Day 1', checkIn('a', WEEK, day(1, { at: '00:05' }))],
    ['one of a newer app, with a rhythm', checkIn('a', WEEK, day(7, { at: '09:00', repeat: { every_days: 7 }, ends: { times: 6 }, paused: true, check_in: { ask: ['mood'], own: [] } }))],
    ['one on a date', text('a', 'Happy new year', date(JAN4, { at: '09:02', repeat: { weekdays: [1], every_weeks: 1 } }))],
    ['a paused one, right away', text('a', 'Hello', { cadence_payload: { paused: true } })],
    ['one that waits', text('a', 'Hello', { cadence_kind: 'on_completion', cadence_payload: { depends_on_content_id: 'w' } })],
    ['a PDF on a day', piece('a', day(9, { later: 1 }))],
  ];
  it.each(SAVED)('b: %s, opened and saved without a change, is sent as it was', async (_what, row) => {
    rows = [legs('w'), row];
    const view = await edit('a');
    await save(view);
    expect(sent()).toEqual([{ display_title: row.display_title, display_caption: row.display_caption, cadence_kind: row.cadence_kind, cadence_payload: row.cadence_payload }]);
  });

  it('b: edit one, close, edit the next, add: nothing of the one before is left', async () => {
    rows = [checkIn('a', WEEK, day(9, { at: '05:00', repeat: { every_days: 7 } })), text('b', 'Hello', day(2, { at: '12:00' }))];
    const view = await edit('a');
    await tap(view, 'content-attach-time');
    await press(view, 'Cancel');
    await tap(view, 'content-row-edit-b');
    await act(async () => undefined);
    expect([picked(view), box(view).props.value, daysField(view).props.value, view.getByTestId('content-attach-time').props.accessibilityLabel, view.queryByTestId('phone-time')]).toEqual([['Message'], 'Hello', '2', 'Time, 12 PM', null]);
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({ offset_days: 1, at: '12:00' });
    await tap(view, 'content-add-button');
    await tapKind(view, 'Message');
    expect([box(view).props.value, daysField(view).props.value, view.getByTestId('content-attach-time').props.accessibilityLabel]).toEqual(['', '3', 'Time, 9 AM']);
  });

  it('b: another time chosen drops the rhythm that was saved with the first; back to it, the rhythm is there', async () => {
    const saved = day(7, { at: '09:00', repeat: { every_days: 7 } });
    rows = [text('a', 'Hello', saved)];
    const view = await edit('a');
    await press(view, 'Right away');
    await press(view, 'On a day');
    await save(view);
    expect(sent()[0]).toMatchObject(saved);
  });

  it('c: 2,000 characters with ten names are saved and shown whole', async () => {
    const long = '{first name} '.repeat(10).padEnd(2000, 'x');
    const view = await add('Message');
    await write(view, long);
    await save(view);
    expect(sent()[0].display_caption).toBe(long.replace(/\{first name\}/g, '{first_name}'));
  });

  it('e: at 23:59 with the form open the day turns: the picked today becomes the new today, for a text too', async () => {
    clock(new Date(2026, 11, 30, 23, 59, 30));
    const view = await add('Check-in');
    await write(view, 'Hello');
    await press(view, 'On a date');
    await tap(view, 'content-attach-day');
    await later(40_000);
    expect(view.getByText('On Thursday, December 31 at 9 AM, each client\'s time.')).toBeTruthy();
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({ release_at: new Date(2026, 11, 31, 9).toISOString(), at: '09:00' });
  });

  it('e: a phone in Honolulu: a picked date is the same calendar day in New York', async () => {
    zone('Pacific/Honolulu');
    clock(new Date('2026-12-30T22:00:00Z'));
    rows = [text('a', 'Hello', day(3, { at: '09:00' }))];
    const view = await open();
    await tap(view, 'content-row-push-a');
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined);
    await act(async () => { mockPickers.date.onChange!({ type: 'set' }, new Date(2027, 0, 4)); });
    await later(1100);
    await tap(view, 'push-confirm-submit');
    const at9 = String(sent('/push').at(-1)!.fire_at);
    expect(new Date(at9).toLocaleDateString('en-US', { timeZone: 'America/New_York' })).toBe('1/4/2027');
  });
});

describe('the lists of the form', () => {
  it('a coach whose saved workouts have no exercise yet reads so', async () => {
    known['/v1/coach/programs/saved-workouts'] = () => ({ items: [{ id: 'w1', name: 'Empty', exercise_count: 0 }], next_cursor: null });
    const view = await add('Workout plan');
    expect(await view.findByText('No saved workouts with exercises yet. Build one in Programs, Saved workouts.')).toBeTruthy();
    known['/v1/coach/programs/saved-workouts'] = () => ({ items: [{ id: 'w1', name: 'Leg day', exercise_count: 3 }], next_cursor: null });
  });

  it('a list of saved workouts that could not be read says workouts, not programs', async () => {
    answers['get /v1/coach/programs/saved-workouts'] = async () => { throw refused(500); };
    const view = await add('Workout plan');
    expect(await view.findByText(/^Could not load your workouts/)).toBeTruthy();
  });

  it('a list that fails late, while a title is being typed, moves the page as far as it pushes the box down', async () => {
    const view = await add('Meal plan');
    const move = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined).mockClear();
    const grow = (height: number) => fireEvent(view.getByTestId('content-attach-list'), 'layout', { nativeEvent: { layout: { x: 0, y: 200, width: 342, height } } });
    await grow(74);
    expect(move).not.toHaveBeenCalled();
    await fireEvent(view.getByTestId('content-attach-title'), 'focus');
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 } }); });
    await fireEvent.scroll(view.getByTestId('content-attach-form'), { nativeEvent: { contentOffset: { x: 0, y: 120 } } });
    await grow(220); // the sentence and its button have come: 146 more
    expect(move.mock.calls).toEqual([[{ y: 266, animated: false }]]);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
    await grow(74);
    expect(move).toHaveBeenCalledTimes(1);
  });
});

describe('on the phone', () => {
  const NINE = () => [piece('a', { display_title: 'House rules' }), piece('b', { asset_type: 'workout_program', display_title: 'Strength foundations', ...day(1) }), text('c', 'Hi {first_name}, good to have you here.', day(1, { at: '09:00' })),
    legs('d', day(2)), text('e', SORE, day(3, { at: '18:30' })), checkIn('f', WEEK, day(7, { at: '05:00' })), text('g', 'New day, new start.', day(8, { at: '12:55' })),
    text('h', 'Happy new year', date(new Date(2027, 8, 29, 9), { at: '12:55' })), piece('i', { asset_type: 'meal_plan', display_title: 'Training day', ...date(JAN4) })];
  /** What a person can tap in this form, without the wheel of the phone itself. */
  const small = (all: Placed[]) => all.filter((a) => a.part.props.accessibilityRole === 'button' && (a.height < 43.5 || a.width < 43.5)).map((a) => String(a.part.props.accessibilityLabel));
  const wrongOf = (all: Placed[], width: number) => [
    ...all.filter((a) => a.part.type === 'Text').flatMap((t) => cut(t).map((word) => `"${word}" is broken by letters`)),
    ...all.filter((a) => a.part.type === 'Text' && right(a) > width + 0.5).map((t) => `"${said(t.part)}" runs off the page`),
    ...small(all).map((label) => `${label} is smaller than 44`),
  ];

  it.each([320, 360, 375, 390])('%i wide: the list by day, nothing cut, at 100, 130 and 200 percent', async (width) => {
    for (const fontScale of [1, 1.3, 2]) {
      phone(width, 844, fontScale);
      rows = NINE();
      const view = await open();
      const page = parts(drawn(view)).find((p) => p.props.testID === 'coach-package-contents')!;
      expect([fontScale, wrongOf(onPhone([page], { ...size, height: 4000 }), width)]).toEqual([fontScale, []]);
      await view.unmount();
    }
  });

  it.each([320, 360, 375, 390])('%i wide: the form of a check-in with its wheel, and the ready texts, nothing cut, at 100, 130 and 200 percent', async (width) => {
    for (const fontScale of [1, 1.3, 2]) {
      phone(width, 844, fontScale);
      const view = await add('Check-in');
      expect([fontScale, wrongOf(onPhone(sheet(view), { ...size, height: 4000 }), width)]).toEqual([fontScale, []]);
      await press(view, 'Day 7 check-in');
      await fireEvent.changeText(daysField(view), '366');
      await tap(view, 'content-attach-time');
      await turn(0, 55);
      const all = onPhone(sheet(view), { ...size, height: 4000 });
      expect([fontScale, wrongOf(all, width)]).toEqual([fontScale, []]);
      const field = at(all, 'content-attach-relative-days');
      const figures = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ type: 'Text', props: { style: { fontFamily: 'Inter_400Regular', fontSize: 16 } }, children: ['366'] }] }], size)[2].width;
      expect(field.width - 34).toBeGreaterThan(figures); // two sides of 16 and the edges
      await view.unmount();
    }
  });

  it.each([390, 393])('14: %i wide: Right away, On a day and On a date stand on one line, as drawn', async (width) => {
    phone(width, 852);
    const all = onPhone(sheet(await add('Message')), { ...size, height: 4000 });
    const times = all.filter((p) => ['Right away', 'On a day', 'On a date'].includes(String(p.part.props.accessibilityLabel)));
    expect([times.length, new Set(times.map((p) => p.y)).size]).toEqual([3, 1]);
  });

  // The sheet starts 30 under the top of an iPhone without a notch; its keys are 260 high.
  it.each([1, 1.3])('375 by 667, text at %f: while a message is typed "Add first name", the box and the first line of the preview stand above the keys', async (fontScale) => {
    phone(375, 667, fontScale);
    const view = await add('Message');
    const place = (id: string, height: number, y = 0) => fireEvent(view.getByTestId(id), 'layout', { persist: () => undefined, nativeEvent: { layout: { x: 0, y, width: 375, height } } });
    await place('content-attach-sheet', 637);
    await place('content-attach-keyboard', 637);
    await write(view, 'Hey {first name}, one more line to read. '.repeat(30));
    const laid = () => onPhone(sheet(view), { ...size, height: 637 });
    const before = laid();
    await place('content-attach-text', 400, at(before, 'content-attach-text').y - at(before, 'content-attach-form').y);
    const e = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 407, width: 375, height: 260 } };
    const move = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent(box(view), 'focus');
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', e); DeviceEventEmitter.emit('keyboardDidShow', e); });
    const { y } = move.mock.calls.at(-1)![0] as { y: number };
    const all = laid();
    const form = at(all, 'content-attach-form');
    expect(Math.round(end(form))).toBe(637 - 260);
    const seen = (p: Placed) => ({ top: p.y - y, end: end(p) - y });
    expect(seen(at(all, 'content-attach-name')).top).toBeGreaterThanOrEqual(form.y - 0.5);
    expect(seen(at(all, 'content-attach-reads')).top + 22 * fontScale).toBeLessThanOrEqual(end(form) + 0.5);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
  });

  it.each([[1, 0], [1.3, 0], [1, 260], [1.3, 260]])('375 by 667, text at %f, keys of %i: the longest error is seen whole with the button, without a touch', async (fontScale, keys) => {
    phone(375, 667, fontScale);
    const view = await add('Message');
    await write(view, 'Welcome to {plan name}');
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined).mockClear();
    await save(view);
    await fireEvent(view.getByTestId('content-attach-error'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 327, height: 66 } } });
    expect(toEnd).toHaveBeenCalledTimes(1);
    const all = onPhone(sheet(view), { ...size, height: 637 - keys });
    const form = at(all, 'content-attach-form');
    // At its end the page shows its last part, as high as the form: from the error down to the room under the button.
    expect(end(at(all, 'content-attach-submit')) + 60 - at(all, 'content-attach-error').y).toBeLessThanOrEqual(form.height);
    expect(style(view.getByText(UNKNOWN)).color).toBe(colors.error);
  });

  it('one forest button on the form; the pills of the ready texts are not picked', async () => {
    const view = await add('Message');
    const filled = parts(sheet(view)).filter((p) => style(p).backgroundColor === colors.forest);
    expect(filled.filter((p) => style(p).borderRadius === radius.button)).toHaveLength(1);
    expect(filled.filter((p) => style(p).borderRadius === radius.chip).map(said)).toEqual(['Message', 'On a day']);
  });
});
