/**
 * Review seat LO, round 1 of growth-project-mobile#1198: a list of "Add content" that could not be read again, laid out by the
 * phone's own engine. The set-up is that of coachPackagePartsStyleC.test.tsx.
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
const WORKOUTS = '/v1/coach/programs/saved-workouts';
const PHONES: [typeof Platform.OS, number, number][] = [['ios', 320, 568], ['android', 360, 640], ['ios', 375, 667], ['ios', 390, 844]];
it.each([1, 1.3, 2])('text at %d: under the rows stand the sentence and its two steps, whole, 44 high, then the title', async (fontScale) => {
  const [wrong, seenAt] = [[] as string[], [] as string[]];
  for (const [os, width, height] of PHONES) for (const name of ['Run', LONG]) {
    phone(os, width, height, fontScale);
    client.clear();
    const list = async () => ({ data: { items: [{ id: 'w', name, exercise_count: 3 }], next_cursor: null } });
    answers = { [WORKOUTS]: list };
    const view = await add('Workout plan');
    const before = at(onPhone(sheet(view), size), 'content-attach-title').y;
    await fireEvent.press(view.getByLabelText('Cancel'));
    answers[WORKOUTS] = async () => { throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); };
    await fireEvent.press(view.getByTestId('content-add-button'));
    await fireEvent.press(view.getByLabelText('Workout plan'));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const all = onPhone(sheet(view), size);
    const say = (what: string) => wrong.push(`${os} ${width}, ${name.length} letters: ${what}`);
    const text = (w: RegExp) => all.find((a) => a.part.type === 'Text' && w.test(said(a.part)));
    const [row, sentence, again, support, title] = [new RegExp(`^${name}`), /^Could not load your programs: the app could not reach the server\. Check your connection and retry\./, /^Try again$/, /^Contact support$/, /^Title \(optional\)$/].map(text);
    if (!row || !sentence || !again || !support || !title) { say('something is missing'); await view.unmount(); continue; }
    if (sentence.y < end(row) - 0.5 || again.y < end(sentence) - 0.5 || title.y < end(support) - 0.5) say('the order is wrong');
    for (const t of [sentence, again, support]) { if (cut(t).length) say(`"${cut(t)}" is broken by letters`); if (t.x < 24 - 0.5 || right(t) > width - 24 + 0.5) say(`${said(t.part).slice(0, 12)} runs out of the page`); }
    for (const label of ['Try again', 'Contact support']) { const b = all.find((a) => a.part.props.accessibilityLabel === label)!; if (b.height < 44 - 0.5) say(`${label} is ${b.height} high`); }
    seenAt.push(`${width}: title from ${Math.round(before)} to ${Math.round(at(all, 'content-attach-title').y)}`);
    await view.unmount();
  }
  console.log(`text at ${fontScale}: ${seenAt.join(', ')}`);
  expect(wrong).toEqual([]);
});
