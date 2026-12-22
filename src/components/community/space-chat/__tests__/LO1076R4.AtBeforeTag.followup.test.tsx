/**
 * LO-1076-4 (review round 4, the Opus lens; New, outside the fix, [R44] step 3: a follow-up's failing test, not a
 * B-TEST): an "@" typed, or a pasted word that starts with "@", just before a tag, on each phone, in
 * MENTIONS.keystroke.test.tsx's own phone model (copied below, unchanged). The tag must stay a tag and go with Send,
 * as the class rule says ("every tag in the words goes with Send").
 *
 * Why it fails at fabf5dcc: mentions.ts changed() (:50-57) finds the edit by the longest common start, so an "@"
 * typed at a tag's start reads as typed one place later, inside the tag; editTags (:69-88) then keeps the tag neither
 * before nor after the edit and drops it to plain words (:79-85). The words land where typed; the tag is lost at Send.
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
/** The outbox's rows: a refused send is a failed row with the reason "rejected". */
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
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
type Screen = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; children: (Node | string)[]; parent: Node | null };
type Caret = { start: number; end: number };
const textOf = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const field = (r: Screen) => r.getByTestId('space-chat-composer-field') as unknown as Node;
/** What the box draws: its value, or (with tags) the words of its pieces. */
const shown = (r: Screen): string => {
  const v = field(r).props.value;
  return typeof v === 'string' ? v : textOf(field(r));
};
const held = (r: Screen): Caret | null => (field(r).props.selection as Caret | null | undefined) ?? null;
/** The handler the box gave the field at the last draw (TextInput.js calls that one), or none. */
const handler = (r: Screen, name: 'onChangeText' | 'onSelectionChange') => {
  let n: Node | null = field(r);
  while (n && typeof n.props[name] !== 'function') n = n.parent;
  return n ? (n.props[name] as (arg: unknown) => void) : null;
};

/** The phone's field: its words and selection, what it last reported, and what TextInput.js last knew of it. */
type Phone = { os: 'ios' | 'android'; words: string; sel: Caret; reported: Caret; lastText: string; last: Caret };
type Run = { r: Screen; p: Phone; onSend: jest.Mock; again: () => Promise<void> };
const same = (a: Caret, b: Caret) => a.start === b.start && a.end === b.end;

/** The caret's report as its own act (a tap, or Android telling the box where the caret moved). */
const report = async (run: Run, at: Caret) => {
  run.p.last = { ...at };
  await act(async () => { handler(run.r, 'onSelectionChange')?.({ nativeEvent: { selection: { ...at } } }); });
  await settle();
};
/** One draw reaches the phone, in its own order; Android's reports come back, until nothing more moves. */
const frame = async (run: Run) => {
  const { r, p } = run;
  for (let n = 0; n < 8; n += 1) {
    const v = field(r).props.value;
    const h = held(r);
    const command: { text?: string; caret?: Caret } = {};
    if (typeof v === 'string' && v !== p.lastText) { command.text = v; p.lastText = v; }
    if (h && !same(h, p.last)) { command.caret = { ...h }; p.last = { ...h }; }
    const drawn = typeof v === 'string' ? null : shown(r);
    const moves: Caret[] = [];
    const clamp = (i: number) => Math.max(0, Math.min(i, p.words.length));
    const moved = () => { if (p.os === 'android' && !same(p.sel, p.reported)) { p.reported = { ...p.sel }; moves.push({ ...p.sel }); } };
    const land = (next: string) => {
      if (next === p.words) return;
      const fromEnd = p.words.length - p.sel.end;
      p.words = next;
      const at = clamp(next.length - fromEnd);
      p.sel = { start: at, end: at };
      moved();
    };
    const runCommand = () => {
      if (command.text !== undefined) land(command.text);
      const c = command.caret;
      if (!c) return;
      if (p.os === 'android') p.sel = { start: clamp(c.start), end: clamp(c.end) };
      else if (c.end <= p.words.length) p.sel = { ...c };
      moved();
    };
    if (p.os === 'android') { runCommand(); if (drawn !== null) land(drawn); } else { if (drawn !== null) land(drawn); runCommand(); }
    if (!moves.length) return;
    for (const at of moves) await report(run, at);
  }
};
/** She presses a key over the phone's selection ('\b' deletes): its words, then its caret, in one act. */
const key = async (run: Run, k: string) => {
  const { r, p } = run;
  const { start, end } = p.sel;
  let words: string;
  let at: number;
  if (k === '\b') {
    const from = start === end ? Math.max(0, start - 1) : start;
    words = p.words.slice(0, from) + p.words.slice(end);
    at = from;
  } else {
    words = p.words.slice(0, start) + k + p.words.slice(end);
    at = start + k.length;
  }
  p.words = words;
  p.sel = { start: at, end: at };
  p.reported = { ...p.sel };
  p.lastText = words;
  p.last = { ...p.sel };
  await act(async () => {
    const onWords = handler(r, 'onChangeText');
    const onCaret = handler(r, 'onSelectionChange');
    onWords?.(words);
    onCaret?.({ nativeEvent: { selection: { start: at, end: at } } });
  });
  await settle();
  await frame(run);
};
/** Letters typed one by one; a string in a list goes as one key (a paste, an emoji). */
const type = async (run: Run, keys: string | string[]) => { for (const k of typeof keys === 'string' ? [...keys] : keys) await key(run, k); };
/** She taps (or drags over) a place in her words. */
const tap = async (run: Run, start: number, end = start) => {
  run.p.sel = { start, end };
  run.p.reported = { start, end };
  await report(run, { start, end });
  await frame(run);
};
const pick = async (run: Run, id: string) => {
  await waitFor(() => expect(run.r.queryAllByTestId(`space-mention-row-${id}`)).toHaveLength(1));
  await act(async () => { fireEvent.press(run.r.getByTestId(`space-mention-row-${id}`)); });
  await settle();
  await frame(run);
};
const send = async (run: Run) => {
  await act(async () => { fireEvent.press(run.r.getByTestId('space-chat-composer-send')); });
  await settle();
  await frame(run);
};
/** The server refuses the words she sent: they come back into the empty box. */
const refused = async (run: Run, body: string) => {
  mockRows.push({ localId: 'l-1', state: 'failed', reason: 'rejected', body, reply: null });
  await run.again();
  await frame(run);
};
const open = async (os: Phone['os'], mentions = true): Promise<Run> => {
  const onSend = jest.fn();
  const props = { cohortId: 'space-1', onSend, ...(mentions ? { mentionSpace: SPACE } : {}) };
  const wrap = () => <QueryClientProvider client={client}><Composer {...props} /></QueryClientProvider>;
  const r = await render(wrap());
  await settle();
  const p: Phone = { os, words: '', sel: { start: 0, end: 0 }, reported: { start: 0, end: 0 }, lastText: '', last: { start: -1, end: -1 } };
  return { r, p, onSend, again: async () => { await act(async () => { await r.rerender(wrap()); }); await settle(); } };
};

