/**
 * COACH-SPACE-ACCESS-M A1 to A8: "Who has access" for one space (C6CHAT-S-V2 k04), in the real coach Community stack
 * with every switch on ([R27]). The page reads the real useCoachCohortDetail (GET /community/cohorts/:id and its
 * roster, whose coach view says why each person is in) and the coach's packages for their names; Remove goes through
 * the real useRemoveMember, so each case reads the exact request the server gets.
 *
 * Stubbed as in D10CNewSpace.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names, ids, packages and dates are made up.
 */
import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockDelete(...a),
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
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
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
    prefsStorage: { getString: () => undefined, set: async () => undefined, delete: async () => undefined },
  };
});
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'coach-sam', role: 'coach', name: 'Sam Rivera', firstName: 'Sam', coach_id: null }),
}));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (/\/(CoachSpacesHomeScreen|CoachNewSpaceScreen|CoachSpaceAccessScreen)$/.test(modulePath)) continue;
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
const { describeCommunityFailure } = require('../../../api/communityErrors');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const SPACE = uuid(20);
const JORDAN = uuid(31);
const RILEY = uuid(32);
const AVERY = uuid(33);
const COACH = uuid(39);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const SPACES = [{ id: SPACE, workspace_id: WS, name: 'Program chat', member_count: 4, kind: 'chat', visibility: 'package', unread_count: 0 }];
const pkg = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, status: 'active', archived_at: null, published_at: '2026-10-01T00:00:00.000Z', amount_cents: 9900, currency: 'usd',
  billing_interval: 'month', billing_interval_count: 1, subscriber_count: 24, monthly_revenue_cents: 237600, ...extra,
});
const PACKAGES = [pkg('pkg-spring', 'Spring 8-week plan'), pkg('pkg-strength', 'Strength 1:1'), pkg('pkg-checkin', 'Check-in coaching')];
const cohort = (visibility: string, packageIds: string[] = []) => ({
  feature_flag_state: 'enabled', id: SPACE, workspace_id: WS, name: 'Program chat', is_default: false, kind: 'chat',
  posting_policy: 'all', visibility, description: null, package_ids: packageIds, member_count: 4,
  created_at: '2026-11-01T00:00:00.000Z', my_membership: null,
});
type Access = { reason: string; package_id: string | null; until: string | null };
const member = (userId: string, name: string, access: Access, extra: Record<string, unknown> = {}) => ({
  id: uuid(Number(userId.slice(0, 8)) + 100), user_id: userId, display_name: name, role: 'student', status: 'active',
  email: null, joined_at: '2026-11-02T00:00:00.000Z', access, ...extra,
});
const sale = (until: string | null): Access => ({ reason: 'package', package_id: 'pkg-spring', until });
const PACKAGE_ROSTER = [
  member(COACH, 'Sam Rivera', { reason: 'coach', package_id: null, until: null }, { role: 'coach' }),
  member(JORDAN, 'Jordan', sale('2026-12-09T12:00:00.000Z')),
  member(RILEY, 'Riley', sale(null)),
  // In by the rule, never opened the space: no membership row, so nothing the server can remove.
  member(AVERY, 'Avery', sale('2026-12-09T12:00:00.000Z'), { id: null, status: null }),
];
const roster = (members: unknown[]) => ({ members, next_cursor: null });
const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const PENDING = Symbol('pending');
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
const COHORT_URL = `/community/cohorts/${SPACE}`;
const ROSTER_URL = `/community/cohorts/${SPACE}/members`;
function serve(extra: Record<string, Answer> = {}) {
  http = { '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: SPACES },
    '/v1/coach/packages': { packages: PACKAGES }, [COHORT_URL]: cohort('package', ['pkg-spring']), [ROSTER_URL]: roster(PACKAGE_ROSTER), ...extra };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = typeof a === 'function' ? (a as () => unknown)() : a;
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const reads = (url: string) => mockGet.mock.calls.filter(([u]) => u === url).length;

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
async function openAccess(): Promise<View> {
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
  await waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachSpaceAccess', params: { cohortId: SPACE, cohortName: 'Program chat' } }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpaceAccess'));
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const loaded = (view: View) => waitFor(() => expect(view.getByTestId('space-access-choice')).toBeTruthy());

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockDelete.mockReset().mockImplementation(async () => ({ data: { member: {} } }));
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('A1 to A3: who has access, by the space\'s visibility', () => {
  it('A1: a package space: the space name on top, WHO HAS ACCESS, the choice card with its packages, Change visibility, the members with why each is in', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect(view.getByTestId('space-access-title').props.children).toBe('Program chat');
    expect(view.getByTestId('space-access-back').props.accessibilityLabel).toBe('Back');
    expect(view.getByText('Who has access')).toBeTruthy();
    const choice = within(view.getByTestId('space-access-choice'));
    expect(choice.getByText('Included with a package')).toBeTruthy();
    expect(choice.getByText('Spring 8-week plan')).toBeTruthy();
    expect(choice.getByText("Access ends on its own when a client's package ends.")).toBeTruthy();
    expect(view.getByTestId('space-access-change').props.accessibilityLabel).toBe('Change visibility');
    // The coach is the one looking: his own row is not listed, and the count is the rows shown.
    expect(view.getByText('3 members')).toBeTruthy();
    expect(view.queryByText('Sam Rivera')).toBeNull();
    expect(within(view.getByTestId(`space-access-member-${JORDAN}`)).getByText('Spring 8-week plan · until Dec 9')).toBeTruthy();
    // A purchase with no end date names its package alone.
    expect(within(view.getByTestId(`space-access-member-${RILEY}`)).getByText('Spring 8-week plan')).toBeTruthy();
    expect(within(view.getByTestId(`space-access-member-${RILEY}`)).queryByText(/until/)).toBeNull();
  });

  it('A2: a space for all my clients: its card and line; the rows carry no package line', async () => {
    serve({ [COHORT_URL]: cohort('clients'), [ROSTER_URL]: roster([
      member(JORDAN, 'Jordan', { reason: 'client', package_id: null, until: null }),
      member(RILEY, 'Riley', { reason: 'client', package_id: null, until: null }),
    ]) });
    const view = await openAccess();
    await loaded(view);
    const choice = within(view.getByTestId('space-access-choice'));
    expect(choice.getByText('All my clients')).toBeTruthy();
    expect(choice.getByText('Every client you coach now. Access ends when they stop being your client.')).toBeTruthy();
    expect(view.getByTestId('space-access-change')).toBeTruthy();
    expect(view.getByText('2 members')).toBeTruthy();
    expect(view.queryByText(/ · /)).toBeNull();
  });

  it('A3: a public space: its card and line, and no Change visibility (switching from Public is COACH-PUBLIC-SPACE-M)', async () => {
    serve({ [COHORT_URL]: cohort('public'), [ROSTER_URL]: roster([member(JORDAN, 'Jordan', { reason: 'member', package_id: null, until: null })]) });
    const view = await openAccess();
    await loaded(view);
    const choice = within(view.getByTestId('space-access-choice'));
    expect(choice.getByText('Public on TGP')).toBeTruthy();
    expect(choice.getByText('Anyone on TGP can join from your link. They stay until they leave or you remove them.')).toBeTruthy();
    expect(view.queryByTestId('space-access-change')).toBeNull();
    expect(view.getByText('1 member')).toBeTruthy();
  });
});

