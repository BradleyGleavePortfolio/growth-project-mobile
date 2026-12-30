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
import { clearUserCache, setUserCache } from '../../../lib/userCache';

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

describe('S1: the entry', () => {
  it('CoachCommunityCohortDetail opens Space settings (k03)', async () => {
    serve();
    const view = await openSettings();
    expect(view.getByTestId('space-settings-title').props.children).toBe('Space settings');
  });

  it('with both of the client\'s switches off too (COACH-OLD-PAGES-M)', async () => {
    mockFlags.communityHomeV2 = false;
    mockFlags.communitySpaceChat = false;
    serve();
    const view = await openSettings();
    expect(view.getByTestId('coach-space-settings')).toBeTruthy();
  });
});

describe('K1: Space settings as k03 draws it', () => {
  it.each([
    ['Announcements', true],
    ['Everyone', true],
    ['a space the coach made', false],
  ])('#DYN-E88 "this has tons of excess garbage going on specific to tgp": %s has its name, its description and three rows with their values; no "Default space" tag, no line under the name, no Notifications row', async (_which, atSetup) => {
    serve({ [`/community/cohorts/${ANN}`]: space({ is_default_space: atSetup, is_default: atSetup }) });
    const view = await openSettings();
    expect(view.getByText('Space name')).toBeTruthy();
    expect(view.getByTestId('space-settings-name').props.maxLength).toBe(120);
    expect(view.queryByText('Default space')).toBeNull();
    expect(view.queryByText('Every client starts here. Rename it any time.')).toBeNull();
    expect(view.getByText('Description')).toBeTruthy();
    expect(view.getByTestId('space-settings-description').props.value).toBe('Updates from Sam. Reply in a thread.');
    expect(view.getByTestId('space-settings-row-visibility').props.accessibilityLabel).toBe('Visibility, All my clients');
    expect(view.getByTestId('space-settings-row-post').props.accessibilityLabel).toBe('Who can post, Only you');
    // The roster's clients: the coach is a member too, so the count is never member_count.
    expect(view.getByTestId('space-settings-row-members').props.accessibilityLabel).toBe('Members, 2 clients');
    expect(view.queryByText('Notifications')).toBeNull();
    expect(view.queryByText('Every new message')).toBeNull();
    expect(view.getAllByTestId(ROWS)).toHaveLength(3);
    expect(saysCohort(view)).toBe(0);
    expect(disabled(view, 'space-settings-save')).toBe(true);
  });

  it('each row has a sign of its own: an eye for Visibility, a speaker for Who can post, people for Members', async () => {
    serve();
    const view = await openSettings();
    const sign = (row: string, name: string) => within(view.getByTestId(`space-settings-row-${row}`)).queryByTestId(`glyph-${name}`, { includeHiddenElements: true });
    expect([sign('visibility', 'eye'), sign('post', 'mega'), sign('members', 'people')].map(Boolean)).toEqual([true, true, true]);
    expect(sign('visibility', 'people')).toBeNull();
  });

  it('the forest edge stands on the field that is typed in, and on no other', async () => {
    serve();
    const view = await openSettings();
    const edge = (id: string) => [look(view, id).borderWidth, look(view, id).borderColor];
    const rest = [1, '#C9D8CD'];
    const typedIn = [1.5, '#2C4A36'];
    expect([edge('space-settings-name'), edge('space-settings-description')]).toEqual([rest, rest]);
    await act(async () => { fireEvent(view.getByTestId('space-settings-name'), 'focus'); });
    expect([edge('space-settings-name'), edge('space-settings-description')]).toEqual([typedIn, rest]);
    await act(async () => { fireEvent(view.getByTestId('space-settings-name'), 'blur'); fireEvent(view.getByTestId('space-settings-description'), 'focus'); });
    expect([edge('space-settings-name'), edge('space-settings-description')]).toEqual([rest, typedIn]);
  });

  it('the sizes of the picture: fields 52 and 76 with corner 12, rows 48, Save changes 52 with corner 12 and as far from the sides as the fields, 16', async () => {
    serve();
    const view = await openSettings();
    const { minHeight: name, borderRadius: corner } = look(view, 'space-settings-name');
    expect([name, corner, look(view, 'space-settings-description').minHeight]).toEqual([52, 12, 76]);
    expect(look(view, 'space-settings-row-visibility').minHeight).toBe(48);
    const save = look(view, 'space-settings-save');
    expect([save.minHeight, save.borderRadius]).toEqual([52, 12]);
    expect([fromSide(view, 'space-settings-name', 'coach-space-settings'), fromSide(view, 'space-settings-save', 'coach-space-settings')]).toEqual([16, 16]);
  });

  it.each([
    ['ios', 'chevL', 'center'],
    ['android', 'arrowL', 'left'],
  ] as const)('the top bar on %s: Back is the %s sign and the title stands %s', async (os, sign, at) => {
    const was = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    try {
      serve();
      const view = await openSettings();
      expect(within(view.getByTestId('space-settings-back')).queryByTestId(`glyph-${sign}`, { includeHiddenElements: true })).toBeTruthy();
      expect(look(view, 'space-settings-title').textAlign).toBe(at);
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => was });
    }
  });

  // One render per case: a second stack rendered in the same case after unmount() never becomes ready in this harness.
  it.each([
    ['package', 'Visibility, Included with a package'],
    ['public', 'Visibility, Public on TGP'],
    ['members', 'Visibility'],
  ])('Visibility reads the space: %s reads "%s"', async (visibility, label) => {
    serve({ [`/community/cohorts/${ANN}`]: space({ visibility, package_ids: visibility === 'package' ? ['pkg-1'] : [] }) });
    const view = await openSettings();
    expect(view.getByTestId('space-settings-row-visibility').props.accessibilityLabel).toBe(label);
  });

  it('one client reads "1 client"; All members reads on Who can post', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ posting_policy: 'all' }),
      [`/community/cohorts/${ANN}/members`]: { members: [member(90, 'coach', 'Sam Rivera'), member(91, 'student', 'Ana Ruiz')], next_cursor: null } });
    const view = await openSettings();
    expect(view.getByTestId('space-settings-row-members').props.accessibilityLabel).toBe('Members, 1 client');
    expect(view.getByTestId('space-settings-row-post').props.accessibilityLabel).toBe('Who can post, All members');
  });
});

