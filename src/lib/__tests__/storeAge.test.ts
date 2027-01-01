/**
 * AGE-PART-1: what the store's two numbers mean, what is kept on the phone, and that no store is asked with the switch off.
 */
import { renderHook, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockLookup = jest.fn();
jest.mock('expo', () => {
  const actual = jest.requireActual('expo');
  return {
    ...actual,
    requireOptionalNativeModule: (name: string) => (name === 'StoreAge' ? mockLookup(name) : actual.requireOptionalNativeModule(name)),
  };
});
jest.mock('../../config/featureFlags', () => ({ featureFlags: { storeAge: true } }));
jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));

import { featureFlags } from '../../config/featureFlags';
import { checkStoreAge, readStoreAge, STORE_AGE_KEY, type StoreAge, useStoreAgeStop } from '../storeAge';

const requestAge = jest.fn();
const flags = featureFlags as { storeAge: boolean };
beforeEach(async () => {
  await AsyncStorage.clear();
  flags.storeAge = true;
  requestAge.mockReset();
  mockLookup.mockReset().mockReturnValue({ requestAge });
});
afterEach(() => jest.restoreAllMocks());

it.each<[string, string, number | null, number | null, StoreAge]>([
  ['Google 0 to 12', 'android', 0, 12, 'under_16'],
  ['Google 13 to 15', 'android', 13, 15, 'under_16'],
  ['Google 16 to 17', 'android', 16, 17, '16_or_17'],
  ['Google 18 and up', 'android', 18, null, 'adult'],
  ['Google, nothing shared', 'android', null, null, null],
  ['Google, a range of our own that ends at 16', 'android', 13, 16, null],
  ['Google, a range of our own, 16 and up', 'android', 16, null, null],
  ['Apple sandbox, under 13', 'ios', null, 12, 'under_16'],
  ['Apple sandbox, 13 to 15', 'ios', 13, 15, 'under_16'],
  ['Apple sandbox, 16 to 17', 'ios', 16, 17, '16_or_17'],
  ['Apple sandbox, 18 and up', 'ios', 18, null, 'adult'],
  ['Apple, under the age named 16', 'ios', null, 16, 'under_16'],
  ['Apple, 13 to the age named 16', 'ios', 13, 16, 'under_16'],
  ['Apple, 16 to the age named 18', 'ios', 16, 18, '16_or_17'],
  ['Apple, only under 18 is known', 'ios', null, 17, null],
  ['Apple, no numbers', 'ios', null, null, null],
])('%s', (_what, os, lower, upper, means) => {
  expect(readStoreAge(lower, upper, os)).toBe(means);
});

/** One start of the app: what the page hears, and what the phone keeps after it. */
async function start(): Promise<{ heard: boolean[]; kept: string | null }> {
  const heard: boolean[] = [];
  await checkStoreAge((stop) => heard.push(stop));
  return { heard, kept: await AsyncStorage.getItem(STORE_AGE_KEY) };
}

it('an adult is asked once', async () => {
  requestAge.mockResolvedValue({ lower: 18, upper: null });
  expect(await start()).toEqual({ heard: [false], kept: 'done' });
  expect(await start()).toEqual({ heard: [], kept: 'done' });
  expect(requestAge).toHaveBeenCalledTimes(1);
});

it('16 or 17 is asked at each start and never kept', async () => {
  requestAge.mockResolvedValue({ lower: 16, upper: 17 });
  expect(await start()).toEqual({ heard: [false], kept: null });
  expect(await start()).toEqual({ heard: [false], kept: null });
  expect(requestAge).toHaveBeenCalledTimes(2);
});

it('under 16 stays stopped while the store gives no answer, and ends at 16', async () => {
  requestAge.mockResolvedValueOnce({ lower: 13, upper: 15 });
  expect(await start()).toEqual({ heard: [true], kept: 'stop' });
  requestAge.mockRejectedValueOnce(new Error('NETWORK_ERROR'));
  expect(await start()).toEqual({ heard: [true], kept: 'stop' });
  requestAge.mockResolvedValueOnce({ lower: 16, upper: 17 });
  expect(await start()).toEqual({ heard: [true, false], kept: null });
});

it.each<[string, () => void]>([
  ['no law applies, or not shared', () => requestAge.mockResolvedValue(null)],
  ['the store fails', () => requestAge.mockRejectedValue(new Error('APP_NOT_OWNED'))],
  ['an older file without the native part', () => mockLookup.mockReturnValue(null)],
])('%s: nothing changes', async (_what, given) => {
  given();
  expect(await start()).toEqual({ heard: [], kept: null });
});

it('with the switch off no store is looked up or asked and the phone is not read, not even for a kept stop', async () => {
  flags.storeAge = false;
  await AsyncStorage.setItem(STORE_AGE_KEY, 'stop');
  const read = jest.spyOn(AsyncStorage, 'getItem');
  const { result } = await renderHook(() => useStoreAgeStop());
  await act(async () => undefined);
  expect(result.current).toBe(false);
  expect(mockLookup).not.toHaveBeenCalled();
  expect(requestAge).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});

it('the switch is off by the reader’s own default', () => {
  const env = process.env.EXPO_PUBLIC_FF_STORE_AGE;
  delete process.env.EXPO_PUBLIC_FF_STORE_AGE;
  try {
    jest.isolateModules(() => {
      expect(jest.requireActual('../../config/featureFlags').featureFlags.storeAge).toBe(false);
    });
  } finally {
    if (env !== undefined) process.env.EXPO_PUBLIC_FF_STORE_AGE = env;
  }
});
