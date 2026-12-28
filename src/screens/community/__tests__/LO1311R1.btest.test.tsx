/**
 * btest, LO seat, growth-project-mobile#1311 round 1. Two answers of Who has access: one that a coach does not get to
 * see, one that is not so. The stand-ins are CSAMAccess.test.tsx's own; the page, its hooks and its sheets are the real ones.
 *   B1  after Add a client the line that says what came of it stands under the last row: with 24 people it is below the
 *       screen, also when the coach stood at the very end of the list, and nothing brings it into sight.
 *   B2  in a package space a client who HAS the package and had left the space is told of as one without the package.
 */
import React from 'react';
import { Alert, ScrollView } from 'react-native';
import { engine, findParts, pageLayout, type Part } from '../../../testSupport/pageLayout';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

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
const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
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
afterEach(() => jest.restoreAllMocks());

const openSheet = async (view: View) => {
  await press(view, 'space-access-add');
  await waitFor(() => expect(view.getByTestId('add-client-sheet')).toBeTruthy());
  await waitFor(() => expect(view.queryAllByTestId(/^add-client-row-/).length).toBeGreaterThan(0));
};

describe('B1: what came of an add is in sight', () => {
  beforeAll(() => { engine(); }, 120_000);
  const PHONES = [{ name: 'Samsung, 412 x 915', width: 412, height: 915, text: 1 }, { name: 'small, 360 x 780, text 130 percent', width: 360, height: 780, text: 1.3 }];
  /** The scroll area's height, its content's height, and where the line stands in that content. */
  const measure = (view: View, phone: { width: number; height: number; text: number }) => {
    const tree = view.toJSON() as unknown as Part;
    const [{ part: page }] = findParts(tree, (p) => p.props.testID === 'coach-space-access');
    const frames = pageLayout(page, { ...phone, strip: 0 });
    const [{ part: area }] = findParts(page, (p) => p.props.testID === 'coach-space-access-scroll');
    const room = frames.get(area)!;
    const inside = findParts(area, () => true).map(({ part }) => frames.get(part)!).filter(Boolean);
    const [line] = findParts(page, (p) => p.props.testID === 'space-access-said');
    const bar = 8; // the stand-in phone has no gesture bar: Screen's 24 under the last part is 32 on a phone with one
    return { room: room.height, end: Math.max(...inside.filter((f) => f !== room).map((f) => f.y + f.height)) - room.y + bar, line: line ? { top: frames.get(line.part)!.y - room.y, bottom: frames.get(line.part)!.y + frames.get(line.part)!.height - room.y, rolls: line.inside.includes(area) } : null };
  };
  const twentyFour = Array.from({ length: 24 }, (_, i) => asClient(uuid(200 + i), `Client ${String.fromCharCode(65 + i)}`));

  it.each(PHONES.flatMap((p) => [['is in', p], ['is not in yet', p]] as const))('24 people, the coach at the very end of the list, the client %s: %o', async (what, phone) => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const paid = what === 'is not in yet';
    serve({ [COHORT_URL]: cohort(paid ? 'package' : 'clients', paid ? ['pkg-spring'] : []), [ROSTER_URL]: roster(twentyFour) });
    mockPost.mockImplementation(async () => { http[ROSTER_URL] = roster(paid ? twentyFour : [...twentyFour, asClient(RILEY, 'Riley')]); return { data: { member: {} } }; });
    const view = await openAccess();
    await loaded(view);
    const before = measure(view, phone);
    const offset = Math.max(0, before.end - before.room); // the furthest the coach can have scrolled before the tap
    expect(offset).toBeGreaterThan(0);
    await openSheet(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByTestId('space-access-said')).toBeTruthy());
    const now = measure(view, phone).line!;
    const brought = toEnd.mock.calls.length + to.mock.calls.length > 0 || !now.rolls;
    // Whole on the screen without a finger, or the page brings it there.
    expect({ lineEndsAt: Math.round(now.bottom), theScreenEndsAt: brought ? Infinity : Math.round(offset + before.room), seen: brought || now.bottom <= offset + before.room })
      .toEqual(expect.objectContaining({ seen: true }));
  });
});

describe('B2: a package space, a client who has the package and had left', () => {
  it('is never told of as one without the package, and the coach is not sent to open the space to all clients', async () => {
    // The server's list of a space's people leaves out who left it, whatever they bought (membersNow), and an add does not
    // end a leave; GET .../left names who left (community-leave-mute.service.ts).
    const withoutRiley = PACKAGE_ROSTER.filter((m) => m.user_id !== RILEY);
    serve({ [ROSTER_URL]: roster(withoutRiley), [`${COHORT_URL}/left`]: { cohort_id: SPACE, left: [{ user_id: RILEY, name: 'Riley', left_at: '2026-12-20T09:00:00.000Z' }] } });
    mockPost.mockImplementation(async () => ({ data: { member: { id: uuid(900), user_id: RILEY, role: 'student', status: 'active' } } }));
    const view = await openAccess();
    await loaded(view);
    await openSheet(view);
    await press(view, `add-client-row-${RILEY}`);
    await waitFor(() => expect(view.getByTestId('space-access-said')).toBeTruthy());
    expect(view.queryByText(/opens with its package/)).toBeNull();
    expect(view.queryByText(/opens it to all clients/)).toBeNull();
  });
});
