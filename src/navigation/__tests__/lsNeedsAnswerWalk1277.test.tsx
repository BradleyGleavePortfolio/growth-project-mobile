/**
 * LS round 1 on growth-project-mobile#1277: Done with the coach's real navigator. Each way off the list sends the mark once,
 * with the message of the row; nothing else sends it: a sheet over the list, the lit tab again, a sign-out.
 * Real: CoachNavigator, the Clients page, the Home's own hook. Stand-ins: GET and POST, every other page.
 */
import React from 'react';
import { AppState, Pressable, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockFlags: Record<string, boolean> = { coachTabsV2: true, coachClientLookup: true, coachHomeV11: true, mwbPrograms: true };
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
let mockMe = { id: 'coach-1', role: 'coach' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => {
  const real = jest.requireActual('../../services/api');
  Object.assign(real.default, { get: (url: string) => mockGet(url), post: (url: string, body: unknown) => mockPost(url, body) });
  return real;
});
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ ...jest.requireActual('../../services/commandCenterApi'), __USING_MOCK_DATA: false }));
jest.mock('../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../hooks/usePendingAiDrafts', () => ({ usePendingAiDrafts: () => ({ data: { drafts: [] }, isError: false, refetch: jest.fn() }) }));
jest.mock('../../screens/coach/command-center/coachHomeSources', () => ({
  readOpenAlerts: async () => [],
  coachHomeSources: { actionQueue: async () => [], atRisk: async () => [], ltv: async () => null, nextPayout: async () => null, monthSoFar: async () => ({ totals: { netCents: 0 } }) },
}));
jest.mock('../../screens/coach/home-v11/blockList', () => ({
  needsYouReason: jest.requireActual('../../screens/coach/home-v11/blockList').needsYouReason,
  useCoachBlockList: () => ({ blockedIds: [], known: true }),
}));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../../screens/coach/lookup/ClientPeekSheet', () => ({
  __esModule: true,
  default: ({ client, onOpen, onClose }: { client: object | null; onOpen: (c: object, t: object) => void; onClose: () => void }) => {
    const rn = jest.requireActual('react-native');
    const R = jest.requireActual('react');
    return client ? R.createElement(rn.View, null,
      R.createElement(rn.Pressable, { testID: 'peek-file', onPress: () => onOpen(client, { screen: 'ClientDetail' }) }),
      R.createElement(rn.Pressable, { testID: 'peek-chat', onPress: () => onOpen(client, { screen: 'chat' }) }),
      R.createElement(rn.Pressable, { testID: 'peek-close', onPress: onClose })) : null;
  },
}));

const HOME = '../screens/coach/command-center/CommandCenterScreen';
const LIST = '../screens/coach/ClientsListScreen';
const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const [, modulePath] of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (modulePath === HOME || modulePath === LIST) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock(`../${HOME}`, () => ({
  __esModule: true,
  default: function Home() {
    const { useCoachHomeV11 } = require('../../screens/coach/home-v11/useCoachHomeV11');
    const { coachHomeSources } = require('../../screens/coach/command-center/coachHomeSources');
    const navigation = require('@react-navigation/native').useNavigation();
    const { areas } = useCoachHomeV11(coachHomeSources, mockOverview).data;
    return <Pressable testID="open-needs" onPress={() => navigation.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true })}><Text testID="home">{String(areas.total)}</Text></Pressable>;
  },
}));
const mockOverview = async () => ({ overview: { roster_count: 3 }, home: null, source: 'legacy' });
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
for (const name of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) jest.doMock(`../${name}`, () => ({ __esModule: true, default: () => null }));
const CoachNavigator = require('../CoachNavigator').default;
const { useCoachStore } = require('../../store/coachStore');

const ref = createNavigationContainerRef<ParamListBase>();
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const ago = (days: number) => new Date(new Date().getTime() - days * 86_400_000).toISOString();
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const people = ['ana', 'jordan', 'cy'].map((id) => ({ id, name: `${id} Lee`, email: `${id}@example.com`, role: 'student', created_at: ago(90), activity: { shared: true, last_active_on: today(), check_ins_to_review: 0 } }));
let waits: Record<string, object> = {};
let background: Set<(s: string) => void>;
let clock = 0;
let coach = 0;
let v: RenderResult;
const tree = (inside: React.ReactNode) => <NavigationContainer ref={ref}>{inside}</NavigationContainer>;

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.coachTabsV2 = true;
  coach += 1;
  mockMe = { id: `ls-walk-${coach}`, role: 'coach' };
  useCoachStore.getState().reset();
  waits = Object.fromEntries(['ana', 'jordan', 'cy'].map((id, k) => [id, { count: 1, since: ago(3 - k * 0.1), last_at: ago(2), last_message_id: `m-${id}` }]));
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/coach/messages/unread-count') return { data: { total: 0, by_client: {}, closed_client_ids: [], unanswered_by_client: { ...waits } } };
    return { data: url.startsWith('/coach/clients') && !url.includes('archived') ? people : [] };
  });
  mockPost.mockImplementation(async (url: string) => { if (url.endsWith('/messages/done')) delete waits[url.split('/')[3]]; return { data: { unanswered: null } }; });
  const now = Date.now;
  jest.spyOn(Date, 'now').mockImplementation(() => now() + clock);
  background = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, run: (s: string) => void) => { background.add(run); return { remove: () => { background.delete(run); } }; }) as never);
});
afterEach(() => jest.restoreAllMocks());

