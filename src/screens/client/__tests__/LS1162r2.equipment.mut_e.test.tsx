jest.mock('../../../screens/client/EditProfileScreen', () => jest.requireActual('../../../screens/client/EditProfileScreen.mut_e'));
/**
 * LS lens, round 2 of growth-project-mobile#1162: the equipment list that now goes along with a tapped place. The real
 * pages and the real copy on the phone. The server is a stand-in written line by line from growth-project-backend main
 * a54f036c: profile.dto.ts (an unknown field or word refuses the whole save) and profile.service.ts (mapLegacyProfileFields).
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
type Row = Record<string, unknown>;
const mockServer: { row: Row; puts: Row[]; refused: string[]; next?: 'offline' | 'lost'; hold?: Promise<void> } = { row: {}, puts: [], refused: [] };
const mockWords = ['full_gym', 'home_gym', 'dumbbells', 'kettlebells', 'barbell', 'resistance_bands', 'pull_up_bar', 'cardio_machine', 'bodyweight_only', 'other'];
const mockTaken: Record<string, (v: any) => boolean> = {
  sex: (v) => ['male', 'female', 'prefer_not_to_say'].includes(v), dob: (v) => /^\d{4}-\d{2}-\d{2}/.test(v),
  target_weight: (v) => v >= 1 && v <= 1000, current_weight: (v) => v >= 1 && v <= 1000, height_cm: (v) => v >= 50 && v <= 300,
  diet_type: (v) => ['omnivore', 'none', 'vegetarian', 'vegan', 'pescatarian', 'keto', 'paleo', 'mediterranean', 'other'].includes(v),
  workout_days_per_week: (v) => Number.isInteger(v) && v >= 0 && v <= 7,
  gym_membership: (v) => ['yes_regular', 'yes_occasional', 'home_gym', 'no_gym'].includes(v),
  equipment_access: (v) => Array.isArray(v) && v.every((w: unknown) => mockWords.includes(w as string)),
  activity_level: (v) => ['sedentary', 'light', 'moderate', 'active', 'very_active'].includes(v),
  primary_goal: (v) => ['lose_fast', 'lose_moderate', 'maintain', 'gain', 'gain_fast', 'mobility'].includes(v),
  diet_restrictions: (v) => Array.isArray(v) && v.length <= 30 && v.every((w: unknown) => typeof w === 'string' && w.length <= 80),
  tdee: Number.isFinite, calorie_target: Number.isFinite, protein_target: Number.isFinite, carbs_target: Number.isFinite, fat_target: Number.isFinite,
};
const mockGoal: Record<string, string> = { lose_fast: 'fat_loss', lose_moderate: 'fat_loss', maintain: 'maintenance', mobility: 'maintenance', gain: 'muscle_gain', gain_fast: 'muscle_gain' };
const mockPut = async (body: Row) => {
  mockServer.puts.push(body);
  const how = mockServer.next;
  mockServer.next = undefined;
  if (mockServer.hold) await mockServer.hold;
  if (how === 'offline') throw { code: 'ERR_NETWORK' };
  const wrong = Object.entries(body).filter(([k, v]) => !mockTaken[k]?.(v)).map(([k]) => k);
  if (wrong.length) { mockServer.refused.push(...wrong); throw { response: { status: 400 } }; }
  const row = { ...mockServer.row };
  const set = (k: string, v: unknown) => { if (v !== undefined && v !== null) row[k] = v; };
  set('sex', body.sex); set('height_cm', body.height_cm); set('activity_level', body.activity_level); set('workout_days_per_week', body.workout_days_per_week);
  set('date_of_birth', body.dob && `${String(body.dob).slice(0, 10)}T00:00:00.000Z`);
  set('current_weight_lbs', body.current_weight); set('target_weight_lbs', body.target_weight);
  set('goal_type', body.primary_goal && mockGoal[String(body.primary_goal)]);
  set('dietary_pattern', body.diet_type && (body.diet_type === 'omnivore' ? 'none' : body.diet_type === 'mediterranean' ? 'other' : body.diet_type));
  set('dietary_restrictions', body.diet_restrictions);
  set('has_gym_membership', body.gym_membership && ['yes_regular', 'yes_occasional'].includes(String(body.gym_membership)));
  set('equipment_access', body.equipment_access);
  mockServer.row = row;
  if (how === 'lost') throw { code: 'ERR_NETWORK' };
  return { data: { ...row } };
};
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => { throw new Error('not used'); }) },
  authApi: { me: async () => ({ data: { id: 'client-1', profile: { ...mockServer.row } } }) },
  profileApi: { get: async () => ({ data: { ...mockServer.row } }), update: (body: Row) => mockPut(body) },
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
import { equipmentForPlace, getProfileCompletion } from '../../../lib/profileCompletion';
import { clearUserCache, readUserCacheSync, setUserCache } from '../../../lib/userCache';
import { HOME_SETUP, NEVER_ASKED, NO_EQUIPMENT, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const signsIn = async () => {
  await clearUserCache();
  await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: { ...mockServer.row } } as unknown as CurrentUser);
};
const signedUp = async (answers: object) => { mockServer.row = { ...SIGNED_UP, ...answers }; mockServer.puts = []; mockServer.refused = []; mockServer.next = undefined; mockServer.hold = undefined; await signsIn(); };
const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
const ON_PROFILE: Record<string, string> = { 'A gym': 'A gym', 'A gym, now and then': 'A gym', 'Home setup': 'Home setup', 'Bodyweight only': 'Bodyweight only' };
const FOODS = ['None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame', 'Fish', 'Gluten-Free', 'Halal only', 'Kosher only', 'Something else'];
const picked = (names: string[]) => names.filter((n) => screen.queryAllByLabelText(n)[0]?.props.accessibilityState?.selected);
const tap = (name: string) => fireEvent.press(screen.queryAllByLabelText(name)[0]);
const pressSave = () => fireEvent.press(screen.getByLabelText('Save profile'));
const save = async () => { await pressSave(); await settle(); };
async function editProfile(then?: () => Promise<void>) {
  const page = await render(<EditProfileScreen />);
  await settle();
  const shows = { place: picked(PLACES), food: picked(FOODS) };
  if (then) await then();
  await page.unmount();
  return shows;
}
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
/** What each page says of the place now. */
const pages = async () => ({ edit: (await editProfile()).place, profile: await profileRow('Equipment'), home: await homeSays() });
const listFor = (place: string) => (place.startsWith('A gym') ? 'full_gym' : place === 'Home setup' ? 'home_gym' : 'bodyweight_only');

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

