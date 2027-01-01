import AsyncStorage from '@react-native-async-storage/async-storage';
import { builtMealApi, foodApi } from '../../../services/api';
import { SIGN_OUT_PREFIXES } from '../../../services/authActions';
import * as userCache from '../../userCache';
import { KEPT_MENUS_KEY_PREFIX, NO_MENUS, readKeptMenus, refreshMenus } from '../keptMenus';
import { readMenu } from '../readMenu';

const menuFile = jest.requireActual('./fixtures/chipotle.json');
const entry = (version?: string, more = {}) => ({ key: 'chipotle', name: 'Chipotle', also: ['chipolte'], numbers: true, version, ...more });
const chains = jest.spyOn(foodApi, 'chains');
const chainMenu = jest.spyOn(foodApi, 'chainMenu');
const usuals = jest.spyOn(builtMealApi, 'usuals');
const answer = (data: unknown) => Promise.resolve({ data }) as never;
const refused = (status?: number) => Promise.reject(Object.assign(new Error('no'), status ? { response: { status } } : {})) as never;
const owner = jest.spyOn(userCache, 'readUserCacheSync');

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  owner.mockReturnValue({ id: 'me' } as never);
  chains.mockImplementation(() => answer({ chains: [entry('v1')] }));
  chainMenu.mockImplementation(() => answer({ ...menuFile, version: 'v1' }));
  usuals.mockImplementation(() => answer({ usuals: [] }));
});

it('a menu is fetched once and then only when its version is new, however long ago that was', async () => {
  const first = await refreshMenus('me');
  expect(first.menus.chipotle.version).toBe('v1');
  jest.useFakeTimers({ now: Date.now() + 90 * 24 * 3600 * 1000, doNotFake: ['setImmediate', 'nextTick'] });
  try {
    expect(await readKeptMenus('me')).toEqual(first);
    await refreshMenus('me');
    expect(chainMenu).toHaveBeenCalledTimes(1);
    chains.mockImplementation(() => answer({ chains: [entry('v2')] }));
    chainMenu.mockImplementation(() => answer({ ...menuFile, version: 'v2' }));
    expect((await refreshMenus('me')).menus.chipotle.version).toBe('v2');
    expect((await readKeptMenus('me')).menus.chipotle.version).toBe('v2');
    expect(chainMenu).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

it.each([['no signal', undefined], ['a busy server', 503], ['too many asks', 429]])('%s: what is kept stays', async (_, status) => {
  const first = await refreshMenus('me');
  chains.mockImplementation(() => refused(status));
  expect(await refreshMenus('me')).toEqual(first);
  expect(await readKeptMenus('me')).toEqual(first);
});

it.each([['an empty body', () => answer('')], ['a food', () => answer({ id: 'chains' })], ['404', () => refused(404)]])(
  'an older server (%s): no chains, nothing asked further, and nothing kept from a newer one', async (_, old) => {
    await refreshMenus('me');
    chainMenu.mockClear();
    chains.mockImplementation(old);
    expect(await refreshMenus('me')).toEqual(NO_MENUS);
    expect(await readKeptMenus('me')).toEqual(NO_MENUS);
    expect(chainMenu).not.toHaveBeenCalled();
  });

it('a new menu that does not come, or does not hold together, leaves the old one and is asked for again', async () => {
  await refreshMenus('me');
  chains.mockImplementation(() => answer({ chains: [entry('v2')] }));
  chainMenu.mockImplementationOnce(() => refused()).mockImplementationOnce(() => answer({ ...menuFile, version: 'v2', parts: {} }));
  expect((await refreshMenus('me')).menus.chipotle.version).toBe('v1');
  expect((await refreshMenus('me')).menus.chipotle.version).toBe('v1');
  expect(chainMenu).toHaveBeenCalledTimes(3);
});

it('a chain without numbers is in the index and has no menu', async () => {
  chains.mockImplementation(() => answer({ chains: [{ key: 'quiet', name: 'Quiet', also: [], numbers: false }] }));
  expect(await refreshMenus('me')).toEqual({ chains: [{ key: 'quiet', name: 'Quiet', also: [], numbers: false }], menus: {}, usuals: [] });
  expect(chainMenu).not.toHaveBeenCalled();
});

it('the usual meals come with the menus, and stay when they are not answered', async () => {
  const numbers = { kcal: 225, protein_g: 29.5, carbs_g: 2, fat_g: 14 };
  const sent = { food_item_id: 'f1', chain: 'chipotle', chain_name: 'Chipotle', name: 'Chipotle bowl', words: 'Supergreens, chicken',
    start: 'supergreens', count: null, picks: [{ part: 'chicken', amount: 'normal' }], parts: [], ...numbers, last: { date: '2027-01-04', meal_type: 'lunch' } };
  usuals.mockImplementation(() => answer({ usuals: [sent, { chain: 'chipotle' }] }));
  const mine = { food_item_id: 'f1', chain: 'chipotle', chain_name: 'Chipotle', name: 'Chipotle bowl', words: 'Supergreens, chicken',
    meal: { start: 'supergreens', picks: [{ part: 'chicken', amount: 'normal' }] }, ...numbers, last: { date: '2027-01-04', meal_type: 'lunch' } };
  expect((await refreshMenus('me')).usuals).toEqual([mine]);
  usuals.mockImplementation(() => refused());
  expect((await refreshMenus('me')).usuals).toEqual([mine]);
  expect((await readKeptMenus('me')).usuals).toEqual([mine]);
});

it('the chains without a usual by choice come from a server that takes "off", and stay when it does not answer', async () => {
  expect((await refreshMenus('me')).no_usual).toBeUndefined();
  usuals.mockImplementation(() => answer({ usuals: [], no_usual: ['chipotle'] }));
  expect((await refreshMenus('me')).no_usual).toEqual(['chipotle']);
  usuals.mockImplementation(() => refused());
  expect((await refreshMenus('me')).no_usual).toEqual(['chipotle']);
  expect((await readKeptMenus('me')).no_usual).toEqual(['chipotle']);
});

it('each member has a key of their own, wiped at sign-out, and an answer that comes after it is not written', async () => {
  expect(SIGN_OUT_PREFIXES).toContain(KEPT_MENUS_KEY_PREFIX);
  owner.mockReturnValue(null);
  await refreshMenus('me');
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});

it('a menu with a part that is nowhere, a word for a number or an unknown amount is no menu', () => {
  const good = { ...menuFile, version: 'v1' };
  expect(readMenu(good)?.key).toBe('chipotle');
  const bad = [
    { ...good, version: undefined },
    { ...good, parts: { ...good.parts, chicken: { ...good.parts.chicken, kcal: '180' } } },
    { ...good, parts: { ...good.parts, chicken: undefined } },
    { ...good, forms: { ...good.forms, bowl: undefined } },
    JSON.parse(JSON.stringify(good).replace('"amounts":["half"', '"amounts":["third"')),
  ];
  expect(bad.map(readMenu)).toEqual(bad.map(() => null));
});
