/** LO seat on FIRST-LINK-M: the page of a coach without clients in the coach's real navigator, from each place that draws it. */
import React from 'react';
import { AppState, Share, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
let mockLinkAnswer: () => Promise<unknown> = async () => ({ data: {} });
const mockGets: string[] = [];
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => { mockGets.push(String(url)); return String(url) === '/coaches/me/invite-link' ? mockLinkAnswer()
      : String(url).startsWith('/coach/messages/inbox') ? Promise.resolve({ data: { items: [], next_cursor: null, total_unread: 0, closed_client_ids: [] } })
        : String(url).startsWith('/coach/connect/status') ? Promise.resolve({ data: { state: 'details_needed' } }) : Promise.resolve({ data: {}, headers: {} }); },
    post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn(),
  },
  coachApi: { getClients: async () => ({ data: [] }), getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }), listInviteCodes: async () => { mockGets.push('/coach/invite-codes'); return { data: [{ id: 'x', code: 'TGP-AMYY234' }] }; } },
}));
jest.mock('../../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => () => undefined }));
let mockMe = { id: 'coach-0', role: 'coach' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
let mockV2 = true;
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockV2 }, isLoading: false }) }));
jest.mock('../../hooks/useCoachCommunity', () => ({ ...jest.requireActual('../../hooks/useCoachCommunity'), useCoachFlagged: () => ({ data: [] }) }));
jest.mock('../../api/broadcastsApi', () => ({ ...jest.requireActual('../../api/broadcastsApi'), broadcastsAvailable: async () => false }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('../../screens/coach/inboxStyleB', () => ({ ...jest.requireActual('../../screens/coach/inboxStyleB'), RomanDraftsHero: () => null, useRomanDrafts: () => ({ total: 0, kinds: [] }) }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(async () => undefined), lightImpact: jest.fn(), success: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const KEEP = ['../screens/coach/MessagesScreen', '../screens/coach/ClientsListScreen'];
for (const file of ['CoachNavigator.tsx', 'CoachCommunityNavigator.tsx']) {
  for (const [, m] of fs.readFileSync(path.join(__dirname, '..', file), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    if (KEEP.includes(m)) continue;
    const label = m.split('/').pop() as string;
    jest.doMock(`../${m}`, () => ({ __esModule: true, default: function Screen() { return <Text>{`page ${label}`}</Text>; } }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => null }));
const CoachNavigator = require('../CoachNavigator').default;

const ref = createNavigationContainerRef<ParamListBase>();
const here = () => { const s = ref.getRootState(); return `${s.routes[s.index].name} > ${ref.getCurrentRoute()?.name}`; };
const mount = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(<QueryClientProvider client={client}><NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer></QueryClientProvider>);
  await act(async () => undefined);
  return view;
};
const go = (to: string, params?: object) => act(async () => { ref.navigate(to, params); });
const link = (code: string, stop = false) => async () => ({ data: { code, url: `https://app.example.test/join/${code}`, share_needs_get_paid: stop } });
const down = () => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true }));
let n = 0;
const STORE = { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true, mwbPrograms: true, coachClientLookup: true };
beforeEach(() => {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, STORE);
  mockV2 = true; mockGets.length = 0; mockMe = { id: `coach-${(n += 1)}`, role: 'coach' }; mockLinkAnswer = link('TGP-MINE234');
});
const ID = { share: 'share-code-btn', codes: 'empty-no-clients-settings-btn', paid: 'share-get-paid' };
/** name, switches, server list v2, tab */
const PLACES: Array<[string, Record<string, boolean>, boolean, string, string]> = [
  ['the inbox of the store build', {}, true, 'Messages', 'Messages > MessagesInbox'],
  ['the older messages list, six tabs', {}, false, 'Messages', 'Messages > MessagesInbox'],
  ['the inbox, older tabs', { coachTabsV2: false }, true, 'Messages', 'Messages > Messages'],
  ['the older client list', { coachClientLookup: false }, true, 'ClientsStack', 'ClientsStack > ClientsList'],
];
describe.each(PLACES)('%s', (name, flags, v2, tab, at) => {
  beforeEach(() => { Object.assign(mockFlags, flags); mockV2 = v2; });
  it('no signal: Open invite codes opens Codes; Back; the page read again gives the link; the list is never asked', async () => {
    mockLinkAnswer = down;
    const view = await mount();
    await go(tab);
    await waitFor(() => expect(view.getByTestId(ID.codes)).toBeTruthy());
    expect(here()).toBe(at);
    await fireEvent.press(view.getByTestId(ID.codes));
    expect(here()).toBe('ClientsStack > InviteCodes');
    await act(async () => { ref.goBack(); });
    console.info(`BACK from Codes, ${name}: ${here()}`);
    mockLinkAnswer = link('TGP-MINE234');
    if (here() !== at) await go(tab); else { await go('CommandCenter'); await go(tab); }
    expect(here()).toBe(at);
    await waitFor(() => expect(view.getByText('Copy code TGP-MINE234')).toBeTruthy());
    expect(view.queryByTestId(ID.codes)).toBeNull();
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
    await fireEvent.press(view.getByTestId(ID.share));
    expect(share.mock.calls).toEqual([[{ message: 'Join me on TGP Fitness. Use code TGP-MINE234 or tap: https://app.example.test/join/TGP-MINE234' }]]);
    share.mockRestore();
    expect(mockGets.filter((u) => u === '/coach/invite-codes')).toEqual([]);
  });
  it('the stop: Get paid opens, Back, and the page has the link at once', async () => {
    mockLinkAnswer = link('TGP-MINE234', true);
    const view = await mount();
    await go(tab);
    await waitFor(() => expect(view.getByTestId(ID.paid)).toBeTruthy());
    for (const id of [ID.codes, ID.share, 'copy-code-btn']) expect(view.queryByTestId(id)).toBeNull();
    expect(view.queryByText(/TGP-/)).toBeNull();
    await fireEvent.press(view.getByTestId(ID.paid));
    console.info(`Get paid, ${name}: ${here()}`);
    expect(ref.getCurrentRoute()?.name).toBe('CoachSetup');
    mockLinkAnswer = link('TGP-MINE234');
    await act(async () => { ref.goBack(); });
    console.info(`BACK from Get paid, ${name}: ${here()}`);
    if (here() !== at) await go(tab);
    await waitFor(() => expect(view.getByTestId(ID.share)).toBeTruthy());
    expect(view.queryByTestId(ID.paid)).toBeNull();
  });
});

it('search, then clear, in the inbox: the page comes back, waits, and has the link', async () => { try {
  const view = await mount();
  await go('Messages');
  await waitFor(() => expect(view.getByText('Copy code TGP-MINE234')).toBeTruthy());
  await fireEvent.changeText(view.getByLabelText('Search conversations'), 'amy');
  expect(view.queryByTestId(ID.share)).toBeNull();
  const before = mockGets.filter((u) => u === '/coaches/me/invite-link').length;
  await fireEvent.press(view.getAllByLabelText('Clear search')[0]);
  await waitFor(() => expect(view.getByText('Copy code TGP-MINE234')).toBeTruthy());
  console.info(`reads of the link after one search: ${mockGets.filter((u) => u === '/coaches/me/invite-link').length - before}`);
} catch (e) { console.info(`SEARCH ERR ${((e as { errors?: Error[] }).errors ?? [e as Error]).map((x) => String(x?.stack ?? x).slice(0, 900)).join(' || ')}`); throw e; } });

it('the phone sleeps without a signal and wakes with one: the link is there without a tap', async () => {
  const on: Array<(s: string) => void> = [];
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, run: (s: string) => void) => { on.push(run); return { remove: () => { on.splice(on.indexOf(run), 1); } }; }) as never);
  mockLinkAnswer = down;
  const view = await mount();
  await go('Messages');
  await waitFor(() => expect(view.getByTestId(ID.codes)).toBeTruthy());
  mockLinkAnswer = link('TGP-MINE234');
  await act(async () => { [...on].forEach((run) => run('active')); });
  await waitFor(() => expect(view.getByTestId(ID.share)).toBeTruthy());
  spy.mockRestore();
});

