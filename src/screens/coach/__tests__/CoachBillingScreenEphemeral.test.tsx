// GOOGLE-FOLLOWUP-M (#ALM-E135): the Stripe billing window opens with
// WebBrowser.openAuthSessionAsync, Apple's secure sign-in window on iPhone.
// preferEphemeralSession: true keeps Apple's "Wants to Use ... to Sign In" box
// from showing before Stripe's page. The sheet still closes on the tgp:// return.
//
//  t4  the billing window passes { preferEphemeralSession: true }.
//  t7  its URL and redirect are unchanged.

import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockOpenAuthSessionAsync = jest.fn();
jest.mock('expo-web-browser', () => ({
  __esModule: true,
  openBrowserAsync: jest.fn(),
  openAuthSessionAsync: (...a: unknown[]) => mockOpenAuthSessionAsync(...a),
  WebBrowserPresentationStyle: { PAGE_SHEET: 'pageSheet' },
}));

jest.mock('../../../theme/ThemeProvider', () => ({
  __esModule: true,
  useTheme: () => ({
    colors: {
      background: '#fff',
      surface: '#fff',
      surfaceElevated: '#fafafa',
      primary: '#000',
      primaryPale: '#eee',
      textPrimary: '#000',
      textSecondary: '#444',
      textMuted: '#888',
      textOnPrimary: '#fff',
      border: '#ddd',
      error: '#f00',
      warning: '#fa0',
      noticeWarningIconBg: '#fee',
    },
  }),
}));

const mockCreatePortalSession = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  coachBillingApi: {
    getStatus: jest.fn(async () => ({ data: { state: 'active' } })),
    getFull: jest.fn(async () => ({ data: { subscription: null, invoices: [] } })),
    createPortalSession: (...a: unknown[]) => mockCreatePortalSession(...a),
  },
}));
jest.mock('../../../lib/analytics', () => ({ __esModule: true, track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({
  __esModule: true,
  mediumTap: jest.fn(),
  successTap: jest.fn(),
  warningTap: jest.fn(),
}));

import CoachBillingScreen from '../CoachBillingScreen';
import { featureFlags } from '../../../config/featureFlags';

// The billing links are shown (as CoachBillingScreenUrlGuard.test.tsx).
jest.replaceProperty(featureFlags, 'iosHideNonP2PPurchases', false);

const PORTAL_URL = 'https://billing.stripe.com/p/session_abc';
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  mockOpenAuthSessionAsync.mockReset();
  // A result the screen does not reload on keeps the test's end fixed.
  mockOpenAuthSessionAsync.mockResolvedValue({ type: 'locked' });
  mockCreatePortalSession.mockReset();
  mockCreatePortalSession.mockResolvedValue({ data: { url: PORTAL_URL } });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => alertSpy.mockRestore());

async function openPortal() {
  const { findByLabelText } = await render(
    <CoachBillingScreen navigation={{ goBack: jest.fn() } as never} />,
  );
  await fireEvent.press(await findByLabelText('Manage billing'));
  await waitFor(() => expect(mockOpenAuthSessionAsync).toHaveBeenCalledTimes(1));
  expect(alertSpy).not.toHaveBeenCalled();
}

describe('GOOGLE-FOLLOWUP-M: the Stripe billing window', () => {
  it('t4 the billing window passes preferEphemeralSession: true', async () => {
    await openPortal();
    expect(mockOpenAuthSessionAsync.mock.calls[0]).toHaveLength(3);
    expect(mockOpenAuthSessionAsync.mock.calls[0][2]).toEqual({ preferEphemeralSession: true });
  });

  it('t7 the billing window\'s URL and redirect are unchanged', async () => {
    await openPortal();
    expect(mockOpenAuthSessionAsync.mock.calls[0].slice(0, 2)).toEqual([PORTAL_URL, 'tgp://']);
  });
});
