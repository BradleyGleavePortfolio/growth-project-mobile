/**
 * LS seat, round 1 on growth-project-mobile#1174: seven attacks on the two cures of the post page (green at 2be50da6). The harness is that of sentReplyInView.
 * COMMUNITY-C-3-M, point 24: a reply just sent stands in sight over the reply box, under any number of replies (from the LS
 * seat's btest/LS-1173-r1). A list without fixed row heights leaves a row it has not drawn out of its content's size and
 * draws ten of its own heights ahead, so under many replies the new row lies past the end the phone knows: its content
 * keeps its size, and a page that waits for that alone stands still over an empty box.
 *
 * Real: the page, the hooks, React Native's own VirtualizedList. The test plays the phone: it lays out what the list has
 * drawn, tells the list the size of its content when that has changed, and moves when the page asks for the end.
 */
import React from 'react';
import { Alert, FlatList, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockSend = jest.fn();
const mockList = jest.fn();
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
    listComments: () => mockList(),
  },
}));

import CommunityThreadScreen from '../CommunityThreadScreen';

const HEAD = 700; // a post of 160 words, as wide as the card on a 375 pt phone
const SHORT = 108; // a reply of three lines
const LONG = 270; // one of ten
const MINE = /optimistic|r-mine/;
type Node = { type: string; props: Record<string, any>; children: Array<Node | string>; parent: Node | null };
const under = (n: Node, id: RegExp): Node | null => {
  if (id.test(String(n.props.testID ?? ''))) return n;
  for (const c of n.children) if (typeof c !== 'string') { const hit = under(c, id); if (hit) return hit; }
  return null;
};
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const row = (id: string, author_user_id: string, body: string) => ({ id, post_id: 'p', author_user_id, author_name: 'Maya', body, created_at: '2026-12-20T10:00:00.000Z' });

