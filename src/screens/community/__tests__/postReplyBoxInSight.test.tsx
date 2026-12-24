/**
 * COMMUNITY-C-3-M, points 17 and 18: under a post of any length the reply box and Send are in sight, and the whole post can
 * be read by scrolling. Laid out by the phone's own engine (testSupport/pageLayout), because neither jest nor a browser says
 * where a phone puts a box. Before, the post stood fixed over the list, and from about a hundred words it pushed the box out.
 *
 * Real: the page, its bar, the keyboard view (told its place as the phone tells it), the reply box, the hooks. Stood in: the
 * server's answers, the signed-in person, the navigator, icons (a box of their size).
 */
import React from 'react';
import { DeviceEventEmitter, Platform, View as RNView } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, findParts, pageLayout, type Frame, type Part } from '../../../testSupport/pageLayout';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, addListener: () => () => undefined,
  getState: () => ({ index: 1 }),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ params: { postId: 'p-1' } }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
const mockWords = { count: 40 };
const mockSaid = 'Morning everyone and thank you for a strong week of training together today I want to share how to plan your meals before a long walk';
jest.mock('../../../api/communityApi', () => ({
  ...jest.requireActual('../../../api/communityApi'),
  communityApi: { getMe: jest.fn(async () => ({ workspace_id: 'ws', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } })) },
}));
jest.mock('../../../api/communityRemovedRows', () => ({
    ...jest.requireActual('../../../api/communityRemovedRows'),
    removedRowsApi: {
      getPost: jest.fn(async () => ({
        id: 'p-1', workspace_id: 'ws', cohort_id: null, author_user_id: 'coach-1', author_name: 'Sam Carter', title: 'Plan the week before it starts', scope: 'hall', type: 'text',
        body: Array.from({ length: mockWords.count }, (_, i) => mockSaid.split(' ')[i % mockSaid.split(' ').length]).join(' '), pinned: false, deleted: false,
        created_at: '2026-12-22T08:00:00Z', updated_at: '2026-12-22T08:00:00Z',
      })),
      listComments: jest.fn(async () => ['Thank you, this helps.', 'I plan mine on Sunday evening, with the shopping list next to me and the calendar open.', 'See you on Monday.'].map((body, i) => (
        { id: `c-${i}`, post_id: 'p-1', author_user_id: i === 1 ? 'client-1' : `member-${i}`, author_name: ['Avery', 'Maya', 'Noah'][i], body, created_at: '2026-12-22T09:00:00Z' }))),
    },
}));

import CommunityThreadScreen from '../CommunityThreadScreen';

/** The strip at the top, the tab bar under the page (64 and the phone's own space), the keyboard. Android's tab bar steps aside. */
const PHONES = [
  { name: 'Android 360 by 640', os: 'android', width: 360, height: 640, strip: 24, tabs: 64, keyboard: 260 },
  { name: 'iPhone 375 by 667', os: 'ios', width: 375, height: 667, strip: 20, tabs: 64, keyboard: 260 },
  { name: 'iPhone 390 by 844', os: 'ios', width: 390, height: 844, strip: 47, tabs: 98, keyboard: 336 },
] as const;
type Phone = (typeof PHONES)[number];
const POSTS = [40, 100, 160, 400];
const CASES = PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [`${phone.name}, text at ${text * 100} percent`, phone, text] as const));

const realOS = Platform.OS;
beforeAll(() => { engine(); }, 120_000);
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

const idOf = (id: string) => (part: Part) => part.props.testID === id;
const bottom = (f: Frame) => f.y + f.height;

