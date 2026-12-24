/** LO lens, throwaway attacks on #1204: real pages, hooks and paging over a fake server. */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ALL_THREE, EATS_EVERYTHING, HOME_SETUP, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import { programKeys } from '../../../../hooks/usePrograms';
import { foodLimitsOf, ownWords, sayLimits, limitsSpoken, limitsAtRow } from '../../../../utils/coach/foodLimits';

type Row = Record<string, any>;
const mockDb = { clients: [] as Row[], on: [] as Row[], words: {} as Record<string, unknown>, fail: '', hang: '', log: [] as string[] };
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn(), popTo: jest.fn(), dispatch: jest.fn() };
const mockFocus = new Set<() => unknown>();
const mockMeal = { id: 'm1', name: 'Chicken pesto bowl', description: null, calories_kcal: 610, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', coach_id: 'k', name: 'Lean week', notes: null, archived_at: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
const mockPosts: unknown[] = [];
function mockAnswer(key: string, data: () => unknown): Promise<{ data: unknown }> {
  mockDb.log.push(key);
  if (mockDb.hang && key.startsWith(mockDb.hang)) return new Promise(() => undefined);
  return mockDb.fail && key.startsWith(mockDb.fail) ? Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true })) : Promise.resolve({ data: data() });
}
const mockGet = (url: string) => mockAnswer(url, () => {
  if (url.endsWith('/assignments')) return mockDb.on.map((a) => ({ id: a.id, daily_meal_plan_id: 'p1', client_id: a.id, starts_on: a.from ?? '2026-10-01T00:00:00.000Z', ends_on: a.to ?? null }));
  if (url.endsWith('/consultation')) return mockDb.words[url.split('/')[3]];
  if (url.startsWith('/coach/clients/')) return null;
  return url === '/coach/meal-templates' ? [mockMeal] : url === '/coach/daily-meal-plans' ? [mockPlan] : mockPlan;
});
jest.mock('../../../../services/api', () => ({ __esModule: true, foodApi: {}, default: { get: (u: string) => mockGet(u), post: async (_: string, b: unknown) => { mockPosts.push(b); return { data: {} }; } }, coachApi: {
  getClients: (_: string, after: string | undefined, take: number) => mockAnswer(`roster ${after ?? ''}`, () => {
    const from = after ? mockDb.clients.findIndex((c) => c.id === after) + 1 : 0;
    return mockDb.clients.slice(from, from + take);
  }),
} }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, usePreventRemove: () => undefined,
  useFocusEffect: (effect: () => () => void) => require('react').useEffect(() => { mockFocus.add(effect); const off = effect(); return () => { mockFocus.delete(effect); off?.(); }; }, [effect]) }));

import DayPlanBuilder from '../DayPlanBuilderScreen';
import MealPicker from '../MealPickerScreen';
import MealPlanAssign from '../MealPlanAssignScreen';

const client = (id: string, name: string, dietary_restrictions: unknown, row: object = SIGNED_UP) =>
  ({ id, name, email: `${id}@example.com`, archived_at: null, profile: { ...row, dietary_restrictions } });
