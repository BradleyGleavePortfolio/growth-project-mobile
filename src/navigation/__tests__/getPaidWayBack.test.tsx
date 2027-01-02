/**
 * INVITE-STRIPE-STOP-M: "Get paid" on the block that stands in place of sharing opens CoachSetup, section get_paid, in the
 * stack the coach is in, and Back leads to the page the coach came from. The real CoachNavigator with the contents of its
 * pages replaced; the pages that draw the block draw the real one here. Also: Clients opens behind the first tab
 * (COACHTABS-CLIENTS-ROOT), so its first coming to the front is long after its first read.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, NavigationContext, createNavigationContainerRef, useRoute, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockFlags = { coachCommunity: false, mwbPrograms: true, teamMode: false, coachTabsV2: true };
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
const mockLink = jest.fn();
let mockMember = false; // a member of a team: the server refuses the question about Get paid (COACH-WORDS-M)
const mockStatus = async () => { if (mockMember) throw Object.assign(new Error('403'), { response: { status: 403, data: { code: 'sub_coach_billing_blocked' } } }); return { data: {} }; };
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: (url: string) => (url === '/coach/connect/status' ? mockStatus() : mockLink()) }, coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false })); // what ships: the coach lands on Home
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const [, modulePath] of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
/** A page that shares: it asks the one question and draws the one block, as the real ones do. */
function Sharing({ name }: { name: string }) {
  const { useShareStop } = require('../../lib/coachSetup/shareStop');
  const FinishGetPaid = require('../../components/coach/setup/FinishGetPaid').default;
  const navigation = React.useContext(NavigationContext);
  const { state } = useShareStop(navigation);
  return <><Text>{`${name} ${state}`}</Text>{state === 'stop' ? <FinishGetPaid navigation={navigation} /> : null}</>;
}
const sharing = (name: string) => () => ({ __esModule: true, default: function Page() { return <Sharing name={name} />; } });
jest.doMock('../../screens/coach/ClientsListScreen', sharing('clients'));
jest.doMock('../../screens/coach/MessagesScreen', sharing('messages'));
for (const page of ['CoachCodesEntry', 'CoachInvitesScreen', 'BulkInviteScreen', 'CoachTeamProfileScreen']) jest.doMock(`../../screens/coach/${page}`, sharing(page));
jest.doMock('../../screens/coach/setup/CoachSetupScreen', () => ({ __esModule: true, default: function Setup() {
  const { section } = (useRoute().params ?? {}) as { section?: string };
  return section === 'invite' ? <Sharing name="setup invite" /> : <Text>{`setup ${section}`}</Text>;
} }));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
for (const name of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) jest.doMock(`../${name}`, () => ({ __esModule: true, default: () => null }));
const CoachNavigator = require('../CoachNavigator').default;

const ref = createNavigationContainerRef<ParamListBase>();
const mount = async () => { const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>); await act(async () => undefined); return view; };
const here = () => ({ tab: ref.getRootState().routes[ref.getRootState().index].name, page: ref.getCurrentRoute()?.name, section: (ref.getCurrentRoute()?.params as { section?: string } | undefined)?.section });
const answers = (needs: boolean) => mockLink.mockImplementation(async () => ({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: needs } }));

beforeEach(() => { mockFlags.coachTabsV2 = true; mockMember = false; mockLink.mockReset(); answers(true); });

const PAGES: Array<[tab: string, page: string, params: object | undefined]> = [
  ['ClientsStack', 'ClientsList', undefined], ['ClientsStack', 'InviteCodes', undefined], ['ClientsStack', 'CoachInvites', undefined], ['ClientsStack', 'BulkInvite', undefined],
  ['Messages', 'MessagesInbox', undefined],
  ['SettingsStack', 'CoachTeamProfile', undefined], ['SettingsStack', 'CoachSetup', { section: 'invite' }],
  ['MoneyStack', 'CoachTeamProfile', undefined], ['MoneyStack', 'CoachSetup', { section: 'invite' }],
];
it.each(PAGES)('%s, %s: Get paid opens over the page, and Back shows that page again, read anew', async (tab, page, params) => {
  const view = await mount();
  await act(async () => ref.navigate(tab, { screen: page, params, initial: false }));
  const from = here();
  expect(from).toMatchObject({ tab, page });
  answers(false); // the coach finishes Get paid there
  await fireEvent.press(view.getByTestId('share-get-paid'));
  expect(here()).toEqual({ tab, page: 'CoachSetup', section: 'get_paid' });
  await act(async () => ref.goBack());
  expect(here()).toEqual(from);
  expect(view.queryByTestId('share-get-paid')).toBeNull();
});

