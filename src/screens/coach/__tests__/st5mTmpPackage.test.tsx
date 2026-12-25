/** LO lens, round 1 on #1183: attacks on the way from Add content to the last tap. The set-up is that of coachPackagePartsStyleC.test.tsx. */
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
const mockFile = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: () => mockFile() }));
jest.mock('expo-file-system/legacy', () => ({ FileSystemUploadType: { BINARY_CONTENT: 0 }, uploadAsync: jest.fn(async () => ({ status: 200 })) }));
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown, config: unknown) => mockSay(method, url, body, config);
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

/** A finger: down now, up later. TouchableOpacity counts the tap when it is lifted. */
const finger = (view: RenderResult, id: string) => {
  const n = view.getByTestId(id);
  const e = (registrationName: string) => ({ dispatchConfig: { registrationName }, persist: () => undefined, stopPropagation: () => undefined, currentTarget: { measure: (done: (...a: number[]) => void) => done(0, 0, 342, 54, 24, 690) }, nativeEvent: { pageX: 100, pageY: 700, locationX: 5, locationY: 5, timestamp: Date.now(), touches: [], changedTouches: [] } });
  return {
    down: () => act(async () => { (n.props.onResponderGrant as (x: unknown) => void)(e('onResponderGrant')); }),
    up: () => act(async () => { (n.props.onResponderRelease as (x: unknown) => void)(e('onResponderRelease')); }),
  };
};
const bodies = (tail: string) => calls(tail).map(([, , body]) => body as Record<string, unknown>);
const keys = (tail: string) => calls(tail).map((c) => (c[3] as { headers: Record<string, string> }).headers['Idempotency-Key']);
const swipeAway = (view: RenderResult) => act(async () => { (parts(drawn(view)).find((p) => p.type === 'Modal')!.props.onRequestClose as () => void)(); });

describe('a finger on the last button', () => {
  beforeEach(() => { clock(NOON); });
  it('CONTROL: down at 1,100 and up at 1,200 ms sends once', async () => {
    const view = await confirm();
    await later(1100);
    const f = finger(view, 'push-confirm-submit');
    await f.down(); await later(100); await f.up(); await later(300);
    expect(calls('/push')).toHaveLength(1);
  });
  it('CONTROL: down at 300 and up at 400 ms sends nothing', async () => {
    const view = await confirm();
    await later(300);
    const f = finger(view, 'push-confirm-submit');
    await f.down(); await later(100); await f.up(); await later(300);
    expect(calls('/push')).toHaveLength(0);
  });
  it.each([[300, 1100], [900, 1100], [150, 2500]])('HELD: down at %i, up at %i ms: a press that began in the first second sends nothing', async (down, up) => {
    const view = await confirm();
    await later(down);
    const f = finger(view, 'push-confirm-submit');
    await f.down(); await later(up - down); await f.up(); await later(300);
    expect(calls('/push')).toHaveLength(0);
  });
});

describe('a failed send', () => {
  it('tried again: the same key, still today, and never a moment before the first try', async () => {
    clock(NOON);
    answers[`${AT}/r1/push`] = async () => { throw refused(504); };
    const view = await confirm();
    await send(view);
    await later(60000);
    await fireEvent.press(view.getByTestId('push-confirm-submit'));
    const [a, b] = bodies('/push').map((x) => Date.parse(String(x.fire_at)));
    expect(new Set(keys('/push')).size).toBe(1);
    expect(b - a).toBeGreaterThanOrEqual(60000);
    expect(new Date(b).toDateString()).toBe(NOON.toDateString());
  });
  it('OBSERVE: the sheet pulled away while it is being sent, then the same piece sent again', async () => {
    clock(NOON);
    answers[`${AT}/r1/push`] = never;
    const view = await confirm();
    await send(view);
    await swipeAway(view);
    const open1 = view.queryByTestId('push-confirm-modal') !== null;
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
    await send(view);
    expect({ open1, sends: calls('/push').length, keys: new Set(keys('/push')).size }).toEqual({ open1: false, sends: 2, keys: 2 });
  });
});

