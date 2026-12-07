/**
 * COMMUNITY-MENTIONS-M (#ALM-E88, D89 op 2): the box's @ list and its tags. With the switch on the screen passes
 * `mentionSpace`; "@" at a word start opens the list of people who can read the space (useSpaceMembers, read only then),
 * the coach first, then the server's order, without the viewer. A pick puts "@Name " in the box as one tag; a typed name
 * is plain text. Deleting into a tag removes the whole tag; editing inside one turns it back into text. The tags are
 * kept with the draft (same user, same chat) and a sign-out sweeps them with it.
 * T3 whole-tag delete; T6 draft and sign-out sweep; T7 no `mentionSpace`: today's box; T13 list order and paging;
 * T14 pick vs typed name; MEN-04 / MEN-05.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), delete: jest.fn() },
}));
const mockStore = new Map<string, string>();
jest.mock('../../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: (k: string) => mockStore.get(k),
    getStringAsync: async (k: string) => mockStore.get(k),
    getAllKeys: async () => [...mockStore.keys()],
    set: (k: string, v: string) => { mockStore.set(k, v); },
    delete: (k: string) => { mockStore.delete(k); },
  },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'viewer' }) }));
jest.mock('../spaceChatOutbox', () => ({
  REJECTED_WORDS: { title: 'Not sent', message: 'Change it and send again.' },
  spaceOutbox: { discard: jest.fn(), refusalShown: () => false },
  useSpaceOutbox: () => [],
}));
jest.mock('../../../messaging/ReplyComposer', () => ({ ReplyComposer: () => null }));

import { authEvents } from '../../../../utils/authEvents';
import SpaceChatComposer from '../SpaceChatComposer';

const Composer = SpaceChatComposer as unknown as React.ComponentType<Record<string, unknown>>;
const SPACE = { spaceName: 'Everyone' };
const PAGE_1 = {
  members: [
    { user_id: 'u-amy', display_name: 'Amy', role: 'student' },
    { user_id: 'u-dana', display_name: 'Dana', role: 'coach' },
    { user_id: 'viewer', display_name: 'Me', role: 'student' },
    { user_id: 'u-jordan', display_name: 'Jordan', role: 'student' },
  ],
  next_cursor: 'c2',
};
const PAGE_2 = { members: [{ user_id: 'u-sam', display_name: 'Sam', role: 'student' }], next_cursor: null };
const TAGS_KEY = 'chat_draft_tags@viewer:space:space-1';

let client: QueryClient;
const wrap = (el: React.ReactElement) => <QueryClientProvider client={client}>{el}</QueryClientProvider>;
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
type Node = { props: Record<string, unknown>; children: (Node | string)[] };
const textOf = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
/** What the box shows: its value, or (with tags) the words of its pieces. */
const shown = (f: Node) => (typeof f.props.value === 'string' ? f.props.value : textOf(f));
const field = (r: Awaited<ReturnType<typeof render>>) => r.getByTestId('space-chat-composer-field') as unknown as Node;
const type = async (r: Awaited<ReturnType<typeof render>>, text: string) => {
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), text); });
  await settle();
};
const rows = (r: Awaited<ReturnType<typeof render>>) =>
  r.queryAllByTestId(/^space-mention-row-/).map((n) => String(n.props.testID).replace('space-mention-row-', ''));
let announce: jest.SpyInstance;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGet.mockReset();
  mockGet.mockImplementation(async (_url: string, cfg: { params: { cursor?: string } }) => ({ data: cfg.params.cursor === 'c2' ? PAGE_2 : PAGE_1 }));
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => {
  authEvents.emit('logout');
  await settle();
  mockStore.clear();
  announce.mockRestore();
});

