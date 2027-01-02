/**
 * COACH-MEAL-PHOTO-M (DM-PARITY, owner 203-D8): the coach sees the client's meal photo at its meal, drawn exactly like a space
 * photo (SpacePhoto). The server sends it on each meal of the timeline, its link signed for 900 s.
 * - It stands under what was eaten, at its own shape; a link the server could not sign is the space's empty frame; a meal with no
 *   photo draws none. The box hides itself from screen readers, so its meal says the space's word "Photo".
 * - A picture that fails (its link expired) shows the empty frame and reads the answer once more, quietly: the meals stay, the
 *   fresh link replaces the old one; a second failure reads nothing more; a failed read keeps the meals.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import type { RecordedFoodEntry } from '../../../../api/coachFoodReviewApi';
import ClientFoodScreen from '../ClientFoodScreen';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, coachApi: { getClientSummary: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../../../../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: { clientId: 'client-a', clientName: 'Riley Hartwell', today: '2026-12-02' } }),
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
}));
jest.mock('@expo/vector-icons', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { Ionicons: ({ name }: { name: string }) => ReactActual.createElement(Text, { testID: `icon-${name}` }, name) };
});

const H = { includeHiddenElements: true } as const;
const get = api.get as jest.Mock;
const OLD = 'https://signed.example/meal-1.jpg?sig=old';
const FRESH = 'https://signed.example/meal-1.jpg?sig=fresh';
function meal(id: string, photo?: RecordedFoodEntry['photo']): RecordedFoodEntry {
  return {
    id, date: '2026-12-02', meal_type: 'lunch', quantity_multiplier: 1,
    food_item: { name: `Food ${id}`, calories: 500, protein_g: 30, carbs_g: 50, fat_g: 15 },
    ...(photo === undefined ? {} : { photo }),
  };
}
const photo = (url: string | null, width = 900, height = 1200) => ({ url, width, height, expires_at: '2026-12-03T03:15:00.000Z' });
/** Each read answers the next page in turn (the last one repeats). */
function answer(...pages: Array<RecordedFoodEntry[] | Error>) {
  let i = 0;
  get.mockImplementation(async () => {
    const page = pages[Math.min(i, pages.length - 1)];
    i += 1;
    if (page instanceof Error) throw page;
    return { data: { meals: page } };
  });
}
let cache: QueryClient;
/** The answers come in a turn of their own (react-query). */
const settled = () => act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
async function open(words: string) {
  await render(<QueryClientProvider client={cache}><ClientFoodScreen /></QueryClientProvider>);
  await settled();
  expect(screen.getByText(words)).toBeTruthy();
}
/** These pictures fail at the same moment. */
const fail = async (...ids: string[]) => {
  const errors = ids.map((id) => screen.getByTestId(`coach-meal-photo-image-${id}`, H).props.onError as () => void);
  await act(async () => errors.forEach((error) => error()));
  await settled();
};

beforeEach(() => { jest.clearAllMocks(); cache = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity } } }); });
afterEach(() => cache.clear());

it.each([
  ['a portrait photo (3:4)', 900, 1200, 0.75],
  ['a very wide photo, kept at 2:1', 4000, 1000, 2],
])('%s draws under what was eaten at its shape, as the space box', async (_name, width, height, shape) => {
  answer([meal('m1', photo(OLD, width, height))]);
  await open('Food m1');
  const box = screen.getByTestId('coach-meal-photo-box-m1', H);
  expect(StyleSheet.flatten(box.props.style).aspectRatio).toBeCloseTo(shape);
  expect(box.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(screen.getByTestId('coach-meal-photo-image-m1', H).props.source).toEqual({ uri: OLD });
  const meals = screen.getByRole('button', { name: /^Lunch, / });
  const inside = meals.queryAll((n) => n.props.children === 'Food m1' || n.props.testID === 'coach-meal-photo-m1');
  expect(inside.map((n) => n.props.testID)).toEqual([undefined, 'coach-meal-photo-m1']);
});

it('a link the server could not sign draws the space\'s empty frame', async () => {
  answer([meal('m1', photo(null))]);
  await open('Food m1');
  expect(screen.getByTestId('coach-meal-photo-box-m1', H)).toBeTruthy();
  expect(screen.getByTestId('icon-image-outline', H)).toBeTruthy();
  expect(screen.queryByTestId('coach-meal-photo-image-m1', H)).toBeNull();
});

it('a meal with no photo (null, or an older server without the field) draws none and says none', async () => {
  answer([meal('m1', null), meal('m2')]);
  await open('Food m1, Food m2');
  expect(screen.queryByTestId(/^coach-meal-photo/, H)).toBeNull();
  expect(screen.getByRole('button', { name: 'Lunch, 1,000\u00A0kcal. Food m1, Food m2' })).toBeTruthy();
});

it('one failed picture shows the empty frame and reads the answer again exactly once', async () => {
  answer([meal('m1', photo(OLD))], [meal('m1', photo(FRESH))]);
  await open('Food m1');
  expect(get).toHaveBeenCalledTimes(1);
  await fail('m1');
  expect(screen.getByTestId('coach-meal-photo-image-m1', H).props.source).toEqual({ uri: FRESH });
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=7');
  // The fresh link fails too: the frame stays empty and nothing more is read.
  await fail('m1');
  expect(screen.queryByTestId('coach-meal-photo-image-m1', H)).toBeNull();
  expect(screen.getByTestId('icon-image-outline', H)).toBeTruthy();
  expect(get).toHaveBeenCalledTimes(2);
});

it('a fresh link that comes when the page is left is kept nowhere', async () => {
  answer([meal('m1', photo(OLD))]);
  await open('Food m1');
  let come: () => void = () => undefined;
  get.mockImplementation(() => new Promise((done) => { come = () => done({ data: { meals: [meal('m1', photo(FRESH))] } }); }));
  await fail('m1');
  await screen.unmount();
  await settled();
  await act(async () => come());
  await settled();
  expect(cache.getQueryCache().findAll({ queryKey: ['coach-client-food'] })).toEqual([]);
});

it('two pictures failing together read once, and a failed read keeps the meals on the page', async () => {
  answer([meal('m1', photo(OLD)), meal('m2', photo(OLD))], new Error('offline'));
  await open('Food m1, Food m2');
  expect(screen.getByRole('button', { name: 'Lunch, 1,000\u00A0kcal. Food m1, Food m2. Photo' })).toBeTruthy();
  await fail('m1', 'm2');
  expect(get).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Food m1, Food m2')).toBeTruthy();
  expect(screen.getAllByTestId('icon-image-outline', H)).toHaveLength(2);
  expect(screen.queryByText(/could not be loaded|Loading meals/)).toBeNull();
});
