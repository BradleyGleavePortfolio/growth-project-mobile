/**
 * LS lens, round 1 of growth-project-mobile#1226. The page and the phone of foodLimits.place.test.tsx; the cases are new.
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
    const [now, set] = require('react').useState({ isPending: false, error: null, variables: undefined });
    return { ...now, reset: () => set({ isPending: false, error: null, variables: undefined }), mutateAsync: async (variables: object) => {
      set({ isPending: true, error: null, variables });
      await mockAnswer;
      set({ isPending: false, error: mockRefused, variables });
      throw mockRefused;
    } };
  } }));
let mockRefused: object = {};
let mockAnswer: Promise<void> | null = null;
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
const saidIn = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(saidIn).join(''));

it('LS-6 the press for one client is on its way, another one is picked, and the first is refused: the words never name the other one', async () => {
  const p = await open(45, PHONES[1], 1);
  const says = (words: RegExp) => p.now.all.filter((a) => a.part.type === 'Text' && words.test(saidIn(a.part))).map((a) => saidIn(a.part));
  await p.scroll(900);
  const [one, two] = p.inSight().map(idOf);
  await p.pick(one);
  let land: () => void = () => undefined;
  mockAnswer = new Promise((r) => { land = r; });
  mockRefused = { response: { status: 404, data: { message: 'Client not found' } } };
  await p.settle(async () => { await fireEvent.press(p.view.getByTestId('assign-submit')); });
  await p.pick(two);
  await p.settle(async () => { await act(async () => { land(); }); });
  mockAnswer = null;
  expect(says(new RegExp(`^${'Client' + two.replace('client-c', '')} is no longer your client`))).toEqual([]);
});

it.each(PHONES.flatMap((phone) => [1, 2].map((text) => [phone[0], phone[1], text, phone] as const)))(
  'LS-7 %i by %i, text times %d, at the end of 45 clients: after a failed press the last row can still be reached, and the next pick stays under the finger', async (_w, _h, text, phone) => {
    const p = await open(45, phone, text);
    await p.scroll(p.now.long);
    await p.pick(idOf(p.inSight().pop()!));
    mockRefused = Object.assign(new Error('Network Error'), { isAxiosError: true });
    await p.settle(async () => { await fireEvent.press(p.view.getByTestId('assign-submit')); });
    await p.scroll(p.now.long); // the coach goes to the end again
    const last = p.now.rows[p.now.rows.length - 1];
    expect(ends(last) - p.y).toBeLessThanOrEqual(ends(p.now.page));
    const id = idOf(p.inSight()[0]);
    const before = p.at(id);
    await p.pick(id);
    await p.scroll(Math.min(p.y, p.now.long)); // the phone's own stop: the words are gone and the page is taller
    expect({ moved: Math.round(p.at(id) - before) }).toEqual({ moved: 0 });
  });
