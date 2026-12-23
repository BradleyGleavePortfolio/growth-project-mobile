/**
 * LS-1173-2: the reply just sent, attacked on growth-project-mobile#1173 at 26cf6b57. The phone is played as in
 * sentReplyInView.test.tsx. Red at that head: 'A12 the read after the answer takes 2500 ms ...'. All others are green.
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
async function onPhone(count: number, tall: number, opts: { mine?: number; head?: number; keyboard?: boolean } = {}) {
  const [mineTall, headTall] = [opts.mine ?? SHORT, opts.head ?? HEAD];
  const rows = Array.from({ length: count }, (_, i) => row(`r-${i}`, `member-${i}`, `Reply ${i}`));
  mockList.mockReset().mockImplementation(async () => [...rows]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await (count ? view.findByText('Reply 0') : view.findByText('No replies yet'));
  let getMs = 0;
  mockList.mockImplementation(async () => { const now = [...rows]; if (getMs) await new Promise((r) => setTimeout(r, getMs)); return now; });
  const list = () => view.getByTestId('community-thread-replies') as unknown as Node;
  const phone = { size: 0, height: 443, y: 0, asked: 0, slide: 0 }; // of the content as last told, of the list, its scroll, how often its end was asked for, how long it takes to get there
  let posts = 0;
  const told = new Set<string>(); // the rows that know their own height: a phone tells it once
  const layoutOf = (el: Node, top: number, high: number) => fireEvent(el as never, 'layout', { nativeEvent: { layout: { x: 0, y: top, width: 375, height: high } } });
  /** The parts of the content in their order: the post, a spacer, a row. */
  const drawn = () => {
    const content = list().children.find((c): c is Node => typeof c !== 'string' && c.children.length > 0 && !/Refresh/.test(c.type)) as Node;
    let top = 16;
    return content.children.filter((c): c is Node => typeof c !== 'string').map((el) => {
      const reply = under(el, /^comment-(r-|optimistic)/);
      const high = reply ? (MINE.test(reply.props.testID) ? mineTall : tall) : under(el, /^community-thread-header$/) ? headTall : under(el, /^community-thread-empty$/) ? 110 : Math.max(0, Number(StyleSheet.flatten(el.props.style)?.height ?? 0)); // a spacer: none is less than nothing on a phone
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
  if (opts.keyboard !== false) phone.height = 263; // the keyboard comes up
  await layoutOf(list(), 0, phone.height);
  await scrollTo(0);
  await settle();
  expect(phone.asked).toBe(0);
  return {
    view, phone, follow, list,
    /** A finger drags the page there; the phone drops the scroll it was in. */
    drag: async (to: number) => { await fireEvent(list() as never, 'scrollBeginDrag'); moved = phone.asked; await scrollTo(to); await settle(); },
    send: async (words = 'Mine') => {
      await fireEvent.changeText(view.getByTestId('community-thread-composer-field'), words);
      await fireEvent.press(view.getByTestId('community-thread-composer-send'));
    },
    /** Whether that reply is drawn, whole, between the bar and the reply box. */
    seen: (id: RegExp) => { const at = drawn().find((d) => d.reply && id.test(String(d.reply.props.testID))); return !!at && at.top >= phone.y && at.top + at.tall <= phone.y + phone.height; },
    /** The server's answer after `ms`: it has the reply from then on, and what came before it meanwhile. */
    answers: (ms: number, ...meanwhile: Array<ReturnType<typeof row>>) => mockSend.mockReset().mockImplementation(() => new Promise((r) => { setTimeout(() => { const mine = row('r-mine', '00000010-0000-4000-8000-000000000000', 'Mine'); const id = `r-mine-${posts++}`; rows.push(...meanwhile, { ...mine, id }); r({ ...mine, id }); }, ms); })),
    rows, client,
    slowRead: (ms: number) => { getMs = ms; },
    ids: () => (view.queryAllByTestId(/^comment-(r-mine|optimistic)/)).map((e) => String(e.props.testID)),
    close: async () => { await view.unmount(); client.clear(); },
  };
}
afterEach(() => { jest.restoreAllMocks(); });
jest.setTimeout(120_000);


const field = (page: Awaited<ReturnType<typeof onPhone>>) => page.view.getByTestId('community-thread-composer-field').props.value;
const again = (page: Awaited<ReturnType<typeof onPhone>>) => act(async () => { await page.client.invalidateQueries({ queryKey: ['community'] }); });
const off = (status?: number, data: object = {}) => Object.assign(new Error('off'), { isAxiosError: true, code: status ? undefined : 'ERR_NETWORK', ...(status ? { response: { status, data } } : {}) });

describe('LS-1173-2 attack', () => {
  it.each([[0, SHORT, 100], [0, SHORT, 1200], [1, SHORT, 100], [50, SHORT, 100], [50, SHORT, 1200], [50, LONG, 100], [24, LONG, 100]] as const)('A1 %i replies of %i, answer after %i ms: the reply just sent is in sight', async (count, tall, ms) => {
    const page = await onPhone(count, tall);
    page.answers(ms);
    await page.send();
    await page.follow();
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await page.follow();
    expect(page.seen(/r-mine/)).toBe(true);
    await page.close();
  });

  it.each([[2, 1400], [24, 1400]] as const)('A2 a post of 400 words (%i replies, post %i high), keyboard down', async (count, high) => {
    const page = await onPhone(count, SHORT, { head: high, keyboard: false });
    page.answers(100);
    await page.send();
    await page.follow();
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await page.follow();
    expect(page.seen(/r-mine/)).toBe(true);
    await page.close();
  });

  it.each([8, 24, 100])('A3 two sends in a row under %i replies, the second at once after the first answer: the second stands in sight, each once', async (count) => {
    const page = await onPhone(count, SHORT);
    page.answers(100);
    await page.send('One');
    await wait(150); // the first answer is here, its second is still running
    await page.send('Two');
    await page.follow();
    await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await wait(1100); // the first one's second is over
    await page.follow();
    await page.follow();
    expect(page.seen(/r-mine-1/)).toBe(true);
    expect(page.rows.filter((r) => /r-mine/.test(r.id))).toHaveLength(2);
    await page.close();
  });

  it('A4 a double tap on Send, and Send again while the first is on its way: one request', async () => {
    const page = await onPhone(24, SHORT);
    page.answers(1200);
    await fireEvent.changeText(page.view.getByTestId('community-thread-composer-field'), 'Mine');
    const button = page.view.getByTestId('community-thread-composer-send');
    await act(async () => { button.props.onClick?.({ stopPropagation: () => undefined }); button.props.onClick?.({ stopPropagation: () => undefined }); });
    await fireEvent.press(page.view.getByTestId('community-thread-composer-send'));
    await fireEvent.changeText(page.view.getByTestId('community-thread-composer-field'), 'Next');
    await fireEvent.press(page.view.getByTestId('community-thread-composer-send'));
    expect(mockSend).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(field(page)).toBe('Next');
    await page.close();
  });

  it('A5 a drag between the tap on Send and the row: the page is never moved', async () => {
    const page = await onPhone(24, SHORT);
    page.answers(100);
    await fireEvent.changeText(page.view.getByTestId('community-thread-composer-field'), 'Mine');
    const send = page.view.getByTestId('community-thread-composer-send');
    const list = page.list();
    await act(async () => { send.props.onClick?.({ stopPropagation: () => undefined }); (list.props.onScrollBeginDrag as (e: object) => void)({ nativeEvent: {} }); });
    expect(mockSend).toHaveBeenCalledTimes(1);
    await page.follow();
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await page.follow();
    expect(page.phone).toMatchObject({ asked: 0, y: 0 });
    await page.close();
  });

  it('A6 no signal: the words are back, the page says so, Send again uses the same key, and the second try is followed again', async () => {
    const told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const page = await onPhone(24, SHORT);
    mockSend.mockReset().mockImplementation(async () => { throw off(); });
    await page.send('My words');
    await page.follow();
    await waitFor(() => expect(told).toHaveBeenCalledTimes(1));
    expect(field(page)).toBe('My words');
    expect(page.ids()).toEqual([]);
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size + 300);
    expect(page.phone.asked).toBe(asked);
    const key = mockSend.mock.calls[0][2];
    page.answers(100); // the signal is back (this resets the count)
    await fireEvent.press(page.view.getByTestId('community-thread-composer-send'));
    await page.follow();
    await waitFor(() => expect(page.ids()).toEqual(['comment-r-mine-0']), { timeout: 3000 });
    await page.follow();
    expect(mockSend.mock.calls.map((c) => [c[1], c[2] === key])).toEqual([['My words', true]]);
    expect(key).toBeTruthy();
    expect(page.seen(/r-mine/)).toBe(true);
    expect(field(page)).toBe('');
    await page.close();
  });

  it('A7 a drag while it is on its way, then it fails: the page stays where the finger left it and the words are back', async () => {
    const told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const page = await onPhone(24, SHORT);
    mockSend.mockReset().mockImplementation(() => new Promise((_r, no) => { setTimeout(() => no(off()), 900); }));
    await page.send('My words');
    await waitFor(() => expect(page.phone.asked).toBeGreaterThan(0));
    await page.drag(500);
    const { asked } = page.phone;
    await waitFor(() => expect(told).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await page.follow();
    expect(page.phone).toMatchObject({ asked, y: 500 });
    expect(field(page)).toBe('My words');
    await page.close();
  });

  it('A8 a reader far up who sent nothing, and one whose reply is long there: replies of others move nothing', async () => {
    const page = await onPhone(24, SHORT);
    page.rows.push(row('r-x1', 'member-70', 'New one'));
    await again(page);
    await page.follow();
    expect(page.phone).toMatchObject({ asked: 0, y: 0 });
    page.answers(100);
    await page.send();
    await page.follow();
    await waitFor(() => expect(page.ids()).toEqual(['comment-r-mine-0']), { timeout: 3000 });
    await page.follow();
    await wait(1200);
    const { asked, y } = page.phone;
    for (let i = 0; i < 4; i++) page.rows.push(row(`r-y${i}`, 'member-71', 'More'));
    await again(page);
    await page.follow();
    expect(page.phone).toMatchObject({ asked, y });
    await page.close();
  });

  it('A9 a send the server closes (blocked): the closed line, no words of the post, and the page asks for its end no more', async () => {
    const told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const page = await onPhone(24, SHORT);
    mockSend.mockReset().mockImplementation(async () => { throw off(404, { code: 'community.post.not_found' }); });
    await page.send('My words');
    await page.view.findByTestId('community-thread-closed');
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, 500);
    expect(page.phone.asked).toBe(asked);
    expect(page.view.queryByText('The hour after work')).toBeNull();
    expect(page.view.queryByTestId('community-thread-composer-field')).toBeNull();
    expect(told).not.toHaveBeenCalled();
    await page.close();
  });

  it('A10 a drag in the second after the answer ends it too', async () => {
    const page = await onPhone(24, SHORT);
    page.answers(100);
    await page.send();
    await page.follow();
    await waitFor(() => expect(page.ids()).toEqual(['comment-r-mine-0']), { timeout: 3000 });
    await page.follow();
    await page.drag(700);
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size + 200);
    expect(page.phone).toMatchObject({ asked, y: 700 });
    await page.close();
  });

  it('A11 left before the answer: no error, nothing runs on', async () => {
    const said = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const page = await onPhone(24, SHORT);
    page.answers(600);
    await page.send();
    await page.follow();
    const { asked } = page.phone;
    await page.view.unmount();
    await wait(1900);
    expect(page.phone.asked).toBe(asked);
    expect(said.mock.calls.map((c) => String(c[0]).slice(0, 90))).toEqual([]);
    page.client.clear();
  });

  // What the page does when the second read (after the answer) is slow and brings replies of others that came first.
  it.each([600, 2500])('A12 the read after the answer takes %i ms and brings three replies of others over mine: mine stands in sight', async (ms) => {
    const page = await onPhone(24, SHORT);
    page.answers(100, row('r-o1', 'member-80', 'a'), row('r-o2', 'member-81', 'b'), row('r-o3', 'member-82', 'c'));
    page.slowRead(ms);
    await page.send();
    await page.follow();
    expect(page.seen(MINE)).toBe(true);
    await waitFor(() => expect(page.ids()).toEqual(['comment-r-mine-0']), { timeout: 6000 });
    await page.follow();
    expect(page.seen(/r-mine/)).toBe(true);
    await page.close();
  });
  it('G1 a second send inside the second after the first: the first one\'s end does not end the second one\'s way', async () => {
    const page = await onPhone(24, SHORT);
    page.answers(100);
    await page.send('One');
    await page.follow();
    await waitFor(() => expect(page.ids()).toEqual(['comment-r-mine-0']), { timeout: 3000 });
    const at = Date.now();
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size += 1); // its last second begins here
    page.answers(4000);
    await page.send('Two');
    await wait(Math.max(0, 1300 - (Date.now() - at))); // the first one's second is over, the second one is still on its way
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size += 40);
    expect(page.phone.asked).toBe(asked + 1);
    await page.close();
  });

  it('G2 the read after the answer fails: the way is over all the same, and what others add moves nothing', async () => {
    const page = await onPhone(24, SHORT);
    page.answers(100);
    mockList.mockImplementation(async () => { throw off(503); });
    await page.send();
    await page.follow();
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await page.follow();
    expect(page.seen(MINE)).toBe(true);
    await wait(1200);
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size += 200);
    expect(page.phone.asked).toBe(asked);
    await page.close();
  });
});
