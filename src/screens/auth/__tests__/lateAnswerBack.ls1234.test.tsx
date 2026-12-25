/** Review of growth-project-mobile#1234, LS lens, point 9: the answer to Create account comes while Sign in is in front, and the person goes back. */
import React from 'react';
import { AccessibilityInfo, Keyboard, Platform, ScrollView, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockRegister = jest.fn();
jest.mock('../../../services/api', () => ({ authApi: { getSignupPolicy: async () => ({ data: { invite_code_required: false, providers: ['email'], role_choice: false } }), register: () => mockRegister() } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn(), isAppleAuthAvailable: async () => false }));
import CreateAccountScreen from '../CreateAccountScreen';
import LoginScreen from '../LoginScreen';
import { featureFlags } from '../../../config/featureFlags';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

jest.replaceProperty(featureFlags, 'firstRunV2', true); // the look that ships
const Stack = createNativeStackNavigator();
const drawn = (at: object) => () => ({ getBoundingClientRect: () => at });

const nav = createNavigationContainerRef<Record<string, object | undefined>>();

it('back on Create account, the answer that came meanwhile is brought into sight or said', async () => {
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  (View.prototype as unknown as { getBoundingClientRect: () => object }).getBoundingClientRect = () => ({ top: -300, bottom: -220, height: 80 });
  (ScrollView.prototype as unknown as { getBoundingClientRect: () => object }).getBoundingClientRect = () => ({ top: 80, bottom: 480, height: 400 });
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockImplementation(drawn({ top: -520, bottom: 600, height: 1120 }));
  const scroll = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: (to: object) => void }, 'scrollTo').mockImplementation(() => undefined);
  let answer: () => void = () => undefined;
  mockRegister.mockImplementation(() => new Promise((_done, fail) => { answer = () => fail({ response: { status: 409, data: { message: 'Email already registered' } } }); }));
  const view = await render(
    <NavigationContainer ref={nav}><Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CreateAccount" component={CreateAccountScreen as never} />
      <Stack.Screen name="Login" component={LoginScreen as never} />
    </Stack.Navigator></NavigationContainer>,
  );
  await fireEvent.changeText(await view.findByLabelText('Full name'), 'Jordan Reed');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1#');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await act(async () => { nav.navigate('Login'); });
  expect(await view.findByTestId('login-submit')).toBeTruthy();
  await act(async () => { answer(); await new Promise((r) => setTimeout(r, 40)); });
  if (nav.canGoBack()) await act(async () => { nav.goBack(); await new Promise((r) => setTimeout(r, 40)); });
  expect(nav.getCurrentRoute()?.name).toBe('CreateAccount');
  expect(view.getByTestId('signup-issue-email_exists')).toBeTruthy();
  expect(scroll.mock.calls.length + speak.mock.calls.length).toBeGreaterThan(0);
  await view.unmount();
});