describe('COMMUNITY-MENTIONS-M: the box', () => {
  it('T13: nothing is read before "@"; then the coach first, the server\'s order, no viewer, and the next page at the end', async () => {
    const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={SPACE} />));
    await type(r, 'hi');
    expect(mockGet).not.toHaveBeenCalled();
    expect(r.queryByTestId('space-mention-list')).toBeNull();
    await type(r, 'hi @');
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0][0]).toBe('/community/cohorts/space-1/members');
    await waitFor(() => expect(rows(r)).toEqual(['u-dana', 'u-amy', 'u-jordan']));
    expect(r.getByText('People who can read Everyone')).toBeTruthy();
    expect(r.getByText('· 3 people')).toBeTruthy();
    expect(r.getByLabelText('Mention Dana, Coach')).toBeTruthy();
    expect(r.getByLabelText('Mention Jordan')).toBeTruthy();
    await act(async () => { fireEvent(r.getByTestId('space-mention-list'), 'endReached'); });
    await settle();
    expect(mockGet.mock.calls[1][1]).toMatchObject({ params: { cursor: 'c2' } });
    await waitFor(() => expect(rows(r)).toEqual(['u-dana', 'u-amy', 'u-jordan', 'u-sam']));
    // The list narrows by word start, any case.
    await type(r, 'hi @j');
    expect(rows(r)).toEqual(['u-jordan']);
    // "@" inside a word opens nothing.
    await type(r, 'mail@j');
    expect(r.queryByTestId('space-mention-list')).toBeNull();
  });

  it('T14: a pick sends its place; the same name typed is plain text and sends none', async () => {
    const onSend = jest.fn();
    const r = await render(wrap(<Composer cohortId="space-1" onSend={onSend} mentionSpace={SPACE} />));
    await type(r, 'hi @Jo');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
    await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
    await settle();
    expect(shown(field(r))).toBe('hi @Jordan ');
    expect(announce).toHaveBeenCalledWith('Jordan, mentioned');
    expect(r.queryByTestId('space-mention-list')).toBeNull();
    await type(r, 'hi @Jordan see you at 7');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledWith('hi @Jordan see you at 7', [{ user_id: 'u-jordan', start: 3, length: 7 }]);
    await settle();
    expect(shown(field(r))).toBe('');
    // Typed, never picked: plain words, one argument as today.
    onSend.mockClear();
    await type(r, 'hi @Jordan');
    await type(r, 'hi @Jordan ok');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]).toEqual(['hi @Jordan ok']);
  });

  it('T3: deleting into a tag removes the whole tag; an edit inside one turns it to text', async () => {
    const onSend = jest.fn();
    const r = await render(wrap(<Composer cohortId="space-1" onSend={onSend} mentionSpace={SPACE} />));
    await type(r, 'hi @Jo');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
    await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
    await settle();
    await type(r, 'hi @Jordan'); // the space after it goes; the tag stays
    expect(shown(field(r))).toBe('hi @Jordan');
    await type(r, 'hi @Jorda'); // one more: the whole tag goes
    expect(shown(field(r))).toBe('hi ');
    expect(announce).toHaveBeenCalledWith('Removed Jordan');
    // Picked again, then edited inside: the words stay, the tag does not.
    await type(r, 'hi @Jo');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
    await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
    await settle();
    await type(r, 'hi @Jorxdan ');
    expect(shown(field(r))).toBe('hi @Jorxdan ');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend.mock.calls[0]).toEqual(['hi @Jorxdan']);
  });

  it('T6: the tags are kept with the draft for this user and chat, come back with it, and a sign-out sweeps them', async () => {
    const onSend = jest.fn();
    const r = await render(wrap(<Composer cohortId="space-1" onSend={onSend} mentionSpace={SPACE} />));
    await type(r, '@J');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
    await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
    await settle();
    expect(TAGS_KEY.startsWith('chat_draft_')).toBe(true);
    expect(JSON.parse(mockStore.get(TAGS_KEY) ?? 'null')).toEqual([{ user_id: 'u-jordan', name: 'Jordan', start: 0 }]);
    await r.unmount();
    // Back in the chat: the words and the tag are back, and the send carries it.
    const again = await render(wrap(<Composer cohortId="space-1" onSend={onSend} mentionSpace={SPACE} />));
    await settle();
    expect(shown(field(again))).toBe('@Jordan ');
    await act(async () => { fireEvent.press(again.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledWith('@Jordan', [{ user_id: 'u-jordan', start: 0, length: 7 }]);
    await settle();
    expect(mockStore.has(TAGS_KEY)).toBe(false); // sent: the kept tags go with the words
    // Another chat's box has no tags of this one.
    await again.unmount();
    const other = await render(wrap(<Composer cohortId="space-2" onSend={onSend} mentionSpace={SPACE} />));
    await type(other, '@J');
    await waitFor(() => expect(rows(other)).toEqual(['u-jordan']));
    await act(async () => { fireEvent.press(other.getByTestId('space-mention-row-u-jordan')); });
    await settle();
    expect(mockStore.has('chat_draft_tags@viewer:space:space-2')).toBe(true);
    // A sign-out sweeps every kept draft, tags with them.
    authEvents.emit('logout');
    await settle();
    expect([...mockStore.keys()].filter((k) => k.startsWith('chat_draft_'))).toEqual([]);
  });

  it('MEN-04 / MEN-05: no match says so in a live region; a failed read says so with Try again', async () => {
    const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={SPACE} />));
    await type(r, 'hi @Zed');
    const none = await r.findByText('No one called "Zed" can read Everyone. Only people who can read this space can be named.');
    expect(none.props.accessibilityLiveRegion).toBe('polite');
    // A failed read.
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockGet.mockReset();
    mockGet.mockRejectedValue(Object.assign(new Error('offline'), { isAxiosError: true }));
    const f = await render(wrap(<Composer cohortId="space-9" onSend={jest.fn()} mentionSpace={SPACE} />));
    await type(f, '@');
    expect(await f.findByText("People didn't load. Check your connection.")).toBeTruthy();
    const calls = mockGet.mock.calls.length;
    await act(async () => { fireEvent.press(f.getByLabelText('Try again')); });
    await settle();
    expect(mockGet.mock.calls.length).toBe(calls + 1);
  });

  it('T7: with no mentionSpace (switch off) "@" opens nothing, reads nothing and the send is today\'s', async () => {
    const onSend = jest.fn();
    const r = await render(wrap(<Composer cohortId="space-1" onSend={onSend} />));
    await type(r, 'hi @Jo');
    expect(r.queryByTestId('space-mention-list')).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend.mock.calls[0]).toEqual(['hi @Jo']);
    expect([...mockStore.keys()].some((k) => k.startsWith('chat_draft_tags@'))).toBe(false);
  });
});
