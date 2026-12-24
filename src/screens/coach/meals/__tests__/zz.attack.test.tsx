/** Throwaway attack of FOOD-LIMITS-M, never committed to the job's branch. */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
type Row = Record<string, any>;
const mockDb = { clients: [] as Row[], on: [] as string[], fail: '', hang: '', log: [] as string[], own: 'Something else. "kiwi"', plans: true };
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn(), popTo: jest.fn(), dispatch: jest.fn() };
const mockFocus = new Set<() => unknown>();
const mockMeal = { id: 'm1', name: 'Bowl', description: null, calories_kcal: 610, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', coach_id: 'k', name: 'Lean week', notes: null, archived_at: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
function mockAnswer(key: string, data: () => unknown): Promise<{ data: unknown }> {
  mockDb.log.push(key);
  if (mockDb.hang && key.startsWith(mockDb.hang)) return new Promise(() => undefined);
  return mockDb.fail && key.startsWith(mockDb.fail) ? Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true })) : Promise.resolve({ data: data() });
}
const mockGet = (url: string) => mockAnswer(url, () => {
  if (url.endsWith('/assignments')) return mockDb.on.map((id) => ({ id, daily_meal_plan_id: 'p1', client_id: id, starts_on: '2026-10-01T00:00:00.000Z', ends_on: null }));
  if (url.endsWith('/consultation')) return { version: 'v1', revision: 1, revision_cause: 's', submitted_at: null, saved_at: 'x', consent: { version: null, agreed_at: null }, screening: { any_yes: false, items: [] }, chapters: [{ key: 'n', title: 'N', answers: [{ screen: 'N2', question: 'q', answer_label: mockDb.own }] }] };
  if (url.startsWith('/coach/clients/')) return null;
  return url === '/coach/meal-templates' ? [mockMeal] : url === '/coach/daily-meal-plans' ? [mockPlan] : mockPlan;
});
jest.mock('../../../../services/api', () => ({ __esModule: true, foodApi: {}, default: { get: (u: string) => mockGet(u), post: () => mockAnswer('POST', () => ({})) }, coachApi: {
  getClients: (_: string, after: string | undefined, take: number) => mockAnswer(`roster ${after ?? ''}`, () => { const from = after ? mockDb.clients.findIndex((c) => c.id === after) + 1 : 0; return mockDb.clients.slice(from, from + take); }) } }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default, tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, usePreventRemove: () => undefined,
  useFocusEffect: (effect: () => () => void) => require('react').useEffect(() => { mockFocus.add(effect); const off = effect(); return () => { mockFocus.delete(effect); off?.(); }; }, [effect]) }));
import DayPlanBuilder from '../DayPlanBuilderScreen';
import MealPicker from '../MealPickerScreen';
import MealPlanAssign from '../MealPlanAssignScreen';

const c = (id: string, name: string, dietary_restrictions: unknown, row: object = SIGNED_UP) => ({ id, name, email: `${id}@example.com`, archived_at: null, profile: { ...row, dietary_restrictions } });
const NONE = { ...SIGNED_UP, ...ALL_THREE };
let cache: QueryClient;
const mount = (Page: React.ComponentType<any>, params: Row = { planId: 'p1' }) => render(<QueryClientProvider client={cache}><Page route={{ params }} navigation={mockNav} /></QueryClientProvider>);
type Node = { type: string; children: Array<Node | string> };
const read = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(read).join(''));
const linesOf = (n: Node | string): string[] => (typeof n === 'string' ? [] : n.type === 'Text' ? [read(n)] : n.children.flatMap(linesOf));
const note = (v: any): string[] => { const b = v.queryByTestId('food-limits'); return b ? linesOf(b).filter((l) => l.length > 1) : []; };
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const back = () => act(async () => { mockFocus.forEach((f) => f()); });
beforeEach(() => { jest.clearAllMocks(); cache = new QueryClient({ defaultOptions: { queries: { retry: false } } }); Object.assign(mockDb, { clients: [], on: [], fail: '', hang: '', log: [], own: 'Something else. "kiwi"' }); });
afterEach(() => cache.clear());