describe('K2: the rows open their pages, and none is a dead tap', () => {
  it('Who can post opens Posting; Members opens Who has access (CoachSpaceAccess), so there is one list of who is in this space', async () => {
    serve();
    const view = await openSettings();
    expect(view.getByTestId('space-settings-row-post').props.accessibilityRole).toBe('button');
    await press(view, 'space-settings-row-post');
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpacePosting', params: { cohortId: ANN } })));
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    await press(view, 'space-settings-row-members');
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpaceAccess', params: { cohortId: ANN, cohortName: 'Announcements' } })));
    expect(view.getByText('CoachSpaceAccessScreen')).toBeTruthy();
  });

  it('S3: Visibility is a button with its chevron and opens Who has access (CoachSpaceAccess) for this space (COACH-SPACE-ACCESS-M)', async () => {
    serve();
    const view = await openSettings();
    const row = view.getByTestId('space-settings-row-visibility');
    expect(row.props.accessibilityRole).toBe('button');
    expect(view.getByTestId('space-settings-row-visibility-chevron')).toBeTruthy();
    await press(view, 'space-settings-row-visibility');
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpaceAccess', params: { cohortId: ANN, cohortName: 'Announcements' } })));
    expect(view.getByText('CoachSpaceAccessScreen')).toBeTruthy();
  });

  it('a public space has a fourth row, Invite link, which opens the sheet with its link; closing it leaves Space settings', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ visibility: 'public' }) });
    mockPost.mockImplementation(async (url: string) => {
      if (url === `/community/cohorts/${ANN}/invite-link`) return { data: { invite: { cohort_id: ANN, token: 'K7Q2MX', created_at: '2026-12-01T09:00:00.000Z', joined_count: 41 } } };
      throw axiosErr(404);
    });
    const view = await openSettings();
    expect(view.getAllByTestId(ROWS)).toHaveLength(4);
    const row = view.getByTestId('space-settings-row-invite');
    expect([row.props.accessibilityRole, row.props.accessibilityLabel]).toEqual(['button', 'Invite link']);
    expect(view.queryByTestId('public-invite-sheet')).toBeNull();
    await press(view, 'space-settings-row-invite');
    expect(within(view.getByTestId('public-invite-sheet')).getByText('Invite to Announcements')).toBeTruthy();
    await act(async () => { fireEvent.press(view.getByTestId('public-invite-scrim', { includeHiddenElements: true })); });
    expect(view.queryByTestId('public-invite-sheet')).toBeNull();
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail');
  });

  it.each(['clients', 'package', 'members'])('a %s space has no Invite link row', async (visibility) => {
    serve({ [`/community/cohorts/${ANN}`]: space({ visibility }) });
    const view = await openSettings();
    expect(view.queryByTestId('space-settings-row-invite')).toBeNull();
    expect(view.getAllByTestId(ROWS)).toHaveLength(3);
  });

  it('the bottom bar steps aside on Space settings, Posting and Who has access, as in a chat', () => {
    const { readFileSync } = jest.requireActual('fs');
    const { join } = jest.requireActual('path');
    const nav: string = readFileSync(join(__dirname, '..', '..', '..', 'navigation', 'CoachNavigator.tsx'), 'utf8');
    // The list stands on several lines since COACH-EDIT-LAYOUT-M: read whole, from its bracket to the style it gives.
    const line = nav.match(/\[[^\]]*'CommunitySpaceChat'[^\]]*\]\.includes\(.*display: 'none'/g) ?? [];
    expect(line).toHaveLength(1);
    for (const page of ['CommunitySpaceChat', 'CoachCommunityCohortDetail', 'CoachSpacePosting', 'CoachSpaceAccess']) expect(line[0]).toContain(`'${page}'`);
  });
});

