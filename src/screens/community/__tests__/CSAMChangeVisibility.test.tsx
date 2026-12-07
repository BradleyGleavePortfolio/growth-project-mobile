/**
 * COACH-SPACE-ACCESS-M V1 to V8: Change visibility (steps 2 and 3 of New space opened for one space with its current
 * choice, C6CHAT-S-V2 v2 and v3, edit-mode titles by #203-E15) and the two parts this row adds to New space itself:
 * "You can change this later." under step 2 (v2) and the total line on Pick packages (v3, its number from
 * COMMUNITY-PACKAGE-REACH-BE). The real coach Community stack with every switch on ([R27]); the save goes through
 * the real coachCommunityApi, so each case reads the exact PATCH body the server gets. KT-9 (FIX-CSAM-1): the total
 * line's read is served here exactly as that row's CONTRACT (b#1277) gives it: GET
 * /community/workspaces/:workspaceId/package-reach?package_ids=<id>,<id>, 200 { client_count }, 400
 * community.cohort.invalid_packages in the house error shape.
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
      default: () => require('react').createElement(require('react-native').Text, null, label),
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const { describeCommunityFailure } = require('../../../api/communityErrors');
const { coachCommunityApi, CoachCommunityApiError } = require('../../../api/coachCommunityApi');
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
/** COMMUNITY-PACKAGE-REACH-BE CONTRACT (b#1277): the coach's own workspace (the one /community/me names) in the path. */
const REACH_URL = `/community/workspaces/${WS}/package-reach`;
/** That CONTRACT's 400 when any id is not one of the coach's live packages (the house error envelope). */
const invalidPackages = () => Object.assign(new Error('HTTP 400'), { isAxiosError: true, response: { status: 400, data: {
  statusCode: 400, code: 'community.cohort.invalid_packages', message: 'Pick packages you sell.', error: 'bad_request',
  timestamp: '2026-12-03T00:00:00.000Z', path: REACH_URL, request_id: 'req-1' } } });
