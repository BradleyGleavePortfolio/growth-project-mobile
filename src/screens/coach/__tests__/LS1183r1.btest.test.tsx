/** Review seat LS, round 1, growth-project-mobile#1183. */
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
/** Android's window, as RNDatePickerDialogFragment keeps it: a second open while it is up moves the marked day, nothing else. */
let mockWindow: { marked: number; opens: number[]; ok: () => void; back: () => void } | null = null;
let mockAndroid = false;
jest.mock('@react-native-community/datetimepicker/src/picker', () => ({ __esModule: true, default: { date: {
  open: ({ value }: { value: number }) => {
    if (mockWindow) { mockWindow.marked = value; mockWindow.opens.push(value); return new Promise(() => undefined); }
    return new Promise((done) => { mockWindow = { marked: value, opens: [value],
      ok: () => { const timestamp = mockWindow!.marked; mockWindow = null; done({ action: 'dateSetAction', timestamp, utcOffset: 0 }); },
      back: () => { mockWindow = null; done({ action: 'dismissedAction' }); } }; });
  },
  dismiss: async () => { mockWindow = null; return true; },
} } }));
jest.mock('@react-native-community/datetimepicker/src/DateTimePickerAndroid', () => jest.requireActual('@react-native-community/datetimepicker/src/DateTimePickerAndroid.android'));
let mockPicker: { value: Date; minimumDate?: Date; accentColor?: string; positiveButton?: object; negativeButton?: object; accessibilityLabel?: string; onChange: (e: { type: string }, d?: Date) => void } | null = null;
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: never) => {
  mockPicker = props;
  if (mockAndroid) return jest.requireActual('react').createElement(jest.requireActual('@react-native-community/datetimepicker/src/datetimepicker.android').default, props);
  const { style } = props as { style?: object };
  return jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: 'phone-calendar', style: [{ height: 330 }, style] });
} }));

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
const timing = async (view: RenderResult, time: string) => { await fireEvent.press(view.getByTestId('content-attach-cadence-disclosure')); await fireEvent.press(view.getByLabelText(time)); };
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
  rows = [piece()]; answers = {}; mockPicker = null; mockWindow = null; mockAndroid = false;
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


/** Review seat LS, round 1, growth-project-mobile#1183: attacks on the way from Add content to the last tap. */
const button = (view: RenderResult) => view.getByTestId('push-confirm-submit');
const bodies = (end: string) => calls(end).map(([, , body]) => body as Record<string, unknown>);
const finger = { nativeEvent: { touches: [], changedTouches: [], pageX: 10, pageY: 10, locationX: 1, locationY: 1, timestamp: 0 }, persist: () => undefined, currentTarget: { measure: () => undefined }, dispatchConfig: {} };
const down = (n: { props: Row }) => act(async () => { (n.props.onResponderGrant as (e: unknown) => void)(finger); });
const up = (n: { props: Row }) => act(async () => { (n.props.onResponderRelease as (e: unknown) => void)(finger); });

describe('LS a: a finger held down', () => {
  beforeEach(() => { clock(NOON); });
  it('a short touch that begins and ends in the first second sends nothing', async () => {
    const view = await confirm();
    await later(300);
    await down(button(view)); await later(200); await up(button(view));
    await later(3000);
    expect(calls('/push')).toHaveLength(0);
  });
  it('a touch that begins in the first second and is lifted after it sends nothing', async () => {
    const view = await confirm();
    await later(300);
    await down(button(view)); await later(900); await up(button(view));
    await later(3000);
    expect(calls('/push')).toHaveLength(0);
  });
  it('a touch that begins after the second and is held long sends once', async () => {
    const view = await confirm();
    await later(1200);
    await down(button(view)); await later(2500); await up(button(view));
    expect(calls('/push')).toHaveLength(1);
  });
});

