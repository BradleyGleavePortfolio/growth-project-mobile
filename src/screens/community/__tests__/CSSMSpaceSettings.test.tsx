/**
 * COACH-SPACE-SETTINGS-M (203-D62, #203-E124; drawings C6CHAT-S-V2 S2_k03_rename and S2_k05_posting): Space settings
 * and Posting, opened in the real coach Community stack with every switch on ([R27]). S1: with the S v2 Home on, the
 * CoachCommunityCohortDetail route (the coach chat's info button, CommunitySpaceChatScreen.tsx:394, and the Home's space
 * row with the chat off) opens Space settings; the old roster page is CoachSpaceMembers, opened by the Members row.
 * Each save goes through the real API module, so each case reads the exact PATCH the server gets.
 *
 * The server is mocked at COACH-SPACE-SETTINGS-BE's row text (its CONTRACT is aligned in spaceSettings.ts when it lands):
 * GET /community/cohorts/:id (today's fields plus the default-space flag and the replies switch), its roster, GET
 * /community/workspaces/:id (dm_enabled_default), PATCH /community/cohorts/:id and PATCH /community/workspaces/:id.
 * Stubbed as in D10CNewSpace.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names and counts are made up.
 */
import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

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
/** GET /community/cohorts/:id for the coach (community-cohort.dto.ts CommunityCohortResponseSchema, plus the BE row's two fields). */
const space = (extra: Record<string, unknown> = {}) => ({
  feature_flag_state: 'enabled', id: ANN, workspace_id: WS, name: 'Announcements', is_default: true, kind: 'announcement',
  posting_policy: 'coach', visibility: 'clients', description: 'Updates from Sam. Reply in a thread.', package_ids: [],
  member_count: 3, created_at: '2026-11-01T00:00:00.000Z', my_membership: null, default_space: true, replies_in_threads: true,
  ...extra,
});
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
/** PATCH answers: the cohort's admin view (community-cohort.dto.ts CommunityCohortAdminSchema) or the workspace. */
function patchOk() {
  mockPatch.mockImplementation(async (url: string, body: Record<string, unknown>) => {
    if (url === `/community/workspaces/${WS}`) return { data: { workspace: { ...WORKSPACE, ...body } } };
    return { data: { cohort: { ...space(), ...body } } };
  });
}
const patches = (url: string) => mockPatch.mock.calls.filter(([u]) => u === url);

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
  await waitFor(() => expect(view.getByTestId('posting-switch-dm').props.value).toBe(true));
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const type = (view: View, id: string, text: string) => act(async () => { fireEvent.changeText(view.getByTestId(id), text); });
const flip = (view: View, id: string, on: boolean) => act(async () => { fireEvent(view.getByTestId(id), 'valueChange', on); });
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

describe('S1: the entry', () => {
  it('with the S v2 Home on, CoachCommunityCohortDetail opens Space settings (k03), not the K2 roster page', async () => {
    serve();
    const view = await openSettings();
    expect(view.getByTestId('space-settings-title').props.children).toBe('Space settings');
    expect(view.queryByText('CoachCommunityCohortDetailScreen')).toBeNull();
  });

  it('with both switches off, CoachCommunityCohortDetail is still the K2 roster page', async () => {
    mockFlags.communityHomeV2 = false;
    mockFlags.communitySpaceChat = false;
    serve();
    const view = await openStack();
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityCohortDetail', params: { cohortId: ANN, cohortName: 'Announcements' } }); });
    await waitFor(() => expect(view.getByText('CoachCommunityCohortDetailScreen')).toBeTruthy());
    expect(view.queryByTestId('coach-space-settings')).toBeNull();
  });
});

describe('K1: Space settings as k03 draws it', () => {
  it('the name, the Default space tag and its line, the description, and the rows with their values; no Notifications row yet (S2)', async () => {
    serve();
    const view = await openSettings();
    expect(view.getByText('Space name')).toBeTruthy();
    expect(view.getByTestId('space-settings-name').props.maxLength).toBe(120);
    expect(view.getByText('Default space')).toBeTruthy();
    expect(view.getByText('Every client starts here. Rename it any time.')).toBeTruthy();
    expect(view.getByText('Description')).toBeTruthy();
    expect(view.getByTestId('space-settings-description').props.value).toBe('Updates from Sam. Reply in a thread.');
    expect(view.getByTestId('space-settings-row-visibility').props.accessibilityLabel).toBe('Visibility, All my clients');
    expect(view.getByTestId('space-settings-row-post').props.accessibilityLabel).toBe('Who can post, Only you');
    // The roster's clients: the coach is a member too, so the count is never member_count.
    expect(view.getByTestId('space-settings-row-members').props.accessibilityLabel).toBe('Members, 2 clients');
    expect(view.queryByText('Notifications')).toBeNull();
    expect(view.queryByText('Every new message')).toBeNull();
    expect(disabled(view, 'space-settings-save')).toBe(true);
  });

  it('a space that is not a default space has no tag and no line', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ default_space: false, is_default: false }) });
    const view = await openSettings();
    expect(view.queryByText('Default space')).toBeNull();
    expect(view.queryByText('Every client starts here. Rename it any time.')).toBeNull();
  });

  it('Visibility reads the space: a package space, a public space, and none for a members space', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ visibility: 'package', package_ids: ['pkg-1'] }) });
    let view = await openSettings();
    expect(view.getByTestId('space-settings-row-visibility').props.accessibilityLabel).toBe('Visibility, Included with a package');
    view.unmount();
    serve({ [`/community/cohorts/${ANN}`]: space({ visibility: 'public' }) });
    view = await openSettings();
    expect(view.getByTestId('space-settings-row-visibility').props.accessibilityLabel).toBe('Visibility, Public on TGP');
    view.unmount();
    serve({ [`/community/cohorts/${ANN}`]: space({ visibility: 'members' }) });
    view = await openSettings();
    expect(view.getByTestId('space-settings-row-visibility').props.accessibilityLabel).toBe('Visibility');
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
  it('Who can post opens Posting; Members opens the roster page (CoachSpaceMembers) for this space', async () => {
    serve();
    const view = await openSettings();
    expect(view.getByTestId('space-settings-row-post').props.accessibilityRole).toBe('button');
    await press(view, 'space-settings-row-post');
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpacePosting', params: { cohortId: ANN } })));
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    await press(view, 'space-settings-row-members');
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpaceMembers', params: { cohortId: ANN, cohortName: 'Announcements' } })));
    expect(view.getByText('CoachCommunityCohortDetailScreen')).toBeTruthy();
  });

  it('S3: Visibility is not a button while no Who has access page is registered (COACH-SPACE-ACCESS-M)', async () => {
    serve();
    const view = await openSettings();
    const row = view.getByTestId('space-settings-row-visibility');
    expect(row.props.accessibilityRole).not.toBe('button');
    expect(row.props.onPress).toBeUndefined();
    expect(view.queryByTestId('space-settings-row-visibility-chevron')).toBeNull();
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

  it('the description alone, and a cleared description as ""', async () => {
    serve();
    let view = await openSettings();
    await type(view, 'space-settings-description', 'Wins and news.');
    await press(view, 'space-settings-save');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0][1]).toEqual({ description: 'Wins and news.' });
    view.unmount();
    mockPatch.mockClear();
    view = await openSettings();
    await type(view, 'space-settings-description', '   ');
    await press(view, 'space-settings-save');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0][1]).toEqual({ description: '' });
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

