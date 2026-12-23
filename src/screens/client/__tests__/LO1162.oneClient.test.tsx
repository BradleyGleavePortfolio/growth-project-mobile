/**
 * LO round 1 on growth-project-mobile#1162: one client, the three real pages (Home's notice, Profile, Edit profile), the
 * real copy of the user on the phone, and a stand-in for the server that keeps the row as growth-project-backend main
 * 0817456a does: src/onboarding/consultation-answers.ts:546-555 (sign-up) and src/profile/profile.service.ts:367-404
 * (PUT /profile: gym_membership sets has_gym_membership only and leaves equipment_access as it was).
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
const mockServer: { row: Record<string, unknown>; id: string; me: 'ok' | 'fails'; puts: Record<string, unknown>[] } = { row: {}, id: 'client-1', me: 'ok', puts: [] };
const mockPut = (body: Record<string, unknown>) => {
  mockServer.puts.push(body);
  const row = { ...mockServer.row };
  for (const same of ['sex', 'height_cm', 'activity_level', 'workout_days_per_week']) if (body[same] != null) row[same] = body[same];
  if (body.dob) row.date_of_birth = `${String(body.dob)}T00:00:00.000Z`;
  if (body.current_weight) row.current_weight_lbs = body.current_weight;
  if (body.target_weight) row.target_weight_lbs = body.target_weight;
  if (body.primary_goal) row.goal_type = ({ lose_fast: 'fat_loss', lose_moderate: 'fat_loss', maintain: 'maintenance', mobility: 'maintenance', gain: 'muscle_gain', gain_fast: 'muscle_gain' } as Record<string, string>)[String(body.primary_goal)];
  if (body.diet_type) row.dietary_pattern = body.diet_type === 'omnivore' ? 'none' : body.diet_type === 'mediterranean' ? 'other' : body.diet_type;
  if (Array.isArray(body.diet_restrictions)) row.dietary_restrictions = body.diet_restrictions;
  if (body.gym_membership) row.has_gym_membership = body.gym_membership === 'yes_regular' || body.gym_membership === 'yes_occasional';
  if (Array.isArray(body.equipment_access)) row.equipment_access = body.equipment_access;
  mockServer.row = row;
};
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => { throw new Error('not used'); }) },
  authApi: { me: async () => { if (mockServer.me === 'fails') throw new Error('no answer'); return { data: { id: mockServer.id, profile: { ...mockServer.row } } }; } },
  profileApi: { get: async () => ({ data: { ...mockServer.row } }), update: async (b: Record<string, unknown>) => { mockPut(b); return { data: { ...mockServer.row } }; } },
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
import { NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
/** A sign-in: the copy on the phone becomes the server's row. */
const signsIn = async () => {
  await clearUserCache();
  await setUserCache({ id: mockServer.id, email: 'client@example.test', role: 'student', profile: { ...mockServer.row } } as unknown as CurrentUser);
};
const signedUp = async (answers: object) => { mockServer.row = { ...SIGNED_UP, ...answers }; mockServer.puts = []; mockServer.me = 'ok'; await signsIn(); };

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

beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

/** Sign-up's five answers to where the client trains, as the server saves them. */
const SIGN_UP_PLACE: [string, object][] = [
  ['a gym', { has_gym_membership: true, equipment_access: ['full_gym'] }],
  ['a mix of gym and home', { has_gym_membership: true, equipment_access: ['full_gym', 'dumbbells'] }],
  ['at home, with some equipment', { has_gym_membership: false, equipment_access: ['home_gym', 'dumbbells'] }],
  ['at home or anywhere, no equipment', { has_gym_membership: false, equipment_access: ['bodyweight_only'] }],
];

describe('Profile says what the client has just saved on Edit profile: equipment', () => {
  it.each(SIGN_UP_PLACE.flatMap(([said, row]) => PLACES.map((to) => [said, to, row] as const)))('sign-up said %s, changed to %s', async (_said, to, row) => {
    await signedUp({ ...row, dietary_restrictions: ['nuts'] });
    await editProfile(async () => { await tap(to); await save(); });
    expect(mockBack).toHaveBeenCalled(); // the page closed: the save is taken as done
    expect((await editProfile()).place).toBe(to);
    const shown = await profileRow('Equipment');
    // "A gym" and "No gym membership" say less than the choice but are true; another choice's own name is not.
    const true_ = to === 'A gym' || to === 'A gym, now and then' ? ['A gym', to] : [to, 'No gym membership'];
    expect(true_).toContain(shown);
  });
});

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

it('food: after each single tap Profile and Edit profile say the same, before and after the next sign-in', async () => {
  for (const list of [['nuts'], ['nuts', 'halal'], ['other', 'pork'], []]) for (const name of ['None', 'Nut Allergy', 'Soy', 'No Pork']) {
    await signedUp({ dietary_restrictions: list });
    await editProfile(async () => { await tap(name); await save(); });
    const page = (await editProfile()).food;
    expect([list, name, (await profileRow('Allergies and restrictions')).split(', ').sort()]).toEqual([list, name, [...page].sort()]);
    await signsIn();
    expect([list, name, (await editProfile()).food]).toEqual([list, name, page]);
  }
});

it('a client nobody asked taps an allergy and takes it off again: what the pages and Home say then', async () => {
  await signedUp({ ...NEVER_ASKED });
  expect(await homeSays()).toBe('Complete your profile. Missing allergies and restrictions.');
  await editProfile(async () => { await tap('Nut Allergy'); await tap('Nut Allergy'); await save(); });
  const now = { food: (await editProfile()).food, profile: await profileRow('Allergies and restrictions'), home: await homeSays() };
  await signsIn();
  const later = { food: (await editProfile()).food, profile: await profileRow('Allergies and restrictions'), home: await homeSays() };
  expect({ now, later }).toMatchInlineSnapshot(`"see"`);
});

it('equipment after the next sign-in', async () => {
  const said: string[] = [];
  for (const [from, row] of SIGN_UP_PLACE) for (const to of PLACES) {
    await signedUp({ ...row });
    await editProfile(async () => { await tap(to); await save(); });
    const profile = await profileRow('Equipment');
    await signsIn();
    said.push(`${from} -> ${to}: Profile "${profile}"; after sign-in Edit "${(await editProfile()).place}", Profile "${await profileRow('Equipment')}"`);
  }
  expect(said).toEqual(['see']);
});
