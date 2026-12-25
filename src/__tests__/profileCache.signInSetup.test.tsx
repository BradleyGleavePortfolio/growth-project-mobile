/**
 * PROFILE-CACHE-M (owner #ALM-E132, "sign in fixes are absolutely neccessary"; LO-1323-1 N1).
 * The owner's case: a client who already finished setup signs out, signs back in, and the setup questions
 * start again. Sign-out clears `onboarding_complete` and the cached profile, and today's Google and Apple
 * answers carry no profile, so RootNavigator's setup check had nothing that said "done".
 *
 * Real chain under test: RootNavigator's setup check, the real sign-out (services/authActions), the real Login
 * screen (shown by the mocked AuthNavigator), the real user cache and lib/profileOnboarding. Only the edges are
 * mocked: the Google and Apple helpers, the network (services/api), secure storage and the app's other screens.
 *
 *  t1 Google (today's server, no profile in the answer)   t5 account A's profile and mark never reach account B
 *  t2 Apple, email                                          t6 a finish the server never got (this phone's mark)
 *  t3 Google once the answer has user.profile (b#1323)      t8 one GET /auth/me at sign-in and one at the finish
 *  t4 never finished: the setup questions, every provider
 *
 * SIGNIN-MARK-FOLLOWUP-M (owner #ALM-E132; LS-1093 C1 and C2, LO-1093 C2 and F4, LS-1091-MU C1):
 *  t9  the mark comes only from this account's own evidence   t11 two sign-ins at once
 *  t10 Create account's Google and Apple, finished elsewhere  t12 a read that never answers is given up
 *  t13 a finished person is never asked again: every sign-in way, this phone or a new one
 */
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
jest.mock('../services/api', () => ({
  __esModule: true,
  authApi: {
    me: (...a: unknown[]) => mockMe(...a),
    login: (...a: unknown[]) => mockLogin(...a),
    getSignupPolicy: (...a: unknown[]) => mockGetSignupPolicy(...a),
    selectRole: (...a: unknown[]) => mockSelectRole(...a),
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
// The client app: what Home's FINISH YOUR PROFILE works from (the cached profile, lib/profileCompletion).
jest.mock('../navigation/ClientNavigator', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { useCurrentUser } = jest.requireActual('../hooks/useCurrentUser');
  const { getProfileCompletion } = jest.requireActual('../lib/profileCompletion');
  return () => {
    const user = useCurrentUser();
    return R.createElement(
      Text,
      { testID: 'nav-client' },
      user ? `${user.id} ${getProfileCompletion(user).percentComplete}%` : 'loading',
    );
  };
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
import { clearUserCache, patchUserCache, readUserCache, setUserCache } from '../lib/userCache';
import { PROFILE_REFRESH_MS } from '../lib/profileOnboarding';
import { __resetSignupPolicyCacheForTests } from '../lib/signupPolicy';
import { finalizeLeanOnboarding } from '../lib/finalizeLeanOnboarding';
import { saveOnboardingData } from '../utils/onboardingStore';
import { getProfileCompletion } from '../lib/profileCompletion';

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
const CLIENT_A = { id: 'client-A', email: 'ana@mail.test', role: 'student', name: 'Ana' };
const CLIENT_B = { id: 'client-B', email: 'ben@mail.test', role: 'student', name: 'Ben' };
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

/** A client signed in on this phone, as after an earlier sign-in. */
async function seedSignedIn(user: typeof CLIENT_A, profile: Record<string, unknown> | undefined, flag?: 'true') {
  mockSecure['supabase_token'] = user === CLIENT_A ? 'jwt-A' : 'jwt-B';
  await setUserCache({ ...user, ...(profile ? { profile } : {}) });
  if (flag) await AsyncStorage.setItem('onboarding_complete', flag);
}

async function signOutHere(view: Awaited<ReturnType<typeof mount>>, userId: string) {
  await act(async () => {
    await signOut(userId);
  });
  await view.findByLabelText('Password');
}

async function googleSignIn(view: Awaited<ReturnType<typeof mount>>, user: typeof CLIENT_A, profile?: object) {
  mockSignInWithGoogle.mockImplementationOnce(async () => {
    mockSecure['supabase_token'] = user === CLIENT_A ? 'jwt-A' : 'jwt-B';
    return {
      success: true,
      is_new_user: false,
      server_confirmed: true,
      user: { ...user, ...(profile ? { profile } : {}) },
    };
  });
  await loginReady(view);
  await fireEvent.press(await view.findByLabelText('Continue with Google'));
  await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalled());
}

async function appleSignIn(view: Awaited<ReturnType<typeof mount>>, user: typeof CLIENT_A, profile?: object) {
  mockSignInWithApple.mockImplementationOnce(async () => {
    mockSecure['supabase_token'] = user === CLIENT_A ? 'jwt-A' : 'jwt-B';
    return { success: true, is_new_user: false, user: { ...user, ...(profile ? { profile } : {}) } };
  });
  await loginReady(view);
  await fireEvent.press(await view.findByTestId('apple-button'));
  await waitFor(() => expect(mockSignInWithApple).toHaveBeenCalled());
}

async function emailSignIn(view: Awaited<ReturnType<typeof mount>>, user: typeof CLIENT_A, profile?: object | null) {
  mockLogin.mockImplementationOnce(async () => ({
    data: {
      access_token: user === CLIENT_A ? 'jwt-A' : 'jwt-B',
      refresh_token: 'r',
      user: { ...user, profile: profile ?? null },
    },
  }));
  await loginReady(view);
  await fireEvent.changeText(await view.findByLabelText('Email'), user.email);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Str0ng!pass');
  await fireEvent.press(view.getByLabelText('Sign in'));
  await waitFor(() => expect(mockLogin).toHaveBeenCalled());
}

type Landing = 'app' | 'setup' | 'age';
/** Where the app lands after the sign-in: the client app, the setup questions or the age question. */
async function landing(view: Awaited<ReturnType<typeof mount>>): Promise<Landing> {
  const seen: { where: Landing | null } = { where: null };
  await waitFor(() => {
    if (view.queryByTestId('nav-client')) seen.where = 'app';
    else if (view.queryByTestId('nav-onboarding')) seen.where = 'setup';
    else if (view.queryByTestId('nav-age')) seen.where = 'age';
    expect(seen.where).not.toBeNull();
  });
  return seen.where as Landing;
}

/** The sign-in way a table row names. */
const signInWays = {
  Google: googleSignIn,
  Apple: appleSignIn,
  email: emailSignIn,
} as const;
type Way = keyof typeof signInWays;
const policyFor = (way: Way) => (way === 'Apple' ? POLICY_DIRECT : POLICY_GOOGLE);

/** What the real Google and Apple helpers leave after the server's answer: the token and the cached user. */
function providerAnswers(user: typeof CLIENT_A & { coach_id?: string }, isNew: boolean) {
  return async () => {
    mockSecure['supabase_token'] = user.id === CLIENT_A.id ? 'jwt-A' : 'jwt-B';
    await AsyncStorage.setItem('user_data', JSON.stringify(user));
    return { success: true, is_new_user: isNew, server_confirmed: true, user: { ...user } };
  };
}

/** The Login screen has its signup policy, so a provider tap signs straight in. */
async function loginReady(view: Awaited<ReturnType<typeof mount>>) {
  await view.findByLabelText('Password');
  await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

/** A client who finished setup on this phone, in the app (the bootstrap after the finish has run). */
async function finishedOnThisPhone(user: typeof CLIENT_A) {
  serverAnswers[user.id] = SERVER_PROFILE_DONE;
  // What ConsultationOnboardingNavigator.onFinished leaves: the local flag and the cached profile's flag.
  await seedSignedIn(user, { onboardingCompleted: true }, 'true');
  const view = await mount();
  expect(await landing(view)).toBe('app');
  return view;
}

let alertSpy: jest.SpyInstance;
beforeEach(async () => {
  await clearUserCache();
  await AsyncStorage.clear();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  for (const k of Object.keys(serverAnswers)) delete serverAnswers[k];
  meFails = false;
  meAnswers();
  mockLogin.mockReset();
  mockSignInWithGoogle.mockReset();
  mockSignInWithApple.mockReset();
  mockProfileUpdate.mockReset().mockResolvedValue({ data: {} });
  mockSelectRole.mockReset().mockResolvedValue({ data: { role: 'student', coach_id: null } });
  mockGetSignupPolicy.mockReset().mockResolvedValue({ data: POLICY_GOOGLE });
  __resetSignupPolicyCacheForTests();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  alertSpy.mockRestore();
});

describe('t1: a client who finished setup signs out and back in with Google (no profile in the answer)', () => {
  it('finished on this phone: straight into the app, and Home works from the saved profile', async () => {
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    await googleSignIn(view, CLIENT_A);
    expect(await landing(view)).toBe('app');
    // Home's FINISH YOUR PROFILE percent is You > Profile's: both from the saved profile row.
    const savedPercent = getProfileCompletion({ profile: SERVER_PROFILE_DONE }).percentComplete;
    await waitFor(() => expect(view.getByTestId('nav-client').props.children).toBe(`client-A ${savedPercent}%`));
  });

  it('finished on another phone (no mark here): the one GET /auth/me read at sign-in carries it', async () => {
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    const view = await mount();
    await view.findByLabelText('Password');
    await googleSignIn(view, CLIENT_A);
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
  });
});

describe('t2: the same with Apple and with email', () => {
  it('Apple (no profile in the answer): straight into the app', async () => {
    mockGetSignupPolicy.mockResolvedValue({ data: POLICY_DIRECT });
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    await appleSignIn(view, CLIENT_A);
    expect(await landing(view)).toBe('app');
  });

  it('email (the login answer carries the profile): straight into the app, and the mark is kept', async () => {
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    await emailSignIn(view, CLIENT_A, SERVER_PROFILE_DONE);
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
  });
});

describe('t3: Google once the answer carries user.profile (b#1323 deployed)', () => {
  it('straight into the app; the local flag and this account\'s mark are kept as the email path does', async () => {
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    const view = await mount();
    await view.findByLabelText('Password');
    await googleSignIn(view, CLIENT_A, SERVER_PROFILE_DONE);
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem('onboarding_complete')).toBe('true');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
  });
});

describe('t4: a client who never finished setup still gets the setup questions', () => {
  it.each([
    ['Google', POLICY_GOOGLE],
    ['Apple', POLICY_DIRECT],
    ['email', POLICY_GOOGLE],
  ] as const)('%s', async (provider, policy) => {
    mockGetSignupPolicy.mockResolvedValue({ data: policy });
    serverAnswers[CLIENT_B.id] = SERVER_PROFILE_NEW;
    const view = await mount();
    await view.findByLabelText('Password');
    if (provider === 'Google') await googleSignIn(view, CLIENT_B);
    else if (provider === 'Apple') await appleSignIn(view, CLIENT_B);
    else await emailSignIn(view, CLIENT_B, SERVER_PROFILE_NEW);
    expect(await landing(view)).toBe('setup');
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
  });
});

describe('t5: account A finished on this phone; account B (never finished) signs in on the same phone', () => {
  it('B gets the setup questions and never sees A\'s profile or mark', async () => {
    serverAnswers[CLIENT_B.id] = SERVER_PROFILE_NEW;
    const view = await finishedOnThisPhone(CLIENT_A);
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    await signOutHere(view, CLIENT_A.id);
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    await googleSignIn(view, CLIENT_B);
    expect(await landing(view)).toBe('setup');
    const cached = await readUserCache();
    expect(cached?.id).toBe(CLIENT_B.id);
    expect(cached?.profile).toEqual(expect.objectContaining(SERVER_PROFILE_NEW));
    expect(cached?.profile).not.toHaveProperty('current_weight_lbs');
    expect(cached?.profile?.onboardingCompleted).toBe(false);
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
  });

  it('a done flag left on the phone by A (a sign-out whose clear failed) does not let B skip setup', async () => {
    serverAnswers[CLIENT_B.id] = SERVER_PROFILE_NEW;
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    await AsyncStorage.setItem('onboarding_complete', 'true');
    await googleSignIn(view, CLIENT_B);
    expect(await landing(view)).toBe('setup');
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
  });

  it('an account read that answers for another account changes nothing for B', async () => {
    serverAnswers[CLIENT_B.id] = SERVER_PROFILE_NEW;
    const view = await mount();
    await view.findByLabelText('Password');
    mockMe.mockReset().mockResolvedValue({ data: { ...CLIENT_A, profile: SERVER_PROFILE_DONE } });
    await googleSignIn(view, CLIENT_B);
    expect(await landing(view)).toBe('setup');
    expect((await readUserCache())?.profile).toBeUndefined();
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    expect(await AsyncStorage.getItem(MARK_A)).toBeNull();
  });
});

describe('t6: a setup finish saved on this phone that never reached the server', () => {
  async function offlineFinishInApp() {
    // The finish left the local flag and its queue; the server still says not done (its PUT /profile never landed).
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_NEW;
    await saveOnboardingData({ primaryGoal: 'build_muscle', fitnessLevel: 'new', intent: 'explore' });
    await AsyncStorage.setItem('lean_onboarding_done', 'true');
    // SIGNIN-MARK-FOLLOWUP-M: with the cached profile's flag, as the finish on this phone writes it (see finishedOnThisPhone).
    await seedSignedIn(CLIENT_A, { onboardingCompleted: true, date_of_birth: '1990-01-01' }, 'true');
    const view = await mount();
    expect(await landing(view)).toBe('app');
    mockProfileUpdate.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    expect(await finalizeLeanOnboarding()).toEqual(expect.objectContaining({ ok: false, reason: 'api_error' }));
    expect(await AsyncStorage.getItem('lean_onboarding_synced')).toBeNull();
    return view;
  }

  it('is not asked again after sign-out and sign-in on this phone (this account\'s mark)', async () => {
    const view = await offlineFinishInApp();
    await signOutHere(view, CLIENT_A.id);
    // Sign-out removes the finish queue with the rest of the account's drafts (R15); the mark stays.
    expect(await AsyncStorage.getItem('lean_onboarding_done')).toBeNull();
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    await emailSignIn(view, CLIENT_A, SERVER_PROFILE_NEW);
    expect(await landing(view)).toBe('app');
  });

  it('while still signed in, the existing finish queue sends the finish once online', async () => {
    await offlineFinishInApp();
    expect(await finalizeLeanOnboarding()).toEqual(expect.objectContaining({ ok: true }));
    expect(mockProfileUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ onboarding_completed: true }));
    expect(await AsyncStorage.getItem('lean_onboarding_synced')).toBe('true');
  });
});

describe('t8: the GET /auth/me read runs once at sign-in and once at the setup finish, never per screen', () => {
  it('sign-in: one read; later starts and screens read the cache', async () => {
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    const view = await mount();
    await view.findByLabelText('Password');
    expect(mockMe).not.toHaveBeenCalled();
    await googleSignIn(view, CLIENT_A);
    expect(await landing(view)).toBe('app');
    expect(mockMe).toHaveBeenCalledTimes(1);
    // Another start (an auth event) and the client app's screens re-render: no new read.
    await act(async () => {
      authEvents.emit();
    });
    expect(await landing(view)).toBe('app');
    await new Promise((r) => setTimeout(r, 50));
    expect(mockMe).toHaveBeenCalledTimes(1);
  });

  it('setup finish: one read, and Home then works from the saved profile', async () => {
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    await seedSignedIn(CLIENT_A, { onboardingCompleted: false });
    const view = await mount();
    expect(await landing(view)).toBe('setup');
    expect(mockMe).not.toHaveBeenCalled();
    // The consultation's finish (ConsultationOnboardingNavigator.onFinished): flag, cached flag, auth event.
    await act(async () => {
      await AsyncStorage.setItem('onboarding_complete', 'true');
      await patchUserCache({ profile: { onboardingCompleted: true } });
      authEvents.emit();
    });
    expect(await landing(view)).toBe('app');
    expect(mockMe).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    expect((await readUserCache())?.profile).toEqual(expect.objectContaining(SERVER_PROFILE_DONE));
    await act(async () => {
      authEvents.emit();
    });
    expect(await landing(view)).toBe('app');
    await new Promise((r) => setTimeout(r, 50));
    expect(mockMe).toHaveBeenCalledTimes(1);
  });

  it('a read that fails at the finish keeps the cached profile and the mark, and never signs out', async () => {
    await seedSignedIn(CLIENT_A, { onboardingCompleted: false, date_of_birth: '1990-01-01' });
    const view = await mount();
    expect(await landing(view)).toBe('setup');
    meFails = true;
    await act(async () => {
      await AsyncStorage.setItem('onboarding_complete', 'true');
      await patchUserCache({ profile: { onboardingCompleted: true } });
      authEvents.emit();
    });
    expect(await landing(view)).toBe('app');
    expect(mockMe).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    expect((await readUserCache())?.profile).toEqual(
      expect.objectContaining({ onboardingCompleted: true, date_of_birth: '1990-01-01' }),
    );
    expect(mockSecure['supabase_token']).toBe('jwt-A');
    expect(view.queryByLabelText('Password')).toBeNull();
  });

  it('a later start of a client past setup reads no account: the mark is kept from the cache alone', async () => {
    // As on the first start of this build: the local flag, no mark yet, a cached date of birth.
    await seedSignedIn(CLIENT_A, { onboardingCompleted: true, date_of_birth: '1990-01-01' }, 'true');
    const view = await mount();
    expect(await landing(view)).toBe('app');
    await waitFor(async () => expect(await AsyncStorage.getItem(MARK_A)).toBe('true'));
    expect(mockMe).not.toHaveBeenCalled();
  });
});

describe('t9: the done mark comes only from this account\'s own evidence, never from a flag another account left', () => {
  /** A finished here and signed out, but that sign-out's clear of the shared flag failed. */
  async function flagLeftByA() {
    serverAnswers[CLIENT_B.id] = SERVER_PROFILE_NEW;
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    await AsyncStorage.setItem('onboarding_complete', 'true');
    return view;
  }

  it('a start that has only the flag never writes a mark, so B is asked setup at the next sign-in', async () => {
    const view = await flagLeftByA();
    // B is signed in with no restore (the app closed during the sign-in read): token, cached user, auth event.
    mockSecure['supabase_token'] = 'jwt-B';
    await setUserCache({ ...CLIENT_B });
    await act(async () => {
      authEvents.emit();
    });
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    await signOutHere(view, CLIENT_B.id);
    await emailSignIn(view, CLIENT_B, SERVER_PROFILE_NEW);
    expect(await landing(view)).toBe('setup');
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
  });

  it.each(['Google', 'Apple', 'email'] as const)('B signing in on Login with %s gets the setup questions, with the flag gone', async (way) => {
    await flagLeftByA();
    mockGetSignupPolicy.mockResolvedValue({ data: policyFor(way) });
    __resetSignupPolicyCacheForTests();
    await cleanup();
    const next = await mount();
    await signInWays[way](next, CLIENT_B, way === 'email' ? SERVER_PROFILE_NEW : undefined);
    expect(await landing(next)).toBe('setup');
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
  });

  it('a new account that comes in through the role step gets the setup questions, with the flag gone', async () => {
    const view = await flagLeftByA();
    mockSignInWithGoogle.mockImplementationOnce(providerAnswers(CLIENT_B, true));
    await loginReady(view);
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
    await fireEvent.press(await view.findByTestId('role-continue'));
    expect(await landing(view)).toBe('setup');
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    expect((await readUserCache())?.id).toBe(CLIENT_B.id);
  });

  it('a finished person whose phone has only the flag (an earlier build) keeps a mark from the account\'s own server answer', async () => {
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    await seedSignedIn(CLIENT_A, { date_of_birth: '1990-01-01' }, 'true');
    const view = await mount();
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    // The mark then holds even when the next sign-in's read fails (no date of birth cached: the age question).
    await signOutHere(view, CLIENT_A.id);
    meFails = true;
    await googleSignIn(view, CLIENT_A);
    expect(await landing(view)).toBe('age');
  });
});

describe('t10: Create account\'s Google and Apple buttons, a client who finished setup on another phone', () => {
  it.each([
    ['Google, no coach: Continue on the role step', 'Google', undefined],
    ['Apple, with a coach: the role step passes on its own', 'Apple', 'coach-1'],
  ] as const)('%s, then straight into the app', async (_case, way, coachId) => {
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    const view = await mount();
    await loginReady(view);
    await fireEvent.press(view.getByLabelText('Sign up'));
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    const answer = providerAnswers({ ...CLIENT_A, ...(coachId ? { coach_id: coachId } : {}) }, false);
    if (way === 'Google') mockSignInWithGoogle.mockImplementationOnce(answer);
    else mockSignInWithApple.mockImplementationOnce(answer);
    await fireEvent.press(
      way === 'Google' ? await view.findByLabelText('Continue with Google') : await view.findByTestId('apple-button'),
    );
    if (!coachId) await fireEvent.press(await view.findByTestId('role-continue'));
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    expect(mockSecure['supabase_token']).toBe('jwt-A');
  });
});

describe('t11: two accounts signing in at once on Login (LS-1091-MU C1)', () => {
  it('A\'s late account read leaves no done mark or flag for B, now and after B signs out', async () => {
    serverAnswers[CLIENT_B.id] = SERVER_PROFILE_NEW;
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    let answerA: (() => void) | null = null;
    mockMe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerA = () => resolve({ data: { ...CLIENT_A, profile: SERVER_PROFILE_DONE } });
        }),
    );
    // Not awaited: the press settles only when A's sign-in ends, and B signs in while A's read is still out.
    const signInA = googleSignIn(view, CLIENT_A);
    await waitFor(() => expect(answerA).not.toBeNull());
    await emailSignIn(view, CLIENT_B, SERVER_PROFILE_NEW);
    expect(await landing(view)).toBe('setup');
    await act(async () => {
      answerA?.();
      await signInA;
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(await landing(view)).toBe('setup');
    expect((await readUserCache())?.id).toBe(CLIENT_B.id);
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    await signOutHere(view, CLIENT_B.id);
    await emailSignIn(view, CLIENT_B, SERVER_PROFILE_NEW);
    expect(await landing(view)).toBe('setup');
  });
});

describe('t12: the account read at sign-in is given up after PROFILE_REFRESH_MS', () => {
  it('a read that never answers: a client who never finished gets the setup questions, still signed in', async () => {
    const view = await mount();
    await view.findByLabelText('Password');
    mockMe.mockReset().mockImplementation(() => new Promise(() => undefined));
    await googleSignIn(view, CLIENT_B);
    await waitFor(() => expect(view.getByTestId('nav-onboarding')).toBeTruthy(), { timeout: PROFILE_REFRESH_MS + 3000 });
    expect(mockSecure['supabase_token']).toBe('jwt-B');
    expect(await AsyncStorage.getItem(MARK_B)).toBeNull();
  }, PROFILE_REFRESH_MS + 8000);
});

describe('t13: a client who finished setup is never asked again, on any sign-in way', () => {
  it.each(['Google', 'Apple', 'email'] as const)('%s on a new phone: the app, the mark kept, still signed in', async (way) => {
    mockGetSignupPolicy.mockResolvedValue({ data: policyFor(way) });
    serverAnswers[CLIENT_A.id] = SERVER_PROFILE_DONE;
    const view = await mount();
    await view.findByLabelText('Password');
    await signInWays[way](view, CLIENT_A, way === 'email' ? SERVER_PROFILE_DONE : undefined);
    expect(await landing(view)).toBe('app');
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    expect(mockSecure['supabase_token']).toBe('jwt-A');
  });

  it.each([
    ['Google', 'age'],
    ['Apple', 'age'],
    ['email', 'app'],
  ] as const)('%s on this phone with the account read failing: never the setup questions', async (way, where) => {
    mockGetSignupPolicy.mockResolvedValue({ data: policyFor(way) });
    const view = await finishedOnThisPhone(CLIENT_A);
    await signOutHere(view, CLIENT_A.id);
    meFails = true;
    // Google and Apple answer no profile today, so with no read there is no date of birth: the age question.
    await signInWays[way](view, CLIENT_A, way === 'email' ? SERVER_PROFILE_DONE : undefined);
    expect(await landing(view)).toBe(where);
    expect(await AsyncStorage.getItem(MARK_A)).toBe('true');
    expect(mockSecure['supabase_token']).toBe('jwt-A');
  });
});
