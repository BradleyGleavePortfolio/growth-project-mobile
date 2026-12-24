/**
 * FOOD-LIMITS-M: on "Assign to a client" the picked row stays under the finger when the note opens over the list (B3 of the
 * LO lens). Every box is laid out by the installed React Native's own engine (testSupport/phoneScreen.ts); what the phone then
 * does with the page is React Native 0.85.3's own rule for maintainVisibleContentPosition, the same on both phones
 * (RCTScrollViewComponentView.mm, MaintainVisibleScrollPositionHelper.kt): of the parts from minIndexForVisible on, the first
 * that ends under the top edge is held where it is, and an iPhone does not stop at the ends of the page.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, ScrollView, TextInput } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

type Row = Record<string, any>;
const LIMITS = [{ kind: 'named', names: ['nut allergy', 'dairy allergy'] }, { kind: 'none' }, { kind: 'not_said' },
  { kind: 'named', names: ['vegan', 'nut allergy', 'peanut allergy', 'shellfish allergy', 'soy', 'sesame', 'gluten-free'] }];
const clients = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Client${i} Chen`, email: '', limits: LIMITS[i % 4] }));
const mockRoster: Row = { data: [], isFetchedAfterMount: true, isError: false, isFetching: false, isLoading: false, refetch: jest.fn() };
const mockMeal = { id: 'm1', name: 'Bowl', calories_kcal: 1840, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', name: 'Lean week', notes: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
jest.mock('../../../../hooks/usePrograms', () => ({ useAssignableClients: () => mockRoster }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: (id?: string) => ({ data: id ? { calories_kcal: 1900 } : undefined }) }));
jest.mock('../../../../hooks/useMealTemplates', () => ({ useDailyMealPlan: () => ({ data: mockPlan }), useMealPlanRuns: () => ({ runs: [], error: null }),
  useAssignDailyMealPlan: () => {
    const [error, setError] = require('react').useState(null);
    return { isPending: false, error, reset: () => setError(null), mutateAsync: async () => { setError(mockRefused); throw mockRefused; } };
  } }));
let mockRefused: object = {};
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueries: () => [], useIsFetching: () => 0, useQueryClient: () => ({}) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, coachApi: {} }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined }));

import MealPlanAssign from '../MealPlanAssignScreen';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(600000);
const ends = (p: Placed) => p.y + p.height;
const partsIn = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : partsIn(c)))];
const isPage = (part: Part) => /ScrollView/.test(part.type) && !part.props.horizontal;

/** The page on a phone of this size: where every part of it lies, how far it is scrolled, and what a finger does to it. */
async function open(n: number, [width, height, top, bottom]: readonly number[], fontScale: number) {
  mockRoster.data = clients(n);
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const view = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
    <MealPlanAssign {...({ route: { params: { planId: 'p1' } }, navigation: { navigate: jest.fn(), goBack: jest.fn() } } as any)} />
  </SafeAreaInsetsContext.Provider>);
  const lay = () => {
    const tree = { type: 'View', props: { style: { flex: 1 } }, children: [screen.toJSON() as unknown as Part].flat() } as Part;
    const all = onPhone([tree], size);
    const page = all.find((a) => isPage(a.part))!;
    const inner = page.part.children!.filter((c): c is Part => typeof c !== 'string' && c.type === 'View').pop()!;
    const box = all.find((a) => a.part === inner)!;
    const of = (part: Part) => all.find((a) => a.part === part)!;
    return { all, page, long: box.height - page.height, parts: (inner.children as Part[]).map(of),
      rows: all.filter((a) => /^client-/.test(String(a.part.props.testID))), note: all.find((a) => a.part.props.testID === 'food-limits') };
  };
  let now = lay();
  let y = 0;
  const area = () => { let at = view.getByLabelText('Your clients'); while (!/ScrollView/.test(String(at.type))) at = at.parent!; return at; };
  const page = {
    view, area, get now() { return now; }, get y() { return y; },
    scroll: async (to: number) => { y = to; await fireEvent.scroll(area(), { nativeEvent: { contentOffset: { x: 0, y } } }); },
    /** As the phone tells it: the part under the finger first, then the page. */
    touch: async (on: 'list' | 'top') => { if (on === 'list') await fireEvent(view.getByLabelText('Your clients'), 'touchStart'); await fireEvent(area(), 'touchStart'); },
    /** The rows a finger can meet: their middle is in sight. */
    inSight: () => now.rows.filter((r) => { const middle = r.y + r.height / 2 - y; return middle >= now.page.y && middle <= ends(now.page); }),
    /** What the change does to the page, by React Native's rule; then the page hears where it is and how high its parts are. */
    settle: async (change: () => Promise<unknown>, told?: () => Promise<unknown>) => {
      const was = now;
      const from = (area().props as Row).maintainVisibleContentPosition?.minIndexForVisible as number | undefined;
      const inContent = (p: Placed) => ends(p) - was.page.y > y;
      const held = from === undefined ? undefined : was.parts.findIndex((p, i) => i >= from && (inContent(p) || i === was.parts.length - 1));
      await change();
      now = lay();
      await told?.(); // the page's new size, while the page still thinks it stands where it stood
      if (held !== undefined) await page.scroll(y + now.parts[held].y - was.parts[held].y);
      const over = view.queryByTestId('over-the-list');
      if (over) await fireEvent(over, 'layout', { nativeEvent: { layout: { height: now.all.find((a) => a.part.props.testID === 'over-the-list')!.height } } });
    },
    pick: async (id: string, told?: () => Promise<unknown>) => { await page.touch('list'); await page.settle(() => fireEvent.press(view.getByTestId(id)), told); },
    /** Where a row stands on the glass. */
    at: (id: string) => now.rows.find((r) => r.part.props.testID === id)!.y - y,
  };
  return page;
}
const idOf = (r: Placed) => String(r.part.props.testID);
const PHONES = [[375, 667, 20, 0], [390, 844, 47, 34]] as const;

