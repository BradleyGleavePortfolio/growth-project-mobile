/**
 * LO lens, round 2 of growth-project-mobile#1173: two replies in a row under any number of replies, and a person who then goes
 * back up to read. The phone is played as in sentReplyInView.test.tsx; here the post, the list and the second read have a size
 * and a time of their own, and the phone can take a person to the top without a finger (a tap on the iPhone's status bar).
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

let HEAD = 700; // a post of 160 words, as wide as the card on a 375 pt phone
let ROOM = [443, 263]; // the list without and with the keyboard
const SHORT = 108; // a reply of three lines
const LONG = 270; // one of ten
const MINE = /optimistic|r-mine/;
let sent = 0;
let READ = 0; // how long the read after a send takes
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
  mockList.mockReset().mockImplementation(async () => { if (rows.some((r) => /mine/.test(r.id))) await new Promise((r) => setTimeout(r, READ)); return [...rows]; });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await (count ? view.findByText('Reply 0') : view.findByText('No replies yet'));
  const list = () => view.getByTestId('community-thread-replies') as unknown as Node;
  const phone = { size: 0, height: ROOM[0], y: 0, asked: 0, slide: 0 }; // of the content as last told, of the list, its scroll, how often its end was asked for, how long it takes to get there
  const told = new Set<string>(); // the rows that know their own height: a phone tells it once
  const layoutOf = (el: Node, top: number, high: number) => fireEvent(el as never, 'layout', { nativeEvent: { layout: { x: 0, y: top, width: 375, height: high } } });
  /** The parts of the content in their order: the post, a spacer, a row. */
  const drawn = () => {
    const content = list().children.find((c): c is Node => typeof c !== 'string' && c.children.length > 0 && !/Refresh/.test(c.type)) as Node;
    let top = 16;
    return content.children.filter((c): c is Node => typeof c !== 'string').map((el) => {
      const reply = under(el, /^comment-(r-|optimistic)/);
      const high = reply ? (MINE.test(reply.props.testID) ? SHORT : tall) : under(el, /^community-thread-header$/) ? HEAD : under(el, /^community-thread-empty$/) ? 120 : Math.max(0, Number(StyleSheet.flatten(el.props.style)?.height ?? 0)); // a spacer: none is less than nothing on a phone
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
  phone.height = ROOM[1]; // the keyboard comes up
  await layoutOf(list(), 0, phone.height);
  await scrollTo(0);
  await settle();
  expect(phone.asked).toBe(0);
  return {
    view, phone, follow, list,
    /** A finger drags the page there; the phone drops the scroll it was in. */
    drag: async (to: number) => { await fireEvent(list() as never, 'scrollBeginDrag'); moved = phone.asked; await scrollTo(to); await settle(); },
    /** The phone takes the page to its top by itself: it tells the scroll and, as iPhone does, that the top was reached. */
    top: async () => { moved = phone.asked; await scrollTo(0); await fireEvent(list() as never, 'scrollToTop'); await settle(); },
    rows,
    send: async (words = 'Mine') => {
      await fireEvent.changeText(view.getByTestId('community-thread-composer-field'), words);
      await fireEvent.press(view.getByTestId('community-thread-composer-send'));
    },
    /** Whether that reply is drawn, whole, between the bar and the reply box. */
    seen: (id: RegExp) => { const at = drawn().find((d) => d.reply && id.test(String(d.reply.props.testID))); return !!at && at.top >= phone.y && at.top + at.tall <= phone.y + phone.height; },
    /** The server's answer after `ms`: it has the reply from then on, and what came before it meanwhile. */
    answers: (ms: number, ...meanwhile: Array<ReturnType<typeof row>>) => mockSend.mockReset().mockImplementation(() => new Promise((r) => { setTimeout(() => { const mine = row(`r-mine-${++sent}`, '00000010-0000-4000-8000-000000000000', 'Mine'); rows.push(...meanwhile, mine); r(mine); }, ms); })),
    close: async () => { await view.unmount(); client.clear(); },
  };
}
afterEach(() => { jest.restoreAllMocks(); });
jest.setTimeout(120_000);
beforeEach(() => { HEAD = 700; ROOM = [443, 263]; READ = 0; sent = 0; });

describe('two replies in a row', () => {
  it.each([0, 8, 24, 50, 100].flatMap((count) => ([
    ['40 words, 360 by 640, keyboard up', 300, [400, 236]], ['400 words, 390 by 844, keyboard down', 1640, [590, 590]],
  ] as const).map(([name, head, room]) => [count, name, head, room] as const)))('%i replies, a post of %s: each stands in sight, on its way and answered', async (count, _name, head, room) => {
    HEAD = head; ROOM = [...room];
    const page = await onPhone(count, SHORT);
    for (const n of [1, 2]) {
      page.answers(1200);
      const reads = mockList.mock.calls.length;
      await page.send();
      await page.follow();
      expect([n, 'on its way', page.seen(new RegExp(`optimistic|r-mine-${n}$`))]).toEqual([n, 'on its way', true]);
      await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(reads), { timeout: 5000 });
      await page.follow();
      expect([n, 'answered', page.seen(new RegExp(`r-mine-${n}$`))]).toEqual([n, 'answered', true]);
    }
    expect(mockSend).toHaveBeenCalledTimes(1); // since the last answers()
    await page.close();
  });

  it('the second right after the first: the end of the first does not end the way to the second', async () => {
    const page = await onPhone(50, SHORT);
    page.answers(60);
    await page.send();
    await page.follow();
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 5000 });
    await page.follow();
    page.answers(2500);
    await page.send();
    await page.follow();
    await wait(1300); // the second of the first reply is long over, the answer of the second is not here
    const { asked } = page.phone;
    await fireEvent(page.list() as never, 'contentSizeChange', 375, page.phone.size + 40);
    expect(page.phone.asked).toBe(asked + 1);
    await page.close();
  });
});

