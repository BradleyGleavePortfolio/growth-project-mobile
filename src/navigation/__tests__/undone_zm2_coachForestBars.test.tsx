/**
 * COACH-BARS-C-M (owner #DYN-E31 "no more cream screens at all"): the coach pages that keep the phone's own bar have it
 * in the masthead's forest with light words, and the strip behind the clock (StatusBarBand, drawn over every navigator)
 * is the same green while such a page is in front, and the page colour again on the page Back or a tab leads to.
 *
 * The real CoachNavigator with the real CoachCommunityNavigator, bar, bell, badge and strip, on a phone with a 47 pt
 * clock inset. Every page is a label (read from both navigators' own imports, as coachTabsV2.test.tsx does), so what is
 * green here is the navigators' own doing. The clock case alone draws the real Community Inbox, with nothing waiting.
 */
import React from 'react';
import { NativeModules, StyleSheet, Text } from 'react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { StatusBar } from 'expo-status-bar';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../../testSupport/phoneLayout';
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
  Ionicons: ({ name, color, size }: { name: string; color?: string; size?: number }) =>
    require('react').createElement(require('react-native').Text, { testID: name, style: { color, width: size, height: size } }, name),
}));
let mockRealInbox = false;
afterEach(() => { mockRealInbox = false; });
jest.mock('../../hooks/useCoachCommunity', () => ({
  useCoachInbox: () => ({ data: { items: [] }, isLoading: false, isError: false, isRefetching: false, refetch: () => undefined }),
  useCoachEmptyStatePayload: () => ({ status: 'ready', payload: { text: 'Nothing waits', avatar_crop: 'neutral' } }),
}));
for (const file of ['CoachNavigatorZm2.tsx', 'CoachCommunityNavigator.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const label = match[1].split('/').pop() as string;
    const Page = (props: object) => {
      if (label !== 'CoachCommunityInboxScreen' || !mockRealInbox) return <Text>{label}</Text>;
      const Inbox = jest.requireActual(`../${match[1]}`).default;
      return <Inbox {...props} />;
    };
    jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: Page }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
const Programs = () => <Text>ProgramsStackNavigator</Text>;
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: Programs }));
/* eslint-disable @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigatorZm2').default;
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
      <StatusBar style="dark" />
      <NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
};
/** The colour behind the clock, as the app paints it over every navigator. */
const strip = (view: View) => StyleSheet.flatten(view.getByTestId('status-bar-band').props.style).backgroundColor;
/** What the native stack hands the phone for the bar of a page, the one in front unless a key is given. */
function bar(view: View, key = ref.getCurrentRoute()?.key): Record<string, unknown> {
  const root = view.root as unknown as Host;
  const page = [root, ...root.queryAll(() => true)].filter((n) => n.props?.screenId === key);
  expect(page).toHaveLength(1);
  return page[0].queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
}
const go = (tab: string, screen?: string) => act(async () => ref.navigate(tab, screen ? { screen, params: {}, initial: false } : undefined));
const back = () => act(async () => ref.goBack());

