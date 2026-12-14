/**
 * LS-1076-3 B1 (review round 3 of COMMUNITY-MENTIONS-M): the box reads the caret against the words and tags of the
 * draw before the keystroke.
 *
 * A phone sends one keystroke as two events back to back: the new words, then its caret. React Native 0.85.3 hands
 * both to the box before it draws again:
 *  - iOS, a multiline field: RCTTextInputComponentView.mm textInputDidChangeSelection calls textInputDidChange first,
 *    then sends the caret, in the same call. Android: the text watcher fires, then the selection watcher, in one edit.
 *  - ReactCommon/react/renderer/core/EventQueueProcessor.cpp flushEvents hands every queued event to JS in one loop.
 *  - Libraries/Renderer/implementations/ReactFabric-prod.js: an event's updates are drawn in a microtask after that
 *    loop (scheduleImmediateRootScheduleTask); batchedUpdates flushes only legacy roots.
 *
 * So `select` (SpaceChatComposer.tsx:127-133) runs with the `text` and `live` tags of the draw before the keystroke,
 * right after `change` (:118-126) asked for new ones. It snaps the phone's new caret against the old tag places and
 * holds the field to that (:131), and it keeps the caret beside the old words (:132), so the next draw reads the
 * caret as the end of the message (:116).
 *
 * `key` below is one keystroke in the phone's order: both events inside one act, no draw between. Every other test
 * in the PR draws between the two (fireEvent twice), which no phone does while typing.
 * Red at 563947a9: {10,10} held where {4,4} is wanted; {10,10} for {3,3}; no list row.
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
  spaceOutbox: { discard: () => undefined, refusalShown: () => false },
  useSpaceOutbox: () => [],
}));
jest.mock('../../../messaging/ReplyComposer', () => ({ ReplyComposer: () => null }));

import { authEvents } from '../../../../utils/authEvents';
import SpaceChatComposer from '../SpaceChatComposer';

const Composer = SpaceChatComposer as unknown as React.ComponentType<Record<string, unknown>>;
const PAGE = {
  members: [
    { user_id: 'u-dana', display_name: 'Dana', role: 'coach' },
    { user_id: 'u-jordan', display_name: 'Jordan', role: 'student' },
  ],
  next_cursor: null,
};

let client: QueryClient;
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
type Screen = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; children: (Node | string)[]; parent: Node | null };
type Caret = { start: number; end: number };
const textOf = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const field = (r: Screen) => r.getByTestId('space-chat-composer-field') as unknown as Node;
const shown = (r: Screen) => (typeof field(r).props.value === 'string' ? field(r).props.value : textOf(field(r)));
const held = (r: Screen): Caret | null => (field(r).props.selection as Caret | null | undefined) ?? null;
/** The handler the box gave the text field, as it stands at the last draw. */
const handler = (r: Screen, name: 'onChangeText' | 'onSelectionChange') => {
  let n: Node | null = field(r);
  while (n && typeof n.props[name] !== 'function') n = n.parent;
  if (!n) throw new Error(`the field has no ${name}`);
  return n.props[name] as (arg: unknown) => void;
};
/** One keystroke as a phone sends it: the new words, then its caret, both before the next draw. */
const key = async (r: Screen, text: string, at: number) => {
  await act(async () => {
    const words = handler(r, 'onChangeText');
    const caret = handler(r, 'onSelectionChange');
    words(text);
    caret({ nativeEvent: { selection: { start: at, end: at } } });
  });
  await settle();
};
/** A tap: the phone reports a caret alone. */
const tap = async (r: Screen, at: number) => {
  await act(async () => {
    fireEvent(r.getByTestId('space-chat-composer-field'), 'selectionChange', { nativeEvent: { selection: { start: at, end: at } } });
  });
  await settle();
};
const pickJordan = async (r: Screen) => {
  await waitFor(() => expect(r.queryAllByTestId('space-mention-row-u-jordan')).toHaveLength(1));
  await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
  await settle();
};
const open = async () => render(
  <QueryClientProvider client={client}>
    <Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={{ spaceName: 'Everyone' }} />
  </QueryClientProvider>,
);
let announce: jest.SpyInstance;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGet.mockReset();
  mockGet.mockImplementation(async () => ({ data: PAGE }));
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => {
  authEvents.emit('logout');
  await settle();
  mockStore.clear();
  announce.mockRestore();
});

describe('LS-1076-3 B1: one keystroke is the words and then the caret, with no draw between', () => {
  it('a letter typed just before a tag leaves the caret after that letter', async () => {
    const r = await open();
    await key(r, 'hi @Jo', 6);
    await pickJordan(r);
    expect(shown(r)).toBe('hi @Jordan ');
    await tap(r, 3); // she taps just before the "@"
    await key(r, 'hi t@Jordan ', 4); // and types "t"
    expect(shown(r)).toBe('hi t@Jordan ');
    // The phone's caret is after the "t". The box must hold no caret, or that one; {10,10} is inside the tag.
    expect([null, { start: 4, end: 4 }]).toContainEqual(held(r));
  });

  it('a whole tag deleted with words after it leaves the caret where the tag was', async () => {
    const r = await open();
    await key(r, 'hi @Jo', 6);
    await pickJordan(r);
    await key(r, 'hi @Jordan how are you', 22);
    await tap(r, 10); // she taps at the tag's end
    await key(r, 'hi @Jorda how are you', 9); // one backspace takes the whole tag
    expect(shown(r)).toBe('hi  how are you');
    // The tag stood at 3. The box must hold no caret, or {3,3}; {10,10} is seven places to the right, inside "are".
    expect([null, { start: 3, end: 3 }]).toContainEqual(held(r));
  });

  it('a name typed with words after the caret opens the list', async () => {
    const r = await open();
    await key(r, 'hi  there', 9);
    await tap(r, 3); // she taps between the two spaces
    await key(r, 'hi @ there', 4);
    await key(r, 'hi @J there', 5);
    await key(r, 'hi @Jo there', 6);
    await waitFor(() => expect(r.queryAllByTestId('space-mention-row-u-jordan')).toHaveLength(1));
  });
});