const MAYA = client('c1', 'Maya Chen', ['nuts', 'dairy']);
const BEN = client('c2', 'Ben Carter', [], { ...SIGNED_UP, ...ALL_THREE });
const OMAR = client('c3', 'Omar Reyes', [], NEVER_ASKED);
const CHECK = 'The app does not check the meals. Please look at each one.';
let cache: QueryClient;
const mount = (Page: React.ComponentType<any>, params: Row = { planId: 'p1' }) =>
  render(<QueryClientProvider client={cache}><Page route={{ params }} navigation={mockNav} /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof mount>>;
type Node = { type: string; props: Row; children: Array<Node | string> };
const read = (node: Node | string): string => (typeof node === 'string' ? node : (node.children ?? []).map(read).join(''));
const linesOf = (node: Node | string): string[] => (typeof node === 'string' ? [] : node.type === 'Text' ? [read(node)] : (node.children ?? []).flatMap(linesOf));
const note = (view: View): string[] => { const box = view.queryByTestId('food-limits') as unknown as Node | null; return box ? linesOf(box).filter((l) => l.length > 1) : []; };
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const back = () => act(async () => { mockFocus.forEach((f) => f()); });

beforeEach(() => {
  jest.clearAllMocks(); mockPosts.length = 0;
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  Object.assign(mockDb, { clients: [MAYA, BEN, OMAR], on: [], words: {}, fail: '', hang: '', log: [] });
});
afterEach(() => cache.clear());

it.each<[string, unknown, string]>([
  ['1 sign-up done: nuts and kiwi', { ...SIGNED_UP, dietary_restrictions: ['nuts', 'other'] }, 'named'],
  ['2 sign-up done: Nothing, trains at a gym', { ...SIGNED_UP, ...EATS_EVERYTHING }, 'none'],
  ['3 sign-up left before the food question', { ...SIGNED_UP, dietary_restrictions: [], dietary_pattern: null, onboardingCompleted: false }, 'not_said'],
  ['4 sign-up left after the food question, Nothing', { ...SIGNED_UP, dietary_restrictions: [], onboardingCompleted: false }, 'not_said'],
  ['5 sign-up left after the food question, nuts', { ...SIGNED_UP, dietary_restrictions: ['nuts'], onboardingCompleted: false }, 'named'],
  ['6 Edit profile: None', { ...SIGNED_UP, ...HOME_SETUP, dietary_restrictions: ['None'] }, 'none'],
  ['7 Edit profile: None taken out again, an empty list', { ...SIGNED_UP, dietary_restrictions: [] }, 'none'],
  ['8 an empty row, only a date of birth saved', { date_of_birth: '1990-01-01', dietary_restrictions: [], equipment_access: [], onboardingCompleted: false, dietary_pattern: null }, 'not_said'],
  ['9 {} with no field', {}, 'unread'],
  ['10 the server did not send a profile', undefined, 'unread'],
  ['11 NONE in capitals beside a space', { ...SIGNED_UP, dietary_restrictions: ['NONE', ' '] }, 'none'],
  ['12 an object in place of the list', { ...SIGNED_UP, dietary_restrictions: { 0: 'nuts' } }, 'unread'],
])('profiles: %s', (_, profile, kind) => expect(foodLimitsOf(profile).kind).toBe(kind));

it('C the count while an older roster is on the page and the new read runs names everyone who follows the plan', async () => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({ ...(i < 7 ? MAYA : BEN), id: `x${i}`, name: `Client${i} Test` }));
  Object.assign(mockDb, { clients: twelve, on: twelve });
  let view = await mount(DayPlanBuilder);
  await waitFor(() => expect(note(view)).toEqual(['7 of 12 have food limits.', CHECK]));
  await view.unmount();
  mockDb.hang = 'roster'; // the next read is under way
  view = await mount(DayPlanBuilder);
  await view.findByText('12 clients follow this plan');
  await settle();
  process.stdout.write(`LO-MEASURE while reading: ${JSON.stringify(note(view))}\n`);
  expect(note(view)[0] ?? '').not.toMatch(/of 7 have/);
});

it('two follow, one with limits and one with none: before and after the read', async () => {
  mockDb.on = [{ id: 'c1' }, { id: 'c2' }];
  let view = await mount(DayPlanBuilder);
  await waitFor(() => expect(note(view)[0]).toBe('Food limits. Maya: nut allergy, dairy allergy.'));
  await view.unmount(); mockDb.hang = 'roster';
  view = await mount(DayPlanBuilder); await settle();
  process.stdout.write(`LO-MEASURE two, while reading: ${JSON.stringify(note(view))}\n`);
});

it('a run that is over is not counted, one that starts later is', async () => {
  mockDb.on = [{ id: 'c1', to: '2026-10-05T00:00:00.000Z' }, { id: 'c3', from: '2099-01-01T00:00:00.000Z' }];
  const view = await mount(DayPlanBuilder);
  await waitFor(() => expect(note(view)).toEqual(['Omar has not said yet what to avoid. Please ask first.']));
});

