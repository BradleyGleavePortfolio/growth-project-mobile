/**
 * COACH-PACKAGE-PARTS-C-M: what is in a package, the form that adds or changes a piece and the two sheets that send one,
 * in the picked look (Style C). The real pages under the real status bar band; only the server, the phone's date picker and
 * the signs are stood in, and what a phone would do with the room is asked of its own layout engine (phoneScreen.ts).
 * Held here: the green and Back in every state, nothing cream, one word for a client, no text squeezed or cut, a
 * button that stays on the phone, one send for two taps, and what the calendar marks is what is sent.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Animated, AppState, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, layout, lightTokens, radius } from '../../../theme/tokens';

jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, `icons-${style}`) }));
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
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: Object.create(actual.featureFlags, { mwbPrograms: { get: () => true } }) };
});
const mockSay = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown) => mockSay(method, url, body);
  return { __esModule: true, coachApi: {}, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
let mockPicker: { value: Date; minimumDate?: Date; accentColor?: string; positiveButton?: object; negativeButton?: object; accessibilityLabel?: string; onChange: (e: { type: string }, d?: Date) => void } | null = null;
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: never) => {
  mockPicker = props;
  const { style } = props as { style?: object };
  return jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: 'phone-calendar', style: [{ height: 330 }, style] });
} }));
const mockSight = jest.fn();
jest.mock('../../../ui/pickers/PhonePicker', () => ({ ...jest.requireActual('../../../ui/pickers/PhonePicker'), bringInSight: (box: unknown) => mockSight(box) }));

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';
import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';
import CoachPackageSubscribersScreen from '../payments/CoachPackageSubscribersScreen';

jest.setTimeout(120000);
const AT = '/v1/coach/packages/pkg1/contents';
type Row = Record<string, unknown>;
const piece = (over: Row = {}): Row => ({
  id: 'r1', package_id: 'pkg1', asset_type: 'workout_program', asset_id: 'a1', asset_revision_id: null, display_order: 0, cadence_kind: 'immediate',
  cadence_payload: {}, display_title: 'Strength foundations', display_caption: null, created_at: 'a', updated_at: 'b', removed_at: null, ...over,
});
const LONG = 'How to warm up before every heavy session, step by step';
const never = () => new Promise<never>(() => undefined);
const refused = (status: number) => Object.assign(new Error('refused'), { response: { status, data: {} } });
let rows: Row[];
let answers: Record<string, () => Promise<unknown>>;
const known: Record<string, () => unknown> = {
  [AT]: () => ({ contents: rows }),
  '/coach/daily-meal-plans': () => [{ id: 'd1', name: 'Training day', notes: null, slots: [{ id: 's' }] }],
  '/v1/coach/programs': () => ({ items: [{ id: 'p1', name: 'Strength foundations', filled_days: 24 }], next_cursor: null, goal_tags: [] }),
  '/v1/coach/media': () => ({ media: [{ id: 'm1', kind: 'pdf', title: LONG, status: 'ready' }] }),
  [`${AT}/r1/push/preview`]: () => ({ count: 12, audience: 'active', already_delivered: 0 }),
  [`${AT}/r1/push`]: () => ({ scheduled: 12 }),
};
const calls = (end: string) => mockSay.mock.calls.filter(([method, url]) => String(url).endsWith(end) && !(method === 'get' && end === '/contents'));

const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
type Size = { width: number; height: number; fontScale: number };
let size: Size;
const phone = (os: typeof Platform.OS, width: number, height: number, fontScale = 1) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  size = { width, height, fontScale };
  Dimensions.set({ window: { ...size, scale: 3 } });
};
/** The edges of the phones here: a notch, an iPhone without one, Android. */
const edges = () => (size.height < 700 ? { top: Platform.OS === 'ios' ? 20 : 24, bottom: 0, left: 0, right: 0 } : { top: 47, bottom: 34, left: 0, right: 0 });
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Under = () => <Text>the page under it</Text>;
let client: QueryClient;
async function open(title: string | undefined = NAME, name = 'CoachPackageContents'): Promise<RenderResult> {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: size.width, height: size.height }, insets: edges() }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
            <Stack.Screen name="Under" component={Under} />
            <Stack.Screen name="CoachPackageContents" component={CoachPackageContentsScreen as never} />
            <Stack.Screen name="CoachPackagesList" component={CoachPackagesListScreen as never} />
            <Stack.Screen name="CoachPackageSubscribers" component={CoachPackageSubscribersScreen as never} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
  await act(async () => { nav.navigate(name, { packageId: 'pkg1', title }); });
  return view;
}
const add = async (kind?: string) => {
  const view = await open();
  await fireEvent.press(view.getByTestId('content-add-button'));
  if (kind) await fireEvent.press(view.getByLabelText(kind));
  await act(async () => undefined);
  return view;
};
/** The card of a message is open by itself (PACKAGE-DAYS-M). */
const timing = async (view: RenderResult, time: string) => { const arrow = view.queryByTestId('content-attach-cadence-disclosure'); if (arrow) await fireEvent.press(arrow); await fireEvent.press(view.getByLabelText(time)); };
const ask = async () => { const view = await open(); await fireEvent.press(view.getByTestId('content-row-push-r1')); return view; };
const confirm = async () => { const view = await ask(); await fireEvent.press(view.getByTestId('push-prompt-existing')); await act(async () => undefined); return view; };
/** Taps before the page is drawn again, without waiting for what they start. */
const touch = (n: { props: Row }, times: number) => act(async () => { const tap = n.props.onClick as (e: unknown) => void; for (let i = 0; i < times; i += 1) tap({ stopPropagation: () => undefined }); });
const NOON = new Date(2026, 11, 30, 12);
const clock = (now: Date) => jest.useFakeTimers({ now, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
/** A press on the button that sends, once the sheet has been open for the second in which it takes none. */
const send = async (view: RenderResult) => { await later(1000); await fireEvent.press(view.getByTestId('push-confirm-submit')); };
const pick = (day: Date) => act(async () => { mockPicker!.onChange({ type: 'set' }, day); });
/** A day as the last sheet writes it; the form and the list add the year. */
const dayOf = (d: Date, year?: 'numeric') => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year });
/** The short wait: the answer about who gets it does not come. */
const waiting = async () => { answers[`${AT}/r1/push/preview`] = never; const view = await ask(); await touch(view.getByTestId('push-prompt-existing'), 1); return view; };

