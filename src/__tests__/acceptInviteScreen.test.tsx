/**
 * AcceptInviteScreen.test — Email Pipeline v1 (behavioral).
 *
 * Covers:
 *   - Valid token + signed-in success path renders the Continue CTA.
 *   - Valid token + signed-out success path renders Sign in + Create account.
 *   - Malformed token short-circuits to the invalid-failure UI without
 *     calling `acceptInvite`.
 *   - Known backend reasons (expired / already_accepted / invalid /
 *     unknown probe) map to fixed safe copy. Raw codes never reach UI.
 *   - Network exception renders the network-failure retry CTA and never
 *     surfaces the underlying error string.
 */

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

const mockAcceptInvite = jest.fn();
jest.mock('../api/invites', () => ({
  invitesApi: {
    acceptInvite: (...args: unknown[]) => mockAcceptInvite(...args),
  },
}));

const mockGetItem = jest.fn();
jest.mock('../services/secureStorage', () => ({
  secureStorage: {
    getItem: (...args: unknown[]) => mockGetItem(...args),
  },
}));

jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      background: '#000', surface: '#000', surfaceElevated: '#000',
      primary: '#000', primaryLight: '#000', primaryPale: '#000',
      primaryDark: '#000', accent: '#000',
      textPrimary: '#000', textSecondary: '#000', textMuted: '#000',
      textOnPrimary: '#fff', border: '#000', divider: '#000',
      success: '#0a0', warning: '#aa0', error: '#a00', info: '#00a',
      streak: '#aa0', primaryTint: '#000',
    },
    semanticColors: jest.requireActual('../theme/tokens').lightTokens,
  }),
}));

import AcceptInviteScreen from '../screens/auth/AcceptInviteScreen';

type Nav = { navigate: jest.Mock; goBack: jest.Mock };
function makeRoute(token: string) {
  return { params: { token }, key: 'k', name: 'AcceptInvite' as const };
}
function makeNav(): Nav {
  return { navigate: jest.fn(), goBack: jest.fn() };
}