it('back up to read after the second reply: nothing moves the page, not the answer and not what others add', async () => {
  const page = await onPhone(50, SHORT);
  page.answers(100);
  await page.send();
  await page.follow();
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 5000 });
  await page.follow();
  page.answers(1500, row('r-other', 'member-9', 'Me too'));
  await page.send();
  await waitFor(() => expect(page.phone.asked).toBeGreaterThan(1));
  await page.follow();
  await page.drag(1200);
  const { asked } = page.phone;
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(3), { timeout: 5000 });
  await page.follow();
  await wait(1200);
  expect(page.phone).toMatchObject({ asked, y: 1200 });
  await page.close();
});

it('a second reply that fails: the first stays, the words are back, and the same words go out under the same key', async () => {
  const told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const page = await onPhone(24, SHORT);
  page.answers(100);
  await page.send();
  await page.follow();
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2), { timeout: 5000 });
  await page.follow();
  mockSend.mockReset().mockImplementation(() => new Promise((_r, no) => { setTimeout(() => no(Object.assign(new Error('HTTP 503'), { isAxiosError: true, response: { status: 503, data: {} } })), 300); }));
  await page.send('Again');
  await waitFor(() => expect(told).toHaveBeenCalledTimes(1), { timeout: 5000 });
  await page.follow();
  expect(page.view.getByTestId('community-thread-composer-field').props.value).toBe('Again');
  expect(page.seen(/r-mine-1/)).toBe(true);
  await fireEvent.press(page.view.getByTestId('community-thread-composer-send'));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  expect(mockSend.mock.calls[1].slice(1)).toEqual(mockSend.mock.calls[0].slice(1)); // words and key
  await waitFor(() => expect(told).toHaveBeenCalledTimes(2), { timeout: 5000 });
  await page.close();
});

describe('C findings of round 2 (red at 26cf6b57)', () => {
  it('C1 a tap on the status bar while the reply is on its way: the page stays at the top', async () => {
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

  it('C2 the read after the answer takes 1.2 s and brings a reply of someone else: the one just sent still stands in sight', async () => {
    READ = 1200;
    const page = await onPhone(24, SHORT);
    page.answers(1200, row('r-other', 'member-9', 'Me too'));
    await page.send();
    await page.follow();
    expect(page.seen(MINE)).toBe(true);
    await waitFor(() => expect(page.view.getByTestId('comment-r-other')).toBeTruthy(), { timeout: 8000 });
    await page.follow();
    expect([page.seen(/r-other/), page.seen(/r-mine/)]).toEqual([true, true]);
    await page.close();
  });
});
