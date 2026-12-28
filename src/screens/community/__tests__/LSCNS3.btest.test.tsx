/** LS-COACH-NEW-SPACE-M-1 (attack seat, round 2, growth-project-mobile#1316 step look 3 @ 0bda6606): the kit of CSLLayers.test.tsx, then the seat's own cases. */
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
let clock = 0;
const drawn = () => new Promise<void>((resolve) => { requestAnimationFrame(() => setTimeout(resolve, 0)); });
const press = (view: View, id: string, after = 1000) => act(async () => { await drawn(); clock += after; fireEvent.press(view.getByTestId(id)); });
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

const REACH = `/community/workspaces/${WS}/package-reach`;
const SPRING = uuid(13);
const WEEKLY = uuid(15);
const CORNER = uuid(20);
/** The one button at the foot, whatever step is open: the place under the coach's thumb, not a name. */
const foot = (view: View) => within(view.getByTestId('coach-new-space-footer')).getByRole('button');
const name = (view: View, t = 'Food on the go') => act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), t); });
const bodies = () => mockPost.mock.calls.filter(([u]) => u === `/community/workspaces/${WS}/cohorts`).map(([, b]) => b);
const row = (rows: { id: string }[], id: string, extra: object) => rows.map((r) => (r.id === id ? { ...r, ...extra } : r));
async function listNow(rows: unknown[]) {
  http['/community/cohorts'] = { cohorts: rows };
  await act(async () => { await qc.refetchQueries({ queryKey: coachCommunityKeys.cohorts() }); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

const tapFoot = (view: View, after: number) => act(async () => { await drawn(); clock += after; fireEvent.press(foot(view)); });
const enter = (view: View, after = 1000) => act(async () => { await drawn(); clock += after; fireEvent(view.getByTestId('new-space-name'), 'submitEditing'); });
/** A tap with nothing let through before it: what waits in line stays there. */
const now = (view: View, after: number, _first = true) => act(async () => { clock += after; fireEvent.press(foot(view)); });
/** Frames only when the case gives them: `give(n)` the oldest n, all without a number. */
function heldFrames() {
  const line: FrameRequestCallback[] = [];
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((f) => line.push(f));
  const give = (n = line.length) => act(async () => { line.splice(0, n).forEach((f) => f(0)); await new Promise((d) => setTimeout(d, 1)); });
  return { line, give };
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const SPRINGS = () => row(LAYERS, SPRING, { package_ids: ['pkg-spring'] });
/** To the step before a create, by the way each choice goes. */
async function ready(view: View, way: 'clients' | 'public' | 'section' | 'package') {
  await name(view);
  if (way === 'section') await pickInside(view, 13);
  if (way === 'public' || way === 'package') { await press(view, 'new-space-next'); await press(view, `new-space-${way}`); }
}

describe('LS2 double taps: each way, each gap', () => {
  it.each(['clients', 'public', 'section'] as const)('D1 %s: a second and a third tap inside the wait make nothing; the first tap after it makes one space', async (way) => {
    serve(SPRINGS());
    const view = await openNewSpace();
    await ready(view, way);
    await tapFoot(view, 1000);
    const opened = title(view);
    for (const gap of [1, 60, 120, 218]) await tapFoot(view, gap); // 1, 61, 181, 399 ms after the step
    expect([title(view), bodies()]).toEqual([opened, []]);
    await tapFoot(view, 1);
    expect(bodies()).toHaveLength(1);
  });
  it('D2 two taps in one moment, before the page is drawn again: one step, nothing made', async () => {
    serve(SPRINGS());
    const view = await openNewSpace();
    await ready(view, 'public');
    await act(async () => { await drawn(); clock += 1000; const b = foot(view); fireEvent.press(b); fireEvent.press(b); });
    expect([title(view), bodies()]).toEqual(['Public on TGP', []]);
  });
  it('D3 a new package in the list: the packages step opened by a double tap stays, and its Create stays off with nothing ticked', async () => {
    serve();
    const view = await openNewSpace();
    await ready(view, 'package');
    await tapFoot(view, 1000);
    await tapFoot(view, 150);
    await tapFoot(view, 1000);
    expect([title(view), bodies()]).toEqual(['Included with a package', []]);
  });
});

describe('LS2 back and forth quickly', () => {
  it('F1 600 taps on the foot, Back and the cards, 20 to 380 ms apart or slow: no create ever goes out under 400 ms after a step change, and no create of another kind than the page shows', async () => {
    serve();
    mockPost.mockReset().mockImplementation(async () => { throw axiosErr(500); });
    const view = await openNewSpace();
    await name(view);
    let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    let last = title(view); let since = -Infinity; const early: unknown[] = []; const wrong: unknown[] = []; let sent = 0; let locked = 0; const seen: Record<string, number> = {};
    for (let i = 0; i < 600; i++) {
      const gap = rnd(4) === 0 ? 400 + rnd(600) : 20 + rnd(360);
      const at = title(view); const label = foot(view).props.accessibilityLabel; const n = bodies().length;
      const what = rnd(10);
      if (what < 6) await tapFoot(view, gap);
      else if (what < 8) { if (at !== 'New space') await press(view, 'new-space-back', gap); else clock += gap; }
      else if (at === 'Visibility') await press(view, ['new-space-clients', 'new-space-public', 'new-space-package'][rnd(3)], gap);
      else if (at === 'Included with a package') { const p = view.queryByTestId('new-space-pkg-pkg-spring'); if (p) await press(view, 'new-space-pkg-pkg-spring', gap); else clock += gap; }
      else clock += gap;
      const made = bodies().slice(n);
      for (const b of made as { visibility: string }[]) {
        sent += 1; seen[b.visibility] = (seen[b.visibility] ?? 0) + 1;
        if (clock - since < 400) early.push([i, at, clock - since, b]);
        const want = at === 'Public on TGP' ? 'public' : at === 'Visibility' ? 'clients' : 'package';
        if (b.visibility !== want || !/^Create/.test(label)) wrong.push([i, at, label, b]);
      }
      if (what < 6 && clock - since >= 400 && title(view) === at && made.length === 0 && !(foot(view).props.accessibilityState?.disabled)) locked += 1;
      if (title(view) !== last) { last = title(view); since = clock; }
    }
    process.stdout.write(`F1 sent ${sent} ${JSON.stringify(seen)} early ${early.length} wrong ${wrong.length} locked ${locked}\n`);
    expect({ early, wrong, locked }).toEqual({ early: [], wrong: [], locked: 0 });
    expect(sent).toBeGreaterThan(20);
  });
});

describe('LS2 the return key', () => {
  it.each(['clients', 'section'] as const)('K1 %s: return, return again, then a quick tap on the foot: nothing is made', async (way) => {
    serve(SPRINGS());
    const view = await openNewSpace();
    await ready(view, way);
    const field = view.getByTestId('new-space-name');
    await act(async () => { clock += 1000; fireEvent(field, 'submitEditing'); fireEvent(field, 'submitEditing'); });
    await tapFoot(view, 150);
    expect(bodies()).toEqual([]);
    expect(title(view)).toBe(way === 'clients' ? 'Visibility' : 'Included with a package');
    expect(mockGet.mock.calls.filter(([u]) => String(u).startsWith('/v1/coach/packages')).length).toBeLessThanOrEqual(2);
  });
  it('K2 return straight after Back goes on at once and makes nothing; the foot of step 2 waits again', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-next');
    await press(view, 'new-space-back');
    await enter(view, 50);
    expect(title(view)).toBe('Visibility');
    await tapFoot(view, 390);
    expect(bodies()).toEqual([]);
    await tapFoot(view, 10);
    expect(bodies()).toHaveLength(1);
  });
  it('K3 return with a name too short does nothing', async () => {
    serve();
    const view = await openNewSpace();
    await name(view, 'F');
    await enter(view);
    expect(title(view)).toBe('New space');
  });
});

describe('LS2 a screen reader', () => {
  const activate = (view: View, after: number) => act(async () => { await drawn(); clock += after; fireEvent(foot(view), 'click', { nativeEvent: {}, stopPropagation: () => undefined }); });
  it('S1 its tap goes the same way: one step for each, held inside the wait, and after it one space', async () => {
    serve();
    const view = await openNewSpace();
    await ready(view, 'public');
    await activate(view, 1000);
    expect(title(view)).toBe('Public on TGP');
    await activate(view, 200);
    expect(bodies()).toEqual([]);
    expect(foot(view).props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    await activate(view, 1500);
    expect(bodies()).toEqual([expect.objectContaining({ visibility: 'public' })]);
  });
  it.failing('S2 what a held tap feels like: the button gives its light tick though nothing happens', async () => {
    serve();
    const view = await openNewSpace();
    await ready(view, 'public');
    await tapFoot(view, 1000);
    mockHaptics.softImpact.mockClear();
    await tapFoot(view, 200);
    expect(mockHaptics.softImpact).toHaveBeenCalledTimes(0);
  });
});

describe('LS2 the app behind, and a slow phone', () => {
  it('P1 an hour behind right after the step: the first tap goes through; a clock that stood still asks for the rest of the wait only', async () => {
    serve();
    const view = await openNewSpace();
    await ready(view, 'public');
    await tapFoot(view, 1000);
    await tapFoot(view, 0);
    expect(bodies()).toEqual([]);
    await tapFoot(view, 3_600_000);
    expect(bodies()).toHaveLength(1);
  });
  it('P2 the second touch of a double tap handled 500 ms after the step, no frame in between: nothing is made', async () => {
    serve();
    const view = await openNewSpace();
    await ready(view, 'public');
    await act(drawn);
    await now(view, 1000);
    await now(view, 500, false);
    expect([title(view), bodies()]).toEqual(['Public on TGP', []]);
  });
});

describe('LS2 a create that fails', () => {
  it.each(['clients', 'public', 'section'] as const)('E1 %s: it fails; the very next tap sends the same once more, with no wait', async (way) => {
    serve(SPRINGS());
    mockPost.mockReset().mockRejectedValueOnce(axiosErr(500)).mockImplementation(async (_u: string, b: { name: string }) => created(b.name));
    const view = await openNewSpace();
    await ready(view, way);
    await tapFoot(view, 1000);
    await tapFoot(view, 400);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await settle();
    await tapFoot(view, 1);
    const [a, b] = bodies();
    expect(bodies()).toHaveLength(2);
    expect(b).toEqual(a);
  });
  it('E2 the create is on its way and the coach goes Back and on again: still one create', async () => {
    serve();
    let answer: (v: unknown) => void = () => undefined;
    mockPost.mockReset().mockImplementation(() => new Promise((r) => { answer = r; }));
    const view = await openNewSpace();
    await ready(view, 'public');
    await tapFoot(view, 1000);
    await tapFoot(view, 500);
    await press(view, 'new-space-back');
    await tapFoot(view, 1000);
    await tapFoot(view, 1000);
    expect(bodies()).toHaveLength(1);
    await act(async () => { answer(created('Food on the go')); });
    await settle();
    expect(bodies()).toHaveLength(1);
  });
});

describe('LS2 the top of each step', () => {
  it.each(['ios', 'android'] as const)('O1 %s: by the return key and by the phone\'s own Back too', async (os) => {
    const was = Platform.OS; Platform.OS = os;
    try {
      serve();
      const view = await openNewSpace();
      let y = 0; const moves: unknown[] = [];
      jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { moves.push(to); y = (to as { y: number }).y; });
      await name(view);
      y = 99; await enter(view); expect([title(view), y]).toEqual(['Visibility', 0]);
      y = 99; await press(view, 'new-space-public'); expect(y).toBe(99);
      y = 99; await tapFoot(view, 1000); expect([title(view), y]).toEqual(['Public on TGP', 0]);
      y = 99; await act(async () => { ref.goBack(); }); expect([title(view), y]).toEqual(['Visibility', 0]);
      expect(view.queryByText('You can change this later.')).toBeNull();
      y = 99; await act(async () => { ref.goBack(); }); expect([title(view), y]).toEqual(['New space', 0]);
      expect(moves).toEqual(Array(4).fill({ y: 0, animated: false }));
    } finally { Platform.OS = was; }
  });
});

describe('LS3 the button is shut until the step is drawn: it opens again, and only for its own step', () => {
  it('H1 the app put behind right after the step, for an hour, no frame: still shut; back in front it opens 400 ms after the frame', async () => {
    serve();
    const view = await openNewSpace();
    await ready(view, 'public');
    await act(drawn);
    const f = heldFrames();
    await now(view, 1000);
    await now(view, 3_600_000);
    expect(bodies()).toEqual([]);
    expect(f.line.length).toBeGreaterThan(0);
    await f.give();
    await now(view, 399);
    expect(bodies()).toEqual([]);
    await now(view, 1);
    expect(bodies()).toHaveLength(1);
  });
  it('H2 on, Back and on again before any frame: the late frames of the steps before do not open the button of the one that stands', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    await act(drawn);
    const f = heldFrames();
    const count = () => f.line.length;
    const step = async (go: () => Promise<unknown>) => { const n = count(); await go(); return count() - n; };
    expect(await step(() => now(view, 1000))).toBeGreaterThanOrEqual(1);
    const old = count();
    await act(async () => { fireEvent.press(view.getByTestId('new-space-back')); });
    await act(async () => { fireEvent(view.getByTestId('new-space-name'), 'submitEditing'); });
    expect(title(view)).toBe('Visibility');
    await f.give(old);
    await now(view, 5000);
    expect(bodies()).toEqual([]);
    await f.give();
    await now(view, 400);
    expect(bodies()).toHaveLength(1);
  });
  it('H3 the page closed before the frame came: nothing breaks, and a fresh New space starts open', async () => {
    serve();
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await openNewSpace();
    await name(view);
    await press(view, 'new-space-next');
    const f = heldFrames();
    await act(async () => { fireEvent.press(view.getByTestId('new-space-back')); });
    await act(async () => { fireEvent.press(view.getByTestId('new-space-back')); });
    const seen = errors.mock.calls.length;
    await f.give();
    expect(errors.mock.calls.length).toBe(seen);
    jest.mocked(globalThis.requestAnimationFrame).mockRestore();
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    await press(view, 'coach-home-new-space');
    await name(view);
    await now(view, 0);
    expect(title(view)).toBe('Visibility');
  });
  it('H4 500 taps with frames that come late or not for a while: no create before its step was drawn and 400 ms went by, and the button always opens again', async () => {
    serve();
    mockPost.mockReset().mockImplementation(async () => { throw axiosErr(500); });
    const view = await openNewSpace();
    await name(view);
    await act(drawn);
    const f = heldFrames();
    let seed = 11; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    let last = title(view); let open = -Infinity; let sent = 0; let held = 0; const early: unknown[] = []; const locked: unknown[] = [];
    for (let i = 0; i < 500; i++) {
      const gap = 20 + rnd(500); const at = title(view); const n = bodies().length; const what = rnd(10); let tapped = false;
      if (what < 6) { tapped = true; await now(view, gap); }
      else { clock += gap;
        if (what < 7 && at !== 'New space') await act(async () => { fireEvent.press(view.getByTestId('new-space-back')); });
        else if (at === 'Visibility') { const id = ['new-space-clients', 'new-space-public', 'new-space-package'][rnd(3)]; await act(async () => { fireEvent.press(view.getByTestId(id)); }); }
        else if (at === 'Included with a package') { const p = view.queryByTestId('new-space-pkg-pkg-spring'); if (p) await act(async () => { fireEvent.press(p); }); } }
      const made = bodies().length - n; sent += made;
      if (made && !(clock - open >= 400)) early.push([i, at, clock - open]);
      if (tapped && title(view) === at && !made) { if (clock - open >= 400 && !foot(view).props.accessibilityState?.disabled) locked.push([i, at, clock - open]); else held += 1; }
      if (title(view) !== last) { last = title(view); open = Infinity; }
      if (rnd(2) === 0) { clock += rnd(300); await f.give(); if (open === Infinity) open = clock; }
    }
    process.stdout.write(`H4 sent ${sent} held ${held} early ${early.length} locked ${locked.length}\n`);
    expect({ early, locked }).toEqual({ early: [], locked: [] });
    expect(sent).toBeGreaterThan(20);
  });
});

describe('LS3 "You can change this later."', () => {
  it('W1 for each kind and each choice: said for a chat or announcement space with a package or all clients, never for a Section or Public', async () => {
    serve();
    const view = await openNewSpace();
    await name(view);
    const got: Record<string, boolean> = {};
    for (const kind of ['chat', 'announcement', 'section'] as const) {
      await press(view, `new-space-kind-${kind}`);
      await press(view, 'new-space-next');
      for (const who of ['clients', 'package', 'public']) {
        if (view.queryByTestId(`new-space-${who}`) === null) { got[`${kind} ${who}`] = false; continue; }
        await press(view, `new-space-${who}`);
        got[`${kind} ${who}`] = view.queryByText('You can change this later.') !== null;
      }
      await press(view, 'new-space-clients');
      await press(view, 'new-space-back');
    }
    expect(got).toEqual({ 'chat clients': true, 'chat package': true, 'chat public': false, 'announcement clients': true, 'announcement package': true, 'announcement public': false,
      'section clients': false, 'section package': false, 'section public': false });
  });
});
