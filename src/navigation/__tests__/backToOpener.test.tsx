/**
 * COACH-MENDS-M 6: one step back from a page that another tab's page opened shows that page again: Home's Finish setting
 * up, the rows of Settings, and the client's file behind a session of the Calendar. The real CoachNavigator, the real rows
 * and the real pages that carry the way back; the contents of every other page are a label.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockFlags: Record<string, boolean> = { coachCommunity: false, mwbPrograms: true, teamMode: false, coachTabsV2: true };
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'owner', email: 'coach@example.test' }) }));
jest.mock('../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) },
  coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }), getClients: async () => ({ data: [] }) },
  profileApi: { get: async () => ({ data: {} }) }, notificationsApi: { getPreferences: async () => ({ data: {} }) }, usersApi: {},
}));
jest.mock('../../api/packagesApi', () => ({ ...jest.requireActual('../../api/packagesApi'), coachPackagesApi: { list: async () => ({ data: [] }) } }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../components/coach/setup/GetPaidPanel', () => () => null);
jest.mock('../../components/coach/setup/InviteShareCard', () => () => null);
// The three rows of Finish setting up, as the real list hands them on.
jest.mock('../../components/coach/setup/CoachSetupChecklist', () => ({ __esModule: true, default: ({ onOpen }: { onOpen: (target: string) => void }) => {
  const { Text: Words } = require('react-native');
  return ['get_paid', 'package', 'invite'].map((t) => <Words key={t} onPress={() => onOpen(t)}>{t}</Words>);
} }));
const mockNone = () => null;
jest.mock('../../screens/coach/settings/AICreditsRow', () => ({ AICreditsRow: mockNone }));
jest.mock('../../screens/coach/settings/BillingSection', () => ({ BillingSection: mockNone }));
jest.mock('../../screens/coach/settings/ProfileSection', () => ({ ProfileSection: mockNone }));
jest.mock('../../screens/coach/settings/BookingOptionsEntry', () => ({ BookingOptionsEntry: ({ onOpen }: { onOpen: () => void }) => {
  const { Text: Words } = require('react-native');
  return <Words onPress={onOpen}>Booking options</Words>;
} }));

const REAL = ['SettingsScreen', 'CoachSetupScreen', 'CoachPackagesListScreen'];
const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const [, modulePath] of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (REAL.includes(path.basename(modulePath)) && modulePath.includes('/coach/')) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../../screens/coach/command-center/CommandCenterScreen', () => ({ __esModule: true, default: function Home() {
  const Cards = require('../../screens/coach/command-center/CoachHomeCards').default;
  return <Cards part="setup" />;
} }));
// The client's file and the chat are too much to stand here: these pages carry the way back as the real ones do
// (ClientDetailScreen; ClientMessagesScreen, whose own wiring is read in clientMessagesStyleC.test.tsx).
jest.doMock('../../screens/coach/ClientDetailScreen', () => ({ __esModule: true, default: function File(props: never) {
  require('../backToHome').useBackToHome(props);
  const { navigation, route } = props as { navigation: never; route: { params: { clientId: string; clientName: string } } };
  const { openInboxChat } = require('../coachInbox');
  return <Text onPress={() => openInboxChat(navigation, route.params.clientId, route.params.clientName, undefined, require('../backToHome').FROM_FILE)}>file</Text>;
} }));
jest.doMock('../../screens/coach/ClientMessagesScreen', () => ({ __esModule: true, default: function Chat(props: never) {
  require('../backToHome').useBackToHome(props);
  return <Text>chat</Text>;
} }));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
for (const name of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) jest.doMock(`../${name}`, () => ({ __esModule: true, default: () => null }));
const CoachNavigator = require('../CoachNavigator').default;

const ref = createNavigationContainerRef<ParamListBase>();
const mount = async () => { const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>); await act(async () => undefined); return view; };
const here = () => `${ref.getRootState().routes[ref.getRootState().index].name} ${ref.getCurrentRoute()?.name}`;
const back = () => act(async () => ref.goBack());

it.each([
  ['get_paid', 'SettingsStack CoachSetup'], ['package', 'SettingsStack CoachPackagesList'], ['invite', 'SettingsStack CoachSetup'],
])('Home, Finish setting up, %s: Back shows Home, and Settings still opens on its own page', async (row, page) => {
  const view = await mount();
  await fireEvent.press(view.getByText(row));
  expect(here()).toBe(page);
  await back();
  expect(here()).toBe('CommandCenter CommandCenter');
  await act(async () => ref.navigate('SettingsStack'));
  expect(ref.getCurrentRoute()?.name).toBe('SettingsHome');
});

const ROWS: [string, string][] = [
  ['Featured coach', 'ClientsStack FeaturedCoachEditor'], ['Invite codes', 'ClientsStack InviteCodes'], ['Invite clients by email', 'ClientsStack BulkInvite'],
  ['Invites', 'ClientsStack CoachInvites'], ['Notification settings', 'ClientsStack NotificationPreferences'],
  ['Booking options', 'CalendarStack CoachBookingOptions'], ['Appointment types', 'CalendarStack CoachAppointmentTypes'], ['Time off', 'CalendarStack CoachTimeOff'],
];
it.each(ROWS)('Settings, %s: Back shows Settings, and the page is gone from its own tab', async (row, page) => {
  const view = await mount();
  await act(async () => ref.navigate('SettingsStack'));
  await fireEvent.press(view.getByText(row));
  expect(here()).toBe(page);
  await back();
  expect(here()).toBe('SettingsStack SettingsHome');
  await act(async () => ref.navigate(page.split(' ')[0]));
  expect(ref.getCurrentRoute()?.name).not.toBe(page.split(' ')[1]);
});

it('the same page opened from its own tab goes back there', async () => {
  await mount();
  await act(async () => ref.navigate('ClientsStack', { screen: 'InviteCodes', initial: false }));
  await back();
  expect(here()).toBe('ClientsStack ClientsList');
});

it('a client\'s file opened from a session: Back shows the Calendar, where the session still stands', async () => {
  await mount();
  await act(async () => ref.navigate('CalendarStack', { screen: 'CoachSession', params: { sessionId: 's1' }, initial: false }));
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: 'c1', clientName: 'Jordan Fox', from: 'calendar' }, initial: false }));
  await back();
  expect(here()).toBe('CalendarStack CoachSession');
});

it("Message on a client's file: Back shows that file, and its own Back goes on to where the file came from", async () => {
  const view = await mount();
  await act(async () => ref.navigate('CalendarStack', { screen: 'CoachSession', params: { sessionId: 's1' }, initial: false }));
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: 'c1', clientName: 'Jordan Fox', from: 'calendar' }, initial: false }));
  for (const time of ['first', 'again']) {
    await fireEvent.press(view.getByText('file'));
    expect([time, here()]).toEqual([time, 'Messages ClientMessages']);
    await back();
    expect([time, here(), ref.getCurrentRoute()?.params]).toEqual([time, 'ClientsStack ClientDetail', expect.objectContaining({ clientId: 'c1' })]);
  }
  await back();
  expect(here()).toBe('CalendarStack CoachSession');
  await act(async () => ref.navigate('Messages'));
  expect(ref.getCurrentRoute()?.name).toBe('MessagesInbox');
});

it('the same chat opened from Messages goes back to its list', async () => {
  await mount();
  await act(async () => ref.navigate('Messages', { screen: 'ClientMessages', params: { clientId: 'c1', clientName: 'Jordan Fox' }, initial: false }));
  await back();
  expect(here()).toBe('Messages MessagesInbox');
});