it.each(PHONES.flatMap((phone) => [45, 60].flatMap((n) => [1, 1.3, 2].map((text) => [phone[0], phone[1], n, text, phone] as const))))(
  '%i by %i, %i clients, text times %d: the picked row stays, the first, the middle and the last in sight, at a second pick and after a search too', async (_w, _h, n, text, phone) => {
    const wrong: string[] = [];
    for (const start of ['a little down', 'the green top half gone', 'in the list', 'the end']) {
      const p = await open(n, phone, text);
      const mast = p.now.parts[0].height;
      const to = { 'a little down': 20, 'the green top half gone': mast / 2, 'in the list': mast + 700, 'the end': p.now.long }[start]!;
      await p.scroll(to);
      for (const which of ['last', 'first', 'middle', 'last'] as const) {
        const seen = p.inSight();
        if (!seen.length && ['a little down', 'the green top half gone'].includes(start)) break; // on a small phone with large text the green top is alone in sight
        expect(seen.length).toBeGreaterThan(0);
        const id = idOf(seen[{ first: 0, middle: seen.length >> 1, last: seen.length - 1 }[which]]);
        const before = p.at(id);
        await p.pick(id);
        const moved = Math.round(p.at(id) - before);
        if (Math.abs(moved) > 1) wrong.push(`${start}, the ${which} row: moved by ${moved}`);
        if (p.y < 0 || p.y > p.now.long + 1) wrong.push(`${start}, the ${which} row: the page stands at ${Math.round(p.y)} of ${Math.round(p.now.long)}`);
      }
      if (start === 'in the list') {
        const search = p.view.getByLabelText('Search');
        await p.touch('top');
        await p.settle(() => fireEvent.changeText(search, '1'));
        await p.scroll(Math.min(p.y, p.now.long)); // the phone's own stop when the page gets shorter
        const id = idOf(p.inSight().pop()!);
        const before = p.at(id);
        await p.pick(id);
        if (Math.abs(p.at(id) - before) > 1) wrong.push(`after a search: moved by ${Math.round(p.at(id) - before)}`);
      }
      await p.view.unmount();
    }
    expect(wrong).toEqual([]);
  });

const saidIn = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(saidIn).join(''));
it.each(PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [phone[0], phone[1], text, phone] as const)))(
  '%i by %i, text times %d: a press on "Assign to" that failed says so over the button, wherever the page stands, and only about that client', async (_w, _h, text, phone) => {
    for (const start of [0, 300, 1200]) {
      const p = await open(45, phone, text);
      const says = (words: RegExp) => p.now.all.filter((a) => a.part.type === 'Text' && words.test(saidIn(a.part)));
      const pick = async (n: number) => { const rows = p.inSight(); const row = rows[rows.length - n] ?? p.now.rows[n]; await p.pick(idOf(row)); return `Client${idOf(row).slice(8)}`; };
      const press = () => p.settle(async () => { await fireEvent.press(p.view.getByTestId('assign-submit')); });
      await p.scroll(start);
      await pick(1);
      mockRefused = Object.assign(new Error('Network Error'), { isAxiosError: true });
      await press();
      const [line, ...more] = says(/did not save/);
      const button = p.now.all.find((a) => a.part.props.testID === 'assign-submit')!;
      expect([more.length, partsIn(p.now.page.part).includes(line.part)]).toEqual([0, false]); // beside the part that scrolls
      expect(line.y).toBeGreaterThanOrEqual(ends(p.now.page) - 1);
      expect(ends(line)).toBeLessThanOrEqual(button.y);
      expect(ends(button)).toBeLessThanOrEqual(phone[1] - phone[3]);
      mockRefused = { response: { status: 404, data: { message: 'Client not found' } } };
      await press();
      const first = saidIn(says(/is no longer your client/)[0].part).split(' ')[0];
      const next = await pick(2);
      expect(next).not.toBe(first);
      expect(says(/is no longer your client|did not save/)).toEqual([]); // the next client was not refused
      await p.view.unmount();
    }
  });

