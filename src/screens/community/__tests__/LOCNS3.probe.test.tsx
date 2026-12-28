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
const withIds = (ids: Record<string, unknown>) => LAYERS.map((r) => (r.id in ids ? { ...r, package_ids: ids[r.id] } : r));
const SEEDED = withIds({ [uuid(13)]: ['pkg-spring', 'pkg-old'], [uuid(15)]: ['pkg-strength'] });
const without = (n: number) => SEEDED.filter((r) => r.id !== uuid(n));
function serveSeeded(rows: unknown[] = SEEDED) {
  serve(rows);
  const base = mockGet.getMockImplementation() as (u: string, c?: unknown) => Promise<unknown>;
  mockGet.mockImplementation(async (url: string, c?: unknown) => (url === REACH ? { data: { client_count: 24 }, headers: {} } : base(url, c)));
}
const name = (view: View, t: string) => act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), t); });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const ids = (view: View) => ['new-space-next', 'new-space-create', 'new-space-package', 'new-space-clients', 'new-space-public'].filter((i) => view.queryByTestId(i));

async function openFirst(): Promise<View> {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}><NavigationContainer ref={ref}><Root.Navigator screenOptions={{ headerShown: false }}>
      <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
    </Root.Navigator></NavigationContainer></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('coach-welcome-new-space')).toBeTruthy());
  return view;
}
const foot = (view: View) => within(view.getByTestId('coach-new-space-footer')).getByRole('button');
const drawn = () => new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); });
// React commits at the end of an act, so the drawing is waited for in one of its own.
const tapFoot = async (view: View) => { await act(async () => { fireEvent.press(foot(view)); }); await act(drawn); };
const bodies = () => mockPost.mock.calls.filter(([u]) => /\/cohorts$/.test(u as string)).map(([, b]) => b);
const LATER = 'You can change this later.';
let now = 0;
const still = () => jest.spyOn(performance, 'now').mockImplementation(() => now);

it('Q1: with the real clock, two presses in a row on Next with Public picked make nothing; the third after half a second makes one', async () => {
  serveSeeded(); const view = await openNewSpace();
  await name(view, 'Morning mobility'); await tapFoot(view); await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  await press(view, 'new-space-public'); await act(async () => { fireEvent.press(foot(view)); }); await act(async () => { fireEvent.press(foot(view)); });
  expect(bodies()).toEqual([]); expect(title(view)).toBe('Public on TGP');
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); }); await tapFoot(view);
  expect(bodies()).toEqual([{ name: 'Morning mobility', kind: 'chat', visibility: 'public' }]);
});

it('Q2: a nervous thumb: taps at 100, 200, 300 and 399 ms do nothing and do not start the wait again; 400 ms goes', async () => {
  serveSeeded(); now = 5000; still(); const view = await openNewSpace();
  await name(view, 'Food'); await tapFoot(view); // the first tap on a page just opened counts at once
  expect(title(view)).toBe('Visibility');
  for (const at of [100, 200, 300, 399]) { now = 5000 + at; await tapFoot(view); }
  expect(bodies()).toEqual([]);
  now = 5400; await tapFoot(view);
  expect(bodies()).toEqual([{ name: 'Food', kind: 'chat', visibility: 'clients' }]);
});

it('Q3: a refused create can be tried again at once: no step has changed', async () => {
  serveSeeded(); now = 5000; still(); mockPost.mockReset().mockImplementationOnce(async () => { throw axiosErr(503); }).mockImplementation(async (_u: string, b: { name: string }) => created(b.name));
  const view = await openNewSpace(); await name(view, 'Food'); await tapFoot(view); now += 1000; await tapFoot(view); await settle(); await tapFoot(view); await settle();
  expect(Alert.alert).toHaveBeenCalledTimes(1); expect(bodies()).toHaveLength(2);
});

