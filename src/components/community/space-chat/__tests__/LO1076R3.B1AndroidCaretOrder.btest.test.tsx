/**
 * LO-1076-3-R B1 (review round 3 of COMMUNITY-MENTIONS-M): on Android the caret the box sets lands on the old words.
 *
 * With a tag in the box the field has no `value` (SpaceChatComposer.tsx:189): the words go to the phone as pieces, by
 * state, and a caret the box sets goes by itself as a command with no words (react-native 0.85.3 TextInput.js:200-229,
 * :384-389). Fabric Android runs a frame's view commands before its mount items (MountItemDispatcher.kt:187-206;
 * disableEarlyViewCommandExecution is false), so the caret lands on the words the phone still has, clamped to their
 * length (ReactEditText.kt:441-460), and the phone reports it (:471-480). The composer lets go on that report (:131).
 * The new words then land by state and keep the caret's distance from the end (ReactTextInputManager.kt:201-217): the
 * phone's caret is no longer where the box put it, and the next letters go there.
 *   - A pick mid-message: "hi @Jo|there" becomes "hi @Jordan there"; the caret ends at the end of the message.
 *   - A whole-tag delete with another tag still in the box: the caret ends at the end of the earlier tag.
 * iOS runs the frame's words first and the command after (RCTMountingManager.mm:187-219, both on the main queue in
 * order), and reports neither (RCTTextInputComponentView.mm:338-358, :568-597), so the same steps come out right there.
 *
 * Each case replays one phone's order through the field's props after every render, as TextInput.js does: a command
 * goes when the held `selection` differs from the phone's last caret, or a string `value` from its last words.
 * Red at 563947a9: the two Android cases. The end-of-message pick and both iOS replays pass at 563947a9 and must still
 * pass after the fix.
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
/** What the box draws: its value, or (with tags) the words of its pieces. */
const shown = (r: Screen) => (typeof field(r).props.value === 'string' ? field(r).props.value as string : textOf(field(r)));
const held = (r: Screen): Caret | null => (field(r).props.selection as Caret | null | undefined) ?? null;

/** One command the field sends (TextInput.js:222-229): the words only when `value` is a string, and the held caret. */
type Command = { text?: string; caret: Caret | null };
/**
 * The phone's text field: its words and caret, the last caret it reported (Android reports a caret only when it moved),
 * and what TextInput.js last told it or heard from it (lastNativeText, lastNativeSelection), with the commands queued
 * for its next frame.
 */
type Phone = { os: 'android' | 'ios'; words: string; caret: number; reported: number; last: Caret; lastText: string; queue: Command[] };

