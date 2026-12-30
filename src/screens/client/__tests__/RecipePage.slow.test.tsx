/**
 * RECIPES-READY-M: a recipe opened from the list on a slow or broken line. The phone has its ingredients in the list's copy, so they are
 * never gone: quiet lines for two seconds at most, or until the first try has failed, and never again while the page stands. What a recipe
 * is said to hold is always of the same read as the ingredients beside it. The whole clock is played, and a read is sent as the app sends it:
 * three tries, the second a second after the first, the third two seconds after that (services/queryClient.ts).
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RecipeDetailScreen from '../RecipeDetailScreen';

const mockOn: Record<string, (() => void)[]> = { blur: [], focus: [] };
const mockNav = { goBack: jest.fn(), navigate: jest.fn(), isFocused: () => true, addListener: (event: string, run: () => void) => { mockOn[event].push(run); return () => { mockOn[event] = mockOn[event].filter((own) => own !== run); }; } };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: { recipeId: 'r1' } }), useFocusEffect: () => undefined, useIsFocused: () => true }));
const mockApi = { recipe: jest.fn(), save: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, recipesApi: { getById: () => mockApi.recipe(), save: () => mockApi.save() }, listsApi: {}, foodApi: {}, logApi: {} }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

const OLD = ['1/2 cup onion (80 g), diced', '1 cup rice (180 g)'], NEW = ['1/2 cup onion (80 g), diced', '1 cup rice (180 g)', '2 tbsp peanut butter (32 g)'];
/** As GET /recipes sends it. */
const listed = { id: 'r1', title: 'Skillet', library_key: 'tgp/skillet', created_by_id: null, prep_time_min: 20, cook_time_min: 25, servings: 4, calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4, tags: ['dinner'],
  ingredients: OLD, instructions: ['Heat the oil.'], allergens: ['dairy'], allergens_may_contain: [], allergens_declared: true };
const PARTS = [{ name: 'onion', amount: '1/2 cup', note: 'diced', grams: 80, quantity: 0.5, unit: 'cup' }, { name: 'rice', amount: '1 cup', note: null, grams: 180, quantity: 1, unit: 'cup' }, { name: 'peanut butter', amount: '2 tbsp', note: null, grams: 32, quantity: 2, unit: 'tbsp' }];
/** As GET /recipes/:id sends it: the same recipe, and one that holds peanuts since the list was read. */
const same = { ...listed, isSaved: false, ingredient_lines: PARTS.slice(0, 2) };
const newer = { ...listed, isSaved: false, ingredients: NEW, ingredient_lines: PARTS, allergens: ['peanuts', 'dairy'] };

const quiet = () => screen.queryByLabelText('Loading ingredients') !== null;
const whole = () => OLD.filter((line) => screen.queryByText(line) !== null).length;
const rows = () => PARTS.filter(({ name, amount }) => screen.queryByLabelText(new RegExp(`^${name}, ${amount}`, 'i')) !== null).length;
const link = () => screen.queryByRole('button', { name: 'Add ingredients to grocery list' }) !== null;
/** What the page shows where the ingredients stand, and the sentence of the allergens over it. */
const now = () => [quiet() ? 'quiet' : rows() ? `${rows()} rows` : `${whole()} lines`, screen.getByText(/^Contains /).props.children];
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const down = () => Promise.reject(new Error('Network Error'));
const mockFront = new Set<(state: 'active') => void>();
const unlock = () => act(async () => { [...mockFront].forEach((run) => run('active')); await jest.advanceTimersByTimeAsync(1); });

let client: QueryClient;
async function open(copies: [unknown[], unknown][] = [[['recipes'], [listed]]]) {
  client = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: (attempt) => 1000 * 2 ** attempt, gcTime: Infinity } } });
  copies.forEach(([key, data]) => client.setQueryData(key, data));
  await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>);
  await pass(1);
}
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 4, 17, 42) });
  jest.clearAllMocks();
  mockFront.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((event: string, run: () => void) => { if (event === 'change') mockFront.add(run); return { remove: () => mockFront.delete(run) }; }) as never);
});
afterEach(() => { client.clear(); jest.useRealTimers(); });

