/** BUILDER-PICKER-M: what the phone keeps of the exercises a coach added last. The real store of the app, on the stand-in of its disk. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { clearAllStorage } from '../../../storage/mmkv';
import { keepRecentExercises, readRecentExercises } from '../recentExercises';

const signIn = (id: string) => setUserCache({ id } as CurrentUser);
const mine = async () => (await AsyncStorage.getAllKeys()).filter((key) => /recent_exercises/.test(key));
beforeEach(async () => { await AsyncStorage.clear(); await clearUserCache(); });

it('the newest first, each once, eight at most, and only for the account that added them', async () => {
  await signIn('a');
  await keepRecentExercises(['1', '2', '3']);
  await keepRecentExercises(['2', '4']);
  expect(await readRecentExercises()).toEqual(['4', '2', '3', '1']);
  await keepRecentExercises(['5', '6', '7', '8', '9']);
  expect(await readRecentExercises()).toEqual(['9', '8', '7', '6', '5', '4', '2', '3']);
  await signIn('b');
  expect(await readRecentExercises()).toEqual([]);
  await keepRecentExercises(['1']);
  await signIn('a');
  expect([(await readRecentExercises())[0], (await mine()).length]).toEqual(['9', 2]);
});
it('with nobody signed in nothing is kept; signing out clears it', async () => {
  await keepRecentExercises(['1']);
  expect([await mine(), await readRecentExercises()]).toEqual([[], []]);
  await signIn('a');
  await keepRecentExercises(['1']);
  expect(await mine()).toHaveLength(1);
  await clearAllStorage();
  expect(await mine()).toEqual([]);
});
it.each(['{', '7', 'null', '[1, null, "2"]'])('what was kept reads %s: it is what can be read of it', async (kept) => {
  await signIn('a');
  await keepRecentExercises(['1']);
  await AsyncStorage.setItem((await mine())[0], kept);
  expect(await readRecentExercises()).toEqual(kept.startsWith('[') ? ['2'] : []);
});
