/**
 * LO round 2 on growth-project-mobile#1162: many random days of one client (saves, refused saves, lost answers, other
 * changes, signing in again). After each day Profile, Edit profile and the server's row name one place, and food stands.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  return {
    NavigationContext: R.createContext(undefined),
    useNavigation: () => ({ goBack: mockBack, navigate: jest.fn() }),
    useFocusEffect: (cb: () => void | (() => void)) => R.useEffect(cb, [cb]),
  };
});
const mockServer: { row: Record<string, unknown>; puts: Record<string, unknown>[]; answerLost?: boolean; refuse?: boolean } = { row: {}, puts: [] };
const mockEquipment = ['full_gym', 'home_gym', 'dumbbells', 'kettlebells', 'barbell', 'resistance_bands', 'pull_up_bar', 'cardio_machine', 'bodyweight_only', 'other'];
const mockPut = async (body: Record<string, unknown>) => {
  mockServer.puts.push(body);
  const list = body.equipment_access as string[] | undefined;
  if (list?.some((word) => !mockEquipment.includes(word))) throw { response: { status: 400 } };
  if (mockServer.refuse) { mockServer.refuse = false; throw { code: 'ERR_NETWORK' }; }
  const row = { ...mockServer.row };
  if (body.activity_level) row.activity_level = body.activity_level;
  if (body.target_weight) row.target_weight_lbs = body.target_weight;
  if (Array.isArray(body.diet_restrictions)) row.dietary_restrictions = body.diet_restrictions;
  if (body.gym_membership) row.has_gym_membership = String(body.gym_membership).startsWith('yes');
  if (list) row.equipment_access = list;
  mockServer.row = row;
  if (mockServer.answerLost) { mockServer.answerLost = false; throw { code: 'ERR_NETWORK' }; }
  return { data: { ...row } };
};
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => { throw new Error('not used'); }) },
  authApi: { me: async () => ({ data: { id: 'client-1', profile: { ...mockServer.row } } }) },
  profileApi: { get: async () => ({ data: { ...mockServer.row } }), update: (body: Record<string, unknown>) => mockPut(body) },
}));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: async () => ({ data: null }) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/community/MilestoneCabinet', () => () => null);

import EditProfileScreen from '../EditProfileScreen';
import ProfileScreen from '../ProfileScreen';
import { HomeNoticeSlot } from '../../../components/home/HomeNoticeSlot';
import ProfileNudge from '../../../components/home/ProfileNudge';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { HOME_SETUP, NEVER_ASKED, NO_EQUIPMENT, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
/** A sign-in: the copy on the phone becomes the server's row. */
const signsIn = async () => {
  await clearUserCache();
  await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: { ...mockServer.row } } as unknown as CurrentUser);
};
const signedUp = async (answers: object) => { mockServer.row = { ...SIGNED_UP, ...answers }; mockServer.puts = []; await signsIn(); };

const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
const FOODS = ['None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame', 'Fish', 'Gluten-Free',
  'No Pork', 'No Beef', 'No Fish', 'No Spicy', 'Halal only', 'Kosher only', 'Something else'];
/** What Edit profile shows as picked when it is opened now. `then` runs on the open page. */
async function editProfile(then?: () => Promise<void>) {
  const page = await render(<EditProfileScreen />);
  await settle();
  const picked = (names: string[]) => names.filter((n) => screen.queryAllByLabelText(n)[0]?.props.accessibilityState?.selected);
  const shows = { place: picked(PLACES)[0], food: picked(FOODS) };
  if (then) await then();
  await page.unmount();
  return shows;
}
const tap = (name: string) => fireEvent.press(screen.queryAllByLabelText(name)[0]);
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
/** The words of one row of Profile, opened now. */
async function profileRow(label: string) {
  const page = await render(<ProfileScreen />);
  await settle();
  const said = String(page.getByLabelText(new RegExp(`^${label}: `)).props.accessibilityLabel);
  await page.unmount();
  return said.replace(`${label}: `, '').replace('. Tap to edit.', '');
}
async function homeSays() {
  const page = await render(<HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>);
  await settle();
  const notice = page.queryByTestId('profile-nudge');
  const words = notice ? String(within(notice).getByLabelText(/^Complete your profile/).props.accessibilityLabel) : null;
  await page.unmount();
  return words;
}

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());


const SAID: Record<string, string> = { 'A gym': 'A gym', 'A gym, now and then': 'A gym', 'Home setup': 'Home setup', 'Bodyweight only': 'Bodyweight only' };
const FIRST: Record<string, string> = { 'A gym': 'full_gym', 'Home setup': 'home_gym', 'Bodyweight only': 'bodyweight_only' };
const PIECES = ['dumbbells', 'kettlebells', 'resistance_bands', 'barbell', 'pull_up_bar', 'cardio_machine', 'other'];
function dice(seed: number) { let s = seed; return (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); }; }

