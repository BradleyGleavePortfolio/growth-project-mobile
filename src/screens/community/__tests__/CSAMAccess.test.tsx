/**
 * COACH-SPACE-ACCESS-M A1 to A8: "Who has access" for one space (C6CHAT-S-V2 k04), in the real coach Community stack
 * with every switch on ([R27]). The page reads the real useCoachCohortDetail (GET /community/cohorts/:id and its
 * roster, whose coach view says why each person is in) and the coach's packages for their names; Remove goes through
 * the real useRemoveMember and Add a client through the real useAddClient, so each case reads the exact request the
 * server gets. After an add the page reads the list again before it says anything: the server keeps the row, but a
 * package space still asks for its package, and someone who left a space comes back only by their own Join. In a package
 * space it asks who left (GET .../left) before it names one of the two.
 *
 * Stubbed as in D10CNewSpace.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names, ids, packages and dates are made up.
 */
import React from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { as } from '../../../testSupport/phoneWindows';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
const mockClients = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockDelete(...a),
  },
  coachApi: { getClients: (...a: unknown[]) => mockClients(...a) },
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
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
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
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (/\/(CoachSpacesHomeScreen|CoachNewSpaceScreen|CoachSpaceAccessScreen)$/.test(modulePath)) continue;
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
const { describeCommunityFailure } = require('../../../api/communityErrors');
const { clearUserCache, setUserCache } = require('../../../lib/userCache');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const SPACE = uuid(20);
const JORDAN = uuid(31);
const RILEY = uuid(32);
const AVERY = uuid(33);
const COACH = uuid(39);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const SPACES = [{ id: SPACE, workspace_id: WS, name: 'Program chat', member_count: 4, kind: 'chat', visibility: 'package', unread_count: 0 }];
const pkg = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, status: 'active', archived_at: null, published_at: '2026-10-01T00:00:00.000Z', amount_cents: 9900, currency: 'usd',
  billing_interval: 'month', billing_interval_count: 1, subscriber_count: 24, monthly_revenue_cents: 237600, ...extra,
});
const PACKAGES = [pkg('pkg-spring', 'Spring 8-week plan'), pkg('pkg-strength', 'Strength 1:1'), pkg('pkg-checkin', 'Check-in coaching')];
const cohort = (visibility: string, packageIds: string[] = []) => ({
  feature_flag_state: 'enabled', id: SPACE, workspace_id: WS, name: 'Program chat', is_default: false, kind: 'chat',
  posting_policy: 'all', visibility, description: null, package_ids: packageIds, member_count: 4,
  created_at: '2026-11-01T00:00:00.000Z', my_membership: null,
});
type Access = { reason: string; package_id: string | null; until: string | null };
const member = (userId: string, name: string, access: Access, extra: Record<string, unknown> = {}) => ({
  id: uuid(Number(userId.slice(0, 8)) + 100), user_id: userId, display_name: name, role: 'student', status: 'active',
  email: null, joined_at: '2026-11-02T00:00:00.000Z', access, ...extra,
});
const sale = (until: string | null): Access => ({ reason: 'package', package_id: 'pkg-spring', until });
const PACKAGE_ROSTER = [
  member(COACH, 'Sam Rivera', { reason: 'coach', package_id: null, until: null }, { role: 'coach' }),
  member(JORDAN, 'Jordan', sale('2026-12-09T12:00:00.000Z')),
  member(RILEY, 'Riley', sale(null)),
  // In by the rule, never opened the space: no membership row, so nothing the server can remove.
  member(AVERY, 'Avery', sale('2026-12-09T12:00:00.000Z'), { id: null, status: null }),
];
/** GET /coach/clients?status=all: Drew has archived, the last one has no name yet. */
const DREW = uuid(34);
const client = (id: string, name: string, archived = false) => ({ id, name, archived_at: archived ? '2026-10-01T00:00:00.000Z' : null });
const CLIENTS = [client(RILEY, 'Riley Hart'), client(AVERY, 'Avery Stone'), client(JORDAN, 'Jordan Blake'), client(DREW, 'Drew Park', true), client(uuid(35), ' ')];
const asClient = (id: string, name: string) => member(id, name, { reason: 'client', package_id: null, until: null });
const roster = (members: unknown[]) => ({ members, next_cursor: null });
const axiosErr = (status: number, data: Record<string, unknown> = {}) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const PENDING = Symbol('pending');
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
const COHORT_URL = `/community/cohorts/${SPACE}`;
const ROSTER_URL = `/community/cohorts/${SPACE}/members`;
function serve(extra: Record<string, Answer> = {}) {
  http = { '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: SPACES },
    '/v1/coach/packages': { packages: PACKAGES }, [COHORT_URL]: cohort('package', ['pkg-spring']), [ROSTER_URL]: roster(PACKAGE_ROSTER), ...extra };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = typeof a === 'function' ? (a as () => unknown)() : a;
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const reads = (url: string) => mockGet.mock.calls.filter(([u]) => u === url).length;

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
async function openAccess(): Promise<View> {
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
  await waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachSpaceAccess', params: { cohortId: SPACE, cohortName: 'Program chat' } }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachSpaceAccess'));
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const loaded = (view: View) => waitFor(() => expect(view.getByTestId('space-access-choice')).toBeTruthy());

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockDelete.mockReset().mockImplementation(async () => ({ data: { member: {} } }));
  mockClients.mockReset().mockImplementation(async () => ({ data: CLIENTS }));
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { as('ios'); jest.restoreAllMocks(); });