const BACK = { backTitle: 'Back' };
const GREEN_BARS: [tab: string, screen: string, bar: Record<string, unknown>][] = [
  ['CalendarStack', 'CoachBookingInbox', { title: '' }],
  ['CalendarStack', 'CoachHours', { title: '', ...BACK }],
  ['CalendarStack', 'CoachAvailabilityEditor', { title: '', ...BACK }],
  ['CalendarStack', 'CoachBookingOptions', { title: '', ...BACK }],
  ['CalendarStack', 'CoachAppointmentTypes', { title: '', ...BACK }],
  ['CalendarStack', 'CoachTimeOff', { title: '', ...BACK }],
  ['ClientsStack', 'CoachAppointmentTypes', { title: '', ...BACK }], // COACH-BOOK-M: "Add one" leads there
  ['ClientsStack', 'CoachMacrosReview', { title: 'Macros', ...BACK }],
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
    expect(words.props.maxFontSizeMultiplier).toBe(1.2);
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

/**
 * The word an iPhone writes beside the Back arrow of the page in front (react-native-screens, RNSScreenStackHeaderConfig.mm,
 * configureBackItem): the page's own backTitle, else the title handed over by the page below, shown there or not, else its own "Back".
 */
function backWord(view: View): unknown {
  const stack = ref.getRootState().routes[ref.getRootState().index].state as { routes: { key: string }[] };
  return bar(view).backTitle || bar(view, stack.routes[stack.routes.length - 2].key).title || 'Back';
}

it.each(['CoachCommunityInbox', 'CoachCommunityModeration', 'CoachCommunityEvents'])('%s, opened from Community, goes back to "Community"; Community itself has no bar', async (screen) => {
  const view = await mount();
  await go('CommunityStack');
  expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  expect(bar(view).hidden).toBe(true);
  await go('CommunityStack', screen);
  expect(backWord(view)).toBe('Community');
});

it.each([
  ['the spaces home', {}],
  ['both spaces switches off', { communityHomeV2: false, communitySpaceChat: false }],
])('no page of Community has the name of a route as its back word, whatever page it is opened over (%s)', async (_name, off) => {
  const view = await mount(0, { ...ON, communityVoiceNotes: true, communityWearablePrompts: true, communitySearch: true, ...off });
  await go('CommunityStack');
  const { routeNames } = ref.getRootState().routes.find((r) => r.name === 'CommunityStack')?.state as { routeNames: string[] };
  const words: Record<string, unknown> = {};
  for (const below of routeNames) {
    // A tap on a push opens Events over whatever page is in front.
    await act(async () => ref.dispatch(StackActions.push(below)));
    await act(async () => ref.dispatch(StackActions.push('CoachCommunityEvents')));
    words[below] = backWord(view);
    await act(async () => ref.dispatch(StackActions.pop(2)));
  }
  expect(Object.keys(words)).toEqual(expect.arrayContaining(['CoachCommunityHome', 'CoachCommunityInbox', 'CommunityVoiceNoteDetail', 'CoachCommunityDmList']));
  expect(Object.entries(words).filter(([, word]) => routeNames.includes(String(word)))).toEqual([]);
});

it('the clock is light on an empty Inbox and dark again after a tap on a tab with a sand strip', async () => {
  mockRealInbox = true;
  const clock = () => NativeModules.StatusBarManager.setStyle.mock.lastCall[0];
  const view = await mount();
  await go('CommunityStack', 'CoachCommunityInbox');
  expect(view.getByText('Nothing waits')).toBeTruthy();
  expect([strip(view), clock()]).toEqual([GREEN, 'light-content']);
  await fireEvent.press(view.getByRole('tab', { name: /^Clients, tab/ }));
  expect([ref.getCurrentRoute()?.name, strip(view), clock()]).toEqual(['ClientsList', STATUS_BAR_BONE, 'dark-content']);
  await go('CommunityStack');
  expect([ref.getCurrentRoute()?.name, strip(view), clock()]).toEqual(['CoachCommunityInbox', GREEN, 'light-content']);
});

describe('the bell and its count where the phone puts them', () => {
  beforeAll(buildPhoneLayout, 120_000);
  afterAll(removePhoneLayout);
  /** Inter SemiBold, the count's font: the widths of its letters (hmtx, 2048 to the em). */
  const ADVANCE = { 3: 1303 / 2048, 4: 1364 / 2048, 8: 1311 / 2048, 9: 1310 / 2048, '+': 1378 / 2048 };
  const layOut = async (unread: number, words: string, textSize: number) => {
    const view = await mount(unread);
    await go('ClientsStack', 'ClientConsultation');
    const bell = view.getByLabelText(`Notifications, ${words} unread`);
    const frames = phoneLayout(bell as unknown as Part, textSize, ADVANCE);
    const at = (part: unknown) => frames.get(part) as Frame;
    return { bell: at(bell), icon: at(within(bell).getByTestId('notifications-outline')), round: at(within(bell).getByLabelText(`${words} unread notifications`)), count: at(within(bell).getByText(words)) };
  };

  it.each([
    ['3', 3, 1], ['3', 3, 1.3], ['3', 3, 3.1],
    ['48', 48, 1], ['48', 48, 1.3], ['48', 48, 3.1],
    ['99+', 150, 1], ['99+', 150, 1.3], ['99+', 150, 3.1],
  ])('"%s" (%i unread) at %d times the normal text size is whole in its round, and the bell is 44 by 44', async (words, unread, textSize) => {
    const { bell, icon, round, count } = await layOut(unread, words, textSize);
    expect(count.width).toBeGreaterThanOrEqual(count.needs as number);
    // The count grows to 120 percent and no further: a taller one would leave the 18 pt round.
    expect(count.height).toBeLessThanOrEqual(round.height);
    expect(round.height).toBe(18);
    expect(round.x).toBeGreaterThanOrEqual(0);
    expect(round.x + round.width).toBeLessThanOrEqual(44);
    expect([bell.width, bell.height]).toEqual([44, 44]);
    expect(icon).toEqual({ x: 10, y: 10, width: 24, height: 24 });
  });

  it.each([
    ['3', 3, { x: 24, width: 18 }],
    ['48', 48, { x: 67 / 3, width: 59 / 3 }],
  ])('"%s" stands where it stood: over the top right corner of the icon, ending 6 pt past its 28 pt box', async (words, unread, { x, width }) => {
    const { round } = await layOut(unread, words, 1);
    expect(round.x).toBeCloseTo(x, 3);
    expect(round.width).toBeCloseTo(width, 3);
    expect([round.y, round.height]).toEqual([4, 18]);
  });
});