describe('K3: Save changes', () => {
  it('is off until something changes and while the name is shorter than 2; it sends only the trimmed name, then goes back', async () => {
    serve();
    const view = await openSettings();
    await type(view, 'space-settings-name', ' a ');
    expect(disabled(view, 'space-settings-save')).toBe(true);
    await type(view, 'space-settings-name', '  News from Sam  ');
    expect(disabled(view, 'space-settings-save')).toBe(false);
    await press(view, 'space-settings-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).toHaveBeenCalledTimes(1);
    const [url, body, config] = mockPatch.mock.calls[0];
    expect(url).toBe(`/community/cohorts/${ANN}`);
    expect(body).toEqual({ name: 'News from Sam' });
    expect(config.headers['Idempotency-Key']).toEqual(expect.any(String));
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Wins and news.', 'Wins and news.'],
    ['   ', ''],
  ])('the description alone: %j is sent as %j', async (typed, sent) => {
    serve();
    const view = await openSettings();
    await type(view, 'space-settings-description', typed);
    await press(view, 'space-settings-save');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0][1]).toEqual({ description: sent });
  });

  it('a name already used says "space" and keeps every entry; one PATCH per tap', async () => {
    serve();
    mockPatch.mockImplementation(async () => { throw axiosErr(409, { code: 'community.cohort.name_taken' }); });
    const view = await openSettings();
    await type(view, 'space-settings-name', 'Everyone');
    await type(view, 'space-settings-description', 'Wins and news.');
    await act(async () => {
      fireEvent.press(view.getByTestId('space-settings-save'));
      fireEvent.press(view.getByTestId('space-settings-save'));
    });
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(expect.any(String), 'You already used this name for a space. Choose a different name.'));
    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail');
    expect(view.getByTestId('space-settings-name').props.value).toBe('Everyone');
    expect(view.getByTestId('space-settings-description').props.value).toBe('Wins and news.');
  });

  it('a read that fails says "Space not loaded" with Try again, which reads again', async () => {
    let fail = true;
    serve({ [`/community/cohorts/${ANN}`]: () => (fail ? axiosErr(500) : space()) });
    const view = await openStack();
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityCohortDetail', params: { cohortId: ANN, cohortName: 'Announcements' } }); });
    await waitFor(() => expect(view.getByTestId('space-settings-failed')).toBeTruthy());
    expect(view.getByText('Space not loaded')).toBeTruthy();
    fail = false;
    await press(view, 'space-settings-retry');
    await waitFor(() => expect(view.getByTestId('space-settings-name').props.value).toBe('Announcements'));
  });
});

