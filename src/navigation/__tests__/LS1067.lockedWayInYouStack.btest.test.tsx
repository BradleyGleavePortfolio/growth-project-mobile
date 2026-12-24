/**
 * LS-1067 B1 (LS lens, growth-project-mobile#1067 @ 431138ba; LOCKED-SECTIONS-M): a locked row's way in, See {coach}'s
 * packages, opens her coach's packages page in the You tab (SpaceTree's `packages` target). You is lazy, so for a
 * client who has not opened You since the app started the navigate mounts its stack. Without `initial: false` that
 * stack starts with only the packages page: the You menu (settings, billing, sign out) cannot be reached until the app
 * restarts, and a second tap on You stays on the packages page. The same class as m#542 B1 / B-542-SOL-130-1
 * (trainOpensYouStack131.test.tsx), whose harness this follows.
 *
 * The real ClientNavigator (real tab and stack routers), the real SpaceTree and its real opener (useOpenSpaceTarget);
 * every leaf screen is a stub that prints its module, and the Community tab holds one locked section.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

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
// The Community tab: the real SpaceTree with one locked section (a package opens it), opened by the real opener.
jest.doMock('../CommunityNavigator', () => {
  const { SpaceTree, useOpenSpaceTarget } = require('../../components/community/SpaceTree') as typeof import('../../components/community/SpaceTree');
  const Home = () => (
    <SpaceTree
      sections={[{ key: 'l-summer', title: 'Summer Cut', rows: [], layer: true, lock: { coach: 'Sam', by: 'package', pkg: '12-week cut plan' } }]}
      onOpen={useOpenSpaceTarget()}
    />
  );
  return { __esModule: true, default: Home };
});
const ClientNavigator = require('../ClientNavigator').default;

const YOU_MENU = '../screens/client/MoreScreen';
const PACKAGES = '../screens/client/ClientPackagesScreen';
type StateLike = { routes: Array<{ name: string; params?: object; state?: StateLike }> };
/** Route names in the You tab's stack (empty while it has never mounted). */
function youStack(state: StateLike | undefined): string[] {
  const you = state?.routes.find((r) => r.name === 'MoreTab');
  return (you?.state?.routes ?? []).map((r) => r.name);
}

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

describe('LS-1067 B1: See {coach}\'s packages opens the packages page above the You menu', () => {
  it('a client who has not opened You: the You menu sits under the packages page, and a second tap on You returns to it', async () => {
    const ref = createNavigationContainerRef();
    const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
    await fireEvent.press(view.getByLabelText('Community'));
    // She has not opened You: its stack is not mounted yet.
    expect(youStack(ref.getRootState() as StateLike)).toEqual([]);

    await fireEvent.press(await view.findByTestId('space-section-l-summer'));
    await fireEvent.press(view.getByTestId('locked-way-l-summer'));
    await waitFor(() => expect(view.getByText(PACKAGES)).toBeTruthy());
    expect(youStack(ref.getRootState() as StateLike)).toEqual(['MoreIndex', 'ClientPackages']);

    await fireEvent.press(view.getByLabelText('Profile and more'));
    await waitFor(() => expect(youStack(ref.getRootState() as StateLike)).toEqual(['MoreIndex']));
    expect(view.getByText(YOU_MENU)).toBeTruthy();
  });
});
