/**
 * COACH-SPACE-SETTINGS-M (203-D62, #203-E124; drawings C6CHAT-S-V2 S2_k03_rename and S2_k05_posting): Space settings
 * and Posting, opened in the real coach Community stack with every switch on ([R27]). S1: with the S v2 Home on, the
 * CoachCommunityCohortDetail route (the coach chat's info button, CommunitySpaceChatScreen.tsx:394, and the Home's space
 * row with the chat off) opens Space settings. The Members row opens Who has access, the one list of who is in the space.
 * The numbers are the approved picture's (coach_7_settings, GOAL 13): fields 52, corner 12, the edge 1.5 forest only on
 * the one typed in; rows 48; Save changes 52, 16 from both sides.
 * Each save goes through the real API module, so each case reads the exact PATCH the server gets.
 *
 * The server is mocked at COACH-SPACE-SETTINGS-BE's CONTRACT (b#1275, 7360258456): GET /community/cohorts/:id (today's
 * fields plus is_default_space and replies_enabled), its roster, and PATCH /community/cohorts/:id. FIX-CSSM-1 (owner
 * 203-D80, #ALM-E59): members messaging each other is an app default, not the coach's switch, so these pages never read
 * or write the community (/community/workspaces/:id); the mock still answers that route, so a page that asked would show.
 * 203-D72 op 1: the line under Only you follows Replies in threads.
 * Stubbed as in D10CNewSpace.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names and counts are made up.
 */
import React from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describeCommunityFailure } from '../../../api/communityErrors';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
const mockGet = jest.fn();
const mockPatch = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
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
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
const KEEP = ['/CoachSpacesHomeScreen', '/CoachSpaceSettingsScreen', '/CoachSpacePostingScreen', '/CoachNewSpaceScreen', '/CoachEditLayoutScreen', '/CoachSpaceAccessScreen', '/CoachCommunityInboxScreen', '/CoachCommunityModerationScreen', '/CoachCommunityEventsScreen', '/CoachDmListScreen', '/CoachCommunityCohortDetailScreen'];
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
const SPACES = [
  { id: ANN, workspace_id: WS, name: 'Announcements', member_count: 3, kind: 'announcement', visibility: 'clients', unread_count: 0 },
  { id: uuid(12), workspace_id: WS, name: 'Everyone', member_count: 3, kind: 'chat', visibility: 'clients', unread_count: 0 },
];
/** GET /community/cohorts/:id for the coach (community-cohort.dto.ts CommunityCohortResponseSchema, plus b#1275's two
 * fields under their CONTRACT names, is_default_space and replies_enabled). */
const space = (extra: Record<string, unknown> = {}) => ({
  feature_flag_state: 'enabled', id: ANN, workspace_id: WS, name: 'Announcements', is_default: true, kind: 'announcement',
  posting_policy: 'coach', visibility: 'clients', description: 'Updates from Sam. Reply in a thread.', package_ids: [],
  member_count: 3, created_at: '2026-11-01T00:00:00.000Z', my_membership: null, is_default_space: true, replies_enabled: true,
  ...extra,
});
/** 203-D72 op 1 (owner-approved words): the line under Only you, with Replies in threads on and off. */
const LINE_REPLIES_ON = 'Only you post. Members react and reply in threads.';
const LINE_REPLIES_OFF = 'Only you post. Members react.';
/** The community route: no page here may ask for it (203-D80). Its own /dms list is the Home's, not this. */
const COMMUNITY_URL = `/community/workspaces/${WS}`;
const communityCalls = (mock: jest.Mock) => mock.mock.calls.filter(([u]) => String(u).split('?')[0] === COMMUNITY_URL);
const member = (n: number, role: 'student' | 'coach', name: string) => ({
  user_id: uuid(n), display_name: name, role, status: 'active', email: null, joined_at: '2026-11-01T00:00:00.000Z',
});
const ROSTER = { members: [member(90, 'coach', 'Sam Rivera'), member(91, 'student', 'Ana Ruiz'), member(92, 'student', 'Ben Ode')], next_cursor: null };
const WORKSPACE = { feature_flag_state: 'enabled', id: WS, name: 'Strong with Sam', dm_enabled_default: true };
const axiosErr = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
function serve(extra: Record<string, Answer> = {}) {
  http = { '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: SPACES },
    [`/community/cohorts/${ANN}`]: space(), [`/community/cohorts/${ANN}/members`]: ROSTER,
    [`/community/workspaces/${WS}`]: WORKSPACE, ...extra };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = typeof a === 'function' ? (a as () => unknown)() : a;
    if (value instanceof Error) throw value;
    return { data: value, headers: {} };
  });
}
/** PATCH answers: the cohort's admin view (community-cohort.dto.ts CommunityCohortAdminSchema); the workspace branch stays
 * as a tripwire (203-D80: no page here may write it). */