describe('LS b: the window of Android', () => {
  const JAN4 = new Date(2027, 0, 4);
  let back: ((s: string) => void)[];
  beforeEach(() => {
    clock(NOON); mockAndroid = true; phone('android', 360, 800); back = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, say: (s: string) => void) => { back.push(say); return { remove: () => { back = back.filter((b) => b !== say); } }; }) as never);
  });
  const away = async () => { for (const s of ['background', 'active']) await act(async () => { back.forEach((b) => b(s)); }); };
  it('the form: the day marked in the open window is still marked when the coach comes back from another app', async () => {
    const view = await add('Message');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Hello');
    await timing(view, 'On a date');
    await fireEvent.press(view.getByTestId('content-attach-day'));
    mockWindow!.marked = JAN4.getTime();
    await away();
    expect(new Date(mockWindow!.marked).toDateString()).toBe(JAN4.toDateString());
  });
  it('the last sheet: the same', async () => {
    const view = await confirm();
    await fireEvent.press(view.getByTestId('push-confirm-date'));
    mockWindow!.marked = JAN4.getTime();
    await away();
    expect(new Date(mockWindow!.marked).toDateString()).toBe(JAN4.toDateString());
    expect(mockWindow!.opens).toHaveLength(1);
    await act(async () => { mockWindow!.ok(); });
    expect(view.getByText(`This delivers “Strength foundations” to 12 active clients on ${dayOf(JAN4)}.`)).toBeTruthy();
  });
  it('the last sheet: the second of two fast taps on OK, 200 ms later on the button under it, sends nothing', async () => {
    const view = await confirm();
    await later(4000);
    await fireEvent.press(view.getByTestId('push-confirm-date'));
    await later(4000);
    mockWindow!.marked = JAN4.getTime();
    await act(async () => { mockWindow!.ok(); });
    await later(200);
    await fireEvent.press(button(view));
    expect(calls('/push')).toHaveLength(0);
  });
  it('Cancel in the window changes nothing, and it opens again', async () => {
    const view = await confirm();
    await fireEvent.press(view.getByTestId('push-confirm-date'));
    await act(async () => { mockWindow!.back(); });
    expect(view.getByText(dayOf(NOON))).toBeTruthy();
    await fireEvent.press(view.getByTestId('push-confirm-date'));
    expect(mockWindow).toBeTruthy();
  });
  it('the window open over midnight, yesterday tapped: the new today', async () => {
    jest.setSystemTime(new Date(2026, 11, 30, 23, 59, 30));
    const view = await confirm();
    await fireEvent.press(view.getByTestId('push-confirm-date'));
    const yesterday = mockWindow!.marked;
    await later(40_000);
    mockWindow!.marked = yesterday;
    await act(async () => { mockWindow!.ok(); });
    await later(1000);
    await fireEvent.press(button(view));
    expect(new Date(String(bodies('/push')[0].fire_at)).toDateString()).toBe(new Date(2026, 11, 31).toDateString());
  });
});

