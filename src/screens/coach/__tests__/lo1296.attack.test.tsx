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


import { z } from 'zod/v4';
import { asksInWords } from '../payments/contents/CheckInAsksSheet';
import { CoachQuestions } from '../../client/habits/CoachQuestions';
import { askedCheckIn, DAILY_ASKS } from '../../client/habits/checkInPayload';
import { makeStyles } from '../../client/habits/styles';
import { lightTokens } from '../../../theme/tokens';
import { asksOnCard, assertAsks } from './loServer/asks';
import { CreateContentSchema, CADENCE_PAYLOAD_SCHEMAS } from './loServer/dto';
import { CADENCE_PAYLOAD_SCHEMAS as LIVE } from './loServer/dtoLive';
import { readCard } from './loServer/questions';

type Kinds = keyof typeof CADENCE_PAYLOAD_SCHEMAS;
/** What the server does with what the phone saves: its own schema, its own refusals; what comes back is the row. */
const kept = (body: Record<string, unknown>) => {
  const row = CreateContentSchema.parse(body);
  assertAsks(row, row.cadence_payload);
  return row as unknown as Row;
};
/** The card the server writes from the row, and what the client's page reads from it. */
const clientReads = (row: Row) => {
  const card = readCard({ card_type: 'check_in', ref_id: 'a', snapshot: { title: 'Check-in', note: null, ...asksOnCard(row.cadence_payload) } })!;
  return askedCheckIn({ ask: { id: 'm1', ask: card.ask, own: card.own.map((q) => ({ ...q, value: null })), date: null, sent_at: '2026-12-30T09:00:00Z' } })!;
};
const KINDS = ['words', 'scale', 'yes_no', 'number'];

describe('LO: what is saved is what is asked', () => {
  it('every mix of the four, 0, 1, 2 and 10 own ones, the switch on and off: taken by the server, on the card and on the page, once, in order; the value counts right', () => {
    let mixes = 0;
    for (let bits = 0; bits < 16; bits += 1) for (const n of [0, 1, 2, 10]) for (const when_done of ['send', undefined]) {
      const ask = ALL.filter((_, i) => bits & (1 << i));
      if (!ask.length && !n) continue;
      const own = Array.from({ length: n }, (_, i) => ({ kind: KINDS[i % 4], text: `Question ${i + 1}?` }));
      const check_in = { ask, own, ...(when_done && { when_done }) };
      const row = kept({ asset_type: 'auto_message', asset_id: 'check_in', display_title: null, display_caption: 'x', cadence_kind: 'immediate', cadence_payload: { check_in } });
      const read = clientReads(row);
      expect([read.ask, read.own.map(({ kind, text }) => ({ kind, text }))]).toEqual([ask, own]);
      const words = asksInWords(check_in as never);
      expect(DAILY_ASKS.filter((name) => new RegExp(name === 'note' ? '\\ba line\\b' : `\\b${name}\\b`, 'i').test(words))).toEqual(ask);
      expect(/(\d+) own question(s?)$/.exec(words)?.slice(1) ?? null).toEqual(n ? [String(n), n === 1 ? '' : 's'] : null);
      mixes += 1;
    }
    expect(mixes).toBe(126);
  });

  it('Kim: three own questions and nothing else, from the empty form to the page the client sees; then opened again', async () => {
    const view = await add();
    let taps = 0;
    const t = async (go: () => unknown) => { taps += 1; await go(); };
    await t(() => tap(view, ROW));
    for (const name of FOUR) await t(() => press(view, name));
    const three = [['How was the week?', 'In words', 'words'], ['How hard was it?', '1 to 5', 'scale'], ['Did you sleep enough?', 'Yes or no', 'yes_no']];
    for (const [text, label] of three) {
      await t(() => tap(view, 'check-in-asks-write'));
      await type(view, text);
      if (label !== 'In words') await t(() => press(view, label));
      await t(() => tap(view, 'check-in-question-done'));
    }
    await t(() => done(view));
    expect([taps, says(view), there(view.queryByText(`${ONLY} ${LEFT_OUT}`))]).toEqual([14, 'What it asks, 3 own questions', true]);
    await save(view);
    const row = kept(sent()[0]);
    const read = clientReads(row);
    expect([read.ask, read.own.map(({ kind, text }) => [text, kind])]).toEqual([[], three.map(([text, , kind]) => [text, kind])]);
    await view.unmount();
    const page = await render(<CoachQuestions own={read.own} typed={{}} onChange={() => undefined} insisted={null} sc={lightTokens} styles={makeStyles(lightTokens)} />);
    const texts = parts([page.toJSON()].flat() as unknown as Part[]).filter((p) => p.type === 'Text').map(said);
    expect(texts.filter((words) => three.some(([text]) => text === words))).toEqual(three.map(([text]) => text));
    await page.unmount();

    // As the server keeps it: opened, one question's words changed, saved.
    const again = await edit({ ...checkIn(), ...row, id: 'a' } as Row);
    expect(says(again)).toBe('What it asks, 3 own questions');
    await tap(again, ROW);
    await tap(again, 'check-in-asks-own-1');
    await type(again, 'How heavy was it?');
    await tap(again, 'check-in-question-done');
    await done(again);
    await save(again);
    const now2 = CADENCE_PAYLOAD_SCHEMAS.relative_to_purchase.parse(sent().at(-1)!.cadence_payload) as unknown as { check_in: Asks };
    const had = (row.cadence_payload.check_in as Asks).own;
    expect(now2.check_in.own).toEqual([had[0], { ...had[1], text: 'How heavy was it?' }, had[2]]);
  });

  it.each<[Kinds, Record<string, unknown>]>([
    ['immediate', {}], ['relative_to_purchase', { offset_days: 0, at: '00:00' }], ['fixed_calendar', { release_at: '2027-01-08T17:00:00.000Z', at: '18:30' }], ['on_completion', { depends_on_content_id: 'w' }],
  ])('%s: a saved one opened and saved is the same to the letter, and the server takes it', async (cadence_kind, rest) => {
    const cadence_payload = { ...rest, check_in: { ask: ['sleep'], own: [HARD, PLAN], when_done: 'send' } };
    rows = [checkIn(undefined, { id: 'w', asset_type: 'workout_plan', asset_id: 'w1', cadence_kind: 'immediate', cadence_payload: {}, display_title: 'Legs' }), checkIn(undefined, { cadence_kind, cadence_payload, display_order: 1 })];
    const view = await open();
    await tap(view, 'content-row-edit-a');
    await save(view);
    expect(JSON.parse(JSON.stringify(sent()[0].cadence_payload))).toEqual(cadence_payload);
    expect(CADENCE_PAYLOAD_SCHEMAS[cadence_kind].parse(sent()[0].cadence_payload)).toEqual(cadence_payload);
  });

  it('the server that is live today: an untouched check-in sends no key it does not know; one with picks is refused whole, said, and the picks stand', async () => {
    refusal = () => Object.assign(new Error('refused'), { response: { status: 400, data: { error: 'CONTENT_INVALID', message: 'Unrecognized key: "check_in"' } } });
    const view = await add();
    await press(view, 'Right away');
    await save(view);
    expect(LIVE.immediate.safeParse(sent()[0].cadence_payload).success).toBe(true);
    await tap(view, ROW);
    await press(view, 'Mood');
    await done(view);
    await save(view);
    const now2 = LIVE.immediate.safeParse(sent()[1].cadence_payload);
    expect(now2.success).toBe(false);
    expect(says(view)).toBe('What it asks, Energy, sleep, a line');
    expect(z.object({}).strict().safeParse(sent()[0].cadence_payload).success).toBe(true);
  });
});

