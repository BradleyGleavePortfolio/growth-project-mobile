/**
 * COACH-NEW-SPACE-M (goal pictures coach_5 and coach_6; #ALM-E202 "goal pics approved"): New space with sections, drawn by
 * the real coach Community stack with every switch on ([R27]); the server is mocked at its CONTRACTs: GET /community/cohorts
 * rows carry parent_id, sort_order and package_ids, the create body takes parent_id, and the total line is client_count of
 * GET /community/workspaces/:workspaceId/package-reach. The create goes through the real useCreateCohort and
 * coachCommunityApi.createCohort, so each case reads the exact POST body the server gets.
 *
 * From mobile#1053 (da87a829), with "pick, then Next" on step 2: S1 to S7 (Section, Inside, the exact bodies), S8 and S9
 * (FIX-CSLM-1), P1 to P7 (FIX-CSLM-2, a package section's packages come ticked), P8 and P9 (the line never says another choice's number), LO-1053R3 and X1 to X3 (FIX-CSLM-3, the
 * ticks stay in their section). From its two reviewers' branches: LS-1053R4 and LO-1053R4 (FIX-CSLM-4, the one frame between
 * the new list and the clear). From mobile#1058 (35a7d569): L1 and L2, `kind` and `levels` from Edit layout. C1 to C7 are
 * this page's own look and round choices. The Home's own rows of #1053 are COACH-COMMUNITY-HOME-M's.
 *
 * Stubbed as in D10CCoachHome.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names, ids and counts are made up.
 */