const reachCalls = () => mockGet.mock.calls.filter(([u]) => u === REACH_URL).map(([, config]) => (config as { params?: Record<string, unknown> })?.params);
const patched = () => mockPost.mock.calls.filter(([u]) => u === COHORT_URL).map(([, body]) => body);
const saved = (visibility: string, packageIds: string[] = []) => ({ data: { cohort: { ...cohort(visibility, packageIds), feature_flag_state: undefined } } });

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
async function mount(): Promise<View> {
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
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const disabled = (view: View, id: string) => view.getByTestId(id).props.accessibilityState?.disabled === true;
const title = (view: View) => view.getByTestId('new-space-title');
/** Who has access for SPACE, then Change visibility: step 2 of New space for it. */
async function openChange(): Promise<View> {
  const view = await mount();
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachSpaceAccess', params: { cohortId: SPACE, cohortName: 'Program chat' } }); });
  await waitFor(() => expect(view.getByTestId('space-access-change')).toBeTruthy());
  await press(view, 'space-access-change');
  await waitFor(() => expect(title(view).props.children).toBe('Change visibility'));
  return view;
}
async function toPackages(view: View) {
  await press(view, 'new-space-package');
  await waitFor(() => expect(title(view).props.children).toBe('Included with a package'));
  await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
}
async function openCreateAtPackages(): Promise<View> {
  const view = await mount();
  await press(view, 'coach-home-new-space');
  await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
  await press(view, 'new-space-next');
  await waitFor(() => expect(title(view).props.children).toBe('Visibility'));
  await toPackages(view);
  return view;
}

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset().mockImplementation(async (url: string, body: { visibility: string; package_ids?: string[] }) =>
    (url === COHORT_URL ? saved(body.visibility, body.package_ids ?? []) : { data: { cohort: { id: uuid(40), workspace_id: WS, name: 'Food on the go', created_at: '2026-11-27T00:00:00.000Z' } } }));
  mockDelete.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('V1 to V3: step 2 for a space opens on its current choice', () => {
  it('V1: a package space: "Change visibility" with Back and no step counter; the package card is the choice; Save changes is off until the choice moves', async () => {
    serve();
    const view = await openChange();
    expect(title(view).props.accessibilityLabel).toBe('Change visibility');
    expect(view.queryByText('2 of 2', { includeHiddenElements: true })).toBeNull();
    expect(view.getByTestId('new-space-back').props.accessibilityLabel).toBe('Back');
    expect(view.getByTestId('new-space-package').props.accessibilityState).toEqual({ selected: true });
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: false });
    expect(view.getByTestId('new-space-save').props.accessibilityLabel).toBe('Save changes');
    expect(view.queryByTestId('new-space-create')).toBeNull();
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-clients');
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-package').props.accessibilityState).toEqual({ selected: false });
    expect(disabled(view, 'new-space-save')).toBe(false);
  });

  it('V2: Save changes on All my clients sends exactly { visibility: "clients" } once, then the success tick and back on Who has access', async () => {
    serve();
    const view = await openChange();
    await press(view, 'new-space-clients');
    http[COHORT_URL] = cohort('clients');
    await act(async () => {
      fireEvent.press(view.getByTestId('new-space-save'));
      fireEvent.press(view.getByTestId('new-space-save'));
    });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpaceAccess'));
    expect(patched()).toEqual([{ visibility: 'clients' }]);
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(within(view.getByTestId('space-access-choice')).getByText('All my clients')).toBeTruthy());
  });

  it('V3: a space for all my clients opens with All my clients picked and Save changes off', async () => {
    serve({ [COHORT_URL]: cohort('clients') });
    const view = await openChange();
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-package').props.accessibilityState).toEqual({ selected: false });
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-clients');
    expect(disabled(view, 'new-space-save')).toBe(true);
    expect(patched()).toEqual([]);
  });

  it('V3: a members space (hand-picked, from before visibility) shows no choice card and opens with neither picked', async () => {
    serve({ [COHORT_URL]: cohort('members') });
    const view = await mount();
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachSpaceAccess', params: { cohortId: SPACE } }); });
    await waitFor(() => expect(view.getByTestId('space-access-change')).toBeTruthy());
    expect(view.queryByTestId('space-access-choice')).toBeNull();
    await press(view, 'space-access-change');
    await waitFor(() => expect(title(view).props.children).toBe('Change visibility'));
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: false });
    expect(view.getByTestId('new-space-package').props.accessibilityState).toEqual({ selected: false });
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-clients');
    await press(view, 'new-space-save');
    await waitFor(() => expect(patched()).toEqual([{ visibility: 'clients' }]));
  });
});

describe('V4 and V5: step 3 for a space', () => {
  it('V4: the linked packages are picked; Save changes is off until the picks move, then sends { visibility: "package", package_ids } in list order', async () => {
    serve();
    const view = await openChange();
    await toPackages(view);
    expect(view.getByTestId('new-space-pkg-pkg-spring').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-pkg-pkg-checkin').props.accessibilityState).toEqual({ checked: false });
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(disabled(view, 'new-space-save')).toBe(false);
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-pkg-pkg-checkin');
    await press(view, 'new-space-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpaceAccess'));
    expect(patched()).toEqual([{ visibility: 'package', package_ids: ['pkg-spring', 'pkg-checkin'] }]);
  });

  it('V4: a space for all my clients moved to a package: nothing picked, Save off, then on with one pick', async () => {
    serve({ [COHORT_URL]: cohort('clients') });
    const view = await openChange();
    await toPackages(view);
    expect(view.getByTestId('new-space-pkg-pkg-spring').props.accessibilityState).toEqual({ checked: false });
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-save');
    await waitFor(() => expect(patched()).toEqual([{ visibility: 'package', package_ids: ['pkg-strength'] }]));
  });

  it('V5: a linked package that is no longer live is not offered and does not count as a change; any save leaves it out (the server takes live packages only)', async () => {
    serve({ [COHORT_URL]: cohort('package', ['pkg-spring', 'pkg-gone']) });
    const view = await openChange();
    await toPackages(view);
    expect(view.queryByTestId('new-space-pkg-pkg-gone')).toBeNull();
    expect(disabled(view, 'new-space-save')).toBe(true);
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-save');
    await waitFor(() => expect(patched()).toEqual([{ visibility: 'package', package_ids: ['pkg-spring', 'pkg-strength'] }]));
  });

  it('V5: Back on step 3 returns to step 2 with the picks kept; Back on step 2 leaves to Who has access; nothing is sent', async () => {
    serve();
    const view = await openChange();
    await toPackages(view);
    await press(view, 'new-space-pkg-pkg-checkin');
    await act(async () => { ref.goBack(); });
    expect(title(view).props.children).toBe('Change visibility');
    await toPackages(view);
    expect(view.getByTestId('new-space-pkg-pkg-checkin').props.accessibilityState).toEqual({ checked: true });
    await press(view, 'new-space-back');
    expect(title(view).props.children).toBe('Change visibility');
    await press(view, 'new-space-back');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpaceAccess'));
    expect(patched()).toEqual([]);
  });
});

