/**
 * CLIENT-DAY-M point 2: Home right after a coach's code. Home (rings), the code sheet, the hook and the saved person are
 * the real ones; the network is the stand-in. Home shows the coach at once, without a read of the person; a person who is
 * signed out, or another one on this phone, is never given what came too late; nothing new draws nothing.
 */
import React, { Profiler } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-sqlite', () => require('../offline/__fixtures__/phoneDatabase'));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn(), refreshEntitlement: jest.fn(async () => undefined) }),
}));
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, romanChat: true, clientHomeRings: true } };
});

import HomeScreen from '../screens/client/HomeScreen';
import CoachCodeSheet from '../components/coachless/CoachCodeSheet';
import { clearUserCache, patchUserCache, readUserCache, setUserCache } from '../lib/userCache';
import { queryClient } from '../services/queryClient';
import { answerWith, asked, type Answer } from '../services/__fixtures__/phoneNetwork';
import { authEvents } from '../utils/authEvents';

const PERSON = { id: 'client-day-m', email: 'jordan@example.com', role: 'student', name: 'Jordan Lee' };
const OTHER = { id: 'client-other', email: 'riley@example.com', role: 'student', name: 'Riley Hart' };
const COACH = { id: 'coach-1', name: 'Sam Rivera', photo_url: null, business_name: null, bio: null };
const JOINED = { status: 201, data: { status: 'attached', already_attached: false, coach: COACH, next: { featured_package: null, packages_available: 0 } } };

let drawn = 0;
const Stack = createNativeStackNavigator();
const Home = () => (
  <>
    <Profiler id="home" onRender={() => { drawn += 1; }}><HomeScreen /></Profiler>
    <CoachCodeSheet visible initialCode="GP-A1B2C3" debounceMs={0} onClose={jest.fn()} onAttached={jest.fn()} onChoosePlan={jest.fn()} onMessageCoach={jest.fn()} />
  </>
);
async function home(redeem: () => Answer | Promise<Answer>) {
  answerWith({
    'POST /coachless/coach-code/check': { data: { valid: true, coach: COACH } },
    'POST /coachless/coach-code/redeem': redeem,
    'GET /me/feature-flags': { data: { flags: {} } },
  });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="Home" component={Home} /></Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await view.findByTestId('home-roman-locked-header');
  await view.findByTestId('coach-code-valid');
  await settled();
  return view;
}
/** Everything that was on its way has landed. */
const settled = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const signOut = () => act(async () => { await clearUserCache(); authEvents.emit('logout'); });
const signIn = (person: typeof PERSON) => act(async () => { await setUserCache(person); authEvents.emit('login'); });

beforeEach(async () => {
  queryClient.clear();
  await clearUserCache();
  await setUserCache(PERSON);
});
afterEach(() => queryClient.clear());

it('the code joins: Home has the coach at once, and nobody asked the server who this is', async () => {
  const view = await home(() => JOINED);
  await fireEvent.press(view.getByTestId('coach-code-join'));
  await waitFor(() => expect(view.getByTestId('home-message-coach')).toBeTruthy());
  expect(view.queryByTestId('home-roman-locked-header')).toBeNull();
  expect(asked.filter((a) => a.startsWith('GET /auth/me'))).toEqual([]);
});

it('two taps at once and an answer that takes its time: one request, and Home changes when it comes', async () => {
  let answer: (a: Answer) => void = () => undefined;
  const view = await home(() => new Promise<Answer>((resolve) => { answer = resolve; }));
  await act(async () => {
    fireEvent.press(view.getByTestId('coach-code-join'));
    fireEvent.press(view.getByTestId('coach-code-join'));
  });
  await settled();
  expect(view.queryByTestId('home-message-coach')).toBeNull();
  await act(async () => { answer(JOINED); });
  await waitFor(() => expect(view.getByTestId('home-message-coach')).toBeTruthy());
  expect(asked.filter((a) => a === 'POST /coachless/coach-code/redeem')).toHaveLength(1);
});

it('no signal: nothing is joined, and Home stays as it was', async () => {
  const view = await home(() => null);
  await fireEvent.press(view.getByTestId('coach-code-join'));
  await settled();
  expect(view.getByTestId('home-roman-locked-header')).toBeTruthy();
  expect(await readUserCache()).toEqual(PERSON);
});

it('one change of the saved person draws Home once', async () => {
  await home(() => JOINED);
  drawn = 0;
  await act(async () => { await patchUserCache({ coach_id: COACH.id }); });
  expect(drawn).toBe(1);
});

it('the same person written again draws nothing', async () => {
  await home(() => JOINED);
  drawn = 0;
  await act(async () => { await setUserCache({ ...PERSON }); await patchUserCache({ name: PERSON.name }); });
  await settled();
  expect(drawn).toBe(0);
});

it('signed out while the code is on its way, another person signs in: that person has no coach', async () => {
  let answer: (a: Answer) => void = () => undefined;
  const view = await home(() => new Promise<Answer>((resolve) => { answer = resolve; }));
  await fireEvent.press(view.getByTestId('coach-code-join'));
  await waitFor(() => expect(asked).toContain('POST /coachless/coach-code/redeem'));
  await signOut();
  await signIn(OTHER);
  await act(async () => { answer(JOINED); });
  await settled();
  expect(await readUserCache()).toEqual(OTHER);
  expect(view.queryByTestId('home-message-coach')).toBeNull();
});
