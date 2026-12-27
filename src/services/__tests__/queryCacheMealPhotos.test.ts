/**
 * FOOD-PHOTO-M: the reads of a day that the app saves for a quick start carry a short link to each photo of a meal. A link is
 * for the page that is open now: it never goes onto the phone. The foods themselves are saved as before.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, dehydrate } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, QUERY_CACHE_BUSTER, serializePersistedClient } from '../queryClient';

const LINK = 'https://storage.example.test/k1.sent.jpg?token=made-up';
const photo = { url: LINK, width: 3024, height: 4032, expires_at: '2026-11-13T08:00:00.000Z' };
const food = (id: string, over: object = {}) => ({ id, food_item: { name: 'Greek yogurt' }, meal_type: 'breakfast', ...over });
const DAY = { entries: [food('1', { photo }), food('2', { photo: null }), food('3')], total_calories: 600 };

it('a day and the week before it are saved without the links, and with all their foods', () => {
  const client = new QueryClient();
  client.setQueryData(['food', 'log', '2026-11-13'], DAY);
  client.setQueryData(['food', 'usual-day', '2026-11-13'], [{ date: '2026-11-12', entries: DAY.entries }]);
  client.setQueryData(['food', 'other'], 'words');
  const text = serializePersistedClient({ buster: QUERY_CACHE_BUSTER, timestamp: 1, clientState: dehydrate(client) });
  expect(text).not.toContain(LINK);
  expect(text).not.toContain('token=');
  const saved = JSON.parse(text).clientState.queries.map((q: { state: { data: unknown } }) => q.state.data);
  const plain = [food('1'), food('2'), food('3')];
  expect(saved).toEqual([{ entries: plain, total_calories: 600 }, [{ date: '2026-11-12', entries: plain }], 'words']);
  // The page that is open keeps its own copy whole.
  expect(client.getQueryData(['food', 'log', '2026-11-13'])).toBe(DAY);
});

it('nothing on the phone holds a link after the app has saved its reads', async () => {
  await AsyncStorage.clear();
  const client = new QueryClient();
  const saved = createIdentityPersistence('u1', { client });
  await saved.restore();
  client.setQueryData(['food', 'log', '2026-11-13'], DAY);
  await new Promise((r) => setTimeout(r, 1200));
  saved.retire();
  await saved.drain();
  const text = await AsyncStorage.getItem(persisterKeyForUser('u1'));
  expect(text).toContain('Greek yogurt');
  expect(text).not.toContain('token=');
});
