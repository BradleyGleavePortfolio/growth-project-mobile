/**
 * COACH-BARS-C-M (owner #DYN-E31 "no more cream screens at all"): the coach pages that keep the phone's own bar have it
 * in the masthead's forest with light words, and the strip behind the clock (StatusBarBand, drawn over every navigator)
 * is the same green while such a page is in front, and the page colour again on the page Back or a tab leads to.
 *
 * The real CoachNavigator with the real CoachCommunityNavigator, bar, bell, badge and strip, on a phone with a 47 pt
 * clock inset. Every page is a label (read from both navigators' own imports, as coachTabsV2.test.tsx does), so what is
 * green here is the navigators' own doing.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { lightTokens } from '../../theme/tokens';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const ON = { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true, communityEvents: true, communityDm: true };
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    semanticColors: jest.requireActual('../../theme/tokens').lightTokens,
    colors: { ...jest.requireActual('../../constants/colors').Colors, textOnPrimary: '#F7EED9' },
  }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/api', () => ({ coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockUnread = 0;
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => mockUnread }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color }: { name: string; color?: string }) =>
    require('react').createElement(require('react-native').Text, { testID: name, style: { color } }, name),
}));
for (const file of ['CoachNavigator.tsx', 'CoachCommunityNavigator.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const label = match[1].split('/').pop() as string;
    jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: () => <Text>{label}</Text> }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => <Text>ProgramsStackNavigator</Text> }));
/* eslint-disable @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigator').default;
const { StatusBarBand, STATUS_BAR_BONE } = require('../../components/StatusBarBand');
const { Masthead } = require('../../screens/coach/meals/mealUi');
/* eslint-enable @typescript-eslint/no-var-requires */

const GREEN = lightTokens.surface.masthead;
const INK = lightTokens.textOnAccent;
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };

const mount = async (unread = 0, flags: Record<string, boolean> = ON) => {
  mockUnread = unread;
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, flags);
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
};
/** The colour behind the clock, as the app paints it over every navigator. */
const strip = (view: View) => StyleSheet.flatten(view.getByTestId('status-bar-band').props.style).backgroundColor;
/** What the native stack hands the phone for the bar of the page in front. */
function bar(view: View): Record<string, unknown> {
  const key = ref.getCurrentRoute()?.key;
  const root = view.root as unknown as Host;
  const page = [root, ...root.queryAll(() => true)].filter((n) => n.props?.screenId === key);
  expect(page).toHaveLength(1);
  return page[0].queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
}
const go = (tab: string, screen?: string) => act(async () => ref.navigate(tab, screen ? { screen, params: {}, initial: false } : undefined));
const back = () => act(async () => ref.goBack());

const BACK = { backTitle: 'Back' };
const GREEN_BARS: [tab: string, screen: string, bar: Record<string, unknown>][] = [
  ['CalendarStack', 'CoachBookingInbox', { title: 'Calendar', titleFontFamily: 'CormorantGaramond_400Regular', titleFontSize: 28 }],
  ['CalendarStack', 'CoachHours', { title: '', ...BACK }],
  ['CalendarStack', 'CoachAvailabilityEditor', { title: '', ...BACK }],
  ['CalendarStack', 'CoachBookingOptions', { title: '', ...BACK }],
  ['CalendarStack', 'CoachAppointmentTypes', { title: '', ...BACK }],
  ['CalendarStack', 'CoachTimeOff', { title: '', ...BACK }],
  ['ClientsStack', 'ClientConsultation', { title: 'Consultation', ...BACK }],
  ['ClientsStack', 'FeaturedCoachEditor', { title: 'Featured coach', ...BACK }],
  ['ClientsStack', 'CoachBroadcasts', { title: 'Broadcasts', ...BACK }],
  ['ClientsStack', 'CoachBroadcastComposer', { title: 'New broadcast', ...BACK }],
  ['ClientsStack', 'CoachCommunityModeration', { title: 'Community reports', ...BACK }],
  ['ClientsStack', 'CoachCommunityPostDetail', { title: 'Reported post', ...BACK }],
  ['Messages', 'CoachBroadcasts', { title: 'Broadcasts', ...BACK }],
  ['Messages', 'CoachBroadcastComposer', { title: 'New broadcast', ...BACK }],
  ['Messages', 'CoachCommunityModeration', { title: 'Community reports', ...BACK }],
  ['Messages', 'CoachCommunityPostDetail', { title: 'Reported post', ...BACK }],
  ['CommunityStack', 'CoachCommunityInbox', { title: '' }],
  ['CommunityStack', 'CoachSpaceMembers', { title: '' }],
  ['CommunityStack', 'CoachCommunityPostDetail', { title: 'Post' }],
  ['CommunityStack', 'CoachCommunityModeration', { title: 'Moderation' }],
  ['CommunityStack', 'CoachCommunityEvents', { title: 'Events' }],
];

