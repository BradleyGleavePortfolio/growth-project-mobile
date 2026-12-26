/**
 * CHECKIN-ASKS-M: the coach decides what a check-in of a package asks, and writes own questions. The real page, its form and
 * the two pages over it; only the server and the signs are stood in, and what a phone does with the room is asked of its own
 * layout engine (phoneScreen.ts). Each case carries the number of its point in the order; a to d are those of the server's
 * review (growth-project-backend#1435).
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

describe('the row in the form', () => {
  it.each<[string, Asks | undefined]>([
    ['Mood, energy, sleep, a line', undefined],
    ['Energy and 2 own questions', { ask: ['energy'], own: [HARD, PLAN] }],
    ['Energy, a line and 1 own question', { ask: ['energy', 'note'], own: [HARD] }],
    ['3 own questions', { ask: [], own: many(3) }],
    ['1 own question', { ask: [], own: [HARD] }],
    ['A line', { ask: ['note'], own: [] }],
  ])('1: says "%s"', async (words, asks) => {
    const view = await edit(checkIn(asks));
    expect(says(view)).toBe(`What it asks, ${words}`);
    expect(view.getByText(words).props.children).toBe(words.replace('a line', 'a\u00a0line').replace('A line', 'A\u00a0line').replace(' own', '\u00a0own')); // no line ends inside a pair
  });

  it('1: stands under the hour, for every time, Right away too, and not for a message', async () => {
    const view = await add();
    const laid = onPhone(sheetOf(view, ROW), { ...size, height: 3000 });
    expect(Math.round(at(laid, ROW).y - end(at(laid, 'content-attach-time')))).toBeLessThanOrEqual(1);
    for (const time of ['Right away', 'On a date', 'On a day']) {
      await press(view, time);
      expect([time, says(view)]).toEqual([time, 'What it asks, Mood, energy, sleep, a line']);
    }
    await press(view, 'Message');
    expect(view.queryByTestId(ROW)).toBeNull();
  });
});

describe('what it asks', () => {
  it('2: a page of its own with the four of the daily check-in, all on; a tap turns one off and on', async () => {
    const view = await asking();
    expect(view.getByRole('header', { name: 'What it asks' })).toBeTruthy();
    expect(view.getByText('From the daily check-in')).toBeTruthy();
    expect(on(view)).toEqual(FOUR);
    await press(view, 'Mood');
    await press(view, 'Sleep');
    await press(view, 'Mood');
    expect(on(view)).toEqual(['Mood', 'Energy', 'A line for you']);
    await done(view);
    expect(says(view)).toBe('What it asks, Mood, energy, a line');
    expect(await askedFor(view)).toEqual({ ask: ['mood', 'energy', 'note'], own: [] });
  });

  it('2: energy and one own question: four taps and one sentence, then the two main buttons', async () => {
    const view = await asking();
    let taps = 0;
    const step = async (go: () => unknown) => { taps += 1; await go(); };
    for (const name of ['Mood', 'Sleep', 'A line for you']) await step(() => press(view, name));
    await step(() => tap(view, 'check-in-asks-write'));
    expect(taps).toBe(4);
    await type(view, 'What was the hardest part?');
    await step(() => tap(view, 'check-in-question-done'));
    await step(() => done(view));
    expect([taps, says(view)]).toEqual([6, 'What it asks, Energy and 1 own question']);
    expect(await askedFor(view)).toEqual({ ask: ['energy'], own: [{ kind: 'words', text: 'What was the hardest part?' }] });
  });

  it('3: each own question stands with the way it is answered under it, and opens to change', async () => {
    const own = [HARD, PLAN, { id: 'aaaaaaa3', kind: 'yes_no', text: 'Did it hurt?' }, { id: 'aaaaaaa4', kind: 'number', text: 'How many steps?' }];
    const view = await asking({ ask: ['energy'], own });
    const shown = own.map((_, i) => view.getByTestId(`check-in-asks-own-${i}`).props.accessibilityLabel);
    expect(shown).toEqual(['What was the hardest part?, In words', 'How closely did you follow the plan?, 1 to 5', 'Did it hurt?, Yes or no', 'How many steps?, A number']);
    await tap(view, 'check-in-asks-own-1');
    expect([view.getByTestId(BOX).props.value, kindOf(view)]).toEqual([PLAN.text, ['1 to 5']]);
  });

  it('3: ten are the most: then the row to write one is gone and the page says so', async () => {
    const view = await asking({ ask: [], own: many(9) });
    expect(view.queryByText('Ten questions is the most.')).toBeNull();
    await write(view, 'The tenth?');
    expect(view.queryByTestId('check-in-asks-write')).toBeNull();
    expect(view.getByText('Ten questions is the most.')).toBeTruthy();
    await done(view);
    expect((await askedFor(view))!.own).toHaveLength(10);
  });

  it('4: "Send it even if ..." is off at first and stays off with an own question; the page says what that means', async () => {
    const view = await asking();
    const sends = () => view.getByRole('switch', { name: 'Send it even if the client has already checked in that day' });
    expect(sends().props.value).toBe(false);
    await write(view, 'What was the hardest part?');
    expect(sends().props.value).toBe(false);
    expect(view.getByText(LEFT_OUT)).toBeTruthy();
    await fireEvent(sends(), 'valueChange', true);
    expect([sends().props.value, view.queryByText(LEFT_OUT)]).toEqual([true, null]);
    await done(view);
    expect(await askedFor(view)).toMatchObject({ when_done: 'send' });
  });

  it('4: the form says "not sent on a day ..." only while it is off, and off again it is left out', async () => {
    const view = await edit(checkIn({ ask: ['energy'], own: [HARD], when_done: 'send' }));
    expect([view.getByText(ONLY), view.queryByText(`${ONLY} ${LEFT_OUT}`)]).toEqual([expect.anything(), null]);
    await tap(view, ROW);
    await fireEvent(view.getByTestId('check-in-asks-anyway'), 'valueChange', false);
    await done(view);
    expect(view.getByText(`${ONLY} ${LEFT_OUT}`)).toBeTruthy();
    expect(await askedFor(view)).toEqual({ ask: ['energy'], own: [HARD] });
  });

  it('5: with nothing on, Done says what is missing and stays; the next pick takes the sentence away', async () => {
    const view = await asking();
    for (const name of FOUR) await press(view, name);
    await done(view);
    expect(view.getByText(NOTHING)).toBeTruthy();
    expect(says(view)).toBe('What it asks, Mood, energy, sleep, a line');
    await press(view, 'Energy');
    expect(view.queryByText(NOTHING)).toBeNull();
    await done(view);
    expect(says(view)).toBe('What it asks, Energy');
  });

  it('b: nothing is sent about the questions while they are the first suggestion, also when a coach comes back to it', async () => {
    const untouched = await add();
    await save(untouched);
    expect(sent()[0].cadence_payload).toEqual({ offset_days: 6, at: '09:00' });
    await untouched.unmount();
    const back = await asking({ ask: ['mood', 'energy', 'note'], own: [HARD], when_done: 'send' });
    await press(back, 'Sleep');
    await tap(back, 'check-in-asks-own-0');
    await tap(back, 'check-in-question-remove');
    await fireEvent(back.getByTestId('check-in-asks-anyway'), 'valueChange', false);
    await done(back);
    await save(back);
    expect(sent().at(-1)!.cadence_payload).toEqual({ offset_days: 6, at: '09:00' });
  });

  it('for every time the picks go along: Right away and back to a day', async () => {
    const view = await edit(checkIn({ ask: ['energy'], own: [HARD] }));
    await press(view, 'Right away');
    await save(view);
    expect(sent()[0]).toMatchObject({ cadence_kind: 'immediate', cadence_payload: { check_in: { ask: ['energy'], own: [HARD] } } });
  });
});

describe('one question', () => {
  const READY = [['What went well this week?', 'In words'], ['What was the hardest part?', 'In words'], ['How closely did you follow the plan?', '1 to 5'], ['Did anything hurt in training?', 'Yes or no']];

  it('6: a new one: the box with the cursor in it, 200 at most, and four to start from while it is empty', async () => {
    const view = await asking();
    await tap(view, 'check-in-asks-write');
    expect(view.getByRole('header', { name: 'Your question' })).toBeTruthy();
    expect(view.getByTestId(BOX).props).toMatchObject({ autoFocus: true, maxLength: 200, multiline: true, value: '', accessibilityLabel: 'What do you want to know?' });
    expect(view.getByText('Start from one of these')).toBeTruthy();
    expect(kindOf(view)).toEqual(['In words']);
    await type(view, 'W');
    expect(view.queryByText('Start from one of these')).toBeNull();
  });

  it.each(READY)('6: "%s" fills in the words and "%s"', async (words, kind) => {
    const view = await asking();
    await tap(view, 'check-in-asks-write');
    await press(view, words);
    expect([view.getByTestId(BOX).props.value, kindOf(view), view.queryByText('Start from one of these')]).toEqual([words, [kind], null]);
  });

  it('7: under the four ways stands what the client sees, in the parts of the client\'s page, and it cannot be touched', async () => {
    const view = await asking();
    await tap(view, 'check-in-asks-write');
    await type(view, 'How was it?');
    const seen = () => { const all = parts(sheetOf(view, 'check-in-question-seen')).find((p) => p.props.testID === 'check-in-question-seen')!; return { all, words: parts([all]).filter((p) => p.type === 'Text').map(said), fields: parts([all]).filter((p) => /TextInput/.test(p.type)).length }; };
    expect([seen().words, seen().fields]).toEqual([['How was it?'], 1]);
    await press(view, '1 to 5');
    expect([seen().words, seen().fields]).toEqual([['How was it?', '1', '2', '3', '4', '5', '1 is low, 5 is high'], 0]);
    await press(view, 'Yes or no');
    expect([seen().words, seen().fields]).toEqual([['How was it?', 'Yes', 'No'], 0]);
    await press(view, 'A number');
    expect([seen().words[0], seen().fields]).toEqual(['How was it?', 1]);
    expect(seen().all.props).toMatchObject({ pointerEvents: 'none', accessible: true, accessibilityLabel: 'Your client sees, How was it?, A number' });
  });

  it('8, 9: added at the end; changed with "Save question"; the order is the one they were written in', async () => {
    const view = await asking({ ask: ['energy'], own: [HARD] });
    await tap(view, 'check-in-asks-write');
    expect([view.getByLabelText('Add question'), view.queryByText('Remove this question')]).toEqual([expect.anything(), null]);
    await type(view, 'Did it hurt?');
    await press(view, 'Yes or no');
    await tap(view, 'check-in-question-done');
    await tap(view, 'check-in-asks-own-0');
    expect(view.getByLabelText('Save question')).toBeTruthy();
    expect(view.queryByText('Start from one of these')).toBeNull();
    await type(view, 'What was hard?');
    await tap(view, 'check-in-question-done');
    await done(view);
    expect(await askedFor(view)).toEqual({ ask: ['energy'], own: [{ ...HARD, text: 'What was hard?' }, { kind: 'yes_no', text: 'Did it hurt?' }] });
  });

  it('8: "Remove this question" asks nothing, and the close sign brings it back', async () => {
    const view = await asking({ ask: ['energy'], own: [HARD, PLAN] });
    await tap(view, 'check-in-asks-own-0');
    await tap(view, 'check-in-question-remove');
    expect([view.queryByTestId(BOX), view.getByTestId('check-in-asks-own-0').props.accessibilityLabel]).toEqual([null, `${PLAN.text}, 1 to 5`]);
    expect(alert).not.toHaveBeenCalled();
    await close(view);
    expect(says(view)).toBe('What it asks, Energy and 2 own questions');
    expect(await askedFor(view)).toEqual({ ask: ['energy'], own: [HARD, PLAN] });
  });

  it.each([['{first name}', '{first name}'], ['{week}', '{week}'], ['{{plan name}}', '{plan name}'], ['[Name]', '[Name]']])('a: %s in a question is refused with the word as it was typed', async (typed, word) => {
    const view = await asking();
    await write(view, `How was ${typed}?`);
    expect(view.getByText(cannot(word))).toBeTruthy();
    await type(view, 'How was it (really) [so far]?');
    expect(view.queryByText(cannot(word))).toBeNull();
    await tap(view, 'check-in-question-done');
    expect(view.getByTestId('check-in-asks-own-0').props.accessibilityLabel).toBe('How was it (really) [so far]?, In words');
  });

  it('c: words changed: the id stays; the kind changed: it goes out without its id', async () => {
    const view = await asking({ ask: [], own: [HARD, PLAN] });
    await tap(view, 'check-in-asks-own-0');
    await type(view, 'What was hard?');
    await tap(view, 'check-in-question-done');
    await tap(view, 'check-in-asks-own-1');
    await press(view, 'A number');
    await tap(view, 'check-in-question-done');
    await done(view);
    expect(await askedFor(view)).toEqual({ ask: [], own: [{ ...HARD, text: 'What was hard?' }, { kind: 'number', text: PLAN.text }] });
  });

  it.each([['nothing', '', LINE], ['spaces', '   ', LINE], ['201 letters', 'x'.repeat(201), LINE], ['half an emoji', 'How \ud83d', LINE], ['a question that is there', ` ${HARD.text.toUpperCase()} `, TWICE]])('d: %s is refused on the page, and nothing is lost', async (_what, words, why) => {
    const view = await asking({ ask: ['energy'], own: [HARD] });
    await write(view, words);
    expect(view.getByText(why)).toBeTruthy();
    expect(view.getByTestId(BOX).props.value).toBe(words);
  });

  it('d: spaces at the ends go, a line break is a space, an emoji and 200 letters stay', async () => {
    const view = await asking();
    await write(view, '  How was\nyour\u2028week? \ud83d\ude42 ');
    await write(view, `${'\ud83d\ude42'.repeat(90)}${'x'.repeat(20)}`);
    await done(view);
    expect((await askedFor(view))!.own.map(({ text }) => text)).toEqual(['How was your week? \ud83d\ude42', `${'\ud83d\ude42'.repeat(90)}${'x'.repeat(20)}`]);
  });

  it('d: what the server refuses all the same is said, and the picks stand', async () => {
    refusal = () => Object.assign(new Error('refused'), { response: { status: 400, data: { error: 'CHECK_IN_ASKS_NOTHING', message: NOTHING } } });
    const view = await asking();
    await press(view, 'Mood');
    await done(view);
    await save(view);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not add content', NOTHING));
    expect(says(view)).toBe('What it asks, Energy, sleep, a line');
  });
});

describe('attacks', () => {
  it('opened, changed and left by the close sign, both pages: nothing has changed', async () => {
    const saved = { ask: ['energy'], own: [HARD], when_done: 'send' as const };
    const view = await asking(saved);
    await press(view, 'Mood');
    await write(view, 'Another?');
    await tap(view, 'check-in-asks-own-0');
    await type(view, 'Other words');
    await close(view);
    expect(view.getByTestId('check-in-asks-own-0').props.accessibilityLabel).toBe(`${HARD.text}, In words`);
    await close(view);
    expect(await askedFor(view)).toEqual(saved);
    await tap(view, 'content-row-edit-a');
    await tap(view, ROW);
    expect([on(view), view.queryByTestId('check-in-asks-own-1')]).toEqual([['Energy'], null]);
  });

  it('a saved one, opened, "What it asks" looked at and Done, saved: the same to the letter, with what a newer app added', async () => {
    const row = checkIn({ ask: ['note'], own: many(10, (i) => `${i}${'x'.repeat(199)}`), when_done: 'send', later: 1 } as Asks);
    const view = await edit(row);
    await tap(view, ROW);
    await done(view);
    await save(view);
    expect(sent()[0].cadence_payload).toEqual(row.cadence_payload);
  });

  it('Check-in to Message and back: a message asks nothing, and the picks are still there', async () => {
    const view = await asking();
    await press(view, 'Mood');
    await done(view);
    await press(view, 'Message');
    await press(view, 'Check-in');
    expect(says(view)).toBe('What it asks, Energy, sleep, a line');
    await press(view, 'Message');
    await save(view);
    expect(sent()[0].cadence_payload).toEqual({ offset_days: 2, at: '09:00' });
  });

  it('edit one, close, add a new one: nothing of the one before is left', async () => {
    const view = await edit(checkIn({ ask: ['energy'], own: [HARD] }));
    await close(view);
    await tap(view, 'content-add-button');
    await press(view, 'Check-in');
    expect(says(view)).toBe('What it asks, Mood, energy, sleep, a line');
  });

  it('two quick taps: the second one takes nothing that came up under the finger', async () => {
    const view = await asking({ ask: ['energy'], own: [HARD] });
    await tap(view, 'check-in-asks-own-0');
    await quick(view, 'check-in-question-remove');
    expect(view.getByTestId(BOX)).toBeTruthy();
    await tap(view, 'check-in-question-done');
    await quick(view, 'check-in-asks-done');
    expect(view.getByTestId('check-in-asks-done')).toBeTruthy();
    await done(view);
    await quick(view, 'content-attach-submit');
    expect(sent()).toEqual([]);
    await tap(view, ROW);
    await tap(view, 'check-in-asks-write');
    await press(view, 'What went well this week?');
    await fireEvent.press(view.getByRole('button', { name: 'A number' }));
    expect(kindOf(view)).toEqual(['In words']);
  });

  it('two quick taps on the way in and on the close sign: no tick turns, and the page under it stays', async () => {
    const view = await asking();
    await fireEvent.press(view.getByRole('checkbox', { name: 'Sleep' }));
    expect(on(view)).toEqual(FOUR);
    const again = () => fireEvent.press(view.getAllByLabelText('Cancel').at(-1)!);
    await tap(view, 'check-in-asks-write');
    await close(view);
    await again();
    expect(view.getByTestId('check-in-asks-done')).toBeTruthy();
    await close(view);
    await again();
    expect(view.getByTestId('content-attach-message').props.value).toBe('How did it go?');
    await close(view);
    expect(view.queryByTestId('content-attach-message')).toBeNull();
  });

  it('the clock of the phone set back an hour while a page stands: every tap is still taken', async () => {
    const view = await asking();
    now -= 3_600_000;
    await tap(view, 'check-in-asks-write');
    expect(view.getByTestId(BOX)).toBeTruthy();
    now -= 3_600_000;
    await close(view);
    expect(view.queryByTestId(BOX)).toBeNull();
  });
});

describe('on the phone', () => {
  const LONG = many(10, (i) => `${i} ${'What went well, and what was hard? '.repeat(6)}`.slice(0, 200));
  it.each([320, 360, 375, 390])('%i wide: the row, both pages and every way to answer, nothing cut, at 100, 130 and 200 percent', async (width) => {
    for (const fontScale of [1, 1.3, 2]) {
      phone(width, 844, fontScale);
      const whole = (view: RenderResult, id: string) => expect([fontScale, id, wrongOf(onPhone(sheetOf(view, id), { ...size, height: 9000 }))]).toEqual([fontScale, id, []]);
      const view = await edit(checkIn({ ask: ALL, own: LONG }));
      whole(view, ROW);
      await tap(view, ROW);
      whole(view, 'check-in-asks-done');
      await tap(view, 'check-in-asks-own-9');
      whole(view, 'check-in-question-done');
      await tap(view, 'check-in-question-remove');
      await tap(view, 'check-in-asks-write');
      for (const kind of ['In words', '1 to 5', 'Yes or no', 'A number']) {
        await press(view, kind);
        whole(view, 'check-in-question-done');
        const fields = onPhone(sheetOf(view, 'check-in-question-done'), { ...size, height: 9000 }).filter((p) => p.part.props.accessibilityRole === 'radio');
        expect([fontScale, kind, new Set(fields.map((p) => p.y)).size]).toEqual([fontScale, kind, fields.length ? 1 : 0]); // side by side, as on the client's page
      }
      await view.unmount();
    }
  });

  // The sheet starts 30 under the top of an iPhone without a notch; its keys are 260 high.
  it.each([[1, 0], [1.3, 0], [1, 260], [1.3, 260]])('375 by 667, text at %f, keys of %i: the reason and the main button are in sight without a scroll, on both pages', async (fontScale, keys) => {
    phone(375, 667, fontScale);
    const view = await asking();
    const seen = (why: string, button: string) => {
      const all = onPhone(sheetOf(view, button), { ...size, height: 637 - keys });
      const reason = all.find((p) => p.part.type === 'Text' && said(p.part) === why)!;
      const scrolls = all.filter((p) => /ScrollView/.test(p.part.type)).at(-1)!;
      expect(style(reason.part).color).toBe(colors.error);
      expect([reason.y >= end(scrolls) - 0.5, end(reason) <= at(all, button).y, end(at(all, button)) <= 637 - keys]).toEqual([true, true, true]);
      return { all, scrolls };
    };
    for (const name of FOUR) await press(view, name);
    await done(view);
    seen(NOTHING, 'check-in-asks-done');
    await write(view, 'How was {plan name}?');
    const { all, scrolls } = seen(cannot('{plan name}'), 'check-in-question-done');
    expect(at(all, BOX).y + 12 + 22 * fontScale).toBeLessThanOrEqual(end(scrolls)); // the line that is written, too
  });

  it.each([[320, 568, 1, 253], [320, 568, 1.3, 253], [320, 568, 2, 253], [360, 640, 1.3, 250], [375, 667, 1, 260], [375, 667, 2, 260], [390, 844, 2, 336]])('%i by %i, text at %f, with the keys up: 200 letters are written in sight, and a refusal is read', async (width, height, fontScale, keys) => {
    phone(width, height, fontScale);
    const move = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const view = await asking({ ask: [], own: LONG });
    await tap(view, 'check-in-asks-own-3');
    const keyboard = (what: 'Show' | 'Hide') => act(async () => { DeviceEventEmitter.emit(`keyboardWill${what}`, { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys } }); });
    await fireEvent(view.getByTestId(BOX), 'focus');
    await keyboard('Show');
    const laid = (room: number) => { const all = onPhone(sheetOf(view, 'check-in-question-done'), { ...size, height: room }); return { all, box: at(all, BOX), page: at(all, 'check-in-question-scroll'), button: at(all, 'check-in-question-done') }; };
    const sheet = height - (height > 800 ? 57 : 30);
    const { all, box, page } = laid(sheet - keys);
    const group = all.find((p) => p.part.type === 'Text' && said(p.part) === 'What do you want to know?')!.y;
    const place = (id: string, y: number, h: number) => fireEvent(view.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y, width, height: h } } });
    await place(BOX, box.y - group, box.height);
    await place('check-in-question-scroll', page.y, page.height);
    const up = move.mock.calls.at(-1)![0] as unknown as { y: number };
    expect([box.y - up.y >= page.y, box.y + box.height - up.y <= end(page), box.height >= 24 + 22 * fontScale]).toEqual([true, true, true]);
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await type(view, 'How was {plan name}?');
    await tap(view, 'check-in-question-done');
    const gone = dismiss.mock.calls.length > 0; // no room for the reason beside the keys: they go
    if (gone) await keyboard('Hide');
    const after = laid(gone ? sheet : sheet - keys);
    const reason = after.all.find((p) => p.part.type === 'Text' && said(p.part) === cannot('{plan name}'))!;
    expect([reason.y >= end(after.page) - 0.5, end(reason) <= after.button.y, end(after.button) <= (gone ? sheet : sheet - keys)]).toEqual([true, true, true]);
  });

  it('one forest button on each page, and only what is chosen is forest beside it', async () => {
    const view = await asking();
    const filled = (id: string, corner: number) => parts(sheetOf(view, id)).filter((p) => style(p).backgroundColor === colors.forest && style(p).borderRadius === corner).map(said);
    expect(filled('check-in-asks-done', radius.button)).toEqual(['Done']);
    await tap(view, 'check-in-asks-write');
    expect([filled('check-in-question-done', radius.button), filled('check-in-question-done', radius.chip)]).toEqual([['Add question'], ['In words']]);
  });
});
