/**
 * CHECKIN-ASKS-M: the real page, its form and the two pages over it; only the server and the signs are stood in, and what a
 * phone does with the room is asked of its own layout engine. A case carries its point of the order; a to d: growth-project-backend#1435.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Keyboard, Platform, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, radius } from '../../../theme/tokens';

jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size, ...rest }: { name: string; size: number }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').View, { ...rest, testID: `sign-${name}`, style: { width: size, height: size } }) }));
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const R = jest.requireActual('react');
  return { __esModule: true, default: (props: { visible?: boolean; children?: unknown }) => (props.visible === false ? null : R.createElement('Modal', props, props.children)) };
});
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
const mockSay = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown) => mockSay(method, url, body);
  return { __esModule: true, coachApi: { getClients: async () => ({ data: [] }) }, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

jest.setTimeout(120000);
const AT = '/v1/coach/packages/pkg1/contents';
type Own = { id?: string; kind: string; text: string };
type Asks = { ask: string[]; own: Own[]; when_done?: 'send' };
type Row = Record<string, unknown> & { cadence_payload: Record<string, unknown> };
const ALL = ['mood', 'energy', 'sleep', 'note'];
const FOUR = ['Mood', 'Energy', 'Sleep', 'A line for you'];
const HARD: Own = { id: 'aaaaaaa1', kind: 'words', text: 'What was the hardest part?' };
const PLAN: Own = { id: 'aaaaaaa2', kind: 'scale', text: 'How closely did you follow the plan?' };
const many = (n: number, text = (i: number) => `Question ${i + 1}?`): Own[] => Array.from({ length: n }, (_, i) => ({ id: `bbbbbbb${i}`, kind: 'words', text: text(i) }));
const checkIn = (check_in?: Asks, over: Partial<Row> = {}): Row => ({
  id: 'a', package_id: 'pkg1', asset_type: 'auto_message', asset_id: 'check_in', asset_revision_id: null, display_order: 0, cadence_kind: 'relative_to_purchase',
  display_title: null, display_caption: 'How did it go?', created_at: 'a', updated_at: 'b', removed_at: null, cadence_payload: { offset_days: 6, at: '09:00', ...(check_in && { check_in }) }, ...over,
});
const ONLY = 'Your client gets these words with a Check in button.';
const LEFT_OUT = 'It is not sent on a day the client has already checked in.';
const NOTHING = 'Pick at least one question, or write your own.';
const LINE = 'A question is one line of 1 to 200 letters.';
const TWICE = 'Each thing can be asked once.';
const cannot = (word: string) => `${word} cannot be filled in inside a question. Take the brackets out.`;

let rows: Row[];
let refusal: (() => Error) | null;
let now: number;
let size: { width: number; height: number; fontScale: number };
let client: QueryClient;
let alert: jest.SpyInstance;
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const phone = (width: number, height: number, fontScale = 1) => { size = { width, height, fontScale }; Dimensions.set({ window: { ...size, scale: 3 } }); };
const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
beforeEach(() => {
  [rows, refusal, now] = [[], null, new Date(2026, 11, 30, 12).getTime()];
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => {
    if (method !== 'get' && refusal) throw refusal();
    if (method !== 'get') return { data: {} };
    return { data: url === AT ? { contents: rows } : /daily-meal-plans/.test(url) ? [] : { items: [], next_cursor: null } }; // the form opens on a kind that reads its library
  });
  as('ios');
  phone(390, 844);
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); as(realOS); Dimensions.set({ window: realWindow }); });

async function open(): Promise<RenderResult> {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: size.width, height: size.height }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength, 12 weeks' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.queryByTestId('content-loading')).toBeNull());
  return view;
}
/** A tap like a person's: a second after the last one. `quick` is the second of two quick ones. */
const quick = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id));
const tap = (view: RenderResult, id: string) => { now += 1000; return quick(view, id); };
const press = (view: RenderResult, name: string) => { now += 1000; return fireEvent.press(view.getAllByLabelText(name).filter((one) => one.props.accessibilityRole).at(-1)!); };
const close = (view: RenderResult) => press(view, 'Cancel');
const add = async (kind = 'Check-in') => { const view = await open(); await tap(view, 'content-add-button'); await press(view, kind); await fireEvent.changeText(view.getByTestId('content-attach-message'), 'How did it go?'); return view; };
const edit = async (row: Row) => { rows = [row]; const view = await open(); await tap(view, 'content-row-edit-a'); return view; };
const ROW = 'content-attach-asks';
const there = (one: unknown) => Boolean(one); // an element inside a failing toEqual takes the whole run down
/** The page "What it asks" of a saved check-in, or of a new one. */
const asking = async (check_in?: Asks) => { const view = check_in ? await edit(checkIn(check_in)) : await add(); await tap(view, ROW); return view; };
const says = (view: RenderResult) => view.getByTestId(ROW).props.accessibilityLabel as string;
const done = (view: RenderResult) => tap(view, 'check-in-asks-done');
const save = (view: RenderResult) => tap(view, 'content-attach-submit');
const sent = () => mockSay.mock.calls.filter(([method]) => method !== 'get').map(([, , body]) => body as Row);
const askedFor = async (view: RenderResult) => { await save(view); return sent().at(-1)!.cadence_payload.check_in as Asks | undefined; };
const on = (view: RenderResult) => FOUR.filter((name) => view.getByRole('checkbox', { name }).props.accessibilityState.checked);
const BOX = 'check-in-question-text';
const type = (view: RenderResult, words: string) => fireEvent.changeText(view.getByTestId(BOX), words);
const write = async (view: RenderResult, words: string, kind?: string) => {
  await tap(view, 'check-in-asks-write');
  await type(view, words);
  if (kind) await press(view, kind);
  await tap(view, 'check-in-question-done');
};
const kindOf = (view: RenderResult) => ['In words', '1 to 5', 'Yes or no', 'A number'].filter((name) => view.getByRole('button', { name }).props.accessibilityState.selected);

