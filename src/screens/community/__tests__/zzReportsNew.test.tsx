/**
 * COACH-REPORTS-M, fix round 1: what happens the moment a report is opened. It stands in view under the bar though the one
 * over it closes; a second quick tap presses nothing that came up under the finger; the time beside the name is the
 * report's and says so; a photo or a voice note whose link is old gets a new one first; the player is no live region.
 *
 * The real page, hook and API file; only HTTP is made up. Where a thing stands is said by the phone's own engine
 * (testSupport/pageLayout). The page is rolled as a phone rolls it: never past its end.
 */
import React from 'react';
import { Dimensions, FlatList, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
require('@tanstack/react-query').notifyManager.setScheduler((cb: () => void) => setTimeout(cb, 60));
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { drawn } from '../../../testSupport/answers';
import { engine, findParts, pageLayout, type Part } from '../../../testSupport/pageLayout';

const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), patch: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), setOptions: jest.fn(), isFocused: () => true }),
  useFocusEffect: () => undefined,
}));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isConnected: true, isInternetReachable: true }), isEffectivelyOnline: () => true,
}));

import CoachCommunityModerationScreen from '../CoachCommunityModerationScreen';

const MINUTE = 60_000;
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
/** Report 1 is the oldest: it stands on top. */
const report = (n: number, over: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: uuid(99), target_type: 'message', target_id: uuid(n + 500), content: `Words of ${n}`, media: null, removed: false,
  respond_by: new Date(Date.now() + (n + 0.1) * 60 * MINUTE).toISOString(), overdue: false, author_user_id: uuid(n + 900), author_name: `Name ${n}`,
  cohort_name: 'Morning Mobility', reason: 'harassment', notes: null, created_at: new Date(Date.now() - (24 - n) * 60 * MINUTE).toISOString(), can_act: true, ...over,
});
const photo = (link: string) => ({ content: 'New shoes day', image: { url: link, width: 1200, height: 900, expires_at: new Date(Date.now() + 15 * MINUTE).toISOString() } });
const voice = (link: string) => ({ target_type: 'voice_note', content: 'Voice note, 0:42', media: { kind: 'voice_note', url: link, duration_ms: 42_000, mime_type: 'audio/mp4' } });
const T = (part: string, n: number) => `coach-community-flagged-${part}-${uuid(n)}`;
const HIDDEN = { includeHiddenElements: true };

let answer: () => Promise<unknown>;
const queue = (...items: unknown[]) => { answer = async () => ({ data: { items } }); };
const reads = () => mockGet.mock.calls.filter(([url]) => url === '/community/moderation/flagged').length;

const PHONES = {
  '412 by 915, text at 100 percent': { width: 412, height: 915, top: 28, tabs: 88, text: 1 },
  '360 by 780, text at 130 percent': { width: 360, height: 780, top: 28, tabs: 88, text: 1.3 },
};
type Phone = (typeof PHONES)[keyof typeof PHONES];
let hand: { view: RenderResult; client: QueryClient; phone: Phone; y: number };
type Box = { top: number; bottom: number; height: number; left: number; right: number };

/** The page as the phone lays it out now, rolled to where it is. */
function glass() {
  const { view, phone, y } = hand;
  const page = view.toJSON() as unknown as Part;
  const frames = pageLayout(page, { width: phone.width, height: phone.height - phone.tabs, strip: phone.top, text: phone.text });
  const place = (part: Part, rolls: boolean): Box => {
    const f = frames.get(part)!;
    const top = f.y - (rolls ? y : 0);
    return { top, bottom: top + f.height, height: f.height, left: f.x, right: f.x + f.width };
  };
  const inList = (inside: Part[]) => inside.some((p) => /ScrollView$/.test(p.type));
  const box = (match: (part: Part) => boolean) => {
    const [found] = findParts(page, match);
    if (!found) throw new Error('not on the page');
    return place(found.part, inList(found.inside));
  };
  const [{ part: list }] = findParts(page, (p) => /ScrollView$/.test(p.type));
  const content = (list.children as Part[]).find((c) => c.type === 'View') as Part;
  return {
    list: place(list, false), content: place(content, true),
    id: (testID: string) => box((p) => p.props.testID === testID),
    text: (words: string) => box((p) => p.type === 'Text' && p.children?.join('') === words),
    /** What a finger on this point of the list meets: the last part drawn there, and those it stands in. */
    under: (x: number, at: number): Part[] => {
      const met = findParts(page, (p) => frames.has(p)).filter(({ part, inside }) => {
        const b = place(part, inList(inside));
        return inList(inside) && b.left <= x && x <= b.right && b.top <= at && at <= b.bottom;
      });
      const last = met[met.length - 1];
      return last ? [last.part, ...last.inside] : [];
    },
  };
}
/** Rolled to there, or to the end of the page if that comes first. */
const roll = (y: number) => {
  const { content, list } = glass();
  hand.y = Math.max(0, Math.min(y, content.height - list.height));
};

