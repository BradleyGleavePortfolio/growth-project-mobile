/**
 * FIX-LSM-1 (growth-project-mobile#1067 round 1, OPERATOR RULING 7427983057; LS B1, class-first): every way a row of
 * her Community Home or drawer opens a screen in another tab leaves that tab's own stack under it. Home and You are
 * lazy tabs: when the app opens on Community (a community link) neither has been opened, so the first navigate mounts
 * its stack. Without `initial: false` that stack holds the opened page alone: the You menu, or her Home, is not under
 * it, and a second tap on the tab stays on the page until the app restarts (the class of m#542 B1,
 * trainOpensYouStack131.test.tsx).
 *
 * The class (search: every non-`space` SpaceTarget the one opener, useOpenSpaceTarget, sends to another tab):
 *   - `packages`: See {coach}'s packages, a locked row's way in (new in this PR): You > ClientPackages.
 *   - `coach`: Message {coach}, a locked row's way in (new in this PR), and her coach's row under Direct messages (the
 *     same target and the same line): Home > Messages.
 *   `route` (Leaderboard, Classroom) and `space` stay in the Community stack: not in the class.
 * Each from Home's opener and from the drawer's (useOpenSpaceTarget(true)).
 *
 * The real ClientNavigator (real tab and stack routers), the real SpaceTree and its real opener; every leaf screen is a
 * stub that prints its module.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';
import type { SpaceSection } from '../../components/community/SpaceTree';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, communitySpaceChat: true, romanChat: false, clientTutorial: false },
}));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
const mockUser = { id: 'c1', role: 'client', coach_id: 'coach' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../components/community/space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));

// Stub every leaf screen: each prints its module path.
const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text testID="destination">{modulePath}</Text>; } }));
}

// Her tree, as useSpaceTree builds it: a space Sam picks for, a section a package opens, and Sam's row.
const SAM = 'Sam';
const SECTIONS: SpaceSection[] = [
  { key: 'spaces', title: 'Spaces', rows: [{ key: 'l-calls', label: 'Coaching calls', icon: '#', lock: { coach: SAM, by: 'coach' }, target: { kind: 'coach' } }] },
  { key: 'l-summer', title: 'Summer Cut', rows: [], layer: true, lock: { coach: SAM, by: 'package', pkg: '12-week cut plan' } },
  { key: 'dms', title: 'Direct messages', rows: [{ key: 'coach', label: SAM, meta: 'Your coach', icon: 'chatbubble-outline', badge: 0, target: { kind: 'coach' } }] },
];
let mockDrawer = false;
// The Community tab: the real SpaceTree with her tree, opened by the real opener (Home's, or the drawer's).
jest.doMock('../CommunityNavigator', () => {
  const { SpaceTree, useOpenSpaceTarget } = require('../../components/community/SpaceTree') as typeof import('../../components/community/SpaceTree');
  const Home = () => <SpaceTree sections={SECTIONS} onOpen={useOpenSpaceTarget(mockDrawer)} />;
  return { __esModule: true, default: Home };
});
const ClientNavigator = require('../ClientNavigator').default;

const HOME = '../screens/client/HomeScreen';
const MESSAGES = '../screens/client/MessagesScreen';
const YOU_MENU = '../screens/client/MoreScreen';
const PACKAGES = '../screens/client/ClientPackagesScreen';
type StateLike = { routes: Array<{ name: string; state?: StateLike }> };
/** Route names in one tab's stack (empty while it has never mounted). */
const stackOf = (state: StateLike | undefined, tab: string): string[] =>
  (state?.routes.find((r) => r.name === tab)?.state?.routes ?? []).map((r) => r.name);

type Case = {
  name: string;
  /** What she taps on Community, in order. */
  taps: string[];
  tab: 'MoreTab' | 'Home';
  tabLabel: string;
  page: string;
  stack: string[];
  /** The tab's own first screen, under the page. */
  under: string;
  underModule: string;
};
const CASES: Case[] = [
  {
    name: "See Sam's packages (a section a package opens): the You menu under the packages page",
    taps: ['space-section-l-summer', 'locked-way-l-summer'], tab: 'MoreTab', tabLabel: 'Profile and more',
    page: PACKAGES, stack: ['MoreIndex', 'ClientPackages'], under: 'MoreIndex', underModule: YOU_MENU,
  },
  {
    name: 'Message Sam (a space Sam picks for): her Home under the chat',
    taps: ['space-row-l-calls', 'locked-way-l-calls'], tab: 'Home', tabLabel: 'Home',
    page: MESSAGES, stack: ['HomeMain', 'Messages'], under: 'HomeMain', underModule: HOME,
  },
  {
    name: "Sam's row under Direct messages (the same target as Message Sam): her Home under the chat",
    taps: ['space-row-coach'], tab: 'Home', tabLabel: 'Home',
    page: MESSAGES, stack: ['HomeMain', 'Messages'], under: 'HomeMain', underModule: HOME,
  },
];

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});
afterEach(() => { mockDrawer = false; });

describe('FIX-LSM-1: every cross-tab way in from her Community Home or drawer keeps the tab\'s own stack under it', () => {
  describe.each([['Home', false], ['the drawer', true]] as const)('from %s', (_where, drawer) => {
    it.each(CASES)('$name, when the app opened on Community and that tab was never opened', async (c) => {
      mockDrawer = drawer;
      const ref = createNavigationContainerRef();
      // A cold start on Community (a community link): Home and You are lazy and have never mounted.
      const view = await render(
        <NavigationContainer ref={ref} initialState={{ routes: [{ name: 'CommunityTab' }] }}>
          <ClientNavigator />
        </NavigationContainer>,
      );
      expect(stackOf(ref.getRootState() as StateLike, c.tab)).toEqual([]);

      for (const id of c.taps) await fireEvent.press(await view.findByTestId(id));
      await waitFor(() => expect(view.getByText(c.page)).toBeTruthy());
      expect(stackOf(ref.getRootState() as StateLike, c.tab)).toEqual(c.stack);

      // A second tap on the tab returns to its own first screen.
      await fireEvent.press(view.getByLabelText(c.tabLabel));
      await waitFor(() => expect(stackOf(ref.getRootState() as StateLike, c.tab)).toEqual([c.under]));
      expect(view.getByText(c.underModule)).toBeTruthy();
    });
  });
});
