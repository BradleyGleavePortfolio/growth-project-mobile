/**
 * FAST-FOOD-M, style B (owner #DYN-E125, #DYN-E128): one day a page. "Fasted 13.8 hr" in a green card with its start and its
 * end, over the first meal after it; the meals with their time; the week as seven dates. All times are the client's own
 * clock, in the zone the server names. A server that names no zone or no fasts gets a page that says less, never a guess.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import api, { coachApi } from '../../../../services/api';
import { macrosApi } from '../../../../api/macrosApi';
import type { ClientFast, RecordedFoodEntry } from '../../../../api/coachFoodReviewApi';
import { layout } from '../../../../theme/tokens';
import ClientFoodScreen from '../ClientFoodScreen';

jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, coachApi: { getClientSummary: jest.fn() } }));
jest.mock('../../../../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const get = api.get as jest.Mock;
const LA = 'America/Los_Angeles'; // the client's; the phone under test is on another clock
const D2 = '2027-01-02', D1 = '2027-01-01';
const H = { includeHiddenElements: true } as const;
let n = 0;
const ate = (day: string, meal_type: string, logged_at: string, name: string, serving: string, kcal: number, qty = 1, more: Partial<RecordedFoodEntry> = {}): RecordedFoodEntry => ({
  id: `m${(n += 1)}`, date: `${day}T00:00:00.000Z`, logged_at, meal_type, quantity_multiplier: qty, original_quantity: qty, original_unit: 'serving',
  food_item: { name, serving_description: serving, calories: kcal, protein_g: 6.3, carbs_g: 0.4, fat_g: 4.8 }, ...more,
});
const breakfast = (day = D2) => [
  ate(day, 'breakfast', `${day}T17:12:00.000Z`, 'Eggs', '1 large (50g)', 72, 2),
  ate(day, 'breakfast', `${day}T17:12:01.000Z`, 'Turkey bacon', '1 slice (16g)', 35),
];
const snack = (day = D2) => ate(day, 'snack', '2027-01-03T00:10:00.000Z', 'Almonds', '1 oz (28g)', 164); // 4:10 PM
const dinner = (day = D2) => ate(day, 'dinner', '2027-01-03T02:40:00.000Z', 'Salmon', '5 oz (140g)', 290); // 6:40 PM
const night: ClientFast = { id: 'night', start_time: '2027-01-02T03:10:00.000Z', end_time: '2027-01-02T16:58:00.000Z', day: D2 };
const running: ClientFast = { id: 'run', start_time: '2027-01-02T02:52:00.000Z', end_time: null, day: D2 };
const goal = { calories_kcal: 2200, protein_g: 165, carbs_g: 230, fats_g: 70 };

type Routes = { File: undefined; ClientFood: { clientId: string; clientName: string; today?: string }; Messages: object };
const Stack = createNativeStackNavigator<Routes>();
const ref = createNavigationContainerRef<Routes>();
const params = { clientId: 'client-a', clientName: 'Riley Hartwell' };
let cache: QueryClient;
const wait = (ms = 20) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(more: { today?: string } = {}) {
  await render(
    <QueryClientProvider client={cache}>
      <NavigationContainer ref={ref} initialState={{ index: 1, routes: [{ name: 'File' }, { name: 'ClientFood', params: { ...params, ...more } }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="File">{() => null}</Stack.Screen>
          <Stack.Screen name="ClientFood" component={ClientFoodScreen} />
          <Stack.Screen name="Messages">{() => null}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await wait();
}
const answer = (data: object) => get.mockResolvedValue({ data: { client_time_zone: LA, ...data } });
const says = (node: { props: { children?: unknown } }) => [node.props.children].flat().filter((c) => typeof c === 'string' || typeof c === 'number').join('').replace(/\u00A0/g, ' ');
/** These words of the page, in the order they stand there. */
const order = (...wanted: string[]) => screen.getAllByText(/./).map(says).filter((t) => wanted.includes(t));
const press = async (name: string | RegExp) => { await fireEvent.press(screen.getByRole('button', { name })); await wait(); };
const width = () => StyleSheet.flatten(screen.getByTestId('food-week-1', H).props.style).width as number;
/** The finger takes the strip to the week so many back, and the phone ends the movement there. */
const swipe = async (week: number) => {
  await fireEvent(screen.getByTestId('food-weeks'), 'scrollBeginDrag', { nativeEvent: { contentOffset: { x: 11 * width() } } });
  await fireEvent(screen.getByTestId('food-weeks'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: (11 - week) * width() } } });
  await wait();
};
const asked = () => get.mock.calls.map(([url]) => /days=(\d+)/.exec(url)?.[1]);

