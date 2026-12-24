jest.mock('../screens/client/EditProfileScreen', () => jest.requireActual('../screens/client/EditProfileScreen.mut_h'));
/**
 * LS lens, round 2 of growth-project-mobile#1162: Save on Edit profile, and where the client is when the answer comes.
 * Real tabs and real stacks as ClientNavigator has them (MoreTab: MoreIndex, ProfileMain, EditProfile), Home's real notice.
 */
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
const mockMe = jest.fn(), mockUpdate = jest.fn(), mockGet = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => { throw new Error('not used'); }) },
  authApi: { me: () => mockMe() }, profileApi: { update: (b: unknown) => mockUpdate(b), get: () => mockGet() },
}));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForSelf: async () => ({ data: null }) } }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../utils/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../components/community/MilestoneCabinet', () => () => null);

import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import EditProfileScreen from '../screens/client/EditProfileScreen';
import ProfileScreen from '../screens/client/ProfileScreen';
import ProfileNudge from '../components/home/ProfileNudge';
import { HomeNoticeSlot } from '../components/home/HomeNoticeSlot';
import { clearUserCache, readUserCacheSync, setUserCache } from '../lib/userCache';
import { HOME_SETUP, SIGNED_UP } from '../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../hooks/useCurrentUser';

const Tab = createBottomTabNavigator();
const More = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Home = () => <HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>;
const You = () => <Text testID="you">You</Text>;
const Other = () => <Text testID="other">Other</Text>;
const MoreStack = () => (
  <More.Navigator screenOptions={{ headerShown: false }}>
    <More.Screen name="MoreIndex" component={You} />
    <More.Screen name="ProfileMain" component={ProfileScreen} />
    <More.Screen name="EditProfile" component={EditProfileScreen} />
    <More.Screen name="Recipes" component={Other} />
  </More.Navigator>
);
const App = () => (
  <NavigationContainer ref={nav}>
    <Tab.Navigator screenOptions={{ headerShown: false }}><Tab.Screen name="Home" component={Home} /><Tab.Screen name="MoreTab" component={MoreStack} /></Tab.Navigator>
  </NavigationContainer>
);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const row = { ...SIGNED_UP, ...HOME_SETUP, dietary_restrictions: ['nuts'], target_weight_lbs: null };
function later() { let end: (e?: unknown) => void = () => undefined; const p = new Promise((yes, no) => { end = (e) => (e ? no(e) : yes({})); }); return { p, end: async (e?: unknown) => { await act(async () => end(e)); await settle(); } }; }
/** The names of the pages of the You tab, and the page in front. */
const stack = () => (nav.getRootState().routes.find((r) => r.name === 'MoreTab')?.state?.routes ?? []).map((r) => r.name);
const front = () => nav.getCurrentRoute()?.name;
type View = Awaited<ReturnType<typeof render>>;
const go = async (...a: [string, object?]) => { await act(async () => nav.navigate(...(a as [never]))); await settle(); };
async function start() {
  await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: row } as unknown as CurrentUser);
  const view = await render(<App />);
  await settle();
  return view;
}
const openEdit = async (view: View) => { await go('MoreTab', { screen: 'ProfileMain', initial: false }); await go('MoreTab', { screen: 'EditProfile' }); await waitFor(() => view.getByLabelText('Save profile')); };
const press = async (view: View, name: string) => { await fireEvent.press(view.getAllByLabelText(name)[0]); await settle(); };

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  mockMe.mockImplementation(async () => ({ data: { id: 'client-1', profile: row } }));
  mockGet.mockImplementation(async () => ({ data: row }));
  mockUpdate.mockImplementation(async () => ({}));
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

