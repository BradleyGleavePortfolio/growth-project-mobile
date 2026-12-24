/** LS round 1 on growth-project-mobile#1213: the walk with the real RootNavigator, Create account, Sign in, the role step, the saved join and the package page's host. */
const mockSecure: Record<string, string | null> = {};
jest.mock('../services/secureStorage', () => ({
  secureStorage: {
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      mockSecure[k] = v;
    }),
    removeItem: jest.fn(async (k: string) => {
      delete mockSecure[k];
    }),
  },
}));
const mockMe = jest.fn();
const mockLogin = jest.fn();
const mockGetSignupPolicy = jest.fn();
const mockProfileUpdate = jest.fn();
const mockSelectRole = jest.fn();
const mockSignupWithCode = jest.fn();
const mockRegister = jest.fn();
const mockAttach = jest.fn();
const mockPackagePage = jest.fn();
const mockForm = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  authApi: {
    me: (...a: unknown[]) => mockMe(...a),
    login: (...a: unknown[]) => mockLogin(...a),
    getSignupPolicy: (...a: unknown[]) => mockGetSignupPolicy(...a),
    selectRole: (...a: unknown[]) => mockSelectRole(...a),
    signupWithCode: (...a: unknown[]) => mockSignupWithCode(...a),
    register: (...a: unknown[]) => mockRegister(...a),
    attachInviteCode: (...a: unknown[]) => mockAttach(...a),
    getInvitePreview: jest.fn(async () => ({ data: { valid: true, coach_name: 'Sam' } })),
    resendVerification: jest.fn(async () => ({ data: {} })),
  },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: {
    get: jest.fn(async () => ({ data: {} })),
    update: (...a: unknown[]) => mockProfileUpdate(...a),
  },
  default: {
    get: jest.fn(async () => ({ data: { is_complete: true } })),
    post: jest.fn(async () => ({ data: {} })),
  },
}));
const mockSignInWithGoogle = jest.fn();
jest.mock('../utils/googleAuth', () => ({
  signInWithGoogle: (...a: unknown[]) => mockSignInWithGoogle(...a),
  completeGoogleSignup: jest.fn(),
  cancelGoogleSignup: jest.fn(async () => undefined),
}));
const mockSignInWithApple = jest.fn();
jest.mock('../utils/appleAuth', () => ({ signInWithApple: (...a: unknown[]) => mockSignInWithApple(...a) }));
jest.mock('../components/AppleSignInButton', () => {
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  const R = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({ onPress }: { onPress: () => void }) =>
      R.createElement(TouchableOpacity, { testID: 'apple-button', onPress }, R.createElement(Text, null, 'Apple')),
  };
});
const mockNav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => false) };
// The signed-out app shows the real Login screen, and from it the real Create account and role step screens.
jest.mock('../navigation/AuthNavigator', () => {
  const R = jest.requireActual('react');
  const screens: Record<string, unknown> = {
    Login: jest.requireActual('../screens/auth/LoginScreen').default,
    CreateAccount: jest.requireActual('../screens/auth/CreateAccountScreen').default,
    RoleSelection: jest.requireActual('../screens/auth/RoleSelectionScreen').default,
  };
  return () => {
    const [at, setAt] = R.useState({ key: 'login', name: 'Login' });
    const navigation = R.useMemo(() => {
      const go = (name: string, params?: object) => setAt({ key: name, name, params });
      return { ...mockNav, navigate: go, replace: go };
    }, []);
    return R.createElement(screens[at.name], { navigation, route: at });
  };
});
// The client app: the real host of the package page and the real row of Home, with a stand-in for the page itself.
jest.mock('../navigation/ClientNavigator', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const Host = jest.requireActual('../components/join/JoinPackageHost').default;
  const Row = jest.requireActual('../components/join/FinishJoining').default;
  return () => R.createElement(R.Fragment, null, R.createElement(Text, { testID: 'nav-client' }, 'app'), R.createElement(Row), R.createElement(Host));
});
jest.mock('../screens/join/JoinPackageScreen', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ join, onClose }: { join: { code: string; coach: { first_name: string } }; onClose: () => void }) => {
      R.useEffect(() => { mockPackagePage(join.code); }, []);
      return R.createElement(Text, { testID: 'package-page', onPress: onClose }, join.coach.first_name);
    },
  };
});
jest.mock('../components/invite/PasteInviteCodeButton', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ testID }: { testID?: string }) => {
    if (testID === 'role-paste-invite-code') mockForm();
    return R.createElement(Text, null, 'Paste code');
  } };
});
jest.mock('../navigation/ConsultationOnboardingNavigator', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => R.createElement(Text, { testID: 'nav-onboarding' }, 'setup questions');
});
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../screens/consultation/AgeCheckScreen', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { AgeCheckNavigator: () => R.createElement(Text, { testID: 'nav-age' }, 'age') };
});
jest.mock('../navigation/CoachNavigator', () => () => null);
jest.mock('../navigation/CoachWizardNavigator', () => () => null);
jest.mock('../navigation/Day1OnboardingNavigator', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    openURL: jest.fn(async () => true),
  },
}));
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    NavigationContainer: ({ children }: { children: React.ReactNode }) => R.createElement(R.Fragment, null, children),
    createNavigationContainerRef: () => ({
      isReady: () => true,
      navigate: jest.fn(),
      resetRoot: jest.fn(),
      getCurrentRoute: () => undefined,
      addListener: () => () => undefined,
      current: null,
    }),
  };
});
jest.mock('../entitlements/dunning/dunningApi', () => ({
  ...jest.requireActual('../entitlements/dunning/dunningApi'),
  dunningApi: {
    getStatus: jest.fn(async () => ({ enabled: false, state: 'none' })),
    createCardSetup: jest.fn(),
    confirmCardUpdate: jest.fn(),
    cancelPlan: jest.fn(),
  },
}));
jest.mock('../entitlements/EntitlementProvider', () => ({
  EntitlementProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('../lib/packagePromptGate', () => ({ packagePromptDueAtStart: jest.fn(async () => false) }));
jest.mock('../services/support/crisp.service', () => ({
  initCrisp: jest.fn(),
  syncCrispIdentity: jest.fn(),
  resetCrispIdentity: jest.fn(),
}));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../services/firstWinApi', () => ({
  firstWinApi: { getStatus: jest.fn().mockResolvedValue({ data: { completed: true } }) },
  WinType: {},
}));
jest.mock('../services/foodLogQueue', () => ({
  flush: jest.fn(async () => ({ flushed: 0 })),
  readWaterWeight: jest.fn(async () => []),
  getQueueLength: jest.fn(async () => 0),
  countWaterWeight: jest.fn(async () => ({ water: 0, weighIns: 0 })),
}));
jest.mock('../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0),
  deleteWorkoutLogsForUser: jest.fn(async () => 0),
  pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
jest.mock('../screenshots', () => ({ isScreenshotMode: () => false }));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn(), identify: jest.fn(), reset: jest.fn() }));

