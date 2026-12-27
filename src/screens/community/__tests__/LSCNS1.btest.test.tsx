/** LS-COACH-NEW-SPACE-M-1 (attack seat, round 1, growth-project-mobile#1316 @ 83c29fec): the kit of CSLLayers.test.tsx, then the seat's own cases. */
import React from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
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
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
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
});
afterEach(() => jest.restoreAllMocks());

const REACH = `/community/workspaces/${WS}/package-reach`;
const SPRING = uuid(13);
const WEEKLY = uuid(15);
const CORNER = uuid(20);
/** The one button at the foot, whatever step is open: the place under the coach's thumb, not a name. */
const foot = (view: View) => within(view.getByTestId('coach-new-space-footer')).getByRole('button');
const name = (view: View, t = 'Food on the go') => act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), t); });
const bodies = () => mockPost.mock.calls.map(([, b]) => b);
const row = (rows: { id: string }[], id: string, extra: object) => rows.map((r) => (r.id === id ? { ...r, ...extra } : r));
async function listNow(rows: unknown[]) {
  http['/community/cohorts'] = { cohorts: rows };
  await act(async () => { await qc.refetchQueries({ queryKey: coachCommunityKeys.cohorts() }); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}
/** Two taps on the same spot, the second once the first one's page is drawn (a thumb needs 100 ms and more). */
async function doubleTap(view: View) {
  await act(async () => { fireEvent.press(foot(view)); });
  await act(async () => { fireEvent.press(foot(view)); });
}

describe('LS attack: two taps on one spot', () => {
  it('A1: Public picked, a double tap on Next: no public space before the page that says what people see was there to read', async () => {
    serve();
    const view = await openNewSpace();
    await name(view, 'Morning Mobility two');
    await press(view, 'new-space-next');
    await press(view, 'new-space-public');
    await doubleTap(view);
    expect(bodies()).toEqual([]);
  });
  it('A2: a double tap on "Next: visibility" at the top level: nothing is made before who can join was there to read', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await doubleTap(view);
    expect(bodies()).toEqual([]);
  });
  it('A3: a double tap on "Next: visibility" inside a package section never opens the space to all', async () => {
    serve(row(LAYERS, SPRING, { package_ids: ['pkg-spring'] }));
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 13);
    await doubleTap(view);
    for (const b of bodies()) expect(b).toMatchObject({ visibility: 'package', package_ids: ['pkg-spring'] });
  });
});