/** The page on a phone of 375 by 667 with the keyboard up, at the top of its post, under `count` replies `tall` high. */
async function onPhone(count: number, tall: number, appRetries = false) {
  const rows = Array.from({ length: count }, (_, i) => row(`r-${i}`, `member-${i}`, `Reply ${i}`));
  let read = 0; // how long the read of the list takes from now on
  mockList.mockReset().mockImplementation(async () => {
    if (read) await new Promise((r) => { if (read < Infinity) setTimeout(r, read); });
    return [...rows];
  });
  const client = new QueryClient({ defaultOptions: { queries: { ...(appRetries ? { retry: (n: number) => n < 2, retryDelay: (n: number) => Math.min(1000 * 2 ** n, 8000) } : { retry: false }), gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await view.findByText('Reply 0');
  const list = () => view.getByTestId('community-thread-replies') as unknown as Node;
  const phone = { size: 0, height: 443, y: 0, asked: 0, slide: 0 }; // of the content as last told, of the list, its scroll, how often its end was asked for, how long it takes to get there
  const told = new Set<string>(); // the rows that know their own height: a phone tells it once
  const layoutOf = (el: Node, top: number, high: number) => fireEvent(el as never, 'layout', { nativeEvent: { layout: { x: 0, y: top, width: 375, height: high } } });
  /** The parts of the content in their order: the post, a spacer, a row. */
  const drawn = () => {
    const content = list().children.find((c): c is Node => typeof c !== 'string' && c.children.length > 0 && !/Refresh/.test(c.type)) as Node;
    let top = 16;
    return content.children.filter((c): c is Node => typeof c !== 'string').map((el) => {
      const reply = under(el, /^comment-(r-|optimistic)/);
      const high = reply ? (MINE.test(reply.props.testID) ? SHORT : tall) : under(el, /^community-thread-header$/) ? HEAD : Math.max(0, Number(StyleSheet.flatten(el.props.style)?.height ?? 0)); // a spacer: none is less than nothing on a phone
      const at = { el, reply, top, tall: high };
      top += high;
      return at;
    });
  };
  const places = () => JSON.stringify(drawn().map((d) => [d.top, d.tall]));
  /** The phone lays out what is drawn, until nothing changes. */
  const settle = async () => {
    for (let still = 0; still < 3;) {
      const before = places();
      for (const d of drawn()) {
        if (typeof d.el.props.onLayout === 'function') await layoutOf(d.el, d.top, d.tall);
        const id = d.reply && String(d.reply.props.testID);
        if (d.reply && id && typeof d.reply.props.onLayout === 'function' && !told.has(id)) { told.add(id); await layoutOf(d.reply, 0, d.tall); }
      }
      const now = drawn().reduce((sum, d) => sum + d.tall, 16 + 24);
      if (now !== phone.size) { phone.size = now; await fireEvent(list() as never, 'contentSizeChange', 375, now); }
      await wait(60);
      still = before === places() ? still + 1 : 0;
    }
  };
  const scrollTo = async (to: number) => {
    phone.y = Math.max(0, to);
    await fireEvent(list() as never, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: phone.y }, contentSize: { width: 375, height: phone.size }, layoutMeasurement: { width: 375, height: phone.height }, zoomScale: 1 } });
  };
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { phone.asked += 1; } } as never);
  /** And it moves when it is asked to. */
  let moved = 0;
  const follow = async () => {
    await settle();
    while (moved !== phone.asked) { moved = phone.asked; if (phone.slide) await wait(phone.slide); await scrollTo(phone.size - phone.height); await settle(); }
  };
  await layoutOf(list(), 0, phone.height);
  await scrollTo(0);
  await settle();
  phone.height = 263; // the keyboard comes up
  await layoutOf(list(), 0, phone.height);
  await scrollTo(0);
  await settle();
  expect(phone.asked).toBe(0);
  return {
    view, phone, follow, list,
    /** A finger drags the page there; the phone drops the scroll it was in. */
    drag: async (to: number) => { await fireEvent(list() as never, 'scrollBeginDrag'); moved = phone.asked; await scrollTo(to); await settle(); },
    /** A tap on the iPhone's status bar: the phone goes to the top by itself, tells no drag, and says when it is there. */
    top: async () => { moved = phone.asked; await scrollTo(0); await fireEvent(list() as never, 'scrollToTop'); await settle(); },
    /** The list has grown by a line: how often the page then asks for its end. */
    grows: async () => { phone.size += 40; const { asked } = phone; await fireEvent(list() as never, 'contentSizeChange', 375, phone.size); return phone.asked - asked; },
    reads: (ms: number) => { read = ms; }, rows,
    send: async () => {
      await fireEvent.changeText(view.getByTestId('community-thread-composer-field'), 'Mine');
      await fireEvent.press(view.getByTestId('community-thread-composer-send'));
    },
    /** Whether that reply is drawn, whole, between the bar and the reply box. */
    seen: (id: RegExp) => { const at = drawn().find((d) => d.reply && id.test(String(d.reply.props.testID))); return !!at && at.top >= phone.y && at.top + at.tall <= phone.y + phone.height; },
    /** The server's answer after `ms`: it has the reply from then on, and what came before it meanwhile. */
    answers: (ms: number, ...meanwhile: Array<ReturnType<typeof row>>) => mockSend.mockReset().mockImplementation(() => new Promise((r) => { setTimeout(() => { const mine = row('r-mine', '00000010-0000-4000-8000-000000000000', 'Mine'); rows.push(...meanwhile, mine); r(mine); }, ms); })),
    close: async () => { await view.unmount(); client.clear(); },
  };
}
afterEach(() => { jest.restoreAllMocks(); });
jest.setTimeout(120_000);


const others = (n: number) => Array.from({ length: n }, (_, i) => row(`r-other-${i}`, `member-9${i}`, 'Me too'));
const no = () => Object.assign(new Error('HTTP 503'), { isAxiosError: true, response: { status: 503, data: {} } });