/** After each render of the box: TextInput.js:200-229 queues a command when the value or the held caret changed. */
const rendered = (r: Screen, p: Phone) => {
  const v = field(r).props.value;
  const h = held(r);
  const words = typeof v === 'string' && v !== p.lastText;
  const caret = !!h && (h.start !== p.last.start || h.end !== p.last.end);
  if (!words && !caret) return;
  if (typeof v === 'string') p.lastText = v;
  if (h) p.last = { start: h.start, end: h.end };
  p.queue.push({ text: typeof v === 'string' ? v : undefined, caret: h });
};
const report = async (r: Screen, p: Phone, at: number) => {
  p.last = { start: at, end: at };
  await act(async () => {
    fireEvent(r.getByTestId('space-chat-composer-field'), 'selectionChange', { nativeEvent: { selection: { start: at, end: at } } });
  });
  await settle();
  rendered(r, p);
};
/** Words that land from the box keep the caret's distance from the end (Android :201-217, iOS :769-790). */
const land = (p: Phone, next: string) => {
  const fromEnd = p.words.length - p.caret;
  p.words = next;
  return Math.max(0, Math.min(next.length, next.length - fromEnd));
};
/** One frame of the phone, then its reports to the box, until nothing more is sent. */
const frame = async (r: Screen, p: Phone) => {
  for (let n = 0; n < 6; n += 1) {
    const reports: number[] = [];
    const moveTo = (at: number) => {
      p.caret = Math.max(0, Math.min(at, p.words.length)); // clamped to the words it has now
      if (p.os === 'android' && p.caret !== p.reported) { p.reported = p.caret; reports.push(p.caret); }
    };
    const commands = () => {
      for (const c of p.queue.splice(0)) {
        if (c.text !== undefined && c.text !== p.words) moveTo(land(p, c.text));
        if (c.caret) moveTo(c.caret.start);
      }
    };
    const words = () => { const next = shown(r); if (next !== p.words) moveTo(land(p, next)); };
    if (p.os === 'android') { commands(); words(); } else { words(); commands(); }
    if (!reports.length) return;
    for (const at of reports) await report(r, p, at);
  }
};
/** She presses one key at the phone's caret ('\b' deletes): the phone reports the words, then its caret. */
const key = async (r: Screen, p: Phone, k: string) => {
  if (k === '\b') { p.words = p.words.slice(0, p.caret - 1) + p.words.slice(p.caret); p.caret -= 1; }
  else { p.words = p.words.slice(0, p.caret) + k + p.words.slice(p.caret); p.caret += k.length; }
  p.lastText = p.words;
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), p.words); });
  await settle();
  rendered(r, p);
  p.reported = p.caret;
  await report(r, p, p.caret);
  await frame(r, p);
};
const keys = async (r: Screen, p: Phone, s: string) => { for (const k of s) await key(r, p, k); };
/** She taps at `at`. */
const tap = async (r: Screen, p: Phone, at: number) => {
  p.caret = at;
  p.reported = at;
  await report(r, p, at);
  await frame(r, p);
};
/** She picks someone from the @ list (it keeps the keyboard up: SpaceMentionList.tsx:94). */
const pick = async (r: Screen, p: Phone, id: string) => {
  await waitFor(() => expect(r.queryAllByTestId(`space-mention-row-${id}`)).toHaveLength(1));
  await act(async () => { fireEvent.press(r.getByTestId(`space-mention-row-${id}`)); });
  await settle();
  rendered(r, p);
  await frame(r, p);
};
const open = async (os: Phone['os']) => {
  const r = await render(wrap(<Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={SPACE} />));
  await settle();
  const p: Phone = { os, words: '', caret: 0, reported: 0, last: { start: -1, end: -1 }, lastText: '', queue: [] };
  return { r, p };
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

describe('LO-1076-3-R B1: after the box sets a caret, the next letters land where it put the caret, on each phone', () => {
  it('Android: a pick mid-message, then two letters, reads "hi @Jordan xythere"', async () => {
    const { r, p } = await open('android');
    await keys(r, p, 'hi there');
    await tap(r, p, 3);
    await keys(r, p, '@Jo');
    await pick(r, p, 'u-jordan');
    await keys(r, p, 'xy');
    expect(shown(r)).toBe('hi @Jordan xythere');
  });

  it('Android: a whole tag deleted with another tag still in the box, then a letter, reads "@Dana hi x"', async () => {
    const { r, p } = await open('android');
    await keys(r, p, '@Da');
    await pick(r, p, 'u-dana');
    await keys(r, p, 'hi @Jo');
    await pick(r, p, 'u-jordan');
    expect(shown(r)).toBe('@Dana hi @Jordan ');
    await keys(r, p, '\b\b'); // the space, then the whole tag
    expect(shown(r)).toBe('@Dana hi ');
    await keys(r, p, 'x');
    expect(shown(r)).toBe('@Dana hi x');
  });

  it('Android (passes at 563947a9): a pick at the end, then two letters, reads "hi @Jordan xy"', async () => {
    const { r, p } = await open('android');
    await keys(r, p, 'hi @Jo');
    await pick(r, p, 'u-jordan');
    await keys(r, p, 'xy');
    expect(shown(r)).toBe('hi @Jordan xy');
  });

  it('iOS (passes at 563947a9): a pick mid-message, then two letters, reads "hi @Jordan xythere"', async () => {
    const { r, p } = await open('ios');
    await keys(r, p, 'hi there');
    await tap(r, p, 3);
    await keys(r, p, '@Jo');
    await pick(r, p, 'u-jordan');
    await keys(r, p, 'xy');
    expect(shown(r)).toBe('hi @Jordan xythere');
  });

  it('iOS (passes at 563947a9): a whole tag deleted with another tag still in the box, then a letter, reads "@Dana hi x"', async () => {
    const { r, p } = await open('ios');
    await keys(r, p, '@Da');
    await pick(r, p, 'u-dana');
    await keys(r, p, 'hi @Jo');
    await pick(r, p, 'u-jordan');
    await keys(r, p, '\b\b');
    await keys(r, p, 'x');
    expect(shown(r)).toBe('@Dana hi x');
  });
});
