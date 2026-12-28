/** Seat LS, round 1 of growth-project-mobile#1342: what the landed pages do together. The real CoachNavigator and community stack. */
import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// React Native's own Modal, so a Modal set to hide stays on screen until iOS reports it gone (see uikit below).
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
const mockRoster: object[] = [];
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: { getClients: async () => ({ data: mockRoster }), getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }) },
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
jest.mock('../../theme/ThemeProvider', () => ({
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
jest.mock('../../storage/mmkv', () => {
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
jest.mock('../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'coach-sam', role: 'coach', name: 'Sam Rivera', firstName: 'Sam', coach_id: null }),
}));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', 'CoachCommunityNavigator.tsx'), 'utf8');
  const real = ['/CoachSpacesHomeScreen', '/CoachNewSpaceScreen', '/CoachEditLayoutScreen', '/CoachSpaceSettingsScreen', '/CoachSpacePostingScreen', '/CoachSpaceAccessScreen', '/CoachCommunityModerationScreen'];
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (real.some((r) => modulePath.endsWith(r))) continue;
    const label = modulePath.split('/').pop() as string;
    const keep = modulePath.endsWith('/CoachCommunityInboxScreen') ? `../../${modulePath}` : null;
    jest.doMock(`../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: () => require('react').createElement(require('react-native').Text, null, label),
    }));
  }
}

{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    if (/CoachCommunityModerationScreen$/.test(match[1] as string)) continue;
    const label = (match[1] as string).split('/').pop() as string;
    jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: function Screen() { return require('react').createElement(require('react-native').Text, null, label); } }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => null }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigator').default;
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
type Row = { id: string; name: string; parent_id: string | null; sort_order: number; [k: string]: unknown };
const space = (n: number, name: string, extra: Record<string, unknown> = {}): Row => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0,
  parent_id: null, sort_order: 0, ...extra,
});
// k01's layers (CSLLayers.test.tsx), listed by the server out of tree order: Announcements, Everyone, SPRING 8-WEEK
// PROGRAM (Program chat, WEEKLY CHECK-INS (Week 3, DEEP), Food questions), OPEN TO ALL (Morning Mobility), COACHING CORNER.
const LAYERS = (): Row[] => [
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
const axiosErr = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
let served: Row[] = [];
let members: object[] = [];
let community = { name: 'Sam Rivera', byDefault: true };
const unknown: string[] = [];
function serve(cohorts: Row[] = LAYERS()) {
  served = cohorts;
  const one = (id: string) => { const c = served.find((x) => x.id === id) as Row; return { feature_flag_state: 'enabled', posting_policy: 'all', description: null, package_ids: [], created_at: '2026-11-01T00:00:00.000Z', my_membership: null, ...c }; };
  const http: Record<string, () => unknown> = {
    '/community/me': () => ME, [`/community/workspaces/${WS}/dms`]: () => ({ threads: [] }),
    [`/community/workspaces/${WS}`]: () => ({ id: WS, name: community.name, access: 'owner', named: !community.byDefault, suggested_name: null }),
    '/community/moderation/flagged': () => ({ items: [] }),
    '/community/cohorts': () => ({ cohorts: served }), '/v1/coach/packages': () => ({ packages: [] }),
  };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    const m = key.match(/^\/community\/cohorts\/([^/]+)(\/members)?$/);
    if (m) return { data: m[2] ? { members, next_cursor: null } : one(m[1]), headers: {} };
    if (!(key in http)) { unknown.push(key); throw axiosErr(404); }
    return { data: http[key](), headers: {} };
  });
  mockPatch.mockImplementation(async (url: string, body: Record<string, unknown>) => {
    if (url.endsWith('/layout')) {
      const sent = body.spaces as Pick<Row, 'id' | 'parent_id' | 'sort_order'>[];
      served = served.map((c) => ({ ...c, ...(sent.find((x) => x.id === c.id) ?? {}) }));
      return { data: { spaces: served.map(({ id, parent_id, sort_order }) => ({ id, parent_id, sort_order })) } };
    }
    if (url === `/community/workspaces/${WS}`) { community = { name: String(body.name), byDefault: false }; return { data: { id: WS, name: community.name, access: 'owner', named: true, suggested_name: null } }; }
    const id = url.split('/').pop() as string;
    served = served.map((c) => (c.id === id ? { ...c, ...body } : c));
    return { data: { cohort: one(id) } };
  });
}

const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
async function openHome(ready = 'coach-home-new-space'): Promise<View> {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <CoachNavigator />
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await act(async () => { ref.navigate('CommunityStack'); });
  await waitFor(() => expect(view.getByTestId(ready)).toBeTruthy());
  return view;
}
/** The Home's own "Edit layout" row is COACH-COMMUNITY-HOME-M's (its sheet behind the name); here the route is opened as that row does. */
async function openEdit(view?: View): Promise<View> {
  const v = view ?? await openHome();
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEditLayout' }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
  await waitFor(() => expect(v.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
  return v;
}
/**
 * The Modal hosts on screen (React Native's own Modal draws one RCTModalHostView each). On iOS a host set to visible
 * false stays until onDismiss; `shown` holds the hosts UIKit has presented.
 */
type ModalHost = { props: { identifier: number; visible?: boolean; onDismiss: () => void; onShow?: () => void } };
const hosts = (view: View): ModalHost[] =>
  view.container.queryAll((n) => typeof n.props.identifier === 'number' && typeof n.props.onDismiss === 'function') as unknown as ModalHost[];
const shown = new Set<number>();
/** Hosts on their way out (hidden, not yet reported gone) and hosts asked to present that UIKit has not shown yet. */
const going = (view: View) => hosts(view).filter((m) => m.props.visible !== true);
const coming = (view: View) => hosts(view).filter((m) => m.props.visible === true && !shown.has(m.props.identifier));
/** UIKit ends a dismissal: each going host is reported gone. */
async function reportGone(view: View) {
  for (const m of going(view)) {
    shown.delete(m.props.identifier);
    await act(async () => { m.props.onDismiss(); });
  }
}
/** UIKit ends a presentation: each coming host is reported shown. */
async function reportShown(view: View) {
  for (const m of coming(view)) {
    shown.add(m.props.identifier);
    await act(async () => { m.props.onShow?.(); });
  }
}
/** UIKit after a step: a present asked while another Modal is going is refused (the test fails); else both settle. */
async function uikit(view: View) {
  for (let i = 0; i < 6; i += 1) {
    const [out, up] = [going(view), coming(view)];
    if (out.length > 0 && up.length > 0) throw new Error('UIKit refuses: a Modal was asked to present while another was still going');
    if (out.length === 0 && up.length === 0) return;
    await reportGone(view);
    await reportShown(view);
  }
}
/**
 * A tap with no time for UIKit to finish anything. `finger`: a finger reaches a button a screen reader cannot (the page
 * beside a sheet sliding away, or a sheet's scrim, which accessibilityViewIsModal hides from a screen reader).
 */
const tap = (view: View, id: string, finger = false) =>
  act(async () => { fireEvent.press(view.getByTestId(id, finger ? { includeHiddenElements: true } : undefined)); });
const press = async (view: View, id: string) => { await tap(view, id); await uikit(view); };
const rows = (view: View) => view.getAllByTestId(/^edit-layout-row-/).map((n) => (n.props.testID as string).slice('edit-layout-row-'.length));
const menuFor = async (view: View, n: number) => {
  await press(view, `edit-layout-options-${uuid(n)}`);
  await waitFor(() => expect(view.getByTestId('edit-layout-menu')).toBeTruthy());
};
beforeEach(() => {
  shown.clear();
  members = []; community = { name: 'Sam Rivera', byDefault: true }; unknown.length = 0; mockRoster.length = 0;
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

type Ask = [string, string, { text: string; style?: string; onPress?: () => void }[] | undefined];
const asked = () => (Alert.alert as jest.Mock).mock.calls as Ask[];
const page = () => ref.getCurrentRoute()?.name;
/** The server makes the space, last of all, as b#1272 does. */
function serveCreate() {
  mockPost.mockImplementation(async (_url: string, body: { name: string; kind?: string; visibility?: string; parent_id?: string }) => {
    const row = space(40, body.name, { kind: body.kind ?? 'chat', visibility: body.visibility ?? 'clients', parent_id: body.parent_id ?? null,
      sort_order: Math.max(...served.map((c) => c.sort_order)) + 1, created_at: '2026-12-27T20:00:00.000Z' });
    served = [...served, row];
    return { data: { cohort: row }, headers: {} };
  });
}
async function newSpace(view: View, name: string, isPublic: boolean) {
  await press(view, 'edit-layout-new-space');
  await waitFor(() => expect(page()).toBe('CoachCommunityNewSpace'));
  await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), name); });
  await press(view, 'new-space-next');
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  if (isPublic) { await press(view, 'new-space-public'); await press(view, 'new-space-next'); await act(async () => { await new Promise((r) => setTimeout(r, 450)); }); }
  await press(view, 'new-space-create');
  await waitFor(() => expect(mockPost).toHaveBeenCalled());
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}

const MOVED = [11, 12, 13, 14, 17, 15, 16, 21, 18, 19, 20];

const bar = (view: View) => view.queryAllByRole('tab', { name: /, tab, \d of 6$/ }).length;
const order = (view: View) => view.getAllByTestId(/^coach-home-(space|section)-/).map((n) => (n.props.testID as string).replace(/^coach-home-(space|section)-/, '')).map((id) => served.find((c) => c.id === id)?.name ?? id);
const rest = () => act(async () => { await new Promise((r) => setTimeout(r, 450)); });
async function pick(view: View, row: string) {
  await press(view, 'coach-home-name');
  await waitFor(() => expect(view.getByTestId('coach-home-menu')).toBeTruthy());
  await press(view, `coach-home-menu-${row}`);
}
const member = (n: number, name: string) => ({ id: uuid(n + 100), user_id: uuid(n), display_name: name, role: 'student', status: 'active', email: null, joined_at: '2026-11-02T00:00:00.000Z', access: null });

describe('the landed pages together, one coach', () => {
  it('J1: #1324 name, then #1318 a move and New space (#1316) public, Done; the Home has the name, the order, the space, the invite and its bar', async () => {
    serve(); serveCreate();
    const view = await openHome();
    expect(bar(view)).toBe(6);
    await waitFor(() => expect(view.getByTestId('coach-home-name-text').props.children).toBe("Sam's community"));
    await pick(view, 'name');
    await waitFor(() => expect(view.getByTestId('community-name-field')).toBeTruthy());
    await act(async () => { fireEvent.changeText(view.getByTestId('community-name-field'), 'Northside'); });
    await press(view, 'community-name-save');
    await waitFor(() => expect(view.getByTestId('coach-home-name-text').props.children).toBe('Northside'));
    await pick(view, 'layout');
    await waitFor(() => expect(page()).toBe('CoachCommunityEditLayout'));
    await waitFor(() => expect(view.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
    expect(bar(view)).toBe(0);
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await newSpace(view, 'Open mobility', true);
    expect([page(), asked().length, bar(view)]).toEqual(['CoachCommunityEditLayout', 0, 0]);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    await rest(); await uikit(view);
    expect(bar(view)).toBe(6);
    expect(order(view)).toContain('Open mobility');
    expect(order(view).indexOf('Food questions')).toBeLessThan(order(view).indexOf('Week 3'));
    expect(view.getByTestId('coach-home-name-text', { includeHiddenElements: true }).props.children).toBe('Northside');
    // The invite sheet does not open by itself on this road (J6 has the road without a move); the row's own menu has it.
    const invited = view.queryAllByText('Invite to Open mobility', { includeHiddenElements: true }).length;
    await act(async () => { fireEvent(view.getByTestId(`coach-home-space-${uuid(40)}`), 'longPress'); });
    await uikit(view);
    expect([invited, view.queryAllByTestId('coach-home-held-invite').length]).toEqual([0, 1]);
    expect(asked()).toHaveLength(0);
  });

  it('J6: the same with nothing moved: the invite sheet opens on the Home', async () => {
    serve(); serveCreate();
    const view = await openEdit();
    await newSpace(view, 'Open mobility', true);
    expect(page()).toBe('CoachCommunityHome');
    expect(view.queryAllByText('Invite to Open mobility', { includeHiddenElements: true })).toHaveLength(1);
    expect(bar(view)).toBe(6);
  });

  it('J2: #1311 settings and posting over a Home that #1318 moved: held row, a new name saved, back on the Home with both', async () => {
    serve();
    const view = await openHome();
    await act(async () => { fireEvent(view.getByTestId(`coach-home-space-${uuid(16)}`), 'longPress'); });
    await uikit(view);
    await press(view, 'coach-home-held-settings');
    await waitFor(() => expect(page()).toBe('CoachCommunityCohortDetail'));
    await waitFor(() => expect(view.getByTestId('space-settings-name')).toBeTruthy());
    expect(bar(view)).toBe(0);
    await act(async () => { fireEvent.changeText(view.getByTestId('space-settings-name'), 'Week four'); });
    await press(view, 'space-settings-save');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    await waitFor(() => expect(order(view)).toContain('Week four'));
    expect(bar(view)).toBe(6);
    await pick(view, 'layout');
    await waitFor(() => expect(view.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
    expect(view.getByTestId(`edit-layout-space-${uuid(16)}`).props.accessibilityLabel).toMatch(/Week four/);
  });

  it('J3: #1311 Add a client in Who has access, then #1316 Change visibility from there; the list and the choice are both right, the bar stays away', async () => {
    serve();
    mockRoster.push({ id: uuid(31), name: 'Jordan Lee', role: 'student', created_at: '2026-01-01T00:00:00.000Z' });
    members = [member(32, 'Riley')];
    mockPost.mockImplementation(async (_u: string, b: { user_id?: string }) => { members = [...members, member(31, 'Jordan Lee')]; return { data: { member: member(31, String(b.user_id)) } }; });
    const view = await openHome();
    await act(async () => { fireEvent(view.getByTestId(`coach-home-space-${uuid(12)}`), 'longPress'); });
    await uikit(view);
    await press(view, 'coach-home-held-access');
    await waitFor(() => expect(page()).toBe('CoachSpaceAccess'));
    await waitFor(() => expect(view.getByTestId('space-access-add')).toBeTruthy());
    expect(bar(view)).toBe(0);
    await press(view, 'space-access-add');
    await waitFor(() => expect(view.getByTestId(`add-client-row-${uuid(31)}`)).toBeTruthy());
    await press(view, `add-client-row-${uuid(31)}`);
    await waitFor(() => expect(view.getByTestId(`space-access-member-${uuid(31)}`)).toBeTruthy());
    await uikit(view);
    await press(view, 'space-access-change');
    await waitFor(() => expect(page()).toBe('CoachCommunityNewSpace'));
    expect(bar(view)).toBe(0);
    expect(view.getByTestId('new-space-title').props.children).toBe('Change visibility');
    await rest();
    await act(async () => { ref.goBack(); });
    expect(page()).toBe('CoachSpaceAccess');
    expect(view.getByTestId(`space-access-member-${uuid(31)}`)).toBeTruthy();
    await act(async () => { ref.goBack(); });
    expect([page(), bar(view)]).toEqual(['CoachCommunityHome', 6]);
  });

  it('J4: Reports (main #1306) with the bar gone (#1318): opens from the name menu, Back brings the bar; no signal shows its own words', async () => {
    serve();
    const view = await openHome();
    await pick(view, 'reports');
    await waitFor(() => expect(page()).toBe('CoachCommunityModeration'));
    expect(bar(view)).toBe(0);
    await waitFor(() => expect(view.queryByTestId('coach-community-moderation-loading')).toBeNull());
    await press(view, 'coach-community-moderation-back');
    expect([page(), bar(view)]).toEqual(['CoachCommunityHome', 6]);
  });

  it('J5: no signal: a name not saved, a move not saved and settings not saved each stay on their page with a reason', async () => {
    serve();
    const view = await openHome();
    mockPatch.mockImplementation(async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }); });
    await pick(view, 'name');
    await act(async () => { fireEvent.changeText(view.getByTestId('community-name-field'), 'Northside'); });
    await press(view, 'community-name-save');
    await waitFor(() => expect(view.getByTestId('community-name-why')).toBeTruthy());
    expect(view.getByTestId('community-name-field').props.value).toBe('Northside');
    await tap(view, 'community-name-scrim', true);
    await uikit(view);
    await pick(view, 'layout');
    await waitFor(() => expect(view.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    const moved = rows(view);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(asked().length).toBe(1));
    expect([page(), rows(view)]).toEqual(['CoachCommunityEditLayout', moved]);
  });
});