it('a line that hangs: quiet lines for two seconds, then the lines the phone has and the way to the grocery list, then the rows', async () => {
  let answer: (value: { data: object }) => void = () => undefined;
  mockApi.recipe.mockReturnValue(new Promise((done) => { answer = done; }));
  await open();
  expect([now(), link()]).toEqual([['quiet', 'Contains dairy.'], false]);
  await pass(1900);
  expect(now()).toEqual(['quiet', 'Contains dairy.']);
  await pass(100);
  expect([now(), link()]).toEqual([['2 lines', 'Contains dairy.'], true]);
  await pass(25000);
  expect(now()).toEqual(['2 lines', 'Contains dairy.']);
  await act(async () => { answer({ data: same }); await jest.advanceTimersByTimeAsync(1); });
  expect([now(), link()]).toEqual([['2 rows', 'Contains dairy.'], true]);
});
it('an answer within the two seconds: quiet lines, then the rows, and no whole line between', async () => {
  mockApi.recipe.mockImplementation(() => new Promise((done) => { setTimeout(() => done({ data: same }), 1500); }));
  await open();
  await pass(1400);
  expect(now()).toEqual(['quiet', 'Contains dairy.']);
  await pass(200);
  expect(now()).toEqual(['2 rows', 'Contains dairy.']);
  await pass(5000);
  expect(now()).toEqual(['2 rows', 'Contains dairy.']);
});
it('no signal: the lines stand after the first try, not after the third', async () => {
  mockApi.recipe.mockImplementation(down);
  await open();
  expect(mockApi.recipe).toHaveBeenCalledTimes(1);
  expect(now()).toEqual(['2 lines', 'Contains dairy.']);
  await pass(4000);
  expect([mockApi.recipe.mock.calls.length, now()]).toEqual([3, ['2 lines', 'Contains dairy.']]);
});
it.each([['at once', down], ['after a minute and more', () => new Promise(() => undefined)]])('after a failed read they stay at each unlock, while the read is out and when it fails %s', async (_, line) => {
  mockApi.recipe.mockImplementation(down);
  await open();
  await pass(4000);
  mockApi.recipe.mockImplementation(line);
  for (let time = 0; time < 3; time += 1) {
    await unlock();
    for (const ms of [0, 10, 500, 1000, 2500]) { await pass(ms); expect(now()).toEqual(['2 lines', 'Contains dairy.']); }
  }
  expect(mockApi.recipe.mock.calls.length).toBeGreaterThan(3); // it did ask again
  mockApi.recipe.mockResolvedValue({ data: same });
  await unlock();
  expect(now()).toEqual(['2 rows', 'Contains dairy.']);
});
it('a slow first read, then an unlock while it is still out: no quiet lines a second time', async () => {
  mockApi.recipe.mockReturnValue(new Promise(() => undefined));
  await open();
  await pass(2000);
  await unlock();
  expect(now()).toEqual(['2 lines', 'Contains dairy.']);
});
it.each([['within the two seconds', 1000], ['after them', 9000]])('a recipe that holds peanuts since the list was read, answered %s: the new ingredients and the new allergens come at one time', async (_, ms) => {
  mockApi.recipe.mockImplementation(() => new Promise((done) => { setTimeout(() => done({ data: newer }), ms); }));
  await open();
  const seen = new Set<string>([now().join(' | ')]);
  for (let at = 0; at < ms + 1000; at += 250) { await pass(250); seen.add(now().join(' | ')); }
  expect([...seen]).toEqual(ms > 2000 ? ['quiet | Contains dairy.', '2 lines | Contains dairy.', '3 rows | Contains peanuts and dairy.'] : ['quiet | Contains dairy.', '3 rows | Contains peanuts and dairy.']);
  // The line falls after it: the newer read stays whole, the list's older copy does not come back.
  mockApi.recipe.mockImplementation(down);
  await unlock();
  await pass(5000);
  expect(now()).toEqual(['3 rows', 'Contains peanuts and dairy.']);
});
it('saved while the line is bad: the lines stay, and nothing turns quiet', async () => {
  mockApi.recipe.mockImplementation(down);
  mockApi.save.mockResolvedValue({});
  await open();
  await pass(4000);
  await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Save recipe' })); await jest.advanceTimersByTimeAsync(1); });
  expect(screen.getByRole('button', { name: 'Remove from saved recipes' })).toBeTruthy();
  await unlock();
  expect(now()).toEqual(['2 lines', 'Contains dairy.']);
});
it('a recipe that stands only on Saved is on the phone too', async () => {
  mockApi.recipe.mockReturnValue(new Promise(() => undefined));
  await open([[['recipes'], [{ ...listed, id: 'other' }]], [['recipes', 'saved'], [listed]]]);
  await pass(2000);
  expect(now()).toEqual(['2 lines', 'Contains dairy.']);
});
it.each([['Saved', 0, 60000], ['the list', 60000, 0]])('both have it and they differ: the page opens with what %s says, which was read last', async (_, list, saved) => {
  mockApi.recipe.mockReturnValue(new Promise(() => undefined));
  const peanuts = { ...listed, ingredients: NEW, allergens: ['peanuts', 'dairy'] };
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['recipes'], [list > saved ? peanuts : listed], { updatedAt: Date.now() - 90000 + list });
  client.setQueryData(['recipes', 'saved'], [saved > list ? peanuts : listed], { updatedAt: Date.now() - 90000 + saved });
  await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>);
  await pass(1);
  expect(now()).toEqual(['quiet', 'Contains peanuts and dairy.']);
  await pass(2000);
  expect([NEW.filter((line) => screen.queryByText(line) !== null).length, now()[1]]).toEqual([3, 'Contains peanuts and dairy.']);
});