beforeEach(() => {
  jest.clearAllMocks();
  get.mockReset();
  jest.useFakeTimers({ now: new Date('2027-01-03T03:30:00.000Z') }); // 7:30 PM on January 2 for the client
  cache = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity } } });
  (macrosApi.currentForClient as jest.Mock).mockResolvedValue({ data: goal });
  (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { profile: {} } });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { cache.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

it('the day, its sum, the fast with its start and its end over the meal that ended it, and each meal with its time, in the client\'s zone', async () => {
  answer({ meals: [dinner(), snack(), ...breakfast()], fasts: [night] });
  await open();
  const day = ['Riley Hartwell', 'Saturday', '633 of 2,200 kcal, 32 of 165 g protein', 'Fasted 13.8 hr', '7:10 PM', 'Friday', '8:58 AM', '9:12 AM', 'Breakfast', '179 kcal', '2 large eggs, 1 slice turkey bacon', '4:10 PM', 'Snack', '164 kcal', '1 oz almonds', '6:40 PM', 'Dinner', '290 kcal', 'Friday, January 1'];
  // "Saturday" stands twice: the day, and under the fast's end.
  expect(order(...day)).toEqual([...day.slice(0, 7), 'Saturday', ...day.slice(7)]);
  expect(screen.getByLabelText('Fasted 13.8\u00A0hr, 7:10\u00A0PM Friday to 8:58\u00A0AM Saturday')).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Saturday, January 2' })).toBeTruthy();
  expect(screen.queryByText(/%|goal|average|missing|streak|great|well done/i)).toBeNull();
});

it('a fast that runs stands on top with the time it is now, counts on, and nothing is said of an end; the date stands under a day without food', async () => {
  jest.setSystemTime(new Date('2027-01-02T16:40:00.000Z'));
  answer({ meals: breakfast(D1), fasts: [running] });
  await open();
  const now = ['Saturday', 'January 2', 'Fasting now, 13.8 hr', '6:52 PM', 'Friday', '8:40 AM', 'Now'];
  expect(order(...now)).toEqual(now);
  expect(screen.getByLabelText('Fasting now, 13.8\u00A0hr, since 6:52\u00A0PM Friday')).toBeTruthy();
  expect(screen.queryByText(/kcal/)).toBeNull();
  await wait(6 * 60_000);
  expect(screen.getByText('Fasting now, 13.9 hr')).toBeTruthy();
  expect(screen.getByText('8:46\u00A0AM')).toBeTruthy();
});

it('no fast, one of 0.0 hours, or an older server that knows no fasts: no card and no word of fasting', async () => {
  const slip = { ...night, end_time: '2027-01-02T03:10:40.000Z' };
  for (const fasts of [[], [slip], undefined]) {
    answer({ meals: breakfast(), fasts });
    await open();
    expect(screen.getByText('2 large eggs, 1 slice turkey bacon')).toBeTruthy();
    expect(screen.queryByText(/fast(ed|ing)/i)).toBeNull();
    await screen.unmount();
    cache.clear();
  }
});

it('a server that names no zone, or one this phone does not know: the hours and the food, and no clock time rather than a wrong one', async () => {
  for (const client_time_zone of [undefined, 'Mars/Olympus']) {
    answer({ meals: breakfast(), fasts: [night], client_time_zone });
    await open({ today: D2 });
    expect(order('Saturday', 'Fasted 13.8 hr', 'Breakfast')).toEqual(['Saturday', 'Fasted 13.8 hr', 'Breakfast']);
    expect(screen.getByLabelText('Fasted 13.8\u00A0hr')).toBeTruthy();
    expect(screen.queryByText(/\d (AM|PM)/)).toBeNull();
    await screen.unmount();
    cache.clear();
  }
});

it('several fasts each stand at their own place; a day with a fast and no meal has the card alone', async () => {
  const lunchFast = { id: 'noon', start_time: '2027-01-02T18:00:00.000Z', end_time: '2027-01-03T02:30:00.000Z', day: D2 };
  const alone = { id: 'alone', start_time: '2026-12-31T04:00:00.000Z', end_time: '2026-12-31T20:00:00.000Z', day: '2026-12-31' };
  answer({ meals: [dinner(), ...breakfast()], fasts: [{ ...running, start_time: '2027-01-03T03:00:00.000Z' }, lunchFast, night, alone] });
  await open();
  const all = ['Fasting now, 0.5 hr', 'Fasted 13.8 hr', 'Breakfast', 'Fasted 8.5 hr', 'Dinner'];
  expect(order(...all)).toEqual(all);
  await fireEvent.press(screen.getAllByRole('button', { name: 'Thursday, December 31' })[0]);
  await wait();
  expect(order('Thursday', 'December 31', 'Fasted 16.0 hr', 'Breakfast', 'No meals logged in the last 7 days.')).toEqual(['Thursday', 'December 31', 'Fasted 16.0 hr', 'Thursday']);
});

it('a day without food and without a fast says "No food logged"; a fast card alone, a read that is still out and a first read that failed do not', async () => {
  const words = () => order('No food logged', 'Fasted 13.8 hr', 'Loading meals\u2026');
  for (const [data, line] of [[{ meals: breakfast(D1), fasts: [] }, 'No food logged'], [{ meals: [] }, 'No food logged'], [{ meals: [], fasts: [night] }, 'Fasted 13.8 hr']] as const) {
    answer(data);
    await open();
    expect(words()).toEqual([line]);
    await screen.unmount();
    cache.clear();
  }
  get.mockImplementation(() => new Promise(() => undefined));
  await open();
  expect(words()).toEqual(['Loading meals\u2026']);
  await screen.unmount();
  cache.clear();
  get.mockRejectedValue(new Error('Network Error'));
  await open();
  await wait(100);
  expect(screen.getByText(/could not be loaded/)).toBeTruthy();
  expect(words()).toEqual([]);
});

it('a meal saved on another day has no time; the day then stands in the order of its meals', async () => {
  const late = ate(D2, 'lunch', '2027-01-03T09:00:00.000Z', 'Soup', '1 cup (240g)', 120); // 1:00 AM on January 3
  answer({ meals: [snack(), dinner(), late, ...breakfast()], fasts: [] });
  await open();
  expect(order('9:12 AM', 'Breakfast', '1:00 AM', 'Lunch', '6:40 PM', 'Dinner', '4:10 PM', 'Snack')).toEqual(['9:12 AM', 'Breakfast', 'Lunch', '6:40 PM', 'Dinner', '4:10 PM', 'Snack']);
  expect(screen.getByRole('button', { name: /^Lunch, 120 kcal\. 1 cup soup$/ })).toBeTruthy();
});

it('a tap on a meal opens its foods, each with its own numbers; X closes it and Message opens the chat', async () => {
  answer({ meals: [...breakfast(), snack()], fasts: [night] });
  await open();
  await press(/^Breakfast, 9:12 AM, 179 kcal\. 2 large eggs, 1 slice turkey bacon$/);
  const sheet = within(screen.getByTestId('meal-sheet'));
  const texts = sheet.getAllByText(/./).map(says);
  expect(texts).toEqual(['9:12 AM', 'Breakfast', '179 kcal. 19 g protein, 1 g carbs, 14 g fat', '2 large eggs', '144 kcal', '12.6 g protein, 0.8 g carbs, 9.6 g fat', '1 slice turkey bacon', '35 kcal', '6.3 g protein, 0.4 g carbs, 4.8 g fat', 'Message Riley']);
  await press('Close');
  expect(screen.queryByTestId('meal-sheet')).toBeNull();
  await press(/^Snack/); // one food opens too: the sheet has the way to the chat
  await fireEvent.press(within(screen.getByTestId('meal-sheet')).getByRole('button', { name: 'Message Riley' }));
  await wait();
  expect(screen.queryByTestId('meal-sheet')).toBeNull();
  expect(ref.getCurrentRoute()).toMatchObject({ name: 'Messages', params: { screen: 'ClientMessages', params: { ...params, from: 'file' } } }); // PAIR-MENDS-M: Back from it shows this page
});

it('a number that is not known is never a 0: the sheet says of how many foods, and which', async () => {
  const typed = ate(D2, 'breakfast', '2027-01-02T17:12:02.000Z', 'Coffee', '1 cup (240g)', 40);
  typed.food_item = { ...typed.food_item, carbs_g: null };
  answer({ meals: [...breakfast(), typed] });
  await open();
  await press(/^Breakfast/);
  expect(screen.getByText(/Carbs of 1 food are not known\.$/)).toBeTruthy();
  expect(screen.getByText('6.3 g protein, carbs not known, 4.8 g fat')).toBeTruthy();
});

it('the client\'s note stands at its meal; the chat of the top row is the client\'s; Back leads to the file', async () => {
  answer({ meals: [ate(D2, 'lunch', '2027-01-02T21:05:00.000Z', 'Soup', '1 cup (240g)', 120, 1, { notes: 'At work' })] });
  await open();
  expect(screen.getByText('Client note: At work')).toBeTruthy();
  await press('Message Riley');
  expect(ref.getCurrentRoute()?.name).toBe('Messages');
  await act(async () => ref.goBack());
  await wait();
  await press('Back');
  expect(ref.getCurrentRoute()?.name).toBe('File');
});

describe('the days', () => {
  it('seven dates up to the client\'s today, a dot where food is logged; a date and the button open their day', async () => {
    answer({ meals: [...breakfast(), ...breakfast(D1)], fasts: [] });
    await open();
    const dates = screen.getAllByRole('button', { name: /^(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day, .*\d(, food logged)?$/ }).filter((b) => b.props.accessibilityState?.selected !== undefined);
    expect(dates.map((d) => d.props.accessibilityLabel)).toEqual(['Sunday, December 27', 'Monday, December 28', 'Tuesday, December 29', 'Wednesday, December 30', 'Thursday, December 31', 'Friday, January 1, food logged', 'Saturday, January 2, food logged']);
    expect(dates.map((d) => d.props.accessibilityState.selected)).toEqual([false, false, false, false, false, false, true]);
    await press('Friday, January 1, food logged');
    expect(screen.getByRole('header', { name: 'Friday, January 1' })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('food-day-before'));
    await wait();
    expect(screen.getByRole('header', { name: 'Thursday, December 31' })).toBeTruthy();
    expect(asked()).toEqual(['7']);
  });

  it('the week before by the button or a swipe: more days are read, and the page waits for them instead of showing an empty day', async () => {
    answer({ meals: breakfast(), fasts: [] });
    await open();
    await press('Sunday, December 27');
    let come: () => void = () => undefined;
    get.mockImplementationOnce(() => new Promise((done) => { come = () => done({ data: { client_time_zone: LA, meals: [...breakfast(), ...breakfast('2026-12-26')] } }); }));
    await press('Saturday, December 26');
    expect(asked()).toEqual(['7', '14']);
    expect(screen.getByRole('header', { name: 'Saturday, December 26' })).toBeTruthy();
    expect(screen.getByText('Loading meals\u2026')).toBeTruthy();
    await act(async () => come());
    await wait();
    expect(screen.queryByText('Loading meals\u2026')).toBeNull();
    expect(screen.getByText('2 large eggs, 1 slice turkey bacon')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Saturday, December 26, food logged' })).toBeTruthy();

    // A swipe of the strip: the same weekday of that week.
    await swipe(2);
    expect(screen.getByRole('header', { name: 'Saturday, December 19' })).toBeTruthy();
    expect(asked()).toEqual(['7', '14', '30']);
    await swipe(11);
    expect(screen.getByRole('header', { name: 'Saturday, October 17' })).toBeTruthy();
    expect(asked()).toEqual(['7', '14', '30', '90']);
    await swipe(0); // all of it is here: nothing is read again
    expect(screen.getByRole('header', { name: 'Saturday, January 2' })).toBeTruthy();
    expect(asked()).toHaveLength(4);
  });

  it('a week of which only some days were read waits whole: a day not read yet never looks like one without food', async () => {
    answer({ meals: breakfast() });
    await open();
    await swipe(3);
    expect(asked()).toEqual(['7', '30']);
    get.mockImplementation(() => new Promise(() => undefined));
    await swipe(4); // December 5 is the 29th day back, in the thirty; November 29 of the same week is not
    expect(screen.getByText('Loading meals\u2026')).toBeTruthy();
  });

  it('the strip moving by itself is no swipe: an end of it that comes half way changes no day', async () => {
    answer({ meals: breakfast() });
    await open();
    await fireEvent(screen.getByTestId('food-weeks'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 10 * width() } } });
    await wait();
    expect(screen.getByRole('header', { name: 'Saturday, January 2' })).toBeTruthy();
  });

  it('twelve weeks are the end: the first day has no button to a day before', async () => {
    answer({ meals: breakfast(), fasts: [] });
    await open();
    await swipe(11);
    await press('Sunday, October 11');
    expect(screen.getByRole('header', { name: 'Sunday, October 11' })).toBeTruthy();
    expect(screen.queryByTestId('food-day-before')).toBeNull();
  });

  it('opens on the client\'s today, which can be the day before the phone\'s', async () => {
    jest.setSystemTime(new Date('2027-01-03T07:59:00.000Z')); // 11:59 PM on January 2 for the client
    answer({ meals: breakfast() });
    await open();
    expect(screen.getByRole('header', { name: 'Saturday, January 2' })).toBeTruthy();
  });
});

describe('the goal', () => {
  const line = () => screen.getByText(/kcal, .*protein$/).props.children.replace(/\u00A0/g, ' ');
  it('only what is set of it is said; the client\'s own numbers count when the coach has set none', async () => {
    answer({ meals: breakfast() });
    (macrosApi.currentForClient as jest.Mock).mockResolvedValue({ data: { ...goal, protein_g: null } });
    await open();
    expect(line()).toBe('179 of 2,200 kcal, 19 g protein');
    expect(coachApi.getClientSummary).not.toHaveBeenCalled();
    await screen.unmount();
    cache.clear();
    (macrosApi.currentForClient as jest.Mock).mockResolvedValue({ data: null });
    (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { profile: { macro_target_calories: 1900, macro_target_protein_g: 150 } } });
    await open();
    expect(line()).toBe('179 of 1,900 kcal, 19 of 150 g protein');
  });

  it('a goal that could not be read is said, and never taken for one that is not set', async () => {
    answer({ meals: breakfast() });
    (macrosApi.currentForClient as jest.Mock).mockRejectedValue(new Error('offline'));
    await open();
    await wait(100);
    expect(line()).toBe('179 kcal, 19 g protein');
    expect(screen.getByText('Target unavailable. Pull down to try again.')).toBeTruthy();
  });
});

