/**
 * COACH-SPACE-SETTINGS-M (203-D62, #203-E124; drawings C6CHAT-S-V2 S2_k03_rename and S2_k05_posting): Space settings
 * and Posting, opened in the real coach Community stack with every switch on ([R27]). S1: with the S v2 Home on, the
 * CoachCommunityCohortDetail route (the coach chat's info button, CommunitySpaceChatScreen.tsx:394, and the Home's space
 * row with the chat off) opens Space settings; the old roster page is CoachSpaceMembers, opened by the Members row.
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
import { Alert } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describeCommunityFailure } from '../../../api/communityErrors';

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
      default: () => require('react').createElement(require('react-native').Text, null, label),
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


// ---- LS-CCWM-3 probe (a lens's throwaway file, never on a PR branch): the path 1d through the real pages ----
// The real first-run Home, Space settings and Posting; a server that keeps what the PATCH sets and answers first_run
// until the coach writes (backend community.repository.ts coachFirstRun: a Who can post change does not end it).
const P_ONLY_YOU = 'Only you post. Members react and reply in threads.';
const P_SHORT = 'Only you post. Members react.';
const P_EVERYONE = 'Everyone in the space can post.';
const P_ALL = uuid(12);
type Stored = { posting_policy: string; replies_enabled: boolean };
function serveFirstRun(stored: Stored) {
  const row = () => ({ id: ANN, workspace_id: WS, name: 'Announcements', member_count: 3, is_default: true, kind: 'announcement',
    visibility: 'clients', unread_count: 0, is_default_space: true, ...stored });
  const everyone = { id: P_ALL, workspace_id: WS, name: 'Everyone', member_count: 3, is_default: false, kind: 'chat', posting_policy: 'all',
    visibility: 'clients', unread_count: 0, is_default_space: true, replies_enabled: true };
  serve({ '/community/me': { ...ME, first_run: true }, '/community/cohorts': () => ({ cohorts: [row(), everyone] }),
    [`/community/cohorts/${ANN}`]: () => space({ ...stored }) });
}
const savesTo = (stored: Stored, fail?: () => boolean) => mockPatch.mockImplementation(async (_url: string, body: Record<string, unknown>) => {
  if (fail?.()) throw axiosErr(500);
  Object.assign(stored, body);
  return { data: { cohort: { ...space(), ...stored } } };
});
const meReads = () => mockGet.mock.calls.filter(([url]) => String(url).split('?')[0] === '/community/me').length;
const annRow = (view: View) => view.getByTestId(`coach-welcome-space-${ANN}`);
const annLabel = (view: View) => view.getByTestId(`coach-welcome-open-${ANN}`).props.accessibilityLabel;
async function toPosting(view: View) {
  await press(view, `coach-welcome-rename-${ANN}`);
  await waitFor(() => expect(view.getByTestId('space-settings-name').props.value).toBe('Announcements'));
  await press(view, 'space-settings-row-post');
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpacePosting'));
  await waitFor(() => expect(view.getByTestId('posting-coach')).toBeTruthy());
}
async function backHome(view: View) {
  if (ref.getCurrentRoute()?.name === 'CoachSpacePosting') await press(view, 'posting-back');
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
  await press(view, 'space-settings-back');
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
}

describe('LS-CCWM-3 probe 1d: Rename, Posting, Who can post, Save, Back on the first-run Home', () => {
  it('All members, Back: the card stays up and reads and speaks Everyone; Only you again: the Only you line returns', async () => {
    const stored: Stored = { posting_policy: 'coach', replies_enabled: true };
    serveFirstRun(stored);
    savesTo(stored);
    const view = await openStack();
    await waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
    expect(within(annRow(view)).getByText(P_ONLY_YOU)).toBeTruthy();
    expect(annLabel(view)).toBe(`Announcements, Default space, ${P_ONLY_YOU}`);

    await toPosting(view);
    await press(view, 'posting-all');
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(mockPatch.mock.calls.map(([u, b]) => [u, b])).toEqual([[`/community/cohorts/${ANN}`, { posting_policy: 'all' }]]);
    const before = meReads();
    await backHome(view);
    await waitFor(() => expect(meReads()).toBe(before + 1)); // R2: the return re-reads /me; the server still says first_run
    await waitFor(() => expect(within(annRow(view)).getByText(P_EVERYONE)).toBeTruthy());
    expect(view.getByTestId('coach-welcome-card')).toBeTruthy();
    for (const other of [P_ONLY_YOU, P_SHORT]) expect(within(annRow(view)).queryByText(other)).toBeNull();
    expect(annLabel(view)).toBe(`Announcements, Default space, ${P_EVERYONE}`);

    await toPosting(view);
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: true });
    await press(view, 'posting-coach');
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(mockPatch.mock.calls[1]?.[1]).toEqual({ posting_policy: 'coach' });
    await backHome(view);
    await waitFor(() => expect(within(annRow(view)).getByText(P_ONLY_YOU)).toBeTruthy());
    expect(within(annRow(view)).queryByText(P_EVERYONE)).toBeNull();
    expect(annLabel(view)).toBe(`Announcements, Default space, ${P_ONLY_YOU}`);
    expect(view.getByTestId('coach-welcome-card')).toBeTruthy();
  });

  it('the hard case: All members with Replies off in one save, Back: Everyone (never "Only you post. Members react.")', async () => {
    const stored: Stored = { posting_policy: 'coach', replies_enabled: true };
    serveFirstRun(stored);
    savesTo(stored);
    const view = await openStack();
    await waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
    await toPosting(view);
    await flip(view, 'posting-switch-replies', false);
    await press(view, 'posting-all');
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(stored).toEqual({ posting_policy: 'all', replies_enabled: false });
    await backHome(view);
    await waitFor(() => expect(within(annRow(view)).getByText(P_EVERYONE)).toBeTruthy());
    for (const other of [P_ONLY_YOU, P_SHORT]) expect(within(annRow(view)).queryByText(other)).toBeNull();
    expect(annLabel(view)).toBe(`Announcements, Default space, ${P_EVERYONE}`);
  });

  it('cancel: All members picked, Back with no Save: no PATCH, and the line stays Only you', async () => {
    const stored: Stored = { posting_policy: 'coach', replies_enabled: true };
    serveFirstRun(stored);
    savesTo(stored);
    const view = await openStack();
    await waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
    await toPosting(view);
    await press(view, 'posting-all');
    await backHome(view);
    expect(mockPatch).not.toHaveBeenCalled();
    await waitFor(() => expect(within(annRow(view)).getByText(P_ONLY_YOU)).toBeTruthy());
    expect(annLabel(view)).toBe(`Announcements, Default space, ${P_ONLY_YOU}`);
  });

  it('error: a failed save changes nothing on the server, so after Back the line still says Only you', async () => {
    const stored: Stored = { posting_policy: 'coach', replies_enabled: true };
    serveFirstRun(stored);
    savesTo(stored, () => true);
    const view = await openStack();
    await waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
    await toPosting(view);
    await press(view, 'posting-all');
    await press(view, 'posting-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(ref.getCurrentRoute()?.name).toBe('CoachSpacePosting');
    await backHome(view);
    await waitFor(() => expect(within(annRow(view)).getByText(P_ONLY_YOU)).toBeTruthy());
    expect(within(annRow(view)).queryByText(P_EVERYONE)).toBeNull();
    expect(annLabel(view)).toBe(`Announcements, Default space, ${P_ONLY_YOU}`);
  });

  it('offline after the save: the list re-read fails, the cached row stays and the card with it (no blank, no wrong page)', async () => {
    const stored: Stored = { posting_policy: 'coach', replies_enabled: true };
    serveFirstRun(stored);
    savesTo(stored);
    const view = await openStack();
    await waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
    await toPosting(view);
    await press(view, 'posting-all');
    http['/community/cohorts'] = axiosErr(503);
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    await backHome(view);
    expect(view.getByTestId('coach-welcome-card')).toBeTruthy();
    expect(within(annRow(view)).getByText(P_ONLY_YOU)).toBeTruthy(); // the last answer the phone holds
    // The list answers again (a pull): the saved value shows.
    http['/community/cohorts'] = () => ({ cohorts: [{ id: ANN, workspace_id: WS, name: 'Announcements', member_count: 3, is_default: true,
      kind: 'announcement', visibility: 'clients', unread_count: 0, is_default_space: true, ...stored }] });
    await act(async () => { view.getByTestId('coach-welcome-list').props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(within(annRow(view)).getByText(P_EVERYONE)).toBeTruthy());
  });
});