describe('A4: Change visibility', () => {
  it('A4: opens New space at step 2 for this space with the current choice', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    await press(view, 'space-access-change');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(ref.getCurrentRoute()?.params).toEqual({ edit: { cohortId: SPACE, name: 'Program chat', visibility: 'package', packageIds: ['pkg-spring'] } });
    expect(view.getByTestId('new-space-title').props.children).toBe('Change visibility');
    expect(view.getByText('Who can join Program chat?')).toBeTruthy();
  });
});

describe('A5 and A6: Remove from the row menu', () => {
  it('A5: Options for {name}, then Remove, then the confirm; DELETE goes out once and the row leaves', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    const options = view.getByTestId(`space-access-options-${JORDAN}`);
    expect(options.props.accessibilityLabel).toBe('Options for Jordan');
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    expect(view.getByText('Remove this client')).toBeTruthy();
    expect(view.getByText('Remove Jordan from Program chat? They lose access to this cohort.')).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();
    http[ROSTER_URL] = roster(PACKAGE_ROSTER.filter((m) => m.user_id !== JORDAN));
    await press(view, 'space-access-remove-confirm-confirm');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete.mock.calls[0][0]).toBe(`/community/cohorts/${SPACE}/members/${JORDAN}`);
    await waitFor(() => expect(view.queryByTestId(`space-access-member-${JORDAN}`)).toBeNull());
    expect(view.getByText('2 members')).toBeTruthy();
  });

  it('A5: Cancel on the confirm removes no one', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    await press(view, 'space-access-remove-confirm-cancel');
    expect(mockDelete).not.toHaveBeenCalled();
    expect(view.getByTestId(`space-access-member-${JORDAN}`)).toBeTruthy();
  });

  it('A5: a refused remove says why (the shared community words) and the row comes back', async () => {
    serve();
    // A 404 (the person is no longer in the space): the shared words carry no per-call reference.
    const err = axiosErr(404);
    mockDelete.mockReset().mockRejectedValue(err);
    const view = await openAccess();
    await loaded(view);
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    await press(view, 'space-access-remove-confirm-confirm');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    const words = describeCommunityFailure(err, 'moderate');
    expect(Alert.alert).toHaveBeenCalledWith(words.title, words.message);
    await waitFor(() => expect(view.getByTestId(`space-access-member-${JORDAN}`)).toBeTruthy());
  });

  it('A6: a person the rule lets in with no membership row has no menu (the server has nothing to remove)', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect(view.getByTestId(`space-access-member-${AVERY}`)).toBeTruthy();
    expect(view.queryByTestId(`space-access-options-${AVERY}`)).toBeNull();
    expect(view.getByTestId(`space-access-options-${RILEY}`)).toBeTruthy();
  });
});