const JORDAN = (start: number) => ({ user_id: 'u-jordan', start, length: 7 });
const DANA = (start: number) => ({ user_id: 'u-dana', start, length: 5 });
type Row = {
  id: string;
  member: string;
  steps: (run: Run) => Promise<void>;
  words: string;
  sends?: [string, ...unknown[]];
  mentions?: boolean;
};
const ROWS: Row[] = [
  {
    id: 'A1 "@" typed just before a tag mid-message, then a pick: Send carries both tags',
    member: 'mentions.ts changed :50-57, editTags :79-85',
    steps: async (run) => {
      await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'well done'); await tap(run, 3);
      await type(run, '@Da'); await pick(run, 'u-dana'); await send(run);
    },
    words: '',
    sends: ['hi @Dana @Jordan well done', [DANA(3), JORDAN(9)]],
  },
  {
    id: 'A2 "@" typed just before a tag that opens the words, then a pick: Send carries both tags',
    member: 'mentions.ts changed :50-57, editTags :79-85',
    steps: async (run) => {
      await type(run, '@Jo'); await pick(run, 'u-jordan'); await type(run, 'well done'); await tap(run, 0);
      await type(run, '@Da'); await pick(run, 'u-dana'); await send(run);
    },
    words: '',
    sends: ['@Dana @Jordan well done', [DANA(0), JORDAN(6)]],
  },
  {
    id: 'A3 a word that starts with "@" pasted just before a tag: Send carries the tag',
    member: 'mentions.ts changed :50-57, editTags :79-85',
    steps: async (run) => {
      await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'see you'); await tap(run, 3);
      await type(run, ['@home ']); await send(run);
    },
    words: '',
    sends: ['hi @home @Jordan see you', [JORDAN(9)]],
  },
];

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

describe.each(['ios', 'android'] as const)('LO-1076-4: an "@" just before a tag, on %s', (os) => {
  it.each(ROWS.map((row) => [row.id, row] as const))('%s', async (_id, row) => {
    const run = await open(os, row.mentions !== false);
    await row.steps(run);
    expect(run.p.words).toBe(row.words);
    expect(shown(run.r)).toBe(row.words);
    if (row.sends) {
      expect(run.onSend).toHaveBeenCalledTimes(1);
      expect(run.onSend).toHaveBeenCalledWith(...row.sends);
    } else {
      expect(run.onSend).not.toHaveBeenCalled();
    }
  });
});