import React from 'react';
import { Alert, Platform, ScrollView, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, defaultScheduler, notifyManager } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockPost(...a),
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
jest.mock('react-native-safe-area-context', () => ({
  ...require('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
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
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
// LO-1053R4 B1: each Create the screen commits, as a tap would reach it. React Native's Pressable takes a new onPress
// at commit (react-native/Libraries/Pressability/usePressability.js: pressability.configure in useInsertionEffect), so
// this records it at the same moment; the real button still draws. Off unless a test sets mockCreateCommit.
let mockCreateCommit: (c: { disabled: boolean; onPress: () => void }) => void = () => undefined;
jest.mock('../../../components/HapticPressable', () => {
  const R = jest.requireActual('react');
  const actual = jest.requireActual('../../../components/HapticPressable');
  function HapticPressable(p: { testID?: string; disabled?: boolean; onPress: () => void }) {
    R.useInsertionEffect(() => {
      if (p.testID === 'new-space-create') mockCreateCommit({ disabled: Boolean(p.disabled), onPress: p.onPress });
    });
    return R.createElement(actual.default, p);
  }
  return { ...actual, __esModule: true, default: HapticPressable };
});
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
    if (modulePath.endsWith('/CoachSpacesHomeScreen') || modulePath.endsWith('/CoachNewSpaceScreen')) continue;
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
const { coachCommunityKeys } = require('../../../hooks/useCoachCommunity');
const { forestPop: fp } = require('../../../theme/tokens');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const space = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0,
  parent_id: null, sort_order: 0, ...extra,
});
// k01's layers, listed by the server in an order that is not the tree's (siblings follow sort_order), plus a clients
// section (20), a second-level section's own section (21, level 3: nothing more can go inside it).
const LAYERS = [
  space(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), member_count: 212 }),
  space(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  space(11, 'Announcements', { kind: 'announcement', is_default: true }),
  space(12, 'Everyone', { sort_order: 1 }),
  space(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 2 }),
  space(14, 'Program chat', { visibility: 'package', parent_id: uuid(13) }),
  space(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  space(16, 'Week 3', { visibility: 'package', parent_id: uuid(15) }),
  space(21, 'Deep', { kind: 'section', visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  space(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 3 }),
  space(20, 'Coaching corner', { kind: 'section', visibility: 'clients', sort_order: 4 }),
];
const pkg = (id: string, name: string) => ({
  id, name, status: 'active', archived_at: null, published_at: '2026-10-01T00:00:00.000Z', amount_cents: 9900, currency: 'usd',
  billing_interval: 'month', billing_interval_count: 1, subscriber_count: 24, monthly_revenue_cents: 237600,
});
const PACKAGES = [pkg('pkg-spring', 'Spring 8-week plan'), pkg('pkg-strength', 'Strength 1:1')];
const axiosErr = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
let http: Record<string, unknown> = {};
function serve(cohorts: unknown[] = LAYERS) {
  http = { '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts },
    '/v1/coach/packages': { packages: PACKAGES } };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    return { data: http[key], headers: {} };
  });
}
const created = (name: string) => ({ data: { cohort: { id: uuid(40), workspace_id: WS, name, created_at: '2026-12-01T00:00:00.000Z' } } });

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
async function openHome(): Promise<View> {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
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
async function openNewSpace(): Promise<View> {
  const view = await openHome();
  await act(async () => { fireEvent.press(view.getByTestId('coach-home-new-space')); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
  return view;
}
/** The page's clock stands still but for the taps: each comes a second after the page was drawn, as a person's does. (The button at
 * the foot waits 400 ms from the first drawing of a step, mobile#1316; CSLLayers has the cases of that wait.) */
let clock = 0;
const drawn = () => new Promise<void>((resolve) => { requestAnimationFrame(() => setTimeout(resolve, 0)); });
const press = (view: View, id: string) => act(async () => { await drawn(); clock += 1000; fireEvent.press(view.getByTestId(id)); });
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const sign = (scope: Parameters<typeof within>[0], name: string) => within(scope).queryByTestId(`glyph-${name}`, { includeHiddenElements: true });
const title = (view: View) => view.getByTestId('new-space-title').props.children;
/** Step 2's package or public choice, then Next. */
async function choose(view: View, what: 'package' | 'public') {
  await press(view, `new-space-${what}`);
  await press(view, 'new-space-next');
}
async function pickInside(view: View, n: number | 'top') {
  await press(view, 'new-space-inside');
  await waitFor(() => expect(view.getByTestId('new-space-inside-sheet')).toBeTruthy());
  await press(view, n === 'top' ? 'new-space-inside-top' : `new-space-inside-${uuid(n)}`);
  await waitFor(() => expect(view.queryByTestId('new-space-inside-sheet')).toBeNull());
}
const postBody = () => {
  expect(mockPost).toHaveBeenCalledTimes(1);
  return mockPost.mock.calls[0][1];
};

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset().mockImplementation(async (_url: string, body: { name: string }) => created(body.name));
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => jest.restoreAllMocks());

describe('New space (v1, v2): Section, Inside and the smart default', () => {
  it('S1: v1 offers a third kind, Section, with its line; it is one of the radio group', async () => {
    serve();
    const view = await openNewSpace();
    const section = view.getByTestId('new-space-kind-section');
    expect(section.props.accessibilityLabel).toBe('Section, A space that holds spaces. It has no chat of its own.');
    expect(section.props.accessibilityState).toEqual({ checked: false });
    expect(section.props.accessibilityRole).toBe('radio');
    expect(sign(section, 'layers')).toBeTruthy();
    await press(view, 'new-space-kind-section');
    expect(view.getByTestId('new-space-kind-section').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: false });
  });

  it('S2: INSIDE shows Top level with a folder and a chevron, and the depth line under it', async () => {
    serve();
    const view = await openNewSpace();
    expect(view.getByText('Inside')).toBeTruthy();
    const inside = view.getByTestId('new-space-inside');
    expect(inside.props.accessibilityRole).toBe('button');
    expect(inside.props.accessibilityLabel).toBe('Inside, Top level');
    expect(within(inside).getByText('Top level')).toBeTruthy();
    expect(sign(inside, 'folder')).toBeTruthy();
    expect(sign(inside, 'right')).toBeTruthy();
    expect(view.getByText('Spaces can sit up to 3 levels deep.')).toBeTruthy();
  });

  it('S3: the picker (l3 look) lists Top level and the sections a space can sit in, indented; a pick closes it', async () => {
    serve();
    const view = await openNewSpace();
    await press(view, 'new-space-inside');
    const sheet = await waitFor(() => view.getByTestId('new-space-inside-sheet'));
    expect(within(sheet).getByText('Put it inside')).toBeTruthy();
    const options = within(sheet).getAllByTestId(/^new-space-inside-(top|\d)/).map((n) => n.props.testID);
    expect(options).toEqual(['new-space-inside-top', ...[13, 15, 18, 20].map((n) => `new-space-inside-${uuid(n)}`)]);
    expect(view.getByTestId('new-space-inside-top').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId(`new-space-inside-${uuid(15)}`).props.accessibilityRole).toBe('radio');
    expect(flat(view.getByTestId(`new-space-inside-${uuid(15)}`)).paddingLeft).toBeGreaterThan(flat(view.getByTestId(`new-space-inside-${uuid(13)}`)).paddingLeft as number);
    await press(view, `new-space-inside-${uuid(15)}`);
    await waitFor(() => expect(view.queryByTestId('new-space-inside-sheet')).toBeNull());
    expect(mockHaptics.selection).toHaveBeenCalled();
    expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe('Inside, Weekly check-ins');
    await press(view, 'new-space-inside');
    await waitFor(() => expect(view.getByTestId(`new-space-inside-${uuid(15)}`).props.accessibilityState).toEqual({ checked: true }));
  });

  it.each([
    ['a chat space at the top level', 'chat', 'top', { visibility: 'clients' }],
    ['a chat space inside a section', 'chat', 20, { visibility: 'clients', parent_id: uuid(20) }],
    ['a section at the top level', 'section', 'top', { visibility: 'clients' }],
    ['a section inside a section', 'section', 20, { visibility: 'clients', parent_id: uuid(20) }],
    ['an announcement space inside a second-level section', 'announcement', 15, { visibility: 'package', package_ids: ['pkg-spring'], parent_id: uuid(15) }],
  ])('S4 the exact body: %s', async (_case, kind, inside, rest) => {
    serve();
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, `new-space-kind-${kind}`);
    if (inside !== 'top') await pickInside(view, inside as number);
    await press(view, 'new-space-next');
    if ((rest as { visibility: string }).visibility === 'package') {
      await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
      await press(view, 'new-space-pkg-pkg-spring');
    } else {
      await waitFor(() => expect(title(view)).toBe('Visibility'));
    }
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind, ...rest });
  });

  it('S5: inside a package section, step 2 starts on its visibility (the package pick); Back offers All my clients', async () => {
    serve();
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-clients');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'clients', parent_id: uuid(13) });
  });

  it.each(['community.layout.invalid_parent', 'community.layout.too_deep'])(
    'S6: a layout refusal (%s) says the layout changed and keeps every entry',
    async (code) => {
      serve();
      mockPost.mockReset().mockRejectedValue(axiosErr(400, { error: 'Bad Request', code }));
      const view = await openNewSpace();
      await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
      await pickInside(view, 20);
      await press(view, 'new-space-next');
      await press(view, 'new-space-create');
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe('This changed while you were looking at it. Refresh, then try again.');
      expect(title(view)).toBe('Visibility');
      await press(view, 'new-space-back');
      expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe('Inside, Coaching corner');
    },
  );

  it('S7: the provisional row lands inside its section on the Home at once', async () => {
    serve();
    mockPost.mockReset().mockImplementation(() => new Promise(() => undefined));
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, 20);
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    const cached = qc.getQueryData<{ id: string; parent_id?: string | null }[]>(coachCommunityKeys.cohorts()) ?? [];
    expect(cached.find((c) => c.id === 'optimistic:Food on the go')).toEqual(expect.objectContaining({ parent_id: uuid(20), kind: 'chat', visibility: 'clients' }));
  });

  it('S8 (FIX-CSLM-1, LS C1): the picker draws Top level and the top-level sections level, a second-level section one step (18 pt) in, as l3', async () => {
    serve();
    const view = await openNewSpace();
    await press(view, 'new-space-inside');
    await waitFor(() => expect(view.getByTestId('new-space-inside-sheet')).toBeTruthy());
    const left = (id: string) => flat(view.getByTestId(`new-space-inside-${id}`)).paddingLeft;
    expect([left('top'), ...[13, 18, 20].map((n) => left(uuid(n))), left(uuid(15))]).toEqual([0, 0, 0, 0, 18]);
  });

  it('S9 (FIX-CSLM-1, LO N1 / LS C2): inside a second-level section Section is not offered (it could hold nothing); a picked Section falls back to Chat space', async () => {
    serve();
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-kind-section');
    await pickInside(view, 15);
    expect(view.queryByTestId('new-space-kind-section')).toBeNull();
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-kind-announcement').props.accessibilityState).toEqual({ checked: false });
    // A top-level section can still hold a section.
    await pickInside(view, 13);
    expect(view.getByTestId('new-space-kind-section').props.accessibilityState).toEqual({ checked: false });
    await pickInside(view, 15);
    await press(view, 'new-space-next');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
    await press(view, 'new-space-pkg-pkg-spring');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring'], parent_id: uuid(15) });
  });
});