it('Q4: the next key of the keyboard, then the thumb on the button at once: nothing is made', async () => {
  serveSeeded(); now = 5000; still(); const view = await openNewSpace(); await name(view, 'Food');
  await act(async () => { fireEvent(view.getByTestId('new-space-name'), 'submitEditing'); }); await act(drawn); now += 250; await tapFoot(view);
  expect([title(view), bodies()]).toEqual(['Visibility', []]);
});

it('Q5: back from Public in under 400 ms and a card picked: Next still waits for the step, not for the card', async () => {
  serveSeeded(); now = 5000; still(); const view = await openNewSpace(); await name(view, 'Food'); await tapFoot(view); now += 1000;
  await press(view, 'new-space-public'); await tapFoot(view); now += 1000; await press(view, 'new-space-back'); await act(drawn); now += 200; await press(view, 'new-space-clients'); await tapFoot(view);
  expect([title(view), bodies()]).toEqual(['Visibility', []]); now += 200; await tapFoot(view); expect(bodies()).toEqual([{ name: 'Food', kind: 'chat', visibility: 'clients' }]);
});

it('Q6: where the line about later stands, for each kind and each choice', async () => {
  serveSeeded(); now = 5000; still(); const view = await openNewSpace(); await name(view, 'Food'); const seen: Record<string, boolean> = {};
  for (const kind of ['chat', 'announcement', 'section']) {
    await press(view, `new-space-kind-${kind}`); now += 1000; await tapFoot(view);
    for (const who of ['clients', 'package', 'public']) if (view.queryByTestId(`new-space-${who}`)) { await press(view, `new-space-${who}`); seen[`${kind} ${who}`] = view.queryByText(LATER) !== null; }
    now += 1000; await press(view, 'new-space-back'); await act(drawn);
  }
  console.log('Q6', JSON.stringify(seen));
  expect(seen).toEqual({ 'chat clients': true, 'chat package': true, 'chat public': false, 'announcement clients': true, 'announcement package': true, 'announcement public': false, 'section clients': false, 'section package': false });
});


it('Q8: the app goes away before the step is drawn and comes back after a minute: the button waits its 400 ms, then works', async () => {
  serveSeeded(); now = 5000; still(); const view = await openNewSpace(); await name(view, 'Food');
  const frames: FrameRequestCallback[] = [];
  const hold = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((f) => frames.push(f));
  await act(async () => { fireEvent.press(foot(view)); }); now += 60000; await act(async () => { fireEvent.press(foot(view)); });
  expect([title(view), bodies()]).toEqual(['Visibility', []]);
  hold.mockRestore(); await act(async () => { frames.forEach((f) => f(0)); await drawn(); }); now += 400; await tapFoot(view);
  expect(bodies()).toEqual([{ name: 'Food', kind: 'chat', visibility: 'clients' }]);
});

it('Q9: forward, back and forward again before anything is drawn: the late drawing of an older step never opens the newer one early', async () => {
  serveSeeded(); now = 5000; still(); const view = await openNewSpace(); await name(view, 'Food');
  const frames: FrameRequestCallback[] = [];
  const hold = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((f) => frames.push(f));
  await act(async () => { fireEvent.press(foot(view)); }); await press(view, 'new-space-back'); hold.mockRestore();
  expect(title(view)).toBe('New space'); const count = frames.length;
  await act(async () => { frames[0](0); await drawn(); }); now += 1000; await act(async () => { fireEvent.press(foot(view)); });
  expect([count >= 2, title(view)]).toEqual([true, 'New space']);
  await act(async () => { frames.slice(1).forEach((f) => f(0)); await drawn(); }); now += 400; await tapFoot(view);
  expect([title(view), bodies()]).toEqual(['Visibility', []]);
});

it('Q10: the Home of this head shows a section, and nothing on it opens the name or the access of that section', async () => {
  serveSeeded(); const view = await openHome();
  const line = view.getByTestId(`coach-home-section-${uuid(20)}`);
  expect(line.props.accessibilityActions ?? []).toEqual([]);
  await act(async () => { fireEvent(line, 'longPress'); }); expect(view.queryByTestId('coach-home-held')).toBeNull();
  await press(view, `coach-home-section-${uuid(20)}`); expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
});