const SIGN_UP: [string, object][] = [
  ['a gym', {}],
  ['a mix', { equipment_access: ['full_gym'] }],
  ['at home, everything named', { has_gym_membership: false, equipment_access: ['home_gym', 'dumbbells', 'kettlebells', 'resistance_bands', 'barbell', 'pull_up_bar', 'cardio_machine', 'other'] }],
  ['no equipment', NO_EQUIPMENT],
];

describe('two changes in a row, each saved: every page says the last one, and the list names it', () => {
  it.each(SIGN_UP.flatMap(([said, answers]) => PLACES.map((first) => [said, first, answers] as const)))('sign-up said %s, then %s, then each of the four', async (_said, first, answers) => {
    for (const second of PLACES) for (const signOutBetween of [false, true]) {
      await signedUp({ ...answers, dietary_restrictions: ['nuts'] });
      await editProfile(async () => { await tap(first); await save(); });
      if (signOutBetween) await signsIn();
      await editProfile(async () => { await tap(second); await save(); });
      const at = `${first} > ${second}, signed out between: ${signOutBetween}`;
      expect([at, mockServer.refused, alert.mock.calls.length]).toEqual([at, [], 0]);
      expect([at, await pages()]).toEqual([at, { edit: [second], profile: ON_PROFILE[second], home: null }]);
      expect([at, (mockServer.row.equipment_access as string[])[0]]).toEqual([at, listFor(second)]);
      expect([at, mockServer.row.dietary_restrictions]).toEqual([at, ['nuts']]);
      await signsIn();
      expect([at, await pages()]).toEqual([at, { edit: [ON_PROFILE[second]], profile: ON_PROFILE[second], home: null }]);
    }
  });
});

describe('slow, failed, late', () => {
  it('no connection: the server and every page keep the old place; the same page saves it when the line is back', async () => {
    await signedUp(HOME_SETUP);
    await editProfile(async () => {
      mockServer.next = 'offline';
      await tap('Bodyweight only'); await save();
      expect(alert).toHaveBeenCalledTimes(1);
      expect([mockServer.row.equipment_access, readUserCacheSync()?.profile?.equipment_access, readUserCacheSync()?.profile?.gym_membership]).toEqual([['home_gym', 'dumbbells'], ['home_gym', 'dumbbells'], undefined]);
      expect(picked(PLACES)).toEqual(['Bodyweight only']);
      await save();
      expect(mockServer.row).toMatchObject({ has_gym_membership: false, equipment_access: ['bodyweight_only'] });
    });
    expect(await pages()).toEqual({ edit: ['Bodyweight only'], profile: 'Bodyweight only', home: null });
  });
  it('no connection, and the page left: nothing has changed anywhere', async () => {
    await signedUp(HOME_SETUP);
    await editProfile(async () => { mockServer.next = 'offline'; await tap('A gym'); await save(); });
    expect(await pages()).toEqual({ edit: ['Home setup'], profile: 'Home setup', home: null });
  });
  it('tapped away and back before Save: the pieces are kept', async () => {
    await signedUp(HOME_SETUP);
    await editProfile(async () => { for (const p of ['Bodyweight only', 'A gym', 'Home setup']) await tap(p); await save(); });
    expect(mockServer.row.equipment_access).toEqual(['home_gym', 'dumbbells']);
  });
  it('NOTE there and back over Bodyweight only, each saved: the pieces named at sign-up are gone', async () => {
    await signedUp(HOME_SETUP);
    await editProfile(async () => { await tap('Bodyweight only'); await save(); });
    await editProfile(async () => { await tap('Home setup'); await save(); });
    expect(mockServer.row.equipment_access).toEqual(['home_gym', 'dumbbells']);
  });
  it('NOTE the page opened again while the first save is on its way, then another answer saved there: both pages say one place', async () => {
    await signedUp(HOME_SETUP);
    let go: () => void = () => undefined;
    mockServer.hold = new Promise((r) => { go = r; });
    const first = await render(<EditProfileScreen />);
    await settle();
    await tap('Bodyweight only'); await save();
    await first.unmount(); // Back
    const second = await render(<EditProfileScreen />);
    await settle();
    await act(async () => go()); await settle();
    mockServer.hold = undefined;
    await tap('Active'); await save();
    await second.unmount();
    const now = await pages();
    expect(now.edit).toEqual([now.profile]);
  });
});

