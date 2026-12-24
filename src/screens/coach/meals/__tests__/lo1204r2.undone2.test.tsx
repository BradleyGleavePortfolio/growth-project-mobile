/**
 * FOOD-LIMITS-M (owner #203-D113, option 1): a coach sees what a client cannot eat where a meal plan is given, written and
 * filled. The real pages, hooks and roster paging over a fake of the server's routes; the numbers are the order's points.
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
jest.mock('../../../../utils/coach/foodLimits', () => {
  const real = jest.requireActual('../../../../utils/coach/foodLimits');
  return { ...real, sayLimits: (eaters: never, everyone: never, short: never) => real.sayLimits(eaters, everyone, short) };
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
const VERA = client('c6', 'Vera Lind', [], { ...SIGNED_UP, dietary_pattern: 'vegan' });
const NINA = client('c7', 'Nina Shah', [], { ...SIGNED_UP, dietary_pattern: 'other' });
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

describe('4 the page to give', () => {
  it.each([
    ['named', 'c1', ['Maya’s food limits. Nut allergy, dairy allergy.', CHECK], 'Nut allergy, dairy allergy', 'Maya Chen, food limits: nut allergy, dairy allergy'],
    ['none', 'c2', ['Ben named no food limits.'], '', 'Ben Carter'],
    ['never asked', 'c3', ['Omar has not said yet what to avoid. Please ask first.'], 'Has not said yet what to avoid', 'Omar Reyes, has not said yet what to avoid'],
    ['not read', 'c4', ['Priya’s food limits could not be read.', 'Try again'], 'Could not be read', 'Priya Nair, food limits could not be read'],
  ])('%s: at the row before the press, on top as soon as the client is picked; the button is not touched', async (_, id, lines, atRow, spoken) => {
    const view = await mount(MealPlanAssign);
    const row = await view.findByTestId(`client-${id}`);
    await settle();
    expect(row.props.accessibilityLabel).toBe(spoken);
    expect(text(view, `client-${id}`)).toBe(`${spoken.split(',')[0]}${atRow}`);
    expect(note(view)).toEqual([]);
    await fireEvent.press(row);
    await says(view, lines);
    expect(view.getByTestId('assign-submit').props.accessibilityState.disabled).toBe(false);
  });

  it('with sixty clients the words stand at the row the finger is on', async () => {
    mockDb.clients = [...Array.from({ length: 57 }, (_, i) => ({ ...BEN, id: `x${i}`, name: `Ben ${String(i).padStart(2, '0')}` })), MAYA, OMAR, PRIYA];
    const view = await mount(MealPlanAssign);
    await view.findByTestId('client-c1');
    expect(text(view, 'client-c1')).toBe('Maya ChenNut allergy, dairy allergy');
    expect(rosterReads()).toBe(1);
  });

  it('before the read is back nothing is claimed, and an older "none" is not said either', async () => {
    mockDb.hang = 'roster';
    let view = await mount(MealPlanAssign);
    await settle();
    expect(view.queryByText(/food limits/i)).toBeNull();
    await view.unmount();
    cache.clear();
    cache.setQueryData(programKeys.clients, [{ id: 'c2', name: 'Ben Carter', email: '', limits: { kind: 'none' } }, { id: 'c9', name: 'Zoe Hart', email: '' }]);
    view = await mount(MealPlanAssign);
    for (const id of ['c2', 'c9']) {
      await fireEvent.press(view.getByTestId(`client-${id}`));
      await settle();
      expect([note(view), view.queryByText('Could not be read')]).toEqual([[], null]);
    }
  });
});

it('the note is seen: it stands on the gold of the drawing; the quiet line and the one line where the meal is chosen have no ground', async () => {
  const ground = (view: View) => (StyleSheet.flatten(view.getByTestId('food-limits').props.style) as { backgroundColor?: string }).backgroundColor;
  mockDb.on = ['c1'];
  let view = await mount(MealPlanAssign);
  for (const [id, gold] of [['c1', '#F6E9C6'], ['c3', '#F6E9C6'], ['c4', '#F6E9C6'], ['c2', undefined]] as const) {
    await fireEvent.press(await view.findByTestId(`client-${id}`));
    await waitFor(() => expect([id, ground(view)]).toEqual([id, gold]));
  }
  await view.unmount();
  view = await mount(MealPicker);
  await says(view, ['Maya: nut allergy, dairy allergy.']);
  expect(ground(view)).toBeUndefined();
});

describe('1 the way of eating counts wherever a client’s food limits stand', () => {
  beforeEach(() => { Object.assign(mockDb, { clients: [VERA, NINA], ownWords: { c7: answers('Nothing') } }); });
  it('the page to give: the row and the note', async () => {
    const view = await mount(MealPlanAssign);
    const row = await view.findByTestId('client-c6');
    expect([row.props.accessibilityLabel, text(view, 'client-c6')]).toEqual(['Vera Lind, food limits: vegan', 'Vera LindVegan']);
    await fireEvent.press(row);
    await says(view, ['Vera’s food limits. Vegan.', CHECK]);
    await fireEvent.press(view.getByTestId('client-c7'));
    await settle();
    await says(view, ['Nina’s food limits. Something else, ask Nina what it is.', CHECK]);
  });
  it('the plan page and the one line where the meal is chosen', async () => {
    mockDb.on = ['c6'];
    await says(await mount(DayPlanBuilder), ['Vera’s food limits. Vegan.', CHECK]);
    await says(await mount(MealPicker), ['Vera: vegan.']);
  });
  it('the count', async () => {
    mockDb.clients = Array.from({ length: 6 }, (_, i) => ({ ...(i < 5 ? VERA : BEN), id: `v${i}`, name: `Vera${i} Test` }));
    mockDb.on = mockDb.clients.map((c) => c.id);
    await says(await mount(DayPlanBuilder), ['5 of 6 have food limits.', CHECK]);
  });
});

describe('8 fresh', () => {
  it('opened a second time, while the clients are read again, the count is still over all who follow the plan (LS lens)', async () => {
    mockDb.clients = Array.from({ length: 12 }, (_, i) => ({ ...(i < 3 ? MAYA : i < 5 ? OMAR : BEN), id: `x${i}`, name: `Client${i} Test` }));
    mockDb.on = [...mockDb.clients.map((c) => c.id), 'gone'];
    let view = await mount(DayPlanBuilder);
    await says(view, ['3 of 12 have food limits. 2 have not said yet.', CHECK]);
    await view.unmount();
    mockDb.hang = 'roster';
    view = await mount(DayPlanBuilder);
    await view.findByText('13 clients follow this plan');
    await settle();
    expect(note(view)).toEqual(['3 of 12 have food limits. 2 have not said yet.', CHECK]);
  });


  it('an allergy named while the page is open is there when the coach comes back to it', async () => {
    const view = await mount(MealPlanAssign);
    await fireEvent.press(await view.findByTestId('client-c2'));
    await says(view, ['Ben named no food limits.']);
    mockDb.clients = [MAYA, { ...BEN, profile: { ...BEN.profile, dietary_restrictions: ['Nut Allergy'] } }];
    await back();
    await says(view, ['Ben’s food limits. Nut allergy.', CHECK]);
  });

  it('a failed read keeps the older names and says so, before a client is picked too; Try again shows that it reads', async () => {
    const view = await mount(MealPlanAssign);
    await view.findByText('Nut allergy, dairy allergy');
    mockDb.fail = 'roster';
    await back();
    await says(view, ['Food limits. This may be out of date.', 'Try again']);
    await fireEvent.press(view.getByTestId('client-c1'));
    await says(view, ['Maya’s food limits. Nut allergy, dairy allergy.', CHECK, OLD, 'Try again']);
    await fireEvent.press(view.getByTestId('client-c2'));
    await says(view, ['Ben named no food limits.', OLD, 'Try again']);
    Object.assign(mockDb, { fail: '', hang: 'roster' });
    await fireEvent.press(view.getByText('Try again'));
    await waitFor(() => expect(view.getByLabelText('Try again').props.accessibilityState).toMatchObject({ disabled: true, busy: true }));
    mockDb.hang = '';
    await act(async () => { await cache.refetchQueries({ queryKey: programKeys.clients }); });
    await says(view, ['Ben named no food limits.']);
  });

  it('a roster that breaks off on its third page is not shown in part', async () => {
    mockDb.clients = Array.from({ length: 45 }, (_, i) => ({ ...MAYA, id: `x${i}`, name: `Client ${i}` }));
    mockDb.on = ['x1'];
    mockDb.fail = 'roster x39';
    const view = await mount(DayPlanBuilder);
    await says(view, ['The food limits could not be read.', 'Try again']);
  });
});

describe('5 the plan page', () => {
  it('9 nobody follows it: nothing is said and the roster is not read', async () => {
    const view = await mount(DayPlanBuilder);
    await view.findByText('Chicken pesto bowl');
    await settle();
    await back();
    expect([note(view), rosterReads()]).toEqual([[], 0]);
  });

  const twelve = Array.from({ length: 12 }, (_, i) => ({ ...(i < 7 ? MAYA : i < 9 ? OMAR : BEN), id: `x${i}`, name: `Client${i} Test` }));
  it.each<[string, Row[], string[], string[]]>([
    ['one', [MAYA], ['c1'], ['Maya’s food limits. Nut allergy, dairy allergy.', CHECK]],
    ['four', [MAYA, BEN, OMAR, ANA], ['c1', 'c2', 'c3', 'c5'], ['Food limits. Ana: gluten-free, something else (“kiwi”). Maya: nut allergy, dairy allergy. Omar has not said yet.', CHECK]],
    ['four without limits', [0, 1, 2, 3].map((i) => ({ ...BEN, id: `b${i}` })), ['b0', 'b1', 'b2', 'b3'], ['No food limits named.']],
    ['twelve', twelve, twelve.map((c) => c.id), ['7 of 12 have food limits. 2 have not said yet.', CHECK]],
    ['three, one of them ended', [MAYA, OMAR], ['c1', 'gone', 'c3'], ['Food limits. Maya: nut allergy, dairy allergy. Omar has not said yet.', CHECK]],
    ['one, who has ended', [MAYA], ['gone'], []],
  ])('%s who follow it', async (_, clients, on, lines) => {
    Object.assign(mockDb, { clients, on });
    const view = await mount(DayPlanBuilder);
    await view.findByText(`${on.length} client${on.length === 1 ? ' follows' : 's follow'} this plan`);
    await settle();
    await says(view, lines);
  });

  it('who follows it cannot be read: it says so, and Try again reads that', async () => {
    Object.assign(mockDb, { on: ['c1'], fail: '/coach/daily-meal-plans/p1/assignments' });
    const view = await mount(DayPlanBuilder);
    await says(view, ['The food limits could not be read.', 'Try again']);
    mockDb.fail = '';
    await fireEvent.press(view.getByText('Try again'));
    await says(view, ['Maya’s food limits. Nut allergy, dairy allergy.', CHECK]);
  });
});

describe('5 where the meal is chosen, one line', () => {
  it.each<[string, string[], string[]]>([
    ['two', ['c1', 'c3', 'c2'], ['Maya: nut allergy, dairy allergy. Omar has not said yet.']],
    ['one without limits', ['c2'], []],
    ['nobody', [], []],
  ])('%s', async (_, on, lines) => {
    mockDb.on = on;
    const view = await mount(MealPicker);
    await view.findByTestId('pick-m1');
    await settle();
    await says(view, lines);
  });
  it('a failed read is said there too', async () => {
    Object.assign(mockDb, { on: ['c2'], fail: 'roster' });
    await says(await mount(MealPicker), ['The food limits could not be read.', 'Try again']);
  });
});

describe('7 something else', () => {
  it('its text is read once, for that client alone, and stays out of the saved cache; at the row the word alone', async () => {
    const view = await mount(MealPlanAssign);
    await fireEvent.press(await view.findByTestId('client-c5'));
    await says(view, ['Ana’s food limits. Gluten-free, something else (“kiwi”).', CHECK]);
    expect(view.getByTestId('client-c5').props.accessibilityLabel).toBe('Ana Lopez, food limits: gluten-free, something else');
    await fireEvent.press(view.getByTestId('client-c1'));
    await fireEvent.press(view.getByTestId('client-c5'));
    await settle();
    expect(mockDb.log.filter((k) => k.endsWith('/consultation'))).toEqual(['/coach/clients/c5/consultation']);
    expect(cache.getQueryCache().find({ queryKey: ['coach', 'consultation', 'c5'] })?.meta).toEqual({ persist: false });
  });

  it.each(['fail', 'hang'] as const)('it says to ask when the answers %s', async (how) => {
    mockDb[how] = '/coach/clients/c5/consultation';
    const view = await mount(MealPlanAssign);
    await fireEvent.press(await view.findByTestId('client-c5'));
    await settle();
    await says(view, ['Ana’s food limits. Gluten-free, something else, ask Ana what it is.', CHECK]);
  });

  it('from five on nobody is named and no answers are read', async () => {
    mockDb.clients = Array.from({ length: 5 }, (_, i) => ({ ...ANA, id: `a${i}` }));
    mockDb.on = mockDb.clients.map((c) => c.id);
    await says(await mount(DayPlanBuilder), ['5 of 5 have food limits.', CHECK]);
    expect(mockDb.log.filter((k) => k.endsWith('/consultation'))).toEqual([]);
  });
});
