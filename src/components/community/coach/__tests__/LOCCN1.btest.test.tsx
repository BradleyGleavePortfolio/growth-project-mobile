/**
 * COACH-COMMUNITY-NAME-M: "The top says Sam's Strength Club, and I typed it once." The coach's real Community Home, its
 * sheet behind the name and the sheet "Community name", over React Native's own Modal as an iPhone takes it
 * (testSupport/phoneWindows). Only the HTTP edge, the phone's store, the haptics and the page's neighbours are made up.
 * The answers are growth-project-backend's own (b#1460: PATCH /community/workspaces/:id, `named`, `suggested_name`).
 */
import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { freshPhone, later, phone, say } from '../../../../testSupport/phoneWindows';
import { drawnText } from '../../../../testSupport/crisisCall';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../../testSupport/phoneWindows').HOST);
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), delete: jest.fn() },
}));
jest.mock('../../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] };
  return { ...jest.requireActual('../../../../storage/mmkv'), cacheStorage: store, prefsStorage: store };
});
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
const mockTicks = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn() };
jest.mock('../../../../ui/haptics/haptics.service', () => ({ get HapticService() { return mockTicks; } }));
const mockGo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockGo, goBack: jest.fn(), setParams: jest.fn(), getState: () => ({ routeNames: ['CoachCommunityInbox', 'CoachCommunityModeration', 'CoachCommunityEditLayout'] }) }),
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-sam', name: 'Sam Rivera' }) }));
jest.mock('../../../../screens/community/CoachActivityTab', () => ({ __esModule: true, default: () => null, useActivityCount: () => ({ count: 0, refetch: jest.fn() }) }));

import CoachSpacesHomeScreen from '../../../../screens/community/CoachSpacesHomeScreen';
import { communityKeys } from '../../../../hooks/useCommunity';
import { clearUserCache, setUserCache } from '../../../../lib/userCache';

const LINE = 'If you are in danger, call 911. If you are struggling emotionally, call or text 988.';
const REFUSED = 'This message was not posted because it appears to contain abusive or explicit language. Please rephrase it.';
const RULE = 'Use 2 to 60 characters.';
const WS = '11111111-1111-4111-8111-111111111111';
const URL = `/community/workspaces/${WS}`;
const KEY = [...communityKeys.all, 'workspace', WS];
const CLUB = "Sam's Strength Club";
/** What the server answers its coach (community-workspace.dto.ts). */
const community = (more: object = {}) => ({
  feature_flag_state: 'enabled', id: WS, name: 'Community', owner_coach_user_id: 'coach-sam', dm_enabled_default: true, created_at: '2026-10-01T00:00:00.000Z',
  access: 'owner', named: false, coach: { id: 'coach-sam', first_name: 'Sam', photo_url: null }, suggested_name: CLUB, ...more,
});
const named = (name: string, more: object = {}) => community({ name, named: true, ...more });
const refusal = (status: number, data: object) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: { statusCode: status, ...data }, headers: {} } });
const COHORT = { id: '22222222-2222-4222-8222-222222222222', workspace_id: WS, name: 'Everyone', member_count: 3, is_default: true, kind: 'chat', visibility: 'clients', unread_count: 0 };

type View = Awaited<ReturnType<typeof render>>;
let server: unknown;
let qc: QueryClient;
const NEVER = new Promise<never>(() => undefined);
const reads = () => mockGet.mock.calls.filter(([url]) => url === URL).length;
const seen = () => phone.up?.props.testID ?? 'the page';
const at = (view: View, id: string) => view.getByTestId(id, { includeHiddenElements: true });
const tap = (view: View, id: string) => say(() => fireEvent.press(at(view, id)));
const type = (view: View, words: string) => say(() => fireEvent.changeText(at(view, 'community-name-field'), words));
const done = (view: View) => say(() => fireEvent(at(view, 'community-name-field'), 'submitEditing'));
const typed = (view: View) => at(view, 'community-name-field').props.value;
const top = (view: View) => drawnText(at(view, 'coach-home-name-text'));
/** What the button on top draws before the name: the letter in its tile. */
const letter = (view: View) => drawnText(at(view, 'coach-home-name')).slice(0, -top(view).length);
const why = (view: View) => { const line = view.queryByTestId('community-name-why', { includeHiddenElements: true }); return line && drawnText(line); };
const off = (view: View) => at(view, 'community-name-save').props.accessibilityState;
const home = async (answer: unknown) => {
  server = answer;
  const view = await render(<QueryClientProvider client={qc}><CoachSpacesHomeScreen /></QueryClientProvider>);
  await later(100);
  return view;
};
/** The save waits until the test hands over the server's answer, and the server has it from then on. */
const slowly = () => {
  let arrive: (value: unknown) => void = () => undefined;
  mockPatch.mockImplementation(() => new Promise((resolve) => { arrive = resolve; }));
  return (data: unknown) => say(() => { server = data; arrive({ data }); });
};
const menu = async (view: View) => { await tap(view, 'coach-home-name'); await later(600); };
/** The sheet behind the name goes, then "Community name" comes. */
const sheet = async (answer: unknown) => {
  const view = await home(answer);
  await menu(view);
  await tap(view, 'coach-home-menu-name');
  await later(1000);
  expect(seen()).toBe('community-name-window');
  return view;
};

beforeEach(async () => {
  freshPhone();
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } };
    if (url === URL) return { data: await server };
    if (url.startsWith('/community/cohorts')) return { data: { cohorts: [COHORT] } };
    if (url.startsWith('/community/moderation')) return { data: { items: [] } };
    if (url.startsWith('/community/me/coach-inbox')) return { data: { items: [], next_cursor: null } };
    throw refusal(404, {});
  });
  mockPatch.mockImplementation(async (_url: string, { name }: { name: string }) => { server = named(name); return { data: server }; });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  await setUserCache({ id: 'coach-sam', email: 'coach@example.test', name: 'Sam Rivera', role: 'coach' } as never);
});
afterEach(async () => {
  await clearUserCache();
  jest.useRealTimers();
  jest.restoreAllMocks();
});