async function open(phone: Phone = PHONES['412 by 915, text at 100 percent']) {
  Dimensions.set({ window: { width: phone.width, height: phone.height, scale: 2, fontScale: phone.text }, screen: { width: phone.width, height: phone.height, scale: 2, fontScale: phone.text } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: phone.width, height: phone.height }, insets: { top: phone.top, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}><CoachCommunityModerationScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.queryAllByTestId(/^coach-community-flagged-row-/).length).toBeGreaterThan(0));
  hand = { view, client, phone, y: 0 };
  return view;
}
const tap = async (n: number) => {
  await fireEvent.press(hand.view.getByTestId(T('open', n)));
  roll(hand.y); // the page got shorter or longer: a phone does not stay past its end
};
const rest = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });

const realOS = Platform.OS;
const real = Dimensions.get('window');
beforeAll(() => { engine(); }, 120_000);
beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  mockGet.mockImplementation((url: string) => (url === '/community/moderation/flagged' ? answer() : new Promise(() => undefined)));
  // A phone answers a part that asks where it stands at once.
  (View.prototype as unknown as { getBoundingClientRect: () => Box }).getBoundingClientRect = function (this: { props: { testID: string } }) { return glass().id(this.props.testID); };
  (ScrollView.prototype as unknown as { getBoundingClientRect: () => Box }).getBoundingClientRect = () => glass().list;
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockImplementation(() => ({ getBoundingClientRect: () => glass().content }));
  jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(({ offset }) => { roll(offset); });
});
afterEach(() => {
  jest.restoreAllMocks();
  for (const kind of [View, ScrollView]) delete (kind.prototype as unknown as { getBoundingClientRect?: unknown }).getBoundingClientRect;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: real, screen: real });
});

