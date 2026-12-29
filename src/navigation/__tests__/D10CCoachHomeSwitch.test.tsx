/**
 * D10-BUILD-COMMUNITY S1, then COACH-OLD-PAGES-M: the coach Community stack's first page is the S v2 Home, with no stack
 * bar, whatever featureFlags.communityHomeV2 and communitySpaceChat say (they steer the client's pages alone), and the
 * pages it opens are registered beside it: New space, Edit layout, Space settings, Posting and Who has access.
 *
 * The real CoachCommunityNavigator in a NavigationContainer; every screen it imports is a labelled leaf (read from its
 * own import lines, as pushTapStack.test.tsx does), so a page added later is a leaf too.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, render } from '@testing-library/react-native';

const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

const source = fs.readFileSync(path.join(__dirname, '..', 'CoachCommunityNavigator.tsx'), 'utf8');
for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  const label = modulePath.split('/').pop() as string;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{label}</Text>; } }));
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CoachCommunityNavigator = require('../CoachCommunityNavigator').default;

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();

async function mount(flags: Record<string, boolean>) {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, { coachCommunity: true, communityEvents: true, communityDm: true, coachTabsV2: true }, flags);
  const view = await render(
    <NavigationContainer ref={ref}>
      <Root.Navigator screenOptions={{ headerShown: false }}>
        <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
      </Root.Navigator>
    </NavigationContainer>,
  );
  const stack = ref.getRootState().routes[0].state as { routeNames: string[]; routes: { name: string }[] };
  return { view, stack, options: ref.getCurrentOptions() as Record<string, unknown> };
}

const PAGES: [route: string, page: string][] = [
  ['CoachCommunityNewSpace', 'CoachNewSpaceScreen'],
  ['CoachCommunityEditLayout', 'CoachEditLayoutScreen'],
  ['CoachCommunityCohortDetail', 'CoachSpaceSettingsScreen'],
  ['CoachSpacePosting', 'CoachSpacePostingScreen'],
  ['CoachSpaceAccess', 'CoachSpaceAccessScreen'],
];

describe('S1: the coach Community stack has one first page', () => {
  it.each([
    ['communityHomeV2 on', { communityHomeV2: true, communitySpaceChat: false }],
    ['communitySpaceChat on', { communityHomeV2: false, communitySpaceChat: true }],
    ['both on', { communityHomeV2: true, communitySpaceChat: true }],
    ['both off', { communityHomeV2: false, communitySpaceChat: false }],
    ['both off, the five tabs', { communityHomeV2: false, communitySpaceChat: false, coachTabsV2: false }],
  ])('%s: the S v2 Home, no stack bar, every page it opens registered, and no list of cohorts or old roster', async (_label, flags) => {
    const { view, stack, options } = await mount(flags);
    expect(stack.routes[0].name).toBe('CoachCommunityHome');
    expect(view.getByText('CoachSpacesHomeScreen')).toBeTruthy();
    expect(options).toEqual(expect.objectContaining({ headerShown: false, title: 'Community' }));
    for (const gone of ['CoachCommunityCohorts', 'CoachSpaceMembers']) expect(stack.routeNames).not.toContain(gone);
    for (const [route, page] of PAGES) {
      expect(stack.routeNames).toContain(route);
      await act(async () => { ref.navigate('CommunityStack', { screen: route, params: { cohortId: 'c-1' } }); });
      expect(ref.getCurrentRoute()?.name).toBe(route);
      expect(view.getByText(page)).toBeTruthy();
      expect((ref.getCurrentOptions() as Record<string, unknown>).headerShown).toBe(false);
    }
  });
});
