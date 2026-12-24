/**
 * LO lens, round 1 on growth-project-mobile#1199 @ c94cb6a0: two quick taps on "Get paid" (a thumb that bounces, or a second
 * tap before the page has slid in). The page of a package opens one Get paid page for them (navigate); the block pushes.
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
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: () => mockLink() }, coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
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

beforeEach(() => { mockFlags.coachTabsV2 = true; mockLink.mockReset(); answers(true); });

const PAGES: Array<[tab: string, page: string, params: object | undefined]> = [
  ['ClientsStack', 'ClientsList', undefined], ['ClientsStack', 'InviteCodes', undefined], ['ClientsStack', 'CoachInvites', undefined], ['ClientsStack', 'BulkInvite', undefined],
  ['Messages', 'MessagesInbox', undefined],
  ['SettingsStack', 'CoachTeamProfile', undefined], ['SettingsStack', 'CoachSetup', { section: 'invite' }],
  ['MoneyStack', 'CoachTeamProfile', undefined], ['MoneyStack', 'CoachSetup', { section: 'invite' }],
];

const stackOf = (tab: string) => ref.getRootState().routes.find((r) => r.name === tab)!.state!.routes.map((r) => `${r.name}${(r.params as { section?: string } | undefined)?.section ? ` ${(r.params as { section?: string }).section}` : ''}`);

it.each(PAGES)('%s, %s: two quick taps on Get paid open it once, and one Back shows the page again', async (tab, page, params) => {
  const view = await mount();
  await act(async () => ref.navigate(tab, { screen: page, params, initial: false }));
  const from = here();
  const under = stackOf(tab).length;
  const button = view.getByTestId('share-get-paid');
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(here()).toEqual({ tab, page: 'CoachSetup', section: 'get_paid' });
  await act(async () => ref.goBack());
  expect([here(), stackOf(tab).length]).toEqual([from, under]);
});