describe('A7: KT-2', () => {
  it('KT-2: a client I block from another screen leaves Who has access at once, with no new roster read', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect(view.getByText('3 members')).toBeTruthy();
    const before = reads(ROSTER_URL);
    try {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: JORDAN, displayName: 'Jordan', blockedAt: '2026-12-01T00:00:00Z' }] }); });
      expect(view.queryByTestId(`space-access-member-${JORDAN}`)).toBeNull();
      expect(view.queryByText('Jordan')).toBeNull();
      expect(view.getByText('2 members')).toBeTruthy();
      expect(reads(ROSTER_URL)).toBe(before);
    } finally {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [] }); });
    }
  });
});

describe('A8: loading and a failed read', () => {
  it('A8: loading is the still skeleton, "Loading your community", busy', async () => {
    serve({ [ROSTER_URL]: PENDING });
    const view = await openAccess();
    const loading = view.getByTestId('space-access-loading');
    expect(loading.props.accessibilityLabel).toBe('Loading your community');
    expect(loading.props.accessibilityState).toEqual({ busy: true });
    expect(view.queryByTestId('space-access-change')).toBeNull();
  });

  it('A8: a failed read says the s03 words; Try again reads again and shows the page', async () => {
    serve({ [ROSTER_URL]: axiosErr(503) });
    const view = await openAccess();
    await waitFor(() => expect(view.getByTestId('space-access-error')).toBeTruthy());
    expect(view.getByText('Your community did not load. Check your connection, then try again.')).toBeTruthy();
    expect(view.queryByTestId('space-access-change')).toBeNull();
    http[ROSTER_URL] = roster(PACKAGE_ROSTER);
    await press(view, 'space-access-retry');
    await loaded(view);
    expect(view.getByText('3 members')).toBeTruthy();
  });
});
