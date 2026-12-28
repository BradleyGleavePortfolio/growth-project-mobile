/**
 * CLIENT-NAME-M (t2, t3): Create account names the inviting coach from the invite preview's coach_name (the eyebrow
 * "You are joining {coach}.", "You will be paired with {coach}." and the coach-sharing sentence). The server sends the
 * coach's saved name, which can be the coach's email address (a Google or Apple sign-up with no name). An address is
 * never drawn: each line keeps its own no-name words ("your coach"); a business name still wins
 * as before. A real name is unchanged. Harness: CreateAccountCoachSharing.test.tsx's. Made-up addresses on a reserved
 * example domain.
 */
import React, { type ComponentProps } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, waitFor } from '@testing-library/react-native';

let mockPreview: Record<string, unknown> = {};
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: async () => ({
      data: { invite_code_required: false, providers: ['email', 'google', 'apple'], coach_sharing_notice: 'coach_sharing_join_v2' },
    }),
    signupWithCode: jest.fn(),
    getInvitePreview: async () => ({ data: mockPreview }),
    validateInviteCode: async () => ({ data: mockPreview }),
    login: jest.fn(),
    register: jest.fn(),
  },
}));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(), setStringAsync: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../services/secureStorage', () => ({
  secureStorage: { setItem: jest.fn(async () => undefined), getItem: jest.fn(async () => null), removeItem: jest.fn(async () => undefined) },
}));
jest.mock('../../../lib/userCache', () => ({ setUserCache: jest.fn(async () => undefined) }));
jest.mock('../../../services/queryClient', () => ({ purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }) }));
jest.mock('../../../utils/authEvents', () => ({ authEvents: { emit: jest.fn() } }));

import CreateAccountScreen from '../CreateAccountScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { resetCoachSharingNoticeForTests } from '../../../lib/coachSharingNotice';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const fakeNav = <T extends object>(): T => new Proxy({}, { get: () => jest.fn() }) as T;

async function show(preview: Record<string, unknown>) {
  mockPreview = { valid: true, ...preview };
  const utils = await render(
    <CreateAccountScreen
      navigation={fakeNav<ComponentProps<typeof CreateAccountScreen>['navigation']>()}
      route={{ params: { invite_code: 'GP-TEST1' } }}
    />,
  );
  await waitFor(() => expect(utils.queryByTestId('signup-policy-loading')).toBeNull());
  const paired = await utils.findByText(/You will be paired with/);
  const notice = await utils.findByTestId('coach-sharing-notice');
  return { utils, paired: [paired.props.children].flat().join(''), notice: String(notice.props.children) };
}

beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  resetCoachSharingNoticeForTests();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('t2: Create account never names the inviting coach by an address', () => {
  it.each([ADDRESS, RELAY])('an invite from a coach saved as "%s": "your coach" and "You are joining your coach."', async (name) => {
    const { utils, paired, notice } = await show({ coach_name: name });
    expect(paired).toBe('You will be paired with your coach.');
    expect(notice).toMatch(/ data you connect with your coach\. /);
    expect(utils.getByText('You are joining your coach.')).toBeTruthy();
    expect(JSON.stringify(utils.toJSON())).not.toMatch(/coach\.sam|x7k2q9/); // the form's own placeholder holds an at sign
  });

  it('a business name still names the practice when the coach name is an address', async () => {
    const { utils, paired, notice } = await show({ coach_name: ADDRESS, business_name: 'Carter Strength' });
    expect(paired).toBe('You will be paired with Carter Strength.');
    expect(notice).toMatch(/ connect with Carter Strength\. /);
    expect(utils.getByText('You are joining Carter Strength.')).toBeTruthy();
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('"You are joining Sam Carter." and "paired with Sam Carter"', async () => {
    const { utils, paired, notice } = await show({ coach_name: 'Sam Carter' });
    expect(paired).toBe('You will be paired with Sam Carter.');
    expect(notice).toMatch(/ connect with Sam Carter\. /);
    expect(utils.getByText('You are joining Sam Carter.')).toBeTruthy();
  });
});