import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import RootNavigator from '../navigation/RootNavigator';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { authEvents } from '../utils/authEvents';
import { clearUserCache, patchUserCache } from '../lib/userCache';
import { __resetSignupPolicyCacheForTests } from '../lib/signupPolicy';
import { presentJoinFrom, takePresentedJoin } from '../lib/joinPackage';

// The policy production answers: Google goes straight to the account chooser (provider_account_check).
const POLICY_GOOGLE = {
  invite_code_required: false,
  providers: ['email', 'google', 'apple'],
  role_choice: true,
  role_choice_field: 'intended_role',
  role_choice_values: ['client', 'coach'],
  provider_account_check: true,
};
// Apple and email sign straight in when role choice is off (the confirm card is not under test here).
const POLICY_DIRECT = { ...POLICY_GOOGLE, role_choice: false, provider_account_check: false };

/** The saved profile row of a client who finished setup (GET /auth/me and, after b#1323, the sign-in answers). */
const SERVER_PROFILE_DONE = {
  onboardingCompleted: true,
  date_of_birth: '1990-01-01',
  sex: 'female',
  height_cm: 168,
  current_weight_lbs: 150,
  target_weight_lbs: 140,
  activity_level: 'moderate',
  goal_type: 'lose_fat',
  dietary_pattern: 'omnivore',
  dietary_restrictions: ['none'],
  has_gym_membership: true,
  workout_days_per_week: 4,
};
const SERVER_PROFILE_NEW = { onboardingCompleted: false, date_of_birth: '1995-05-05' };
const CLIENT_A = { id: 'client-A', email: 'ana.mail.test', role: 'student', name: 'Ana' };
const CLIENT_B = { id: 'client-B', email: 'ben.mail.test', role: 'student', name: 'Ben' };
const MARK_A = 'onboarding_done:client-A';
const MARK_B = 'onboarding_done:client-B';