describe('P1: Posting as k05 draws it', () => {
  it('Who can post, Threads and Community with their choices; the line under Only you; no "Off unless you turn it on." (S4)', async () => {
    serve();
    const view = await openPosting();
    expect(view.getByTestId('posting-title').props.children).toBe('Posting');
    expect(view.getByText('Who can post')).toBeTruthy();
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: false });
    expect(view.getByTestId('posting-coach').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('posting-coach').props.accessibilityRole).toBe('radio');
    expect(view.getByText('Only you post. Members react and reply in threads.')).toBeTruthy();
    expect(view.getByText('Threads')).toBeTruthy();
    expect(view.getByTestId('posting-switch-replies').props.value).toBe(true);
    expect(view.getByText('Community')).toBeTruthy();
    expect(view.getByText('Members can message each other')).toBeTruthy();
    expect(view.queryByText('Off unless you turn it on.')).toBeNull();
    expect(disabled(view, 'posting-save')).toBe(true);
  });

  it('All members hides the Only you line; a server with no replies switch shows no Threads part', async () => {
    serve({ [`/community/cohorts/${ANN}`]: space({ posting_policy: 'all', replies_in_threads: undefined }) });
    const view = await openPosting();
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: true });
    expect(view.queryByText('Only you post. Members react and reply in threads.')).toBeNull();
    expect(view.queryByText('Threads')).toBeNull();
    expect(view.queryByTestId('posting-switch-replies')).toBeNull();
  });
});

describe('P2: Posting saves only what changed', () => {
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

  it('Replies in threads off: { replies_in_threads: false } on the space', async () => {
    serve();
    const view = await openPosting();
    await flip(view, 'posting-switch-replies', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0]).toEqual([`/community/cohorts/${ANN}`, { replies_in_threads: false }, expect.anything()]);
  });

  it('Members can message each other off: one PATCH of the community with { dm_enabled_default: false }, none of the space', async () => {
    serve();
    const view = await openPosting();
    await flip(view, 'posting-switch-dm', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(patches(`/community/workspaces/${WS}`)).toEqual([[`/community/workspaces/${WS}`, { dm_enabled_default: false }, expect.anything()]]);
    expect(patches(`/community/cohorts/${ANN}`)).toHaveLength(0);
  });

  it('both changed and the community part fails: it says so, stays with the entries, and a second Save sends only the community part', async () => {
    serve();
    let fail = true;
    mockPatch.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url === `/community/workspaces/${WS}`) {
        if (fail) throw axiosErr(500);
        return { data: { workspace: { ...WORKSPACE, ...body } } };
      }
      http[`/community/cohorts/${ANN}`] = space(body);
      return { data: { cohort: { ...space(), ...body } } };
    });
    const view = await openPosting();
    await press(view, 'posting-all');
    await flip(view, 'posting-switch-dm', false);
    await press(view, 'posting-save');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(ref.getCurrentRoute()?.name).toBe('CoachSpacePosting');
    expect(view.getByTestId('posting-all').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('posting-switch-dm').props.value).toBe(false);
    fail = false;
    mockPatch.mockClear();
    await press(view, 'posting-save');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityCohortDetail'));
    expect(mockPatch.mock.calls.map(([u, b]) => [u, b])).toEqual([[`/community/workspaces/${WS}`, { dm_enabled_default: false }]]);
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
  it('a tap anywhere on "Members can message each other" turns it off; the row is the switch for VoiceOver', async () => {
    serve();
    const view = await openPosting();
    const row = view.getByTestId('posting-switch-dm-row');
    expect(row.props.accessibilityRole).toBe('switch');
    expect(row.props.accessibilityState).toEqual({ checked: true });
    expect(row.props.accessibilityLabel).toBe('Members can message each other');
    await press(view, 'posting-switch-dm-row');
    expect(view.getByTestId('posting-switch-dm').props.value).toBe(false);
    expect(view.getByTestId('posting-switch-dm-row').props.accessibilityState).toEqual({ checked: false });
    expect(disabled(view, 'posting-save')).toBe(false);
  });
});