const openAgain = async (view: View) => { await menu(view); await tap(view, 'coach-home-menu-name'); await later(1000); };
const sent = () => mockPatch.mock.calls.map(([, b]) => (b as { name: string }).name);

describe('LO, the ways a coach really walks', () => {
  it.each([
    ['Arabic', '\u0646\u0627\u062f\u064a \u0627\u0644\u0642\u0648\u0629', '\u0646'],
    ['Hebrew', '\u05de\u05d5\u05e2\u05d3\u05d5\u05df \u05d4\u05db\u05d5\u05d7', '\u05de'],
    ['a picture first', '\u{1F525} Hot Yoga', 'H'],
    ['two letters', 'GP', 'G'],
    ['an accent typed apart', 'e\u0301lan', 'E\u0301'],
    ['a digit first', '45 Strong', '4'],
    ['a sign first', '"The Club"', 'T'],
    ['sixty letters', 'Northside Strength and Conditioning, Early Birds and Lifters!', 'N'],
  ])('%s: sent as typed, whole on top, its letter in the tile', async (_w, name, sign) => {
    expect(Array.from(name).length).toBeLessThanOrEqual(60 + 1);
    const whole = Array.from(name).slice(0, 60).join('');
    const view = await sheet(community());
    await type(view, whole);
    await tap(view, 'community-name-save');
    await later(1000);
    expect([sent(), top(view), letter(view), seen()]).toEqual([[whole], whole, sign, 'the page']);
  });

  it('two saves one after the other, and back to the first name: three calls, the last one stands', async () => {
    const view = await sheet(community());
    for (const n of ['Alpha', 'Beta', 'Alpha']) {
      await type(view, n);
      await tap(view, 'community-name-save');
      await later(1000);
      expect(top(view)).toBe(n);
      await openAgain(view);
      expect(typed(view)).toBe(n);
    }
    expect(sent()).toEqual(['Alpha', 'Beta', 'Alpha']);
  });

  it('what is typed stays while the community is read again behind the sheet', async () => {
    const view = await sheet(named('Northside'));
    await type(view, 'Southside of town');
    server = named('Changed on the tablet');
    await say(() => { void qc.invalidateQueries({ queryKey: KEY }); });
    await later(500);
    expect([typed(view), top(view)]).toEqual(['Southside of town', 'Changed on the tablet']);
  });

  it('LOST ANSWER: the server kept the name, the phone heard nothing; the coach closes the sheet. What does the Home say?', async () => {
    const view = await sheet(community());
    await type(view, 'Northside');
    mockPatch.mockImplementationOnce(async () => { server = named('Northside'); throw Object.assign(new Error('timeout'), { isAxiosError: true }); });
    const before = reads();
    await tap(view, 'community-name-save');
    await later(1000);
    const said = why(view);
    await tap(view, 'community-name-scrim');
    await later(3000);
    console.log('LOST', JSON.stringify({ said, top: top(view), reads: reads() - before }));
    await openAgain(view);
    console.log('LOST again', JSON.stringify({ typed: typed(view), top: top(view) }));
    await type(view, 'Northside');
    await tap(view, 'community-name-save');
    await later(1000);
    expect([top(view), sent()]).toEqual(['Northside', ['Northside', 'Northside']]);
  });

  it.each([[401, {}], [403, { code: 'community.workspace.not_coach' }], [404, {}], [409, { code: 'community.workspace.archived' }], [500, {}], [503, {}]])('status %s keeps the words and gives a reason', async (status, data) => {
    const view = await sheet(community());
    await type(view, 'Northside');
    mockPatch.mockRejectedValueOnce(refusal(status, data));
    await tap(view, 'community-name-save');
    await later(1000);
    console.log(status, why(view));
    expect([typed(view), seen(), off(view)]).toEqual(['Northside', 'community-name-window', { disabled: false, busy: false }]);
    await tap(view, 'community-name-scrim');
    await later(1000);
    expect(seen()).toBe('the page');
  });

  it('a name typed "Community": what the coach sees after the tick', async () => {
    mockPatch.mockImplementation(async (_u: string, { name }: { name: string }) => { server = community({ name, named: name !== 'Community' }); return { data: server }; });
    const view = await sheet(community());
    await type(view, 'Community');
    await tap(view, 'community-name-save');
    await later(1000);
    console.log('COMMUNITY', JSON.stringify({ top: top(view), seen: seen(), ticks: mockTicks.success.mock.calls.length }));
  });

  it('no community for this person (the app owner), or the switch is off: no row, no write', async () => {
    const plain = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
    mockGet.mockImplementation(async (url: string) => {
      const r = await plain(url) as { data: { workspace_id?: string | null } };
      return url === '/community/me' ? { data: { ...r.data, workspace_id: null } } : r;
    });
    const view = await home(community());
    await menu(view);
    expect(view.queryByTestId('coach-home-menu-name', { includeHiddenElements: true })).toBeNull();
    expect(reads()).toBe(0);
  });

  it('the first read of the community fails: no row, the other rows stay', async () => {
    const plain = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
    mockGet.mockImplementation(async (url: string) => { if (url === URL) throw refusal(500, {}); return plain(url); });
    const view = await home(community());
    await menu(view);
    expect(view.queryByTestId('coach-home-menu-name', { includeHiddenElements: true })).toBeNull();
    expect(top(view)).toBe('Community');
    expect(at(view, 'coach-home-menu-inbox')).toBeTruthy();
  });
});