const serverAnswers: Record<string, Record<string, unknown> | null> = {};
let meFails = false;

function meAnswers() {
  mockMe.mockReset().mockImplementation(async () => {
    if (meFails) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    const token = mockSecure['supabase_token'] ?? '';
    const user = token === 'jwt-A' ? CLIENT_A : token === 'jwt-B' ? CLIENT_B : null;
    if (!user) throw Object.assign(new Error('401'), { response: { status: 401 } });
    return { data: { ...user, profile: serverAnswers[user.id] ?? null } };
  });
}

const mount = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>,
  );


const PAID = {
  status: 'checkout_required', grant_mode: 'none',
  package: { id: 'pkg-1', name: 'Strength coaching', amount_cents: 4900, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false },
  coach: { id: 'coach-1', first_name: 'Sam' }, code: 'GP-TEST1',
};
type View = Awaited<ReturnType<typeof mount>>;
const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const loginFor = (user: typeof CLIENT_A) => async () => ({
  data: { access_token: user === CLIENT_A ? 'jwt-A' : 'jwt-B', refresh_token: 'r', user: { ...user, coach_id: null, profile: null } },
});
const signedUp = (user: typeof CLIENT_A, more: object = {}) => async () => ({
  data: { message: 'x', requires_verification: true, user_id: user.id, email: user.email, role: 'student', ...more },
});
async function loginReady(view: View) {
  await view.findByLabelText('Password');
  await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
  await pause(20);
}
async function toForm(view: View) {
  await loginReady(view);
  await fireEvent.press(view.getByLabelText('Sign up'));
  await view.findByTestId('create-account-submit');
}
async function fill(view: View, user: typeof CLIENT_A, code: string) {
  await fireEvent.changeText(view.getByTestId('invite-code-input'), code);
  await fireEvent.changeText(view.getByLabelText('Full name'), user.name);
  await fireEvent.changeText(view.getByLabelText('Email'), user.email);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Str0ng!pass');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByTestId('verify-check');
}
/** What the consultation's finish leaves (ConsultationOnboardingNavigator.onFinished). */
async function questionsDone(view: View) {
  await act(async () => {
    await AsyncStorage.setItem('onboarding_complete', 'true');
    await patchUserCache({ profile: { onboardingCompleted: true, date_of_birth: '1990-01-01' } });
    authEvents.emit();
  });
  await view.findByTestId('nav-client');
}
async function packageOnce(view: View) {
  expect((await view.findByTestId('package-page')).props.children).toBe('Sam');
  await fireEvent.press(view.getByTestId('package-page')); // Not now
  await waitFor(() => expect(view.queryByTestId('package-page')).toBeNull());
  expect(await view.findByText('Finish joining Sam')).toBeTruthy();
  await pause(500);
  expect(view.queryByTestId('package-page')).toBeNull();
  expect(mockPackagePage.mock.calls).toEqual([['GP-TEST1']]);
}

let alertSpy: jest.SpyInstance;
beforeEach(async () => {
  await clearUserCache();
  await AsyncStorage.clear();
  takePresentedJoin();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  for (const k of Object.keys(serverAnswers)) delete serverAnswers[k];
  meFails = false;
  meAnswers();
  [mockLogin, mockSignInWithGoogle, mockSignInWithApple, mockSignupWithCode, mockRegister, mockAttach, mockPackagePage, mockForm].forEach((m) => m.mockReset());
  mockProfileUpdate.mockReset().mockResolvedValue({ data: {} });
  mockSelectRole.mockReset().mockResolvedValue({ data: { role: 'student' } });
  mockGetSignupPolicy.mockReset().mockResolvedValue({ data: POLICY_DIRECT });
  __resetSignupPolicyCacheForTests();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  alertSpy.mockRestore();
});

it('w1 email, a paid code: Check your inbox, the first question, then the package page once', async () => {
  mockSignupWithCode.mockImplementation(signedUp(CLIENT_A, { invite_attached: false, invite_join: PAID }));
  mockLogin.mockImplementation(loginFor(CLIENT_A));
  const view = await mount();
  await toForm(view);
  await fill(view, CLIENT_A, 'GP-TEST1');
  await fireEvent.press(view.getByTestId('verify-check'));
  await view.findByTestId('nav-onboarding');
  expect(mockForm).not.toHaveBeenCalled();
  expect(await AsyncStorage.getItem('needs_role_selection')).toBeNull();
  expect(await AsyncStorage.getItem('needs_role_selection_owner')).toBeNull();
  await questionsDone(view);
  await packageOnce(view);
  expect(mockAttach).not.toHaveBeenCalled();
  expect(mockSelectRole).not.toHaveBeenCalled();
});