function patchOk() {
  mockPatch.mockImplementation(async (url: string, body: Record<string, unknown>) => {
    if (url === `/community/workspaces/${WS}`) return { data: { workspace: { ...WORKSPACE, ...body } } };
    return { data: { cohort: { ...space(), ...body } } };
  });
}

const Root = createNativeStackNavigator();
/** A fresh container ref per render: a ref kept from an unmounted container still answers with its old route. */
let ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
async function openStack(): Promise<View> {
  ref = createNavigationContainerRef<ParamListBase>();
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
  return view;
}
/** The coach chat's info button and the Home's space row open this route with these params. */
async function openSettings(): Promise<View> {
  const view = await openStack();
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityCohortDetail', params: { cohortId: ANN, cohortName: 'Announcements' } }); });
  await waitFor(() => expect(view.getByTestId('space-settings-name').props.value).toBe('Announcements'));
  return view;
}
async function openPosting(): Promise<View> {
  const view = await openSettings();
  await press(view, 'space-settings-row-post');
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpacePosting'));
  await waitFor(() => expect(view.getByTestId('posting-coach')).toBeTruthy());
  return view;
}
/** Posting opened straight from the route, so its own read is the first one (no Space settings before it). */
async function openPostingDirect(): Promise<View> {
  const view = await openStack();
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachSpacePosting', params: { cohortId: ANN } }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpacePosting'));
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const type = (view: View, id: string, text: string) => act(async () => { fireEvent.changeText(view.getByTestId(id), text); });
/** The switch itself is hidden from screen readers (its row is the switch), so it is found with the hidden elements. */
const sw = (view: View, id: string) => view.getByTestId(id, { includeHiddenElements: true });
const flip = (view: View, id: string, on: boolean) => act(async () => { fireEvent(sw(view, id), 'valueChange', on); });
const disabled = (view: View, id: string) => view.getByTestId(id).props.accessibilityState?.disabled === true;
type Host = { parent: Host | null; props: { testID?: string; style?: unknown; contentContainerStyle?: unknown } };
type Css = Record<string, number | string | undefined>;
const css = (node: Host): Css => (StyleSheet.flatten(typeof node.props.style === 'function' ? undefined : (node.props.style as object)) ?? {}) as Css;
const look = (view: View, id: string): Css => css(view.getByTestId(id) as unknown as Host);
/** How far a part stands from the page's side: every margin and inner space between it and the page. */
function fromSide(view: View, id: string, page: string): number {
  let far = 0;
  for (let n = view.getByTestId(id) as unknown as Host | null, first = true; n && n.props.testID !== page; n = n.parent, first = false) {
    const c = css(n);
    const held = (StyleSheet.flatten(n.props.contentContainerStyle as object) ?? {}) as Css; // a scroll area's inner space
    far += Number(c.marginHorizontal ?? 0) + (first ? 0 : Number(c.paddingHorizontal ?? 0) + Number(held.paddingHorizontal ?? 0));
  }
  return far;
}
const ROWS = /^space-settings-row-[a-z]+$/;
/** Neither page says the team's own word for a space, in sight or to a screen reader. */
const saysCohort = (view: View) => view.queryAllByText(/cohort/i).length + view.queryAllByLabelText(/cohort/i).length;

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  patchOk();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());


