/**
 * FIX-1076-3 (LS-1076-3-R B1 and LO-1076-3-R B1 as one class, F1; LS N4): every place the box reads the phone's caret
 * or sets one, driven the way a phone drives it.
 *
 * A keystroke is the phone's new words and then its caret, in one act with no draw between (react-native 0.85.3:
 * RCTTextInputComponentView.mm:506-526, EventQueueProcessor.cpp:41-108), so `select` must read the words and tags the
 * keystroke's change just asked for, never the last draw's. After each draw the phone gets what TextInput.js:200-229
 * sends (the words only when `value` is a string, and a held caret that differs from the phone's last one) and the
 * words the box draws as pieces (by state, with no `value`):
 *  - iOS lands the drawn words first and runs the command after; a caret set from JS is not reported, and one past the
 *    end of the words sets nothing (RCTMountingManager.mm:187-219, RCTTextInputComponentView.mm:568-598).
 *  - Android runs the command first, on the words it still has, clamped to them (MountItemDispatcher.kt:187-206,
 *    ReactEditText.kt:441-460), then lands the drawn words; it reports every caret that moved (:471-480).
 *  - Words that land keep the caret's distance from the end (ReactTextInputManager.kt:201-217, iOS :769-790).
 * Each row runs on both phones and ends with the words on the phone, the words in the box and, where it sends, what
 * Send carries. The member column names the place in SpaceChatComposer.tsx (563947a9 lines) the row reaches.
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
/**
 * The class table. "red" names the phones on which the box at 563947a9 gets the row wrong (the cause in brackets); a
 * guard already holds there and must still hold after the fix.
 */
const ROWS: Row[] = [
  {
    id: 'C1 a letter typed just before a tag lands there (red on both: select snaps against the old tag)',
    member: 'select :127-133, :130-131',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await tap(run, 3); await type(run, 'tx'); },
    words: 'hi tx@Jordan ',
  },
  {
    id: 'C2 "He" typed before a tag that opens the words, then Send, carries the tag (red on both)',
    member: 'select :130-132, Send :146-153',
    steps: async (run) => {
      await type(run, '@Jo'); await pick(run, 'u-jordan'); await type(run, 'thanks'); await tap(run, 0); await type(run, 'He'); await send(run);
    },
    words: '',
    sends: ['He@Jordan thanks', [JORDAN(2)]],
  },
  {
    id: 'C3 a word pasted before a tag, then a letter, lands in order and Send carries the tag (red on both)',
    member: 'select :130-132',
    steps: async (run) => {
      await type(run, '@Jo'); await pick(run, 'u-jordan'); await type(run, 'thanks'); await tap(run, 0); await type(run, ['Hello ', 'x']); await send(run);
    },
    words: '',
    sends: ['Hello x@Jordan thanks', [JORDAN(7)]],
  },
  {
    id: 'C4 an emoji typed just before a tag, then a letter, lands in order (red on both)',
    member: 'select :130-131 (UTF-16 places)',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await tap(run, 3); await type(run, ['\u{1F600}', 'x']); },
    words: 'hi \u{1F600}x@Jordan ',
  },
  {
    id: 'C5 a letter typed over a selected tag replaces it, and the next lands after it (red on both)',
    member: 'select :130-131',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'see you'); await tap(run, 3, 10); await type(run, 'xy'); },
    words: 'hi xy see you',
  },
  {
    id: 'C6 a whole tag deleted with words after it, the only tag, then a letter (red on both: :131 replaces :122\'s caret)',
    member: 'change :122, select :131',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'how are you'); await tap(run, 10); await type(run, '\bx'); },
    words: 'hi x how are you',
  },
  {
    id: 'C7 a whole tag deleted with words after it, another tag left, then a letter (red on Android: a caret with pieces)',
    member: 'change :122, the field :189-191',
    steps: async (run) => {
      await type(run, '@Da'); await pick(run, 'u-dana'); await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'how');
      await tap(run, 16); await type(run, '\bx'); await send(run);
    },
    words: '',
    sends: ['@Dana hi x how', [DANA(0)]],
  },
  {
    id: 'C8 (guard) a whole tag deleted at the end, another tag left, then a letter',
    member: 'change :122, the field :189-191',
    steps: async (run) => { await type(run, '@Da'); await pick(run, 'u-dana'); await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, '\b\bx'); },
    words: '@Dana hi x',
  },
  {
    id: 'C9 "@Jo" typed with words after the caret opens the list, and the pick lands mid-message (red on both)',
    member: 'the list\'s caret :116-117, :132; pick :142',
    steps: async (run) => { await type(run, 'hi  there'); await tap(run, 3); await type(run, '@Jo'); await pick(run, 'u-jordan'); await type(run, 'x'); },
    words: 'hi @Jordan x there',
  },
  {
    id: 'C10 a pick mid-message, then two letters (red on both: the list opens on the wrong letters)',
    member: 'pick :142, the field :189-191',
    steps: async (run) => { await type(run, 'hi there'); await tap(run, 3); await type(run, '@Jo'); await pick(run, 'u-jordan'); await type(run, 'xy'); },
    words: 'hi @Jordan xythere',
  },
  {
    id: 'C11 a pick with letters after the caret in the same word, then a letter (red on Android: the pick\'s caret)',
    member: 'pick :142 (LS N4\'s pick)',
    steps: async (run) => { await type(run, 'hi @Jord there'); await tap(run, 6); await pick(run, 'u-jordan'); await type(run, 'x'); },
    words: 'hi @Jordan xrd there',
  },
  {
    id: 'C12 (guard) a pick at the end, then letters, then Send, carries the tag',
    member: 'pick :142, select :131, Send :151',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'see'); await send(run); },
    words: '',
    sends: ['hi @Jordan see', [JORDAN(3)]],
  },
  {
    id: 'C13 (guard) a pick at the end, Send with no answer from the phone, then a letter',
    member: 'Send :151',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await send(run); await type(run, 'ok'); },
    words: 'ok',
    sends: ['hi @Jordan', [JORDAN(3)]],
  },
  {
    id: 'C14 (guard) a pick, Send, the words refused back into the box, then a letter at their end',
    member: 'refused words :157-165 (:160)',
    steps: async (run) => {
      await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await send(run); await refused(run, 'hi @Jordan'); await type(run, 'x');
    },
    words: 'hi @Jordanx',
    sends: ['hi @Jordan', [JORDAN(3)]],
  },
  {
    id: 'C15 (guard) a tap inside a tag goes to its end, and the next letter lands there',
    member: 'select :130-131 (G3\'s snap)',
    steps: async (run) => { await type(run, 'hi @Jo'); await pick(run, 'u-jordan'); await type(run, 'see'); await tap(run, 6); await type(run, 'x'); },
    words: 'hi @Jordanx see',
  },
  {
    id: 'C16 (guard) with the switch off, letters land in order and Send carries one argument',
    member: 'the field :189-191 without mentionSpace',
    mentions: false,
    steps: async (run) => {
      await type(run, 'hi @Jo there'); await tap(run, 0); await type(run, 'x');
      expect(field(run.r).props.selection).toBeUndefined();
      expect(field(run.r).props.onSelectionChange).toBeUndefined();
      await send(run);
    },
    words: '',
    sends: ['xhi @Jo there'],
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

describe.each(['ios', 'android'] as const)('FIX-1076-3: one keystroke is the words then the caret, on %s', (os) => {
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