it('P1 the read after the answer fails twice and is tried again by the app, the third brings three others over mine: mine stands in sight, then it is over', async () => {
  const page = await onPhone(24, SHORT, true);
  page.answers(100, ...others(3));
  let n = 0;
  mockList.mockImplementation(async () => { n += 1; if (n < 3) throw no(); return [...page.rows]; });
  await page.send(); await page.follow();
  expect(page.seen(MINE)).toBe(true);
  await waitFor(() => expect(page.view.queryByTestId('comment-r-mine')).toBeTruthy(), { timeout: 8000 });
  await page.follow();
  expect([n, page.seen(/r-mine/)]).toEqual([3, true]);
  await wait(1100);
  expect(await page.grows()).toBe(0);
  await page.close();
});
it('P2 every try of the read fails: five seconds later the page follows no more', async () => {
  const page = await onPhone(24, SHORT, true);
  page.answers(100);
  let n = 0;
  mockList.mockImplementation(async () => { n += 1; throw no(); });
  await page.send(); await page.follow();
  await wait(5000);
  expect([n, await page.grows(), page.seen(MINE)]).toEqual([3, 0, true]);
  await page.close();
});
it.each([[9000, true], [11500, false]])('P3 a read of %i ms with three others over mine: in sight afterwards %s', async (ms, seen) => {
  const page = await onPhone(24, SHORT);
  page.answers(100, ...others(3)); page.reads(ms);
  await page.send(); await page.follow();
  await waitFor(() => expect(page.view.queryByTestId('comment-r-mine')).toBeTruthy(), { timeout: 14000 });
  await page.follow();
  expect(page.seen(/r-mine/)).toBe(seen);
  await wait(1100);
  expect(await page.grows()).toBe(0);
  await page.close();
});
it('P4 a drag up while the slow read is still out: the page is left where it is when the read comes', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(100, ...others(3)); page.reads(2500);
  await page.send(); await page.follow();
  expect(page.seen(MINE)).toBe(true);
  await page.drag(200);
  const { asked } = page.phone;
  await waitFor(() => expect(page.view.getByTestId('community-thread-replies').props.data.length).toBe(28), { timeout: 8000 });
  await page.follow();
  expect(page.phone).toMatchObject({ asked, y: 200 });
  await page.close();
});
it('P5 a tap on the status bar while the slow read is still out, then a second send: the page stays up, and the second is followed', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(100, ...others(3)); page.reads(2500);
  await page.send(); await page.follow();
  await page.top();
  const { asked } = page.phone;
  await waitFor(() => expect(page.view.getByTestId('community-thread-replies').props.data.length).toBe(28), { timeout: 8000 });
  await page.follow();
  expect(page.phone).toMatchObject({ asked, y: 0 });
  page.answers(100); page.reads(0);
  await page.send(); await page.follow();
  expect(page.phone.asked).toBeGreaterThan(asked);
  await page.close();
});
it('P6 a pull to refresh, or a slow read, with no send under way never moves the page', async () => {
  const page = await onPhone(24, SHORT);
  page.reads(1500);
  await act(async () => { void page.view.getByTestId('community-thread-replies').props.refreshControl.props.onRefresh(); });
  page.rows.push(...others(3));
  expect(await page.grows()).toBe(0);
  await wait(2000);
  await page.follow();
  expect(page.phone).toMatchObject({ asked: 0, y: 0 });
  await page.close();
});
it('P7 a send that fails while the list is read slowly: the page follows no more, the words are back', async () => {
  const page = await onPhone(24, SHORT);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockSend.mockReset().mockImplementation(async () => { throw no(); });
  page.reads(3000);
  await page.send(); await wait(300);
  expect(await page.grows()).toBe(0);
  expect(page.view.getByTestId('community-thread-composer-field').props.value).toBe('Mine');
  await page.close();
});