it('the plan is given: the press sends the client and nothing of the limits; the words were at the row and on top', async () => {
  const view = await mount(MealPlanAssign);
  await fireEvent.press(await view.findByTestId('client-c1'));
  await waitFor(() => expect(note(view)).toEqual(['Maya’s food limits. Nut allergy, dairy allergy.', CHECK]));
  await fireEvent.press(view.getByTestId('assign-submit')); await settle();
  expect(JSON.stringify(mockPosts)).not.toMatch(/allergy|limit/);
  expect(mockPosts.length).toBe(1);
});

it('a client answers "Something else" with quotes and 140 letters: whole on the page, in no key, in no log', async () => {
  const spy = (['log', 'warn', 'error', 'info'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
  const own = `raw "red" onion, and ${'k'.repeat(118)}`;
  mockDb.clients = [client('c5', 'Ana Lopez', ['other'])];
  mockDb.words = { c5: { version: 'v1', revision: 1, revision_cause: 'submit', submitted_at: null, saved_at: '2026-12-01T00:00:00.000Z', consent: { version: null, agreed_at: null },
    chapters: [{ key: 'nutrition', title: 'Nutrition', answers: [{ screen: 'N2', question: 'q', answer_label: `Something else. "${own}"` }] }], screening: { any_yes: false, items: [] } } };
  const view = await mount(MealPlanAssign);
  await fireEvent.press(await view.findByTestId('client-c5'));
  await waitFor(() => expect(note(view)[0]).toBe(`Ana’s food limits. Something else (“${own}”).`));
  expect(JSON.stringify(cache.getQueryCache().getAll().map((q) => q.queryKey))).not.toMatch(/onion/);
  expect(JSON.stringify(spy.map((s) => s.mock.calls))).not.toMatch(/onion/);
  spy.forEach((s) => s.mockRestore());
});

it('what VoiceOver meets on the page to give, in order', async () => {
  const view = await mount(MealPlanAssign);
  await fireEvent.press(await view.findByTestId('client-c1')); await settle();
  const out: string[] = [];
  const walk = (n: Node | string) => { if (typeof n === 'string') return; const p = n.props ?? {};
    if (p.accessibilityRole === 'radio' || p.accessibilityRole === 'button') { out.push(`[${p.accessibilityRole}] ${p.accessibilityLabel ?? read(n)}${p.accessibilityState?.checked ? ', chosen' : ''}`); return; }
    if (n.type === 'Text') { out.push(read(n)); return; } (n.children ?? []).forEach(walk); };
  walk(view.toJSON() as unknown as Node);
  process.stdout.write(`LO-MEASURE voice: ${JSON.stringify(out)}\n`);
  expect(out).toContain('[radio] Maya Chen, food limits: nut allergy, dairy allergy, chosen');
});

it('names: no name at all, one word, an address, two spaces', () => {
  const e = (name: string) => ({ id: name, name, limits: foodLimitsOf({ ...SIGNED_UP, dietary_restrictions: ['nuts'] }) });
  for (const name of ['Unnamed client', 'Cher', 'nina@example.com', 'Maya  Chen']) process.stdout.write(`LO-MEASURE name: ${sayLimits([e(name)], [name]).lead}\n`);
  expect(ownWords({ chapters: [] })).toBeUndefined();
  expect([limitsSpoken({ kind: 'none' }), limitsAtRow({ kind: 'none' })]).toEqual([undefined, undefined]);
});

it('back into view with a changed answer on the meal page', async () => {
  mockDb.on = [{ id: 'c2' }];
  const view = await mount(MealPicker);
  await view.findByTestId('pick-m1'); await settle();
  expect(note(view)).toEqual([]);
  mockDb.clients = [{ ...BEN, profile: { ...BEN.profile, dietary_restrictions: ['Sesame'] } }];
  await back(); await settle();
  expect(note(view)).toEqual(['Ben: sesame.']);
});
