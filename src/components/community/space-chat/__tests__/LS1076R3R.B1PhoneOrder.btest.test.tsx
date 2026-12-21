/**
 * LS-1076-3-R B1 (review round 3 of COMMUNITY-MENTIONS-M): the box reads the phone's caret against the words and tags
 * of the draw before the keystroke.
 *
 * A phone sends one keystroke as two events back to back: the new words, then its caret. React Native 0.85.3 hands
 * both to the box before it draws again:
 *  - iOS, a multiline field: RCTTextInputComponentView.mm:506-526 sends the change from inside the caret report, then
 *    the caret (RCTBackedTextInputDelegateAdapter.mm:327-335 does the same one layer up). Android: the text watcher
 *    fires, then the selection watcher, in one edit (ReactTextInputTextWatcher.kt, ReactTextSelectionWatcher.kt).
 *  - ReactCommon/react/renderer/core/EventQueueProcessor.cpp:41-111 hands every queued event to JS in one loop.
 *  - Libraries/Renderer/implementations/ReactFabric-prod.js:1244-1256 draws nothing at the end of an event; the draw
 *    is a microtask or an immediate task after the loop (:2075-2077, :2242-2253).
 *
 * So `select` (SpaceChatComposer.tsx:127-133) runs with the `text` and `live` tags of the draw before the keystroke,
 * right after `change` (:118-126) asked for new ones. It snaps the phone's new caret against the old tag places and
 * holds the field to that (:131), which also throws away the caret `change` set for a tag taken whole (:122), and it
 * keeps the caret beside the old words (:132), so the next draw reads the caret as the end of the words (:116).
 *
 * `key` below is one keystroke in the phone's order: both events inside one act, no draw between. The PR's own tests
 * draw between the two (fireEvent twice), which no phone does while typing.
 *
 * Red at 563947a9 (cases 1 to 4): {10,10} held where none or {4,4} is wanted; the send carries "H@Jordaen thanks" and
 * no tag; {10,10} held where {3,3} is wanted; no list row. Case 5 is a guard, green at 563947a9: it pins the main path
 * in the phone's order, so a fix that stops listening to the caret of a keystroke cannot bring the pinned caret back.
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
const shown = (r: Screen): string => {
  const value = field(r).props.value;
  return typeof value === 'string' ? value : textOf(field(r));
};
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
/**
 * Where an iPhone's caret stands after a keystroke that left it at `own`: a caret the box passes is set without a
 * word back (RCTTextInputComponentView.mm:568-598), unless it is past the end of the words.
 */
const iPhoneCaret = (r: Screen, own: number): number => {
  const h = held(r);
  return h && h.end <= shown(r).length ? h.start : own;
};
const pickJordan = async (r: Screen) => {
  await waitFor(() => expect(r.queryAllByTestId('space-mention-row-u-jordan')).toHaveLength(1));
  await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
  await settle();
};
const open = async (onSend: jest.Mock = jest.fn()) => render(
  <QueryClientProvider client={client}>
    <Composer cohortId="space-1" onSend={onSend} mentionSpace={{ spaceName: 'Everyone' }} />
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

describe('LS-1076-3-R B1: one keystroke is the words and then the caret, with no draw between', () => {
  it('1 a letter typed just before a tag does not send the caret into the name', async () => {
    const r = await open();
    await key(r, 'hi @Jo', 6);
    await pickJordan(r);
    expect(shown(r)).toBe('hi @Jordan ');
    await tap(r, 3); // she taps just before the "@"
    await key(r, 'hi t@Jordan ', 4); // and types "t"
    expect(shown(r)).toBe('hi t@Jordan ');
    // The phone's caret is after the "t". The box must hold no caret, or that one; {10,10} is inside the name.
    expect([null, { start: 4, end: 4 }]).toContainEqual(held(r));
  });

  it('2 on an iPhone, "He" typed before a tag that opens the words still sends the tag', async () => {
    const onSend = jest.fn();
    const r = await open(onSend);
    await key(r, '@Jo', 3);
    await pickJordan(r);
    await key(r, '@Jordan thanks', 14);
    await tap(r, 0); // she taps at the very start
    await key(r, 'H@Jordan thanks', 1); // "H"
    const at = iPhoneCaret(r, 1); // 1, unless the box sent the caret somewhere else
    const next = `${shown(r).slice(0, at)}e${shown(r).slice(at)}`;
    await key(r, next, at + 1); // "e", where the iPhone's caret is
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    await settle();
    // The message names Jordan. At 563947a9 the "e" lands in the name: "H@Jordaen thanks" goes out with no tag.
    expect(onSend).toHaveBeenCalledWith('He@Jordan thanks', [{ user_id: 'u-jordan', start: 2, length: 7 }]);
  });

  it('3 a whole tag deleted with words after it leaves the caret where the tag stood', async () => {
    const r = await open();
    await key(r, 'hi @Jo', 6);
    await pickJordan(r);
    await key(r, 'hi @Jordan how are you', 22);
    await tap(r, 10); // she taps at the tag's end
    await key(r, 'hi @Jorda how are you', 9); // one backspace takes the whole tag
    expect(shown(r)).toBe('hi  how are you');
    // The tag stood at 3, and the box sets that caret itself (:122; MENTIONS.caret G2 pins it in the PR's own order).
    // {10,10} is seven places to the right, inside "are".
    expect(held(r)).toEqual({ start: 3, end: 3 });
  });

  it('4 a name typed with words after the caret opens the list', async () => {
    const r = await open();
    await key(r, 'hi  there', 9);
    await tap(r, 3); // she taps between the two spaces
    await key(r, 'hi @ there', 4);
    await key(r, 'hi @J there', 5);
    await key(r, 'hi @Jo there', 6);
    await waitFor(() => expect(r.queryAllByTestId('space-mention-row-u-jordan')).toHaveLength(1));
  });

  it('5 (guard) after a pick, letters typed in the phone\'s order are let go at the first one and send the tag', async () => {
    const onSend = jest.fn();
    const r = await open(onSend);
    await key(r, 'hi @Jo', 6);
    await pickJordan(r);
    expect(held(r)).toEqual({ start: 11, end: 11 }); // the pick's caret, set once
    await key(r, 'hi @Jordan s', 12);
    expect([null, { start: 12, end: 12 }]).toContainEqual(held(r));
    await key(r, 'hi @Jordan se', 13);
    await key(r, 'hi @Jordan see', 14);
    expect(shown(r)).toBe('hi @Jordan see');
    expect([null, { start: 14, end: 14 }]).toContainEqual(held(r));
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    await settle();
    expect(onSend).toHaveBeenCalledWith('hi @Jordan see', [{ user_id: 'u-jordan', start: 3, length: 7 }]);
    expect(held(r)).toBeNull();
  });
});
