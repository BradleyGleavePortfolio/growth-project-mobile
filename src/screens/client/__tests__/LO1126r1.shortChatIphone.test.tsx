/**
 * LO-1126-1 (LO seat, growth-project-mobile#1126 round 1): on an iPhone, in the store build's look, a chat that still fits
 * on the screen. Its rows stand at the bottom of the page (flexGrow with justifyContent flex-end), so a message that
 * arrives moves every row above it up. maintainVisibleContentPosition then does what it is for: React Native 0.85.3 adds
 * that move to the scroll offset with no limit (RCTScrollViewComponentView.mm, _adjustForMaintainVisibleContentPosition)
 * and the page lies that far under its own top. The page is as tall as before, so no size event comes, nothing scrolls
 * back, and the new message is under the message box until a finger moves the page. `phone` below is that part of the
 * iPhone's scroll view, in numbers; Android stops at 0 by itself.
 */
import React from 'react';
import { FlatList, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import api from '../../../services/api';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
const mockRows: Record<string, unknown>[] = [];
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: async () => ({ data: { messages: [...mockRows] } }), coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })), send: jest.fn(), markRead: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: async () => ({ data: {} }) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void | (() => void)) => { const R = jest.requireActual('react'); R.useEffect(() => cb(), [cb]); },
}));

import MessagesScreen from '../MessagesScreen';
import { featureFlags } from '../../../config/featureFlags';

type Node = { type: unknown; props: Record<string, never>; parent: Node | null; children: Node[] };
const VIEW = 560; // the list, between the header and the message box
const ROW = 70;
const row = (i: number) => ({ id: `m${i}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: `note ${i}`, created_at: new Date(Date.now() - (60 - i) * 60_000).toISOString() });

/** The iPhone's scroll view under the chat's list: where its rows are, and where the page stands. */
const phone = (list: Node) => {
  const at = { offset: 0, rows: 0, content: 0 };
  const scroll = () => fireEvent.scroll(list as never, { nativeEvent: { contentOffset: { x: 0, y: at.offset }, contentSize: { width: 375, height: at.content }, layoutMeasurement: { width: 375, height: VIEW } } });
  const place = (n: number) => {
    const inner = StyleSheet.flatten((list.props as { contentContainerStyle?: object }).contentContainerStyle) as { flexGrow?: number; justifyContent?: string; padding?: number; paddingBottom?: number };
    const [above, under] = [inner.padding ?? 0, inner.paddingBottom ?? 0];
    const content = Math.max(inner.flexGrow ? VIEW : 0, above + n * ROW + under);
    return { content, first: inner.justifyContent === 'flex-end' ? content - under - n * ROW : above, end: inner.justifyContent === 'flex-end' ? content - under : above + n * ROW };
  };
  return {
    at,
    end: () => place(at.rows).end - at.offset, // the lower edge of the newest message, from the top of the list
    /** The rows are now `n`: what the phone does and tells, in its order. */
    draws: async (n: number) => {
      const [before, now] = [place(at.rows), place(n)];
      const grew = now.content !== at.content;
      const held = at.rows > 0 && !!(list.props as { maintainVisibleContentPosition?: object }).maintainVisibleContentPosition;
      Object.assign(at, { rows: n, content: now.content });
      if (held && Math.abs(now.first - before.first) > 0.5) { at.offset += now.first - before.first; await scroll(); }
      if (grew) await fireEvent(list as never, 'contentSizeChange', 375, now.content);
    },
    /** FlatList's scrollToEnd: to the end of its last row, never over the top. */
    toEnd: () => { at.offset = Math.max(0, place(at.rows).end - VIEW); },
  };
};

it.each([[3], [6]])('iPhone, a chat of %i messages: the coach writes, and the message is on the page', async (n) => {
  jest.replaceProperty(featureFlags, 'c3StyleB', true);
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => (url === '/messages/inbox'
    ? { data: { items: [{ thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: new Date().toISOString() }], next_cursor: null, total_unread: 0 } }
    : { data: { items: [] } }));
  (api.post as unknown as jest.Mock).mockResolvedValue({ data: {} });
  mockRows.length = 0;
  mockRows.push(...Array.from({ length: n }, (_, i) => row(i)));

  const u = await render(<MessagesScreen />);
  let list = (await u.findByLabelText(/Message: note 0\b/)) as unknown as Node;
  while (!/ScrollView$/.test(String(list.type))) list = list.parent as Node;
  const iphone = phone(list);
  jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(iphone.toEnd);
  await iphone.draws(n);
  expect(iphone.end()).toBeLessThanOrEqual(VIEW);

  mockRows.push(row(n));
  await act(async () => { mockPing.arrives(); });
  await u.findByLabelText(new RegExp(`Message: note ${n}\\b`));
  await iphone.draws(n + 1);
  await act(async () => { await new Promise((r) => setTimeout(r, 80)); }); // time for any scroll the page asks for
  expect(iphone.end()).toBeLessThanOrEqual(VIEW);
  jest.restoreAllMocks();
});
