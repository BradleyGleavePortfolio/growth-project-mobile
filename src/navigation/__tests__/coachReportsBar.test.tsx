/**
 * COACH-REPORTS-M: Community reports draws its own white bar on every door (Messages, Clients and the Community stack),
 * though all three navigators still hand it the forest one: the phone's bar is gone, the strip behind the clock is the
 * page's white and the clock on it is dark. The page opened over it keeps its green, and Back brings the white again.
 * The real CoachNavigator and CoachCommunityNavigator with the real reports page; every other page is a label.
 */
import React from 'react';
import { NativeModules, StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { StatusBar } from 'expo-status-bar';
import { forestPop as fp, lightTokens } from '../../theme/tokens';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true, communityEvents: true, communityDm: true },
}));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    semanticColors: jest.requireActual('../../theme/tokens').lightTokens,
    colors: { ...jest.requireActual('../../constants/colors').Colors, textOnPrimary: '#FFFDF8' },
  }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/api', () => ({ coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../hooks/useCoachCommunity', () => ({
  useCoachFlagged: () => ({ data: [], isLoading: false, isError: false, isRefetching: false, refetch: () => undefined }),
  useModerateFlagged: () => ({ mutate: () => undefined, isPending: false }),
  useCoachEmptyStatePayload: () => ({ status: 'ready', payload: { text: 'Nothing waits', avatar_crop: 'smile' } }),
}));
for (const file of ['CoachNavigator.tsx', 'CoachCommunityNavigator.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const label = match[1].split('/').pop() as string;
    if (label === 'CoachCommunityModerationScreen') continue;
    jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: () => <Text>{label}</Text> }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
const Programs = () => <Text>ProgramsStackNavigator</Text>;
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: Programs }));
/* eslint-disable @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigator').default;
const { StatusBarBand } = require('../../components/StatusBarBand');
/* eslint-enable @typescript-eslint/no-var-requires */

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const GREEN = lightTokens.surface.masthead;
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
/** What the native stack hands the phone for the bar of the page in front, or of the page `under` it. */
function bar(view: View, under = 0): Record<string, unknown> {
  const root = ref.getRootState();
  const stack = root.routes[root.index].state as { routes: { key: string }[] };
  const key = stack.routes[stack.routes.length - 1 - under].key;
  const all = view.root as unknown as Host;
  const page = [all, ...all.queryAll(() => true)].filter((n) => n.props?.screenId === key);
  expect(page).toHaveLength(1);
  return page[0].queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
}
/** The colour behind the clock, and the clock on it. */
const strip = (view: View) => [
  StyleSheet.flatten(view.getByTestId('status-bar-band').props.style).backgroundColor,
  NativeModules.StatusBarManager.setStyle.mock.lastCall[0],
];
const go = (tab: string, screen: string) => act(async () => ref.navigate(tab, { screen, params: {}, initial: false }));

it.each(['Messages', 'ClientsStack', 'CommunityStack'])('%s: "Community reports" on white, no bar of the phone, and the page over it stays green', async (door) => {
  const view = await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <StatusBar style="dark" />
      <NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
  await go(door, 'CoachCommunityModeration');
  expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityModeration');
  expect(view.getByRole('header', { name: 'Community reports' })).toBeTruthy();
  expect(bar(view).hidden).toBe(true);
  expect(strip(view)).toEqual([fp.surface, 'dark-content']);

  await go(door, 'CoachCommunityPostDetail');
  expect([bar(view).hidden, ...strip(view)]).toEqual([false, GREEN, 'light-content']);
  // An iPhone writes the page's own back word, else the title of the page below.
  expect(bar(view).backTitle || bar(view, 1).title).toBe(door === 'CommunityStack' ? 'Community reports' : 'Back');

  await act(async () => ref.goBack());
  expect(strip(view)).toEqual([fp.surface, 'dark-content']);
  await fireEvent.press(view.getByLabelText('Back'));
  expect(ref.getCurrentRoute()?.name).not.toBe('CoachCommunityModeration');
});