type Node = { type: string; props: Row; parent: Node | null; children: (Node | string)[] };
const style = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as never) ?? {}) as Record<string, number | string | undefined>;
const greenOf = (n: unknown): Node => {
  let at = n as Node | null;
  while (at && style(at).backgroundColor !== lightTokens.surface.masthead) at = at.parent;
  if (!at) throw new Error('not on the green');
  return at;
};
/** Everything drawn, as the phone's engine takes it. A page sheet is a window of its own: `sheet` gives what is in it. */
const drawn = (view: RenderResult) => ([view.toJSON()].flat() as unknown as Part[]);
const parts = (tree: (Part | string)[]): Part[] => tree.flatMap((p) => (typeof p === 'string' ? [] : [p, ...parts(p.children ?? [])]));
const sheet = (view: RenderResult) => parts(drawn(view)).find((p) => p.type === 'Modal')!.children as Part[];
const page = (view: RenderResult) => parts(drawn(view)).find((p) => p.props.testID === 'coach-package-contents')!;
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const at = (all: Placed[], id: string) => all.find((a) => a.part.props.testID === id)!;
const words = (all: Placed[], text: string) => all.find((a) => a.part.type === 'Text' && said(a.part) === text)!;
const right = (p: Placed) => p.x + p.width;
const end = (p: Placed) => p.y + p.height;
const inside = (outer: Part, all: Placed[]) => { const own = new Set(parts([outer])); return all.filter((a) => own.has(a.part)); };
/** The words of a text that are wider than the room it has: a phone breaks them by letters. */
const cut = (t: Placed) => said(t.part).split(' ').filter((word) => onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [
  { ...t.part, props: { ...t.part.props, style: { ...(StyleSheet.flatten(t.part.props.style as never) as object), flex: undefined } }, children: [word] }] }], { ...size, width: 5000 })[2].width > t.width + 0.5);