const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const parts = (tree: (Part | string)[]): Part[] => tree.flatMap((p) => (typeof p === 'string' ? [] : [p, ...parts(p.children ?? [])]));
/** The sheet that holds this part: the uppermost of those that do. */
const sheetOf = (view: RenderResult, id: string) => parts([view.toJSON()].flat() as unknown as Part[]).filter((p) => p.type === 'Modal' && parts([p]).some((q) => q.props.testID === id)).at(-1)!.children as Part[];
const at = (all: Placed[], id: string) => all.find((a) => a.part.props.testID === id)!;
const end = (p: Placed) => p.y + p.height;
const style = (p: Part) => (StyleSheet.flatten(p.props.style as never) ?? {}) as Record<string, unknown>;
const cut = (t: Placed) => said(t.part).split(/\s/).filter((word) => word && onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [
  { ...t.part, props: { ...t.part.props, numberOfLines: undefined, style: { ...style(t.part), flex: undefined } }, children: [word] }] }], { ...size, width: 5000 })[2].width > t.width + 0.5);
const wrongOf = (all: Placed[]) => [
  ...all.filter((a) => a.part.type === 'Text').flatMap((t) => cut(t).map((word) => `"${word}" is broken by letters`)),
  ...all.filter((a) => a.part.type === 'Text' && a.x + a.width > size.width + 0.5).map((t) => `"${said(t.part)}" runs off the page`),
  ...all.filter((a) => /^(button|checkbox)$/.test(String(a.part.props.accessibilityRole)) && (a.height < 43.5 || a.width < 43.5)).map((a) => `${a.part.props.accessibilityLabel} is smaller than 44`),
];


// ---- LS round 1: attacks ----
import { z } from 'zod';
import { askedCheckIn } from '../../client/habits/checkInPayload';