describe('FIX-CSLM-2: inside a package section the package pick comes ticked, and the panel counts', () => {
  const REACH = `/community/workspaces/${WS}/package-reach`;
  const PKGS3 = [...PACKAGES, pkg('pkg-checkin', 'Check-in coaching')];
  const SPRING = uuid(13);
  const WEEKLY = uuid(15);
  const PANEL = (n: number) => `${n} ${n === 1 ? 'client gets' : 'clients get'} access now. Access ends when their package ends.`;
  const net = jest.requireMock('@react-native-community/netinfo') as { __setState: (next: { isConnected: boolean }) => void };
  /** LAYERS with package_ids on the rows named (a key left out of `ids` keeps the row without the field). */
  const withIds = (ids: Record<string, unknown>) =>
    LAYERS.map((r) => (r.id in ids ? { ...r, package_ids: ids[r.id] } : r));
  /** The server: the coach's list with these rows, three live packages, and the reach count from `answer`. */
  function serveTicks(rows: unknown[], answer: (ids: string) => Promise<unknown> = async () => { throw axiosErr(404); }) {
    serve(rows);
    http['/v1/coach/packages'] = { packages: PKGS3 };
    const base = mockGet.getMockImplementation() as (url: string, config?: unknown) => Promise<unknown>;
    mockGet.mockImplementation(async (url: string, config?: { params?: { package_ids?: string } }) =>
      (url === REACH ? { data: await answer(config?.params?.package_ids ?? ''), headers: {} } : base(url, config)));
  }
  const reachReads = () => mockGet.mock.calls.filter(([url]) => url === REACH).map(([, c]) => (c as { params: { package_ids: string } }).params.package_ids);
  const ticked = (view: View) => ['pkg-spring', 'pkg-strength', 'pkg-checkin']
    .filter((id) => (view.getByTestId(`new-space-pkg-${id}`).props.accessibilityState as { checked: boolean }).checked);
  async function toPicks(view: View, inside: number) {
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, inside);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
  }
  afterEach(async () => { await act(async () => net.__setState({ isConnected: true })); });

  it("P1: Next opens the package pick with that section's packages ticked (package_ids on its list row); Create sends them", async () => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin', 'pkg-gone'] }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    // pkg-gone is not one of his live packages: it is neither drawn nor sent.
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    expect(view.queryByTestId('new-space-pkg-pkg-gone')).toBeNull();
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring', 'pkg-checkin'], parent_id: SPRING,
    });
  });

  it.each([
    ['null (not his to see)', null],
    ['[] (a section with no packages)', []],
    ['absent (a server before COACH-LIST-PACKAGE-IDS-BE)', undefined],
    ['a string, not a list', 'pkg-spring'],
    ['a list that is not of ids', [1, 2]],
  ])('P2: package_ids %s: the list still holds every row, and the package pick opens with none ticked', async (_case, value) => {
    serveTicks(value === undefined ? LAYERS : withIds({ [SPRING]: value }));
    const view = await openHome();
    await waitFor(() => expect((qc.getQueryData<{ id: string }[]>(coachCommunityKeys.cohorts()) ?? []).map((c) => c.id)).toEqual(LAYERS.map((c) => c.id)));
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-new-space')); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    await toPicks(view, 13);
    expect(ticked(view)).toEqual([]);
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(reachReads()).toEqual([]);
    await press(view, 'new-space-create');
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("P3: the panel reads client_count (b#1277) for exactly the ticked packages, in the drawn words, a live region; a new pick reads again; none ticked, no panel", async () => {
    const counts: Record<string, number> = { 'pkg-checkin,pkg-spring': 36, 'pkg-spring': 1 };
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async (ids) => ({ client_count: counts[ids] }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    await waitFor(() => expect(view.getByTestId('new-space-reach')).toBeTruthy());
    expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy();
    expect(view.getByTestId('new-space-reach').props.accessibilityLiveRegion).toBe('polite');
    expect(mockGet).toHaveBeenCalledWith(REACH, { params: { package_ids: 'pkg-checkin,pkg-spring' } });
    await press(view, 'new-space-pkg-pkg-checkin');
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(1))).toBeTruthy());
    expect(view.queryByText(PANEL(36))).toBeNull();
    await press(view, 'new-space-pkg-pkg-spring');
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(reachReads()).toEqual(['pkg-checkin,pkg-spring', 'pkg-spring']);
    // KT-13: a count is never saved to the phone, so a later offline open cannot show an old number.
    const kept = qc.getQueryCache().findAll({ queryKey: [...coachCommunityKeys.all, 'reach'] });
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.map((q) => q.meta?.persist)).toEqual(kept.map(() => false));
  });

  it.each([
    ['a server failure (500)', () => axiosErr(500)],
    ['a refused set (400 community.cohort.invalid_packages)', () => axiosErr(400, { error: 'bad_request', code: 'community.cohort.invalid_packages' })],
    ['a reply of another shape', null],
  ])('P4: a failed count (%s) keeps the pick usable and shows no number', async (_case, fail) => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async () => {
      if (fail) throw fail();
      return { count: 36 };
    });
    const view = await openNewSpace();
    await toPicks(view, 13);
    await waitFor(() => expect(reachReads()).toEqual(['pkg-checkin,pkg-spring']));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(view.queryByText(/get access now/)).toBeNull();
    await press(view, 'new-space-pkg-pkg-strength');
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-strength', 'pkg-checkin']);
    expect(view.queryByText(/get access now/)).toBeNull();
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring', 'pkg-strength', 'pkg-checkin'], parent_id: SPRING,
    });
  });

  it('P5: offline, the count cannot be read: the pick stays usable with no number; back online it reads again and shows it', async () => {
    let online = true;
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async () => {
      if (!online) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
      return { client_count: 36 };
    });
    const view = await openNewSpace();
    online = false;
    await act(async () => net.__setState({ isConnected: false }));
    await toPicks(view, 13);
    await waitFor(() => expect(reachReads().length).toBe(1));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByText(/get access now/)).toBeNull();
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(ticked(view)).toEqual(['pkg-spring']);
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(view.queryByText(/get access now/)).toBeNull();
    online = true;
    await act(async () => net.__setState({ isConnected: true }));
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy());
  });

  it("P6: the ticks follow the section: Back and Next keep the coach's own changes; another package section brings its own packages", async () => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring'], [WEEKLY]: ['pkg-strength'] }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring']);
    await press(view, 'new-space-pkg-pkg-spring');
    await press(view, 'new-space-pkg-pkg-checkin');
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    expect(ticked(view)).toEqual(['pkg-checkin']);
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await pickInside(view, 15);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    expect(ticked(view)).toEqual(['pkg-strength']);
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'], parent_id: WEEKLY,
    });
  });

  it('P7: at the top level nothing comes ticked; picks made there still give the panel', async () => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async (ids) => ({ client_count: ids === 'pkg-strength' ? 31 : 0 }));
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await choose(view, 'package');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
    expect(ticked(view)).toEqual([]);
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    await press(view, 'new-space-pkg-pkg-strength');
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(31))).toBeTruthy());
  });

  // COACH-NEW-SPACE-M (review of mobile#1305, C2): the line speaks of the packages picked now, so until their own count is
  // there it says nothing: not the last choice's number, on a slow answer or on the first read after a lost connection.
  it('P8: until the count of the picked packages is there the page shows no number, never the last choice\'s', async () => {
    let say: (v: unknown) => void = () => undefined;
    serveTicks(withIds({ [SPRING]: ['pkg-spring'] }), (ids) => (ids === 'pkg-spring' ? Promise.resolve({ client_count: 24 }) : new Promise((resolve) => { say = resolve; })));
    const view = await openNewSpace();
    await toPicks(view, 13);
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(24))).toBeTruthy());
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    expect(view.queryByText(/get access now/)).toBeNull();
    await act(async () => { say({ client_count: 36 }); });
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy());
  });

  it('P9: the connection is lost, the coach picks other packages, and it comes back: no number until theirs is read', async () => {
    let answer: (ids: string) => Promise<unknown> = async () => ({ client_count: 24 });
    serveTicks(withIds({ [SPRING]: ['pkg-spring'] }), (ids) => answer(ids));
    const view = await openNewSpace();
    await toPicks(view, 13);
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(24))).toBeTruthy());
    answer = async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }); };
    await act(async () => net.__setState({ isConnected: false }));
    await press(view, 'new-space-pkg-pkg-spring');
    await press(view, 'new-space-pkg-pkg-strength');
    await waitFor(() => expect(reachReads()).toContain('pkg-strength'));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(view.queryByText(/get access now/)).toBeNull();
    const reads = reachReads().length;
    let say: (v: unknown) => void = () => undefined;
    answer = () => new Promise((resolve) => { say = resolve; });
    await act(async () => net.__setState({ isConnected: true }));
    await waitFor(() => expect(reachReads().length).toBeGreaterThan(reads));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(view.queryByText(/get access now/)).toBeNull();
    await act(async () => { say({ client_count: 2 }); });
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(2))).toBeTruthy());
  });

  // LO-1053R3 B1: the ticks are the section's (owner #ALM-E59: "inside a package section"), so they stay in it. Visiting a
  // package section's pick and then putting the space at the top level, or in a section that is not a package section,
  // must not carry that section's packages, ticked and counted, into the new place's package pick.
  it.each<[string, number | 'top', string | undefined]>([
    ['the top level', 'top', undefined],
    ['a clients section', 20, uuid(20)],
  ])("LO-1053R3 B1: a package section's ticks stay in it: the package pick at %s opens with none ticked", async (_case, inside, parentId) => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
    await pickInside(view, inside);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await choose(view, 'package');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
    expect(ticked(view)).toEqual([]);
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'],
      ...(parentId ? { parent_id: parentId } : {}),
    });
  });

  // FIX-CSLM-3 (OPERATOR RULING 7426891877: LO B1 = LS C1, and its class): every other way out of a package section once
  // its packages were ticked. The ticks are that section's, so when the space no longer goes inside it (INSIDE moved, the
  // section deleted elsewhere, or no longer a package section) the package pick opens with none ticked, or drops them if
  // it is open, no panel counts them, and Create sends none of them. Each case starts on the pick inside Spring 8-week
  // program with its two packages ticked and counted.
  const SEEDED = withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] });
  const DELETED = SEEDED.filter((r) => r.id !== SPRING);
  const NOT_PACKAGE = SEEDED.map((r) => (r.id === SPRING ? { ...r, visibility: 'clients' } : r));
  /** The list as the server now gives it, read again while New space is open. */
  async function listNow(rows: unknown[]) {
    http['/community/cohorts'] = { cohorts: rows };
    await act(async () => { await qc.refetchQueries({ queryKey: coachCommunityKeys.cohorts() }); });
    // React Query tells the screen on its next tick (notifyManager), so Next after this reads the new list.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  async function toStep2(view: View) {
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
  }
  async function toStep1(view: View) {
    await toStep2(view);
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
  }
  async function nextThenPackage(view: View) {
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await choose(view, 'package');
  }
  it.each<[string, (view: View) => Promise<void>, string | undefined]>([
    ['Back, INSIDE moved to a public section, Next', async (view) => {
      await toStep1(view);
      await pickInside(view, 18);
      await nextThenPackage(view);
    }, uuid(18)],
    ['the section deleted elsewhere while step 1 is open, Next', async (view) => {
      await toStep1(view);
      await listNow(DELETED);
      await waitFor(() => expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe('Inside, Top level'));
      await nextThenPackage(view);
    }, undefined],
    ['the section deleted elsewhere while step 2 is open', async (view) => {
      await toStep2(view);
      await listNow(DELETED);
      await choose(view, 'package');
    }, undefined],
    ['the section deleted elsewhere while the pick is open', async () => {
      await listNow(DELETED);
    }, undefined],
    ['the section no longer a package section while step 1 is open, Next', async (view) => {
      await toStep1(view);
      await listNow(NOT_PACKAGE);
      await nextThenPackage(view);
    }, SPRING],
    ['the section no longer a package section while step 2 is open', async (view) => {
      await toStep2(view);
      await listNow(NOT_PACKAGE);
      await choose(view, 'package');
    }, SPRING],
    ['the section no longer a package section while the pick is open', async () => {
      await listNow(NOT_PACKAGE);
    }, SPRING],
  ])('FIX-CSLM-3 X1: out of a package section (%s): the package pick has none of its ticks, and Create sends none of them', async (_case, leave, parentId) => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy());
    await leave(view);
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
    await waitFor(() => expect(ticked(view)).toEqual([]));
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    await press(view, 'new-space-create');
    expect(mockPost).not.toHaveBeenCalled();
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'],
      ...(parentId ? { parent_id: parentId } : {}),
    });
  });

  it("FIX-CSLM-3 X2: a visibility change on step 2 (All my clients, then Create) sends none of the package section's packages", async () => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await toStep2(view);
    await press(view, 'new-space-clients');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'clients', parent_id: SPRING });
  });

  it('FIX-CSLM-3 X3: back inside the same package section after leaving it, Next ticks its packages again', async () => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    await press(view, 'new-space-pkg-pkg-spring');
    expect(ticked(view)).toEqual(['pkg-checkin']);
    await toStep1(view);
    await pickInside(view, 'top');
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring', 'pkg-checkin'], parent_id: SPRING,
    });
  });

  // LS-1053R4 B1 (round 4): on the pick, when the list takes the section away, the screen draws once with the new place
  // (Top level, or the section as it now is) and the section's ticks still in the picks; the clear is an update made in a
  // passive effect, which React draws in a later task. A tap handled between the two (a touch is handled ahead of that
  // task) is answered by the frame in between: there Create must be off, and a package ticked there must be the only tick.
  // Inside one act scope React holds the effect's update exactly so, and the tap lands on the frame in between. React Query
  // tells the screen in the same task here (its own next-tick notice would let any other timer draw first, which made
  // two of these rows depend on timer order in CI lane 47452231567), so nothing can draw between the new list and the tap.
  it.each<[string, unknown[], string, string | undefined]>([
    ['the section deleted elsewhere, a Create tap', DELETED, 'new-space-create', undefined],
    ['the section no longer a package section, a Create tap', NOT_PACKAGE, 'new-space-create', SPRING],
    ['the section deleted elsewhere, a package ticked', DELETED, 'new-space-pkg-pkg-strength', undefined],
    ['the section no longer a package section, a package ticked', NOT_PACKAGE, 'new-space-pkg-pkg-strength', SPRING],
  ])("LS-1053R4 B1: on the pick, %s before the clear is drawn: none of the section's ticks is sent or kept", async (_case, rows, tap, parentId) => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await act(async () => {
      await drawn();
      http['/community/cohorts'] = { cohorts: rows };
      notifyManager.setScheduler((run) => run());
      try {
        // The list is read again; the screen is told as the reply lands and draws the new list at once (a store update).
        await qc.refetchQueries({ queryKey: coachCommunityKeys.cohorts() });
      } finally {
        notifyManager.setScheduler(defaultScheduler);
      }
      clock += 1000;
      await fireEvent.press(view.getByTestId(tap));
    });
    expect(mockPost.mock.calls.map(([, body]) => body)).toEqual([]);
    const only = tap === 'new-space-create' ? [] : ['pkg-strength'];
    await waitFor(() => expect(ticked(view)).toEqual(only));
    if (only.length === 0) await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'],
      ...(parentId ? { parent_id: parentId } : {}),
    });
  });

  // LO-1053R4 B1 (round 4, the one-frame window FIX ROUND 3 lists): on the pick, the new list draws first and the effect
  // clears the ticks after it. The list's render is a sync render, its passive effect runs at the end of that commit, and
  // the effect's clear renders in a later, normal-priority task; a tap that reaches the phone meanwhile is dispatched
  // first (RuntimeScheduler: events at ImmediatePriority). So every Create committed with the new list is one a tap can
  // reach, and none of them may send the section's ticks.
  it.each<[string, unknown[]]>([
    ['deleted elsewhere', DELETED],
    ['no longer a package section', NOT_PACKAGE],
  ])("LO-1053R4 B1: the section %s while the pick is open: no Create a tap can reach once the new list draws sends its ticks", async (_case, rows) => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    const key = coachCommunityKeys.cohorts();
    const before = qc.getQueryData(key);
    const reachable: (() => void)[] = [];
    mockCreateCommit = (c) => { if (qc.getQueryData(key) !== before && !c.disabled) reachable.push(c.onPress); };
    try {
      await listNow(rows);
    } finally {
      mockCreateCommit = () => undefined;
    }
    await waitFor(() => expect(ticked(view)).toEqual([]));
    await act(drawn);
    clock += 1000;
    for (const tap of reachable) await act(async () => { tap(); });
    expect(mockPost.mock.calls.map(([, body]) => body)).toEqual([]);
  });
});