describe('LO: a save on its way', () => {
  const hold = () => {
    let answer = () => undefined as void;
    mockSay.mockImplementation(async (method: string, url: string) => {
      if (method !== 'get') { await new Promise<void>((go) => { answer = go; }); return { data: {} }; }
      return { data: url === AT ? { contents: rows } : /daily-meal-plans/.test(url) ? [] : { items: [], next_cursor: null } };
    });
    return () => act(async () => { answer(); });
  };

  it('C1a: while the save is on its way no page opens over the form that is about to close', async () => {
    const view = await edit(checkIn({ ask: ['energy'], own: [HARD] }));
    const answer = hold();
    await save(view);
    await tap(view, ROW);
    const over = there(view.queryByTestId('check-in-asks-done'));
    await answer();
    expect(over).toBe(false);
  });

  it('C1b: after it the next form opens as a form, without the page "What it asks" over it', async () => {
    const view = await edit(checkIn({ ask: ['energy'], own: [HARD] }));
    const answer = hold();
    await save(view);
    await tap(view, ROW);
    await answer();
    await waitFor(() => expect(view.queryByTestId('content-attach-submit')).toBeNull());
    await tap(view, 'content-add-button');
    expect([there(view.queryByTestId('content-attach-submit')), there(view.queryByTestId('check-in-asks-done'))]).toEqual([true, false]);
  });
});

it('N: the four, no own one, switch off, and a key of a newer app: looked at and Done, the key is still there', async () => {
  const view = await asking({ ask: ALL, own: [], later: 1 } as Asks);
  await done(view);
  expect(await askedFor(view)).toEqual({ ask: ALL, own: [], later: 1 });
});

it('N: the same reason a second time is said again to VoiceOver', async () => {
  const { AccessibilityInfo } = jest.requireActual('react-native');
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  const view = await asking();
  for (const name of FOUR) await press(view, name);
  await done(view);
  await done(view);
  expect(say.mock.calls.filter(([words]) => words === NOTHING)).toHaveLength(2);
});