describe('A1 to A3: who has access, by the space\'s visibility', () => {
  it('A1: a package space: the space name on top, WHO HAS ACCESS, the choice card with its packages, Change visibility, the members with why each is in', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect(view.getByTestId('space-access-title').props.children).toBe('Program chat');
    expect(view.getByTestId('space-access-back').props.accessibilityLabel).toBe('Back');
    expect(view.getByText('Who has access')).toBeTruthy();
    const choice = within(view.getByTestId('space-access-choice'));
    expect(choice.getByText('Included with a package')).toBeTruthy();
    expect(choice.getByText('Spring 8-week plan')).toBeTruthy();
    expect(choice.getByText("Access ends on its own when a client's package ends.")).toBeTruthy();
    expect(view.getByTestId('space-access-change').props.accessibilityLabel).toBe('Change visibility');
    // The coach is the one looking: his own row is not listed, and the count is the rows shown.
    expect(view.getByText('3 members')).toBeTruthy();
    expect(view.queryByText('Sam Rivera')).toBeNull();
    expect(within(view.getByTestId(`space-access-member-${JORDAN}`)).getByText('Spring 8-week plan · until Dec 9')).toBeTruthy();
    // A purchase with no end date names its package alone.
    expect(within(view.getByTestId(`space-access-member-${RILEY}`)).getByText('Spring 8-week plan')).toBeTruthy();
    expect(within(view.getByTestId(`space-access-member-${RILEY}`)).queryByText(/until/)).toBeNull();
  });

  it('A2: a space for all my clients: its card and line; the rows carry no package line', async () => {
    serve({ [COHORT_URL]: cohort('clients'), [ROSTER_URL]: roster([
      member(JORDAN, 'Jordan', { reason: 'client', package_id: null, until: null }),
      member(RILEY, 'Riley', { reason: 'client', package_id: null, until: null }),
    ]) });
    const view = await openAccess();
    await loaded(view);
    const choice = within(view.getByTestId('space-access-choice'));
    expect(choice.getByText('All my clients')).toBeTruthy();
    expect(choice.getByText('Every client you coach now. Access ends when they stop being your client.')).toBeTruthy();
    expect(view.getByTestId('space-access-change')).toBeTruthy();
    expect(view.getByText('2 members')).toBeTruthy();
    expect(view.queryByText(/ · /)).toBeNull();
  });

  it('the people stand in order of name, whatever order the server sends', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect(view.getAllByTestId(/^space-access-member-/).map((r) => r.props.testID)).toEqual([AVERY, JORDAN, RILEY].map((id) => `space-access-member-${id}`));
  });

  it('A3: a public space: its card and line, and no Change visibility (switching from Public is COACH-PUBLIC-SPACE-M)', async () => {
    serve({ [COHORT_URL]: cohort('public'), [ROSTER_URL]: roster([member(JORDAN, 'Jordan', { reason: 'member', package_id: null, until: null })]) });
    const view = await openAccess();
    await loaded(view);
    const choice = within(view.getByTestId('space-access-choice'));
    expect(choice.getByText('Public on TGP')).toBeTruthy();
    expect(choice.getByText('Anyone on TGP can join from your link. They stay until they leave or you remove them.')).toBeTruthy();
    expect(view.queryByTestId('space-access-change')).toBeNull();
    expect(view.getByText('1 member')).toBeTruthy();
  });
});