describe('COACH-NEW-SPACE-M: opened from Edit layout (mobile#1058)', () => {
  const insideOptions = (view: View) => view.getAllByTestId(/^new-space-inside-(top|\d)/).map((n) => n.props.testID as string);
  async function openWith(view: View, params?: Record<string, unknown>) {
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityNewSpace', params }); });
    await waitFor(() => expect(view.getByTestId('new-space-inside')).toBeTruthy());
  }

  it("L1: kind 'section' opens the page with Section picked; without it Chat space is", async () => {
    serve();
    const view = await openHome();
    await openWith(view, { kind: 'section' });
    expect(view.getByTestId('new-space-kind-section').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: false });
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Summer program'); });
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Summer program', kind: 'section', visibility: 'clients' });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    await openWith(view);
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: true });
  });

  it('L2: levels: Inside offers only the sections with room in the draft and on the server, and Section goes with the room', async () => {
    serve();
    const view = await openHome();
    // Weekly check-ins is level 2 on the server, 3 in the draft; Coaching corner level 1 on the server, 2 in the draft.
    await openWith(view, { levels: { [uuid(15)]: 3, [uuid(20)]: 2 } });
    await press(view, 'new-space-inside');
    expect(insideOptions(view)).toEqual(['new-space-inside-top', ...[13, 18, 20].map((n) => `new-space-inside-${uuid(n)}`)]);
    await press(view, `new-space-inside-${uuid(20)}`);
    expect(view.queryByTestId('new-space-kind-section')).toBeNull();
    // From the Home (no draft): Weekly check-ins is offered, and Section inside Coaching corner.
    await act(async () => { ref.goBack(); });
    await openWith(view);
    await press(view, 'new-space-inside');
    expect(insideOptions(view)).toEqual(['new-space-inside-top', ...[13, 15, 18, 20].map((n) => `new-space-inside-${uuid(n)}`)]);
    await press(view, `new-space-inside-${uuid(20)}`);
    expect(view.getByTestId('new-space-kind-section')).toBeTruthy();
  });
});