describe('LS attack: the list moves under the open page', () => {
  it('B1: a Section picked, step 2 open, its section moves one level down on another phone: what does Create make', async () => {
    serve();
    const view = await openNewSpace();
    await name(view, 'Week 4');
    await press(view, 'new-space-kind-section');
    await pickInside(view, 20);
    await press(view, 'new-space-next');
    await listNow(row(LAYERS, CORNER, { parent_id: SPRING, sort_order: 9 }));
    await press(view, 'new-space-create');
    expect(bodies()).toEqual([expect.objectContaining({ kind: 'section' })]);
  });
  it('B2: a clients section goes while step 2 is open: Create does not put the space elsewhere without a word', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 20);
    await press(view, 'new-space-next');
    await listNow(LAYERS.filter((r) => r.id !== CORNER));
    await press(view, 'new-space-create');
    expect({ sent: bodies(), told: (Alert.alert as jest.Mock).mock.calls.length }).toEqual({ sent: [expect.objectContaining({ parent_id: CORNER })], told: 0 });
  });
  it('B3: the server refuses the place, the list is read again: what the next tap on Create sends', async () => {
    serve();
    mockPost.mockReset().mockRejectedValueOnce(axiosErr(400, { error: 'bad_request', code: 'community.layout.invalid_parent' }))
      .mockImplementation(async (_u: string, b: { name: string }) => created(b.name));
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 20);
    await press(view, 'new-space-next');
    http['/community/cohorts'] = { cohorts: LAYERS.filter((r) => r.id !== CORNER) };
    await press(view, 'new-space-create');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await press(view, 'new-space-create');
    expect(bodies()[1]).toEqual(expect.objectContaining({ parent_id: CORNER }));
  });
  it('B4: a package section refused by the server and gone: its packages are not sent on the next tap', async () => {
    serve(row(LAYERS, SPRING, { package_ids: ['pkg-spring'] }));
    mockPost.mockReset().mockRejectedValueOnce(axiosErr(400, { error: 'bad_request', code: 'community.layout.invalid_parent' }))
      .mockImplementation(async (_u: string, b: { name: string }) => created(b.name));
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
    http['/community/cohorts'] = { cohorts: LAYERS.filter((r) => r.id !== SPRING) };
    await press(view, 'new-space-create');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await press(view, 'new-space-create');
    expect(bodies()).toHaveLength(1);
    expect(view.getByTestId('new-space-create').props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe('LS attack: choices that come back', () => {
  it('C1: Public picked, then Section (All my clients drawn picked), a tap on All my clients, then Chat space again: All my clients stays', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-next');
    await press(view, 'new-space-public');
    await press(view, 'new-space-back');
    await press(view, 'new-space-kind-section');
    await press(view, 'new-space-next');
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    await press(view, 'new-space-clients');
    await press(view, 'new-space-back');
    await press(view, 'new-space-kind-chat');
    await press(view, 'new-space-next');
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
  });
  it('C2: whatever is picked, one tap on the last button never makes a public section', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-next');
    await press(view, 'new-space-public');
    await press(view, 'new-space-back');
    await press(view, 'new-space-kind-section');
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    expect(bodies()).toEqual([{ name: 'Food on the go', kind: 'section', visibility: 'clients' }]);
  });
  it('C3: a package of the section that is no longer sold is not ticked, and the page counts and sends only the live one', async () => {
    serve(row(LAYERS, SPRING, { package_ids: ['pkg-spring', 'pkg-old'] }));
    http['/v1/coach/packages'] = { packages: [...PACKAGES, { ...pkg('pkg-old', 'Winter plan'), archived_at: '2026-11-01T00:00:00.000Z', status: 'archived' }] };
    http[REACH] = { client_count: 1 };
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(view.getByTestId('new-space-reach')).toBeTruthy());
    expect(mockGet.mock.calls.filter(([u]) => u === REACH).map(([, c]) => (c as { params: unknown }).params)).toEqual([{ package_ids: 'pkg-spring' }]);
    await press(view, 'new-space-create');
    expect(bodies()).toEqual([{ name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring'], parent_id: SPRING }]);
  });
});

describe('LS attack: late and lost answers, sizes', () => {
  it('D1: a lost answer (the space was made): the entries stay, a second tap is told the name is used, nothing is made twice', async () => {
    serve();
    const lost = Object.assign(new Error('timeout'), { isAxiosError: true, code: 'ECONNABORTED' });
    mockPost.mockReset().mockRejectedValueOnce(lost).mockRejectedValueOnce(axiosErr(409, { error: 'conflict', code: 'community.cohort.name_taken' }));
    const view = await openNewSpace();
    await name(view);
    await pickInside(view, 20);
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await press(view, 'new-space-create');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(2));
    expect((Alert.alert as jest.Mock).mock.calls.map((c) => c[1])).toEqual([
      'You appear to be offline. Check your connection, then try again.', 'You already used this name for a space. Choose a different name.']);
    expect(title(view)).toBe('Visibility');
  });
  it('D2: Back while the create is on its way, then it lands: one POST, one leave to the Home', async () => {
    serve();
    let land: (v: unknown) => void = () => undefined;
    mockPost.mockReset().mockImplementation(() => new Promise((r) => { land = r; }));
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    await press(view, 'new-space-back');
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    expect(bodies()).toHaveLength(1);
    await act(async () => { land(created('Food on the go')); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
  });
  it('D3: a section with a name of 120 letters and 60 sections: the picker holds them all, the page sends the one picked', async () => {
    const long = 'L'.repeat(120);
    const many = Array.from({ length: 60 }, (_, i) => space(100 + i, i === 59 ? long : `Section ${i}`, { kind: 'section', sort_order: i }));
    serve(many);
    const view = await openNewSpace();
    await name(view, 'N'.repeat(140));
    await pickInside(view, 159);
    expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe(`Inside, ${long}`);
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    expect(bodies()).toEqual([{ name: 'N'.repeat(120), kind: 'chat', visibility: 'clients', parent_id: uuid(159) }]);
  });
  it('D4: a server without layers and package ids (an older one): no section offered, the page still makes a space', async () => {
    serve(LAYERS.filter((r) => r.kind !== 'section').map(({ parent_id: _p, sort_order: _s, ...r }) => r));
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-inside');
    expect(view.getAllByTestId(/^new-space-inside-(top|\d)/)).toHaveLength(1);
    await press(view, 'new-space-inside-top');
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    expect(bodies()).toEqual([{ name: 'Food on the go', kind: 'chat', visibility: 'clients' }]);
  });
  it('D5: levels from Edit layout: the draft put a section on level 2, the server has it on 1: no Section inside it; a third level is no choice at all', async () => {
    serve();
    const view = await openHome();
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityNewSpace', params: { kind: 'section', levels: { [CORNER]: 2, [WEEKLY]: 3 } } }); });
    await waitFor(() => expect(view.getByTestId('new-space-inside')).toBeTruthy());
    await press(view, 'new-space-inside');
    expect(view.queryByTestId(`new-space-inside-${WEEKLY}`)).toBeNull();
    await press(view, `new-space-inside-${CORNER}`);
    expect(view.queryByTestId('new-space-kind-section')).toBeNull();
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: true });
  });
});