describe('an account nobody asked, in every form an empty list can have', () => {
  it.each([[[]], [null], [undefined]])('equipment_access %j: no place fills it, on the phone or on the server; every page still asks', async (empty) => {
    for (const to of PLACES) for (const more of ['', 'Active']) {
      await signedUp({ ...NEVER_ASKED, has_gym_membership: false, equipment_access: empty });
      await editProfile(async () => { await tap(to); if (more) await tap(more); await save(); await save(); });
      expect(mockServer.puts.every((p) => !('equipment_access' in p) && !('diet_restrictions' in p))).toBe(true);
      for (const later of [async () => undefined, signsIn]) {
        await later();
        expect(getProfileCompletion(readUserCacheSync()).missing).toContain('diet_restrictions');
        expect(await homeSays()).toContain('allergies and restrictions');
        expect((await editProfile()).food).toEqual([]);
        expect(await profileRow('Allergies and restrictions')).toBe('Not set');
      }
    }
  });
  it('the list cleared at the end of sign-up stays unanswered when a place is saved', async () => {
    await signedUp({ ...HOME_SETUP, dietary_restrictions: ['nuts'] });
    await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: { ...mockServer.row, dietary_restrictions: null } } as unknown as CurrentUser);
    await editProfile(async () => { await tap('Bodyweight only'); await save(); });
    expect(mockServer.puts[0]).not.toHaveProperty('diet_restrictions');
    expect(await homeSays()).toContain('allergies and restrictions');
    expect((await editProfile()).food).toEqual([]);
    expect(mockServer.row.dietary_restrictions).toEqual(['nuts']);
  });
  it('a sign-up left halfway, where it was done, food not asked: a place never makes None of it', async () => {
    await signedUp({ ...HOME_SETUP, dietary_restrictions: [], dietary_pattern: null, onboardingCompleted: false });
    for (const to of PLACES) {
      await editProfile(async () => { await tap(to); await save(); });
      await signsIn();
      expect((await editProfile()).food).toEqual([]);
      expect(getProfileCompletion(readUserCacheSync()).missing).toContain('diet_restrictions');
    }
  });
});

describe('the list by itself', () => {
  const PIECES = ['dumbbells', 'kettlebells', 'resistance_bands', 'barbell', 'pull_up_bar', 'cardio_machine', 'other'];
  it('every list sign-up can write, every place: one place word, first; only words the server takes; no piece lost but by Bodyweight only', () => {
    let seen = 0;
    for (let bits = 0; bits < 2 ** PIECES.length; bits += 1) {
      const own = PIECES.filter((_p, i) => bits & (1 << i));
      for (const saved of [['full_gym', ...own], ['home_gym', ...own], ['bodyweight_only'], [...own, 'home_gym'], ['full_gym', 'home_gym', ...own]]) for (const place of ['yes_regular', 'yes_occasional', 'home_gym', 'no_gym']) {
        const frozen = Object.freeze([...saved]) as unknown as string[];
        const out = equipmentForPlace({ equipment_access: frozen }, place) ?? [];
        const kept = saved.filter((w) => PIECES.includes(w));
        expect(out).toEqual(place === 'no_gym' ? ['bodyweight_only'] : [place === 'home_gym' ? 'home_gym' : 'full_gym', ...kept]);
        expect(out.every((w) => mockWords.includes(w))).toBe(true);
        seen += 1;
      }
    }
    expect(seen).toBe(2560);
  });
  it.each([[null], [undefined], [{}], [{ equipment_access: null }], [{ equipment_access: [] }], [{ equipment_access: 'home_gym' }]])('%j gives no list', (p) => {
    for (const place of ['yes_regular', 'yes_occasional', 'home_gym', 'no_gym']) expect(equipmentForPlace(p as never, place)).toBeUndefined();
  });
});
