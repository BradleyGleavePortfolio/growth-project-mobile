/** Review LS round 2 of growth-project-mobile#1144: what is sent, how often, and who stands in a list after a slow, failed or older answer, under the app's own navigators. */
import React from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator as createStackNavigator } from '@react-navigation/native-stack';
import { useBlockedUsersStore, blockListOwner } from '../../../store/blockedUsersStore';
import TrustCenterScreen from '../../TrustCenterScreen';
import BlockedUsersScreen from '../BlockedUsersScreen';
import CoachSharingScreen from '../CoachSharingScreen';
import DataExportScreen from '../DataExportScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const ALEX = { id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' };
let mockUser: Record<string, unknown> | null = ALEX;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => false), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
/** Every request in the order it left, and what it is answered with. */
let mockSent: string[] = [];
const mockAnswers: Record<string, () => unknown> = {};
function mockAsk(name: string) { return async () => { mockSent.push(name); return mockAnswers[name]?.(); }; }
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: { getDeletionStatus: mockAsk('GET status'), cancelDeletion: mockAsk('CANCEL'), issueRecentAuthToken: mockAsk('AUTH TOKEN'), requestDeletion: mockAsk('DELETE') },
}));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: mockAsk('GET sharing') }));
jest.mock('../../../services/dataExportApi', () => ({ ...jest.requireActual('../../../services/dataExportApi'), dataExportApi: { getStatus: mockAsk('GET export'), requestExport: mockAsk('EXPORT'), createDownloadLink: mockAsk('LINK') } }));
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: mockAsk('GET blocked'), unblock: mockAsk('UNBLOCK') } }));

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 10)); });
const TWO = [{ blockedId: 'b1', displayName: 'Robin Vale', blockedAt: '2026-10-28T10:00:00Z' }, { blockedId: 'b2', displayName: 'Casey Holt', blockedAt: '2026-11-23T10:00:00Z' }];
const READY = { id: 'e', status: 'READY', created_at: '2026-12-22T09:00:00Z', completed_at: '2026-12-22T09:01:00Z', expires_at: '2099-12-29T09:01:00Z', file_size_bytes: 4200000, download_token: 't', download_available: true, next_request_at: null };
const scheduled = { state: 'confirmed', grace_days: 14, purge_after: '2027-09-28T12:00:00Z', cancellable: true };
const later = () => { let done!: (v: unknown) => void; let fail!: (e: unknown) => void; const p = new Promise((a, b) => { done = a; fail = b; }); return { p, done: (v: unknown) => act(async () => { done(v); await p.catch(() => undefined); }), fail: (e: unknown) => act(async () => { fail(e); await p.catch(() => undefined); }) }; };

const Stack = createStackNavigator(); const Tabs = createBottomTabNavigator();
const Nothing = () => null;
/** The app's own shape: a page in a stack under a tab, another tab beside it, and real focus. */
const app = async (Page: React.ComponentType<never>) => {
  const nav = createNavigationContainerRef<Record<string, object | undefined>>();
  const You = () => <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="Home" component={Nothing} /><Stack.Screen name="Page" component={Page as never} /></Stack.Navigator>;
  const ui = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><NavigationContainer ref={nav as never}><Tabs.Navigator screenOptions={{ headerShown: false }}><Tabs.Screen name="You" component={You} /><Tabs.Screen name="Other" component={Nothing} /></Tabs.Navigator></NavigationContainer></SafeAreaInsetsContext.Provider>);
  await settle();
  const go = async (name: string) => { await act(async () => { nav.navigate(name as never); }); await settle(); };
  await go('Page');
  return { ui, go, redraw: async () => { await go('Other'); await go('You'); } };
};
const listeners: Array<(s: string) => void> = [];
const front = async () => { await act(async () => { [...listeners].forEach((l) => l('active')); }); await settle(); };
let alerts: Array<Parameters<typeof Alert.alert>> = [];
const yes = async (i = alerts.length - 1) => { await act(async () => { await (alerts[i][2]?.[1] as { onPress?: () => unknown })?.onPress?.(); }); };
const taps = async (get: () => unknown, n = 2) => { for (let i = 0; i < n; i += 1) { const b = get(); if (b) await act(async () => { fireEvent.press(b as never); }); } await settle(); };

