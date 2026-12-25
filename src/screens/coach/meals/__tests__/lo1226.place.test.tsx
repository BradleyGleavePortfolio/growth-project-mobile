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
    const [isPending, setPending] = require('react').useState(false);
    return { isPending, error, reset: () => setError(null), mutateAsync: async () => { setPending(true); await mockWait; setPending(false); setError(mockRefused); throw mockRefused; } };
  } }));
let mockRefused: object = {};
let mockWait: Promise<void> | null = null;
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
    const row = p.inSight().find((r) => r.y + r.height / 2 - p.y < height - keyboard);
    if (!row) return null;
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
it.each([[375, 667, 20, 0, 260], [390, 844, 47, 34, 336]].flatMap((phone) => [1, 1.3, 1.6, 2].map((text) => [phone[0], phone[1], text, phone] as const)))(
  'LO: %i by %i, text times %d: found by the search, picked with the keyboard up, also with more air under the search: under the finger', async (_w, _h, text, phone) => {
    const moved: string[] = []; let met = 0;
    for (const on of [0, 15, 60, 120, 200, 300]) for (const blurLate of [true, false]) {
      const by = await pickFound(phone, text, on, blurLate);
      if (by === null) continue;
      met += 1;
      if (Math.abs(by) > 1) moved.push(`${on}${blurLate ? ', late' : ''}: moved by ${by}`);
    }
    expect(met).toBeGreaterThan(0);
    expect(moved).toEqual([]);
  });

it.each(PHONES.flatMap((phone) => [1, 2].map((text) => [phone[0], phone[1], text, phone] as const)))(
  'LO: %i by %i, text times %d: the last of 45 is picked at the end of the list and the press fails: the words are in sight over the button, and the picked row is too', async (_w, _h, text, phone) => {
    const p = await open(45, phone, text);
    await p.scroll(p.now.long);
    const id = idOf(p.inSight().pop()!);
    await p.pick(id);
    mockRefused = Object.assign(new Error('Network Error'), { isAxiosError: true });
    await p.settle(async () => { await fireEvent.press(p.view.getByTestId('assign-submit')); });
    const line = p.now.all.find((a) => a.part.type === 'Text' && /did not save/.test(saidIn(a.part)))!;
    const button = p.now.all.find((a) => a.part.props.testID === 'assign-submit')!;
    const at = { words: [line.y >= ends(p.now.page) - 1, ends(line) <= button.y, ends(button) <= phone[1] - phone[3]], left: p.now.page.height };
    expect(at.words).toEqual([true, true, true]);
    expect(at.left).toBeGreaterThan(150);
    console.warn(`LO at ${phone[0]} times ${text}: list ${Math.round(at.left)} high, words ${Math.round(line.height)}, picked row ends ${Math.round(p.at(id) + p.now.rows.find((r) => idOf(r) === id)!.height - ends(p.now.page))} under the list's edge`);
    await p.view.unmount();
  });

it('LO: another client is picked while the press is on its way, and the server says the first one is no client any more: the words name the first one, or nobody', async () => {
  const p = await open(45, PHONES[1], 1);
  let go: () => void = () => undefined;
  mockWait = new Promise((r) => { go = r; });
  mockRefused = { response: { status: 404, data: { message: 'Client not found' } } };
  await p.pick('client-c0');
  await fireEvent.press(p.view.getByTestId('assign-submit'));
  await p.pick('client-c1');
  await act(async () => { go(); });
  mockWait = null;
  const said = screen.queryByText(/is no longer your client/);
  expect(said ? saidIn(said as unknown as Part) || String((said.props as Row).children) : 'nothing').not.toMatch(/Client1/);
  await p.view.unmount();
});