let alert: jest.SpyInstance;
beforeEach(() => {
  rows = [piece()]; answers = {}; mockPicker = null;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockSay.mockReset().mockImplementation(async (_method: string, url: string) => (answers[url] ? answers[url]() : { data: known[url]?.() ?? {} }));
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  phone('ios', 390, 844);
});
afterEach(async () => {
  jest.useRealTimers();
  client.clear();
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

const NAME = 'Strength, 12 weeks';
const STATES: [string, () => void, string, string][] = [
  ['with its pieces', () => undefined, 'content-row-r1', NAME],
  ['with nothing yet', () => { rows = []; }, 'content-empty', NAME],
  ['while it loads', () => { answers[AT] = never; }, 'content-loading', NAME],
  ['when it did not load', () => { answers[AT] = async () => { throw refused(500); }; }, 'content-error', NAME],
  ['without a name', () => undefined, 'content-row-r1', ''],
];

describe('the page', () => {
  it.each(STATES)('%s: the green reaches the clock, with Back and the name in serif; the one button stands under it', async (_state, set, id, title) => {
    set();
    const view = await open(title);
    const name = title || 'Package content';
    const head = view.getByRole('header', { name });
    expect(style(head)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: lightTokens.textOnAccent });
    expect(style(greenOf(head)).paddingTop).toBe(edges().top + layout.statusBarGap);
    expect(greenOf(view.getByRole('button', { name: 'Go back' }))).toBe(greenOf(head));
    expect(view.getByText('icons-light')).toBeTruthy(); // the clock is light
    expect(view.getByTestId(id)).toBeTruthy();
    expect(style(view.getByTestId('content-add-button'))).toMatchObject({ minHeight: 54, borderRadius: radius.button, backgroundColor: colors.forest });
    await fireEvent.press(view.getByLabelText('Go back'));
    expect(view.getByText('the page under it')).toBeTruthy();
    expect(style(view.getByTestId('status-bar-band')).backgroundColor).toBe(STATUS_BAR_BONE);
  });

  it('when it did not load, Try again reads it once more', async () => {
    answers[AT] = async () => { throw refused(500); };
    const view = await open();
    delete answers[AT];
    await fireEvent.press(view.getByLabelText('Try again'));
    expect(view.getByTestId('content-row-r1')).toBeTruthy();
  });

  it('when it did not load and nobody knows why, the sentence asks for the button that is there, not for a pull', async () => {
    answers[AT] = () => Promise.reject({});
    const view = await open();
    expect(view.getByText('Could not load content. Try again.')).toBeTruthy();
    delete answers[AT];
    await fireEvent.press(view.getByLabelText('Try again'));
    expect(view.getByTestId('content-row-r1')).toBeTruthy();
  });

  it('a piece says its picked day in place of "On a date"', async () => {
    const day = new Date(2027, 0, 4, 9).toISOString();
    rows = [piece({ cadence_kind: 'fixed_calendar', cadence_payload: { release_at: day } }), piece({ id: 'r2', cadence_kind: 'fixed_calendar' })];
    const view = await open();
    expect(view.getByText('Monday, January 4, 2027')).toBeTruthy();
    expect(view.getAllByText('On a date')).toHaveLength(1); // the piece without one
  });

  it.each([320, 360, 390])('%i wide: a name is never squeezed, and its three signs stand whole at the right', async (width) => {
    const wrong: string[] = [];
    for (const fontScale of [1, 1.235, 1.3, 2]) { // 1.235: the iPhone's last step before the signs turn
      phone('ios', width, 844, fontScale);
      rows = [piece({ id: 'a', display_title: 'Run' }), piece({ id: 'b', display_title: LONG, cadence_kind: 'fixed_calendar', cadence_payload: { release_at: new Date(2027, 8, 29, 9).toISOString() } }), piece({ id: 'c', display_title: 'Photoshoot transformation' })];
      const view = await open();
      const all = onPhone([page(view)], size);
      for (const r of rows) {
        const row = at(all, `content-row-${r.id}`);
        const own = inside(row.part, all);
        const [name, send] = [words(own, String(r.display_title)), at(all, `content-row-push-${r.id}`)];
        const signs = ['push', 'edit', 'remove'].map((s) => at(all, `content-row-${s}-${r.id}`));
        const say = (what: string) => wrong.push(`${fontScale * 100} percent, ${r.id}: ${what}`);
        for (const t of own.filter((a) => a.part.type === 'Text')) if (cut(t).length) say(`"${cut(t)}" is broken by letters`);
        if (signs.some((s) => Math.round(s.width) !== 44 || Math.round(s.height) !== 44)) say('a sign is smaller than 44');
        if (Math.round(right(signs[2])) !== width - 24 + 12) say('the signs do not end on the side line');
        if (row.height < 72 || signs.some((s) => end(s) > end(row) + 0.5)) say('the row is too low');
        const under = send.y >= end(name);
        if (under !== (fontScale >= 1.3 || width === 320)) say(`the signs stand ${under ? 'under' : 'beside'} the name`);
        if (!under && right(name) > send.x) say('the name runs into the signs');
      }
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });

  it.each([320, 360, 390, 430])('%i wide: the dot stands between the kind and the time, and is gone when the time takes the next line', async (width) => {
    const wrong: string[] = [];
    for (const fontScale of [1, 1.3, 2]) {
      phone('ios', width, 844, fontScale);
      const day = new Date(2027, 8, 29, 9);
      rows = [piece({ id: 'a', asset_type: 'workout_plan' }), piece({ id: 'b', asset_type: 'workout_plan', cadence_kind: 'fixed_calendar', cadence_payload: { release_at: day.toISOString() } })];
      const view = await open();
      const all = onPhone([page(view)], size);
      for (const [id, when] of [['a', 'Right away'], ['b', dayOf(day, 'numeric')]]) {
        const own = inside(at(all, `content-row-${id}`).part, all);
        const [kind, dot, time] = [/^Workout plan/, /·/, new RegExp(`${when}$`)].map((w) => own.find((a) => a.part.type === 'Text' && w.test(said(a.part)))!);
        const say = (what: string) => wrong.push(`${fontScale * 100} percent, ${when}: ${what}`);
        // What lies outside a box that cuts is not seen.
        const seen = own.filter((b) => style(b.part).overflow === 'hidden' && parts([b.part]).includes(dot.part)).every((b) => right(dot) > b.x + 0.5 && dot.x < right(b) - 0.5);
        const turned = time.y >= kind.y + 20;
        if (fontScale === 1 && turned !== (id === 'b')) say(`the time ${turned ? 'takes the next line' : 'stays on the line'}`);
        if (turned && seen) say('a dot is left hanging');
        if (turned && Math.abs(time.x - kind.x) > 0.5) say('the time does not start under the kind');
        if (right(time) > right(own[0]) + 0.5) say('the time runs out of the row and is cut off');
        if (!turned && (!seen || right(dot) > time.x + 0.5 || (dot !== kind && dot.x < right(kind) - 0.5))) say('the dot is not between the two');
      }
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });

  it.each([[320, 568], [360, 640], [375, 667], [390, 844]])('%i by %i: Add content ends on the page and the list keeps room for a piece, with the longest name', async (width, height) => {
    const [tabBar, wrong] = [49, [] as string[]];
    for (const fontScale of [1, 1.3, 2]) for (const title of ['Run', 'x'.repeat(8).concat(' transformation'.repeat(7)).slice(0, 120)]) {
      phone('ios', width, height, fontScale);
      const view = await open(title);
      const all = onPhone([page(view)], { ...size, height: height - tabBar });
      const say = (what: string) => wrong.push(`${fontScale * 100} percent, a name of ${title.length}: ${what}`);
      if (end(at(all, 'content-add-button')) > height - tabBar - 24) say('the button falls off the page');
      if (at(all, 'content-list').height < 72) say(`the list has ${Math.round(at(all, 'content-list').height)}`);
      if (cut(words(all, title)).length) say('the name is broken by letters');
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });
});

describe('every state: nothing cream, one word for a client, nothing called a push, no long dash, no pull that is not there, no word broken', () => {
  // The old look's cream, whichever way it was named.
  const CREAM = [colors.cream, 'rgba(176,141,87,0.2)', 'rgba(176,141,87,0.15)'].map((c) => c.toLowerCase().replace(/\s/g, ''));
  /** Every ground and edge, and everything read or spoken. */
  const look = (view: RenderResult) => {
    const all = parts(drawn(view));
    const grounds = all.flatMap((p) => { const s = style(p); return [s.backgroundColor, s.borderColor, s.borderTopColor].filter(Boolean).map((c) => String(c).toLowerCase().replace(/\s/g, '')); });
    const heard = all.flatMap((p) => [p.type === 'Text' ? said(p) : '', p.props.accessibilityLabel, p.props.accessibilityHint, p.props.placeholder].filter(Boolean).map(String));
    return [...grounds.filter((c) => CREAM.includes(c)), ...heard.filter((w) => /buyer|push|\u2014|pull to/i.test(w))];
  };
  const SHOWN: [string, () => Promise<RenderResult>][] = [
    ...STATES.map(([state, set]) => [`the page ${state}`, async () => { set(); return open(); }] as [string, () => Promise<RenderResult>]),
    ['the page when nobody knows why it did not load', async () => { answers[AT] = () => Promise.reject({}); return open(); }],
    ...['Workout program', 'Meal plan', 'PDF', 'Message', 'Check-in'].map((kind) => [`Add content, ${kind}`, () => add(kind)] as [string, () => Promise<RenderResult>]),
    ...['On a day', 'On a date'].map((time) => [`Add content, ${time}`, async () => { const view = await add(); await timing(view, time); return view; }] as [string, () => Promise<RenderResult>]),
    ['Edit content', async () => { const view = await open(); await fireEvent.press(view.getByTestId('content-row-edit-r1')); return view; }],
    ['the question', ask],
    ['the wait', waiting],
    ['the sheet that sends', confirm],
    ['the sheet without a client', async () => { answers[`${AT}/r1/push/preview`] = async () => ({ data: { count: 0 } }); return confirm(); }],
    ['the sheet that sends, Android', async () => { phone('android', size.width, 640, size.fontScale); return confirm(); }],
  ];
  it.each(SHOWN)('%s', async (_name, show) => { expect(look(await show())).toEqual([]); });

  it.each(SHOWN)('%s, 320 wide with text at 200 percent', async (_name, show) => {
    phone('ios', 320, 568, 2);
    const view = await show();
    const modal = parts(drawn(view)).find((p) => p.type === 'Modal');
    // A page sheet stops the engine, so what is in it is laid out by itself; the close sign is a letter the font has not.
    const tree = JSON.parse(JSON.stringify(modal ? modal.children : [page(view)]).split('✕').join('x')) as Part[];
    const all = onPhone(tree, { ...size, insets: edges() });
    expect(all.filter((a) => a.part.type === 'Text').flatMap(cut)).toEqual([]);
  });

  it('the phone\'s own questions and answers say client too', async () => {
    clock(NOON);
    const view = await confirm();
    await act(async () => { mockPicker!.onChange({ type: 'set' }, new Date(2099, 0, 5)); });
    await send(view);
    expect(alert).toHaveBeenLastCalledWith('Scheduled', 'This delivers to 12 active clients.');
    await fireEvent.press(view.getByTestId('content-row-remove-r1'));
    expect(alert.mock.calls.at(-1)!.slice(0, 2)).toEqual(['Remove this content?', 'Clients who already received it keep it. New clients will no longer get it.']);
    answers[`${AT}/r1/push/preview`] = async () => { throw refused(500); };
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    expect(alert.mock.calls.at(-1)![0]).toBe('Could not check clients');
  });
});

describe('the form', () => {
  it('green top with the serif title and Cancel at its right; round kinds, the picked one forest; white fields', async () => {
    const view = await add('PDF');
    const head = view.getByRole('header', { name: 'Add content' });
    const bar = greenOf(head);
    expect(style(head).fontFamily).toBe('CormorantGaramond_400Regular');
    const all = onPhone(sheet(view), { ...size, height: 844 - 57 });
    const cancel = all.find((a) => a.part.props.accessibilityLabel === 'Cancel')!;
    expect(greenOf(view.getByLabelText('Cancel'))).toBe(bar);
    expect([cancel.width, cancel.height, right(cancel)]).toEqual([44, 44, 390 - 24 + 10]);
    const kind = (name: string) => view.getAllByRole('button', { name })[0];
    expect(style(kind('PDF'))).toMatchObject({ backgroundColor: colors.forest, borderRadius: radius.chip, minHeight: 44 });
    expect(kind('PDF').props.accessibilityState).toMatchObject({ selected: true, disabled: false });
    expect(style(kind('Message')).backgroundColor).toBeUndefined();
    for (const id of ['content-attach-title', 'content-attach-caption']) expect(style(view.getByTestId(id)).backgroundColor).toBe(lightTokens.bgSurface);
    expect(view.getByText('Default · Right away')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Cancel'));
    expect(view.queryByTestId('content-attach-form')).toBeNull();
  });

  it('in edit the kinds are locked, the own one marked', async () => {
    const view = await open();
    await fireEvent.press(view.getByTestId('content-row-edit-r1'));
    expect(view.getByRole('header', { name: 'Edit content' })).toBeTruthy();
    expect(view.getByLabelText('Workout program').props.accessibilityState).toEqual({ selected: true, disabled: true });
    expect(view.getByLabelText('PDF').props.accessibilityState).toEqual({ selected: false, disabled: true });
  });

  it.each<[typeof Platform.OS, number]>([['ios', 16], ['android', 47 + 16]])('%s: the title has %i pt above it, so it never stands under the clock', async (os, room) => {
    phone(os, 390, 844);
    const view = await add();
    expect(style(greenOf(view.getByRole('header', { name: 'Add content' }))).paddingTop).toBe(room);
    await fireEvent.press(view.getByLabelText('Cancel'));
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    expect(style(greenOf(view.getByRole('header', { name: 'Send to clients' }))).paddingTop).toBe(room);
    // Nothing above the green: the room at the top is counted once.
    expect(words(onPhone(sheet(view), { ...size, insets: edges() }), 'Send to clients').y).toBe(room + 2);
  });

  it.each([320, 360, 390])('%i wide: every kind, file and time keeps its words whole and stays on the page, at every text size', async (width) => {
    const wrong: string[] = [];
    for (const fontScale of [1, 1.3, 2]) {
      phone('ios', width, 844, fontScale);
      const view = await add('PDF');
      await timing(view, 'On a day');
      const all = onPhone(sheet(view), size);
      const pills = all.filter((a) => style(a.part).borderRadius === radius.chip);
      expect(pills).toHaveLength(6 + 1 + 3); // the kinds, the file, the times
      for (const p of pills) {
        const t = all.find((a) => a.part === p.part.children![0])!;
        if (cut(t).length || right(p) > width - 24 + 0.5 || p.height < 44) wrong.push(`${fontScale * 100} percent: ${said(p.part)}`);
      }
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });

  // The sheet starts 57 under the top of a phone with a notch, 30 without one; the keys as tall as these phones have them.
  it.each<[typeof Platform.OS, number, number, number, number]>([['ios', 390, 844, 57, 336], ['ios', 375, 667, 30, 260], ['android', 360, 640, 0, 250]])(
    '%s %i by %i: while a message is typed its box and the button end above the keyboard', async (os, width, height, start, keys) => {
      for (const fontScale of [1, 1.3]) {
        phone(os, width, height, fontScale);
        const view = await add('Message');
        const place = (id: string, h: number) => fireEvent(view.getByTestId(id), 'layout', { persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width, height: h } } });
        await place('content-attach-sheet', height - start);
        await place('content-attach-keyboard', height - start);
        await fireEvent.changeText(view.getByTestId('content-attach-message'), 'One more line for the client to read. '.repeat(40));
        const e = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys } };
        await fireEvent(view.getByTestId('content-attach-message'), 'focus');
        await act(async () => { if (os === 'ios') DeviceEventEmitter.emit('keyboardWillShow', e); DeviceEventEmitter.emit('keyboardDidShow', e); });
        // The part that scrolls has got its smaller height: only now can the box go all the way up.
        const up = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined).mockClear();
        await fireEvent(view.getByTestId('content-attach-form'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: 200 } } });
        expect(up).toHaveBeenCalledWith({ y: 0, animated: true });
        const own = sheet(view);
        // Android's own measure is not there in a test: the part under the keys is taken as the page takes it.
        const root = os === 'ios' ? own : own.map((p) => ({ ...p, props: { ...p.props, style: [p.props.style, { paddingBottom: keys }] } }));
        const all = onPhone(root, { ...size, height: height - start });
        const [form, box, button] = ['content-attach-form', 'content-attach-message', 'content-attach-submit'].map((id) => at(all, id));
        expect(Math.round(end(form))).toBe(height - start - keys); // the part that scrolls ends at the keys
        expect(box.height + 30 * fontScale).toBeLessThanOrEqual(form.height); // the box and its label fit in it
        expect(button.height).toBeLessThanOrEqual(form.height);
        await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
        await view.unmount();
      }
    });

  it('an error stands right above the button, in red', async () => {
    const view = await add('Message');
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    const all = onPhone(sheet(view), size);
    const [error, button] = [words(all, 'Write the message first.'), at(all, 'content-attach-submit')];
    expect(style(error.part).color).toBe(colors.error);
    expect(button.y - end(error)).toBe(12);
  });

  it('iPhone: "Pick a day" opens the calendar and takes the day it marks: the row names it at once, it is read aloud, and it is sent', async () => {
    const read = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const view = await add('Message');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Hello');
    await timing(view, 'On a date');
    expect(view.queryByTestId('phone-calendar')).toBeNull();
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    expect(view.getByText('Pick the day it goes out.')).toBeTruthy();
    const today = new Date();
    await fireEvent.press(view.getByTestId('content-attach-day'));
    expect(mockPicker!.value.toDateString()).toBe(today.toDateString());
    expect(view.queryByText('Pick a day')).toBeNull();
    expect(view.getByText(dayOf(today, 'numeric'))).toBeTruthy();
    expect(read.mock.calls).toEqual([[dayOf(today, 'numeric')]]);
    // It comes under the row, so the form brings it into sight: once, when the calendar has its height.
    mockSight.mockClear();
    for (const height of [0, 330, 370]) await fireEvent(view.getByTestId('content-attach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 326, height } } });
    expect(mockSight).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    expect(calls('/contents').map(([, , body]) => (body as { cadence_payload: unknown }).cadence_payload)).toEqual([{ release_at: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9).toISOString(), at: '09:00' }]);
  });
});

