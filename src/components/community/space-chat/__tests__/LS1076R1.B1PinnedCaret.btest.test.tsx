/**
 * LS-1076-1 B1 (review round 1 of COMMUNITY-MENTIONS-M): the box must not pin the caret.
 *
 * The box puts the caret itself in three places: after a pick (SpaceChatComposer.tsx:140), where a whole tag was
 * deleted (:120) and at a tag's end when the caret lands inside one (:129). Each sets `forced`, and the text field
 * gets it as `selection` on every later render (:187). Nothing ever releases it.
 *
 * React Native's text field treats `selection` as a held value: each time the phone reports a caret that differs from
 * the prop, it sends the prop's caret back (react-native 0.85.3 Libraries/Components/TextInput/TextInput.js:207-229,
 * setTextAndSelection; iOS RCTTextInputComponentView.mm:568-597, Android ReactTextInputManager.kt:170-185). So after
 * a pick the caret returns to just after the tag after every letter she types, and "see you" comes out as "uoy ees".
 *
 * Each case below ends with the phone reporting a new caret. The box must then either hold no caret (no `selection`)
 * or hold the phone's own. Red at 5fbb93c9: the old caret is still held.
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
const PAGE = {
  members: [
    { user_id: 'u-dana', display_name: 'Dana', role: 'coach' },
    { user_id: 'u-jordan', display_name: 'Jordan', role: 'student' },
  ],
  next_cursor: null,
};

let client: QueryClient;
const wrap = (el: React.ReactElement) => <QueryClientProvider client={client}>{el}</QueryClientProvider>;
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
type Screen = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Caret = { start: number; end: number };
const textOf = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const field = (r: Screen) => r.getByTestId('space-chat-composer-field') as unknown as Node;
/** What the box shows: its value, or (with tags) the words of its pieces. */
const shown = (r: Screen) => (typeof field(r).props.value === 'string' ? field(r).props.value : textOf(field(r)));
/** She types: the phone reports the new words, then its caret after them (`at`). */
const type = async (r: Screen, text: string, at: number) => {
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), text); });
  await settle();
  await caretAt(r, at);
};
/** The phone reports its caret (a tap, a typed letter, or its answer to a caret the box set). */
const caretAt = async (r: Screen, at: number) => {
  await act(async () => {
    fireEvent(r.getByTestId('space-chat-composer-field'), 'selectionChange', { nativeEvent: { selection: { start: at, end: at } } });
  });
  await settle();
};
/** The caret the box holds the text field to, or null when it leaves the phone's own caret alone. */
const held = (r: Screen): Caret | null => (field(r).props.selection as Caret | null | undefined) ?? null;
const pickJordan = async (r: Screen) => {
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'hi @Jo'); });
  await settle();
  await caretAt(r, 6);
  await waitFor(() => expect(r.queryAllByTestId('space-mention-row-u-jordan')).toHaveLength(1));
  await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
  await settle();
  expect(shown(r)).toBe('hi @Jordan ');
  await caretAt(r, 11); // the phone's answer: the caret is after "@Jordan ", where the pick put it
};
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

describe('LS-1076-1 B1: the box never holds the caret after the phone has moved it', () => {
  it('after a pick, the next letter she types leaves the caret after that letter', async () => {
    const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={SPACE} />));
    await pickJordan(r);
    await type(r, 'hi @Jordan s', 12);
    expect(shown(r)).toBe('hi @Jordan s');
    expect(held(r) ?? { start: 12, end: 12 }).toEqual({ start: 12, end: 12 });
    await type(r, 'hi @Jordan se', 13);
    expect(held(r) ?? { start: 13, end: 13 }).toEqual({ start: 13, end: 13 });
  });

  it('after a whole tag is deleted, the next letter she types leaves the caret after that letter', async () => {
    const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={SPACE} />));
    await pickJordan(r);
    await type(r, 'hi @Jordan', 10); // the space after the tag goes; the tag stays
    await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'hi @Jorda'); });
    await settle();
    expect(shown(r)).toBe('hi '); // one more backspace: the whole tag goes
    await caretAt(r, 3); // the phone's answer: the caret is where the tag was
    await type(r, 'hi x', 4);
    expect(shown(r)).toBe('hi x');
    expect(held(r) ?? { start: 4, end: 4 }).toEqual({ start: 4, end: 4 });
  });

  it('after a tap inside a tag sent the caret to its end, a tap elsewhere moves the caret there', async () => {
    const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={SPACE} />));
    await pickJordan(r);
    await type(r, 'hi @Jordan see you', 18);
    await caretAt(r, 6); // a tap inside "@Jordan" (units 3 to 10): the box sends the caret to the tag's end
    await caretAt(r, 10); // the phone's answer
    await caretAt(r, 0); // she taps the start of her words
    expect(held(r) ?? { start: 0, end: 0 }).toEqual({ start: 0, end: 0 });
  });
});