it("from Home's notice, the You tab never opened before: Save closes Edit profile, and the notice has gone", async () => {
  const view = await start();
  await fireEvent.press(view.getByLabelText(/^Complete your profile/));
  await settle();
  expect([front(), stack()]).toEqual(['EditProfile', ['MoreIndex', 'EditProfile']]);
  await fireEvent.changeText(view.getByLabelText('Target weight in pounds'), '165');
  await press(view, 'Save profile');
  expect([front(), stack()]).toEqual(['MoreIndex', ['MoreIndex']]);
  await go('Home');
  expect(view.queryByLabelText(/^Complete your profile/)).toBeNull();
});
it('from Profile: Save closes Edit profile alone, once', async () => {
  const view = await start();
  await openEdit(view);
  await press(view, 'Bodyweight only');
  await press(view, 'Save profile');
  expect([front(), stack()]).toEqual(['ProfileMain', ['MoreIndex', 'ProfileMain']]);
});
it('Save, then Home by its tab: the client stays on Home, Edit profile closes under it', async () => {
  const view = await start();
  const wait = later();
  mockUpdate.mockReturnValue(wait.p);
  await openEdit(view);
  await press(view, 'Bodyweight only');
  await press(view, 'Save profile');
  await go('Home');
  await wait.end();
  expect([front(), stack()]).toEqual(['Home', ['MoreIndex', 'ProfileMain']]);
});
it('Save, then the You tab goes back to its first page: nothing more closes', async () => {
  const view = await start();
  const wait = later();
  mockUpdate.mockReturnValue(wait.p);
  await openEdit(view);
  await press(view, 'Save profile');
  await go('MoreTab', { screen: 'MoreIndex' });
  await act(async () => nav.dispatch({ type: 'POP_TO_TOP' })); await settle();
  await go('MoreTab', { screen: 'Recipes' });
  const before = stack();
  await wait.end();
  expect([front(), stack()]).toEqual(['Recipes', before]);
});
it('Save, Back: Profile stays; Back again and Profile opened anew: stays', async () => {
  const view = await start();
  const wait = later();
  mockUpdate.mockReturnValue(wait.p);
  await openEdit(view);
  await press(view, 'Save profile');
  await press(view, 'Back');
  expect(front()).toBe('ProfileMain');
  await wait.end();
  expect([front(), stack()]).toEqual(['ProfileMain', ['MoreIndex', 'ProfileMain']]);
  expect(alert).not.toHaveBeenCalled();
});
it('Save, Back, opened again, then Save fails late: it is said once, and the page open now stays and works', async () => {
  const view = await start();
  const wait = later();
  mockUpdate.mockReturnValueOnce(wait.p);
  await openEdit(view);
  await press(view, 'Soy');
  await press(view, 'Save profile');
  await press(view, 'Back');
  await go('MoreTab', { screen: 'EditProfile' });
  await wait.end({ code: 'ERR_NETWORK' });
  expect(alert).toHaveBeenCalledTimes(1);
  expect([front(), stack()]).toEqual(['EditProfile', ['MoreIndex', 'ProfileMain', 'EditProfile']]);
  expect(view.getAllByLabelText('Soy')[0].props.accessibilityState).toMatchObject({ disabled: false });
  await press(view, 'Soy');
  await press(view, 'Save profile');
  expect(mockUpdate).toHaveBeenCalledTimes(2);
  expect(mockUpdate.mock.calls[1][0].diet_restrictions).toEqual(['nuts', 'Soy']);
  expect([front(), stack()]).toEqual(['ProfileMain', ['MoreIndex', 'ProfileMain']]);
});
it('two saves on their way, from two openings: each answer closes its own page alone, in any order', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    await clearUserCache();
    mockUpdate.mockReset();
    const waits = [later(), later()];
    mockUpdate.mockReturnValueOnce(waits[0].p).mockReturnValueOnce(waits[1].p);
    const view = await start();
    await openEdit(view);
    await press(view, 'Soy');
    await press(view, 'Save profile');
    await press(view, 'Back');
    await go('MoreTab', { screen: 'EditProfile' });
    await press(view, 'Sesame');
    await press(view, 'Save profile');
    for (const i of order) {
      await waits[i].end();
      expect(front()).toBe(i === 1 || order[0] === 1 ? 'ProfileMain' : 'EditProfile');
    }
    expect(stack()).toEqual(['MoreIndex', 'ProfileMain']);
    await view.unmount();
  }
});
it('NOTE two saves from two openings, the first one reaching the server last: an allergy of the second is not lost', async () => {
  let onServer: string[] = ['nuts'];
  mockMe.mockImplementation(async () => ({ data: { id: 'client-1', profile: { ...row, dietary_restrictions: onServer } } }));
  const waits = [later(), later()];
  let n = 0;
  mockUpdate.mockImplementation(async (b: { diet_restrictions: string[] }) => { const mine = n; n += 1; await waits[mine].p; onServer = b.diet_restrictions; return {}; });
  const view = await start();
  await openEdit(view);
  await press(view, 'Soy');
  await press(view, 'Save profile');
  await press(view, 'Back');
  await go('MoreTab', { screen: 'EditProfile' });
  await press(view, 'Sesame');
  await press(view, 'Save profile');
  await waits[1].end();
  await waits[0].end();
  expect(onServer).toEqual(expect.arrayContaining(['nuts', 'Soy', 'Sesame']));
});
it('NOTE Save, Back, opened again before the answer, then one more answer saved there: the weight of the first save stays', async () => {
  let onServer: Record<string, unknown> = { ...row, target_weight_lbs: 165 };
  const wait = later();
  let n = 0;
  mockUpdate.mockImplementation(async (b: Record<string, unknown>) => { n += 1; if (n === 1) await wait.p; onServer = { ...onServer, target_weight_lbs: b.target_weight }; return {}; });
  await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: onServer } as unknown as CurrentUser);
  const view = await render(<App />);
  await settle();
  await openEdit(view);
  await fireEvent.changeText(view.getByLabelText('Target weight in pounds'), '150');
  await press(view, 'Save profile');
  await press(view, 'Back');
  await go('MoreTab', { screen: 'EditProfile' });
  await wait.end();
  expect([onServer.target_weight_lbs, front()]).toEqual([150, 'EditProfile']);
  await press(view, 'Soy');
  await press(view, 'Save profile');
  expect(onServer.target_weight_lbs).toBe(150);
});
it('the phone\'s copy after a late answer: Profile with no connection says the new place', async () => {
  const view = await start();
  await openEdit(view);
  await press(view, 'Bodyweight only');
  await press(view, 'Save profile');
  expect(readUserCacheSync()?.profile).toMatchObject({ gym_membership: 'no_gym', equipment_access: ['bodyweight_only'] });
});