const press = async (id: string) => { clock += 5_000; await fireEvent.press(v.getByTestId(id)); await settle(); };
const label = (id: string) => v.queryByTestId(id)?.props.accessibilityLabel ?? null;
const sent = () => mockPost.mock.calls.filter(([url]) => String(url).endsWith('/messages/done'));
const ONCE = [['/coach/clients/jordan/messages/done', { up_to_message_id: 'm-jordan' }]];
const here = () => { const { routes, index } = ref.getRootState(); return [routes[index].name, ref.getCurrentRoute()?.name]; };
const go = async (run: () => void) => { await act(async () => run()); await settle(); };
const openNeeds = async () => { if (here()[0] !== 'CommandCenter') await go(() => ref.navigate('CommandCenter')); await press('open-needs'); };
const start = async () => {
  v = await render(tree(<CoachNavigator />));
  await settle();
  if (here()[0] !== 'CommandCenter') await go(() => ref.navigate('CommandCenter'));
  expect(v.getByTestId('home').props.children).toBe('3');
  await openNeeds();
  expect([v.getByTestId('needs-title').props.children, label('needs-done-jordan')]).toEqual(['Needs you, 3', 'Done, jordan Lee. No answer needed.']);
  await press('needs-done-jordan');
  expect([sent(), v.getByTestId('needs-title').props.children, label('needs-done-jordan')]).toEqual([[], 'Needs you, 2', 'Undo, jordan Lee']);
};

const WAYS: [string, () => Promise<unknown>, string][] = [
  ['Reply on another client', () => press('needs-act-ana'), 'ClientMessages'],
  ['another client\'s file', async () => { await press('needs-row-ana'); expect(sent()).toEqual([]); await press('peek-file'); }, 'ClientDetail'],
  ['a chat from the sheet', async () => { await press('needs-row-jordan'); await press('peek-chat'); }, 'ClientMessages'],
  ['the Back of the page', () => press('needs-back'), 'CommandCenter'],
  ['the phone\'s own Back', () => go(() => ref.goBack()), ''],
  ['the tab Money', () => go(() => ref.navigate('MoneyStack')), ''],
  ['a message tapped on the lock screen', () => go(() => ref.navigate('Messages', { screen: 'ClientMessages', params: { clientId: 'ana', clientName: 'ana Lee' }, initial: false })), 'ClientMessages'],
  ['a page pushed over the list', () => go(() => ref.navigate('ClientsStack', { screen: 'NotificationCenter', initial: false })), 'NotificationCenter'],
];
it.each(WAYS)('LS 3: %s: sent once, with the message of the row; the Home and the list say two', async (_how, leave, page) => {
  await start();
  await leave();
  expect(sent()).toEqual(ONCE);
  if (page) expect(here()[1]).toBe(page);
  await go(() => ref.navigate('CommandCenter'));
  expect(v.getByTestId('home').props.children).toBe('2');
  await openNeeds();
  expect([v.getByTestId('needs-title').props.children, label('needs-row-jordan'), !!label('needs-row-ana'), !!label('needs-row-cy')]).toEqual(['Needs you, 2', null, true, true]);
  await press('needs-back');
  expect(sent()).toEqual(ONCE);
});

it('LS 3: with the older tabs the chat opens over the list: sent once, and Back finds the list without the client', async () => {
  mockFlags.coachTabsV2 = false;
  await start();
  await press('needs-act-ana');
  expect([here(), sent()]).toEqual([['ClientsStack', 'ClientMessages'], ONCE]);
  await go(() => ref.goBack());
  expect([here(), v.getByTestId('needs-title').props.children, label('needs-row-jordan')]).toEqual([['ClientsStack', 'ClientsList'], 'Needs you, 2', null]);
});

it('LS 3: the sheet opened and closed, and a tap on the lit tab, leave the row with Undo and send nothing; the background sends', async () => {
  await start();
  await press('needs-row-ana');
  await press('peek-close');
  expect([sent(), label('needs-done-jordan')]).toEqual([[], 'Undo, jordan Lee']);
  clock += 5_000;
  await fireEvent.press(v.getByRole('tab', { name: /^Clients, tab, \d of \d$/ }));
  await settle();
  expect([here(), sent(), label('needs-done-jordan')]).toEqual([['ClientsStack', 'ClientsList'], [], 'Undo, jordan Lee']);
  await press('needs-done-jordan');
  await press('needs-done-jordan');
  await act(async () => [...background].forEach((run) => run('inactive')));
  expect(sent()).toEqual([]);
  await act(async () => [...background].forEach((run) => run('background')));
  await settle();
  await go(() => ref.navigate('CommandCenter'));
  expect(sent()).toEqual(ONCE);
});

it('LS 6: signed out on the list with a mark open: nothing goes out, not then and not with the next coach, who sees the client', async () => {
  await start();
  await v.rerender(tree(<Text>Signed out</Text>));
  await settle();
  expect(sent()).toEqual([]);
  mockMe = { id: `ls-walk-${coach}-next`, role: 'coach' };
  useCoachStore.getState().reset();
  await v.rerender(tree(<CoachNavigator />));
  await settle();
  await openNeeds();
  expect([v.getByTestId('needs-title').props.children, label('needs-done-jordan')]).toEqual(['Needs you, 3', 'Done, jordan Lee. No answer needed.']);
  await press('needs-back');
  expect(sent()).toEqual([]);
});