describe('V6: a refused save', () => {
  it('V6: says why (the shared community words), keeps the choice and turns Save changes on again', async () => {
    serve();
    // A 404 (the space is gone): the shared words carry no per-call reference.
    const err = axiosErr(404);
    mockPost.mockReset().mockRejectedValue(err);
    const view = await openChange();
    await press(view, 'new-space-clients');
    await press(view, 'new-space-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    const words = describeCommunityFailure(err, 'moderate');
    expect(Alert.alert).toHaveBeenCalledWith(words.title, words.message);
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    await waitFor(() => expect(disabled(view, 'new-space-save')).toBe(false));
  });
});

describe('V7: "You can change this later." under step 2 of a new space', () => {
  it('V7: New space step 2 says it under the options; Change visibility does not', async () => {
    serve();
    const view = await mount();
    await press(view, 'coach-home-new-space');
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view).props.children).toBe('Visibility'));
    expect(view.getByText('You can change this later.')).toBeTruthy();
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachSpaceAccess', params: { cohortId: SPACE } }); });
    await waitFor(() => expect(view.getByTestId('space-access-change')).toBeTruthy());
    await press(view, 'space-access-change');
    await waitFor(() => expect(title(view).props.children).toBe('Change visibility'));
    expect(view.queryByText('You can change this later.')).toBeNull();
  });
});

describe('V9: Change visibility never offers Public on TGP (MERGEUP-CPSM-1, ruling 7467946677 item 3)', () => {
  it('V9: Change visibility step 2 shows its two cards and no Public on TGP card (new-space-public)', async () => {
    serve();
    const view = await openChange();
    expect(view.getByTestId('new-space-package')).toBeTruthy();
    expect(view.getByTestId('new-space-clients')).toBeTruthy();
    expect(view.queryByTestId('new-space-public')).toBeNull();
  });
});