it('w2 a paid code, Use a different email, then no code: the page asks, and nobody is let through', async () => {
  mockSignupWithCode.mockImplementation(signedUp(CLIENT_A, { invite_attached: false, invite_join: PAID }));
  mockRegister.mockImplementation(signedUp(CLIENT_B));
  mockLogin.mockImplementation(loginFor(CLIENT_B));
  const view = await mount();
  await toForm(view);
  await fill(view, CLIENT_A, 'GP-TEST1');
  await fireEvent.press(view.getByText('Use a different email'));
  await view.findByTestId('create-account-submit');
  await fill(view, CLIENT_B, '');
  await fireEvent.press(view.getByTestId('verify-check'));
  expect(await view.findByText('Pair with your coach')).toBeTruthy();
  await pause(400);
  expect(view.queryByTestId('nav-onboarding')).toBeNull();
  expect(await AsyncStorage.getItem('needs_role_selection')).toBe('true');
});

it('w3 the app closed on the wheel and opened again: Log in, on, no form', async () => {
  mockSignupWithCode.mockImplementation(signedUp(CLIENT_A, { invite_attached: false, invite_join: PAID }));
  mockLogin.mockImplementation(loginFor(CLIENT_A));
  const view = await mount();
  await toForm(view);
  await fill(view, CLIENT_A, 'GP-TEST1');
  mockMe.mockReset().mockImplementation(() => new Promise(() => undefined));
  await fireEvent.press(view.getByTestId('verify-check'));
  await waitFor(() => expect(mockMe).toHaveBeenCalled());
  await pause(350);
  expect(view.queryByTestId('nav-onboarding')).toBeNull();
  await cleanup();
  takePresentedJoin(); // a new run of the app keeps nothing in memory
  meAnswers();
  const again = await mount();
  await loginReady(again);
  await fireEvent.changeText(again.getByLabelText('Email'), CLIENT_A.email);
  await fireEvent.changeText(again.getByLabelText('Password'), 'Str0ng!pass');
  await fireEvent.press(again.getByLabelText('Sign in'));
  await again.findByTestId('nav-onboarding');
  expect(mockForm).not.toHaveBeenCalled();
  await questionsDone(again);
  expect(await again.findByText('Finish joining Sam')).toBeTruthy();
});

it('w4 Google, a paid code, an account that finished setup elsewhere: straight into the app, the package page once', async () => {
  mockGetSignupPolicy.mockResolvedValue({ data: { ...POLICY_DIRECT, providers: ['email', 'google', 'apple'] } });
  serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
  mockSignInWithGoogle.mockImplementation(async () => { // as utils/googleAuth does with the server's answer
    const user = { ...CLIENT_A, coach_id: null, profile: null };
    mockSecure['supabase_token'] = 'jwt-A';
    presentJoinFrom({ access_token: 't', is_new_user: false, invite_attached: false, invite_join: PAID, user });
    await clearUserCache();
    await AsyncStorage.setItem('user_data', JSON.stringify(user));
    return { success: true, is_new_user: false, server_confirmed: true, user, invite_attached: true, invite_code: 'GP-TEST1' };
  });
  const view = await mount();
  await toForm(view);
  await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
  await fireEvent.press(await view.findByLabelText('Continue with Google'));
  await view.findByTestId('nav-client');
  expect(mockForm).not.toHaveBeenCalled();
  await packageOnce(view);
});

it('w5 a refused code: the form with its banner, and nobody is let through', async () => {
  mockSignupWithCode.mockImplementation(signedUp(CLIENT_A, { invite_attached: false, invite_attach_error: 'expired' }));
  mockLogin.mockImplementation(loginFor(CLIENT_A));
  const view = await mount();
  await toForm(view);
  await fill(view, CLIENT_A, 'GP-OLD1');
  await fireEvent.press(view.getByTestId('verify-check'));
  expect(await view.findByTestId('invite-attach-retry-banner')).toBeTruthy();
  await pause(300);
  expect(view.queryByTestId('nav-onboarding')).toBeNull();
});