describe('P1: Posting as k05 draws it, less the Community part (203-D80)', () => {
  it('Who can post and Threads with their choices; the line under Only you; no Community heading, no member messages switch, no "Off unless you turn it on." (S4)', async () => {
    serve();
    const view = await openPosting();
    expect(view.getByTestId('posting-title').props.children).toBe('Posting');
    expect(view.getByText('Who can post')).toBeTruthy();
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: false });
    expect(view.getByTestId('posting-coach').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('posting-coach').props.accessibilityRole).toBe('radio');
    expect(view.getByText(LINE_REPLIES_ON)).toBeTruthy();
    expect(view.getByText('Threads')).toBeTruthy();
    expect(sw(view, 'posting-switch-replies').props.value).toBe(true);
    expect(view.queryByText('Community')).toBeNull();
    expect(view.queryByText('Members can message each other')).toBeNull();
    expect(view.queryByTestId('posting-switch-dm', { includeHiddenElements: true })).toBeNull();
    expect(view.queryByTestId('posting-switch-dm-row')).toBeNull();
    expect(view.queryByText('Off unless you turn it on.')).toBeNull();
    expect(saysCohort(view)).toBe(0);
    expect(disabled(view, 'posting-save')).toBe(true);
  });

  it('the sizes of k05: rows 44, a radio of 24 with a dot of 12, Save changes 52 and 16 from the sides', async () => {
    serve();
    const view = await openPosting();
    expect([look(view, 'posting-all').minHeight, look(view, 'posting-switch-replies-row').minHeight]).toEqual([44, 44]);
    const { width, height, borderWidth } = look(view, 'posting-coach-radio');
    expect([width, height, borderWidth, look(view, 'posting-coach-dot').width]).toEqual([24, 24, 2, 12]);
    expect([look(view, 'posting-save').minHeight, fromSide(view, 'posting-save', 'coach-space-posting')]).toEqual([52, 16]);
  });

  it("the switch's knob is white on a phone (the teal one is the web's own: a phone draws thumbColor)", async () => {
    serve();
    const view = await openPosting();
    const { thumbTintColor, onTintColor, trackColorForTrue, thumbColor } = sw(view, 'posting-switch-replies').props;
    expect(thumbTintColor ?? thumbColor).toBe('#FFFFFF');
    expect(onTintColor ?? trackColorForTrue).toBe('#2C4A36');
  });

  it('All members hides the Only you line; a server with no replies switch shows no Threads part', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ posting_policy: 'all', replies_enabled: undefined }) });
    const view = await openPosting();
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: true });
    expect(view.queryByText(LINE_REPLIES_ON)).toBeNull();
    expect(view.queryByText(LINE_REPLIES_OFF)).toBeNull();
    expect(view.queryByText('Threads')).toBeNull();
    expect(view.queryByTestId('posting-switch-replies', { includeHiddenElements: true })).toBeNull();
  });

  it("the Threads part reads the CONTRACT's replies_enabled, never the provisional replies_in_threads", async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ replies_enabled: undefined, replies_in_threads: false }) });
    const view = await openPosting();
    expect(view.queryByText('Threads')).toBeNull();
    expect(view.queryByTestId('posting-switch-replies', { includeHiddenElements: true })).toBeNull();
  });
});

describe('D80: members messaging each other is an app default, not the coach\'s switch (owner 203-D80, #ALM-E59)', () => {
  it('Posting makes no request to /community/workspaces/:id: no read when it opens, no write when it saves', async () => {
    serve();
    const view = await openSettings();
    mockGet.mockClear();
    await press(view, 'space-settings-row-post');
    await waitFor(() => expect(view.getByTestId('posting-coach')).toBeTruthy());
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(communityCalls(mockGet)).toEqual([]);
    await press(view, 'posting-all');
    await flip(view, 'posting-switch-replies', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(communityCalls(mockGet)).toEqual([]);
    expect(communityCalls(mockPatch)).toEqual([]);
    expect(mockPatch.mock.calls.map(([u]) => u)).toEqual([`/community/cohorts/${ANN}`]);
  });

  it('a community read that would fail draws nothing on Posting: no Community heading and no second Try again', async () => {
    serve({ [COMMUNITY_URL]: axiosErr(500) });
    const view = await openPosting();
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(view.queryByText('Community')).toBeNull();
    expect(view.queryByTestId('posting-community-retry')).toBeNull();
    expect(view.queryByText('Try again')).toBeNull();
  });
});

describe('D72: the line under Only you follows Replies in threads (203-D72 op 1)', () => {
  it.each([
    [true, LINE_REPLIES_ON, LINE_REPLIES_OFF],
    [false, LINE_REPLIES_OFF, LINE_REPLIES_ON],
  ])('saved Replies in threads %s reads "%s"', async (replies, shown, hidden) => {
    serve({ [`/community/cohorts/${ANN}`]: space({ replies_enabled: replies }) });
    const view = await openPosting();
    expect(sw(view, 'posting-switch-replies').props.value).toBe(replies);
    expect(view.getByText(shown)).toBeTruthy();
    expect(view.queryByText(hidden)).toBeNull();
  });

  it('the line follows the switch before a save: on, off, on again', async () => {
    serve();
    const view = await openPosting();
    expect(view.getByText(LINE_REPLIES_ON)).toBeTruthy();
    await flip(view, 'posting-switch-replies', false);
    expect(view.getByText(LINE_REPLIES_OFF)).toBeTruthy();
    expect(view.queryByText(LINE_REPLIES_ON)).toBeNull();
    await press(view, 'posting-switch-replies-row');
    expect(view.getByText(LINE_REPLIES_ON)).toBeTruthy();
    expect(view.queryByText(LINE_REPLIES_OFF)).toBeNull();
  });

  it('saved off, turned on before a save: the line says members reply in threads', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ replies_enabled: false }) });
    const view = await openPosting();
    expect(view.getByText(LINE_REPLIES_OFF)).toBeTruthy();
    await flip(view, 'posting-switch-replies', true);
    expect(view.getByText(LINE_REPLIES_ON)).toBeTruthy();
    expect(view.queryByText(LINE_REPLIES_OFF)).toBeNull();
  });

  it('with Replies in threads off, All members still shows no line; Only you brings the short line back', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ replies_enabled: false }) });
    const view = await openPosting();
    await press(view, 'posting-all');
    expect(view.queryByText(LINE_REPLIES_OFF)).toBeNull();
    expect(view.queryByText(LINE_REPLIES_ON)).toBeNull();
    await press(view, 'posting-coach');
    expect(view.getByText(LINE_REPLIES_OFF)).toBeTruthy();
  });
});

