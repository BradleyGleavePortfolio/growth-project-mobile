/**
 * LS-1072-3 probe (a late find in approved, unchanged code; cases 2 and 3 fail at
 * de90bd3a8e19e60f6ecffac0cf967140cf696a0c): a client with no coach who still has her former coach's thread
 * (COMMUNITY-DM-FORMER-REACH-M and DM-FORMER-PUSH-M, on main) after she joins a public space. On main her Community tab
 * is the coach lock with his card, and his message tap opens his thread there (JoinCoachState.tsx
 * CoachlessLockWithFormer, mounted by CommunityNavigator's CoachOnlyGate). This PR's tab root (CommunityTabRoot, which
 * ClientNavigator.tsx mounts under the name CommunityNavigator) gives her CoachlessCommunityNavigator once
 * GET /community/cohorts lists a public space she joined: its root draws only her spaces and its stack has no
 * CommunityDmThread, so his card is gone and his message tap opens nothing.
 *
 * The harness is dmFormerPushM.test.tsx's, with the tab's component as ClientNavigator mounts it at this head. Case 1
 * is the control (no joined space: main's page, green here); cases 2 and 3 add one joined public space to the same
 * answers. Real: the router, the tab navigator, CommunityTabRoot, CommunityNavigator, CoachlessCommunityNavigator, the
 * locked page, the terms gate, the thread and the FormerCoach parts, the react-query hooks. Stood in: HTTP, realtime,
 * the signed-in client, the terms record, the theme, icons, expo-notifications at its edge, the stacks' other screens.
 * Every switch on. Fictional people.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

const mockAddResponse = jest.fn((_cb: unknown) => ({ remove: jest.fn() }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: (_cb: unknown) => ({ remove: jest.fn() }),
  addNotificationResponseReceivedListener: (cb: unknown) => mockAddResponse(cb),
  getLastNotificationResponseAsync: () => Promise.resolve(null),
  clearLastNotificationResponseAsync: () => Promise.resolve(),
  AndroidImportance: { MAX: 5 },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  for (const [k, v] of Object.entries(actual.featureFlags)) mockFlags[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../theme/tokens');
  return { colors: jest.requireActual('../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme(), LightTheme: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const { Text: T } = require('react-native');
  const Icon = (p: { name: string }) => R.createElement(T, { testID: `icon-${p.name}` }, '');
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
const mockPrefs = new Map<string, string>();
jest.mock('../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined,
    delete: async () => undefined, getAllKeys: async () => [],
  },
  prefsStorage: {
    getString: (k: string) => mockPrefs.get(k),
    getStringAsync: async (k: string) => mockPrefs.get(k),
    set: async (k: string, v: string) => { mockPrefs.set(k, v); },
  },
}));
jest.mock('../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a), delete: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
let mockUser: { id: string; role: string; name: string; firstName: string; coach_id: string | null } | null = null;
jest.mock('../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));
jest.mock('../../lib/userCache', () => ({ ...jest.requireActual('../../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ messageCoach: () => undefined, entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('../../components/community/SafetyMenu', () => (p: { testID: string }) =>
  require('react').createElement(require('react-native').View, { testID: p.testID }));
// The stacks' other screens are shallow (read from CommunityNavigator's own imports, which hold every screen the
// coachless stack registers too); the thread is real.
for (const match of fs.readFileSync(path.join(__dirname, '..', 'CommunityNavigator.tsx'), 'utf8')
  .matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (modulePath.endsWith('/CommunityDmThreadScreen')) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: () => require('react').createElement(require('react-native').Text, null, `leaf ${modulePath}`) }));
}

// Required after the switches are pinned. The tab's component, by the path ClientNavigator.tsx imports it from.
const CommunityTabRoot = require('../../components/community/public/CommunityTabRoot').default;
const { installNotificationResponseHandler } = require('../../services/pushNotifications');
const push = require('../../services/pushTapRouter');
const { communityTermsKey } = require('../../components/community/CommunityTermsGate');
const { useBlockedUsersStore } = require('../../store/blockedUsersStore');

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS2 = uuid(2); // Maya's community, where she is a former client
const WS4 = uuid(4); // the community whose public space she joined
const CLIENT = uuid(10);
const MAYA = uuid(30);
const PUBLIC_SPACE = uuid(40);
const NOW = Date.now();
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();

const FLAGS = { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false };
const NOCOACH_ME = {
  feature_flag_state: 'enabled', workspace_id: null, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 }, flags: FLAGS,
  former_coach_dms: [{ workspace_id: WS2, coach_user_id: MAYA, coach_display_name: 'Maya Brooks' }],
};
const msg = (n: number, from: string, to: string, body: string, at = ago(12)) => ({
  id: uuid(n), thread_id: `${WS2}:x`, sender_user_id: from, recipient_user_id: to, body, created_at: at, deleted: false,
});
// GET /community/cohorts as the server answers a client with no coach who joined one public space (b#1271).
const JOINED_PUBLIC_SPACE = {
  id: PUBLIC_SPACE, workspace_id: WS4, name: 'Morning Mobility', is_default: false, kind: 'chat', visibility: 'public',
  member_count: 213, my_role: 'client', left_at: null,
};
const BASE: Record<string, unknown> = {
  '/community/me': NOCOACH_ME,
  [`/community/workspaces/${WS2}/dms`]: { threads: [{ thread_id: `${WS2}:${MAYA}`, workspace_id: WS2, other_user_id: MAYA, created_at: null, last_message_at: ago(12) }] },
  [`/community/workspaces/${WS2}/dms/${MAYA}/messages`]: { messages: [msg(902, MAYA, CLIENT, 'Same time next Saturday?'), msg(901, CLIENT, MAYA, 'Thanks for keeping my spot.', ago(40))] },
};
let http: Record<string, unknown> = {};
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });

// The push, key for key as the server sends it (as dmFormerPushM.test.tsx builds it).
let seq = 0;
const dmTap = () => {
  seq += 1;
  return { notification: { date: NOW / 1000 + seq, request: { identifier: `ls1072r3-${seq}`, content: { title: 'Direct message', body: 'New direct message', data: {
    kind: 'community_dm_received', category: 'COACH_DIRECT', target_type: 'dm', target_id: uuid(700 + seq), deepLink: `tgp://community/dm/${MAYA}?workspace=${WS2}`,
  } } } } };
};

let qc: QueryClient;
let tapListener: (r: unknown) => void;
let stopResponse: () => void = () => undefined;
type Ref = ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
const Tab = createBottomTabNavigator();
const HomeProbe = () => <Text>home probe</Text>;
function App({ navRef }: { navRef: Ref }) {
  return (
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={navRef}>
        <Tab.Navigator screenOptions={{ headerShown: false }}>
          <Tab.Screen name="Home" component={HomeProbe} />
          <Tab.Screen name="CommunityTab" component={CommunityTabRoot} />
        </Tab.Navigator>
      </NavigationContainer>
    </QueryClientProvider>
  );
}
async function launch() {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(<App navRef={ref} />);
  push.attachPushNavigator(ref);
  await act(async () => push.setPushSession({ kind: 'app', userId: CLIENT, role: 'student' }));
  return { ref, view };
}
const openTab = (ref: Ref, name: string) => act(async () => {
  ref.dispatch(CommonActions.navigate(name, ref.getRootState().routes.find((r) => r.name === name)?.params));
});
const focusedTab = (ref: Ref) => ref.getRootState().routes[ref.getRootState().index].name;

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  push.__resetPushTapRouterForTests();
  stopResponse = installNotificationResponseHandler(push.routePushTap);
  tapListener = mockAddResponse.mock.calls[mockAddResponse.mock.calls.length - 1][0] as (r: unknown) => void;
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw httpError(404);
    return { data: http[key], headers: {} };
  });
  mockPost.mockReset().mockImplementation(async () => ({ data: {}, headers: {} }));
  mockPrefs.clear();
  useBlockedUsersStore.setState({ blocked: [] });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockUser = { id: CLIENT, role: 'student', name: 'Dana Cruz', firstName: 'Dana', coach_id: null };
  mockPrefs.set(communityTermsKey(CLIENT), '2026-11-01T00:00:00.000Z');
});
afterEach(() => {
  stopResponse();
  qc.clear();
  jest.restoreAllMocks();
});

describe('LS-1072-3 probe: a former client and her former coach\'s thread after she joins a public space', () => {
  it('1 control: with no public space joined, his card is on her Community tab and his message tap opens his thread', async () => {
    http = { ...BASE, '/community/cohorts': { feature_flag_state: 'enabled', cohorts: [] } };
    const { ref, view } = await launch();
    await openTab(ref, 'CommunityTab');
    await waitFor(() => expect(view.getByTestId('community-coach-lock-former')).toBeTruthy());
    expect(view.getByText('Maya Brooks')).toBeTruthy();
    await openTab(ref, 'Home');
    await act(async () => tapListener(dmTap()));
    await waitFor(() => expect(view.getByTestId('former-thread-masthead')).toBeTruthy());
    expect(focusedTab(ref)).toBe('CommunityTab');
    await waitFor(() => expect(view.getByText('Same time next Saturday?')).toBeTruthy());
  });

  it('2 after she joined a public space, her former coach is still on her Community tab', async () => {
    http = { ...BASE, '/community/cohorts': { feature_flag_state: 'enabled', cohorts: [JOINED_PUBLIC_SPACE] } };
    const { ref, view } = await launch();
    await openTab(ref, 'CommunityTab');
    // Her joined space is listed (this PR's root for her), and her former coach is still one tap away.
    await waitFor(() => expect(view.getByTestId(`community-public-space-${PUBLIC_SPACE}`)).toBeTruthy());
    await waitFor(() => expect(view.getByText('Maya Brooks')).toBeTruthy());
  });

  it('3 after she joined a public space, his message tap still opens his thread', async () => {
    http = { ...BASE, '/community/cohorts': { feature_flag_state: 'enabled', cohorts: [JOINED_PUBLIC_SPACE] } };
    const { ref, view } = await launch();
    await openTab(ref, 'CommunityTab');
    await waitFor(() => expect(view.getByTestId(`community-public-space-${PUBLIC_SPACE}`)).toBeTruthy());
    await openTab(ref, 'Home');
    await act(async () => tapListener(dmTap()));
    await waitFor(() => expect(view.getByTestId('former-thread-masthead')).toBeTruthy());
    expect(focusedTab(ref)).toBe('CommunityTab');
    await waitFor(() => expect(view.getByText('Same time next Saturday?')).toBeTruthy());
  });
});