const report: Record<string, unknown> = {};
beforeEach(async () => {
  mockSent = []; alerts = []; mockUser = ALEX; listeners.length = 0;
  Object.keys(mockAnswers).forEach((k) => delete mockAnswers[k]);
  Object.assign(mockAnswers, { 'GET status': () => ({ data: { state: 'none', grace_days: 14 } }), 'GET sharing': () => ({ kind: 'ok', state: { coachId: 'c' } }), 'GET export': () => null, 'GET blocked': () => ({ blocked: TWO }) });
  jest.spyOn(Alert, 'alert').mockImplementation((...a) => { alerts.push(a as never); });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, l: (s: string) => void) => { listeners.push(l); return { remove: () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); } }; }) as never);
  await useBlockedUsersStore.getState().reset();
});
afterEach(() => jest.restoreAllMocks());

describe('what is sent', () => {
  it('delete, twice tapped', async () => {
    mockAnswers['AUTH TOKEN'] = () => ({ data: { token: 't' } }); mockAnswers.DELETE = () => ({ data: scheduled });
    const { ui } = await app(DeleteAccountScreen as never);
    await act(async () => { fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE'); });
    await act(async () => { fireEvent.changeText(ui.getByTestId('password-input'), 'a-password'); });
    const opening = mockSent.length; await taps(() => ui.queryByTestId('confirm-button'));
    report['delete'] = { opening, sent: mockSent.slice(opening) };
  });
  it('delete on a slow line, tapped three times', async () => {
    const slow = later(); mockAnswers['AUTH TOKEN'] = () => slow.p; mockAnswers.DELETE = () => ({ data: scheduled });
    const { ui } = await app(DeleteAccountScreen as never);
    await act(async () => { fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE'); });
    await act(async () => { fireEvent.changeText(ui.getByTestId('password-input'), 'a-password'); });
    mockSent = []; await taps(() => ui.queryByTestId('confirm-button'), 3); await slow.done({ data: { token: 't' } }); await settle();
    report['delete, slow'] = mockSent;
  });
  it('cancel, refused, again, kept', async () => {
    mockAnswers['GET status'] = () => ({ data: scheduled }); mockAnswers.CANCEL = () => { throw { isAxiosError: true, response: { status: 500, data: {} } }; };
    const { ui } = await app(DeleteAccountScreen as never);
    mockSent = [];
    await taps(() => ui.queryByTestId('keep-account-button'), 1); await yes(); await settle();
    expect(ui.getByText(/^The app could not cancel the deletion/)).toBeTruthy();
    mockAnswers.CANCEL = () => { mockAnswers['GET status'] = () => ({ data: { state: 'none', grace_days: 14 } }); return {}; };
    await taps(() => ui.queryByTestId('keep-account-button'), 1); await yes(); await settle();
    expect(ui.queryByText(/^The app could not cancel the deletion/)).toBeNull();
    report['cancel'] = mockSent;
  });
  it('cancel on a slow line, tapped again while it runs', async () => {
    const slow = later(); mockAnswers['GET status'] = () => ({ data: scheduled }); mockAnswers.CANCEL = () => slow.p;
    const { ui } = await app(DeleteAccountScreen as never);
    mockSent = [];
    await taps(() => ui.queryByTestId('keep-account-button'), 1);
    await act(async () => { void (alerts[0][2]?.[1] as { onPress?: () => unknown }).onPress?.(); }); await settle();
    const asked = alerts.length; await taps(() => ui.queryByTestId('keep-account-button'), 2);
    report['cancel, slow'] = { sent: [...mockSent], askedAgain: alerts.length - asked };
    await slow.done({}); await settle();
  });
  it('download, twice tapped; a new export, twice tapped', async () => {
    const link = later(); mockAnswers['GET export'] = () => READY; mockAnswers.LINK = () => link.p; mockAnswers.EXPORT = () => ({ ...READY, status: 'RUNNING' });
    const { ui } = await app(DataExportScreen as never);
    const opening = [...mockSent]; mockSent = [];
    await taps(() => ui.queryByLabelText('Download file'));
    await link.done({ download_path: '/v1/me/data-export/download?token=x', token: 'x', expires_at: '2099-01-01T00:00:00Z', file_name: 'f', file_size_bytes: 1 }); await settle();
    const opened = (Linking.openURL as jest.Mock).mock.calls.length;
    const download = [...mockSent]; mockSent = [];
    await taps(() => ui.queryByLabelText('Request a new export'));
    report['export'] = { opening, download, opened, again: mockSent };
  });
  it('unblock, asked and sent once; Trust export twice tapped', async () => {
    const slow = later(); mockAnswers.UNBLOCK = () => slow.p;
    const { ui } = await app(BlockedUsersScreen as never);
    mockSent = [];
    await taps(() => ui.queryByLabelText('Unblock Robin Vale'), 1);
    await act(async () => { void (alerts[0][2]?.[1] as { onPress?: () => unknown }).onPress?.(); }); await settle();
    await taps(() => ui.queryByLabelText('Unblock Robin Vale'), 2);
    report['unblock'] = { sent: [...mockSent], asked: alerts.length }; await slow.done({}); await settle();
    expect(ui.queryByText('Robin Vale')).toBeNull(); expect(ui.getByText('Casey Holt')).toBeTruthy();
    await ui.unmount();
    const ex = later(); mockAnswers.EXPORT = () => ex.p; mockSent = [];
    const t = await app(TrustCenterScreen as never); const opening = [...mockSent]; mockSent = [];
    await taps(() => t.ui.queryByLabelText('Request data export')); await ex.done({}); await settle();
    report['trust'] = { opening, export: mockSent };
  });
});

describe('back to the front, with the app\'s own navigators', () => {
  it.each([['Blocked', BlockedUsersScreen, 'GET blocked'], ['Coach', CoachSharingScreen, 'GET sharing'], ['Trust', TrustCenterScreen, 'GET sharing'], ['Delete', DeleteAccountScreen, 'GET status'], ['Export', DataExportScreen, 'GET export']] as const)('%s', async (name, Page, read) => {
    const n = () => mockSent.filter((s) => s === read).length;
    const { go } = await app(Page as never);
    const steps: Record<string, number> = { opening: n() };
    let at = n(); const step = (k: string) => { steps[k] = n() - at; at = n(); };
    await go('Other'); step('leaving');
    await front(); step('app to the front while out of sight');
    await go('You'); step('back');
    await front(); step('app to the front while in sight');
    report[`reads, ${name}`] = steps;
  });
});

/** The first seven are the same on main's own pages; the reads on the way back are this change's own. */
it('each request goes out once, also when tapped again, and nothing is read out of sight', () => {
  expect(report).toEqual({"delete": {"opening": 2, "sent": ["AUTH TOKEN", "DELETE"]}, "delete, slow": ["AUTH TOKEN", "DELETE"], "cancel": ["CANCEL", "CANCEL", "GET status"], "cancel, slow": {"sent": ["CANCEL"], "askedAgain": 0}, "export": {"opening": ["GET export"], "download": ["LINK"], "opened": 1, "again": ["EXPORT"]}, "unblock": {"sent": ["UNBLOCK"], "asked": 1}, "trust": {"opening": ["GET sharing"], "export": ["EXPORT"]}, "reads, Blocked": {"opening": 1, "leaving": 0, "app to the front while out of sight": 0, "back": 1, "app to the front while in sight": 1}, "reads, Coach": {"opening": 1, "leaving": 0, "app to the front while out of sight": 0, "back": 1, "app to the front while in sight": 1}, "reads, Trust": {"opening": 1, "leaving": 0, "app to the front while out of sight": 0, "back": 1, "app to the front while in sight": 0}, "reads, Delete": {"opening": 2, "leaving": 0, "app to the front while out of sight": 1, "back": 1, "app to the front while in sight": 1}, "reads, Export": {"opening": 1, "leaving": 0, "app to the front while out of sight": 0, "back": 0, "app to the front while in sight": 0}});
});

describe('who stands in the list', () => {
  const ids = () => useBlockedUsersStore.getState().blocked.map((b) => b.id);
  const unblock = async (ui: Awaited<ReturnType<typeof app>>['ui'], name: string) => { await taps(() => ui.queryByLabelText(`Unblock ${name}`), 1); };
  it('the unblock is on its way when the read leaves, and the older answer comes after it', async () => {
    const { ui, go } = await app(BlockedUsersScreen as never);
    const un = later(); mockAnswers.UNBLOCK = () => un.p;
    await unblock(ui, 'Robin Vale'); await act(async () => { void (alerts[0][2]?.[1] as { onPress?: () => unknown }).onPress?.(); });
    const read = later(); mockAnswers['GET blocked'] = () => read.p;
    await go('Other'); await go('You');
    await un.done({}); await settle();
    await read.done({ blocked: TWO }); await settle();
    expect(ids()).toEqual(['b2']); expect(ui.queryByText('Robin Vale')).toBeNull();
  });
  it('the older answer comes first, then the unblock', async () => {
    const { ui, go } = await app(BlockedUsersScreen as never);
    const un = later(); mockAnswers.UNBLOCK = () => un.p;
    await unblock(ui, 'Robin Vale'); await act(async () => { void (alerts[0][2]?.[1] as { onPress?: () => unknown }).onPress?.(); });
    const read = later(); mockAnswers['GET blocked'] = () => read.p;
    await go('Other'); await go('You');
    await read.done({ blocked: TWO }); await settle(); await un.done({}); await settle();
    expect(ids()).toEqual(['b2']);
  });
  it('a refused unblock keeps the person, a failed read brings nobody back', async () => {
    const { ui, go } = await app(BlockedUsersScreen as never);
    mockAnswers.UNBLOCK = () => { throw new Error('off'); };
    const read = later(); mockAnswers['GET blocked'] = () => read.p;
    await go('Other'); await go('You'); await unblock(ui, 'Robin Vale'); await yes(0);
    await read.done({ blocked: TWO }); await settle(); expect(ids()).toEqual(['b1', 'b2']);
    mockAnswers.UNBLOCK = () => ({}); const bad = later(); mockAnswers['GET blocked'] = () => bad.p;
    await go('Other'); await go('You'); alerts = []; await unblock(ui, 'Robin Vale'); await yes(0); await bad.fail(new Error('off')); await settle();
    expect(ids()).toEqual(['b2']); expect(ui.getByText(/^This list may be out of date/)).toBeTruthy();
  });
  it('two reads: the first is slow, the unblock stands between them', async () => {
    const { ui, go } = await app(BlockedUsersScreen as never);
    mockAnswers.UNBLOCK = () => ({});
    const one = later(); mockAnswers['GET blocked'] = () => one.p; await go('Other'); await go('You');
    await unblock(ui, 'Robin Vale'); await yes(0);
    const two = later(); mockAnswers['GET blocked'] = () => two.p; await go('Other'); await go('You');
    await two.done({ blocked: [TWO[1]] }); await one.done({ blocked: TWO }); await settle();
    expect(ids()).toEqual(['b2']);
  });
  it('blocked again in a chat while the read runs: stays on the list', async () => {
    const { ui, go } = await app(BlockedUsersScreen as never);
    mockAnswers.UNBLOCK = () => ({}); const one = later(); mockAnswers['GET blocked'] = () => one.p; await go('Other'); await go('You');
    await unblock(ui, 'Robin Vale'); await yes(0);
    await act(async () => { await useBlockedUsersStore.getState().block({ id: 'b1', displayName: 'Robin Vale' }, blockListOwner()); });
    await one.done({ blocked: TWO }); await settle(); expect(ids().sort()).toEqual(['b1', 'b2']);
  });
  it('sign-out while the read runs, another person signs in: nothing of the first one', async () => {
    const { go } = await app(BlockedUsersScreen as never);
    const one = later(); mockAnswers['GET blocked'] = () => one.p; await go('Other'); await go('You');
    await act(async () => { useBlockedUsersStore.getState().retire(); await useBlockedUsersStore.getState().hydrate('other'); });
    await one.done({ blocked: TWO }); await settle(); expect(ids()).toEqual([]); expect(useBlockedUsersStore.getState().userId).toBe('other');
  });
  it('the only person is unblocked, the read answers with someone blocked on another phone', async () => {
    mockAnswers['GET blocked'] = () => ({ blocked: [TWO[0]] });
    const { ui, go } = await app(BlockedUsersScreen as never);
    mockAnswers.UNBLOCK = () => ({}); const one = later(); mockAnswers['GET blocked'] = () => one.p; await go('Other'); await go('You');
    await unblock(ui, 'Robin Vale'); await yes(0); await one.done({ blocked: TWO }); await settle();
    expect(ids()).toEqual(['b2']); expect(ui.getByText('Casey Holt')).toBeTruthy(); expect(ui.queryByText('No blocked users')).toBeNull();
  });
});

describe('who can see your data', () => {
  const COACH = /^Your coach — everything you log/;
  it('no coach, joined in another tab, the read fails twice, then answers', async () => {
    mockUser = { ...ALEX, coach_id: null }; mockAnswers['GET sharing'] = () => ({ kind: 'no_coach' });
    const { ui, go } = await app(TrustCenterScreen as never);
    expect(ui.queryByText(COACH)).toBeNull();
    mockUser = ALEX; mockAnswers['GET sharing'] = () => ({ kind: 'error' });
    await go('Other'); await go('You'); expect(ui.getByText(COACH)).toBeTruthy();
    await go('Other'); await go('You'); expect(ui.getByText(COACH)).toBeTruthy();
    mockAnswers['GET sharing'] = () => ({ kind: 'ok', state: { coachId: 'c' } });
    await go('Other'); await go('You'); expect(ui.getByText(COACH)).toBeTruthy();
    mockAnswers['GET sharing'] = () => ({ kind: 'error' });
    await go('Other'); await go('You'); expect(ui.getByText(COACH)).toBeTruthy();
  });
});