describe('the list was read after the recipe itself, and says that it holds peanuts now', () => {
  const again = { ...listed, ingredients: NEW, allergens: ['peanuts', 'dairy'] };
  const reopen = async () => { await screen.unmount(); await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>); await pass(1); };
  const lines = () => NEW.filter((line) => screen.queryByText(line) !== null).length;
  it.each([['never answered', () => new Promise(() => undefined), 'quiet'], ['answered a minute ago', async () => ({ data: same }), '2 lines']])('the recipe itself was %s: opened again on a line that hangs the page says so, with the ingredients of that list', async (_, first, atFirst) => {
    mockApi.recipe.mockImplementation(first);
    await open();
    await pass(60000);
    client.setQueryData(['recipes'], [again]);
    mockApi.recipe.mockClear().mockReturnValue(new Promise(() => undefined));
    await reopen();
    expect(now()).toEqual([atFirst, 'Contains peanuts and dairy.']);
    await pass(2000);
    expect([lines(), rows(), now()[1]]).toEqual([3, 0, 'Contains peanuts and dairy.']);
  });
  it('it asks at once, though its own answer is not five minutes old, and then has its rows again', async () => {
    mockApi.recipe.mockResolvedValue({ data: same });
    await open();
    await pass(60000);
    client.setQueryData(['recipes'], [again]);
    mockApi.recipe.mockClear().mockResolvedValue({ data: newer });
    await reopen();
    expect([mockApi.recipe.mock.calls.length, now()]).toEqual([1, ['3 rows', 'Contains peanuts and dairy.']]);
  });
  it('the same words in both: the page keeps its rows and asks nothing for five minutes', async () => {
    mockApi.recipe.mockResolvedValue({ data: same });
    await open();
    await pass(60000);
    client.setQueryData(['recipes'], [listed]);
    mockApi.recipe.mockClear();
    await reopen();
    expect([mockApi.recipe.mock.calls.length, now()]).toEqual([0, ['2 rows', 'Contains dairy.']]);
  });
  it('a tap on Save does not make an old read new', async () => {
    mockApi.recipe.mockResolvedValue({ data: same });
    mockApi.save.mockResolvedValue({});
    await open();
    await pass(60000);
    client.setQueryData(['recipes'], [again]);
    mockApi.recipe.mockImplementation(down);
    await reopen();
    await pass(4000);
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Save recipe' })); await jest.advanceTimersByTimeAsync(1); });
    expect([lines(), now()[1]]).toEqual([3, 'Contains peanuts and dairy.']);
  });
});