/** What is wrong on this phone with this post, in words; nothing when all is well. */
async function wrongOn(phone: Phone, text: number, words: number, keyboard: boolean): Promise<string[]> {
  mockWords.count = words;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view: RenderResult = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.getByText('See you on Monday.')).toBeTruthy());
  const box = 'community-thread-composer';
  await waitFor(() => expect(view.getByTestId(`${box}-field`)).toBeTruthy());
  const room = keyboard && phone.os === 'android' ? phone.height : phone.height - phone.tabs;
  const drawn = (): { page: Part; frames: Map<Part, Frame> } => {
    const top = view.toJSON() as unknown as Part;
    const page = findParts(top, idOf('community-thread-screen'))[0].part;
    return { page, frames: pageLayout(page, { width: phone.width, height: room, strip: phone.strip, text }) };
  };
  if (keyboard) {
    // The phone tells the keyboard view its place in its parent (iPhone) or on the screen (Android), then the keyboard comes.
    const { page, frames } = drawn();
    const { part, inside } = findParts(page, idOf(box))[0];
    const lift = [part, ...inside].find((p) => p.type === 'View' && typeof p.props.onLayout === 'function') as Part;
    const parent = inside[inside.indexOf(lift) + 1];
    const [at, up] = [frames.get(lift) as Frame, frames.get(parent) as Frame];
    jest.spyOn(RNView.prototype, 'measure').mockImplementation((answer) => answer(0, 0, at.width, at.height, at.x, at.y));
    let host = view.getByTestId(box) as unknown as { type: string; parent: unknown; props: Record<string, unknown> };
    while (typeof host.props.onLayout !== 'function') host = host.parent as typeof host;
    await fireEvent(host as never, 'layout', { nativeEvent: { layout: { ...at, y: at.y - up.y } }, persist: () => undefined });
    const e = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - phone.keyboard, width: phone.width, height: phone.keyboard } };
    await act(async () => { DeviceEventEmitter.emit(phone.os === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', e); });
  }
  const { page, frames } = drawn();
  const edge = keyboard ? phone.height - phone.keyboard : room;
  const at = `${words} words, keyboard ${keyboard ? 'up' : 'down'}`;
  const wrong: string[] = [];
  for (const [what, id] of [['the reply box', `${box}-field`], ['Send', `${box}-send`]]) {
    const frame = frames.get(findParts(page, idOf(id))[0].part) as Frame;
    if (bottom(frame) > edge) wrong.push(`${at}: ${what} ends ${Math.round(bottom(frame) - edge)} under the edge`);
  }
  const dock = frames.get(findParts(page, idOf(box))[0].part) as Frame;
  const post = findParts(page, (p) => p.type === 'Text' && (p.children ?? []).some((c) => typeof c === 'string' && c.startsWith(mockSaid.slice(0, 40))))[0];
  const scroll = post.inside.find((p) => /ScrollView$/.test(p.type));
  // In a part that scrolls, with room for two lines of it; or all of it over the box.
  const window = scroll ? Math.min(bottom(frames.get(scroll) as Frame), edge) - (frames.get(scroll) as Frame).y : 0;
  if (scroll ? window < 2 * 27 * text : bottom(frames.get(post.part) as Frame) > Math.min(dock.y, edge)) wrong.push(`${at}: the post cannot be read to its end`);
  await view.unmount();
  client.clear();
  return wrong;
}

it.each(CASES)('%s: the reply box and Send are in sight, and the whole post can be read', async (_name, phone, text) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const wrong: string[] = [];
  for (const words of POSTS) for (const keyboard of [false, true]) wrong.push(...(await wrongOn(phone, text, words, keyboard)));
  expect(wrong).toEqual([]);
}, 60_000);

it('a reply of your own, which has no three dots, keeps the same room at the right as the post', async () => {
  mockWords.count = 40;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view: RenderResult = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText('See you on Monday.')).toBeTruthy());
  const page = findParts(view.toJSON() as unknown as Part, idOf('community-thread-screen'))[0].part;
  const frames = pageLayout(page, { width: 360, height: 640, strip: 24, text: 1 });
  const row = findParts(page, idOf('comment-c-1'))[0].part;
  const words = findParts(row, (p) => p.type === 'Text' && (p.children ?? []).some((c) => typeof c === 'string' && c.startsWith('I plan mine')))[0];
  const [card, text] = [frames.get(row) as Frame, frames.get(words.part) as Frame];
  expect(card.x + card.width - (text.x + text.width)).toBeGreaterThanOrEqual(16);
  client.clear();
});
