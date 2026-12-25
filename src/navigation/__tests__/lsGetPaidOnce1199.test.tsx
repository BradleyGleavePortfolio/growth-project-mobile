/**
 * LS round 2 on growth-project-mobile#1199: "Get paid" tapped fast, where the builder's cases do not go: the older tabs, a tap
 * just after Back, and Get paid left by another tab. The first part is getPaidWayBack.test.tsx to the letter.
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

const fast = (view: Awaited<ReturnType<typeof mount>>, times: number) => act(async () => {
  const button = view.getByTestId('share-get-paid');
  for (let i = 0; i < times; i += 1) (button.props.onClick as (e: object) => void)({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} });
});
type Tree = { routes: Array<{ name: string; state?: Tree }> };
const count = (t: Tree | undefined): number => (t?.routes ?? []).reduce((n, r) => n + (r.name === 'CoachSetup' ? 1 : 0) + count(r.state), 0);

it('the older tabs: three quick taps in the inbox open one Get paid, and later taps still open it', async () => {
  mockFlags.coachTabsV2 = false;
  const view = await mount();
  for (let round = 0; round < 2; round += 1) {
    await act(async () => ref.navigate('Messages'));
    await fast(view, 3);
    expect(here()).toMatchObject({ page: 'CoachSetup', section: 'get_paid' });
    expect(count(ref.getRootState() as unknown as Tree)).toBe(1);
  }
});

/** Each tap an event of its own, as a phone sends them: the page the coach taps on is the one drawn before the first tap. */
const taps = async (view: Awaited<ReturnType<typeof mount>>, times: number) => {
  const press = view.getByTestId('share-get-paid').props.onClick as (e: object) => void;
  for (let i = 0; i < times; i += 1) await act(async () => { press({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });
};
const FROM: Array<[string, string, object | undefined]> = [
  ['ClientsStack', 'ClientsList', undefined], ['ClientsStack', 'InviteCodes', undefined], ['ClientsStack', 'CoachInvites', undefined], ['ClientsStack', 'BulkInvite', undefined], ['Messages', 'MessagesInbox', undefined],
  ['SettingsStack', 'CoachTeamProfile', undefined], ['SettingsStack', 'CoachSetup', { section: 'invite' }], ['MoneyStack', 'CoachTeamProfile', undefined],
];
const paid = () => count(ref.getRootState() as unknown as Tree);
const WAYS: Array<[string, (tab: string) => Promise<unknown>]> = [
  ['after Back', async () => { await act(async () => ref.goBack()); }],
  ['after another tab, then Back', async (tab) => { await act(async () => ref.navigate('CommandCenter')); await act(async () => ref.navigate(tab)); await act(async () => ref.goBack()); }],
  ['after Back, then another tab and here again', async (tab) => { await act(async () => ref.goBack()); await act(async () => ref.navigate('CommandCenter')); await act(async () => ref.navigate(tab)); }],
];
describe.each(WAYS)('%s', (_way, back) => {
  for (const [how, press] of [['each tap an event of its own', taps], ['all taps in one event', fast]] as const) {
    it.each(FROM)(`%s, %s: three quick taps open one Get paid again (${how})`, async (tab, page, params) => {
      const view = await mount();
      await act(async () => ref.navigate(tab, { screen: page, params, initial: false }));
      const before = paid();
      await press(view, 3);
      expect(paid()).toBe(before + 1);
      await back(tab);
      expect(here()).toMatchObject({ tab, page });
      expect(paid()).toBe(before);
      await press(view, 3);
      expect(here()).toMatchObject({ page: 'CoachSetup', section: 'get_paid' });
      expect(paid()).toBe(before + 1);
    });
  }
});