it.each(Array.from({ length: 40 }, (_, i) => i + 1))('walk %i', async (seed) => {
  const d = dice(seed * 7919);
  const own = PIECES.filter(() => d(3) === 0);
  const start = [
    { has_gym_membership: true, equipment_access: ['full_gym'] }, { has_gym_membership: true, equipment_access: ['full_gym', ...own] },
    { has_gym_membership: false, equipment_access: ['home_gym', ...own] }, { has_gym_membership: false, equipment_access: ['bodyweight_only'] },
  ][d(4)];
  const food = [['nuts'], ['nuts', 'halal'], [], ['other']][d(4)];
  await signedUp({ ...start, dietary_restrictions: food });
  let truth = await profileRow('Equipment');
  const log: unknown[] = [start.equipment_access];
  for (let day = 0; day < 6; day += 1) {
    const what = d(6);
    if (what === 0) { await signsIn(); log.push('signs in'); }
    else if (what === 1) { await editProfile(async () => { await tap(['Active', 'Sedentary'][d(2)]); await save(); }); log.push('something else'); }
    else {
      const to = PLACES[d(4)], bad = d(3), then = PLACES[d(4)], first = PLACES[d(4)];
      await editProfile(async () => {
        if (d(2)) await tap(first);
        await tap(to);
        if (bad === 1) { mockServer.refuse = true; await save(); await tap(then); }
        if (bad === 2) { mockServer.answerLost = true; await save(); await tap(then); }
        await save();
      });
      truth = SAID[bad ? then : to];
      log.push([to, ['ok', 'refused', 'lost'][bad], bad ? then : '']);
    }
    const list = mockServer.row.equipment_access as string[];
    expect([log, await profileRow('Equipment'), SAID[(await editProfile()).place], list[0], mockServer.row.has_gym_membership])
      .toEqual([log, truth, truth, FIRST[truth], truth === 'A gym']);
    expect(new Set(list).size).toBe(list.length);
    expect(mockServer.row.dietary_restrictions).toEqual(food);
    expect(await homeSays()).toBeNull();
  }
});
it.each(Array.from({ length: 12 }, (_, i) => i + 1))('nobody asked, walk %i: the list never fills and Home never stops asking', async (seed) => {
  const d = dice(seed * 104729);
  await signedUp({ ...NEVER_ASKED, has_gym_membership: d(2) === 0 });
  for (let day = 0; day < 5; day += 1) {
    const to = PLACES[d(4)], bad = d(3);
    await editProfile(async () => {
      await tap(to);
      if (bad === 1) { mockServer.refuse = true; await save(); }
      if (bad === 2) { mockServer.answerLost = true; await save(); }
      await save();
    });
    if (d(2)) await signsIn();
    expect(mockServer.row.equipment_access).toEqual([]);
    expect(mockServer.puts.some((p) => 'equipment_access' in p || 'diet_restrictions' in p)).toBe(false);
    expect(await homeSays()).toContain('allergies and restrictions');
    expect((await editProfile()).food).toEqual([]);
  }
});
it('the page holds "Halal only" chosen at sign-up beside a changed place: not one food word moves, and the list of food is not in the request', async () => {
  await signedUp({ ...HOME_SETUP, dietary_restrictions: ['nuts', 'halal', 'other'] });
  await editProfile(async () => { await tap('Bodyweight only'); await save(); });
  expect(mockServer.puts).toHaveLength(1);
  expect(mockServer.puts[0]).not.toHaveProperty('diet_restrictions');
  expect(mockServer.row.dietary_restrictions).toEqual(['nuts', 'halal', 'other']);
  expect(NO_EQUIPMENT.equipment_access).toEqual(mockServer.row.equipment_access);
});
it('a refused save, then Save again with no other tap: the list goes along the second time too', async () => {
  await signedUp(HOME_SETUP);
  await editProfile(async () => { await tap('Bodyweight only'); mockServer.refuse = true; await save(); await save(); });
  expect(mockServer.puts.map((p) => p.equipment_access)).toEqual([['bodyweight_only'], ['bodyweight_only']]);
  expect(await profileRow('Equipment')).toBe('Bodyweight only');
});
it('a save whose answer was lost, the page left; the place it shows as picked is tapped and saved: Profile names that one', async () => {
  await signedUp(HOME_SETUP);
  await editProfile(async () => { await tap('Bodyweight only'); mockServer.answerLost = true; await save(); });
  await editProfile(async () => { await tap('Home setup'); await save(); });
  expect(mockServer.row.equipment_access).toEqual(['home_gym', 'dumbbells']);
  expect(await profileRow('Equipment')).toBe('Home setup');
});
