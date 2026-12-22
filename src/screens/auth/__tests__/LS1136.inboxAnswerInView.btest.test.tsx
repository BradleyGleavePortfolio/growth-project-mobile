/**
 * LS-1136 round 1, B1: on Check your inbox the button "I verified my email" is pinned under the scroll area, and its
 * answer ("Your email is not verified yet...") is drawn inside the scroll area, under the green card. On a short phone
 * or with larger text the answer is under the fold, so the press seems to do nothing. The answer must come to the
 * reader: the page scrolls to it, or it stands beside the button (as on main, where both were in the scroll area).
 */
import React from 'react';
import { ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, within } from '@testing-library/react-native';

const mockLogin = jest.fn();
const mockPolicy = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: () => mockPolicy(),
    getInvitePreview: jest.fn(() => Promise.resolve({ data: { valid: false } })),
    validateInviteCode: jest.fn(() => Promise.resolve({ data: { valid: false } })),
    register: jest.fn(() => Promise.resolve({ data: {} })),
    login: () => mockLogin(),
    resendVerification: jest.fn(() => Promise.resolve({ data: {} })),
  },
}));
jest.mock('../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()), removeItem: jest.fn(() => Promise.resolve()) },
}));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => ({ __esModule: true, default: () => null }));

import CreateAccountScreen from '../CreateAccountScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), reset: jest.fn(), canGoBack: () => true }) as never;

it('the answer to "I verified my email" is brought to the reader, never left under the pinned button', async () => {
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email'], role_choice: true } });
  mockLogin.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email not confirmed' } } });
  const proto = ScrollView.prototype as unknown as { scrollTo: () => void; scrollToEnd: () => void };
  const to = jest.spyOn(proto, 'scrollTo');
  const toEnd = jest.spyOn(proto, 'scrollToEnd');

  const view = await render(<CreateAccountScreen navigation={nav()} route={undefined} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByTestId('create-account-verify');
  to.mockClear();
  toEnd.mockClear();

  await fireEvent.press(view.getByTestId('verify-check'));
  const answer = await view.findByText(/not verified yet/);
  // A phone lays the new notice out far down the page (360 by 640, text at 130 percent: 594 of a 514 high area).
  await fireEvent(answer, 'layout', { nativeEvent: { layout: { x: 0, y: 480, width: 312, height: 150 } } });
  await act(async () => { await new Promise((r) => setTimeout(r, 400)); });

  const page = within(view.getByTestId('create-account-verify-scroll'));
  const buttonIsPinned = page.queryByTestId('verify-check') === null;
  const answerIsInThePage = page.queryByText(/not verified yet/) !== null;
  const broughtIntoView = to.mock.calls.length + toEnd.mock.calls.length > 0;
  expect({ buttonIsPinned, answerIsInThePage, broughtIntoView }).not.toEqual({ buttonIsPinned: true, answerIsInThePage: true, broughtIntoView: false });
});
