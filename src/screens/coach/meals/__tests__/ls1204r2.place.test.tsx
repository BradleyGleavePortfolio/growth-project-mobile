/**
 * LS lens, growth-project-mobile#1204 round 2: the part that opens over the list also holds the answer to the press and why the
 * button waits. The set-up is the builder's (foodLimits.place.test.tsx): the phone's own layout engine and React Native's rule.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { fireEvent, render, screen } from '@testing-library/react-native';

type Row = Record<string, any>;
const LIMITS = [{ kind: 'named', names: ['nut allergy', 'dairy allergy'] }, { kind: 'none' }, { kind: 'not_said' },
  { kind: 'named', names: ['vegan', 'nut allergy', 'peanut allergy', 'shellfish allergy', 'soy', 'sesame', 'gluten-free'] }];
const clients = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Client${i} Chen`, email: '', limits: LIMITS[i % 4] }));
const mockState: Row = { runs: [] };
const mockRoster: Row = { data: [], isFetchedAfterMount: true, isError: false, isFetching: false, isLoading: false, refetch: jest.fn() };
const mockMeal = { id: 'm1', name: 'Bowl', calories_kcal: 1840, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', name: 'Lean week', notes: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
jest.mock('../../../../hooks/usePrograms', () => ({ useAssignableClients: () => mockRoster }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: (id?: string) => ({ data: id ? { calories_kcal: 1900 } : undefined }) }));
jest.mock('../../../../hooks/useMealTemplates', () => ({ useDailyMealPlan: () => ({ data: mockPlan }), useMealPlanRuns: () => ({ runs: mockState.runs, error: null }),
  useAssignDailyMealPlan: () => { const [error, setError] = require('react').useState(null); return { isPending: false, error, mutateAsync: async () => { const e = Object.assign(new Error('Network Error'), { isAxiosError: true }); setError(e); throw e; } }; } }));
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
    settle: async (change: () => Promise<unknown>) => {
      const was = now;
      const from = (area().props as Row).maintainVisibleContentPosition?.minIndexForVisible as number | undefined;
      const inContent = (p: Placed) => ends(p) - was.page.y > y;
      const held = from === undefined ? undefined : was.parts.findIndex((p, i) => i >= from && (inContent(p) || i === was.parts.length - 1));
      await change();
      now = lay();
      if (held !== undefined) await page.scroll(y + now.parts[held].y - was.parts[held].y);
      const over = view.queryByTestId('over-the-list');
      if (over) await fireEvent(over, 'layout', { nativeEvent: { layout: { height: now.all.find((a) => a.part.props.testID === 'over-the-list')!.height } } });
    },
    pick: async (id: string) => { await page.touch('list'); await page.settle(() => fireEvent.press(view.getByTestId(id))); },
    /** Where a row stands on the glass. */
    at: (id: string) => now.rows.find((r) => r.part.props.testID === id)!.y - y,
  };
  return page;
}
const idOf = (r: Placed) => String(r.part.props.testID);
const PHONES = [[375, 667, 20, 0], [390, 844, 47, 34]] as const;
type Page = Awaited<ReturnType<typeof open>>;
const saidIn = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(saidIn).join(''));
const find = (p: Page, words: RegExp) => p.now.all.find((a) => a.part.type === 'Text' && words.test(saidIn(a.part)));
/** Whether all of it is on the glass when the page stands at `y`. */
const seen = (p: Page, at: Placed | undefined, y: number) => !!at && at.y - y >= p.now.page.y - 1 && ends(at) - y <= ends(p.now.page) + 1;
const press = async (p: Page) => { await p.settle(async () => { await fireEvent.press(p.view.getByTestId('assign-submit')); }); };
beforeEach(() => { mockState.runs = []; jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => jest.restoreAllMocks());

/** Scrolls to y, picks the row that stands lowest with its middle in sight. */
async function pickLowest(p: Page, y: number) {
  await p.scroll(y);
  const rows = p.inSight();
  if (!rows.length) return undefined;
  const id = idOf(rows[rows.length - 1]);
  const before = p.at(id);
  await p.pick(id);
  return { id, moved: Math.round(p.at(id) - before) };
}

describe('dense', () => {
  it.each(PHONES.flatMap((phone) => [1, 1.3].map((text) => [phone[0], phone[1], text, phone] as const)))('%i by %i, text times %d: the picked row at every 90 points of the page', async (w, h, text, phone) => {
    const wrong: string[] = [];
    const table: string[] = [];
    let y0 = 0;
    for (; y0 < 1500; y0 += 90) {
      const p = await open(45, phone, text);
      if (y0 > p.now.long) { await p.view.unmount(); break; }
      const got = await pickLowest(p, y0);
      if (got) {
        const row = p.now.rows.find((r) => idOf(r) === got.id)!;
        const noteSeen = seen(p, find(p, /food limits\.|named no food limits|has not said yet what/), p.y);
        table.push(`${y0}:${got.moved}${seen(p, row, p.y) ? ' row' : ''}${noteSeen ? ' note' : ''}`);
        if (y0 > 0 && Math.abs(got.moved) > 1) wrong.push(`${y0}: moved by ${got.moved}`);
        if (!seen(p, row, p.y) && !noteSeen) wrong.push(`${y0}: neither the row nor the note is whole in sight`);
      } else table.push(`${y0}: no row`);
      await p.view.unmount();
    }
    process.stdout.write(`TABLE pick ${w}x${h} ${text}: ${table.join(' | ')}\n`);
    expect(wrong).toEqual([]);
  });
});

describe('a second pick close to the top, the note of the first one high', () => {
  it.each(PHONES.flatMap((phone) => [1, 1.3].map((text) => [phone[0], phone[1], text, phone] as const)))('%i by %i, text times %d: the row or the whole note is in sight', async (w, h, text, phone) => {
    const wrong: string[] = []; const table: string[] = [];
    for (const [one, two] of [['client-c3', 'none'], ['client-c1', 'named']] as const) for (let y0 = 20; y0 <= 620; y0 += 60) {
      const p = await open(45, phone, text);
      await p.pick(one);
      await p.scroll(y0);
      const rows = p.inSight().filter((r) => (Number(idOf(r).slice(8)) % 4 === (two === 'none' ? 1 : 3)) && idOf(r) !== one);
      if (rows.length) {
        const id = idOf(rows[rows.length - 1]); const before = p.at(id);
        await p.pick(id);
        const moved = Math.round(p.at(id) - before);
        const rowSeen = seen(p, p.now.rows.find((r) => idOf(r) === id), p.y), noteSeen = seen(p, p.now.note, p.y);
        table.push(`${two}@${y0}:${moved}${rowSeen ? ' row' : ''}${noteSeen ? ' note' : ''}`);
        if (!rowSeen && !noteSeen) wrong.push(`${two} at ${y0}: moved by ${moved}, neither in sight`);
      }
      await p.view.unmount();
    }
    process.stdout.write(`TABLE second ${w}x${h} ${text}: ${table.join(' | ')}\n`);
    expect(wrong).toEqual([]);
  });
});

/** What the page said before the fix round (it kept its place, the list went down) against now. */
async function compare(phone: typeof PHONES[number], text: number, words: RegExp, submit: boolean) {
  const lost: number[] = []; const now: number[] = []; const before: number[] = []; const plain: number[] = [];
  for (let y0 = 0; y0 < 1300; y0 += 50) {
    const p = await open(45, phone, text);
    const got = await pickLowest(p, y0);
    if (got) {
      if (submit) await press(p);
      const at = find(p, words);
      expect(at).toBeTruthy();
      const note = p.now.note!;
      const was = seen(p, at, y0), is = seen(p, at, p.y);
      if (was) before.push(y0);
      if (is) now.push(y0);
      if (was && !is) lost.push(y0);
      if (at!.y - note.height - 14 - y0 >= p.now.page.y - 1 && ends(at!) - note.height - 14 - y0 <= ends(p.now.page) + 1) plain.push(y0); // without the note, as on main
    }
    await p.view.unmount();
  }
  return { lost, now, before, plain };
}
const brief = (list: number[]) => (list.length ? `${list[0]} to ${list[list.length - 1]} (${list.length})` : 'nowhere');

it.each(PHONES)('%i by %i: a save that failed is told where the coach is, as before the fix round', async (...phone) => {
  const { lost, now, before, plain } = await compare(phone, 1, /did not save/, true);
  process.stdout.write(`TABLE failed ${phone[0]}x${phone[1]}: main ${brief(plain)}; round 1 ${brief(before)}; now ${brief(now)}; lost ${brief(lost)}\n`);
  expect(lost).toEqual([]);
});

it.each(PHONES)('%i by %i: why the button waits (the client is on this plan already) is told where the coach is, as before the fix round', async (...phone) => {
  mockState.runs = Array.from({ length: 45 }, (_, i) => ({ client: `c${i}`, from: '2026-10-01', to: null, plan: { id: 'p1', name: 'Lean week' } }));
  const { lost, now, before, plain } = await compare(phone, 1, /is already on Lean week/, false);
  process.stdout.write(`TABLE same ${phone[0]}x${phone[1]}: main ${brief(plain)}; round 1 ${brief(before)}; now ${brief(now)}; lost ${brief(lost)}\n`);
  expect(lost).toEqual([]);
});