it.each(PAGES)('%s, %s: however fast Get paid is tapped it opens one page, and one Back shows the page again', async (tab, page, params) => {
  const view = await mount();
  await act(async () => ref.navigate(tab, { screen: page, params, initial: false }));
  const from = here();
  const button = view.getByTestId('share-get-paid');
  await act(async () => { for (let i = 0; i < 3; i += 1) (button.props.onClick as (e: object) => void)({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });
  expect(here()).toEqual({ tab, page: 'CoachSetup', section: 'get_paid' });
  await act(async () => ref.goBack());
  expect(here()).toEqual(from);
  await fireEvent.press(view.getByTestId('share-get-paid')); // and it opens again
  expect(here()).toEqual({ tab, page: 'CoachSetup', section: 'get_paid' });
});

describe('a member of a team (COACH-WORDS-M): "Invite codes" opens that page of Clients', () => {
  beforeEach(() => { mockMember = true; });
  const names = () => { const tab = ref.getRootState().routes.find((r) => r.name === 'ClientsStack'); return tab?.state?.routes.map((r) => r.name); };
  it.each(PAGES.filter(([, page]) => page !== 'InviteCodes'))('%s, %s: once however fast it is tapped, and Back from it leads to the client list', async (tab, page, params) => {
    const view = await mount();
    await act(async () => ref.navigate(tab, { screen: page, params, initial: false }));
    const button = view.getByTestId('share-codes');
    await act(async () => { for (let i = 0; i < 3; i += 1) (button.props.onClick as (e: object) => void)({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });
    expect(here()).toMatchObject({ tab: 'ClientsStack', page: 'InviteCodes' });
    expect(names()?.filter((n) => n === 'InviteCodes')).toHaveLength(1);
    expect(names()?.[0]).toBe('ClientsList');
    while (here().page !== 'ClientsList') await act(async () => ref.goBack());
    expect(here().tab).toBe('ClientsStack');
  });

  it.each(['CoachInvites', 'BulkInvite'])('Codes, %s, "Invite codes": the page the member came from, not a second one', async (page) => {
    const view = await mount();
    await act(async () => ref.navigate('ClientsStack', { screen: 'InviteCodes', initial: false }));
    await act(async () => ref.navigate(page));
    await fireEvent.press(view.getByTestId('share-codes'));
    expect(names()).toEqual(['ClientsList', 'InviteCodes']);
  });

  it('with the older tabs the inbox leads there too', async () => {
    mockFlags.coachTabsV2 = false;
    const view = await mount();
    await act(async () => ref.navigate('Messages'));
    await fireEvent.press(view.getByTestId('share-codes'));
    expect(here()).toMatchObject({ tab: 'ClientsStack', page: 'InviteCodes' });
  });
});

it('with the older tabs the inbox stands in no stack: Get paid still opens', async () => {
  mockFlags.coachTabsV2 = false;
  const view = await mount();
  await act(async () => ref.navigate('Messages'));
  await fireEvent.press(view.getByTestId('share-get-paid'));
  expect(here()).toMatchObject({ page: 'CoachSetup', section: 'get_paid' });
});

it('Clients opens behind Home: the coach finishes Get paid elsewhere first, and Clients is right when it first comes to the front', async () => {
  const view = await mount();
  expect(here().tab).toBe('CommandCenter');
  expect(mockLink).toHaveBeenCalledTimes(1); // the list behind Home has read
  answers(false);
  await act(async () => ref.navigate('ClientsStack'));
  expect(mockLink).toHaveBeenCalledTimes(2);
  expect(view.getByText('clients open')).toBeTruthy();
});

it('a page that opens in front reads once', async () => {
  await mount();
  mockLink.mockClear();
  await act(async () => ref.navigate('ClientsStack', { screen: 'CoachInvites', initial: false }));
  expect(mockLink).toHaveBeenCalledTimes(1);
});