describe('A9: the look of k04', () => {
  const look = (view: View, id: string) => (StyleSheet.flatten(view.getByTestId(id).props.style) ?? {}) as Record<string, unknown>;

  it('the card is sage with corner 16 and no edge (it was cream with a thick left edge); Change visibility has corner 12 and a forest edge', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    const card = look(view, 'space-access-choice');
    expect([card.backgroundColor, card.borderRadius, card.borderLeftWidth, card.borderWidth]).toEqual(['#E0EBE4', 16, undefined, undefined]);
    const change = look(view, 'space-access-change');
    expect([change.minHeight, change.borderRadius, change.borderWidth, change.borderColor]).toEqual([44, 12, 1.5, '#2C4A36']);
  });

  it('nothing on the page, in sight or spoken, says "cohort"', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect([...view.queryAllByText(/cohort/i), ...view.queryAllByLabelText(/cohort/i)]).toEqual([]);
  });
});

describe('A10: Add a client', () => {
  const ALL = { [COHORT_URL]: cohort('clients'), [ROSTER_URL]: roster([asClient(JORDAN, 'Jordan')]) };
  const add = async (view: View) => { await press(view, 'space-access-add'); await waitFor(() => expect(view.getByTestId('add-client-sheet')).toBeTruthy()); };
  const offered = (view: View) => view.queryAllByTestId(/^add-client-row-/).map((r) => r.props.accessibilityLabel);
  const listed = (view: View) => waitFor(() => expect(offered(view).length).toBeGreaterThan(0));
  /** The server keeps the row and puts whoever `now` holds in the list. */
  const answer = (now: unknown[]) => mockPost.mockImplementation(async () => { http[ROSTER_URL] = roster(now); return { data: { member: { id: uuid(900), user_id: RILEY, role: 'student', status: 'active' } } }; });

  it.each(['clients', 'package', 'members'])('stands at the end of the list of a %s space', async (visibility) => {
    serve({ [COHORT_URL]: cohort(visibility) });
    const view = await openAccess();
    await waitFor(() => expect(view.getByText('3 members')).toBeTruthy());
    const row = view.getByTestId('space-access-add');
    expect([row.props.accessibilityRole, row.props.accessibilityLabel]).toEqual(['button', 'Add a client']);
    const ids = view.getAllByTestId(/^space-access-(member-|add$)/).map((r) => r.props.testID);
    expect(ids[ids.length - 1]).toBe('space-access-add');
  });

  it('a public space has none: there the link is the way in', async () => {
    serve({ [COHORT_URL]: cohort('public') });
    const view = await openAccess();
    await loaded(view);
    expect(view.queryByTestId('space-access-add')).toBeNull();
  });

  it('lists only my own clients who are not in, by name; no archived client, none without a name, and no email box', async () => {
    serve({ [COHORT_URL]: cohort('clients'), [ROSTER_URL]: roster([asClient(JORDAN, 'Jordan')]) });
    const view = await openAccess();
    await loaded(view);
    expect(mockClients).not.toHaveBeenCalled(); // nobody is read before the sheet is asked for
    await add(view);
    await listed(view);
    expect(offered(view)).toEqual(['Avery Stone', 'Riley Hart']);
    expect(within(view.getByTestId('add-client-sheet')).getByText('Add a client')).toBeTruthy();
    expect(view.queryByTestId('add-client-search')).toBeNull();
  });

  it('a client who was removed comes back in one tap: user_id goes out once, no email, and the page says who is in', async () => {
    serve(ALL);
    answer([asClient(JORDAN, 'Jordan'), asClient(RILEY, 'Riley')]);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await act(async () => { fireEvent.press(view.getByTestId(`add-client-row-${RILEY}`)); fireEvent.press(view.getByTestId(`add-client-row-${RILEY}`)); });
    await waitFor(() => expect(view.getByText('Riley Hart is in Program chat.')).toBeTruthy());
    expect(mockPost).toHaveBeenCalledTimes(1);
    const [url, body, config] = mockPost.mock.calls[0];
    expect(url).toBe(ROSTER_URL);
    expect(body).toEqual({ user_id: RILEY, role: 'student' });
    expect(config.headers['Idempotency-Key']).toEqual(expect.any(String));
    expect(view.queryByTestId('add-client-sheet')).toBeNull();
    expect(view.getByTestId(`space-access-member-${RILEY}`)).toBeTruthy();
    expect(view.getByText('2 members')).toBeTruthy();
    expect(view.queryByText(/invite sent/i)).toBeNull();
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
  });

  it('the line goes when it stops being true: that client is removed again', async () => {
    serve(ALL);
    answer([asClient(JORDAN, 'Jordan'), asClient(RILEY, 'Riley')]);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByText('Riley Hart is in Program chat.')).toBeTruthy());
    await press(view, `space-access-options-${RILEY}`);
    await press(view, 'space-access-remove');
    http[ROSTER_URL] = roster([asClient(JORDAN, 'Jordan')]);
    await press(view, 'space-access-remove-confirm-confirm');
    await waitFor(() => expect(view.queryByTestId(`space-access-member-${RILEY}`)).toBeNull());
    expect(view.queryByTestId('space-access-said')).toBeNull();
  });

  const LEFT_URL = `${COHORT_URL}/left`;
  const leftBy = (...ids: string[]) => ({ cohort_id: SPACE, left: ids.map((user_id) => ({ user_id, name: 'Riley', left_at: '2026-12-20T09:00:00.000Z' })) });
  it.each([
    ['package', 'the client had left', leftBy(AVERY, RILEY), 'Riley Hart left Program chat. Ask them to tap Join to come back.'],
    ['package', 'the client had not left: the package is what is missing', leftBy(AVERY), 'Riley Hart is not in yet. Program chat opens with its package.'],
    ['package', 'who left cannot be read: no cause is named', axiosErr(503), 'Riley Hart is not in yet.'],
    ['clients', 'the client had left', undefined, 'Riley Hart left Program chat. Ask them to tap Join to come back.'],
    ['members', 'the client had left', undefined, 'Riley Hart left Program chat. Ask them to tap Join to come back.'],
  ])('a %s space whose list still misses the client, %s', async (visibility, _what, left, line) => {
    serve({ ...ALL, [COHORT_URL]: cohort(visibility), ...(left ? { [LEFT_URL]: left } : {}) });
    answer([asClient(JORDAN, 'Jordan')]);
    const view = await openAccess();
    await waitFor(() => expect(view.getByText('1 member')).toBeTruthy());
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByText(line)).toBeTruthy());
    expect(view.queryByText(/ is in Program chat|opens it to all clients/)).toBeNull();
    expect(reads(LEFT_URL)).toBe(visibility === 'package' ? 1 : 0);
    expect(mockHaptics.success).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('who left is asked only after a miss, never when the client is in', async () => {
    serve();
    http[ROSTER_URL] = roster(PACKAGE_ROSTER.filter((m) => m.user_id !== RILEY));
    answer(PACKAGE_ROSTER);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByText('Riley Hart is in Program chat.')).toBeTruthy());
    expect(reads(LEFT_URL)).toBe(0);
  });

  it('what came of the add comes into sight by itself: the page goes to its end, once, and not before there is a line', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: (o?: unknown) => void }, 'scrollToEnd').mockImplementation(() => undefined);
    toEnd.mockClear(); // the preset's ScrollView keeps one mock for the whole file
    serve(ALL);
    answer([asClient(JORDAN, 'Jordan'), asClient(RILEY, 'Riley')]);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    expect(toEnd).not.toHaveBeenCalled();
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(toEnd).toHaveBeenCalledWith({ animated: true }));
    expect(view.getByText('Riley Hart is in Program chat.')).toBeTruthy();
    expect(toEnd).toHaveBeenCalledTimes(1);
  });

  it('an add whose answer got lost: it says why and reads the list again, so a client who got in all the same is shown', async () => {
    serve(ALL);
    mockPost.mockImplementation(async () => { http[ROSTER_URL] = roster([asClient(JORDAN, 'Jordan'), asClient(RILEY, 'Riley')]); throw axiosErr(504); });
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(offered(view)).toEqual(['Avery Stone']));
    expect(view.getByTestId(`space-access-member-${RILEY}`, { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByTestId('space-access-said', { includeHiddenElements: true })).toBeNull();
  });

  it('a refused add says why, keeps the sheet and adds nobody; the next tap tries again', async () => {
    serve(ALL);
    const err = axiosErr(404);
    mockPost.mockRejectedValue(err);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    const words = describeCommunityFailure(err, 'moderate');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(words.title, words.message));
    expect(view.getByTestId('add-client-sheet')).toBeTruthy();
    expect(view.queryByTestId('space-access-said')).toBeNull();
    answer([asClient(JORDAN, 'Jordan'), asClient(RILEY, 'Riley')]);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByText('Riley Hart is in Program chat.')).toBeTruthy());
  });

  it('added, but the list cannot be read again: it says so, and does not say who is in', async () => {
    serve(ALL);
    mockPost.mockImplementation(async () => { http[ROSTER_URL] = axiosErr(503); return { data: { member: {} } }; });
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Space not loaded', expect.any(String)));
    expect(view.queryByTestId('space-access-said')).toBeNull();
  });

  it('nobody is left to add: the sheet says so and offers nobody', async () => {
    serve({ ...ALL, [ROSTER_URL]: roster([asClient(JORDAN, 'Jordan'), asClient(RILEY, 'Riley'), asClient(AVERY, 'Avery')]) });
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await waitFor(() => expect(view.getByText('No one else to add.')).toBeTruthy());
    expect(offered(view)).toEqual([]);
  });

  it.each([
    ['no clients', [], 'No clients yet', 'No one else to add.'],
    ['only a client who is archived and one without a name', [client(DREW, 'Drew Park', true), client(uuid(35), ' ')], 'No one else to add.', 'No clients yet'],
  ])('a coach with %s reads a line that is true', async (_who, clients, line, never) => {
    serve(ALL);
    mockClients.mockResolvedValue({ data: clients });
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await waitFor(() => expect(view.getByText(line)).toBeTruthy());
    expect(view.queryByText(never)).toBeNull();
  });

  it.each([[7, false], [8, true]])('with %i clients to choose from the search box stands: %s', async (n, there) => {
    serve(ALL);
    mockClients.mockResolvedValue({ data: Array.from({ length: n }, (_, i) => client(uuid(60 + i), `Client ${String.fromCharCode(65 + i)}`)) });
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    expect(!!view.queryByTestId('add-client-search')).toBe(there);
  });

  it('the search narrows by any part of the name, says when nobody matches, and stays while it narrows', async () => {
    serve(ALL);
    mockClients.mockResolvedValue({ data: [...CLIENTS, ...Array.from({ length: 7 }, (_, i) => client(uuid(60 + i), `Client ${String.fromCharCode(65 + i)}`))] });
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    const type = (t: string) => act(async () => { fireEvent.changeText(view.getByTestId('add-client-search'), t); });
    expect(view.getByTestId('add-client-search').props.accessibilityLabel).toBe('Search clients');
    await type('hart ri');
    expect(offered(view)).toEqual(['Riley Hart']);
    await type('zzz');
    expect(offered(view)).toEqual([]);
    expect(view.getByText('No clients match "zzz".')).toBeTruthy();
  });

  it('KT-2: a client I blocked is not offered', async () => {
    serve(ALL);
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: RILEY, displayName: 'Riley', blockedAt: '2026-12-01T00:00:00Z' }] }); });
    try {
      const view = await openAccess();
      await loaded(view);
      await add(view);
      await listed(view);
      expect(offered(view)).toEqual(['Avery Stone']);
    } finally {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [] }); });
    }
  });

  it('KT-2: a client I block takes the line about them along', async () => {
    serve({ ...ALL, [COHORT_URL]: cohort('package') });
    http[LEFT_URL] = leftBy(RILEY);
    answer([asClient(JORDAN, 'Jordan')]);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await listed(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByText('Riley Hart left Program chat. Ask them to tap Join to come back.')).toBeTruthy());
    try {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: RILEY, displayName: 'Riley', blockedAt: '2026-12-01T00:00:00Z' }] }); });
      expect(view.queryByTestId('space-access-said')).toBeNull();
    } finally {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [] }); });
    }
  });

  it('clients that do not load say so with Try again, which reads them again', async () => {
    serve(ALL);
    mockClients.mockRejectedValueOnce(axiosErr(500));
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await waitFor(() => expect(view.getByText('Clients did not load. Check the connection and try again.')).toBeTruthy());
    await press(view, 'add-client-error-retry');
    await listed(view);
  });

  it.each(['the space above the sheet', 'Android Back'])('%s closes the sheet and adds nobody', async (how) => {
    serve(ALL);
    const view = await openAccess();
    await loaded(view);
    await add(view);
    await act(async () => {
      if (/Back/.test(how)) fireEvent(view.getByTestId('add-client-modal'), 'requestClose');
      else fireEvent.press(view.getByTestId('add-client-scrim', { includeHiddenElements: true }));
    });
    expect(view.queryByTestId('add-client-sheet')).toBeNull();
    expect(mockPost).not.toHaveBeenCalled();
  });

  // SHEET-CLOSE-M, from the LO seat of growth-project-mobile#1356: Android takes the sheet away in one step, and it stayed over the page once another window had been open.
  it.each([
    ['a look at the menu of a row', 'the space above the sheet'], ['a look at the menu of a row', 'Android Back'],
    ['a removal', 'the space above the sheet'], ['a removal', 'Android Back'],
  ])('Android, after %s: %s closes the sheet, and the next one opens and closes too', async (first, how) => {
    as('android');
    serve({ [COHORT_URL]: cohort('clients'), [ROSTER_URL]: roster([asClient(JORDAN, 'Jordan'), asClient(AVERY, 'Avery')]) });
    const view = await openAccess();
    await loaded(view);
    await press(view, `space-access-options-${JORDAN}`);
    if (first === 'a removal') {
      http[ROSTER_URL] = roster([asClient(AVERY, 'Avery')]);
      await press(view, 'space-access-remove');
      await press(view, 'space-access-remove-confirm-confirm');
      await waitFor(() => expect(view.queryByTestId(`space-access-member-${JORDAN}`)).toBeNull());
    } else await press(view, 'space-access-menu-dismiss');
    for (let i = 0; i < 2; i += 1) {
      await add(view);
      await act(async () => {
        if (/Back/.test(how)) fireEvent(view.getByTestId('add-client-modal'), 'requestClose');
        else fireEvent.press(view.getByTestId('add-client-scrim', { includeHiddenElements: true }));
      });
      expect(view.queryByTestId('add-client-sheet')).toBeNull();
    }
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe('A4: Change visibility', () => {
  it('A4: opens New space at step 2 for this space with the current choice', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    await press(view, 'space-access-change');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(ref.getCurrentRoute()?.params).toEqual({ edit: { cohortId: SPACE, name: 'Program chat', visibility: 'package', packageIds: ['pkg-spring'] } });
    expect(view.getByTestId('new-space-title').props.children).toBe('Change visibility');
    expect(view.getByText('Who can join Program chat?')).toBeTruthy();
  });
});

describe('A5 and A6: Remove from the row menu', () => {
  it.each([
    ['public', 'They leave Program chat. The link still lets anyone join.'],
    ['clients', 'They can no longer open it.'],
    ['package', 'They can no longer open it.'],
    ['members', 'They can no longer open it.'],
  ])('the question before a removal is true in a %s space', async (visibility, then) => {
    serve({ [COHORT_URL]: cohort(visibility) });
    const view = await openAccess();
    await waitFor(() => expect(view.getByText('3 members')).toBeTruthy());
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    expect(view.getByText(`Remove Jordan from Program chat? ${then}`)).toBeTruthy();
  });

  it('A5: Options for {name}, then Remove, then the confirm; DELETE goes out once and the row leaves', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    const options = view.getByTestId(`space-access-options-${JORDAN}`);
    expect(options.props.accessibilityLabel).toBe('Options for Jordan');
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    expect(view.getByText('Remove this client')).toBeTruthy();
    expect(view.getByText('Remove Jordan from Program chat? They can no longer open it.')).toBeTruthy();
    expect(view.queryAllByText(/cohort/i)).toEqual([]);
    expect(mockDelete).not.toHaveBeenCalled();
    http[ROSTER_URL] = roster(PACKAGE_ROSTER.filter((m) => m.user_id !== JORDAN));
    await press(view, 'space-access-remove-confirm-confirm');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete.mock.calls[0][0]).toBe(`/community/cohorts/${SPACE}/members/${JORDAN}`);
    await waitFor(() => expect(view.queryByTestId(`space-access-member-${JORDAN}`)).toBeNull());
    expect(view.getByText('2 members')).toBeTruthy();
  });

  it('A5: Cancel on the confirm removes no one', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    await press(view, 'space-access-remove-confirm-cancel');
    expect(mockDelete).not.toHaveBeenCalled();
    expect(view.getByTestId(`space-access-member-${JORDAN}`)).toBeTruthy();
  });

  it('A5: a refused remove says why (the shared community words) and the row comes back', async () => {
    serve();
    // A 404 (the person is no longer in the space): the shared words carry no per-call reference.
    const err = axiosErr(404);
    mockDelete.mockReset().mockRejectedValue(err);
    const view = await openAccess();
    await loaded(view);
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    await press(view, 'space-access-remove-confirm-confirm');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    const words = describeCommunityFailure(err, 'moderate');
    expect(Alert.alert).toHaveBeenCalledWith(words.title, words.message);
    await waitFor(() => expect(view.getByTestId(`space-access-member-${JORDAN}`)).toBeTruthy());
  });

  it('A5: a remove refused because the space is gone says so in the coach\'s words (#CABO-E6)', async () => {
    serve();
    await setUserCache({ id: 'coach-sam', email: 'coach-sam', role: 'coach' });
    mockDelete.mockReset().mockRejectedValue(axiosErr(404, { code: 'community.cohort.not_found' }));
    const view = await openAccess();
    await loaded(view);
    await press(view, `space-access-options-${JORDAN}`);
    await press(view, 'space-access-remove');
    await press(view, 'space-access-remove-confirm-confirm');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(expect.any(String), 'This space is no longer available. Go back and refresh.'));
    await clearUserCache();
  });

  it('A6: a person the rule lets in with no membership row has no menu (the server has nothing to remove)', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    expect(view.getByTestId(`space-access-member-${AVERY}`)).toBeTruthy();
    expect(view.queryByTestId(`space-access-options-${AVERY}`)).toBeNull();
    expect(view.getByTestId(`space-access-options-${RILEY}`)).toBeTruthy();
  });
});

