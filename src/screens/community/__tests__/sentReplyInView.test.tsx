/**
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
async function onPhone(count: number, tall: number) {
  const rows = Array.from({ length: count }, (_, i) => row(`r-${i}`, `member-${i}`, `Reply ${i}`));
  let read = 0; // how long the read of the list takes from now on
  mockList.mockReset().mockImplementation(async () => {
    if (read) await new Promise((r) => { if (read < Infinity) setTimeout(r, read); });
    return [...rows];
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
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
    reads: (ms: number) => { read = ms; },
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

const SIZES = [['8 replies', 8, SHORT], ['24 replies', 24, SHORT], ['40 replies', 40, SHORT], ['100 short replies', 100, SHORT], ['100 long replies', 100, LONG]] as const;
it.each(SIZES.flatMap(([name, count, tall]) => [100, 1200].map((ms) => [name, ms, count, tall] as const)))(
  'under %s the reply just sent stands in sight over the reply box, with the answer after %i ms', async (_name, ms, count, tall) => {
    const page = await onPhone(count, tall);
    page.answers(ms);
    await page.send();
    await page.follow();
    if (ms > 1000) expect({ asked: page.phone.asked > 0, seen: page.seen(MINE) }).toEqual({ asked: true, seen: true });
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 }); // and with the server's own row in its place
    await page.follow();
    expect({ asked: page.phone.asked > 0, seen: page.seen(/r-mine/) }).toEqual({ asked: true, seen: true });
    // A second later it is over: what others add no longer moves the page.
    await wait(1100);
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size + 200);
    expect(page.phone.asked).toBe(asked);
    await page.close();
  });

it('a phone that needs more than a second for each stretch of the way: the page goes on until the reply is there, and then it is over', async () => {
  const page = await onPhone(100, SHORT);
  page.answers(100);
  page.phone.slide = 1300; // the answer is here, and nothing has grown for a second, long before the last reply is drawn
  await page.send();
  await page.follow();
  expect({ asked: page.phone.asked > 1, seen: page.seen(/r-mine/) }).toEqual({ asked: true, seen: true });
  await wait(1100);
  const { asked } = page.phone;
  await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size + 200);
  expect(page.phone.asked).toBe(asked);
  await page.close();
});

it('an answer that comes late and brings a reply of someone else with it: the one just sent still stands in sight', async () => {
  const page = await onPhone(8, SHORT);
  page.answers(2500, row('r-other', 'member-9', 'Me too'));
  await page.send();
  await page.follow();
  expect(page.seen(MINE)).toBe(true);
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 5000 });
  await page.follow();
  expect([page.seen(/r-other/), page.seen(/r-mine/)]).toEqual([true, true]);
  await page.close();
});

it('a row above it that a slow phone measures late moves the page once more: the second counts from the last time the list has grown', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(100);
  await page.send();
  await page.follow();
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
  await page.follow();
  const { grows } = page;
  const times = [await grows()];
  await wait(600);
  times.push(await grows());
  await wait(600); // more than a second after the reply was drawn, less than one after the last of these
  times.push(await grows());
  await wait(1100);
  times.push(await grows());
  expect(times).toEqual([1, 1, 1, 0]);
  await page.close();
});

// The cases of round 2 on growth-project-mobile#1173 (btest/LS-1173-r2 A12, G1, G2; btest/LO-1173-r2 C1, C2).
it.each([[100, 600, 3], [1200, 1200, 1], [100, 2500, 3], [100, 9000, 3]])('an answer after %i ms, and a read of the list after it that takes %i ms and brings %i of others over it: the one just sent still stands in sight', async (ms, read, others) => {
  const page = await onPhone(24, SHORT);
  page.answers(ms, ...Array.from({ length: others }, (_, i) => row(`r-other-${i}`, `member-9${i}`, 'Me too')));
  page.reads(read);
  await page.send();
  await page.follow();
  expect(page.seen(MINE)).toBe(true);
  await waitFor(() => expect(page.view.queryByTestId('comment-r-mine')).toBeTruthy(), { timeout: 14_000 });
  await page.follow();
  expect(page.seen(/r-mine/)).toBe(true);
  await wait(1100);
  expect(await page.grows()).toBe(0); // and then it is over
  await page.close();
});

it('a read after the answer that fails: it is over all the same', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(100);
  mockList.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 1500)); throw Object.assign(new Error('HTTP 503'), { isAxiosError: true, response: { status: 503, data: {} } }); });
  await page.send();
  await page.follow();
  expect(page.seen(MINE)).toBe(true);
  await wait(3000); // the read has failed, and a second has gone since
  expect(mockList).toHaveBeenCalledTimes(2);
  expect(await page.grows()).toBe(0);
  await page.close();
});

it('a read after the answer that never answers: the page follows no longer than ten seconds', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(100);
  page.reads(Infinity);
  await page.send();
  await page.follow();
  await wait(1500);
  expect([page.seen(MINE), await page.grows()]).toEqual([true, 1]);
  await wait(10_500);
  expect(await page.grows()).toBe(0);
  await page.close();
});

it('a second send in the second after the first: the end of the first does not end the way to the second', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(100);
  await page.send();
  await page.follow();
  await waitFor(() => expect(page.view.queryByTestId('comment-r-mine')).toBeTruthy(), { timeout: 3000 });
  const at = Date.now();
  await page.grows(); // the last second of the first begins here
  page.answers(4000);
  await page.send();
  await wait(Math.max(0, 1300 - (Date.now() - at)));
  expect(await page.grows()).toBe(1);
  await page.close();
});

it('a tap on the iPhone\'s status bar while the reply is on its way: the page stays at the top, also when the answer comes', async () => {
  const page = await onPhone(50, SHORT);
  page.answers(4000);
  await page.send();
  await page.follow();
  expect(page.seen(MINE)).toBe(true);
  await page.top();
  const { asked } = page.phone;
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 8000 });
  await page.follow();
  expect(page.phone).toMatchObject({ asked, y: 0 });
  await page.close();
});

it('a drag ends it at once: the page stays where the finger leaves it, before and after the answer', async () => {
  const page = await onPhone(24, SHORT);
  page.answers(1200);
  await page.send();
  await waitFor(() => expect(page.phone.asked).toBeGreaterThan(0));
  await page.drag(900);
  const { asked } = page.phone;
  await page.follow();
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
  await page.follow();
  expect(page.phone).toMatchObject({ asked, y: 900 });
  await page.close();
});

it('a send that fails: the words are back in the box, the page says so and stays where it is', async () => {
  const told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const page = await onPhone(24, SHORT);
  mockSend.mockReset().mockImplementation(() => new Promise((_r, no) => { setTimeout(() => no(Object.assign(new Error('HTTP 503'), { isAxiosError: true, response: { status: 503, data: {} } })), 1200); }));
  await page.send();
  await page.follow();
  expect(page.seen(/optimistic/)).toBe(true);
  const { asked, y } = page.phone;
  await waitFor(() => expect(told).toHaveBeenCalledTimes(1), { timeout: 3000 });
  expect(page.view.getByTestId('community-thread-composer-field').props.value).toBe('Mine');
  await page.follow();
  expect(page.phone).toMatchObject({ asked, y });
  expect(page.view.queryByTestId(/^comment-optimistic/)).toBeNull();
  await page.close();
});