describe('a list that was asked for earlier and came later', () => {
  const at = (day: number) => ({ updated_at: `2026-12-0${day}T09:00:00.000Z` });
  const peanuts = { ...listed, ingredients: NEW, allergens: ['peanuts', 'dairy'] };
  const late = async (own: object, list: object) => {
    mockApi.recipe.mockResolvedValue({ data: own });
    mockApi.save.mockResolvedValue({});
    await open();
    await pass(4000);
    client.setQueryData(['recipes'], [list]);
    mockApi.recipe.mockImplementation(down);
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Save recipe' })); await jest.advanceTimersByTimeAsync(1); }); // the page is drawn anew
    return now();
  };
  it('an older one never takes the newer allergens off the page', async () => expect(await late({ ...newer, ...at(3) }, { ...listed, ...at(1) })).toEqual(['3 rows', 'Contains peanuts and dairy.']));
  it('a newer one brings its own', async () => expect(await late({ ...same, ...at(1) }, { ...peanuts, ...at(3) })).toEqual(['2 lines', 'Contains peanuts and dairy.']));
  it('without the time of the change on both, or with the same: the one that was read last', async () => {
    expect(await late({ ...same, ...at(3) }, peanuts)).toEqual(['2 lines', 'Contains peanuts and dairy.']);
    await screen.unmount();
    expect(await late({ ...same, ...at(3) }, { ...peanuts, ...at(3) })).toEqual(['2 lines', 'Contains peanuts and dairy.']);
  });
});

describe('the server hides it, or no longer has it', () => {
  const notGiven = (error: string) => () => Promise.reject(Object.assign(new Error('x'), { response: { status: 404, data: { error } } }));
  const HIDDEN = 'This recipe is hidden because it lists an allergen saved on your profile.', GONE = 'This recipe is no longer available.';
  const notice = (words: string) => [screen.queryByText(words) !== null, screen.queryByText(/^Contains /) !== null, whole() + rows(), screen.queryByRole('button', { name: 'Try again' }) !== null];
  const reopen = async () => { await screen.unmount(); await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>); await pass(1); };
  it.each([['RECIPE_HIDDEN_FOR_ALLERGENS', HIDDEN], ['RECIPE_NOT_FOUND', GONE]])('%s: the notice stands after the first answer, and stays without a signal at each unlock and each time it is opened', async (code, words) => {
    mockApi.recipe.mockResolvedValueOnce({ data: same }).mockImplementation(notGiven(code));
    await open();
    expect(now()).toEqual(['2 rows', 'Contains dairy.']);
    await pass(6 * 60000);
    await unlock();
    expect([mockApi.recipe.mock.calls.length, notice(words)]).toEqual([2, [true, false, 0, false]]);
    mockApi.recipe.mockImplementation(down);
    for (let time = 0; time < 3; time += 1) {
      await unlock();
      for (const ms of [0, 1000, 5000]) { await pass(ms); expect(notice(words)).toEqual([true, false, 0, false]); }
    }
    await reopen();
    await pass(5000);
    expect(notice(words)).toEqual([true, false, 0, false]);
  });
  it('given again, as after the allergy is off the profile: the next visit asks and shows it', async () => {
    mockApi.recipe.mockImplementation(notGiven('RECIPE_HIDDEN_FOR_ALLERGENS'));
    await open();
    expect(notice(HIDDEN)).toEqual([true, false, 0, false]);
    mockApi.recipe.mockResolvedValue({ data: same });
    await reopen();
    expect(now()).toEqual(['2 rows', 'Contains dairy.']);
  });
  it('a list that came after the notice has it again: the page shows that copy', async () => {
    mockApi.recipe.mockImplementation(notGiven('RECIPE_HIDDEN_FOR_ALLERGENS'));
    await open();
    await pass(60000);
    client.setQueryData(['recipes'], [listed]);
    mockApi.recipe.mockImplementation(down);
    await reopen();
    await pass(5000);
    expect(now()).toEqual(['2 lines', 'Contains dairy.']);
  });
});