// LO walk: everything the old Home and the old list of cohorts did, done from the one page, by taps alone.
const route = () => ref.getCurrentRoute()?.name;
const goBack = () => act(async () => { ref.goBack(); });
const calm = () => act(async () => { for (let i = 0; i < 25; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const FLAG = { id: uuid(70), workspace_id: WS, cohort_id: ANN, post_id: uuid(71), comment_id: null, reason: 'spam', created_at: '2026-12-01T00:00:00.000Z', status: 'open' };
async function menuTo(view: View, key: string) {
  await press(view, 'coach-home-name'); await calm();
  await press(view, `coach-home-menu-${key}`);
  await calm();
}
describe.each([
  ['the store build', {}],
  ['both switches off', { communityHomeV2: false, communitySpaceChat: false }],
])('the walk: %s', (_n, off) => {
  beforeEach(() => { Object.assign(mockFlags, off); });
  it('the menu behind the name leads to Inbox, Direct messages, Events, Reports and Edit layout, each a page with a way back to the one Home', async () => {
    serve();
    const view = await openStack(); await calm();
    expect(view.getByTestId('coach-home')).toBeTruthy();
    const seen: string[] = [];
    for (const key of ['inbox', 'dms', 'events', 'reports', 'layout']) {
      await menuTo(view, key);
      seen.push(String(route()));
      expect(view.queryAllByText(/^cohorts?$/i)).toEqual([]);
      await goBack(); await calm();
      expect(route()).toBe('CoachCommunityHome');
    }
    expect(seen).toEqual(['CoachCommunityInbox', 'CoachCommunityDmList', 'CoachCommunityEvents', 'CoachCommunityModeration', 'CoachCommunityEditLayout']);
    const stack = (ref.getRootState().routes[0].state as { routes: { name: string }[] }).routes.map((r) => r.name);
    expect(stack).toEqual(['CoachCommunityHome']);
  });
  it('a new space from the plus; a space row; its settings, then who is in it', async () => {
    serve();
    const view = await openStack(); await calm();
    await press(view, 'coach-home-new-space'); await calm();
    expect(route()).toBe('CoachCommunityNewSpace');
    await goBack(); await calm();
    await press(view, `coach-home-space-${ANN}`); await calm();
    expect(route()).toBe('communitySpaceChat' in off ? 'CoachCommunityCohortDetail' : 'CommunitySpaceChat');
    if (!('communitySpaceChat' in off)) {
      await goBack();
      await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityCohortDetail', params: { cohortId: ANN, cohortName: 'Announcements' } }); });
    }
    await waitFor(() => expect(view.getByTestId('space-settings-row-members')).toBeTruthy());
    expect(view.getByTestId('space-settings-row-members').props.accessibilityLabel).toBe('Members, 2 clients');
    await press(view, 'space-settings-row-members'); await calm();
    expect(route()).toBe('CoachSpaceAccess');
    expect(view.getByText('Ana Ruiz')).toBeTruthy();
    expect(view.getByLabelText('Add a client')).toBeTruthy();
    expect(view.queryAllByText(/cohort/i)).toEqual([]);
  });
  it('no spaces yet, and a failed read: a page with a way on, never the old words', async () => {
    serve({ '/community/cohorts': { cohorts: [] } });
    const view = await openStack(); await calm();
    expect(view.getByTestId('coach-home-new-space')).toBeTruthy();
    expect(view.queryAllByText(/cohort/i)).toEqual([]);
    await act(async () => { view.unmount(); });
    serve({ '/community/cohorts': () => { throw axiosErr(500); } });
    const v2 = await openStack(); await calm();
    expect(v2.getByTestId('coach-home-retry')).toBeTruthy();
    expect(v2.queryAllByText(/cohort/i)).toEqual([]);
    await menuTo(v2, 'reports');
    expect(route()).toBe('CoachCommunityModeration');
  });
  it('a space that is gone while the coach has the app open', async () => {
    serve({ [`/community/cohorts/${ANN}`]: () => { throw axiosErr(404, { code: 'community.cohort.not_found', message: 'x' }); }, [`/community/cohorts/${ANN}/members`]: () => { throw axiosErr(404, { code: 'community.cohort.not_found', message: 'x' }); } });
    const view = await openStack(); await calm();
    for (const screen of ['CoachCommunityCohortDetail', 'CoachSpaceAccess', 'CoachSpacePosting', 'CoachSpaceMembers']) {
      await act(async () => { ref.navigate('CommunityStack', { screen, params: { cohortId: ANN, cohortName: 'Announcements' } }); }); await calm();
      const words = view.queryAllByText(/cohort|contact your coach/i).map((n) => String(n.props.children));
      process.stderr.write(`GONE ${screen}: ${JSON.stringify(words)}\n`);
      await goBack(); await calm();
    }
  });
});
