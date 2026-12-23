/**
 * LS seat, growth-project-mobile#1173 round 1: a reply just sent must be seen at once, also under many replies.
 *
 * The page brings it into view only when the list says that its content has grown. A FlatList without fixed row heights
 * leaves a row it has not drawn out of its content's size (VirtualizedList.js, "we limit our tail spacer to the
 * _highestMeasuredFrameIndex"), and it draws ten list heights ahead. With the keyboard up on a 375 by 667 phone that is
 * about 2,900 pt: a post of 700 pt with 24 replies. The new row lies past it, the content keeps its size, nothing scrolls,
 * and the box is empty: the reply looks lost.
 *
 * Real: the page, the hooks, React Native's own VirtualizedList. The test plays the phone: it lays out what the list has
 * drawn, tells the list the size of its content when that size has changed, and moves when the page asks for the end.
 */
import React from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

let mockCount = 24;
const mockSend = jest.fn();
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, addListener: () => () => undefined, getState: () => ({ index: 1 }) }),
  useRoute: () => ({ params: { postId: '00000070-0000-4000-8000-000000000000' } }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: '00000010-0000-4000-8000-000000000000', role: 'student', coach_id: null }) }));
jest.mock('../../../api/communityApi', () => ({
  ...jest.requireActual('../../../api/communityApi'),
  communityApi: {
    getMe: jest.fn(async () => ({ workspace_id: 'ws', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } })),
    addComment: (...a: unknown[]) => mockSend(...a),
  },
}));
jest.mock('../../../api/communityRemovedRows', () => ({
  ...jest.requireActual('../../../api/communityRemovedRows'),
  removedRowsApi: {
    getPost: jest.fn(async () => ({ id: 'p', workspace_id: 'ws', cohort_id: null, author_user_id: 'coach', author_name: 'Sam', title: 'The hour after work', body: 'Pick one small thing.', scope: 'hall', type: 'text', pinned: false, deleted: false, created_at: '2026-12-20T10:00:00.000Z', updated_at: '2026-12-20T10:00:00.000Z', reactions: [] })),
    listComments: jest.fn(async () => Array.from({ length: mockCount }, (_, i) => ({ id: `r-${i}`, post_id: 'p', author_user_id: `member-${i}`, author_name: 'Maya', body: `Reply ${i}`, created_at: '2026-12-20T10:00:00.000Z' }))),
  },
}));

import CommunityThreadScreen from '../CommunityThreadScreen';

const HEAD = 700; // a post of 160 words, as wide as the card on a 375 pt phone
const ROW = 99; // a reply of two lines
type Node = { type: string; props: Record<string, any>; children: Array<Node | string>; parent: Node | null };
const under = (n: Node, id: RegExp): Node | null => {
  if (id.test(String(n.props.testID ?? ''))) return n;
  for (const c of n.children) if (typeof c !== 'string') { const hit = under(c, id); if (hit) return hit; }
  return null;
};

it.each([[8], [24]])('under %i replies the reply just sent stands in sight over the reply box', async (count) => {
  mockCount = count;
  mockSend.mockImplementation(() => new Promise(() => undefined)); // still on its way
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await view.findByText('Reply 0');

  const list = () => view.getByTestId('community-thread-replies') as unknown as Node;
  let size = 0; // of the content, as the phone last told it
  let height = 443; // of the list: 375 by 667 with the keyboard down
  let y = 0;
  const layoutOf = (el: Node, top: number, tall: number) => fireEvent(el as never, 'layout', { nativeEvent: { layout: { x: 0, y: top, width: 375, height: tall } } });
  const drawn = () => {
    // The parts of the content in their order: the post, a spacer, a row.
    const content = list().children.find((c): c is Node => typeof c !== 'string' && c.children.length > 0 && !/Refresh/.test(c.type)) as Node;
    let top = 16;
    return content.children.filter((c): c is Node => typeof c !== 'string').map((el) => {
      const row = under(el, /^comment-(r-|optimistic)/);
      const tall = row ? ROW : under(el, /^community-thread-header$/) ? HEAD : Number(StyleSheet.flatten(el.props.style)?.height ?? 0);
      const at = { el, row, top, tall };
      top += tall;
      return at;
    });
  };
  /** The phone lays out what is drawn, until nothing changes. */
  const settle = async () => {
    for (let still = 0; still < 3;) {
      const before = JSON.stringify(drawn().map((d) => [d.top, d.tall]));
      for (const d of drawn()) if (typeof d.el.props.onLayout === 'function') await layoutOf(d.el, d.top, d.tall);
      const now = drawn().reduce((sum, d) => sum + d.tall, 16 + 24);
      if (now !== size) { size = now; await fireEvent(list() as never, 'contentSizeChange', 375, now); }
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      still = before === JSON.stringify(drawn().map((d) => [d.top, d.tall])) ? still + 1 : 0;
    }
  };
  const scrollTo = async (to: number) => {
    y = Math.max(0, to);
    await fireEvent(list() as never, 'scroll', { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 375, height: size }, layoutMeasurement: { width: 375, height }, zoomScale: 1 } });
  };
  let asked = 0; // how often the page asked the scroll view for its end
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { asked += 1; } } as never);
  const phone = async () => { // and it moves when it is asked to
    let done = -1;
    await settle();
    while (done !== asked) { done = asked; if (asked) await scrollTo(size - height); await settle(); }
  };

  await layoutOf(list(), 0, height);
  await scrollTo(0);
  await phone();
  height = 263; // the keyboard comes up
  await layoutOf(list(), 0, height);
  await scrollTo(0);
  await phone();
  expect(asked).toBe(0);

  await fireEvent.changeText(view.getByTestId('community-thread-composer-field'), 'Mine');
  await fireEvent.press(view.getByTestId('community-thread-composer-send'));
  await phone();

  const mine = drawn().find((d) => d.row && /optimistic/.test(String(d.row.props.testID)));
  expect({ asked: asked > 0, drawn: !!mine }).toEqual({ asked: true, drawn: true });
  expect(mine!.top + mine!.tall).toBeLessThanOrEqual(y + height);
  expect(mine!.top).toBeGreaterThanOrEqual(y);
  await view.unmount();
  client.clear();
}, 60_000);