describe('A7: a client the coach blocked, #ALM-E243 "keep their row, with Remove" (it left the list at once before)', () => {
  const member1 = `space-access-member-${JORDAN}`;
  const block = (...ids: string[]) => act(async () => { useBlockedUsersStore.setState({ blocked: ids.map((id) => ({ id, displayName: 'x', blockedAt: '2026-12-01T00:00:00Z' })) }); });
  const isBlocked = (id: string) => useBlockedUsersStore.getState().isBlocked(id);
  afterEach(() => block());

  it('blocked from another screen, the row stays in its place, "Blocked" stands where why they are in stood, and the count holds them once', async () => {
    serve();
    const view = await openAccess();
    await loaded(view);
    const order = () => view.getAllByTestId(/^space-access-member-/).map((r) => r.props.testID);
    const before = { order: order(), reads: reads(ROSTER_URL) };
    await block(JORDAN);
    const row = within(view.getByTestId(member1));
    expect(row.getByText('Jordan')).toBeTruthy();
    expect(row.getByText('Blocked')).toBeTruthy();
    expect(row.queryByText(/Spring|until/)).toBeNull();
    expect(row.getByLabelText('Jordan, Blocked')).toBeTruthy();
    expect(view.getAllByText('Blocked')).toHaveLength(1); // nobody else's row says it
    expect({ order: order(), reads: reads(ROSTER_URL) }).toEqual(before);
    expect(view.getByText('3 members')).toBeTruthy(); // as the server's own count, which holds them too
    await block(); // the block ended in Community safety
    expect(within(view.getByTestId(member1)).getByText('Spring 8-week plan · until Dec 9')).toBeTruthy();
  });

  it('the three dots hold Remove and nothing else; after Remove the row goes, and the block stays as it was', async () => {
    serve();
    await block(JORDAN);
    const view = await openAccess();
    await loaded(view);
    expect(view.getByTestId(`space-access-options-${JORDAN}`).props.accessibilityLabel).toBe('Options for Jordan');
    await press(view, `space-access-options-${JORDAN}`);
    expect(within(view.getByTestId('space-access-menu')).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Dismiss', 'Remove']);
    await press(view, 'space-access-remove');
    expect(view.getByText('Remove Jordan from Program chat? They can no longer open it.')).toBeTruthy();
    http[ROSTER_URL] = roster(PACKAGE_ROSTER.filter((m) => m.user_id !== JORDAN));
    await press(view, 'space-access-remove-confirm-confirm');
    await waitFor(() => expect(view.queryByTestId(member1)).toBeNull());
    expect(view.getByText('2 members')).toBeTruthy();
    expect(mockDelete.mock.calls.map(([url]) => url)).toEqual([`/community/cohorts/${SPACE}/members/${JORDAN}`]);
    expect(mockPost).not.toHaveBeenCalled();
    expect(isBlocked(JORDAN)).toBe(true);
  });

  it('a blocked client the rule lets in with no row of their own says Blocked and has no dots, as everybody without a row', async () => {
    serve();
    await block(AVERY);
    const view = await openAccess();
    await loaded(view);
    expect(within(view.getByTestId(`space-access-member-${AVERY}`)).getByText('Blocked')).toBeTruthy();
    expect(view.queryByTestId(`space-access-options-${AVERY}`)).toBeNull();
  });
});

describe('A8: loading and a failed read', () => {
  it('A8: loading is the still skeleton, "Loading your community", busy', async () => {
    serve({ [ROSTER_URL]: PENDING });
    const view = await openAccess();
    const loading = view.getByTestId('space-access-loading');
    expect(loading.props.accessibilityLabel).toBe('Loading your community');
    expect(loading.props.accessibilityState).toEqual({ busy: true });
    expect(view.queryByTestId('space-access-change')).toBeNull();
  });

  it('A8: a failed read says the s03 words; Try again reads again and shows the page', async () => {
    serve({ [ROSTER_URL]: axiosErr(503) });
    const view = await openAccess();
    await waitFor(() => expect(view.getByTestId('space-access-error')).toBeTruthy());
    expect(view.getByText('Your community did not load. Check your connection, then try again.')).toBeTruthy();
    expect(view.queryByTestId('space-access-change')).toBeNull();
    http[ROSTER_URL] = roster(PACKAGE_ROSTER);
    await press(view, 'space-access-retry');
    await loaded(view);
    expect(view.getByText('3 members')).toBeTruthy();
  });
});
