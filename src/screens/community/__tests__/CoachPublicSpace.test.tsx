/**
 * COACH-PUBLIC-SPACE-M (C6CHAT-S-V2 v2's third card, v4 and p1): the coach's half of "Public on TGP", in the real coach
 * Community stack with every switch on ([R27]). New space's step 2 offers Public on TGP; it opens "Before {space} goes
 * public" (what a stranger sees before joining), whose Create public space creates { name, kind, visibility: 'public' }
 * and lands on the Home with the invite sheet open: the link (the public site's /s/<token>), how many joined from it,
 * Copy link, Share link and Reset link ("The old link stops working."). A public space's Public tag on the Home opens
 * the same sheet. The link calls are b#1271's (PLAN 7325835570), stubbed at the HTTP edge with the PLAN's shapes.
 *
 * Stubbed as in D10CNewSpace.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate, the clipboard and the stack's other pages. Names, ids and tokens are made up.
 */
import React from 'react';
import { Alert, Share, StyleSheet, type AlertButton } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, dehydrate, type Query } from '@tanstack/react-query';
import { schemeCard } from '../../../theme/tokens';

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
const mockCopy = jest.fn(async (_text: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (t: string) => mockCopy(t) }));
// The app persister's own save rule (services/queryClient.ts shouldDehydrateQuery), as createIdentityPersistence hands
// it to the library; the subscription itself is a stub, so nothing is written.
let mockSaveRule: ((query: Query) => boolean) | undefined;
jest.mock('@tanstack/react-query-persist-client', () => ({
  ...jest.requireActual('@tanstack/react-query-persist-client'),
  persistQueryClientSubscribe: (options: { dehydrateOptions?: { shouldDehydrateQuery?: typeof mockSaveRule } }) => {
    mockSaveRule = options.dehydrateOptions?.shouldDehydrateQuery;
    return () => undefined;
  },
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
const { describeCommunityFailure } = require('../../../api/communityErrors');
const { createIdentityPersistence } = require('../../../services/queryClient');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const NEW = uuid(40);
const MORNING = uuid(15);
const EVERYONE = uuid(12);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const SPACES = [
  { id: EVERYONE, workspace_id: WS, name: 'Everyone', member_count: 12, kind: 'chat', visibility: 'clients', unread_count: 0 },
  { id: MORNING, workspace_id: WS, name: 'Morning Mobility', member_count: 212, kind: 'chat', visibility: 'public', unread_count: 0 },
];
const SITE = 'https://app.trygrowthproject.com';
const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const offlineErr = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' });
const PENDING = Symbol('pending');
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
let posts: Record<string, Answer> = {};
const answer = (a: Answer) => {
  const value = typeof a === 'function' ? (a as () => unknown)() : a;
  if (value instanceof Error) throw value;
  if (value === PENDING) return new Promise(() => undefined);
  if (value instanceof Promise) return value.then((data) => ({ data, headers: {} }));
  return { data: value, headers: {} };
};
/** An answer that waits until the test lets it land (land() also lets everything it sets off run, renders included:
 * the query library tells its observers on a later timer turn). */
function held(value: unknown) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  return {
    answer: () => gate.then(() => value),
    land: () => act(async () => {
      release();
      for (let turn = 0; turn < 3; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
    }),
  };
}
function serve(extraPosts: Record<string, Answer> = {}) {
  http = { '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: SPACES } };
  posts = {
    [`/community/workspaces/${WS}/cohorts`]: () => ({ cohort: { id: NEW, workspace_id: WS, name: 'Food on the go', created_at: '2026-12-01T00:00:00.000Z', kind: 'chat', visibility: 'public' } }),
    [`/community/cohorts/${NEW}/invite-link`]: invite(NEW, 'NewTok_1', 0),
    [`/community/cohorts/${MORNING}/invite-link`]: invite(MORNING, 'K7Q2MX', 41),
    [`/community/cohorts/${MORNING}/invite-link/reset`]: invite(MORNING, 'Fresh_2', 0),
    ...extraPosts,
  };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    return answer(http[key]);
  });
  mockPost.mockImplementation(async (url: string) => {
    if (!(url in posts)) throw axiosErr(404);
    return answer(posts[url]);
  });
}
function invite(cohortId: string, token: string, joined: number) {
  return { invite: { cohort_id: cohortId, token, created_at: '2026-12-01T00:00:00.000Z', joined_count: joined } };
}
const calls = (url: string) => mockPost.mock.calls.filter(([u]) => u === url);

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
async function mountHome(): Promise<View> {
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
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const title = (view: View) => view.getByTestId('new-space-title');
async function toPublic(view: View, kind: 'chat' | 'announcement' = 'chat') {
  await press(view, 'coach-home-new-space');
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
  await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
  if (kind === 'announcement') await press(view, 'new-space-kind-announcement');
  await press(view, 'new-space-next');
  await waitFor(() => expect(title(view).props.children).toBe('Visibility'));
  await press(view, 'new-space-public');
  await waitFor(() => expect(title(view).props.children).toBe('Public on TGP'));
}
const sheet = (view: View) => view.getByTestId('public-invite-sheet');
const linkEntries = () => qc.getQueryCache().findAll({ queryKey: ['coachCommunity', 'publicInvite'] });
/** The keys the app would save to the phone from this cache now, through its own persister's rule. */
async function savedKeys(): Promise<string[]> {
  const persistence = createIdentityPersistence('coach-sam', { client: qc });
  await persistence.restore(); // nothing saved yet: it subscribes, handing over the save rule
  persistence.retire();
  await persistence.drain();
  if (!mockSaveRule) throw new Error('the app persister handed over no save rule');
  return dehydrate(qc, { shouldDehydrateQuery: mockSaveRule }).queries.map((q) => JSON.stringify(q.queryKey));
}
const alertButtons = (): AlertButton[] => (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] ?? [];

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockCopy.mockClear();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
});
afterEach(() => jest.restoreAllMocks());

describe('v2: the third card', () => {
  it('Public on TGP is a button with its drawn line, under the other two', async () => {
    serve();
    const view = await mountHome();
    await press(view, 'coach-home-new-space');
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-next');
    const card = view.getByTestId('new-space-public');
    expect(card.props.accessibilityRole).toBe('button');
    expect(card.props.accessibilityLabel).toBe('Public on TGP, Anyone on TGP can join from your link. They stay until they leave or you remove them.');
    expect(within(card).getByText('Public on TGP')).toBeTruthy();
    // Still the radio and the package button, as before (m#1022 R6).
    expect(view.getByTestId('new-space-clients').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-package').props.accessibilityRole).toBe('button');
  });
});

describe('v4: Before {space} goes public', () => {
  it('says exactly what a stranger sees before joining, then Create public space', async () => {
    serve();
    const view = await mountHome();
    await toPublic(view);
    expect(title(view).props.accessibilityLabel).toBe('Public on TGP');
    expect(view.queryByText(/of 2/)).toBeNull();
    expect(view.getByText('Before Food on the go goes public')).toBeTruthy();
    expect(view.getByText('What people see before they join')).toBeTruthy();
    const seen = view.getAllByTestId(/^new-space-public-sees-/).map((n) => within(n).getByTestId('new-space-public-line').props.children);
    expect(seen).toEqual([
      'The space name and description',
      'Your name, photo and business',
      'How many members it has',
      'Your posts. Replies show after someone joins.',
    ]);
    expect(view.getByText('Members see first names only.')).toBeTruthy();
    expect(view.getByText('Reports from this space reach your Community reports.')).toBeTruthy();
    expect(view.getByText('You get a TGP invite link next.')).toBeTruthy();
    expect(within(view.getByTestId('new-space-create')).getByText('Create public space')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  // The scheme (203-D40 op 1, owner #203-E91 "into the scheme"): every light panel is the one shared cream card, never
  // a pale green fill. v4 draws its second card on sage (drawn before the Sunlit sand page); the app draws the cream card.
  it("the second card is the scheme's one panel, the cream card with the forest edge: never pale green", async () => {
    serve();
    const view = await mountHome();
    await toPublic(view);
    type Up = { props: { style?: unknown }; parent: Up | null };
    let at: Up | null = view.getByText('Members see first names only.') as unknown as Up;
    let card: Record<string, unknown> = {};
    for (; at; at = at.parent) {
      card = (StyleSheet.flatten(at.props.style as never) ?? {}) as Record<string, unknown>;
      if (typeof card.backgroundColor === 'string') break;
    }
    expect(card).toMatchObject(schemeCard);
    for (const value of Object.values(card)) {
      if (typeof value === 'string') expect(['#E0EBE4', '#C9D8CD', '#D6E4DA']).not.toContain(value.toUpperCase());
    }
  });

  it('Back returns to Visibility with the name kept; the Home is not reached', async () => {
    serve();
    const view = await mountHome();
    await toPublic(view, 'announcement');
    await press(view, 'new-space-back');
    expect(title(view).props.children).toBe('Visibility');
    expect(view.getByText('Who can join Food on the go?')).toBeTruthy();
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
  });

  it.each(['chat', 'announcement'] as const)('%s: Create public space sends { name, kind, visibility: public } once, then the Home opens the invite sheet', async (kind) => {
    serve();
    const view = await mountHome();
    await toPublic(view, kind);
    // Two taps before the first answer: one create.
    await act(async () => { fireEvent.press(view.getByTestId('new-space-create')); fireEvent.press(view.getByTestId('new-space-create')); });
    const creates = calls(`/community/workspaces/${WS}/cohorts`);
    expect(creates).toHaveLength(1);
    expect(creates[0][1]).toStrictEqual({ name: 'Food on the go', kind, visibility: 'public' });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    await waitFor(() => expect(within(sheet(view)).getByText('Invite to Food on the go')).toBeTruthy());
    expect(within(sheet(view)).getByText('Anyone with this link can see the space and join.')).toBeTruthy();
    await waitFor(() => expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/NewTok_1'));
    expect(view.getByTestId('public-invite-count').props.children).toBe('0 people joined from this link.');
    expect(calls(`/community/cohorts/${NEW}/invite-link`)).toHaveLength(1);
    expect(mockHaptics.success).toHaveBeenCalled();
  });

  it('a failed create says why and keeps the page and its entries', async () => {
    serve({ [`/community/workspaces/${WS}/cohorts`]: () => axiosErr(500) });
    const view = await mountHome();
    await toPublic(view);
    await press(view, 'new-space-create');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    // alertCoachFailure's words (a server problem, with a support reference that differs per failure).
    const f = describeCommunityFailure(axiosErr(500), 'moderate');
    expect(Alert.alert).toHaveBeenCalledWith(f.title, expect.stringContaining('because of a server problem'));
    expect(title(view).props.children).toBe('Public on TGP');
    expect(view.getByText('Before Food on the go goes public')).toBeTruthy();
    expect(view.queryByTestId('public-invite-sheet')).toBeNull();
  });
});

describe('p1: the invite sheet', () => {
  async function openMorning(view: View) {
    await waitFor(() => expect(view.getByTestId(`coach-home-invite-${MORNING}`)).toBeTruthy());
    await press(view, `coach-home-invite-${MORNING}`);
    await waitFor(() => expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/K7Q2MX'));
  }

  it("a public space's Public tag opens it; a clients space has none; the row still opens the space", async () => {
    serve();
    const view = await mountHome();
    expect(view.queryByTestId(`coach-home-invite-${EVERYONE}`)).toBeNull();
    const tag = view.getByTestId(`coach-home-invite-${MORNING}`);
    expect(tag.props.accessibilityRole).toBe('button');
    expect(tag.props.accessibilityLabel).toBe('Invite to Morning Mobility');
    await openMorning(view);
    expect(within(sheet(view)).getByText('Invite to Morning Mobility')).toBeTruthy();
    expect(view.getByTestId('public-invite-count').props.children).toBe('41 people joined from this link.');
    expect(calls(`/community/cohorts/${MORNING}/invite-link`)).toHaveLength(1);
    // The scrim is a sighted tap only (the sheet is the accessibility modal), so it is a hidden element to the queries.
    await act(async () => { fireEvent.press(view.getByTestId('public-invite-scrim', { includeHiddenElements: true })); });
    expect(view.queryByTestId('public-invite-sheet')).toBeNull();
    await press(view, `coach-home-space-${MORNING}`);
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CommunitySpaceChat'));
  });

  it('VoiceOver reaches the sheet from the row too: an Invite action on a public row only', async () => {
    serve();
    const view = await mountHome();
    const row = view.getByTestId(`coach-home-space-${MORNING}`);
    expect(row.props.accessibilityActions).toEqual([{ name: 'invite', label: 'Invite to Morning Mobility' }]);
    expect(view.getByTestId(`coach-home-space-${EVERYONE}`).props.accessibilityActions ?? []).toEqual([]);
    await act(async () => { row.props.onAccessibilityAction({ nativeEvent: { actionName: 'invite' } }); });
    await waitFor(() => expect(within(sheet(view)).getByText('Invite to Morning Mobility')).toBeTruthy());
  });

  it('Copy link puts the whole link on the clipboard and says Copied', async () => {
    serve();
    const view = await mountHome();
    await openMorning(view);
    await press(view, 'public-invite-copy');
    expect(mockCopy).toHaveBeenCalledWith(`${SITE}/s/K7Q2MX`);
    expect(within(view.getByTestId('public-invite-copy')).getByText('Copied')).toBeTruthy();
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
  });

  it('KT-13: the link is never written to the phone (persist false) and leaves memory when the sheet closes', async () => {
    serve();
    const view = await mountHome();
    await openMorning(view);
    const invites = () => qc.getQueryCache().findAll().filter((q) => JSON.stringify(q.queryKey).includes('publicInvite'));
    expect(invites()).toHaveLength(1);
    expect(invites()[0].meta).toEqual(expect.objectContaining({ persist: false }));
    await act(async () => { fireEvent.press(view.getByTestId('public-invite-scrim', { includeHiddenElements: true })); });
    await waitFor(() => expect(invites()).toHaveLength(0));
  });

  // LS C1 (OPERATOR RULING 7365330869): the coach confirms Reset, then closes the sheet before the reply lands. The
  // late reply must not make a new entry for the link: one without persist false and with the default lifetime would
  // be saved to the phone with the rest of the cache.
  it('KT-13: a Reset reply that lands after the sheet closed leaves nothing for the link, in memory or on the phone', async () => {
    const reply = held(invite(MORNING, 'Fresh_2', 0));
    serve({ [`/community/cohorts/${MORNING}/invite-link/reset`]: reply.answer });
    const view = await mountHome();
    await openMorning(view);
    await press(view, 'public-invite-reset');
    await act(async () => { alertButtons()[1].onPress?.(); });
    await waitFor(() => expect(calls(`/community/cohorts/${MORNING}/invite-link/reset`)).toHaveLength(1));
    await act(async () => { fireEvent.press(view.getByTestId('public-invite-scrim', { includeHiddenElements: true })); });
    expect(view.queryByTestId('public-invite-sheet')).toBeNull();
    await waitFor(() => expect(linkEntries()).toHaveLength(0));
    await reply.land();
    await waitFor(() => expect(qc.getMutationCache().getAll().map((m) => m.state.status)).toEqual(['success']));
    expect(linkEntries()).toHaveLength(0);
    const saved = await savedKeys();
    expect(saved.length).toBeGreaterThan(0); // the rule still saves the rest of the cache
    expect(saved.filter((key) => key.includes('publicInvite'))).toEqual([]);
  });

  // LO N1: a read of the link still on its way when Reset is confirmed is stopped first, so its older answer cannot
  // land after the new link and put the dead one back.
  it('a read still on its way when Reset is confirmed cannot put the old link back', async () => {
    let read: ReturnType<typeof held> | null = null;
    serve({ [`/community/cohorts/${MORNING}/invite-link`]: () => (read ? read.answer() : invite(MORNING, 'K7Q2MX', 41)) });
    const view = await mountHome();
    await openMorning(view);
    // Another read of the link starts (a refetch of the key) and is held; it answers with the link as it was.
    read = held(invite(MORNING, 'K7Q2MX', 41));
    await act(async () => { void qc.refetchQueries({ queryKey: ['coachCommunity', 'publicInvite'] }); });
    await waitFor(() => expect(calls(`/community/cohorts/${MORNING}/invite-link`)).toHaveLength(2));
    await press(view, 'public-invite-reset');
    await act(async () => { alertButtons()[1].onPress?.(); });
    await waitFor(() => expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/Fresh_2'));
    await read.land();
    expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/Fresh_2');
    expect(linkEntries().map((q) => (q.state.data as { token?: string } | undefined)?.token)).toEqual(['Fresh_2']);
    await press(view, 'public-invite-copy');
    expect(mockCopy).toHaveBeenLastCalledWith(`${SITE}/s/Fresh_2`);
  });

  it('Share link hands the whole link to the share sheet, and nothing else', async () => {
    serve();
    const view = await mountHome();
    await openMorning(view);
    await press(view, 'public-invite-share');
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(Share.share).toHaveBeenCalledWith({ message: `${SITE}/s/K7Q2MX` });
  });

  it('Reset link asks once; Reset makes a new link, the old one leaves the sheet and the count starts again', async () => {
    serve();
    const view = await mountHome();
    await openMorning(view);
    await press(view, 'public-invite-reset');
    expect(mockHaptics.warning).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenCalledWith('Reset link', 'The old link stops working.', expect.any(Array));
    const buttons = alertButtons();
    expect(buttons.map((b) => [b.text, b.style])).toEqual([['Cancel', 'cancel'], ['Reset link', 'destructive']]);
    expect(calls(`/community/cohorts/${MORNING}/invite-link/reset`)).toHaveLength(0);
    await act(async () => { buttons[1].onPress?.(); });
    await waitFor(() => expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/Fresh_2'));
    expect(view.getByTestId('public-invite-count').props.children).toBe('0 people joined from this link.');
    expect(calls(`/community/cohorts/${MORNING}/invite-link/reset`)).toHaveLength(1);
    await press(view, 'public-invite-copy');
    expect(mockCopy).toHaveBeenLastCalledWith(`${SITE}/s/Fresh_2`);
  });

  it('Cancel keeps the link; a failed Reset says why and keeps the old link on screen', async () => {
    serve({ [`/community/cohorts/${MORNING}/invite-link/reset`]: () => axiosErr(500) });
    const view = await mountHome();
    await openMorning(view);
    await press(view, 'public-invite-reset');
    await act(async () => { alertButtons()[0].onPress?.(); });
    expect(calls(`/community/cohorts/${MORNING}/invite-link/reset`)).toHaveLength(0);
    await press(view, 'public-invite-reset');
    await act(async () => { alertButtons()[1].onPress?.(); });
    const f = describeCommunityFailure(axiosErr(500), 'moderate');
    await waitFor(() => expect(Alert.alert).toHaveBeenLastCalledWith(f.title, expect.stringContaining('because of a server problem')));
    expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/K7Q2MX');
  });

  it('one person: "1 person joined from this link."', async () => {
    serve({ [`/community/cohorts/${MORNING}/invite-link`]: invite(MORNING, 'K7Q2MX', 1) });
    const view = await mountHome();
    await press(view, `coach-home-invite-${MORNING}`);
    await waitFor(() => expect(view.getByTestId('public-invite-count').props.children).toBe('1 person joined from this link.'));
  });

  it('while the link loads nothing can be copied, shared or reset', async () => {
    serve({ [`/community/cohorts/${MORNING}/invite-link`]: PENDING });
    const view = await mountHome();
    await press(view, `coach-home-invite-${MORNING}`);
    expect(view.getByTestId('public-invite-loading').props.accessibilityLabel).toBe('Loading your invite link');
    for (const id of ['public-invite-copy', 'public-invite-share', 'public-invite-reset']) {
      expect(view.getByTestId(id).props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
      await press(view, id);
    }
    expect(mockCopy).not.toHaveBeenCalled();
    expect(Share.share).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('a link that cannot load says so with Try again, and Try again shows it', async () => {
    let fail = true;
    serve({ [`/community/cohorts/${MORNING}/invite-link`]: () => (fail ? offlineErr() : invite(MORNING, 'K7Q2MX', 41)) });
    const view = await mountHome();
    await press(view, `coach-home-invite-${MORNING}`);
    await waitFor(() => expect(view.getByText('The link could not load. Check your connection, then try again.')).toBeTruthy());
    expect(view.queryByTestId('public-invite-link')).toBeNull();
    fail = false;
    await press(view, 'public-invite-error-retry');
    await waitFor(() => expect(view.getByTestId('public-invite-link').props.children).toBe('app.trygrowthproject.com/s/K7Q2MX'));
  });
});

describe('LS-CPSM-MU-1 probe (throwaway, never merge)', () => {
  it('P4 a failed Create public space tapped again creates once more, then one leave to the Home with the invite sheet', async () => {
    let n = 0;
    serve({ [`/community/workspaces/${WS}/cohorts`]: () => {
      n += 1;
      return n === 1 ? axiosErr(500)
        : { cohort: { id: NEW, workspace_id: WS, name: 'Food on the go', created_at: '2026-12-01T00:00:00.000Z', kind: 'chat', visibility: 'public' } };
    } });
    const view = await mountHome();
    await toPublic(view);
    await press(view, 'new-space-create');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(title(view).props.children).toBe('Public on TGP');
    await waitFor(() => expect(view.getByTestId('new-space-create').props.accessibilityState?.disabled).not.toBe(true));
    await press(view, 'new-space-create');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(calls(`/community/workspaces/${WS}/cohorts`)).toHaveLength(2);
    await waitFor(() => expect(within(sheet(view)).getByText('Invite to Food on the go')).toBeTruthy());
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
  });

  it('P5 New space: step 4 has no counter and no Save changes; the phone Back steps to step 2 with three cards, the counter and "You can change this later."', async () => {
    serve();
    const view = await mountHome();
    await toPublic(view);
    expect(view.queryByTestId('new-space-save')).toBeNull();
    expect(view.getByTestId('new-space-create').props.accessibilityLabel).toBe('Create public space');
    expect(view.queryByText('2 of 2', { includeHiddenElements: true })).toBeNull();
    await act(async () => { ref.goBack(); });
    expect(title(view).props.children).toBe('Visibility');
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
    expect(view.getByTestId('new-space-package')).toBeTruthy();
    expect(view.getByTestId('new-space-clients')).toBeTruthy();
    expect(view.getByTestId('new-space-public')).toBeTruthy();
    expect(view.getByText('You can change this later.')).toBeTruthy();
    expect(view.getByText('2 of 2', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByTestId('new-space-create').props.accessibilityLabel).toBe('Create space');
  });

  it('P6 a clients Create after a visit to step 4 sends clients, and the Home opens no invite sheet', async () => {
    serve({ [`/community/workspaces/${WS}/cohorts`]: () => ({ cohort: { id: NEW, workspace_id: WS, name: 'Food on the go', created_at: '2026-12-01T00:00:00.000Z', kind: 'chat', visibility: 'clients' } }) });
    const view = await mountHome();
    await toPublic(view);
    await press(view, 'new-space-back');
    expect(title(view).props.children).toBe('Visibility');
    await press(view, 'new-space-create');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    const creates = calls(`/community/workspaces/${WS}/cohorts`);
    expect(creates).toHaveLength(1);
    expect(creates[0][1]).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'clients' });
    expect(view.queryByTestId('public-invite-sheet')).toBeNull();
  });
});