describe('the phone\'s calendar', () => {
  const inForm = async () => { const view = await add('Message'); await timing(view, 'On a date'); await fireEvent.press(view.getByTestId('content-attach-day')); return view; };
  const inConfirm = async () => { const view = await confirm(); if (Platform.OS === 'android') await fireEvent.press(view.getByTestId('push-confirm-date')); return view; };
  it.each([['the form', inForm], ['the sheet that sends', inConfirm]])('in %s: forest, with the 280 pt it needs; on Android the two buttons of its window are forest', async (_where, show) => {
    for (const width of [320, 360, 375, 390]) {
      phone('ios', width, 844);
      const view = await show();
      expect(mockPicker!.accentColor).toBe(colors.forest);
      const calendar = at(onPhone(sheet(view), { ...size, insets: edges() }), 'phone-calendar');
      expect(calendar.width).toBeGreaterThanOrEqual(280);
      expect(calendar.x).toBeGreaterThanOrEqual(19.5);
      await view.unmount();
    }
    phone('android', 360, 640);
    await show();
    expect(mockPicker).toMatchObject({ positiveButton: { textColor: colors.forest }, negativeButton: { textColor: colors.forest } });
  });
});

describe('sending a piece', () => {
  it('the short wait covers the whole page under a clear veil, with its words on a white card', async () => {
    const view = await waiting();
    const veil = view.getByTestId('push-preview-loading');
    expect(style(veil)).toMatchObject({ position: 'absolute', backgroundColor: lightTokens.overlay });
    expect(style(veil).opacity).toBeUndefined();
    const all = onPhone([page(view)], size);
    expect(style(view.getByTestId('status-bar-band')).backgroundColor).toBe('transparent'); // no bright strip over the veil
    expect(view.getByText('icons-light')).toBeTruthy();
    const { x, y, width, height } = at(all, 'push-preview-loading');
    expect([x, y, width, height]).toEqual([0, 0, 390, 844]);
    expect(style((view.getByText('Checking your clients…') as unknown as Node).parent).backgroundColor).toBe(lightTokens.bgSurface);
  });

  it('two fast taps on a slow line ask once and send once, and Cancel sends nothing', async () => {
    clock(NOON);
    const view = await ask();
    await touch(view.getByTestId('push-prompt-existing'), 2);
    expect(calls('/push/preview')).toHaveLength(1);
    expect(view.getByText(`This delivers “Strength foundations” to 12 active clients on ${dayOf(new Date())}.`)).toBeTruthy();
    await act(async () => { mockPicker!.onChange({ type: 'set' }, new Date(2099, 0, 5)); });
    await fireEvent.press(view.getByTestId('push-confirm-cancel'));
    expect(calls('/push')).toHaveLength(0);
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    answers[`${AT}/r1/push`] = never;
    await act(async () => { mockPicker!.onChange({ type: 'set' }, new Date(2099, 0, 5)); });
    await later(1000);
    await touch(view.getByTestId('push-confirm-submit'), 2);
    expect(calls('/push')).toHaveLength(1);
  });

  it.each<[typeof Platform.OS, number, number, number]>([['ios', 320, 568, 30], ['android', 360, 640, 0], ['ios', 375, 667, 30], ['ios', 390, 844, 57]])(
    '%s %i by %i: Confirm and Cancel stand still in the foot, above the lower edge, and the part over them keeps its room', async (os, width, height, start) => {
      rows = [piece({ display_title: LONG })];
      const wrong: string[] = [];
      for (const fontScale of [1, 1.3, 2, 3.1]) {
        phone(os, width, height, fontScale);
        const view = await confirm();
        const all = onPhone(sheet(view), { ...size, height: height - start, insets: edges() });
        const [form, send, cancel] = ['push-confirm-modal', 'push-confirm-submit', 'push-confirm-cancel'].map((id) => at(all, id));
        if (end(cancel) > height - start - edges().bottom + 0.5 || send.y < end(form) || cancel.y < end(send)) wrong.push(`${fontScale * 100} percent: the foot`);
        if (form.height < 200) wrong.push(`${fontScale * 100} percent: ${Math.round(form.height)} for what is sent`);
        await view.unmount();
      }
      expect(wrong).toEqual([]);
    });

  it.each([[320, 568], [360, 640], [390, 844]])('%i by %i: both answers of the question stay on the phone at the largest text', async (width, height) => {
    rows = [piece({ display_title: LONG })];
    for (const fontScale of [1, 1.3, 2, 3.1]) {
      phone('ios', width, height, fontScale);
      const view = await ask();
      // The close sign is a letter that is not in the app's font: a box of its size stands in for it.
      const tree = JSON.parse(JSON.stringify(sheet(view)).split('✕').join('x')) as Part[];
      const all = onPhone(tree, size);
      const [panel, later] = [at(all, 'push-prompt-panel'), at(all, 'push-prompt-future')];
      expect(panel.y).toBeGreaterThanOrEqual(72 - 0.5);
      expect(end(later)).toBeLessThanOrEqual(height - edges().bottom);
      await view.unmount();
    }
  });
});