describe('V8: the total line on Pick packages', () => {
  it('V8: no line with nothing picked; with picks, the server\'s count of clients for exactly those packages, read again on each change', async () => {
    serve({ [REACH_URL]: () => {
      const ids = String((mockGet.mock.calls[mockGet.mock.calls.length - 1][1] as { params: { package_ids: string } }).params.package_ids);
      return { client_count: ids === 'pkg-spring' ? 24 : 36 };
    } });
    const view = await openCreateAtPackages();
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(reachCalls()).toEqual([]);
    await press(view, 'new-space-pkg-pkg-spring');
    await waitFor(() => expect(view.getByText('24 clients get access now. Access ends when their package ends.')).toBeTruthy());
    await press(view, 'new-space-pkg-pkg-checkin');
    await waitFor(() => expect(view.getByText('36 clients get access now. Access ends when their package ends.')).toBeTruthy());
    expect(reachCalls()).toEqual([{ package_ids: 'pkg-spring' }, { package_ids: 'pkg-checkin,pkg-spring' }]);
    expect(view.getByTestId('new-space-reach').props.accessibilityLiveRegion).toBe('polite');
    await press(view, 'new-space-pkg-pkg-checkin');
    await press(view, 'new-space-pkg-pkg-spring');
    expect(view.queryByTestId('new-space-reach')).toBeNull();
  });

  it('V8: one client reads "1 client gets access now."; a failed count shows no line and Create stays on', async () => {
    serve({ [REACH_URL]: { client_count: 1 } });
    const view = await openCreateAtPackages();
    await press(view, 'new-space-pkg-pkg-strength');
    await waitFor(() => expect(view.getByText('1 client gets access now. Access ends when their package ends.')).toBeTruthy());
    http[REACH_URL] = axiosErr(503);
    await press(view, 'new-space-pkg-pkg-spring');
    await waitFor(() => expect(view.queryByTestId('new-space-reach')).toBeNull());
    expect(disabled(view, 'new-space-create')).toBe(false);
  });

  it('V8: a count read again that fails takes the line away, never an old number', async () => {
    serve({ [REACH_URL]: { client_count: 1 } });
    const view = await openCreateAtPackages();
    await press(view, 'new-space-pkg-pkg-strength');
    await waitFor(() => expect(view.getByText('1 client gets access now. Access ends when their package ends.')).toBeTruthy());
    http[REACH_URL] = axiosErr(503);
    // Half a minute on: Strength's count is old (usePackageReach's staleTime), so going back to it reads it again.
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
    try {
      await press(view, 'new-space-pkg-pkg-spring');
      await waitFor(() => expect(view.queryByTestId('new-space-reach')).toBeNull());
      await press(view, 'new-space-pkg-pkg-spring');
      await waitFor(() => expect(reachCalls()).toEqual([{ package_ids: 'pkg-strength' }, { package_ids: 'pkg-spring,pkg-strength' }, { package_ids: 'pkg-strength' }]));
      await waitFor(() => expect(view.queryByTestId('new-space-reach')).toBeNull());
      expect(view.queryByText('1 client gets access now. Access ends when their package ends.')).toBeNull();
    } finally {
      clock.mockRestore();
    }
  });

  it('V8: Change visibility shows the line for the space\'s current packages at once', async () => {
    serve({ [REACH_URL]: { client_count: 24 } });
    const view = await openChange();
    await toPackages(view);
    await waitFor(() => expect(view.getByText('24 clients get access now. Access ends when their package ends.')).toBeTruthy());
    expect(reachCalls()).toEqual([{ package_ids: 'pkg-spring' }]);
  });
});

