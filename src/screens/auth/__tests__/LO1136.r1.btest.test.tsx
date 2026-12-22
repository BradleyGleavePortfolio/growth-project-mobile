/**
 * LO lens, round 1 on SIGNIN-C-M: "Check your inbox" after a tap.
 * B1: the answer to "I verified my email" must be where the person looks. The button is pinned now and the answer is
 *     drawn at the end of the scroll area, so on a short phone, or with larger text, it lands under the button.
 *     Any of these passes: the page scrolls to the answer, or the answer stands in the pinned footer or above the card.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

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
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../../constants/colors').default,
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));

import CreateAccountScreen from '../CreateAccountScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

type View = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; children: (Node | string)[]; parent: Node | null };
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true }) as never;

async function inbox(): Promise<View> {
  const view = await render(<CreateAccountScreen navigation={nav()} route={undefined} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByTestId('create-account-verify');
  return view;
}
const above = (n: Node | null, id: string): boolean => !!n && (n.props.testID === id || above(n.parent, id));

beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockLogin.mockRejectedValue({ response: { status: 403, data: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email not confirmed' } } });
});

it('B1: the answer to "I verified my email" is brought into sight, never left under the pinned button', async () => {
  const proto = ScrollView.prototype as unknown as { scrollTo: () => void; scrollToEnd: () => void };
  const moves = [jest.spyOn(proto, 'scrollTo'), jest.spyOn(proto, 'scrollToEnd')];
  const view = await inbox();
  moves.forEach((m) => m.mockClear());
  await fireEvent.press(view.getByTestId('verify-check'));
  const answer = (await view.findByText(/^Your email is not verified yet/)) as unknown as Node;
  // What a phone sends once the answer has its place, for a fix that waits for it.
  let tile: Node | null = answer;
  while (tile && tile.props.accessibilityRole !== 'alert') tile = tile.parent;
  if (tile) await fireEvent(tile as never, 'layout', { nativeEvent: { layout: { x: 0, y: 300, width: 342, height: 104 } } });
  const scroll = view.getByTestId('create-account-verify-scroll');
  await fireEvent(scroll, 'contentSizeChange', 342, 700);
  const words = JSON.stringify(view.toJSON());
  const beforeTheCard = words.indexOf('Your email is not verified yet') < words.indexOf('"verify-hero"');
  const inTheFooter = above(answer, 'create-account-verify-footer');
  await waitFor(() => expect(beforeTheCard || inTheFooter || moves.some((m) => m.mock.calls.length > 0)).toBe(true));
});
