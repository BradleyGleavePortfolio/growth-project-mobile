jest.mock('../RoleSelectionScreen', () => jest.requireActual('../RoleSelectionScreenLScure'));
/**
 * RoleSelection enter-code retry step (C03 mobile side), behavioural.
 * Reached when signup succeeded but the backend reported
 * `invite_attached:false`.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockGetSignupPolicy = jest.fn();
const mockAttach = jest.fn();
const mockSelectRole = jest.fn();
const mockPreview = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: (...a: unknown[]) => mockGetSignupPolicy(...a),
    attachInviteCode: (...a: unknown[]) => mockAttach(...a),
    selectRole: (...a: unknown[]) => mockSelectRole(...a),
    getInvitePreview: (...a: unknown[]) => mockPreview(...a),
    validateInviteCode: jest.fn(() => Promise.resolve({ data: { valid: true } })),
  },
}));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(() => Promise.resolve('GP-NEW2')) }));
const mockEmit = jest.fn();
jest.mock('../../../utils/authEvents', () => ({ authEvents: { emit: () => mockEmit() } }));
jest.mock('../../../lib/userCache', () => ({
  readUserCache: jest.fn(() => Promise.resolve({ id: 'u1', role: null })),
  setUserCache: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../services/queryClient', () => ({
  purgePersistedQueryCacheForAllUsers: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../theme/ThemeProvider', () => ({
  // Paste code is the shared QuietTextButton, which reads semantic tokens.
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockCaptureError = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCaptureError(...a) }));

import RoleSelectionScreen from '../RoleSelectionScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { SIGNUP_ROLE_NOTICE_KEY, type SignupRoleNoticeKind } from '../../../lib/signupRoleNotice';

function route(params?: { inviteAttachError?: string; inviteCode?: string; signupNotice?: SignupRoleNoticeKind }) {
  return { key: 'k', name: 'RoleSelection' as const, params };
}

describe('RoleSelection retry step', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    __resetSignupPolicyCacheForTests();
    await AsyncStorage.clear();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockGetSignupPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email', 'apple'] } });
    mockPreview.mockResolvedValue({ data: { valid: true } });
  });

  it.each([true, false])('coach preview is factual and serif only after resolution (valid=%s)', async valid => {
    type Props = React.ComponentProps<typeof RoleSelectionScreen>;
    mockPreview.mockResolvedValue({ data: { valid, coach_name: 'Coach Avery', reason: 'This code is not currently active.' } });
    const view = await render(<RoleSelectionScreen navigation={{} as Props['navigation']} route={route()} />);
    expect(view.queryByText(/You will be paired with/)).toBeNull();
    expect(view.queryByText('Coach Avery')).toBeNull();
    await fireEvent.changeText(view.getByTestId('role-invite-code-input'), 'GP-TEST1');
    await fireEvent(view.getByTestId('role-invite-code-input'), 'blur');
    if (valid) {
      const name = await view.findByText('Coach Avery');
      expect(require('react-native').StyleSheet.flatten(name.props.style).fontFamily).toBe('CormorantGaramond_400Regular');
    } else {
      expect(await view.findByText('This code is not currently active.')).toBeTruthy();
      expect(view.queryByText('Coach Avery')).toBeNull();
      expect(view.queryByText(/You will be paired with/)).toBeNull();
    }
    expect(mockPreview).toHaveBeenCalledWith('GP-TEST1');
  });

  it('COACH-CARD-134: the coach card shows headline and specialties when the preview has them, and no rows when not', async () => {
    type Props = React.ComponentProps<typeof RoleSelectionScreen>;
    mockPreview.mockResolvedValue({
      data: { valid: true, coach_name: 'Coach Avery', headline: 'Strength for busy parents', specialties: ['strength', 'busy'] },
    });
    const view = await render(<RoleSelectionScreen navigation={{} as Props['navigation']} route={route()} />);
    await fireEvent.changeText(view.getByTestId('role-invite-code-input'), 'GP-TEST1');
    await fireEvent(view.getByTestId('role-invite-code-input'), 'blur');
    expect(await view.findByTestId('role-coach-card-headline')).toHaveTextContent('Strength for busy parents');
    expect(view.getByTestId('role-coach-card-specialties')).toHaveTextContent('Specialises in strength and busy professionals.');

    mockPreview.mockResolvedValue({ data: { valid: true, coach_name: 'Coach Blake', headline: null, specialties: [] } });
    await fireEvent.changeText(view.getByTestId('role-invite-code-input'), 'GP-TEST2');
    await fireEvent(view.getByTestId('role-invite-code-input'), 'blur');
    await view.findByText('Coach Blake');
    expect(view.queryByTestId('role-coach-card')).toBeNull();
  });

  // NAME-LEFTOVERS-M: the server saves an email address as the name of some coaches; a new client never reads it here.
  it.each([
    ['an address', { coach_name: 'coach.sam@example.org' }, 'your coach'],
    ['an Apple relay address', { coach_name: 'x7k2q9@privaterelay.example.org', business_name: null }, 'your coach'],
    ['an address, with a business name', { coach_name: 'coach.sam@example.org', business_name: 'Peak Barbell' }, 'Peak Barbell'],
    ['an address for both', { coach_name: 'coach.sam@example.org', business_name: 'coach.sam@example.org' }, 'your coach'],
    ['an empty name', { coach_name: '' }, 'your coach'],
    ['an empty name, with a business name', { coach_name: '', business_name: 'Peak Barbell' }, 'Peak Barbell'],
    ['a real name', { coach_name: 'Sam Carter', business_name: 'Peak Barbell' }, 'Sam Carter'],
  ])('the code box pairs a new client with a coach saved as %s', async (_label, coach, shown) => {
    mockPreview.mockResolvedValue({ data: { valid: true, ...coach } });
    const view = await render(<RoleSelectionScreen navigation={{} as never} route={route()} />);
    await fireEvent.changeText(view.getByTestId('role-invite-code-input'), 'GP-TEST1');
    await fireEvent(view.getByTestId('role-invite-code-input'), 'blur');
    const line = await view.findByText(/^You will be paired with/);
    expect(line).toHaveTextContent(`You will be paired with ${shown}.`);
    expect(view.queryByText(/coach\.sam|x7k2q9/)).toBeNull();
  });

  it('shows friendly retry copy with the code prefilled', async () => {
    const { findByTestId, getByTestId, getByText, queryByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ inviteAttachError: 'coach_inactive', inviteCode: 'GP-TEST1' })} />,
    );
    const banner = await findByTestId('invite-attach-retry-banner');
    expect(banner).toBeTruthy();
    expect(getByText(/not accepting new clients/)).toBeTruthy();
    expect(queryByText('coach_inactive')).toBeNull();
    expect(getByTestId('role-invite-code-input').props.value).toBe('GP-TEST1');
    expect(getByText('Connect to my coach')).toBeTruthy();
  });

  it('requires a code in retry mode even when policy is codeless', async () => {
    const { findByTestId, getByTestId, findByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ inviteAttachError: 'invalid' })} />,
    );
    await findByTestId('invite-attach-retry-banner');
    await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
    await fireEvent.press(getByTestId('role-continue'));
    expect(await findByText('Enter the invite code your coach shared.')).toBeTruthy();
    expect(mockSelectRole).not.toHaveBeenCalled();
  });

  it('a successful retry attaches, selects student and finishes', async () => {
    mockAttach.mockResolvedValue({ data: { role: 'student', coach_id: 'coach-b' } });
    mockSelectRole.mockResolvedValue({ data: { role: 'student', coach_id: 'coach-b' } });
    const { findByTestId, getByTestId } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ inviteAttachError: 'expired', inviteCode: 'GP-OLD1' })} />,
    );
    await findByTestId('invite-attach-retry-banner');
    await fireEvent.press(getByTestId('role-paste-invite-code'));
    await waitFor(() => expect(getByTestId('role-invite-code-input').props.value).toBe('GP-NEW2'));
    await fireEvent.press(getByTestId('role-continue'));
    await waitFor(() => expect(mockAttach).toHaveBeenCalledWith('GP-NEW2', null));
    // A2: finalize without a code; attach was the only redemption.
    await waitFor(() => expect(mockSelectRole).toHaveBeenCalledWith('student', undefined));
    expect(mockAttach).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockEmit).toHaveBeenCalled());
  });

  it('the join is waited for on the button, and a second tap sends no second code', async () => {
    mockAttach.mockImplementation(() => new Promise(() => undefined));
    const view = await render(<RoleSelectionScreen navigation={{} as never} route={route({ inviteCode: 'GP-TEST1' })} />);
    expect(view.getByTestId('role-paste-invite-code').props.accessibilityState).toEqual({ disabled: false });
    await fireEvent.press(view.getByTestId('role-continue'));
    expect(view.getByTestId('role-continue').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(view.getByTestId('role-continue-spinner')).toBeTruthy();
    expect(view.getByTestId('role-paste-invite-code').props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.press(view.getByTestId('role-continue'));
    expect(mockAttach).toHaveBeenCalledTimes(1);
  });

  it('a 4xx on retry shows mapped copy, not the raw server string', async () => {
    mockAttach.mockRejectedValue({ response: { status: 400, data: { message: 'Invite code max_uses reached for row 991' } } });
    const { findByTestId, getByTestId, findAllByText, queryByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ inviteAttachError: 'invalid', inviteCode: 'GP-FULL' })} />,
    );
    await findByTestId('invite-attach-retry-banner');
    await fireEvent.press(getByTestId('role-continue'));
    expect((await findAllByText(/already been used up/)).length).toBeGreaterThan(0);
    expect(queryByText(/row 991/)).toBeNull();
    expect(mockSelectRole).not.toHaveBeenCalled();
  });

  // 1TO1-FU-M (#185-S1 op 1, LS-1TO1R3 C1): a coach who cannot take a new client says so, before and after
  // 1TO1-FU-BE (today's 404 PACKAGE_NOT_FOUND, then the not-accepting code), with the existing words.
  it.each<[string, number, Record<string, unknown>]>([
    ['today: 404 PACKAGE_NOT_FOUND', 404, { statusCode: 404, error: 'PACKAGE_NOT_FOUND', message: 'Package not available' }],
    ['after 1TO1-FU-BE: coach_not_accepting_clients', 409, { code: 'coach_not_accepting_clients', message: 'Coach is not accepting clients' }],
  ])('a refused retry (%s) says the coach is not accepting new clients', async (_name, status, data) => {
    mockAttach.mockRejectedValue({ response: { status, data } });
    const { findByTestId, getByTestId, findAllByText, queryByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ inviteAttachError: 'invalid', inviteCode: 'GP-FULL' })} />,
    );
    await findByTestId('invite-attach-retry-banner');
    await fireEvent.press(getByTestId('role-continue'));
    expect(
      (await findAllByText('Your coach is not accepting new clients through the app right now. Let them know, then try your code again.')).length,
    ).toBeGreaterThan(0);
    expect(queryByText(/Package not available|could not be found/)).toBeNull();
    expect(mockSelectRole).not.toHaveBeenCalled();
  });

  it('explicit skip is offered only when the policy is codeless', async () => {
    mockSelectRole.mockResolvedValue({ data: { role: 'student' } });
    const { findByTestId, getByTestId } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ inviteAttachError: 'invalid' })} />,
    );
    await fireEvent.press(await findByTestId('role-skip-coach'));
    await waitFor(() => expect(mockSelectRole).toHaveBeenCalledWith('student', undefined));
    void getByTestId;
  });

  it('no retry banner and no skip on the normal path', async () => {
    const { queryByTestId, findByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route()} />,
    );
    expect(await findByText('Continue')).toBeTruthy();
    expect(queryByTestId('invite-attach-retry-banner')).toBeNull();
    expect(queryByTestId('role-skip-coach')).toBeNull();
  });

  it('codeless policy: Continue with no code selects the client role without a coach', async () => {
    mockSelectRole.mockResolvedValue({ data: { role: 'student' } });
    const { findByText } = await render(<RoleSelectionScreen navigation={{} as never} route={route()} />);
    await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
    await fireEvent.press(await findByText('Continue'));
    await waitFor(() => expect(mockSelectRole).toHaveBeenCalledWith('student', undefined));
    expect(mockAttach).not.toHaveBeenCalled();
    await waitFor(() => expect(mockEmit).toHaveBeenCalled());
  });

  it('C13: a coach request the backend did not apply shows a plain notice and never selects coach', async () => {
    mockSelectRole.mockResolvedValue({ data: { role: 'student' } });
    await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'coach_request_not_applied');
    const { findByTestId, getByTestId, getByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ signupNotice: 'coach_request_not_applied' })} />,
    );
    expect(await findByTestId('signup-role-notice')).toBeTruthy();
    expect(getByText(/created as a client account/)).toBeTruthy();
    await fireEvent.press(getByTestId('role-continue'));
    await waitFor(() => expect(mockSelectRole).toHaveBeenCalledWith('student', undefined));
    expect(mockSelectRole).not.toHaveBeenCalledWith('coach', expect.anything());
    // Once the role step is done the persisted notice is spent.
    await waitFor(() => expect(mockEmit).toHaveBeenCalled());
    expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBeNull();
  });

  it('C13 F4: the notice survives a remount without params (read from the persisted copy)', async () => {
    await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'existing_account');
    const { findByTestId, getByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route(undefined)} />,
    );
    expect(await findByTestId('signup-role-notice')).toBeTruthy();
    expect(getByText(/already had an account/)).toBeTruthy();
  });

  it('C13: the Login-screen provider notice is shown with its own copy', async () => {
    const { findByTestId, getByText } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route({ signupNotice: 'new_account_from_sign_in' })} />,
    );
    expect(await findByTestId('signup-role-notice')).toBeTruthy();
    expect(getByText(/a new client account was created/)).toBeTruthy();
  });

  it('C13: no notice, no banner', async () => {
    const { queryByTestId, findByTestId } = await render(
      <RoleSelectionScreen navigation={{} as never} route={route(undefined)} />,
    );
    await findByTestId('role-invite-code-input');
    await new Promise((r) => setTimeout(r, 10));
    expect(queryByTestId('signup-role-notice')).toBeNull();
  });

  // #306 fix round 2 (Opus C4): a notice that says "contact support" must
  // offer a way to reach the in-app support screen.
  it('Opus C4: the coach-not-applied notice links to the in-app support screen', async () => {
    const nav = { navigate: jest.fn(), replace: jest.fn() };
    const { findByTestId } = await render(
      <RoleSelectionScreen navigation={nav as never} route={route({ signupNotice: 'coach_request_not_applied' })} />,
    );
    await fireEvent.press(await findByTestId('signup-role-notice-support'));
    expect(nav.navigate).toHaveBeenCalledWith('SupportInbox');
  });

  it('Opus C4: notices that do not mention support do not show the link', async () => {
    const { findByTestId, queryByTestId } = await render(
      <RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={route({ signupNotice: 'existing_account' })} />,
    );
    await findByTestId('signup-role-notice');
    expect(queryByTestId('signup-role-notice-support')).toBeNull();
  });

  // #306 fix round 4 (Sol B2-R3 / C1): a user who already has a coach skips
  // this step, but never past an unread signup notice.
  it('a user who already has a coach sees the notice and must acknowledge it before the app', async () => {
    const { readUserCache } = jest.requireMock('../../../lib/userCache') as { readUserCache: jest.Mock };
    readUserCache.mockResolvedValue({ id: 'u1', role: 'student', coach_id: 'coach-1' });
    await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'coach_retry_not_applied');
    await AsyncStorage.setItem('needs_role_selection', 'true');
    const { findByTestId, getByTestId, getByText } = await render(
      <RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={route({ signupNotice: 'coach_retry_not_applied' })} />,
    );
    expect(await findByTestId('signup-role-notice-acknowledge')).toBeTruthy();
    expect(getByText(/Coach sign-up was not applied to this account/)).toBeTruthy();
    expect(getByTestId('signup-role-notice-support')).toBeTruthy();
    expect(mockEmit).not.toHaveBeenCalled();
    await fireEvent.press(getByTestId('signup-role-notice-acknowledge'));
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBeNull();
    expect(await AsyncStorage.getItem('needs_role_selection')).toBeNull();
    expect(mockSelectRole).not.toHaveBeenCalled();
    readUserCache.mockResolvedValue({ id: 'u1', role: null });
  });

  it('guard: a user who already has a coach and no notice still skips the step', async () => {
    const { readUserCache } = jest.requireMock('../../../lib/userCache') as { readUserCache: jest.Mock };
    readUserCache.mockResolvedValue({ id: 'u1', role: 'student', coach_id: 'coach-1' });
    const { queryByTestId } = await render(
      <RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={route(undefined)} />,
    );
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(queryByTestId('signup-role-notice-acknowledge')).toBeNull();
    readUserCache.mockResolvedValue({ id: 'u1', role: null });
  });

  describe('#306 r5 (owner 13:34): no generic failure on Continue', () => {
    it('an unknown server failure shows a reference and a working Contact support link, never the raw text', async () => {
      mockSelectRole.mockRejectedValue({
        response: { status: 500, data: { message: 'relation "users" does not exist', request_id: 'beadfeed-0000' } },
      });
      const navigation = { navigate: jest.fn() };
      const { findByText, getByTestId, queryByText } = await render(
        <RoleSelectionScreen navigation={navigation as never} route={route()} />,
      );
      await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
      await fireEvent.press(await findByText('Continue'));
      expect(await findByText(/reference BEADFEED/)).toBeTruthy();
      expect(queryByText(/relation/)).toBeNull();
      expect(queryByText('Could not complete sign-up. Please try again.')).toBeNull();
      await fireEvent.press(getByTestId('role-error-support'));
      expect(navigation.navigate).toHaveBeenCalledWith('SupportInbox');
      expect(mockCaptureError).toHaveBeenCalledTimes(1);
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('a connection failure says so, with no reference or support link', async () => {
      mockSelectRole.mockRejectedValue(new Error('Cannot reach server. Please check your connection and try again.'));
      const { findByText, queryByTestId } = await render(
        <RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={route()} />,
      );
      await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
      await fireEvent.press(await findByText('Continue'));
      expect(await findByText(/server could not be reached/)).toBeTruthy();
      expect(queryByTestId('role-error-support')).toBeNull();
    });
  });
});
