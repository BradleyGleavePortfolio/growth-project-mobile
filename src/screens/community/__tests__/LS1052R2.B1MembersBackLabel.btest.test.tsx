/**
 * B-TEST LS-1052R2 B1 (m#1052 at 61c5c115): on an iPhone, the Members page opened from Space settings must not draw a
 * route name as its Back label.
 *
 * COACH-OLD-ROSTER-M: the old roster page this test was written for is gone. The Members row opens Who has access, and
 * the page under it still hands over "Space settings", also to a page that would let the stack draw its bar.
 *
 * The coach stack is a native stack. Space settings takes the CoachCommunityCohortDetail route with
 * { headerShown: false }; without a title its name would be the Back label of the page over it. A native
 * bar with no back title of its own takes the title of the page under it, and a page with no title option hands the
 * stack its route name instead, hidden bar or not (native-stack useHeaderConfigProps: title = getHeaderTitle(options,
 * route.name); react-native-screens RNSScreenStackHeaderConfig.mm: a hidden bar still sets navigationItem.title, and
 * configureBackItem gives a blank backTitle the previous item's title). So the bar's Back item is titled
 * "CoachCommunityCohortDetail": beside the chevron where the system draws the previous title, in the Back button's
 * hold menu, and read by VoiceOver. The K2 pages keep a title for exactly this ("The title stays for the back button and
 * screen readers", coachCommunityHeaders868.test.ts), and the app's other bars over a page with no title say Back
 * (ClientNavigator backOnlyHeader, CoachNavigator).
 *
 * The real coach Community stack with every switch on; the HTTP edge, theme, icons and the stack's other pages are
 * stubbed as in CSSMSpaceSettings.test.tsx. Names are made up.
 */
import React from 'react';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockWrite = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockWrite(...a),
    patch: (...a: unknown[]) => mockWrite(...a),
    put: (...a: unknown[]) => mockWrite(...a),
    delete: (...a: unknown[]) => mockWrite(...a),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  for (const [k, v] of Object.entries(actual.featureFlags)) mockFlags[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => mockTheme(),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const Icon = (p: Record<string, unknown>) => R.createElement('Icon', p);
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
jest.mock('../../../storage/mmkv', () => {
  const disk = new Map<string, string>();
  return {
    cacheStorage: {
      getString: (k: string) => disk.get(k), getStringAsync: async (k: string) => disk.get(k),
      set: async (k: string, v: string) => { disk.set(k, v); }, delete: async (k: string) => { disk.delete(k); },
      getAllKeys: async () => [...disk.keys()],
    },
    prefsStorage: { getString: () => undefined },
  };
});
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'coach-sam', role: 'coach', name: 'Sam Rivera', firstName: 'Sam', coach_id: null }),
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() },
}));
jest.mock('../../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
const KEEP = ['/CoachSpacesHomeScreen', '/CoachSpaceSettingsScreen', '/CoachSpacePostingScreen'];
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (KEEP.some((k) => modulePath.endsWith(k))) continue;
    const label = modulePath.split('/').pop() as string;
    const keep = modulePath.endsWith('/CoachCommunityInboxScreen') ? `../../../${modulePath}` : null;
    jest.doMock(`../../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: function Screen() { return require('react').createElement(require('react-native').Text, null, label); },
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ANN = uuid(11);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const SPACE = { feature_flag_state: 'enabled', id: ANN, workspace_id: WS, name: 'Announcements', is_default: true, kind: 'announcement',
  posting_policy: 'coach', visibility: 'clients', description: 'Updates from Sam.', package_ids: [], member_count: 2,
  created_at: '2026-11-01T00:00:00.000Z', my_membership: null, is_default_space: true, replies_enabled: true };
const member = (n: number, role: 'student' | 'coach', name: string) => ({
  user_id: uuid(n), display_name: name, role, status: 'active', email: null, joined_at: '2026-11-01T00:00:00.000Z',
});
const HTTP: Record<string, unknown> = {
  '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] },
  '/community/cohorts': { cohorts: [{ id: ANN, workspace_id: WS, name: 'Announcements', member_count: 2, kind: 'announcement', visibility: 'clients', unread_count: 0 }] },
  [`/community/cohorts/${ANN}`]: SPACE,
  [`/community/cohorts/${ANN}/members`]: { members: [member(90, 'coach', 'Sam Rivera'), member(91, 'student', 'Ana Ruiz')], next_cursor: null },
};

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type Shown = Awaited<ReturnType<typeof render>>;
type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
type CoachStack = { routeNames?: string[]; routes: { name: string; key?: string }[] };

/** What the native stack hands react-native-screens for one route's bar (RNTL 14 reads host elements only). */
function barOf(view: Shown, key: string | undefined): Record<string, unknown> {
  const root = view.root as unknown as Host;
  const screens = [root, ...root.queryAll(() => true)].filter((n) => n.props?.screenId === key);
  expect(screens.length).toBeGreaterThan(0);
  const bars = screens[0].queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig');
  expect(bars).toHaveLength(1);
  return bars[0].props;
}
const blank = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '';

it('B1: Members in Space settings lands on Who has access, and Back over it reads Space settings, never a route name', async () => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in HTTP)) throw Object.assign(new Error('HTTP 404'), { isAxiosError: true, response: { status: 404, data: {} } });
    return { data: HTTP[key], headers: {} };
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
        </Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
  // The coach chat's info button and the Home's space row open this route with these params.
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityCohortDetail', params: { cohortId: ANN, cohortName: 'Announcements' } }); });
  await waitFor(() => expect(view.getByTestId('space-settings-name').props.value).toBe('Announcements'));
  await fireEvent.press(view.getByTestId('space-settings-row-members'));
  await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpaceAccess', params: { cohortId: ANN, cohortName: 'Announcements' } })));

  const stack = ref.getRootState().routes[0].state as CoachStack;
  expect(stack.routes.map((r) => r.name)).toEqual(['CoachCommunityHome', 'CoachCommunityCohortDetail', 'CoachSpaceAccess']);
  expect(stack.routeNames).not.toContain('CoachSpaceMembers');
  const under = barOf(view, stack.routes.find((r) => r.name === 'CoachCommunityCohortDetail')?.key);
  const access = barOf(view, stack.routes.find((r) => r.name === 'CoachSpaceAccess')?.key);
  // RNSScreenStackHeaderConfig.mm configureBackItem: the bar's own backTitle, else the title of the page under it. Who
  // has access draws its own bar (hidden here), so this title is what the phone reads out and shows on a held Back.
  expect(access.hidden).toBe(true);
  expect(blank(access.backTitle) ? under.title : access.backTitle).toBe('Space settings');
});