it.each(GREEN_BARS)('%s > %s: a forest bar with light words under a forest strip; the page Back leads to has its own strip', async (tab, screen, words) => {
  const view = await mount();
  expect(strip(view)).toBe(STATUS_BAR_BONE);
  await go(tab, screen);
  expect(ref.getCurrentRoute()?.name).toBe(screen);
  expect(bar(view)).toMatchObject({ backgroundColor: GREEN, color: INK, titleColor: INK, hideShadow: true, hidden: false, ...words });
  if (screen !== 'CoachBookingInbox') expect(bar(view)).toMatchObject({ titleFontFamily: 'Inter_600SemiBold', titleFontSize: 17 });
  expect(strip(view)).toBe(GREEN);
  await back();
  // Under a deeper Calendar page is the tab's first page, green too; every other tab's first page has no bar.
  expect(strip(view)).toBe(tab === 'CalendarStack' && screen !== 'CoachBookingInbox' ? GREEN : STATUS_BAR_BONE);
  await go('CommandCenter');
  expect(strip(view)).toBe(STATUS_BAR_BONE);
});

it.each(['MoneyStack', 'CalendarStack', 'Messages', 'ClientsStack', 'CommunityStack'])('%s: no other page of it gets a green bar or a green strip from the navigator', async (tab) => {
  const view = await mount();
  await go(tab);
  const { routeNames } = ref.getRootState().routes.find((r) => r.name === tab)?.state as { routeNames: string[] };
  const listed = GREEN_BARS.filter(([t]) => t === tab).map(([, screen]) => screen);
  expect(routeNames).toEqual(expect.arrayContaining(listed));
  const green: string[] = [];
  for (const screen of routeNames.filter((name) => !listed.includes(name))) {
    await go(tab, screen);
    const { hidden, backgroundColor } = bar(view);
    if (strip(view) !== STATUS_BAR_BONE || (!hidden && backgroundColor === GREEN)) green.push(screen);
    if (ref.canGoBack()) await back(); // one page at a time over the tab's first
  }
  expect(green).toEqual([]);
});

it('with both community switches off the K2 Home, Cohorts and a cohort keep the page colour in the bar and the strip', async () => {
  const view = await mount(0, { ...ON, communityHomeV2: false, communitySpaceChat: false });
  for (const screen of ['CoachCommunityHome', 'CoachCommunityCohorts', 'CoachCommunityCohortDetail']) {
    await go('CommunityStack', screen);
    expect([bar(view).backgroundColor, strip(view)]).toEqual([STATUS_BAR_BONE, STATUS_BAR_BONE]);
  }
});

it('a tab change while a green page is open, and a green page over a green page: the strip follows the page in front', async () => {
  const view = await mount();
  await go('ClientsStack', 'CoachCommunityModeration');
  await go('ClientsStack', 'CoachCommunityPostDetail');
  expect(strip(view)).toBe(GREEN);
  await back();
  expect([ref.getCurrentRoute()?.name, strip(view)]).toEqual(['CoachCommunityModeration', GREEN]);
  await go('Templates');
  expect(strip(view)).toBe(STATUS_BAR_BONE);
  await fireEvent.press(view.getByRole('tab', { name: /^Clients, tab/ }));
  expect([ref.getCurrentRoute()?.name, strip(view)]).toEqual(['CoachCommunityModeration', GREEN]);
  await fireEvent.press(view.getByRole('tab', { name: /^Calendar, tab/ }));
  expect([ref.getCurrentRoute()?.name, strip(view)]).toEqual(['CoachBookingInbox', GREEN]);
  await go('Messages');
  expect(strip(view)).toBe(STATUS_BAR_BONE);
});

it.each([
  [0, 'Notifications', null],
  [3, 'Notifications, 3 unread', '3'],
  [120, 'Notifications, 99+ unread', '99+'],
] as const)('the bell in a green bar is light; %s unread reads "%s" in a cream round with ink words, and opens Notifications', async (unread, label, count) => {
  const view = await mount(unread);
  await go('ClientsStack', 'ClientConsultation');
  const bell = view.getByLabelText(label);
  expect(StyleSheet.flatten(within(bell).getByTestId('notifications-outline').props.style).color).toBe(INK);
  if (count) {
    const words = within(bell).getByText(count);
    expect(StyleSheet.flatten(words.props.style).color).toBe(lightTokens.textPrimary);
    expect(StyleSheet.flatten(within(bell).getByLabelText(`${count} unread notifications`).props.style).backgroundColor).toBe(INK);
  } else {
    expect(within(bell).queryByLabelText(/unread notifications/)).toBeNull();
  }
  await fireEvent.press(bell);
  expect(ref.getCurrentRoute()?.name).toBe('NotificationCenter');
  expect(strip(view)).toBe(STATUS_BAR_BONE);
});

it('the gear on the Calendar tab is light', async () => {
  const view = await mount();
  await go('CalendarStack');
  expect(StyleSheet.flatten(within(view.getByTestId('calendar-hours-button')).getByTestId('settings-outline').props.style).color).toBe(INK);
});

it('the shared coach top under a bar starts right below it and leaves the strip to the layout; without the prop it owns the clock as before', async () => {
  const top = async (props: object) => {
    const view = await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <NavigationContainer><Masthead title="Hours and rules" {...props} /></NavigationContainer>
        <StatusBarBand />
      </SafeAreaProvider>,
    );
    const { paddingTop, backgroundColor } = StyleSheet.flatten((view.getByRole('header').parent as unknown as Host).props.style as object) as Record<string, unknown>;
    const seen = [paddingTop, backgroundColor, strip(view)];
    await view.unmount();
    return seen;
  };
  expect(await top({})).toEqual([47 + 12, GREEN, GREEN]);
  expect(await top({ underBar: true })).toEqual([4, GREEN, STATUS_BAR_BONE]);
});
