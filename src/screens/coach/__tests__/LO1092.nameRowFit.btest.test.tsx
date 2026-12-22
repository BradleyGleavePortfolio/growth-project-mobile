/**
 * LO-1092 round 1, B1 (AUDIT LO round 1 on m#1092): coach Settings now draws a real saved name in the Name row,
 * which main never did (it read firstName, which no sign-in answer fills). The row keeps main's styles: the "Name"
 * label is rowLabel (flex 1, so a basis of 0 in React Native's layout) and the value only shrinks. A saved name that
 * fills the row takes all of it, and the label is squeezed below its own word: with Yoga, the layout engine React
 * Native uses, "Christopher Montgomery" (22 characters) leaves the label 46 of the 57 pt "Name" needs at 390 pt and
 * 130% text, 31 at 375 pt, and 0 at 320 pt (26 of 44 pt at 320 pt and 100%); a 33-character name squeezes it at
 * 390 pt and 100% text. The Email row just below had this same break and was fixed by keeping its label's width
 * (rowLabelFixed, flexShrink 0; COACH-PAGES-FIX-M W11). This case asks the Name label for the same rule.
 * Harness: the PR's own SettingsScreen.nameFallback.test.tsx mocks, unchanged.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest'),
);
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { post: jest.fn(), get: jest.fn(), delete: jest.fn() },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
  coachApi: { getClients: jest.fn(async () => ({ data: [] })) },
  practiceTypeApi: { get: jest.fn(async () => ({ data: { practice_type: null } })) },
  notificationsApi: {
    getPreferences: jest.fn(async () => ({ data: {} })),
    updatePreferences: jest.fn(async () => ({ data: {} })),
  },
  deletionApi: {
    getDeletionStatus: jest.fn(async () => ({ data: { state: 'none' } })),
    cancelDeletion: jest.fn(async () => ({ data: {} })),
  },
  AccountStatus: {},
}));
jest.mock('../../../services/authActions', () => ({
  signOut: jest.fn(async () => undefined),
  refreshProfile: jest.fn(async () => undefined),
}));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), warningTap: jest.fn(), successTap: jest.fn() }));
jest.mock('../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn(async () => ({ ok: true })) }));
jest.mock('../../../utils/authEvents', () => ({ authEvents: { on: jest.fn(), off: jest.fn(), emit: jest.fn() } }));
jest.mock('../../../config/env', () => ({ helpUrl: () => 'https://example.com/help' }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      background: '#000', surface: '#111', border: '#222', primary: '#0af', primaryDark: '#08c', textPrimary: '#fff',
      textSecondary: '#ccc', textMuted: '#888', textOnPrimary: '#000', error: '#f33', success: '#3f3',
    },
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
    appearanceOverride: 'system',
    setAppearanceOverride: jest.fn(),
    tokens: {},
  }),
  ThemeColors: {},
  AppearanceOverride: {},
}));

const ADDRESS = 'coach.sam@example.org';
let mockUser: Record<string, unknown> = {};
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useAIBudget', () => ({
  useAIBudget: () => ({ data: undefined, isError: false, refetch: jest.fn(async () => undefined) }),
}));
jest.mock('../../../components/BiometricUnlockSetting', () => ({ __esModule: true, default: () => null }));
jest.mock('../settings/BookingOptionsEntry', () => ({ BookingOptionsEntry: () => null }));
jest.mock('../settings/BillingSection', () => ({ BillingSection: () => null }));
jest.mock('../settings/DangerZone', () => ({ DangerZone: () => null }));

import CoachSettings from '../SettingsScreen';
import { practiceTypeApi } from '../../../services/api';

const Stack = createNativeStackNavigator();
async function mount() {
  const view = await render(
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="SettingsHome" component={CoachSettings} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await waitFor(() => expect(practiceTypeApi.get).toHaveBeenCalled());
  return view;
}

const flat = (s: unknown): Record<string, unknown> => (StyleSheet.flatten(s as never) ?? {}) as Record<string, unknown>;

describe('LO-1092 B1: a long saved name keeps the Name label whole', () => {
  it.each(['Christopher Montgomery', 'Maximiliana Rodriguez-Castellanos'])(
    '"%s" in the Name row: the label keeps its width, as the Email label does (W11)',
    async (name) => {
      mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name };
      const view = await mount();
      expect(view.getAllByText(name)).toHaveLength(2); // the card and the Name row: this PR draws it
      const email = flat(view.getByText('Email').props.style);
      expect(email.flexShrink).toBe(0); // W11 at main
      const label = flat(view.getByText('Name').props.style);
      expect(label.flex).toBeUndefined();
      expect(label.flexShrink).toBe(0);
    },
  );
});