describe('COACH-NEW-SPACE-M: the page as drawn (coach_5, coach_6)', () => {
  const SAGE = '#E0EBE4';
  const PICKED = { backgroundColor: SAGE, borderWidth: 2, borderColor: fp.forest };
  const REST = { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: fp.sageLine };
  /** The room from the card's outer edge to its words, the same picked or not. */
  const room = (style: Record<string, unknown>) => (style.borderWidth as number) + (style.padding as number);
  async function toWho(view: View) {
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
  }

  it('C1: the picked card is sage with a 2 px forest edge all round, on every step; the words never move', async () => {
    serve();
    const view = await openNewSpace();
    const chat = () => flat(view.getByTestId('new-space-kind-chat'));
    expect(chat()).toEqual(expect.objectContaining(PICKED));
    expect(chat()).not.toHaveProperty('borderLeftWidth');
    expect(flat(view.getByTestId('new-space-kind-section'))).toEqual(expect.objectContaining(REST));
    expect([room(chat()), room(flat(view.getByTestId('new-space-kind-section')))]).toEqual([14, 14]);
    await toWho(view);
    expect(flat(view.getByTestId('new-space-clients'))).toEqual(expect.objectContaining(PICKED));
    expect(flat(view.getByTestId('new-space-public'))).toEqual(expect.objectContaining(REST));
    await choose(view, 'package');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
    expect(flat(view.getByTestId('new-space-pkg-pkg-spring'))).toEqual(expect.objectContaining(REST));
    await press(view, 'new-space-pkg-pkg-spring');
    expect(flat(view.getByTestId('new-space-pkg-pkg-spring'))).toEqual(expect.objectContaining(PICKED));
    expect(room(flat(view.getByTestId('new-space-pkg-pkg-spring')))).toBe(14);
  });

  it('C2: step 2 is three round choices in one group; a tap picks, Next goes on; the button reads Create space on All my clients', async () => {
    serve();
    const view = await openNewSpace();
    await toWho(view);
    const ids = ['new-space-package', 'new-space-clients', 'new-space-public'];
    const checked = () => ids.map((id) => (view.getByTestId(id).props.accessibilityState as { checked: boolean }).checked);
    const foot = () => ['new-space-next', 'new-space-create'].map((id) => view.queryByTestId(id)?.props.accessibilityLabel ?? null);
    expect(ids.map((id) => view.getByTestId(id).props.accessibilityRole)).toEqual(['radio', 'radio', 'radio']);
    expect([checked(), foot()]).toEqual([[false, true, false], [null, 'Create space']]);
    await press(view, 'new-space-package');
    expect([title(view), checked(), foot()]).toEqual(['Visibility', [true, false, false], ['Next', null]]);
    await press(view, 'new-space-public');
    expect([title(view), checked(), foot()]).toEqual(['Visibility', [false, false, true], ['Next', null]]);
    await press(view, 'new-space-next');
    expect(title(view)).toBe('Public on TGP');
    await press(view, 'new-space-back');
    expect([title(view), checked(), foot()]).toEqual(['Visibility', [false, false, true], ['Next', null]]);
    await press(view, 'new-space-clients');
    expect([checked(), foot()]).toEqual([[false, true, false], [null, 'Create space']]);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('C3: a section has no public link on the server: Public is not offered for one, and a picked Public falls back to All my clients', async () => {
    serve();
    const view = await openNewSpace();
    await toWho(view);
    await press(view, 'new-space-public');
    await press(view, 'new-space-back');
    await press(view, 'new-space-kind-section');
    await press(view, 'new-space-next');
    expect(view.queryByTestId('new-space-public')).toBeNull();
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'section', visibility: 'clients' });
  });

  it('C4: a public space inside a section sends its parent_id', async () => {
    serve();
    const view = await openNewSpace();
    await pickInside(view, 20);
    await toWho(view);
    await choose(view, 'public');
    await press(view, 'new-space-create');
    // The Home then opens the new space's invite sheet, which asks for its link: the create is the one call to cohorts.
    const creates = mockPost.mock.calls.filter(([url]) => url === `/community/workspaces/${WS}/cohorts`);
    expect(creates.map(([, body]) => body)).toStrictEqual([{ name: 'Food on the go', kind: 'chat', visibility: 'public', parent_id: uuid(20) }]);
  });

  it('C5: a section still on its way to the server is never offered in Inside', async () => {
    serve();
    const view = await openNewSpace();
    // As useCreateCohort puts it in the list while a Create is on its way.
    await act(async () => {
      qc.setQueryData<Record<string, unknown>[]>(coachCommunityKeys.cohorts(), (old) => [
        { ...(old ?? [])[0], id: 'optimistic:Summer program', name: 'Summer program', kind: 'section', parent_id: null }, ...(old ?? []),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await press(view, 'new-space-inside');
    await waitFor(() => expect(view.getByTestId('new-space-inside-sheet')).toBeTruthy());
    expect(within(view.getByTestId('new-space-inside-sheet')).queryByText('Summer program')).toBeNull();
    expect(within(view.getByTestId('new-space-inside-sheet')).getByText('Spring 8-week program')).toBeTruthy();
  });

  it("C6: inside a package section the coach's own All my clients stays picked over Back and Next; out of it step 2 starts on All my clients", async () => {
    serve(LAYERS.map((r) => (r.id === uuid(13) ? { ...r, package_ids: ['pkg-spring'] } : r)));
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await press(view, 'new-space-back');
    expect(view.getByTestId('new-space-package').props.accessibilityState).toEqual({ checked: true });
    await press(view, 'new-space-clients');
    await press(view, 'new-space-back');
    await press(view, 'new-space-next');
    expect(title(view)).toBe('Visibility');
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    await choose(view, 'package');
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await pickInside(view, 'top');
    await press(view, 'new-space-next');
    expect(title(view)).toBe('Visibility');
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
  });

  it("C7: Back is the phone's own sign: a chevron with the title in the middle on iPhone, an arrow with the title at the left on Android", async () => {
    serve();
    const view = await openNewSpace();
    expect(sign(view.getByTestId('new-space-back'), 'close')).toBeTruthy();
    await toWho(view);
    const back = () => ['chevron', 'arrow'].filter((name) => sign(view.getByTestId('new-space-back'), name));
    const titled = () => flat(view.getByTestId('new-space-title')).textAlign;
    expect([back(), titled()]).toEqual([['chevron'], 'center']);
    const os = Platform.OS;
    try {
      Platform.OS = 'android';
      await press(view, 'new-space-package');
      expect([back(), titled()]).toEqual([['arrow'], 'left']);
    } finally {
      Platform.OS = os;
    }
  });
});

// Round 1 of mobile#1316 (LO C1 to C3, LS C1 and C2, DECISION 8132037401). T1 to T3 are LS's A1 to A3.
describe('COACH-NEW-SPACE-M, fix round 1: one tap, one step', () => {
  /** The one button at the foot, whatever step is open: the place under the coach's thumb, not a name. */
  const foot = (view: View) => within(view.getByTestId('coach-new-space-footer')).getByRole('button');
  /** A tap on it, `after` ms after the page was drawn. */
  const tapFoot = (view: View, after = 1000) => act(async () => { await drawn(); clock += after; fireEvent.press(foot(view)); });
  /** Two taps on the same spot, the second `after` ms after the first one's page is drawn. */
  async function twoTaps(view: View, after = 150) {
    await tapFoot(view);
    await tapFoot(view, after);
  }
  const name = (view: View, to = 'Food on the go') => act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), to); });
  /** What was made. (After a public space the Home asks for its invite link too, a call of its own.) */
  const bodies = () => mockPost.mock.calls.filter(([url]) => url === `/community/workspaces/${WS}/cohorts`).map(([, body]) => body);

  it('T1: Public picked, two quick taps on Next: the page that says what people see opens, no public space is made; a later tap makes it', async () => {
    serve();
    const view = await openNewSpace();
    await name(view, 'Morning Mobility two');
    await press(view, 'new-space-next');
    await press(view, 'new-space-public');
    await twoTaps(view);
    expect(bodies()).toEqual([]);
    expect(view.getByText('Before Morning Mobility two goes public')).toBeTruthy();
    await tapFoot(view);
    expect(bodies()).toEqual([{ name: 'Morning Mobility two', kind: 'chat', visibility: 'public' }]);
  });

  it('T2: two quick taps on "Next: visibility": the question opens, no space for all clients is made; a later tap makes it', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await twoTaps(view);
    expect(bodies()).toEqual([]);
    expect(view.getByText('Who can join Food on the go?')).toBeTruthy();
    await tapFoot(view);
    expect(bodies()).toEqual([{ name: 'Food on the go', kind: 'chat', visibility: 'clients' }]);
  });

  it("T3: two quick taps inside a package section: its packages open, nothing is made; a later tap sends the section's own", async () => {
    serve(LAYERS.map((r) => (r.id === uuid(13) ? { ...r, package_ids: ['pkg-spring'] } : r)));
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 13);
    await twoTaps(view);
    expect(bodies()).toEqual([]);
    expect(title(view)).toBe('Included with a package');
    await tapFoot(view);
    expect(bodies()).toEqual([{ name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring'], parent_id: uuid(13) }]);
  });

  it('T4: the button waits 400 ms after every step change, on the way back too, and not after a card is picked', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await twoTaps(view, 399);
    expect([title(view), bodies()]).toEqual(['Visibility', []]);
    await press(view, 'new-space-public');
    await tapFoot(view, 0); // straight after the card: no step has changed, so Next goes on
    expect(title(view)).toBe('Public on TGP');
    await press(view, 'new-space-back');
    await tapFoot(view, 399);
    expect(title(view)).toBe('Visibility');
    await press(view, 'new-space-back');
    await tapFoot(view, 399);
    expect(title(view)).toBe('New space');
    await tapFoot(view, 1);
    expect(title(view)).toBe('Visibility');
    expect(bodies()).toEqual([]);
  });

  it('T5: "You can change this later." is said only where the app can change it: not while Public is picked, not for a Section', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-next');
    const later = () => view.queryByText('You can change this later.') !== null;
    expect(later()).toBe(true);
    await press(view, 'new-space-public');
    expect(later()).toBe(false);
    await press(view, 'new-space-package');
    expect(later()).toBe(true);
    // A picked Public falls back to All my clients for a Section, which has no page for its name or access yet.
    await press(view, 'new-space-public');
    await press(view, 'new-space-back');
    await press(view, 'new-space-kind-section');
    await press(view, 'new-space-next');
    expect(later()).toBe(false);
    await press(view, 'new-space-package');
    expect(later()).toBe(false);
    await press(view, 'new-space-back');
    await press(view, 'new-space-kind-announcement');
    await press(view, 'new-space-next');
    expect(later()).toBe(true);
  });

  it('T6: every step opens at its top, on the way back too; a picked card leaves the page where it is', async () => {
    serve();
    const view = await openNewSpace();
    let offset = 0;
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { offset = (to as { y: number }).y; });
    const from = async (id: string) => { offset = 144; await press(view, id); return offset; };
    await name(view);
    expect(await from('new-space-next')).toBe(0);
    expect(await from('new-space-package')).toBe(144);
    expect(await from('new-space-next')).toBe(0);
    expect(await from('new-space-back')).toBe(0);
    expect(await from('new-space-public')).toBe(144);
    expect(await from('new-space-next')).toBe(0);
    expect(await from('new-space-back')).toBe(0);
    expect(await from('new-space-back')).toBe(0);
    expect(title(view)).toBe('New space');
  });

  // LS C1 of round 2 (DECISION 8134961250): the second touch of a double tap waits in line while the phone is busy, and is
  // handled late. The step was not on the glass yet when the finger came down, so the 400 ms begin with its first drawing.
  it.each([
    ['"Next: visibility"', 'Visibility', async () => undefined],
    ['Next with Public picked', 'Public on TGP', async (view: View) => { await press(view, 'new-space-next'); await press(view, 'new-space-public'); }],
  ])('T7: two quick taps on %s on a phone that is busy for 600 ms before it draws the step: %s opens, nothing is made', async (_what, opens, first) => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await first(view);
    await act(drawn);
    const frames: FrameRequestCallback[] = [];
    const hold = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((frame) => frames.push(frame));
    const tapNow = (after: number) => act(async () => { clock += after; fireEvent.press(foot(view)); });
    await tapNow(1000);
    expect(title(view)).toBe(opens);
    await tapNow(600);
    expect(bodies()).toEqual([]);
    hold.mockRestore();
    await act(async () => { frames.forEach((frame) => frame(0)); });
    await tapFoot(view, 399);
    expect([title(view), bodies()]).toEqual([opens, []]);
    await tapFoot(view, 1);
    expect(bodies()).toHaveLength(1);
  });
});