/** An iPhone, the keyboard up over what a search found: how far a row goes under the finger that picks it, by how far the page was scrolled. */
async function pickFound([width, height, top, bottom, keyboard]: readonly number[], text: number, on: number, blurLate: boolean) {
  const p = await open(45, [width, height, top, bottom], text);
  const to: number[] = [];
  const placed = () => p.now.all.find((a) => a.part.props.accessibilityLabel === 'Search')!;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((at: { y: number }) => { to.push(at.y); }) as never);
  const native = TextInput.prototype as unknown as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void };
  jest.spyOn(native, 'measureLayout').mockImplementation((_within, done) => done(24, placed().y - p.now.page.y, 342, placed().height));
  try {
    const search = p.view.getByLabelText('Search');
    await p.touch('top');
    await fireEvent(search, 'focus');
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: height - keyboard, width, height: keyboard }, duration: 0, easing: 'keyboard' }); });
    await p.scroll(to.pop()! + on);
    const row = p.inSight().find((r) => ends(r) - p.y < height - keyboard)!;
    const before = p.at(idOf(row));
    to.length = 0;
    await p.pick(idOf(row), async () => {
      if (!blurLate) await fireEvent(search, 'blur');
      await fireEvent(p.area(), 'contentSizeChange', width, p.now.page.height + p.now.long);
    });
    if (to.length) await p.scroll(to[to.length - 1]);
    return Math.round(p.at(idOf(row)) - before);
  } finally {
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
    jest.restoreAllMocks();
    await p.view.unmount();
  }
}
it.each([[375, 667, 20, 0, 260], [390, 844, 47, 34, 336]].flatMap((phone) => [1, 1.3].map((text) => [phone[0], phone[1], text, phone] as const)))(
  '%i by %i, text times %d: a client found by the search and picked with the keyboard still up stays under the finger', async (_w, _h, text, phone) => {
    const moved: string[] = [];
    for (const on of [0, 40, 90, 160, 400]) for (const blurLate of [true, false]) {
      const by = await pickFound(phone, text, on, blurLate);
      if (Math.abs(by) > 1) moved.push(`${on} below the search${blurLate ? ', the box lets go late' : ''}: moved by ${by}`);
    }
    expect(moved).toEqual([]);
  });

it.each(PHONES)('%i by %i: at the top of the page the note opens in sight, right under the green top, and the page stays where it is', async (...phone) => {
  let picks = 0;
  for (const text of [1, 1.3]) for (const which of [0, 1, 2, 3]) {
    const p = await open(45, phone, text);
    const row = p.inSight()[which]; // none on the small phone with larger text: there the green top is alone in sight
    if (row) {
      await p.pick(idOf(row));
      const { all, note, parts, page } = p.now;
      const words = all.slice(all.indexOf(note!)).filter((a) => a.part.type === 'Text' && /food limits|what to avoid/.test(JSON.stringify(a.part.children)))[0];
      expect([text, which, p.y]).toEqual([text, which, 0]);
      expect(Math.abs(note!.y - ends(parts[0]) - 14)).toBeLessThan(1);
      expect(ends(words)).toBeLessThanOrEqual(ends(page));
      picks += 1;
    }
    await p.view.unmount();
  }
  expect(picks).toBeGreaterThan(0);
});

it('a page of a few clients, which fits on the phone, never leaves its top', async () => {
  const p = await open(2, PHONES[1], 1);
  for (const id of ['client-c0', 'client-c1', 'client-c0']) { await p.pick(id); expect(p.y).toBe(0); }
});

it('near the top a shorter note never leaves the page below its own top, and the note is in sight', async () => {
  const p = await open(45, PHONES[0], 1);
  await p.pick('client-c3');
  await p.scroll(30);
  await p.pick('client-c1');
  expect(p.y).toBeGreaterThanOrEqual(0);
  expect(p.now.note!.y - p.y).toBeGreaterThanOrEqual(p.now.page.y);
});

it('what a tap on the green top opens (the calendar) does not push the green top away; a tap on the list holds the list again', async () => {
  const p = await open(45, PHONES[0], 1);
  const first = () => (p.area().props as Row).maintainVisibleContentPosition?.minIndexForVisible;
  await p.scroll(100);
  await p.touch('list');
  expect(first()).toBeGreaterThan(0);
  expect(p.now.parts.slice(first()).map((part) => part.part.props.accessibilityLabel)).toEqual(['Search', 'Your clients']);
  await p.touch('top');
  expect(first()).toBe(0);
  await p.touch('list');
  expect(first()).toBeGreaterThan(0);
});

it('nothing else on the page moved: before a pick and after it the parts stand as far apart as they did', async () => {
  const p = await open(45, PHONES[1], 1);
  const gaps = () => { const seen = p.now.all.filter((a) => a.height > 0 && (p.now.parts.some((q) => q === a && a.part.props.testID !== 'over-the-list') || a === p.now.note)); return seen.slice(1).map((a, i) => Math.round(a.y - ends(seen[i]))); };
  expect(gaps()).toEqual([14, 14]);
  await p.pick('client-c0');
  expect(gaps().slice(0, 1)).toEqual([14]);
});
