/**
 * FIRST-WEEK-M (#CABO-E27, drawing 16): on Check your inbox the next thing to do is in another app, so "Open mail" is the
 * one full button and "I verified my email" stands under it in outline. An iPhone opens a mail app by its address; Android
 * opens one only through a part this app does not have, so there the page keeps its one button.
 */
import React from 'react';
import { Linking, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { layout, lightTokens } from '../../../theme/tokens';

const mockLogin = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: () => Promise.resolve({ data: { invite_code_required: false, providers: ['email'], role_choice: true } }),
    getInvitePreview: jest.fn(),
    register: jest.fn(() => Promise.resolve({ data: {} })),
    signupWithCode: jest.fn(),
    login: () => mockLogin(),
    resendVerification: jest.fn(() => Promise.resolve({ data: {} })),
  },
}));
jest.mock('../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()), removeItem: jest.fn(() => Promise.resolve()) },
}));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, firstRunV2: true } };
});
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));

import CreateAccountScreen from '../CreateAccountScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

type View = Awaited<ReturnType<typeof render>>;
const flat = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true }) as never;
const NO_APP = 'This phone could not open a mail app. Open your email, tap the link, then return here.';

async function inbox(email = 'jordan@example.com'): Promise<View> {
  const view = await render(<CreateAccountScreen navigation={nav()} route={undefined} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan');
  await fireEvent.changeText(view.getByLabelText('Email'), email);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByTestId('create-account-verify');
  return view;
}
let open: jest.SpyInstance;
/** The mail apps on this phone, by their address. */
const has = (...apps: string[]) => open.mockImplementation((url: string) => (apps.some((a) => url.startsWith(a)) ? Promise.resolve(true) : Promise.reject(new Error('no such app'))));
beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockLogin.mockRejectedValue({ response: { status: 403, data: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email not confirmed' } } });
  open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

it('is the one full button, 20 points over "I verified my email" in outline, and the steps are named as those of the account', async () => {
  const view = await inbox();
  const [mail, check] = [flat(view.getByTestId('verify-open-mail')), flat(view.getByTestId('verify-check'))];
  expect(view.getByText('Open mail')).toBeTruthy();
  expect(mail).toMatchObject({ backgroundColor: lightTokens.accent, minHeight: layout.buttonHeight });
  expect(check).toMatchObject({ backgroundColor: 'transparent', borderColor: lightTokens.accent, minHeight: layout.buttonHeight });
  expect(layout.footerItemGap + Number(mail.marginBottom ?? 0)).toBe(20);
  expect(view.getByTestId('signup-step-pill')).toHaveTextContent('Account, step 3 of 4');
});

it.each([
  ['jordan@example.com', ['message:', 'googlegmail:'], 'message:'],
  ['jordan@gmail.com', ['message:', 'googlegmail:'], 'googlegmail:'],
  ['jordan@gmail.com', ['message:'], 'message:'],
  ['jordan@outlook.com', ['message:', 'ms-outlook:'], 'ms-outlook:'],
  ['jordan@yahoo.com', ['message:', 'ymail:'], 'ymail:'],
  ['jordan@example.com', ['ms-outlook:'], 'ms-outlook:'],
])('%s, with %j on the phone: %s opens, once, with nothing about the person in the address', async (email, apps, app) => {
  has(...apps);
  const view = await inbox(email);
  await fireEvent.press(view.getByTestId('verify-open-mail'));
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  const opened = open.mock.calls.map(([url]) => url as string);
  expect(opened[opened.length - 1]).toMatch(new RegExp(`^${app}//$`));
  expect(opened.join()).not.toMatch(/jordan|@/);
  expect(view.queryByText(NO_APP)).toBeNull();
});

it('with no mail app the page says so and what to do; the check still works', async () => {
  has();
  const view = await inbox();
  await fireEvent.press(view.getByTestId('verify-open-mail'));
  expect(await view.findByText(NO_APP)).toBeTruthy();
  await fireEvent.press(view.getByTestId('verify-check'));
  expect(mockLogin).toHaveBeenCalledTimes(1);
});

it('on Android no button leads nowhere: "I verified my email" is the one full button, as before', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const view = await inbox();
  expect(view.queryByText('Open mail')).toBeNull();
  expect(flat(view.getByTestId('verify-check')).backgroundColor).toBe(lightTokens.accent);
  expect(view.getByTestId('signup-step-pill')).toHaveTextContent('Account, step 3 of 4');
});