describe('P2: Posting saves only what changed, to the space only', () => {
  it('All members: one PATCH of the space with { posting_policy: "all" }, then back', async () => {
    serve();
    const view = await openPosting();
    await press(view, 'posting-all');
    expect(disabled(view, 'posting-save')).toBe(false);
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(mockPatch.mock.calls[0][0]).toBe(`/community/cohorts/${ANN}`);
    expect(mockPatch.mock.calls[0][1]).toEqual({ posting_policy: 'all' });
    expect(mockPatch.mock.calls[0][2].headers['Idempotency-Key']).toEqual(expect.any(String));
  });

  it('Replies in threads off: { replies_enabled: false } on the space', async () => {
    serve();
    const view = await openPosting();
    await flip(view, 'posting-switch-replies', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0]).toEqual([`/community/cohorts/${ANN}`, { replies_enabled: false }, expect.anything()]);
  });

  it('both changed: one PATCH of the space with both keys, and nothing to the community', async () => {
    serve();
    const view = await openPosting();
    await press(view, 'posting-all');
    await flip(view, 'posting-switch-replies', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(mockPatch.mock.calls.map(([u, b]) => [u, b])).toEqual([[`/community/cohorts/${ANN}`, { posting_policy: 'all', replies_enabled: false }]]);
  });

  it('a save that fails says so and stays with the entries; the next Save sends the same body once', async () => {
    serve();
    let fail = true;
    mockPatch.mockImplementation(async (_url: string, body: Record<string, unknown>) => {
      if (fail) throw axiosErr(500);
      return { data: { cohort: { ...space(), ...body } } };
    });
    const view = await openPosting();
    await press(view, 'posting-all');
    await flip(view, 'posting-switch-replies', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(ref.getCurrentRoute()?.name).toBe('CoachSpacePosting');
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: true });
    expect(sw(view, 'posting-switch-replies').props.value).toBe(false);
    fail = false;
    mockPatch.mockClear();
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(mockPatch.mock.calls.map(([u, b]) => [u, b])).toEqual([[`/community/cohorts/${ANN}`, { posting_policy: 'all', replies_enabled: false }]]);
  });
});

describe('P4: Posting that cannot read its space (LO N3 = LS C5, the part that still applies)', () => {
  it('says "Space not loaded" with the load_space reason line above Try again, which reads again', async () => {
    /** No response at all (offline): a reason line with no support reference, so the words are fixed. */
    const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
    let fail = true;
    serve({ [`/community/cohorts/${ANN}`]: () => (fail ? offline() : space()) });
    const view = await openPostingDirect();
    await waitFor(() => expect(view.getByTestId('posting-failed')).toBeTruthy());
    const why = describeCommunityFailure(offline(), 'load_space');
    expect(why.title).toBe('Space not loaded');
    expect(why.message).toBe('You appear to be offline. Check your connection, then try again.');
    expect(view.getByText('Space not loaded')).toBeTruthy();
    expect(view.getByText(why.message)).toBeTruthy();
    const words = within(view.getByTestId('posting-failed')).getAllByText(/\S/).map((n) => ([] as unknown[]).concat(n.props.children).join(''));
    expect(words.indexOf('Space not loaded')).toBeGreaterThan(-1);
    expect(words.indexOf(why.message)).toBeGreaterThan(words.indexOf('Space not loaded'));
    expect(words.indexOf(why.message)).toBeLessThan(words.indexOf('Try again'));
    fail = false;
    await press(view, 'posting-retry');
    await waitFor(() => expect(view.getByTestId('posting-coach')).toBeTruthy());
  });
});