// The button that sends stands where "Send to existing clients" stood, and the sheet can open under a finger that taps twice.
describe('the last sheet takes no tap in its first second', () => {
  const early = (view: RenderResult) => fireEvent.press(view.getByTestId('push-confirm-submit'));
  const again = async (view: RenderResult) => {
    await fireEvent.press(view.getByTestId('push-confirm-cancel'));
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
  };
  beforeEach(() => { clock(NOON); });

  it.each([150, 300, 600, 900])('a tap at %i ms sends nothing and is not kept; the next one after the second sends once', async (ms) => {
    const view = await confirm();
    await later(ms);
    await early(view);
    expect(calls('/push')).toHaveLength(0);
    await later(5000);
    expect(calls('/push')).toHaveLength(0);
    await early(view);
    expect(calls('/push')).toHaveLength(1);
  });

  it('a tap at 1,100 ms sends once', async () => {
    const view = await confirm();
    await later(1100);
    await early(view);
    expect(calls('/push')).toHaveLength(1);
  });

  it('closed with Cancel and opened again, it counts again', async () => {
    const view = await confirm();
    await later(1100);
    await again(view);
    await later(300);
    await early(view);
    expect(calls('/push')).toHaveLength(0);
    await later(800);
    await early(view);
    expect(calls('/push')).toHaveLength(1);
  });

  it('after a send that failed the open sheet sends again at once; closed and opened again, it counts again', async () => {
    answers[`${AT}/r1/push`] = async () => { throw refused(500); };
    const view = await confirm();
    await later(1100);
    await early(view);
    expect(alert.mock.calls.at(-1)![0]).toBe('Could not send');
    await early(view);
    expect(calls('/push')).toHaveLength(2);
    await again(view);
    await later(300);
    await early(view);
    expect(calls('/push')).toHaveLength(2);
    await later(800);
    await early(view);
    expect(calls('/push')).toHaveLength(3);
  });

  // A screen reader and a keyboard do not touch: they press through onClick.
  it('a screen reader\'s press: none in the first second, one send after it', async () => {
    answers[`${AT}/r1/push`] = never;
    const view = await confirm();
    await later(300);
    await touch(view.getByTestId('push-confirm-submit'), 1);
    expect(calls('/push')).toHaveLength(0);
    await later(800);
    await touch(view.getByTestId('push-confirm-submit'), 2);
    expect(calls('/push')).toHaveLength(1);
  });

  it.each<[typeof Platform.OS]>([['ios'], ['android']])('%s: nothing looks or sounds different in that second, and today stays picked', async (os) => {
    phone(os, 390, 844);
    // The phone draws a fade by itself, out of the test's sight: here each one is at its end at once.
    jest.spyOn(Animated, 'timing').mockImplementation(((value: Animated.Value, { toValue }: { toValue: number }) => ({ start: () => value.setValue(toValue), stop: () => undefined, reset: () => undefined })) as never);
    const view = await confirm();
    const opened = JSON.stringify(sheet(view));
    const button = view.getByTestId('push-confirm-submit');
    expect([button.props.accessibilityState.disabled, style(button).opacity]).toEqual([false, 1]);
    expect(view.getByText(`This delivers “Strength foundations” to 12 active clients on ${dayOf(NOON)}.`)).toBeTruthy();
    await later(300);
    await early(view);
    expect(JSON.stringify(sheet(view))).toBe(opened);
    await later(800);
    expect(JSON.stringify(sheet(view))).toBe(opened);
  });
});

