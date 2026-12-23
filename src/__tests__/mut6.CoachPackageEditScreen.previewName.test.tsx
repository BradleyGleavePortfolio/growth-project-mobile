jest.mock('../screens/coach/payments/CoachPackageEditScreen', () => jest.requireActual('../screens/coach/payments/Mut6CoachPackageEditScreen'));
/**
 * NAME-LEFTOVERS-M: "Preview as buyer" in the package editor reads the coach's own name through nameOrNull. A name saved
 * as an email address, an Apple relay address, or the account's address up to the at sign is no name: the saved first
 * and last name when they are real, else "You", the word the editor has for a coach with no name. A real name is
 * unchanged. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens').default;
  const base = jest.requireActual('../constants/colors').default;
  const colors = { ...base, dark: base.textPrimary, white: base.textOnPrimary, gold: base.warning, orange: base.error };
  return {
    useTheme: () => ({
      colors, tokens, semanticColors: tokens.lightTokens, colorScheme: 'light',
      tierColors: { accentBorder: tokens.colors.forest, accentBg: 'rgba(44,74,54,0.06)', accentFg: tokens.colors.forest, badgeShadow: tokens.shadows.sm },
    }),
  };
});
jest.mock('expo-font', () => ({ isLoaded: () => true }));
// The green Masthead paints the status bar on focus; no navigator here (COACH-PACKAGES-C-M).
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../services/authActions', () => ({ signOut: jest.fn() }));
let mockUser: Record<string, unknown> = {};
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../api/packagesApi', () => ({ ...jest.requireActual('../api/packagesApi'), coachPackagesApi: {} }));

import CoachPackageEditScreen from '../screens/coach/payments/CoachPackageEditScreen';
import type { CoachPackage } from '../api/packagesApi';

const PACKAGE: CoachPackage = {
  id: 'pkg_1', coachUserId: 'u1', title: 'Strength Builder', description: 'Get strong.', priceCents: 9900, currency: 'usd',
  billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active', shareToken: 'tok_123',
  subscriberCount: 0, monthlyRevenueCents: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archivedAt: null,
};
const EMAIL = 'sam.carter@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';

it.each([
  ['the account address', { name: EMAIL }, 'You'],
  ['an Apple relay address', { name: RELAY, email: RELAY }, 'You'],
  ['the address up to the at sign', { name: 'sam.carter' }, 'You'],
  ['an address, with a real first and last name', { name: EMAIL, firstName: 'Sam', lastName: 'Carter' }, 'Sam Carter'],
  ['nothing, with an address as the first name', { name: '', firstName: EMAIL }, 'You'],
  ['nothing', { name: '' }, 'You'],
  ['a real name', { name: 'Sam Carter' }, 'Sam Carter'],
])('a coach saved as %s: the buyer preview names %j as "%s"', async (_label, saved, shown) => {
  mockUser = { id: 'u1', email: EMAIL, ...saved };
  const nav = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() };
  const u = await render(
    <CoachPackageEditScreen navigation={nav as never} route={{ params: { packageId: PACKAGE.id, initialPackage: PACKAGE } } as never} />,
  );
  await fireEvent.press(u.getByLabelText('Preview as buyer'));
  expect((await u.findByTestId('package-detail-one-to-one')).props.children).toBe(`1:1 coaching with ${shown}`);
  expect(u.getByText(`From ${shown}`)).toBeTruthy();
  expect(u.queryByText(/sam\.carter|x7k2q9/)).toBeNull();
});