describe('a second opening of the last sheet', () => {
  it('starts from today with the notice on, whatever was left in the first one', async () => {
    clock(NOON);
    const view = await confirm();
    await pick(new Date(2027, 1, 3));
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await swipeAway(view);
    await fireEvent.press(view.getByTestId('content-row-push-r1'));
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
    await send(view);
    expect(bodies('/push')).toHaveLength(1);
    expect(bodies('/push')[0]).toMatchObject({ audience: 'active', mode: 'push_existing', notify: true });
    expect(new Date(String(bodies('/push')[0].fire_at)).toDateString()).toBe(NOON.toDateString());
  });
  it('sends the piece whose plane was tapped last, not the one before', async () => {
    clock(NOON);
    rows = [piece(), piece({ id: 'r2', display_title: 'Second piece' })];
    known[`${AT}/r2/push/preview`] = () => ({ count: 3 });
    known[`${AT}/r2/push`] = () => ({ scheduled: 3 });
    let first: (v: unknown) => void = () => undefined;
    answers[`${AT}/r1/push/preview`] = () => new Promise((r) => { first = r; });
    const view = await ask();
    await touch(view.getByTestId('push-prompt-existing'), 1);
    // The veil covers the page; a screen reader can still reach the row behind it.
    await fireEvent.press(view.getByTestId('content-row-push-r2'));
    await act(async () => { first({ data: { count: 12 } }); });
    expect(view.queryByTestId('push-confirm-modal')).toBeNull();
    await fireEvent.press(view.getByTestId('push-prompt-existing'));
    await act(async () => undefined);
    expect(view.getByText(`This delivers “Second piece” to 3 active clients on ${dayOf(NOON)}.`)).toBeTruthy();
    await send(view);
    expect(calls('/push').map(([, url]) => url)).toEqual([`${AT}/r2/push`]);
  });
  it('gone back during the short wait: a late answer opens nothing and sends nothing', async () => {
    clock(NOON);
    let answer: (v: unknown) => void = () => undefined;
    answers[`${AT}/r1/push/preview`] = () => new Promise((r) => { answer = r; });
    const view = await ask();
    await touch(view.getByTestId('push-prompt-existing'), 1);
    await act(async () => { nav.goBack(); });
    await act(async () => { answer({ data: { count: 12 } }); });
    await later(2000);
    expect(view.queryByTestId('push-confirm-modal')).toBeNull();
    expect(calls('/push')).toHaveLength(0);
  });
});

describe('the form, one piece after the other', () => {
  const A = piece({ id: 'a', display_title: 'Piece A', display_caption: 'Note A', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 14 } });
  const B = piece({ id: 'b', asset_type: 'auto_message', display_title: null, display_caption: 'Message B', cadence_kind: 'fixed_calendar', cadence_payload: { release_at: new Date(2099, 3, 6, 9).toISOString() } });
  const now = (view: RenderResult) => ({
    title: view.getByTestId('content-attach-title').props.value,
    text: (view.queryByTestId('content-attach-caption') ?? view.getByTestId('content-attach-message')).props.value,
    days: view.queryByTestId('content-attach-relative-days')?.props.value ?? null,
    time: view.queryByTestId('content-attach-cadence-advanced') !== null,
  });
  it('A changed and left, B, then a new one, then A again: each has its own', async () => {
    rows = [A, B];
    const view = await open();
    await fireEvent.press(view.getByTestId('content-row-edit-a'));
    await fireEvent.changeText(view.getByTestId('content-attach-title'), 'Half changed');
    await fireEvent.changeText(view.getByTestId('content-attach-relative-days'), '99');
    await swipeAway(view);
    await fireEvent.press(view.getByTestId('content-row-edit-b'));
    expect(now(view)).toEqual({ title: '', text: 'Message B', days: null, time: true });
    expect(view.getAllByText(dayOf(new Date(2099, 3, 6), 'numeric')).length).toBeGreaterThan(0);
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    expect(mockSay.mock.calls.filter(([m]) => m === 'patch').map(([, url, body]) => [url, body])).toEqual([[`${AT}/b`, { display_title: null, display_caption: 'Message B', cadence_kind: 'fixed_calendar', cadence_payload: { release_at: new Date(2099, 3, 6, 9).toISOString() } }]]);
    await act(async () => undefined);
    await fireEvent.press(view.getByTestId('content-add-button'));
    expect(now(view)).toEqual({ title: '', text: '', days: null, time: false });
    await fireEvent.press(view.getByLabelText('Cancel'));
    await fireEvent.press(view.getByTestId('content-row-edit-a'));
    expect(now(view)).toEqual({ title: 'Piece A', text: 'Note A', days: '14', time: true });
  });
  it('OBSERVE: an add that failed and is tried again has a second key', async () => {
    let n = 0;
    const view = await add('Message');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Hello');
    mockSay.mockImplementation(async (m: string, url: string) => { if (m === 'post' && url === AT && (n += 1) === 1) throw refused(504); return { data: known[url]?.() ?? {} }; });
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    await fireEvent.press(view.getByTestId('content-attach-submit'));
    const posts = mockSay.mock.calls.filter(([m, url]) => m === 'post' && url === AT);
    expect(new Set(posts.map((c) => (c[3] as { headers: Record<string, string> }).headers['Idempotency-Key'])).size).toBe(2);
  });
});