/** The server's rule, growth-project-backend main, src/packages/check-in-asks.ts and message-words.ts, letter by letter; ids are counted. */
const DAILY = ['mood', 'energy', 'sleep', 'note'] as const;
const NOT_ONE = /[\p{Cc}\p{Cs}\u2028\u2029]/u;
const none2 = (all: readonly unknown[]) => new Set(all).size === all.length;
let given = 0;
const Question = z.object({ id: z.string().regex(/^[A-Za-z0-9]{8}$/).optional(), kind: z.enum(['words', 'scale', 'yes_no', 'number']), text: z.string().trim().min(1, LINE).max(200, LINE).refine((t) => !NOT_ONE.test(t), LINE) }).strict();
const Server = z.object({
  ask: z.array(z.enum(DAILY)).refine(none2, TWICE).transform((ask) => DAILY.filter((n) => ask.includes(n))),
  own: z.array(Question).max(10).refine((own) => none2(own.flatMap(({ id }) => id ?? [])), 'Two questions have the same id.').transform((own) => own.map(({ id = `new${String(given++).padStart(5, '0')}`, kind, text }) => ({ id, kind, text }))),
  when_done: z.literal('send').optional(),
}).strict().optional();
const BR = /(?<!\{)\{+([^{}]*)\}+|\[([^[\]{}]*)\]/g;
const FN = new Set(['firstname', 'name', 'clientname', 'clientfirstname']);
const bare = (w = '') => w.replace(/[\s_-]/g, '').toLowerCase();
const refused = (text: string) => [...text.matchAll(BR)].some(([, c, q]) => FN.has(bare(c ?? q)) || (c !== undefined && Boolean(bare(c))));
/** What a client is asked by the card that the server writes from what was saved, read by the client's own page. */
const asked = (check_in: unknown) => {
  const kept = Server.parse(check_in);
  if (kept) { if (!kept.ask.length && !kept.own.length) throw new Error('asks nothing'); if (kept.own.some((q) => refused(q.text))) throw new Error('word in brackets'); }
  const card = kept ? { ask: kept.ask, own: kept.own } : { ask: [...DAILY], own: [] };
  const page = askedCheckIn({ ask: { id: 'm1', piece: 'a', sent_at: '2026-12-30T12:00:00Z', date: null, ask: card.ask, own: card.own.map((q) => ({ ...q, value: null })) } })!;
  return { ask: page.ask, own: page.own.map(({ kind, text }) => ({ kind, text })), ids: page.own.map(({ id }) => id), anyway: kept?.when_done === 'send' };
};
const LABEL: Record<string, string> = { mood: 'Mood', energy: 'Energy', sleep: 'Sleep', note: 'A line for you' };
const WAYS: Record<string, string> = { words: 'In words', scale: '1 to 5', yes_no: 'Yes or no', number: 'A number' };
const onPage = (view: RenderResult) => {
  const own: { kind: string; text: string }[] = [];
  for (let i = 0; view.queryByTestId(`check-in-asks-own-${i}`); i += 1) {
    const words = view.getByTestId(`check-in-asks-own-${i}`).props.accessibilityLabel as string;
    const cutAt = words.lastIndexOf(', ');
    own.push({ text: words.slice(0, cutAt), kind: Object.keys(WAYS).find((k) => WAYS[k] === words.slice(cutAt + 2))! });
  }
  return { ask: DAILY.filter((n) => on(view).includes(LABEL[n])) as string[], own, anyway: view.getByTestId('check-in-asks-anyway').props.value as boolean };
};
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

describe('LS: what the page showed is what the client is asked', () => {
  it.each(Array.from({ length: 14 }, (_, i) => i + 1))('a random walk through both pages, number %i', async (seed) => {
    const dice = rng(seed * 7919);
    const pick = <T,>(all: readonly T[]) => all[Math.floor(dice() * all.length)];
    const start = seed % 3 === 0 ? undefined : { ask: DAILY.filter(() => dice() < 0.5) as string[], own: many(Math.floor(dice() * 9)).map((q) => ({ ...q, kind: pick(Object.keys(WAYS)) })), ...(dice() < 0.5 && { when_done: 'send' as const }) };
    if (start && !start.ask.length && !start.own.length) start.ask = ['sleep'];
    let truth = start ? { ask: start.ask, own: start.own.map(({ kind, text }) => ({ kind, text })), anyway: start.when_done === 'send' } : { ask: [...DAILY] as string[], own: [] as { kind: string; text: string }[], anyway: false };
    const view = start ? await edit(checkIn(start)) : await add();
    let n = 0;
    for (let visit = 0; visit < 3; visit += 1) {
      await tap(view, ROW);
      expect(onPage(view)).toEqual(truth);
      const mine = { ask: [...truth.ask], own: [...truth.own], anyway: truth.anyway };
      for (let step = 0; step < 7; step += 1) {
        const dies = dice();
        if (dies < 0.3) {
          const what = pick(DAILY);
          await press(view, LABEL[what]);
          mine.ask = DAILY.filter((one) => (one === what ? !mine.ask.includes(one) : mine.ask.includes(one)));
        } else if (dies < 0.4) {
          mine.anyway = !mine.anyway;
          await fireEvent(view.getByTestId('check-in-asks-anyway'), 'valueChange', mine.anyway);
        } else if (dies < 0.7 && mine.own.length < 10) {
          const q = { kind: pick(Object.keys(WAYS)), text: `Asked ${seed}.${n += 1}, how, and why?` };
          await tap(view, 'check-in-asks-write');
          await type(view, q.text);
          await press(view, WAYS[q.kind]);
          const leaves = dice() < 0.25;
          await (leaves ? close(view) : tap(view, 'check-in-question-done'));
          if (!leaves) mine.own.push(q);
        } else if (mine.own.length) {
          const at = Math.floor(dice() * mine.own.length);
          await tap(view, `check-in-asks-own-${at}`);
          const what = dice();
          if (what < 0.35) { await tap(view, 'check-in-question-remove'); mine.own.splice(at, 1); }
          else {
            const q = what < 0.7 ? { ...mine.own[at], text: `Changed ${seed}.${n += 1}` } : { ...mine.own[at], kind: pick(Object.keys(WAYS)) };
            await type(view, q.text);
            await press(view, WAYS[q.kind]);
            await tap(view, 'check-in-question-done');
            mine.own[at] = q;
          }
        }
        expect(onPage(view)).toEqual(mine);
      }
      if (dice() < 0.3) { await close(view); continue; }
      if (!mine.ask.length && !mine.own.length) { await done(view); expect(view.getByText(NOTHING)).toBeTruthy(); await close(view); continue; }
      await done(view);
      truth = mine;
      expect(there(view.queryByText(ONLY))).toBe(truth.anyway);
    }
    const saved = await askedFor(view);
    const { ids, ...client } = asked(saved);
    expect(client).toEqual(truth);
    expect(new Set(ids).size).toBe(ids.length);
    // An id of a question that kept its words and its kind is still the one it had.
    for (const q of start?.own ?? []) { const same = saved?.own.find((o) => o.text === q.text && o.kind === q.kind); if (same?.id) expect(same.id).toBe(q.id); }
  });

  it('the phone refuses what the server refuses, and nothing else', async () => {
    const texts = ['How was it?', '{ }', '{}', '[]', '[name]', '[ First-Name ]', '[client name]', '[week 3]', '{{{a}}}', '{a', 'a}', '{ first_name }', '[{name}]', '{[name]}', '((name))', '{\u00a0}', 'x\ty', '\u0007 bell', 'a\u200bb', '\ufeff', '\u00a0 \u00a0', '\ud83d\ude42', '\ude42', 'x'.repeat(200), ` ${'x'.repeat(200)} `, 'x'.repeat(202), '0', '{0}', '[NAME]?', 'a [b] {c} d', '{-_-}', '\u2028', 'na\u00efve?'];
    const view = await asking();
    const wrong: unknown[] = [];
    for (const typed of texts) {
      await write(view, typed);
      const took = view.queryByTestId(BOX) === null;
      const kept = took ? (view.getByTestId('check-in-asks-own-0').props.accessibilityLabel as string).replace(/, In words$/, '') : typed.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim();
      const server = Question.safeParse({ kind: 'words', text: kept }).success && !refused(kept);
      if (took !== server) wrong.push([typed, { phone: took, server }]);
      if (took) { await tap(view, 'check-in-asks-own-0'); await tap(view, 'check-in-question-remove'); } else await close(view);
    }
    expect(wrong).toEqual([]);
  });
});

describe('LS: a saved check-in is not changed by being looked at', () => {
  const own = [HARD, PLAN];
  it.each<[string, Partial<Row>]>([
    ['Right away', { cadence_kind: 'immediate', cadence_payload: { check_in: { ask: [], own } } }],
    ['On a day', { cadence_payload: { offset_days: 0, at: '00:00', check_in: { ask: ['note'], own, when_done: 'send' } } }],
    ['On a date', { cadence_kind: 'fixed_calendar', cadence_payload: { release_at: '2027-01-04T17:00:00.000Z', at: '23:59', check_in: { ask: ALL, own: [], when_done: 'send' } } }],
    ['nothing picked', { cadence_payload: { offset_days: 6, at: '09:00' } }],
  ])('%s: opened, both pages looked at, Done, saved', async (_time, over) => {
    const row = checkIn(undefined, over);
    const view = await edit(row);
    await tap(view, ROW);
    if (view.queryByTestId('check-in-asks-own-0')) { await tap(view, 'check-in-asks-own-0'); await tap(view, 'check-in-question-done'); }
    await done(view);
    await save(view);
    expect(sent()[0]).toMatchObject({ cadence_kind: row.cadence_kind });
    expect(sent()[0].cadence_payload).toEqual(row.cadence_payload);
  });

  it('X1 the way of answering changed and changed back: the same question, the same id', async () => {
    const view = await asking({ ask: ['energy'], own });
    await tap(view, 'check-in-asks-own-1'); await press(view, 'A number'); await tap(view, 'check-in-question-done');
    await tap(view, 'check-in-asks-own-1'); await press(view, '1 to 5'); await tap(view, 'check-in-question-done');
    await done(view);
    expect(await askedFor(view)).toEqual({ ask: ['energy'], own });
  });

  it('X2 a key of a newer app stays while the four are on, too', async () => {
    const view = await asking({ ask: ALL, own: [], later: 1 } as Asks);
    await done(view);
    expect(await askedFor(view)).toEqual({ ask: ALL, own: [], later: 1 });
  });
});

describe('LS: a save under way, and a server without the questions', () => {
  it('X3 Save, then "What it asks" before the answer: the next piece opens without that page over it', async () => {
    rows = [{ ...checkIn(), id: 'p', asset_type: 'pdf', asset_id: 'm1', display_title: 'House rules', cadence_kind: 'immediate', cadence_payload: {} }];
    const view = await add();
    let answer: () => void = () => undefined;
    const usual = mockSay.getMockImplementation()!;
    mockSay.mockImplementation((method: string, url: string) => (method === 'post' ? new Promise((r) => { answer = () => r({ data: {} }); }) : usual(method, url)));
    await act(async () => { now += 1000; void fireEvent.press(view.getByTestId('content-attach-submit')); });
    await tap(view, ROW);
    const opened = there(view.queryByTestId('check-in-asks-done'));
    await act(async () => { answer(); });
    await waitFor(() => expect(view.queryByTestId('content-attach-form')).toBeNull());
    await waitFor(() => expect(view.queryByTestId('content-loading')).toBeNull());
    await tap(view, 'content-row-edit-p');
    expect({ opened, pageOverTheNextPiece: there(view.queryByTestId('check-in-asks-done')) }).toEqual({ opened, pageOverTheNextPiece: false });
  });

  it('the live server, which does not know check_in: untouched it is not named; picked it is refused whole, said, and the picks stand', async () => {
    const view = await add();
    for (const time of ['Right away', 'On a day']) { await press(view, time); }
    await press(view, 'Right away');
    await tap(view, ROW); await done(view);
    refusal = () => Object.assign(new Error('refused'), { response: { status: 400, data: { error: 'CONTENT_INVALID', message: "Unrecognized key(s) in object: 'check_in'" } } });
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({});
    await tap(view, ROW); await press(view, 'Mood'); await write(view, 'Kept?'); await done(view);
    await save(view);
    await waitFor(() => expect(alert).toHaveBeenLastCalledWith('Could not add content', "Unrecognized key(s) in object: 'check_in'"));
    expect([says(view), view.getByTestId('content-attach-message').props.value]).toEqual(['What it asks, Energy, sleep, a line and 1 own question', 'How did it go?']);
    refusal = null;
    await save(view);
    expect(sent().at(-1)!.cadence_payload).toEqual({ check_in: { ask: ['energy', 'sleep', 'note'], own: [{ kind: 'words', text: 'Kept?' }] } });
  });

  it('X4 "Remove this question" tapped twice, quickly: the switch that came up under the finger does not turn', async () => {
    const view = await asking({ ask: ['energy'], own: [HARD] });
    await tap(view, 'check-in-asks-own-0'); await tap(view, 'check-in-question-remove');
    await fireEvent(view.getByTestId('check-in-asks-anyway'), 'valueChange', true);
    expect(view.getByTestId('check-in-asks-anyway').props.value).toBe(false);
  });
});

describe('LS: the smallest phone', () => {
  it.each([[320, 568, 1], [320, 568, 1.3], [320, 568, 2], [360, 640, 2], [375, 667, 2], [390, 844, 2]])('%i by %i, text at %f: the reason and Done are in sight, and what scrolls keeps room', async (width, height, fontScale) => {
    phone(width, height, fontScale);
    const view = await asking();
    for (const name of FOUR) await press(view, name);
    await done(view);
    const room = height - (height > 800 ? 57 : 30);
    const all = onPhone(sheetOf(view, 'check-in-asks-done'), { ...size, height: room });
    const [reason, button, area] = [all.find((p) => p.part.type === 'Text' && said(p.part) === NOTHING)!, at(all, 'check-in-asks-done'), at(all, 'check-in-asks-scroll')];
    expect({ reason: reason.y >= end(area) - 0.5 && end(reason) <= button.y, button: end(button) <= room, room: area.height >= 100 }).toEqual({ reason: true, button: true, room: true });
  });
});
