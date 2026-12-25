/**
 * NAME-FALLBACK-M (t2, t6): coach Settings draws the coach's saved name, never an address.
 *
 * Every sign-in answer (POST /auth/login, /auth/google, /auth/apple, GET /auth/me) carries `name` only; the server
 * saves the address there when a Google or Apple sign-up has no name. A coach whose saved name is the address sees
 * the Name row's own empty words ("Not added yet") and no address on the name's line under the title; the address
 * shows only where it belongs, its own line there and the Email row. A real saved name shows on both. The round with the
 * initials is for the eye alone (COACH-SETTINGS-C-M: the name beside it is spoken), so a case asks for what is hidden too.
 */
import React from 'react';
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

describe('coach Settings: a saved name that is the address (t2)', () => {
  it.each([
    ['a Google sign-up with no Google name', ADDRESS],
    ['an Apple sign-up with no name (private relay address)', 'x7k2q9@privaterelay.example.org'],
  ])('%s: the Name row says "Not added yet" and the address shows only as the email', async (_label, address) => {
    mockUser = { id: 'c1', role: 'coach', email: address, name: address };
    const view = await mount();
    expect(view.getByText('Not added yet')).toBeTruthy();
    // The line under the title and the Email row; never the name's line there or the Name row.
    expect(view.getAllByText(address)).toHaveLength(2);
    expect(view.queryByText(address[0].toUpperCase(), { includeHiddenElements: true })).toBeNull();
    expect(view.queryByText(address[0], { includeHiddenElements: true })).toBeNull();
  });

  it('a phone that holds the address as firstName draws no address as the name either', async () => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: ADDRESS, firstName: ADDRESS };
    const view = await mount();
    expect(view.getByText('Not added yet')).toBeTruthy();
    expect(view.getAllByText(ADDRESS)).toHaveLength(2);
    expect(view.queryByText('c', { includeHiddenElements: true })).toBeNull();
  });
});

describe('coach Settings: a real saved name (t6)', () => {
  it('a name from the server shows under the title and in the Name row, with its initials', async () => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: 'Sam Carter' };
    const view = await mount();
    expect(view.getAllByText('Sam Carter')).toHaveLength(2);
    expect(view.getByText('SC', { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByText('Not added yet')).toBeNull();
    expect(view.getAllByText(ADDRESS)).toHaveLength(2);
  });

  it('a first and last name on the phone still show as before', async () => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, firstName: 'Sam', lastName: 'Carter' };
    const view = await mount();
    expect(view.getAllByText('Sam Carter')).toHaveLength(2);
    expect(view.getByText('SC', { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByText('Not added yet')).toBeNull();
  });
});