describe('a screen reader hears what each button does', () => {
  it('on the way to the last sheet, and on its date', async () => {
    const view = await open();
    expect(view.getByTestId('content-row-push-r1').props.accessibilityLabel).toBe('Send Strength foundations to existing clients');
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    expect(['push-prompt-existing', 'push-prompt-future'].map((id) => view.getByTestId(id).props.accessibilityHint)).toEqual([
      'Opens the last step, where you choose the day and send this to clients who already own this package',
      'Sends nothing now. Only future clients get this update',
    ]);
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    expect(mockPicker!.accessibilityLabel).toBe('Choose the date this goes out');
  });

  it('Android: the row with the date', async () => {
    phone('android', 390, 844);
    const view = await confirm();
    expect(view.getByTestId('push-confirm-date').props.accessibilityLabel).toBe('Choose the date this goes out');
  });
});

describe('what the calendar marks is what is sent', () => {
  /** Node reads the zone of the real process, not of the test's copy. */
  const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
  const before = process.env.TZ;
  const [TODAY, TOMORROW, LATER] = [30, 31, 35].map((d) => new Date(2026, 11, d));
  let back: ((state: string) => void)[];
  beforeEach(() => {
    back = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_event: string, say: (state: string) => void) => { back.push(say); return { remove: () => { back = back.filter((b) => b !== say); } }; }) as never);
  });
  afterEach(() => { zone(before); });
  const sent = () => calls('/push').map(([, , body]) => new Date((body as { fire_at: string }).fire_at));
  /** The calendar marks this day, the sentence names it and the button is full. */
  const stands = (view: RenderResult, day: Date) => {
    expect(view.getByText(`This delivers “Strength foundations” to 12 active clients on ${dayOf(day)}.`)).toBeTruthy();
    expect(view.getByTestId('push-confirm-submit').props.accessibilityState.disabled).toBe(false);
    if (Platform.OS === 'ios') expect(mockPicker!.value.toDateString()).toBe(day.toDateString());
    else expect(view.getByText(dayOf(day))).toBeTruthy(); // Android's row; its window is not open
  };

  it.each<[typeof Platform.OS]>([['ios'], ['android']])('%s: the last sheet opens with today, and today is sent without touching the calendar', async (os) => {
    phone(os, 390, 844);
    clock(NOON);
    const view = await confirm();
    stands(view, TODAY);
    await send(view);
    expect(sent().map((d) => d.toDateString())).toEqual([TODAY.toDateString()]);
  });

  it('another day is sent from its start, as before', async () => {
    clock(NOON);
    const view = await confirm();
    await pick(LATER);
    stands(view, LATER);
    await send(view);
    expect(sent()).toEqual([LATER]);
  });

  it('another day and back to today: today is sent', async () => {
    clock(NOON);
    const view = await confirm();
    await pick(LATER);
    await pick(TODAY);
    stands(view, TODAY);
    await send(view);
    expect(sent().map((d) => d.toDateString())).toEqual([TODAY.toDateString()]);
  });

  // The server's day starts at midnight UTC and it refuses what lies before (package-push.service.ts): the start of the
  // coach's own day does, in New York every evening and in Berlin from one in the morning on.
  it.each([['America/New_York', '2026-12-31T01:30:00Z', '2026-12-31T00:00:00Z'], ['Europe/Berlin', '2026-12-30T09:00:00Z', '2026-12-30T00:00:00Z']])(
    'in %s at %s today is a moment the server takes', async (tz, now, serverDay) => {
      zone(tz);
      clock(new Date(now));
      const view = await confirm();
      stands(view, new Date(now));
      await send(view);
      expect(sent().map((d) => d.toDateString())).toEqual([new Date(now).toDateString()]);
      expect(sent()[0].getTime()).toBeGreaterThanOrEqual(Date.parse(serverDay));
    });

  it.each<[string, () => Promise<void>]>([
    ['as the day turns', () => act(async () => { jest.advanceTimersByTime(40_000); })],
    ['when the phone was in a pocket meanwhile', () => act(async () => { jest.setSystemTime(new Date(2026, 11, 31, 7)); back.forEach((b) => b('active')); })],
  ])('the last sheet open over midnight marks, names and sends the new today, %s', async (_how, wait) => {
    clock(new Date(2026, 11, 30, 23, 59, 30));
    const view = await confirm();
    stands(view, TODAY);
    await wait();
    stands(view, TOMORROW);
    expect(mockPicker!.minimumDate).toEqual(TOMORROW);
    await send(view);
    expect(sent().map((d) => d.toDateString())).toEqual([TOMORROW.toDateString()]);
  });

  it('a later day stays the day over midnight', async () => {
    clock(new Date(2026, 11, 30, 23, 59, 30));
    const view = await confirm();
    await pick(LATER);
    await act(async () => { jest.advanceTimersByTime(40_000); });
    stands(view, LATER);
  });

  it('iPhone: the form with its calendar open over midnight names and sends the new today', async () => {
    clock(new Date(2026, 11, 30, 23, 59, 30));
    const view = await add('Message');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Hello');
    await timing(view, 'On a date');
    await fireEvent.press(view.getByTestId('content-attach-day'));
    expect(view.getByText(dayOf(TODAY, 'numeric'))).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(40_000); });
    expect(view.getByText(dayOf(TOMORROW, 'numeric'))).toBeTruthy();
    expect(mockPicker!.value.toDateString()).toBe(TOMORROW.toDateString());
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    expect(calls('/contents').map(([, , body]) => (body as { cadence_payload: unknown }).cadence_payload)).toEqual([{ release_at: new Date(2026, 11, 31, 9).toISOString(), at: '09:00' }]);
  });
});