describe('KT-9: the total line reads COMMUNITY-PACKAGE-REACH-BE as its CONTRACT gives it (b#1277)', () => {
  it('KT-9: getPackageReach asks GET /community/workspaces/<workspace>/package-reach with package_ids comma-joined and returns client_count', async () => {
    mockGet.mockResolvedValueOnce({ data: { client_count: 7 }, headers: {} });
    await expect(coachCommunityApi.getPackageReach(WS, ['pkg-strength', 'pkg-spring'])).resolves.toBe(7);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith(REACH_URL, { params: { package_ids: 'pkg-strength,pkg-spring' } });
  });

  it('KT-9: getPackageReach takes the old { count } reply as a failed read (contract), never a number', async () => {
    mockGet.mockResolvedValueOnce({ data: { count: 7 }, headers: {} });
    const read = coachCommunityApi.getPackageReach(WS, ['pkg-spring']);
    await expect(read).rejects.toBeInstanceOf(CoachCommunityApiError);
    await expect(read).rejects.toMatchObject({ kind: 'contract' });
  });

  it('KT-9: on Pick packages the read goes to the coach\'s workspace from /community/me (no new read of it) and the line shows client_count', async () => {
    serve({ [REACH_URL]: { client_count: 12 } });
    const paths = () => [...new Set(mockGet.mock.calls.map(([u]) => String(u).split('?')[0]))];
    const view = await openCreateAtPackages();
    const before = paths();
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-pkg-pkg-spring');
    await waitFor(() => expect(view.getByText('12 clients get access now. Access ends when their package ends.')).toBeTruthy());
    expect(reachCalls()).toEqual([{ package_ids: 'pkg-strength' }, { package_ids: 'pkg-spring,pkg-strength' }]);
    // The picks add the reach read and nothing else; /community/me is read once in all, by Spaces Home.
    expect(paths().filter((u) => !before.includes(u))).toEqual([REACH_URL]);
    expect(mockGet.mock.calls.filter(([u]) => u === '/community/me')).toHaveLength(1);
  });

  it('KT-9: a reply in the old { count } shape is a failed read: no line, Create stays on', async () => {
    serve({ [REACH_URL]: { count: 24 } });
    const view = await openCreateAtPackages();
    await press(view, 'new-space-pkg-pkg-spring');
    await waitFor(() => expect(reachCalls()).toEqual([{ package_ids: 'pkg-spring' }]));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(view.queryByText(/clients? gets? access now/)).toBeNull();
    expect(disabled(view, 'new-space-create')).toBe(false);
  });

  it('KT-9: a 400 community.cohort.invalid_packages hides the line, never an old number; Create stays on', async () => {
    serve({ [REACH_URL]: { client_count: 1 } });
    const view = await openCreateAtPackages();
    await press(view, 'new-space-pkg-pkg-strength');
    await waitFor(() => expect(view.getByText('1 client gets access now. Access ends when their package ends.')).toBeTruthy());
    http[REACH_URL] = invalidPackages();
    await press(view, 'new-space-pkg-pkg-spring');
    await waitFor(() => expect(reachCalls()).toEqual([{ package_ids: 'pkg-strength' }, { package_ids: 'pkg-spring,pkg-strength' }]));
    await waitFor(() => expect(view.queryByTestId('new-space-reach')).toBeNull());
    expect(view.queryByText('1 client gets access now. Access ends when their package ends.')).toBeNull();
    expect(disabled(view, 'new-space-create')).toBe(false);
  });
});

describe('LS-CPSM-MU-1 probe (throwaway, never merge)', () => {
  it.each(['package', 'clients', 'members'] as const)('P1 a %s space: Change visibility step 2 shows its two cards, no Public on TGP and no "You can change this later."', async (visibility) => {
    serve({ [COHORT_URL]: cohort(visibility, visibility === 'package' ? ['pkg-spring'] : []) });
    const view = await openChange();
    expect(view.getByTestId('new-space-package')).toBeTruthy();
    expect(view.getByTestId('new-space-clients')).toBeTruthy();
    expect(view.queryByTestId('new-space-public')).toBeNull();
    expect(view.queryByText('Public on TGP')).toBeNull();
    expect(view.queryByText('You can change this later.')).toBeNull();
    expect(view.getByTestId('new-space-save').props.accessibilityLabel).toBe('Save changes');
  });

  it('P2 a refused save tapped again sends again, then one tick and one leave to Who has access', async () => {
    serve();
    mockPost.mockReset()
      .mockRejectedValueOnce(axiosErr(500))
      .mockImplementation(async (_url: string, body: { visibility: string; package_ids?: string[] }) => saved(body.visibility, body.package_ids ?? []));
    const view = await openChange();
    await press(view, 'new-space-clients');
    await press(view, 'new-space-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
    await waitFor(() => expect(disabled(view, 'new-space-save')).toBe(false));
    http[COHORT_URL] = cohort('clients');
    await press(view, 'new-space-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpaceAccess'));
    expect(patched()).toEqual([{ visibility: 'clients' }, { visibility: 'clients' }]);
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });

  it('P3 a members space moved to a package from step 3 sends a package save, and Back on step 3 then step 2 leaves with nothing sent', async () => {
    serve({ [COHORT_URL]: cohort('members') });
    const view = await openChange();
    await toPackages(view);
    expect(view.queryByText('2 of 2', { includeHiddenElements: true })).toBeNull();
    await act(async () => { ref.goBack(); });
    expect(title(view).props.children).toBe('Change visibility');
    expect(view.queryByTestId('new-space-public')).toBeNull();
    await toPackages(view);
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-save');
    await waitFor(() => expect(patched()).toEqual([{ visibility: 'package', package_ids: ['pkg-strength'] }]));
  });
});