it('two clients called Maya: the note of one says which', async () => {
  mockDb.clients = [c('a', 'Maya Chen', ['nuts']), c('b', 'Maya Okafor', [], NONE)];
  const v = await mount(MealPlanAssign);
  await fireEvent.press(await v.findByTestId('client-b')); await settle();
  expect(note(v)).toEqual(['Maya Okafor named no food limits.']);
});
it('one client after another: never the limits of the one before', async () => {
  mockDb.clients = [c('a', 'Maya Chen', ['nuts']), c('b', 'Ben Hall', [], NONE), c('d', 'Ana Lopez', ['other'])];
  const v = await mount(MealPlanAssign); await v.findByTestId('client-a');
  for (const [id, first] of [['a', 'Maya’s food limits. Nut allergy.'], ['b', 'Ben named no food limits.'], ['d', 'Ana’s food limits. Something else'], ['a', 'Maya’s food limits. Nut allergy.']]) { await fireEvent.press(v.getByTestId(`client-${id}`)); expect(note(v)[0]).toContain(first); }
});
it('something else with quotes, a line break and an emoji is shown as it is', async () => {
  mockDb.own = 'Dairy, Something else. "the "raw" kind\nkiwi \u{1F95D}"'; mockDb.clients = [c('d', 'Ana Lopez', ['dairy', 'other'])];
  const v = await mount(MealPlanAssign); await fireEvent.press(await v.findByTestId('client-d')); await settle();
  expect(note(v)[0]).toBe('Ana’s food limits. Dairy allergy, something else (“the "raw" kind\nkiwi \u{1F95D}”).');
});
it('no signal at all: each page says that something was not read, none says none', async () => {
  mockDb.fail = '/'; mockDb.hang = '';
  const v = await mount(DayPlanBuilder); await settle(); expect(v.queryByText(/No food limits|named no/)).toBeNull(); expect(v.getByText('This day plan didn’t load.')).toBeTruthy(); await v.unmount();
  mockDb.fail = 'roster'; const a = await mount(MealPlanAssign); await settle(); expect(a.getByText('Your clients didn’t load.')).toBeTruthy(); expect(note(a)).toEqual([]);
});
it('a coach with no client: the sentence of today, nothing else', async () => {
  const v = await mount(MealPlanAssign); expect(await v.findByText('No clients yet.')).toBeTruthy(); expect(note(v)).toEqual([]);
});
it('100 clients who all follow the plan: one read of five pages, one line', async () => {
  mockDb.clients = Array.from({ length: 100 }, (_, i) => c(`x${i}`, `Person${i} X`, i % 2 ? ['nuts'] : [], i % 2 ? SIGNED_UP : NEVER_ASKED)); mockDb.on = mockDb.clients.map((x) => x.id);
  const v = await mount(DayPlanBuilder); await waitFor(() => expect(note(v)[0]).toBe('50 of 100 have food limits. 50 have not said yet.'));
  expect(mockDb.log.filter((k) => k.startsWith('roster')).length).toBe(6);
});
it('the button before the read is back sends nothing', async () => {
  mockDb.hang = 'roster'; const v = await mount(MealPlanAssign); await settle(); await fireEvent.press(v.getByTestId('assign-submit')); expect(mockDb.log).not.toContain('POST');
});
it('the picked client ends while the page is open: the note goes with the row, the button waits', async () => {
  mockDb.clients = [c('a', 'Maya Chen', ['nuts']), c('b', 'Ben Hall', [], NONE)];
  const v = await mount(MealPlanAssign); await fireEvent.press(await v.findByTestId('client-a')); await settle(); expect(note(v).length).toBe(2);
  mockDb.clients = mockDb.clients.slice(1); await back(); await settle(); expect([note(v), v.queryByTestId('client-a'), v.getByTestId('assign-submit').props.accessibilityState.disabled]).toEqual([[], null, true]);
});
it('back and forth ten times: one read a time, never two at once', async () => {
  mockDb.clients = [c('a', 'Maya Chen', ['nuts'])]; mockDb.on = ['a'];
  const v = await mount(DayPlanBuilder); await waitFor(() => expect(note(v).length).toBe(2)); const n = mockDb.log.filter((k) => k === 'roster ').length; expect(n).toBe(1);
  for (let i = 0; i < 10; i++) await back(); await settle(); expect(mockDb.log.filter((k) => k === 'roster ').length).toBeLessThanOrEqual(11);
  expect(note(v)[0]).toBe('Maya’s food limits. Nut allergy.');
});
it('what the client wrote is in no log and no saved query key', async () => {
  const spies = (['log', 'warn', 'error', 'info'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
  mockDb.clients = [c('d', 'Ana Lopez', ['other'])]; const v = await mount(MealPlanAssign); await fireEvent.press(await v.findByTestId('client-d')); await settle(); expect(note(v)[0]).toContain('kiwi');
  expect(JSON.stringify(spies.flatMap((s) => s.mock.calls)).includes('kiwi')).toBe(false);
  expect(cache.getQueryCache().getAll().filter((q) => q.meta?.persist !== false && JSON.stringify([q.queryKey, q.state.data]).includes('kiwi'))).toEqual([]);
});
it.each([0, 1, 2, 3])('40 random rows (seed %i): a page never says none for a list it does not know', async (seed) => {
  let x = seed * 7919 + 17; const rnd = (n: number) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x % n; };
  for (let i = 0; i < 40; i++) {
    const lists: unknown[] = [undefined, null, 'nuts', {}, [], ['None'], ['nuts'], [3], [''], ['None', 'eggs'], [['nuts']], 0, true]; const list = lists[rnd(lists.length)];
    const row = [NEVER_ASKED, NONE, { ...SIGNED_UP, onboardingCompleted: false }, { ...NONE, equipment_access: null }, { ...NONE, dietary_pattern: '' }][rnd(5)];
    mockDb.clients = [c('a', 'Maya Chen', list, row)]; cache.clear();
    const v = await mount(MealPlanAssign); await fireEvent.press(await v.findByTestId('client-a')); await settle(5);
    const saysNone = note(v).join(' ').includes('named no food limits'); const isNone = Array.isArray(list) && ((list.length === 1 && list[0] === 'None') || (list.length === 0 && row === NONE));
    expect([JSON.stringify(list), saysNone]).toEqual([JSON.stringify(list), isNone]); await v.unmount();
  }
});
it('MealPicker with a client who ended among two', async () => {
  mockDb.clients = [c('a', 'Maya Chen', ['nuts'])]; mockDb.on = ['a', 'gone']; const v = await mount(MealPicker, { planId: 'p1' }); await waitFor(() => expect(note(v)).toEqual(['Maya: nut allergy.']));
});
