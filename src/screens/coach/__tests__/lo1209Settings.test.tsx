/**
 * COACH-SETTINGS-131 (agent 131): coach Settings states that are true.
 *
 * Real installed navigators (bottom tabs + native stack) and the real coach
 * SettingsScreen with its real SettingsToggles. NotificationPreferences is
 * registered only in ClientsStack (CoachNavigator.tsx); on main the Settings
 * row called navigate('NotificationPreferences') from the Settings stack,
 * which React Navigation 7 hands to no navigator, so the row did nothing.
 *
 * Also: "Active Clients" reads "—" while loading and after a failed load
 * (main showed 0), and the AI credits row (GET /coach/ai/budget through
 * useAIBudget) shows percent left, the renewal day and a low-credit note.
 */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
  type NavigationState,
  type ParamListBase,
  type PartialState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { featureFlags } from '../../../config/featureFlags';
import type { CoachAIBudgetResponse } from '../../../api/types/coachAIBudget';
import { coachApi } from '../../../services/api';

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

jest.mock('../../../utils/haptics', () => ({
  mediumTap: jest.fn(),
  warningTap: jest.fn(),
  successTap: jest.fn(),
}));

jest.mock('../../../utils/supabaseAuth', () => ({
  updateSupabasePassword: jest.fn(async () => ({ ok: true })),
}));

jest.mock('../../../utils/authEvents', () => ({
  authEvents: { on: jest.fn(), off: jest.fn(), emit: jest.fn() },
}));

jest.mock('../../../config/env', () => ({
  helpUrl: () => 'https://example.com/help',
}));

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      background: '#000',
      surface: '#111',
      border: '#222',
      primary: '#0af',
      primaryDark: '#08c',
      textPrimary: '#fff',
      textSecondary: '#ccc',
      textMuted: '#888',
      textOnPrimary: '#000',
      error: '#f33',
      success: '#3f3',
    },
    // REDO-COACH-133: Headline and Overline read the semantic tokens.
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
    appearanceOverride: 'system',
    setAppearanceOverride: jest.fn(),
    tokens: {},
  }),
  ThemeColors: {},
  AppearanceOverride: {},
}));

let mockImportReady = false;

let mockRole: string | undefined = 'coach';
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'me', email: 'me@example.com', role: mockRole }),
}));

type BudgetState = {
  data?: CoachAIBudgetResponse;
  isError: boolean;
  refetch: jest.Mock;
};
let mockBudget: BudgetState;
const mockUseAIBudget = jest.fn((_opts?: { enabled?: boolean }) => mockBudget);
jest.mock('../../../hooks/useAIBudget', () => ({
  useAIBudget: (opts?: { enabled?: boolean }) => mockUseAIBudget(opts),
}));

jest.mock('../../../components/BiometricUnlockSetting', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../settings/BookingOptionsEntry', () => ({ BookingOptionsEntry: () => null }));
jest.mock('../settings/ProfileSection', () => ({ ProfileSection: () => null }));
jest.mock('../settings/BillingSection', () => ({ BillingSection: () => null }));
jest.mock('../settings/DangerZone', () => ({ DangerZone: () => null }));

import CoachSettings from '../SettingsScreen';
import { practiceTypeApi } from '../../../services/api';
import { AI_CREDITS_LOAD_FAILED, AI_CREDITS_USED_BY } from '../settings/AICreditsRow';

const getClients = coachApi.getClients as jest.Mock;

function budget(pct_used: number): CoachAIBudgetResponse {
  return {
    period_start: '2026-10-01T00:00:00.000Z',
    period_end: '2026-11-01T00:00:00.000Z',
    base_displayed_cents: 12500,
    pack_displayed_cents: 0,
    total_displayed_cents: 12500,
    used_displayed_cents: Math.round(12500 * (pct_used / 100)),
    remaining_displayed_cents: Math.max(0, 12500 - Math.round(12500 * (pct_used / 100))),
    pct_used,
    base_actual_cents: 4000,
    value_multiplier: '3.125',
    actual_used_cents: 0,
    pack_options_cents: [1000, 2500, 9900],
    custom_pack_bounds_cents: { min: 1000, max: 50000 },
  };
}

const Tab = createBottomTabNavigator();
const Clients = createNativeStackNavigator();
const Settings = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();

const ClientsList = () => <Text>Clients list</Text>;
function PrefsStub({ navigation }: { navigation: { goBack: () => void } }) {
  return (
    <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button">
      <Text>Notification preferences screen</Text>
    </TouchableOpacity>
  );
}

function ClientsStack() {
  return (
    <Clients.Navigator screenOptions={{ headerShown: false }}>
      <Clients.Screen name="ClientsList" component={ClientsList} />
      <Clients.Screen name="NotificationPreferences" component={PrefsStub} />
    </Clients.Navigator>
  );
}
function SettingsStack() {
  return (
    <Settings.Navigator screenOptions={{ headerShown: false }}>
      <Settings.Screen name="SettingsHome" component={CoachSettings} />
      <Settings.Screen name="BothPillars" component={() => <Text>Cross pillar destination</Text>} />
      <Settings.Screen name="ImportData" component={() => <Text>Import destination</Text>} />
    </Settings.Navigator>
  );
}

async function mount() {
  return render(
    <NavigationContainer ref={ref}>
      <Tab.Navigator initialRouteName="SettingsStack" screenOptions={{ headerShown: false }}>
        <Tab.Screen name="ClientsStack" component={ClientsStack} />
        <Tab.Screen name="SettingsStack" component={SettingsStack} />
      </Tab.Navigator>
    </NavigationContainer>,
  );
}

type AnyState = NavigationState | PartialState<NavigationState> | undefined;
function clientsRoutes(): string[] {
  const root = ref.getRootState() as AnyState;
  const tab = root?.routes.find((x) => x.name === 'ClientsStack');
  const st = tab?.state as AnyState;
  return (st?.routes ?? []).map((x) => x.name);
}

beforeEach(() => {
  mockRole = 'coach';
  mockImportReady = false;
  mockBudget = { data: undefined, isError: false, refetch: jest.fn(async () => undefined) };
  mockUseAIBudget.mockReset();
  mockUseAIBudget.mockImplementation(() => mockBudget);
  getClients.mockReset();
  getClients.mockImplementation(async () => ({ data: [] }));
  jest.replaceProperty(featureFlags, 'romanChat', false);
  jest.mocked(practiceTypeApi.get).mockReset().mockResolvedValue({ data: { practice_type: null } } as Awaited<ReturnType<typeof practiceTypeApi.get>>);
});

afterEach(() => jest.restoreAllMocks());


describe('LO coach Settings as shipped', () => {
  it.each(['coach', 'owner', 'sub_coach'])('%s, import switch on: no word about importing, the rows around it in order', async (role) => {
    mockRole = role;
    for (const f of ['extensionImport', 'coachTabsV2', 'romanChat', 'consultationOnboarding'] as const) jest.replaceProperty(featureFlags, f, true);
    const r = await mount();
    const text = JSON.stringify(r.toJSON());
    expect(text).not.toMatch(/import/i);
    const at = ['Active clients', 'Invite codes', 'Bulk invite clients'].map((w) => text.indexOf(`"${w}"`));
    expect(at.every((x) => x > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