describe('G1: the space is gone, and the coach reads "space" (#CABO-E6)', () => {
  const GONE = 'This space is no longer available. Go back and refresh.';
  const gone = () => axiosErr(404, { code: 'community.cohort.not_found' });
  beforeEach(() => setUserCache({ id: 'coach-sam', email: 'coach-sam', role: 'coach' }));
  afterEach(() => clearUserCache());

  it.each([['CoachCommunityCohortDetail', 'space-settings-failed'], ['CoachSpacePosting', 'posting-failed']])('%s that opens on it', async (screen, failed) => {
    serve({ [`/community/cohorts/${ANN}`]: gone });
    const view = await openStack();
    await act(async () => { ref.navigate('CommunityStack', { screen, params: { cohortId: ANN, cohortName: 'Announcements' } }); });
    await waitFor(() => expect(view.getByTestId(failed)).toBeTruthy());
    expect(within(view.getByTestId(failed)).getByText('Space not loaded')).toBeTruthy();
    expect(within(view.getByTestId(failed)).getByText(GONE)).toBeTruthy();
    expect(saysCohort(view)).toBe(0);
  });
  it('Save changes on Space settings', async () => {
    serve();
    mockPatch.mockImplementation(async () => { throw gone(); });
    const view = await openSettings();
    await type(view, 'space-settings-name', 'News');
    await press(view, 'space-settings-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Not saved', GONE));
  });
  it('Save changes on Posting', async () => {
    serve();
    mockPatch.mockImplementation(async () => { throw gone(); });
    const view = await openPosting();
    await press(view, 'posting-all');
    await press(view, 'posting-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Not saved', GONE));
  });
});

describe('S3: with Who has access registered (COACH-SPACE-ACCESS-M), Visibility opens it', () => {
  it('the row is a button with a chevron and opens CoachSpaceAccess { cohortId, cohortName }', async () => {
    serve();
    /* eslint-disable @typescript-eslint/no-var-requires */
    const Settings = require('../CoachSpaceSettingsScreen').default;
    const { Text } = require('react-native');
    /* eslint-enable @typescript-eslint/no-var-requires */
    const Stack = createNativeStackNavigator();
    ref = createNavigationContainerRef<ParamListBase>();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
    const view = await render(
      <QueryClientProvider client={qc}>
        <NavigationContainer ref={ref}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="CoachCommunityCohortDetail" component={Settings} initialParams={{ cohortId: ANN, cohortName: 'Announcements' }} />
            <Stack.Screen name="CoachSpaceAccess" component={() => <Text>Who has access</Text>} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(view.getByTestId('space-settings-name').props.value).toBe('Announcements'));
    const row = view.getByTestId('space-settings-row-visibility');
    expect(row.props.accessibilityRole).toBe('button');
    expect(view.getByTestId('space-settings-row-visibility-chevron')).toBeTruthy();
    await press(view, 'space-settings-row-visibility');
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpaceAccess', params: { cohortId: ANN, cohortName: 'Announcements' } })));
  });
});

describe('P3: each switch row is its own 56 pt target', () => {
  it('a tap anywhere on "Replies in threads" turns it off; the row is the switch for VoiceOver', async () => {
    serve();
    const view = await openPosting();
    const row = view.getByTestId('posting-switch-replies-row');
    expect(row.props.accessibilityRole).toBe('switch');
    expect(row.props.accessibilityState).toEqual({ checked: true });
    expect(row.props.accessibilityLabel).toBe('Replies in threads');
    await press(view, 'posting-switch-replies-row');
    expect(sw(view, 'posting-switch-replies').props.value).toBe(false);
    expect(view.getByTestId('posting-switch-replies-row').props.accessibilityState).toEqual({ checked: false });
    expect(disabled(view, 'posting-save')).toBe(false);
  });
});