describe('AcceptInviteScreen — RTL', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetItem.mockResolvedValue(null);
  });

  it('signed-in success: renders Continue CTA', async () => {
    mockGetItem.mockResolvedValueOnce('jwt');
    mockAcceptInvite.mockResolvedValueOnce({
      accepted: true,
      coachName: 'Coach K',
      redirectTo: 'app_open',
    });
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-valid-abc')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() => expect(getByTestId('accept-success')).toBeTruthy());
    expect(getByTestId('accept-success-continue')).toBeTruthy();
  });

  it('signed-out success: renders Sign in + Create account CTAs', async () => {
    mockAcceptInvite.mockResolvedValueOnce({
      accepted: true,
      coachName: 'Coach K',
      email: 'alice@ex.com',
    });
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-valid-abc')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() => expect(getByTestId('accept-success-login')).toBeTruthy());
    expect(getByTestId('accept-success-signup')).toBeTruthy();
  });

  it('malformed token: renders invalid-failure UI WITHOUT calling acceptInvite', async () => {
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('bad/token with spaces')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() =>
      expect(getByTestId('accept-failed-invalid')).toBeTruthy(),
    );
    expect(mockAcceptInvite).not.toHaveBeenCalled();
  });

  it('oversized token: renders invalid-failure UI WITHOUT calling acceptInvite', async () => {
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('a'.repeat(500))}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() =>
      expect(getByTestId('accept-failed-invalid')).toBeTruthy(),
    );
    expect(mockAcceptInvite).not.toHaveBeenCalled();
  });

  it('expired: renders friendly expired copy, no raw codes', async () => {
    mockAcceptInvite.mockResolvedValueOnce({
      accepted: false,
      reason: 'expired',
      message: 'INVITE_EXPIRED: prisma row gone',
    });
    const { getByTestId, queryByText } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-old-abcd')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() =>
      expect(getByTestId('accept-failed-expired')).toBeTruthy(),
    );
    expect(queryByText(/INVITE_EXPIRED/)).toBeNull();
    expect(queryByText(/prisma/i)).toBeNull();
  });

  it('already_accepted: maps the INVITE_ALREADY_ACCEPTED probe string', async () => {
    mockAcceptInvite.mockResolvedValueOnce({
      accepted: false,
      reason: 'INVITE_ALREADY_ACCEPTED',
    });
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-used-abcd')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() =>
      expect(getByTestId('accept-failed-already_accepted')).toBeTruthy(),
    );
  });

  it('unknown backend reason: collapses to invalid', async () => {
    mockAcceptInvite.mockResolvedValueOnce({
      accepted: false,
      reason: 'SOMETHING_NEW_FROM_BACKEND',
    });
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-xxxx')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() =>
      expect(getByTestId('accept-failed-invalid')).toBeTruthy(),
    );
  });

  it('network exception: renders network-failure UI, never the raw error', async () => {
    mockAcceptInvite.mockRejectedValueOnce(
      new Error('ECONNREFUSED: postgres://supabase:_TOKEN@host'),
    );
    const { getByTestId, queryByText } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-xxxx')}
        navigation={makeNav() as never}
      />,
    );
    await waitFor(() =>
      expect(getByTestId('accept-failed-network')).toBeTruthy(),
    );
    expect(getByTestId('accept-retry')).toBeTruthy();
    expect(queryByText(/_TOKEN/)).toBeNull();
    expect(queryByText(/postgres/i)).toBeNull();
    expect(queryByText(/ECONNREFUSED/)).toBeNull();
  });

  // SIGNIN-C-M fix round 1: only a missing connection can be tried again; a refused invite has the one way on.
  it.each(['expired', 'already_accepted', 'invalid'])('%s: offers no Try again', async (reason) => {
    mockAcceptInvite.mockResolvedValueOnce({ accepted: false, reason });
    const view = await render(<AcceptInviteScreen route={makeRoute('tok-valid-abc')} navigation={makeNav() as never} />);
    await view.findByTestId(`accept-failed-${reason}`);
    expect(view.getByTestId('accept-failed-cta')).toBeTruthy();
    expect(view.queryByTestId('accept-retry')).toBeNull();
    expect(view.queryByText('Try again')).toBeNull();
  });

  it('Try again waits on its own link: the light page stays, one press sends one request, the answer is heard once', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    mockAcceptInvite.mockRejectedValueOnce(new Error('Network unavailable'));
    const view = await render(<AcceptInviteScreen route={makeRoute('tok-valid-abc')} navigation={makeNav() as never} />);
    const link = await view.findByTestId('accept-retry');
    expect(speak).not.toHaveBeenCalled(); // a page that opens is read by itself

    let fail: (err: unknown) => void = () => undefined;
    mockAcceptInvite.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    await act(async () => { link.props.onClick(); link.props.onClick(); }); // two taps before the page is drawn again
    expect(mockAcceptInvite).toHaveBeenCalledTimes(2);
    expect(view.queryByTestId('accept-loading')).toBeNull();
    expect(view.getByTestId('accept-failed-network')).toBeTruthy();
    expect(view.getByText("Can't reach server")).toBeTruthy();
    expect(view.getByLabelText('Try again').props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(view.getByTestId('accept-retry-spinner')).toBeTruthy();
    expect(view.getByTestId('accept-failed-cta').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    await fireEvent.press(view.getByTestId('accept-retry'));
    expect(mockAcceptInvite).toHaveBeenCalledTimes(2);

    await act(async () => { fail(new Error('Network unavailable')); });
    expect(view.getByText('Try again')).toBeTruthy();
    expect(view.getByLabelText('Try again').props.accessibilityState).toEqual({ disabled: false });
    expect(speak.mock.calls).toEqual([["Can't reach server. Check your connection and try again."]]);

    mockAcceptInvite.mockResolvedValueOnce({ accepted: true, coachName: 'Coach K' });
    await fireEvent.press(view.getByTestId('accept-retry'));
    expect(await view.findByTestId('accept-success')).toBeTruthy();
    expect(mockAcceptInvite).toHaveBeenCalledTimes(3);
    expect(speak).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });

  it('renders the loading state initially', async () => {
    mockAcceptInvite.mockReturnValueOnce(new Promise(() => {})); // never resolves
    const { getByTestId } = await render(
      <AcceptInviteScreen
        route={makeRoute('tok-valid-abc')}
        navigation={makeNav() as never}
      />,
    );
    expect(getByTestId('accept-loading')).toBeTruthy();
  });
});
