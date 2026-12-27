/**
 * FIX-1076-2 (LS-1076-1 B1, as a class): the box sets the caret itself in three places, after a pick, where a whole
 * tag was deleted and at a tag's end when the phone's caret lands inside one. Each must be asked for once and then let
 * go: when the phone reports its own caret, at Send, and when refused words come back into the box. A caret the box
 * still holds is sent back by the text field after every letter, so the words come out backwards.
 *
 * `held` is the caret the box holds the field to (its `selection`), or null when it leaves the phone's caret alone.
 * The K cases end with the phone having moved on; the G cases pin each caret the box must still set.
 */
import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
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
/** The outbox's rows this test puts there: a refused send is a failed row with the reason "rejected". */
const mockRows: { localId: string; state: string; reason?: string; body: string; reply?: null }[] = [];
jest.mock('../spaceChatOutbox', () => ({
  REJECTED_WORDS: { title: 'Not sent', message: 'Change it and send again.' },
  spaceOutbox: {
    discard: (id: string) => { const i = mockRows.findIndex((r) => r.localId === id); if (i >= 0) mockRows.splice(i, 1); },
    refusalShown: () => false,
  },
  useSpaceOutbox: () => [...mockRows],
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
const shown = (r: Screen) => (typeof field(r).props.value === 'string' ? field(r).props.value : textOf(field(r)));
const held = (r: Screen): Caret | null => (field(r).props.selection as Caret | null | undefined) ?? null;
/** The phone reports its caret, or a range she dragged (a tap, a letter, or its answer to a caret the box set). */
const selectAt = async (r: Screen, start: number, end = start) => {
  await act(async () => {
    fireEvent(r.getByTestId('space-chat-composer-field'), 'selectionChange', { nativeEvent: { selection: { start, end } } });
  });
  await settle();
};
/** The phone reports new words only (iOS says nothing about a caret the box set). */
const words = async (r: Screen, text: string) => {
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), text); });
  await settle();
};
/** She types: the new words, then the phone's caret after them. */
const type = async (r: Screen, text: string, at: number) => {
  await words(r, text);
  await selectAt(r, at);
};
/** "@Jo" is in the words with the phone's caret after it; she picks Jordan from the list. No answer from the phone. */
const pickJordan = async (r: Screen) => {
  await waitFor(() => expect(r.queryAllByTestId('space-mention-row-u-jordan')).toHaveLength(1));
  await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
  await settle();
};
const send = async (r: Screen) => {
  await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
  await settle();
};
const open = async (onSend: jest.Mock = jest.fn()) => {
  const props = { cohortId: 'space-1', onSend, mentionSpace: SPACE };
  const r = await render(wrap(<Composer {...props} />));
  return { r, again: async () => { await act(async () => { await r.rerender(wrap(<Composer {...props} />)); }); await settle(); } };
};
let announce: jest.SpyInstance;
let alert: jest.SpyInstance;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGet.mockReset();
  mockGet.mockImplementation(async () => ({ data: PAGE }));
  mockRows.splice(0, mockRows.length);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  authEvents.emit('logout');
  await settle();
  mockStore.clear();
  announce.mockRestore();
  alert.mockRestore();
});

describe('FIX-1076-2: the box lets go of every caret it sets', () => {
  it('K1 after a pick and the phone\'s answer, a drag over other words is hers', async () => {
    const { r } = await open();
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    await selectAt(r, 11); // the phone's answer
    await selectAt(r, 0, 2); // she drags over "hi"
    expect([null, { start: 0, end: 2 }]).toContainEqual(held(r));
  });

  it('K2 a pick mid-message puts the caret after the tag once, then the next letter lands after it', async () => {
    const { r } = await open();
    await type(r, 'hi there', 8);
    await selectAt(r, 3); // she taps before "there"
    await type(r, 'hi @Jothere', 6);
    await pickJordan(r);
    expect(shown(r)).toBe('hi @Jordan there');
    expect(held(r)).toBeNull(); // FIX-1076-3 (OR-1217-5): the tag draws as a piece, so the phone's caret, kept from the end, is after it
    await selectAt(r, 11); // the phone's answer
    await type(r, 'hi @Jordan xthere', 12);
    expect(shown(r)).toBe('hi @Jordan xthere');
    expect([null, { start: 12, end: 12 }]).toContainEqual(held(r));
  });

  it('K3 after a pick, Send, then a letter: the caret is after that letter', async () => {
    const onSend = jest.fn();
    const { r } = await open(onSend);
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    await selectAt(r, 11);
    await send(r);
    expect(onSend).toHaveBeenCalledTimes(1);
    await type(r, 'o', 1);
    expect([null, { start: 1, end: 1 }]).toContainEqual(held(r));
  });

  it('K4 after a pick the phone never answers (iOS), Send lets go of the caret', async () => {
    const { r } = await open();
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    expect(held(r)).toEqual({ start: 11, end: 11 });
    await send(r);
    expect(shown(r)).toBe('');
    expect(held(r)).toBeNull();
  });

  it('K5 a pick, a refused send, the words back, then a letter: the caret is the phone\'s', async () => {
    const { r, again } = await open();
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    await selectAt(r, 11);
    await send(r);
    mockRows.push({ localId: 'l-1', state: 'failed', reason: 'rejected', body: 'hi @Jordan', reply: null });
    await again();
    expect(shown(r)).toBe('hi @Jordan');
    expect(alert).toHaveBeenCalledTimes(1);
    await type(r, 'hi @Jordan x', 12);
    expect([null, { start: 12, end: 12 }]).toContainEqual(held(r));
  });

  it('K6 a tag taken whole by two backspaces, then refused words back into the empty box: no caret is held', async () => {
    const { r, again } = await open();
    await type(r, '@Jo', 3);
    await pickJordan(r);
    expect(shown(r)).toBe('@Jordan ');
    await type(r, '@Jordan', 7); // the space after the tag goes
    await words(r, '@Jorda'); // one more backspace: the whole tag goes, and the box sets the caret at 0
    expect(shown(r)).toBe('');
    expect(held(r)).toEqual({ start: 0, end: 0 });
    mockRows.push({ localId: 'l-2', state: 'failed', reason: 'rejected', body: 'see you at six', reply: null });
    await again();
    expect(shown(r)).toBe('see you at six');
    expect(held(r)).toBeNull();
  });

  it('G1 a pick puts the caret after the tag and its space', async () => {
    const { r } = await open();
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    expect(shown(r)).toBe('hi @Jordan ');
    expect(held(r)).toEqual({ start: 11, end: 11 });
  });

  it('G2 a backspace at a tag\'s end takes it whole and puts the caret where it was', async () => {
    const { r } = await open();
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    await selectAt(r, 11);
    await type(r, 'hi @Jordan', 10);
    await words(r, 'hi @Jorda');
    expect(shown(r)).toBe('hi ');
    expect(held(r)).toEqual({ start: 3, end: 3 });
  });

  it('G3 a tap inside a tag sends the caret to the tag\'s end', async () => {
    const { r } = await open();
    await type(r, 'hi @Jo', 6);
    await pickJordan(r);
    await selectAt(r, 11);
    await type(r, 'hi @Jordan see you', 18);
    await selectAt(r, 6);
    expect(held(r)).toEqual({ start: 10, end: 10 });
  });

  it('G4 with the switch off the box never sets a caret or listens for one', async () => {
    const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} />));
    await words(r, 'hi @Jo');
    expect(field(r).props.selection).toBeUndefined();
    expect(field(r).props.onSelectionChange).toBeUndefined();
  });
});
