jest.mock('../../../screens/client/EditProfileScreen', () => jest.requireActual('../../../screens/client/EditProfileScreen.mut_h'));
/**
 * PROFILE-TRUE-M fix round 1 (from the LO audit of growth-project-mobile#1162): one client saves on Edit profile and then
 * reads Profile, Edit profile and Home's notice. The real pages and the real copy of the user on the phone; the server is
 * a stand-in that keeps the row as growth-project-backend main 0817456a does: src/profile/profile.service.ts:367-404
 * (gym_membership sets has_gym_membership and nothing else) and src/profile/profile.dto.ts:145-162 (the equipment words it takes).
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
const mockServer: { row: Record<string, unknown>; puts: Record<string, unknown>[]; answerLost?: boolean } = { row: {}, puts: [] };
const mockEquipment = ['full_gym', 'home_gym', 'dumbbells', 'kettlebells', 'barbell', 'resistance_bands', 'pull_up_bar', 'cardio_machine', 'bodyweight_only', 'other'];
const mockPut = async (body: Record<string, unknown>) => {
  mockServer.puts.push(body);
  const list = body.equipment_access as string[] | undefined;
  if (list?.some((word) => !mockEquipment.includes(word))) throw { response: { status: 400 } };
  const row = { ...mockServer.row };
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

describe('equipment: Profile names what the client has just saved on Edit profile', () => {
  /** Sign-up's four answers to where the client trains, as the server saves them, and the single pieces in them. */
  const SIGN_UP: [string, { equipment_access?: string[] }, string[]][] = [
    ['a gym', {}, []],
    ['a mix of gym and home', { equipment_access: ['full_gym', 'dumbbells', 'other'] }, ['dumbbells', 'other']],
    ['at home, with some equipment', HOME_SETUP, ['dumbbells']],
    ['at home or anywhere, no equipment', NO_EQUIPMENT, []],
  ];
  /** The server keeps no more of a gym than yes or no, so Profile says "A gym" for both gym rows. */
  const SAID: Record<string, string> = { 'A gym': 'A gym', 'A gym, now and then': 'A gym', 'Home setup': 'Home setup', 'Bodyweight only': 'Bodyweight only' };
  const LIST: Record<string, (own: string[]) => string[]> = {
    'A gym': (own) => ['full_gym', ...own], 'A gym, now and then': (own) => ['full_gym', ...own],
    'Home setup': (own) => ['home_gym', ...own], 'Bodyweight only': () => ['bodyweight_only'],
  };
  it.each(SIGN_UP.flatMap(([said, answers, own]) => PLACES.map((to) => [said, to, answers, own] as const)))('sign-up said %s, changed to %s', async (_said, to, answers, own) => {
    await signedUp({ ...answers, dietary_restrictions: ['nuts'] });
    await editProfile(async () => { await tap(to); await save(); });
    expect(alert).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect((await editProfile()).place).toBe(to);
    expect(await profileRow('Equipment')).toBe(SAID[to]);
    expect(mockServer.row.equipment_access).toEqual(LIST[to](own)); // what sign-up writes for this answer, the pieces kept
    await signsIn();
    expect((await editProfile()).place).toBe(SAID[to]);
    expect(await profileRow('Equipment')).toBe(SAID[to]);
  });
  it('changed there and back: the pieces named at sign-up are still there', async () => {
    await signedUp(HOME_SETUP);
    await editProfile(async () => { await tap('A gym'); await save(); });
    await editProfile(async () => { await tap('Home setup'); await save(); });
    expect(mockServer.row).toMatchObject({ has_gym_membership: false, equipment_access: ['home_gym', 'dumbbells'] });
  });
  it('a save whose answer was lost, then the old place picked again: Profile names that one', async () => {
    await signedUp(HOME_SETUP);
    mockServer.answerLost = true;
    await editProfile(async () => {
      await tap('Bodyweight only'); await save();
      expect(alert).toHaveBeenCalledTimes(1);
      expect(mockServer.row.equipment_access).toEqual(['bodyweight_only']); // the server has it all the same
      await tap('Home setup'); await save();
    });
    expect(mockServer.row.equipment_access).toEqual(['home_gym', 'dumbbells']);
    expect(await profileRow('Equipment')).toBe('Home setup');
  });
  it('left alone while something else is changed: the list is not in the request', async () => {
    await signedUp(HOME_SETUP);
    await editProfile(async () => { await tap('Active'); await save(); });
    expect(mockServer.puts).toHaveLength(1);
    expect(mockServer.puts[0]).not.toHaveProperty('equipment_access');
  });
  it.each(PLACES)('nobody asked this client about food, %s picked: the empty list stays empty, and Home still asks', async (to) => {
    await signedUp({ ...NEVER_ASKED, has_gym_membership: false });
    await editProfile(async () => { await tap(to); await save(); });
    expect(mockServer.puts[0]).toHaveProperty('gym_membership');
    expect(mockServer.puts[0]).not.toHaveProperty('equipment_access');
    for (const later of [async () => undefined, signsIn]) {
      await later();
      expect(await homeSays()).toContain('allergies and restrictions');
      expect((await editProfile()).food).toEqual([]);
      expect(await profileRow('Allergies and restrictions')).toBe('Not set');
    }
  });
});

describe('food: the pages agree after a save', () => {
  it('a client with a nut allergy: nothing changed, something changed, back to Home, signed out and in', async () => {
    await signedUp({ dietary_restrictions: ['nuts'], target_weight_lbs: null });
    expect(await homeSays()).toBe('Complete your profile. Missing target weight.');
    expect((await editProfile(save)).food).toEqual(['Nut Allergy']);
    expect(mockServer.row.dietary_restrictions).toEqual(['nuts']);
    expect(await profileRow('Allergies and restrictions')).toBe('Nut Allergy');
    expect(await homeSays()).toBe('Complete your profile. Missing target weight.');
    await editProfile(async () => { await fireEvent.changeText(screen.getByLabelText('Target weight in pounds'), '165'); await tap('Sesame'); await save(); });
    expect(mockServer.row.dietary_restrictions).toEqual(['nuts', 'Sesame']);
    expect(await profileRow('Allergies and restrictions')).toBe('Nut Allergy, Sesame');
    expect(await homeSays()).toBeNull();
    await signsIn();
    expect((await editProfile()).food).toEqual(['Nut Allergy', 'Sesame']);
    expect(await homeSays()).toBeNull();
  });
  it('after each single tap Profile and Edit profile say the same, before and after the next sign-in', async () => {
    for (const list of [['nuts'], ['nuts', 'halal'], ['other', 'pork'], []]) for (const name of ['None', 'Nut Allergy', 'Soy', 'No Pork']) {
      await signedUp({ dietary_restrictions: list });
      await editProfile(async () => { await tap(name); await save(); });
      const page = (await editProfile()).food;
      expect([list, name, (await profileRow('Allergies and restrictions')).split(', ').sort()]).toEqual([list, name, [...page].sort()]);
      await signsIn();
      expect([list, name, (await editProfile()).food]).toEqual([list, name, page]);
    }
  });
});
