/**
 * COACH-EDIT-LAYOUT-M (order of 12-27, GOAL "Settled" 10: the bottom bar "is hidden in a chat, a thread and on forms"; it
 * cost 60 of 780 points on a small Samsung). The real CoachNavigator over a stand-in community stack that has all fifteen
 * pages, two of which (CommunitySpaceThread, CoachAnnounce) come with later orders: the bar is gone on eleven, there on four.
 * Then the pages that never had to clear the phone's own edge, because the bar did it for them.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true, communityEvents: true, communityDm: true, communitySearch: true },
}));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: jest.requireActual('../../constants/colors').Colors }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/api', () => ({ coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
for (const file of ['CoachNavigator.tsx', 'CoachCommunityNavigator.tsx']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const label = match[1].split('/').pop() as string;
    jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: () => <Text>{label}</Text> }));
  }
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => <Text>ProgramsStackNavigator</Text> }));

const HOME = 'CoachCommunityHome';
const BAR = [HOME, 'CoachCommunityDmList', 'CoachCommunityInbox', 'CoachCommunityEvents'];
const NO_BAR = [
  'CommunitySpaceChat', 'CommunitySpaceThread', 'CoachAnnounce', 'CoachCommunityNewSpace', 'CoachCommunityEditLayout',
  'CoachCommunityCohortDetail', 'CoachSpacePosting', 'CoachSpaceAccess', 'CoachCommunityModeration', 'CoachCommunitySearch',
  'CoachChallengeEdit', 'CoachChallenge',
];
jest.doMock('../CoachCommunityNavigator', () => {
  const Stack = createNativeStackNavigator();
  return {
    __esModule: true,
    default: () => (
      <Stack.Navigator>
        {[...BAR, ...NO_BAR].map((name) => <Stack.Screen key={name} name={name}>{() => <Text>{`page ${name}`}</Text>}</Stack.Screen>)}
      </Stack.Navigator>
    ),
  };
});
/* eslint-disable @typescript-eslint/no-var-requires */
const CoachNavigator = require('../CoachNavigator').default;
const { coachCommunityScreenLayout } = jest.requireActual('../CoachCommunityNavigator') as typeof import('../CoachCommunityNavigator');
/* eslint-enable @typescript-eslint/no-var-requires */

const ref = createNavigationContainerRef<ParamListBase>();
const bar = (view: Awaited<ReturnType<typeof render>>) => view.queryAllByRole('tab', { name: /, tab, \d of 6$/ }).length;

it.each([...NO_BAR.map((n) => [n, 0] as const), ...BAR.map((n) => [n, 6] as const)])('%s: the bar has %i tabs; Back to the Home has all six', async (page, tabs) => {
  const view = await render(<NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer>);
  await act(async () => ref.navigate('CommunityStack', { screen: HOME }));
  await act(async () => ref.navigate('CommunityStack', { screen: page }));
  expect(ref.getCurrentRoute()?.name).toBe(page);
  expect(bar(view)).toBe(tabs);
  if (page !== HOME) await act(async () => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe(HOME);
  expect(bar(view)).toBe(6);
});

it.each([['CoachCommunityModeration', 48], ['CoachCommunitySearch', 48], ['CoachCommunityHome', 0], ['CoachCommunityNewSpace', 0]])(
  '%s: its list ends %i above the edge of a phone with three buttons, now that no bar stands there', async (name, clear) => {
    const view = await render(
      <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 48, left: 0, right: 0 }}>
        {coachCommunityScreenLayout({ route: { name }, children: <Text testID="page">page</Text> })}
      </SafeAreaInsetsContext.Provider>,
    );
    let room = 0;
    type Host = { parent: Host | null; props: { style?: unknown } };
    for (let p = (view.getByTestId('page') as unknown as Host).parent; p; p = p.parent) {
      room += Number(((StyleSheet.flatten(p.props.style as never) ?? {}) as { paddingBottom?: number }).paddingBottom ?? 0);
    }
    expect(room).toBe(clear);
  },
);
