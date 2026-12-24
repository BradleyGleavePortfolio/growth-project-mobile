/** LS on #1222, point 2: the hook over the real saved person and the phone's storage. */
import { act, renderHook, cleanup } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../services/sentry', () => ({ setSentryUser: jest.fn() }));

import { useCurrentUser, type CurrentUser } from '../../hooks/useCurrentUser';
import { clearUserCache, patchUserCache, readUserCache, setUserCache } from '../../lib/userCache';
import { authEvents } from '../../utils/authEvents';

const A: CurrentUser = { id: 'user-a', email: 'a@example.com', name: 'Jordan' };
const B: CurrentUser = { id: 'user-b', email: 'b@example.com', name: 'Robin' };
const KEY = 'prefs:auth.user_data';
const flush = () => act(async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0)); });

/** The phone's storage answers a read only when told to. */
function slowReads() {
  const waits: Array<() => void> = [];
  const real = AsyncStorage.getItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
    const now = await real(key);
    if (key === KEY) await new Promise<void>((r) => { waits.push(r); });
    return now;
  });
  return { count: () => waits.length, letGo: (i: number) => act(async () => { waits[i]?.(); await new Promise((r) => setTimeout(r, 0)); }) };
}

beforeEach(async () => { jest.restoreAllMocks(); await AsyncStorage.clear(); await clearUserCache(); });
afterEach(async () => { await cleanup(); });

/** Every person the hook ever showed, in order. */
async function watch() {
  const seen: Array<string | null> = [];
  const { result } = await renderHook(() => { const u = useCurrentUser(); const s = u ? `${u.id}/${u.coach_id ?? '-'}` : null; if (seen[seen.length - 1] !== s) seen.push(s); return u; });
  return { result, seen };
}

it('a read that lands after the sign-out brings nobody back, with a patch about the one who left on top', async () => {
  await setUserCache(A);
  const reads = slowReads();
  const { result, seen } = await watch();
  await act(async () => { await clearUserCache(); authEvents.emit('logout'); });
  await act(async () => { await patchUserCache({ coach_id: 'coach-1' }, A.id); });
  for (let i = 0; i < reads.count(); i += 1) await reads.letGo(i);
  await flush();
  expect(result.current).toBeNull();
  expect(seen).toEqual([null]);
  jest.restoreAllMocks();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it('sign-in in three moments (copy written, a patch, the event), with slow reads: the first person never has the second one\'s coach, nor the other way', async () => {
  await setUserCache(A);
  const { result, seen } = await watch();
  await flush();
  const reads = slowReads();
  await act(async () => { await clearUserCache(); authEvents.emit('logout'); });
  await act(async () => { await setUserCache(B); });
  await act(async () => { await patchUserCache({ coach_id: 'coach-of-a' }, A.id); });
  await act(async () => { await patchUserCache({ coach_id: 'coach-of-b' }, B.id); });
  await act(async () => { authEvents.emit('login'); });
  await act(async () => { await patchUserCache({ name: 'Robin Moss' }, B.id); });
  for (let i = 0; i < 4; i += 1) await reads.letGo(i);
  await flush();
  expect(result.current).toEqual({ ...B, name: 'Robin Moss', coach_id: 'coach-of-b' });
  expect(seen).toEqual([null, 'user-a/-', null, 'user-b/coach-of-b']);
});

it('another person signs in without a sign-out event: nothing of the second is shown under the first, then all of it', async () => {
  await setUserCache({ ...A, coach_id: 'coach-1' });
  const { result, seen } = await watch();
  await flush();
  await act(async () => { await setUserCache(B); });
  expect(result.current?.id).toBe(A.id);
  await act(async () => { await patchUserCache({ coach_id: 'coach-1' }, A.id); });
  expect(await readUserCache()).toEqual(B);
  await act(async () => { authEvents.emit('login'); });
  await flush();
  expect(result.current).toEqual(B);
  expect(seen).toEqual([null, 'user-a/coach-1', 'user-b/-']);
});

it('a coach who changes, and goes: each page follows at once, two pages alike, and a change of one field keeps the rest', async () => {
  await setUserCache({ ...A, coach_id: 'coach-1', profile: { calorie_target: 1900 } });
  const one = await watch();
  const two = await watch();
  await flush();
  await act(async () => { await patchUserCache({ coach_id: 'coach-2' }); });
  expect([one.result.current?.coach_id, two.result.current?.coach_id]).toEqual(['coach-2', 'coach-2']);
  await act(async () => { await patchUserCache({ coach_id: null as unknown as undefined }); });
  expect(one.result.current?.coach_id ?? null).toBeNull();
  expect(one.result.current?.profile?.calorie_target).toBe(1900);
  expect(one.seen).toEqual([null, 'user-a/coach-1', 'user-a/coach-2', 'user-a/-']);
});

it('ten patches in one moment: the last one stands on the page and on the phone', async () => {
  await setUserCache(A);
  const { result } = await watch();
  await flush();
  await act(async () => { await Promise.all(Array.from({ length: 10 }, (_x, i) => patchUserCache({ name: `N${i}` }))); });
  await flush();
  expect(result.current?.name).toBe('N9');
  expect(JSON.parse((await AsyncStorage.getItem(KEY)) as string).name).toBe('N9');
});