describe('LS c: closing halfway', () => {
  beforeEach(() => { clock(NOON); rows = [piece(), piece({ id: 'r2', display_title: 'Second piece' })]; known[`${AT}/r2/push/preview`] = () => ({ count: 3 }); known[`${AT}/r2/push`] = () => ({ scheduled: 3 }); });
  const modal = (view: RenderResult) => parts(drawn(view)).find((p) => p.type === 'Modal')!;
  const asked = (view: RenderResult) => act(async () => { (modal(view).props.onRequestClose as () => void)(); });
  it('the last sheet cannot be closed by Back or by a pull while its send is on the way', async () => {
    answers[`${AT}/r1/push`] = never;
    const view = await confirm();
    await send(view);
    expect(calls('/push')).toHaveLength(1);
    await asked(view);
    expect(view.queryByTestId('push-confirm-modal')).toBeTruthy();
  });
  it('the late answer of a closed send leaves the sheet of the next piece alone', async () => {
    let answer: (v: unknown) => void = () => undefined;
    answers[`${AT}/r1/push`] = () => new Promise((r) => { answer = r; });
    const view = await confirm();
    await send(view);
    if (modal(view)) await asked(view);
    await fireEvent.press(view.getByTestId('content-row-push-r2'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
    expect(view.getByText(/Second piece” to 3 active clients/)).toBeTruthy();
    await act(async () => { answer({ data: { scheduled: 12 } }); });
    expect(view.queryByText(/Second piece” to 3 active clients/)).toBeTruthy();
  });
  it('a form opened while an earlier piece is still being added is not closed by its answer', async () => {
    let answer: (v: unknown) => void = () => undefined;
    const view = await add('Message');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'First');
    mockSay.mockImplementation(async (method: string, url: string) => (method === 'post' && url === AT ? new Promise((r) => { answer = r; }) : { data: known[url]?.() ?? {} }));
    await touch(view.getByTestId('content-attach-submit'), 1);
    await fireEvent.press(view.getByLabelText('Cancel'));
    await fireEvent.press(view.getByTestId('content-add-button'));
    await fireEvent.press(view.getByLabelText('Message'));
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second, half typed');
    await act(async () => { answer({ data: {} }); });
    expect(view.queryByTestId('content-attach-message')?.props.value).toBe('Second, half typed');
  });
  it('Back on the page during the short wait: the last sheet never opens over another page', async () => {
    let answer: (v: unknown) => void = () => undefined;
    answers[`${AT}/r1/push/preview`] = () => new Promise((r) => { answer = r; });
    const view = await ask();
    await touch(view.getByTestId('push-prompt-existing'), 1);
    await act(async () => { nav.goBack(); });
    await act(async () => { answer({ data: { count: 12 } }); });
    expect(view.queryByTestId('push-confirm-modal')).toBeNull();
  });
  it('the notify switch turned off for one piece is on again for the next, and is sent as it stands', async () => {
    const view = await confirm();
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await fireEvent.press(view.getByTestId('push-confirm-cancel'));
    await fireEvent.press(view.getByTestId('content-row-push-r2'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
    expect(view.getByTestId('push-confirm-notify').props.accessibilityState.checked).toBe(true);
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await send(view);
    expect(bodies('/push')).toEqual([{ audience: 'active', fire_at: expect.any(String), mode: 'push_existing', notify: false }]);
  });
  it('the day picked for one piece is not the day of the next', async () => {
    const view = await confirm();
    await pick(new Date(2027, 0, 4));
    await fireEvent.press(view.getByTestId('push-confirm-cancel'));
    await fireEvent.press(view.getByTestId('content-row-push-r2'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
    expect(view.getByText(`This delivers “Second piece” to 3 active clients on ${dayOf(NOON)}.`)).toBeTruthy();
  });
});

describe('LS d: a send whose answer was lost', () => {
  beforeEach(() => { clock(NOON); });
  const keys = () => mockSay.mock.calls.length;
  it('tried again with the same day it has the same key', async () => {
    answers[`${AT}/r1/push`] = async () => { throw new Error('Network Error'); };
    const all: unknown[] = [];
    const api = jest.requireMock('../../../services/api').default;
    const post = api.post;
    api.post = (url: string, body: unknown, config: { headers?: Row }) => { if (url.endsWith('/push')) all.push([body, config?.headers]); return post(url, body); };
    const view = await confirm();
    await send(view);
    await fireEvent.press(button(view));
    const [first, second] = all as [Row, Row][];
    expect(Object.values(first[1])).toEqual(Object.values(second[1]));
    // Another day is another wish: with the first key the server answers with what it did for the first day.
    await pick(new Date(2027, 0, 4));
    await fireEvent.press(button(view));
    const third = (all as [Row, Row][])[2];
    api.post = post;
    expect(keys()).toBeGreaterThan(0);
    expect(String((third[0] as Row).fire_at)).toBe(new Date(2027, 0, 4).toISOString());
    expect(Object.values(third[1])).not.toEqual(Object.values(first[1]));
  });
});

describe('LS e: midnight', () => {
  it('pressed in the moment after midnight, before the sheet knows: nothing goes out for yesterday, and the next press sends the new today', async () => {
    clock(new Date(2026, 11, 30, 23, 59, 55));
    const view = await confirm();
    await later(2000);
    jest.setSystemTime(new Date(2026, 11, 31, 0, 0, 0, 20));
    await fireEvent.press(button(view));
    expect(calls('/push')).toHaveLength(0);
    await later(4000);
    await fireEvent.press(button(view));
    expect(bodies('/push').map((b) => new Date(String(b.fire_at)).toDateString())).toEqual([new Date(2026, 11, 31).toDateString()]);
  });
  const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
  const was = process.env.TZ;
  afterEach(() => { zone(was); });
  it.each([['Pacific/Auckland', '2026-12-30T11:30:00Z'], ['Pacific/Honolulu', '2026-12-31T09:30:00Z'], ['Pacific/Kiritimati', '2026-12-30T10:05:00Z'], ['America/Los_Angeles', '2026-12-31T07:59:00Z'], ['Asia/Kolkata', '2026-12-30T18:35:00Z']])(
    '%s at %s: today and tomorrow are days the server takes, and the sentence names the day that is sent', async (tz, now) => {
      zone(tz);
      const serverDay = Date.parse(now.slice(0, 10));
      for (const more of [0, 1]) {
        clock(new Date(now));
        const view = await confirm();
        const day = new Date(now); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + more);
        if (more) await pick(day);
        expect(view.getByText(new RegExp(`on ${dayOf(day)}\\.$`))).toBeTruthy();
        await send(view);
        const at_ = new Date(String(bodies('/push').at(-1)!.fire_at));
        expect(at_.toDateString()).toBe(day.toDateString());
        expect(at_.getTime()).toBeGreaterThanOrEqual(serverDay);
        await view.unmount();
      }
    });
});

describe('LS f: the form', () => {
  it('piece A, closed, piece B, closed, a new one: the right values each time, and what was left is gone', async () => {
    rows = [
      piece({ id: 'a', asset_type: 'auto_message', asset_id: 'message', display_title: 'Hello', display_caption: 'First words', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 3 } }),
      piece({ id: 'b', display_title: 'Block B', display_caption: null, cadence_kind: 'fixed_calendar', cadence_payload: { release_at: new Date(2099, 4, 5, 9).toISOString() } }),
    ];
    const view = await open();
    const openEdit = async (id: string) => { await fireEvent.press(view.getByTestId(`content-row-edit-${id}`)); await act(async () => undefined); };
    await openEdit('a');
    expect([view.getByTestId('content-attach-title').props.value, view.getByTestId('content-attach-message').props.value, view.getByTestId('content-attach-relative-days').props.value]).toEqual(['Hello', 'First words', '3']);
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Changed and left');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await openEdit('b');
    expect([view.getByTestId('content-attach-title').props.value, view.getByTestId('content-attach-caption').props.value]).toEqual(['Block B', '']);
    expect(view.getAllByText('Tuesday, May 5, 2099')).toHaveLength(2); // the row of the list and the form
    await fireEvent.press(view.getByLabelText('Cancel'));
    await fireEvent.press(view.getByTestId('content-add-button'));
    await act(async () => undefined);
    expect([view.getByTestId('content-attach-title').props.value, view.getByTestId('content-attach-caption').props.value]).toEqual(['', '']);
    expect(view.queryByTestId('content-attach-cadence-advanced')).toBeNull();
    await fireEvent.press(view.getByLabelText('Cancel'));
    await openEdit('a');
    expect(view.getByTestId('content-attach-message').props.value).toBe('First words');
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    expect(calls('/contents/a').map(([m, , b]) => [m, b])).toEqual([['patch', { display_title: 'Hello', display_caption: 'First words', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 3 } }]]);
  });
  it('two fast taps on Save content', async () => {
    const view = await open();
    await fireEvent.press(view.getByTestId('content-row-edit-r1'));
    await touch(view.getByTestId('content-attach-submit'), 2);
    expect(calls('/contents/r1').filter(([m]) => m === 'patch')).toHaveLength(1);
  });
});

describe('LS g: four taps in a row on one spot, a server that answers at once', () => {
  it('paper plane, question, last sheet: nothing is sent before the sheet has been there for a second', async () => {
    clock(NOON);
    const view = await ask();
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    for (let ms = 0; ms < 900; ms += 150) { await later(150); await fireEvent.press(button(view)); }
    expect(calls('/push')).toHaveLength(0);
  });
});

describe('LS h: where the button that sends stands on Android', () => {
  it.each([[360, 640], [360, 720], [360, 780], [360, 800], [412, 915]])('%i by %i', async (width, height) => {
    const out: string[] = [];
    for (const bottom of [0, 24, 48]) {
      phone('android', width, height);
      const view = await confirm();
      const all = onPhone(sheet(view), { ...size, insets: { top: 24, bottom, left: 0, right: 0 } });
      const [s, c, n] = ['push-confirm-submit', 'push-confirm-cancel', 'push-confirm-notify'].map((id) => at(all, id));
      out.push(`bottom ${bottom}: Confirm ${Math.round(s.y)} to ${Math.round(end(s))}, Cancel ${Math.round(c.y)} to ${Math.round(end(c))}, notify at ${n ? Math.round(n.y) : 'none'}`);
      await view.unmount();
    }
    require('fs').appendFileSync(1, `\nPLACE ${width}x${height} ${out.join(' | ')}\n`);
  });
  it.each<[number, number, number]>([[320, 568, 30], [375, 667, 30], [390, 844, 57], [430, 932, 57]])('iPhone %i by %i: what of the last sheet is in sight as it opens', async (width, height, start) => {
    phone('ios', width, height);
    const view = await confirm();
    const all = onPhone(sheet(view), { ...size, height: height - start, insets: edges() });
    const [form, cal, n] = ['push-confirm-modal', 'phone-calendar', 'push-confirm-notify'].map((id) => at(all, id));
    require('fs').appendFileSync(1, `\nPLACE iPhone ${width}x${height}: the part that scrolls ends at ${Math.round(end(form))}, the calendar is ${Math.round(cal.y)} to ${Math.round(end(cal))}, the switch begins at ${Math.round(n.y)}\n`);
  });
});