describe('what a coach sees at a glance, by the phone\'s own engine', () => {
  const real = [
    piece({ id: 'a', asset_type: 'auto_message', display_title: 'Welcome' }),
    piece({ id: 'b' }),
    piece({ id: 'c', asset_type: 'meal_plan', display_title: 'Training day meals', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 3 } }),
    piece({ id: 'd', asset_type: 'pdf', display_title: LONG, cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 14 } }),
    piece({ id: 'e', asset_type: 'workout_plan', display_title: 'Full body A', cadence_kind: 'fixed_calendar', cadence_payload: { release_at: new Date(2027, 0, 4, 9).toISOString() } }),
    piece({ id: 'f', asset_type: 'video', display_title: 'Squat depth' }),
    piece({ id: 'g', display_title: 'Return to lifting' }),
  ];
  it('COUNT: whole rows over the foot', async () => {
    const seen: Record<string, number> = {};
    for (const [w, h] of [[390, 844], [375, 667], [360, 800], [320, 568]]) for (const [what, list] of [['one line', real.filter((r) => !['d', 'e'].includes(String(r.id))).concat(['h', 'i', 'j'].map((id) => piece({ id })))], ['all kinds', real]] as const) {
      phone('ios', w, h);
      rows = [...list];
      const view = await open();
      const bar = 49 + edges().bottom;
      const all = onPhone([page(view)], { ...size, height: h - bar });
      const foot = end(at(all, 'content-list'));
      seen[`${w}x${h} ${what}`] = rows.filter((r) => { const x = all.find((a) => a.part.props.testID === `content-row-${r.id}`); return x && end(x) <= foot + 0.5; }).length;
      await view.unmount();
    }
    // eslint-disable-next-line no-console
    console.log('COUNT ' + JSON.stringify(seen));
    expect(seen['390x844 one line']).toBeGreaterThanOrEqual(5);
    expect(seen['375x667 one line']).toBeGreaterThanOrEqual(3);
  });
  it('the sentence of the last sheet stands whole with a title of 120 letters, 320 and 390 wide, at 100, 130 and 200 percent', async () => {
    clock(NOON);
    const wrong: string[] = [];
    rows = [piece({ display_title: 'How to warm up before every heavy session, step by step, and what to do when your shoulders or your knees feel stiff today' })];
    for (const width of [320, 390]) for (const fontScale of [1, 1.3, 2]) {
      phone('ios', width, width === 320 ? 568 : 844, fontScale);
      const view = await confirm();
      const all = onPhone(sheet(view), { ...size, insets: edges() });
      const t = at(all, 'push-confirm-preview');
      if (cut(t).length || t.part.props.numberOfLines) wrong.push(`${width} ${fontScale}: ${cut(t)}`);
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });
  it('OBSERVE: two pieces after purchase, 3 and 14 days, read the same in the list', async () => {
    rows = real.filter((r) => ['c', 'd'].includes(String(r.id)));
    const view = await open();
    expect(view.getAllByText('After purchase')).toHaveLength(2);
  });
});

describe('one file tried, then another uploaded', () => {
  const upload = async (view: RenderResult, name: string) => {
    mockFile.mockResolvedValueOnce({ canceled: false, assets: [{ uri: `file:///${name}`, name, size: 10 }] });
    await fireEvent.press(view.getByTestId('media-upload-pdf'));
    await act(async () => undefined);
  };
  const names = () => mockSay.mock.calls.filter(([, url]) => String(url).endsWith('/pdf/upload-url')).map(([, , body]) => (body as { title: string }).title);
  beforeEach(() => { known['/v1/coach/media/pdf/upload-url'] = () => ({ media_asset_id: 'up1', upload_url: 'https://example.com/x' }); });
  it('CONTROL: nothing picked before: the file keeps its own name', async () => {
    const view = await add('PDF');
    await upload(view, 'Week 2.pdf');
    expect(names()).toEqual(['Week 2']);
  });
  it('a file picked first, then another uploaded: the new file has its own name, not that of the first', async () => {
    const view = await add('PDF');
    await fireEvent.press(view.getByLabelText(`${LONG}, PDF`));
    await upload(view, 'Week 2.pdf');
    expect(names()).toEqual(['Week 2']);
  });
  it('the wrong file uploaded, then the right one: each has its own name', async () => {
    const view = await add('PDF');
    await upload(view, 'Week 1.pdf');
    await upload(view, 'Week 2.pdf');
    expect(names()).toEqual(['Week 1', 'Week 2']);
  });
});