describe.each(Object.entries(PHONES))('%s', (_name, phone) => {
  it('an opened report stands in view: its name and first line are under the bar, whichever report was open before', async () => {
    queue(report(1, photo('https://img.example/1.jpg')), report(2), report(3), report(4), report(5));
    await open(phone);
    const wrong: string[] = [];
    for (const n of [2, 3, 4]) {
      await tap(1); // the photo: the tallest one, over all the others
      const button = glass().id(T('open', n));
      // From where the button has just come up at the foot, to where it is about to go under the bar.
      for (const at of [button.bottom - glass().list.bottom, button.top - glass().list.top]) {
        if (!hand.view.queryByTestId(T('photo', 1))) await tap(1);
        roll(hand.y + (glass().id(T('open', n)).top - button.top) + at);
        await tap(n);
        const [now, name, words] = [glass().list, glass().text(`Name ${n}`), glass().text(`Words of ${n}`)];
        if (name.top < now.top || words.bottom > now.bottom) wrong.push(`report ${n}: the name is ${Math.round(now.top - name.top)} under the bar`);
      }
      await tap(n); // closed again
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});

it('a report that is in view as it opens moves nothing', async () => {
  queue(report(1), report(2), report(3));
  await open();
  await tap(1);
  await tap(2);
  expect(FlatList.prototype.scrollToOffset).not.toHaveBeenCalled();
});

describe('a quick double tap on "Open report"', () => {
  const met = (parts: Part[]) => parts.find((p) => typeof p.props.testID === 'string' && p.props.testID !== T('row', 1) && /second-tap|photo|content|player|open|hide|warn|ban|dismiss/.test(p.props.testID))?.props.testID;
  it.each([
    ['a photo', photo('https://img.example/1.jpg')],
    ['a post', { target_type: 'post', content: 'Buy my supplements, the link stands in my profile. '.repeat(4) }],
    ['a voice note', voice('https://audio.example/1.m4a')],
    ['a line of words', {}],
  ])('%s: the second tap meets nothing, wherever on the button it lands; a moment later all of it answers', async (_what, over) => {
    queue(report(1, over), report(2));
    await open();
    const { left, right, top, bottom } = glass().id(T('open', 1));
    await tap(1);
    const points = [0.02, 0.5, 0.98].flatMap((x) => [0.05, 0.5, 0.95].map((y) => [left + x * (right - left), top + y * (bottom - top)] as const));
    expect([...new Set(points.map(([x, y]) => met(glass().under(x, y))))]).toEqual(['second-tap']);
    // It lies over every report, for the page may have moved under the finger, and takes the touch.
    const covers = hand.view.getAllByTestId('second-tap', HIDDEN);
    expect(covers).toHaveLength(2);
    expect(covers.every((c) => c.props.onStartShouldSetResponder() === true && StyleSheet.flatten(c.props.style).position === 'absolute')).toBe(true);
    await rest(450);
    expect(hand.view.queryAllByTestId('second-tap', HIDDEN)).toHaveLength(0);
  });

  it('no cover before a report is opened, and none after one is closed', async () => {
    queue(report(1), report(2));
    await open();
    expect(hand.view.queryAllByTestId('second-tap', HIDDEN)).toHaveLength(0);
    await tap(1);
    await tap(1);
    expect(hand.view.queryAllByTestId('second-tap', HIDDEN)).toHaveLength(0);
  });
});

it.each([
  [0, 'Reported just now'], [5 * MINUTE, 'Reported 5m ago'], [4 * 60 * MINUTE, 'Reported 4h ago'], [49 * 60 * MINUTE, 'Reported 2d ago'],
])('the time beside the name is the time of the report and says so (%i ms: %s)', async (ago, said) => {
  queue(report(1, { created_at: new Date(Date.now() - ago - 1000).toISOString() }));
  const view = await open();
  await tap(1);
  expect(view.getByText(said)).toBeTruthy();
  expect(view.queryByText(/^(now|\d+[mhdw])$/)).toBeNull();
});

describe('a link lives 15 minutes', () => {
  /** The page has stood open this long: the links came with the read. */
  const later = (minutes: number) => { const now = Date.now; const plus = minutes * MINUTE; jest.spyOn(Date, 'now').mockImplementation(() => now() + plus); };
  type Host = { props: Record<string, unknown> };
  const hosts = (match: (n: Host) => boolean) => (hand.view.root as unknown as { queryAll: (m: (n: Host) => boolean) => Host[] }).queryAll(match);
  /** The pictures the phone is asked for. */
  const pictures = () => hosts((n) => n.props.source !== undefined).map((n) => (n.props.source as { uri?: string }).uri).filter(Boolean);
  /** From now on the queue is answered only when the test says so. */
  const waiting = () => {
    const held = { yes: (_: unknown) => undefined as void, no: (_: unknown) => undefined as void };
    answer = () => new Promise((yes, no) => { Object.assign(held, { yes, no }); });
    const then = async (run: () => void) => { run(); await drawn(hand.client); };
    return {
      go: (...items: unknown[]) => then(() => held.yes({ data: { items } })),
      stop: () => then(() => held.no(Object.assign(new Error('Network Error'), { isAxiosError: true, config: {} }))),
    };
  };

  it('a photo opened after more than ten: the queue is read again first, once, and the new link is shown', async () => {
    queue(report(1, photo('https://img.example/old.jpg')), report(2));
    const view = await open();
    later(11);
    const read = waiting();
    await tap(1);
    expect(reads()).toBe(2);
    expect(view.getByText('Name 1')).toBeTruthy();
    expect(pictures()).toEqual([]);
    expect(view.queryByTestId(`${T('photo', 1)}-failed`)).toBeNull();
    await read.go(report(1, photo('https://img.example/new.jpg')), report(2));
    expect(pictures()).toEqual(['https://img.example/new.jpg']);
    expect(reads()).toBe(2);
  });

  it('a photo whose link the server lets end in four minutes the same, though it came just now', async () => {
    const soon = photo('https://img.example/old.jpg');
    queue(report(1, { ...soon, image: { ...soon.image, expires_at: new Date(Date.now() + 4 * MINUTE).toISOString() } }));
    await open();
    const read = waiting();
    await tap(1);
    expect([reads(), pictures()]).toEqual([2, []]);
    await read.go(report(1, photo('https://img.example/new.jpg')));
    expect([reads(), pictures()]).toEqual([2, ['https://img.example/new.jpg']]);
  });

  it('a voice note the same: Play is off until the new link is there', async () => {
    queue(report(1, voice('https://audio.example/old.m4a')));
    const view = await open();
    later(11);
    const read = waiting();
    await tap(1);
    const play = () => view.getByTestId('voice-player-toggle').props;
    expect([reads(), play().accessibilityState?.disabled]).toEqual([2, true]);
    await read.go(report(1, voice('https://audio.example/new.m4a')));
    expect([reads(), !!view.queryByTestId('voice-player-toggle')]).toEqual([2, true]);
  });

  it('that quiet read turns no wheel at the top; a pull that fails says so on the whole page, as before', async () => {
    queue(report(1, photo('https://img.example/old.jpg')));
    const view = await open();
    later(11);
    const quiet = waiting();
    await tap(1);
    const pull = () => hosts((n) => !!n.props.refreshControl)[0].props.refreshControl as { props: { onRefresh: () => void; refreshing: boolean } };
    expect(pull().props.refreshing).toBe(false);
    await quiet.stop();
    const again = waiting();
    await act(async () => { pull().props.onRefresh(); });
    await again.stop();
    expect(view.getByTestId('coach-community-moderation-error')).toBeTruthy();
  });

  it.each([
    ['a photo after nine minutes', 9, photo('https://img.example/old.jpg')],
    ['words after an hour', 60, {}],
    ['a photo that is gone, after an hour', 60, { content: 'Removed', removed: true, image: null }],
  ])('%s: nothing is read again', async (_what, minutes, over) => {
    queue(report(1, over));
    await open();
    later(minutes);
    await tap(1);
    await drawn(hand.client);
    expect(reads()).toBe(1);
  });

  it('no signal: the report stays open with the words that say what to do, never a page that did not load, and no second try', async () => {
    queue(report(1, photo('https://img.example/old.jpg')), report(2));
    const view = await open();
    later(11);
    const read = waiting();
    await tap(1);
    await read.stop();
    expect(view.getByTestId(`${T('photo', 1)}-failed`)).toBeTruthy();
    expect([!!view.queryByText('Name 1'), !!view.queryByTestId(T('row', 2)), !!view.queryByTestId('coach-community-moderation-error')]).toEqual([true, true, false]);
    await drawn(hand.client);
    expect(reads()).toBe(2);
    // Pulled down, as the words say: the list stays while it is read (never "did not load" in between), then the new link is there.
    const again = waiting();
    const pull = () => hosts((n) => !!n.props.refreshControl)[0].props.refreshControl as { props: { onRefresh: () => void; refreshing: boolean } };
    await act(async () => { pull().props.onRefresh(); });
    expect([!!view.queryByTestId(T('row', 2)), !!view.queryByTestId('coach-community-moderation-error')]).toEqual([true, false]);
    expect(pull().props.refreshing).toBe(true);
    await again.go(report(1, photo('https://img.example/new.jpg')), report(2));
    expect(pictures()).toEqual(['https://img.example/new.jpg']);
    expect([reads(), pull().props.refreshing]).toEqual([3, false]);
  });
});

it('the name and the words are announced as they appear; the player, whose time runs, is outside that', async () => {
  queue(report(1, voice('https://audio.example/1.m4a')));
  const view = await open();
  await tap(1);
  type Up = { parent: Up | null; props: Record<string, unknown> };
  const live = (from: unknown) => { for (let n = from as Up | null; n; n = n.parent) if (n.props?.accessibilityLiveRegion && n.props.accessibilityLiveRegion !== 'none') return true; return false; };
  expect([live(view.getByText('Name 1')), live(view.getByText('Voice note, 0:42')), live(view.getByTestId('voice-player-toggle'))]).toEqual([true, true, false]);
});