describe('one client is one client', () => {
  it.each([[0, '0 active clients'], [1, '1 active client'], [2, '2 active clients']])('%i: the sentence before sending and the message after it say "%s"', async (count, who) => {
    clock(NOON);
    answers[`${AT}/r1/push/preview`] = async () => ({ data: { count } });
    const view = await confirm();
    await pick(new Date(2099, 0, 5));
    expect(view.getByText(`This delivers “Strength foundations” to ${who} on Monday, January 5.`)).toBeTruthy();
    expect(view.queryAllByText('No clients match yet. There is no one to deliver this to right now.')).toHaveLength(count ? 0 : 1);
    expect(view.getByTestId('push-confirm-submit').props.accessibilityState.disabled).toBe(!count);
    await fireEvent.press(view.getByTestId('push-confirm-cancel'));
    // What the server counted when it was sent, nobody included.
    answers[`${AT}/r1/push/preview`] = async () => ({ data: { count: 2 } });
    answers[`${AT}/r1/push`] = async () => ({ data: { scheduled: count } });
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await pick(new Date(2099, 0, 5));
    await send(view);
    expect(alert).toHaveBeenLastCalledWith('Scheduled', `This delivers to ${who}.`);
  });
});

describe('two small points on the pages before it', () => {
  it('the clients of a package that did not load: Try again reads them', async () => {
    const clients = '/v1/coach/packages/pkg1/subscribers';
    answers[clients] = async () => { throw refused(500); };
    const view = await open(NAME, 'CoachPackageSubscribers');
    expect(view.getByText('The service is temporarily unavailable. Try again in a moment.')).toBeTruthy();
    answers[clients] = async () => ({ data: { subscribers: [], totalActive: 0, monthlyRecurringRevenueCents: null, currency: null, nextOffset: null } });
    await fireEvent.press(view.getByRole('button', { name: 'Try again' }));
    expect(view.getByText('No subscribers yet')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a draft has an outlined pill and an active package a filled one', async () => {
    answers['/v1/coach/packages'] = async () => ({ data: ['draft', 'active'].map((status) => ({ id: status, title: status, status, priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 0, monthlyRevenueCents: 0 })) });
    const view = await open(undefined, 'CoachPackagesList');
    const pill = (word: string) => style((view.getByText(word) as unknown as Node).parent);
    expect(pill('Draft')).toMatchObject({ borderWidth: 1, borderColor: colors.forest });
    expect(pill('Draft').backgroundColor).toBeUndefined();
    expect(pill('Active').backgroundColor).toBeTruthy();
    expect(pill('Active').borderWidth).toBeUndefined();
  });
});