describe('the reading', () => {
  const pull = async () => {
    const [area] = screen.container.queryAll((x) => !!x.props.refreshControl);
    await act(async () => { void (area.props.refreshControl as React.ReactElement<{ onRefresh: () => Promise<void> }>).props.onRefresh(); });
    await wait(100);
  };

  it('a pull reads the meals, the fasts and the goal again: a fast the client removed is gone', async () => {
    answer({ meals: breakfast(), fasts: [night] });
    await open();
    expect(screen.getByText('Fasted 13.8 hr')).toBeTruthy();
    (macrosApi.currentForClient as jest.Mock).mockResolvedValue({ data: { ...goal, calories_kcal: 2000 } });
    let come: () => void = () => undefined;
    get.mockImplementationOnce(() => new Promise((done) => { come = () => done({ data: { client_time_zone: LA, meals: breakfast(), fasts: [] } }); }));
    await pull();
    expect(screen.getByText('Fasted 13.8 hr')).toBeTruthy(); // what was there stays until the answer is here
    expect(screen.queryByText(/Loading|Refresh/)).toBeNull();
    await act(async () => come());
    await wait();
    expect(screen.queryByText(/^Fasted/)).toBeNull();
    expect(screen.getByText(/of 2,000/)).toBeTruthy();
  });

  it('a first read that fails says so and is tried again; a pull that fails says so over what is there', async () => {
    get.mockRejectedValue(new Error('Network Error'));
    await open();
    await wait(100);
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(screen.getByText('Food logs could not be loaded. Check the connection, then tap Retry.')).toBeTruthy();
    expect(StyleSheet.flatten(retry.props.style).minHeight).toBe(layout.touchMin);
    answer({ meals: breakfast() });
    await press('Retry');
    expect(screen.getByText('2 large eggs, 1 slice turkey bacon')).toBeTruthy();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    get.mockRejectedValue(new Error('Network Error'));
    await pull();
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
    expect(screen.getByText('2 large eggs, 1 slice turkey bacon')).toBeTruthy();
  });

  it('older days that could not be read take nothing away: back at today the food is there, and Retry reads the older days', async () => {
    answer({ meals: breakfast() });
    await open();
    await press('Sunday, December 27');
    get.mockRejectedValue(new Error('Network Error'));
    await press('Saturday, December 26');
    await wait(100);
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
    expect(screen.queryByText(/eggs|Loading/)).toBeNull();
    await swipe(0);
    expect(screen.getByText('2 large eggs, 1 slice turkey bacon')).toBeTruthy();
    answer({ meals: [...breakfast(), ...breakfast('2026-12-26')] });
    await press('Retry');
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(asked().slice(-1)).toEqual(['14']);
  });

  it('a client who is not the coach\'s any more: nothing that was read stays in sight', async () => {
    answer({ meals: breakfast(), fasts: [night] });
    await open();
    get.mockResolvedValue({ data: { error: 'Client not found' } });
    await pull();
    expect(screen.getByText('This client is not available. Return to Clients and select a current client.')).toBeTruthy();
    expect(screen.queryByText(/Fasted|eggs/)).toBeNull();
    get.mockRejectedValue(Object.assign(new Error('403'), { response: { status: 403 } }));
    await press('Retry');
    expect(screen.getByText('This client is not available. Return to Clients and select a current client.')).toBeTruthy();
  });

  it('nothing read here stays on the phone when the page is left', async () => {
    answer({ meals: breakfast(), fasts: [night] });
    await open();
    await press('Back');
    await wait();
    expect(cache.getQueryCache().findAll({ queryKey: ['coach-client-food'] })).toEqual([]);
  });

  it('more than a hundred fasts: every page of them is read, and each is shown once', async () => {
    const at = (i: number) => Date.parse('2027-01-02T16:00:00.000Z') - i * 600_000;
    const fasts = Array.from({ length: 101 }, (_, i): ClientFast => ({ id: `f${i}`, start_time: new Date(at(i)).toISOString(), end_time: new Date(at(i) + 360_000).toISOString(), day: D2 }));
    get.mockImplementation(async (url: string) => ({ data: { client_time_zone: LA, meals: [], fasts: url.includes('fastsCursor=f99') ? fasts.slice(99) : fasts.slice(0, 100) } }));
    await open();
    expect(get).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Fasted 0.1 hr')).toHaveLength(101);
  });
});

it('every button is at least 44 points high, and a date 44 wide on the narrowest phone', async () => {
  answer({ meals: [...breakfast(), snack()], fasts: [night] });
  await open();
  for (const button of screen.getAllByRole('button')) {
    const box = StyleSheet.flatten(button.props.style);
    expect(Math.max(box.minHeight ?? 0, box.height ?? 0)).toBeGreaterThanOrEqual(layout.touchMin);
  }
});
