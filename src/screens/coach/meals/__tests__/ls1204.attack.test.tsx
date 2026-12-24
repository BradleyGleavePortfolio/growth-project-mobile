/**
 * LS lens, growth-project-mobile#1204: every way to read an empty answer as "none", over the same fake of the server's
 * routes as foodLimits.pages.test.tsx.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import { programKeys } from '../../../../hooks/usePrograms';

type Row = Record<string, any>;
const mockDb = { clients: [] as Row[], on: [] as string[], ownWords: {} as Record<string, unknown>, fail: '', hang: '', log: [] as string[] };
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn(), popTo: jest.fn(), dispatch: jest.fn() };
const mockFocus = new Set<() => unknown>();
const mockMeal = { id: 'm1', name: 'Chicken pesto bowl', description: null, calories_kcal: 610, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', coach_id: 'k', name: 'Lean week', notes: null, archived_at: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
function mockAnswer(key: string, data: () => unknown): Promise<{ data: unknown }> {
  mockDb.log.push(key);
  if (mockDb.hang && key.startsWith(mockDb.hang)) return new Promise(() => undefined);
  return mockDb.fail && key.startsWith(mockDb.fail) ? Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true })) : Promise.resolve({ data: data() });
}
/** Backend main: GET /coach/clients pages by the last row's id and sends each row with its whole profile. */
const mockGet = (url: string) => mockAnswer(url, () => {
  if (url.endsWith('/assignments')) return mockDb.on.map((id) => ({ id, daily_meal_plan_id: 'p1', client_id: id, starts_on: '2026-10-01T00:00:00.000Z', ends_on: null }));
  if (url.endsWith('/consultation')) return mockDb.ownWords[url.split('/')[3]];
  if (url.startsWith('/coach/clients/')) return null;
  return url === '/coach/meal-templates' ? [mockMeal] : url === '/coach/daily-meal-plans' ? [mockPlan] : mockPlan;
});
jest.mock('../../../../services/api', () => ({ __esModule: true, foodApi: {}, default: { get: (u: string) => mockGet(u) }, coachApi: {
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
const PRIYA = client('c4', 'Priya Nair', undefined);
const ANA = client('c5', 'Ana Lopez', ['gluten', 'other']);
const answers = (answer_label: string) => ({
  version: 'v1', revision: 1, revision_cause: 'submit', submitted_at: null, saved_at: '2026-12-01T00:00:00.000Z', consent: { version: null, agreed_at: null },
  chapters: [{ key: 'nutrition', title: 'Nutrition', answers: [{ screen: 'N2', question: 'q', answer_label }] }], screening: { any_yes: false, items: [] },
});
const CHECK = 'The app does not check the meals. Please look at each one.';
const OLD = 'This may be out of date.';

let cache: QueryClient;
const mount = (Page: React.ComponentType<any>, params: Row = { planId: 'p1' }) =>
  render(<QueryClientProvider client={cache}><Page route={{ params }} navigation={mockNav} /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof mount>>;
type Node = { type: string; children: Array<Node | string> };
const read = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(read).join(''));
const linesOf = (node: Node | string): string[] => (typeof node === 'string' ? [] : node.type === 'Text' ? [read(node)] : node.children.flatMap(linesOf));
/** Each line of the note as it reads (an icon is one letter of its own font); [] while nothing is said. */
const note = (view: View): string[] => {
  const box = view.queryByTestId('food-limits') as unknown as Node | null;
  return box ? linesOf(box).filter((line) => line.length > 1) : [];
};
const text = (view: View, id: string) => read(view.getByTestId(id) as unknown as Node);
const says = (view: View, lines: string[]) => waitFor(() => expect(note(view)).toEqual(lines));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const back = () => act(async () => { mockFocus.forEach((f) => f()); });
const rosterReads = () => mockDb.log.filter((k) => k === 'roster ').length;

beforeEach(() => {
  jest.clearAllMocks();
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  Object.assign(mockDb, { clients: [MAYA, BEN, OMAR, PRIYA, ANA], on: [], ownWords: { c5: answers('Gluten, Something else. "kiwi"') }, fail: '', hang: '', log: [] });
});
afterEach(() => cache.clear());


const VEGAN = client('v1', 'Vera Lind', [], { ...SIGNED_UP, dietary_pattern: 'vegan' });
const VEGGIE = client('v2', 'Vito Marsh', ['nuts'], { ...SIGNED_UP, dietary_pattern: 'vegetarian' });

describe('B1 the way of eating a client picked at sign-up (N1: Vegetarian, Vegan, Pescatarian) is a food limit', () => {
  it('give: a client who said Vegan and then Nothing did not "name no food limits"', async () => {
    mockDb.clients = [VEGAN];
    const view = await mount(MealPlanAssign);
    await fireEvent.press(await view.findByTestId('client-v1'));
    await settle();
    expect(note(view).join(' ')).not.toContain('named no food limits');
    expect(note(view).join(' ')).toMatch(/vegan/i);
  });
  it('write: the plan page of that client does not say it either', async () => {
    Object.assign(mockDb, { clients: [VEGAN], on: ['v1'] });
    const view = await mount(DayPlanBuilder);
    await view.findByText('1 client follows this plan');
    await settle();
    expect(note(view).join(' ')).not.toContain('named no food limits');
  });
  it('fill: where the meal is chosen something is said of that client', async () => {
    Object.assign(mockDb, { clients: [VEGAN], on: ['v1'] });
    const view = await mount(MealPicker);
    await view.findByTestId('pick-m1');
    await settle();
    expect(note(view).join(' ')).toMatch(/vegan/i);
  });
  it('Vegan picked and the question of the foods still to come: has not said yet, not a finished list', async () => {
    mockDb.clients = [client('v3', 'Vic Moss', [], { ...SIGNED_UP, dietary_pattern: 'vegan', onboardingCompleted: false, equipment_access: [] })];
    const view = await mount(MealPlanAssign);
    await fireEvent.press(await view.findByTestId('client-v3'));
    await says(view, ['Vic has not said yet what to avoid. Please ask first.']);
  });
  it('a vegetarian with a nut allergy: both are named', async () => {
    mockDb.clients = [VEGGIE];
    const view = await mount(MealPlanAssign);
    await view.findByTestId('client-v2');
    await settle();
    expect(text(view, 'client-v2')).toMatch(/vegetarian/i);
  });
});

describe('C the count while an older roster is read again', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({ ...(i < 3 ? MAYA : i < 5 ? OMAR : BEN), id: `x${i}`, name: `Client${i} Test` }));
  it('3 of 12, never 3 of 5: the page is opened a second time and the read hangs', async () => {
    Object.assign(mockDb, { clients: twelve, on: twelve.map((c) => c.id) });
    let view = await mount(DayPlanBuilder);
    await says(view, ['3 of 12 have food limits. 2 have not said yet.', CHECK]);
    await view.unmount();
    mockDb.hang = 'roster';
    view = await mount(DayPlanBuilder);
    await view.findByText('12 clients follow this plan');
    await settle();
    expect(note(view).join(' ')).not.toContain('3 of 5');
  });
});

describe('held', () => {
  it('the text of one client never stands under the name of another: two with something else, one read hangs, one fails, one is not on file', async () => {
    const two = [ANA, client('c6', 'Bo Quist', ['other']), client('c7', 'Cy Rand', ['other', 'soy']), client('c8', 'Di Sol', ['other'])];
    Object.assign(mockDb, { clients: two, on: ['c5', 'c6', 'c7', 'c8'], hang: '/coach/clients/c6/consultation', fail: '/coach/clients/c7/consultation',
      ownWords: { c5: answers('Gluten, Something else. "kiwi"'), c8: answers('Something else. "raw "egg" !"') } });
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
    const view = await mount(DayPlanBuilder);
    await settle(); await settle();
    const said = spies.flatMap((s) => s.mock.calls.flat().map(String)).join(' ');
    spies.forEach((s) => s.mockRestore());
    expect(note(view)[0]).toBe('Food limits. Ana: gluten-free, something else (\u201Ckiwi\u201D). Bo: something else, ask Bo what it is. Cy: soy, something else, ask Cy what it is. Di: something else (\u201Craw "egg" !\u201D).');
    expect(said).not.toMatch(/kiwi|raw "egg"/);
    expect(JSON.stringify(cache.getQueryCache().getAll().map((q) => q.queryKey))).not.toMatch(/kiwi|egg/);
  });

  it('client after client on the page to give: note and row always speak of the same one', async () => {
    const view = await mount(MealPlanAssign);
    await view.findByTestId('client-c1');
    await settle();
    for (const [id, first] of [['c1', 'Maya'], ['c2', 'Ben'], ['c5', 'Ana'], ['c3', 'Omar'], ['c4', 'Priya'], ['c1', 'Maya']] as const) {
      await fireEvent.press(view.getByTestId(`client-${id}`));
      await settle();
      expect(note(view)[0].startsWith(first)).toBe(true);
    }
  });

  it('ten profiles of the reviewer: none stands only for an answer', async () => {
    const row = (dietary_restrictions: unknown, more: object = {}) => ({ ...SIGNED_UP, dietary_restrictions, ...more });
    const cases: [string, unknown, string][] = [
      ['nothing beside None', row(['nothing', 'None']), 'named no food limits'],
      ['none in small letters', row(['none']), 'named no food limits'],
      ['an object for a list', row({ 0: 'nuts' }), 'could not be read'],
      ['a number for a profile', 7, 'could not be read'],
      ['an empty profile', {}, 'could not be read'],
      ['a list with null in it', row([null, 'nuts']), 'could not be read'],
      ['finished, no equipment', row([], { equipment_access: [] }), 'has not said yet'],
      ['finished is null', row([], { onboardingCompleted: null }), 'has not said yet'],
      ['equipment missing', row([], { equipment_access: undefined }), 'has not said yet'],
      ['nut allergy in capitals, with a space', row([' NUTS ']), 'Nut allergy'],
      ['peanuts and nuts are two', row(['peanuts', 'nuts']), 'Peanut allergy, nut allergy'],
    ];
    mockDb.clients = cases.map(([, profile], i) => ({ id: `r${i}`, name: `R${i} Test`, email: '', archived_at: null, profile }));
    const view = await mount(MealPlanAssign);
    await view.findByTestId('client-r0');
    const got: string[] = [];
    for (let i = 0; i < cases.length; i += 1) {
      await fireEvent.press(view.getByTestId(`client-r${i}`));
      await settle();
      if (!note(view).join(' ').includes(cases[i][2])) got.push(`${cases[i][0]}: ${note(view).join(' ')}`);
    }
    expect(got).toEqual([]);
  });

  it('an older roster and a second page that fails: older names, marked; the client who joined since is not claimed', async () => {
    mockDb.clients = Array.from({ length: 25 }, (_, i) => ({ ...BEN, id: `y${i}`, name: `Y${i} Test` }));
    mockDb.on = ['y1', 'new'];
    const view = await mount(DayPlanBuilder);
    await says(view, ['Y1 named no food limits.']);
    mockDb.fail = 'roster y19';
    await back();
    await says(view, ['Y1 named no food limits.', OLD, 'Try again']);
  });

  it('press before the read is back: an older roster is on the page, the button is not slowed', async () => {
    cache.setQueryData(programKeys.clients, [{ id: 'c1', name: 'Maya Chen', email: '', limits: { kind: 'named', names: ['nut allergy'] } }]);
    mockDb.hang = 'roster';
    const view = await mount(MealPlanAssign);
    await fireEvent.press(await view.findByTestId('client-c1'));
    await settle();
    expect(note(view)[0]).toBe('Maya\u2019s food limits. Nut allergy.');
    expect(view.getByTestId('assign-submit').props.accessibilityState.disabled).toBe(false);
  });
});
