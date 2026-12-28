/**
 * COACH-COMMUNITY-NAME-M: "The top says Sam's Strength Club, and I typed it once." The coach's real Community Home, its
 * sheet behind the name and the sheet "Community name", over React Native's own Modal as an iPhone takes it
 * (testSupport/phoneWindows). Only the HTTP edge, the phone's store, the haptics and the page's neighbours are made up.
 * The answers are growth-project-backend's own (b#1460: PATCH /community/workspaces/:id, `named`, `suggested_name`).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform, StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { as, freshPhone, later, phone, say } from '../../../../testSupport/phoneWindows';
import { crisisButtons, drawnText, reachOut } from '../../../../testSupport/crisisCall';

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
import { communityApi } from '../../../../api/communityApi';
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


const LOST = Object.assign(new Error('Network Error'), { isAxiosError: true });
const spinner = (view: View) => off(view);

describe('LS attacks', () => {
  it('A1 what the coach types while the name is on its way is not thrown away', async () => {
    const view = await sheet(community());
    const answer = slowly();
    await type(view, 'Northsid');
    await tap(view, 'community-name-save');
    const field = at(view, 'community-name-field').props;
    if (field.editable !== false) await type(view, 'Northside');
    await answer(named('Northsid'));
    await later(1000);
    console.log('A1', field.editable, seen(), top(view), mockPatch.mock.calls.map((c) => c[1].name));
    expect(field.editable === false || seen() === 'community-name-window').toBe(true);
  });

  it('A2 a save whose answer was lost: the Home reads the name again', async () => {
    const view = await sheet(community());
    const before = reads();
    mockPatch.mockImplementationOnce(async (_u: string, { name }: { name: string }) => { server = named(name); throw LOST; });
    await tap(view, 'community-name-save');
    await later(1000);
    const said = why(view);
    await tap(view, 'community-name-scrim');
    await later(5000);
    console.log('A2', said, top(view), reads() - before);
    expect(top(view)).toBe(CLUB);
  });

  it('A2b the same, and Save again from the open sheet works', async () => {
    const view = await sheet(community());
    mockPatch.mockImplementationOnce(async (_u: string, { name }: { name: string }) => { server = named(name); throw LOST; });
    await tap(view, 'community-name-save');
    await later(1000);
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), top(view), mockPatch.mock.calls.length]).toEqual(['the page', CLUB, 2]);
  });

  it('A3 a refusal that comes after the coach typed on', async () => {
    const view = await sheet(community());
    let refuse: (e: unknown) => void = () => undefined;
    mockPatch.mockImplementationOnce(() => new Promise((_r, j) => { refuse = j; }));
    await type(view, '\u200b\u200b');
    await tap(view, 'community-name-save');
    await type(view, 'Northside');
    await say(() => refuse(refusal(400, { message: [RULE] })));
    await later(1000);
    console.log('A3', typed(view), why(view), off(view));
    expect(typed(view)).toBe('Northside');
  });

  it.each([400, 401, 402, 403, 404, 409, 413, 422, 429, 500, 502, 503])('A4 status %s: words stay, sheet open, can be closed and saved again', async (status) => {
    const view = await sheet(community());
    await type(view, 'Northside');
    mockPatch.mockRejectedValueOnce(refusal(status, status === 409 ? { code: 'community.workspace.archived' } : status === 403 ? { code: 'community.workspace.not_coach' } : {}));
    await tap(view, 'community-name-save');
    await later(1000);
    console.log('A4', status, why(view));
    expect([seen(), typed(view), off(view)]).toEqual(['community-name-window', 'Northside', { disabled: false, busy: false }]);
    await tap(view, 'community-name-scrim');
    await later(1000);
    expect(seen()).toBe('the page');
  });

  it('A5 the name Community', async () => {
    const view = await sheet(community());
    mockPatch.mockImplementation(async (_u: string, { name }: { name: string }) => { server = community({ name, named: name !== 'Community' }); return { data: server }; });
    await type(view, 'Community');
    await tap(view, 'community-name-save');
    await later(1000);
    console.log('A5', seen(), top(view), mockTicks.success.mock.calls.length);
  });

  it('A6 rolling release: the new server took the name, the old one answers the read', async () => {
    const view = await sheet(community());
    mockPatch.mockImplementation(async (_u: string, { name }: { name: string }) => { server = { feature_flag_state: 'enabled', id: WS, name, access: 'owner' }; return { data: named(name) }; });
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), top(view)]).toEqual(['the page', CLUB]);
    await menu(view);
    expect(view.queryByTestId('coach-home-menu-name', { includeHiddenElements: true })).toBeNull();
  });

  it('A6b rolling release: the old server has no route', async () => {
    const view = await sheet(community());
    mockPatch.mockRejectedValueOnce(refusal(404, { message: 'Cannot PATCH /community/workspaces/x' }));
    await tap(view, 'community-name-save');
    await later(1000);
    console.log('A6b', why(view));
    expect(top(view)).toBe("Sam's community");
  });

  it('A7 pasted lines, right-to-left, a mark alone', async () => {
    const view = await sheet(community());
    const sent: string[] = [];
    mockPatch.mockImplementation(async (_u: string, { name }: { name: string }) => { sent.push(name); throw refusal(429, {}); });
    for (const w of ["Sam's\nStrength\r\n Club", '\u05d4\u05e7\u05d1\u05d5\u05e6\u05d4 \u05e9\u05dc \u05d3\u05e0\u05d4', '\u200f\u200f', '\u{1F1FA}\u{1F1F8}', '\u{1D4E2}\u{1D4EA}\u{1D4F6}']) {
      await type(view, w);
      await tap(view, 'community-name-save');
      await later(200);
    }
    console.log('A7', JSON.stringify(sent));
    expect(sent.length).toBe(5);
  });

  it('A8 the read after the save fails: the new name stays on top', async () => {
    const view = await sheet(community());
    mockPatch.mockImplementation(async (_u: string, { name }: { name: string }) => { server = Promise.reject(LOST); (server as Promise<unknown>).catch(() => undefined); return { data: named(name) }; });
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), top(view), letter(view)]).toEqual(['the page', CLUB, 'S']);
  });

  it('A9 the page goes while the name is on its way: no error, and the crisis line still reaches its writer', async () => {
    const view = await sheet(community());
    const answer = slowly();
    await tap(view, 'community-name-save');
    await say(() => { view.unmount(); });
    await answer(named(CLUB, { crisis_flag: true }));
    await later(1000);
    expect((Alert.alert as jest.Mock).mock.calls.length).toBe(1);
  });

  it('A10 a hundred thousand letters pasted', async () => {
    const view = await sheet(community());
    await type(view, 'a'.repeat(100_000));
    expect([why(view), off(view).disabled]).toEqual([RULE, true]);
  });

  it('A11 the community is switched off while the sheet stands open', async () => {
    const view = await sheet(community());
    await say(() => { qc.setQueryData([...communityKeys.all, 'me'], (old: object) => ({ ...old, feature_flag_state: 'disabled', workspace_id: null })); });
    await tap(view, 'community-name-save');
    await later(1000);
    console.log('A11', JSON.stringify(mockPatch.mock.calls.map((c) => c[0])), qc.getQueryCache().getAll().map((q) => JSON.stringify(q.queryKey)));
  });

  it('A12 answers of the wrong shape', async () => {
    const view = await sheet(community());
    for (const bad of [null, '', [], { name: 5 }, '<html>']) {
      mockPatch.mockImplementationOnce(async () => ({ data: bad }));
      await tap(view, 'community-name-save');
      await later(300);
      console.log('A12', JSON.stringify(bad), seen(), why(view));
    }
  });
});
void spinner;
