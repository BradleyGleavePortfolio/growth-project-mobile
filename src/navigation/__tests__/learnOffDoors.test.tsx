// LEARN-OFF-M: with Learn, courses, coach lessons and blood tests switched off, a push, an old link, an inbox row or a
// saved route that names one of their pages opens a page that exists. HIDDEN-OUT-M: so does one that names a page no row
// opens (OUT): the store build registers none of them, the coach's guidelines among them.
// The real ClientNavigator (real tabs and native stacks), every leaf screen shallow by reading its own imports, as
// trainRootReturn.test.tsx and inAppTapStack.test.tsx do. Each leaf shows its module's name, so a case reads the page.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native';
import { act, render } from '@testing-library/react-native';

const mockFlags = {
  clientCalendar: true, communityTab: true, youTabV2: true, romanChat: false, clientTutorial: false,
  learnHub: false, learnCourses: false, coachLessons: false, bloodwork: false,
};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockUser = { id: 'learn-off-client', role: 'client', coach_id: 'coach', profile: {} };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: [] })) } }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));

const SRC = path.join(__dirname, '..', '..');
const navSource = fs.readFileSync(path.join(SRC, 'navigation', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const name = match[1].split('/').at(-1) as string;
  jest.doMock(`../${match[1]}`, () => ({
    __esModule: true, default: function LeafScreen() { return <Text testID="page">{name}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));
const ClientNavigator = require('../ClientNavigator').default;
const push = require('../../services/pushTapRouter') as typeof import('../../services/pushTapRouter');

const LEARN = ['Learn', 'LearnLesson'];
const COURSE = ['Course', 'CourseWeek', 'CourseLesson', 'CourseComplete'];
/** HIDDEN-OUT-M: recipes wait for RECIPES_READY, the guidelines for learnHub; the rest are old pages no row opened. */
const OUT = ['Recipes', 'RecipeDetail', 'PrepGuide', 'CoachGuidelines', 'Preferences', 'PrivateCommunityHub', 'ClientUpcomingSessions', 'BrandedCheckoutWebView'];
const GONE = [...LEARN, ...COURSE, 'Bloodwork', 'BloodworkReviewQueue', ...OUT];
const INBOX = { tab: 'Home', stack: ['HomeMain', 'NotificationCenter'], page: 'NotificationCenterScreen' };

const tabOf = (ref: ReturnType<typeof createNavigationContainerRef<ParamListBase>>) => {
  const root = ref.getRootState();
  return root.routes[root.index];
};
/** The page in front: its tab, its stack and what its screen draws. */
async function open() {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(ref as never);
  push.setPushSession({ kind: 'app', userId: mockUser.id, role: 'student' });
  return {
    ref,
    at: () => {
      const tab = tabOf(ref);
      const state = tab.state as NavigationState | undefined;
      const pages = view.queryAllByTestId('page').map((n) => String(n.props.children));
      return { tab: tab.name, stack: state?.routes.map((r) => r.name), page: pages.at(-1) };
    },
    routes: (tab: string) => (ref.getRootState().routes.find((r) => r.name === tab)?.state as NavigationState | undefined)?.routeNames ?? [],
  };
}

describe('with the four switches off', () => {
  it('no Learn, lesson, course or blood test page is registered for a client, nor one no row opens', async () => {
    const { ref, routes } = await open();
    await act(async () => ref.navigate('WorkoutTab'));
    await act(async () => ref.navigate('MoreTab'));
    expect(routes('WorkoutTab')).toContain('RoutineBuilder');
    expect(routes('MoreTab')).toContain('ProfileMain');
    expect([...routes('WorkoutTab'), ...routes('MoreTab')].filter((name) => GONE.includes(name))).toEqual([]);
  });

  it.each([...LEARN, ...OUT])('a saved route to %s in the You tab shows the You home', async (screen) => {
    const { ref, at } = await open();
    await act(async () => ref.navigate('MoreTab', { screen, params: { id: 'l1' } }));
    expect(at()).toEqual({ tab: 'MoreTab', stack: ['MoreIndex'], page: 'YouScreen' });
    await act(async () => ref.navigate('MoreTab', { screen, params: { id: 'l1' }, initial: false })); // the tab already open
    expect(at()).toEqual({ tab: 'MoreTab', stack: ['MoreIndex'], page: 'YouScreen' });
  });

  it.each([...COURSE, 'CoachGuidelines'])('a saved route to %s in the Train tab shows Train', async (screen) => {
    const { ref, at } = await open();
    await act(async () => ref.navigate('WorkoutTab', { screen, params: { id: 'c1' } }));
    expect(at()).toEqual({ tab: 'WorkoutTab', stack: ['WorkoutMain'], page: 'WorkoutScreen' });
  });

  it('a restored navigation state that ends on Learn or a course keeps the pages under it and drops that one', async () => {
    const ref = createNavigationContainerRef<ParamListBase>();
    const saved = { index: 1, routes: [
      { name: 'WorkoutTab', state: { index: 1, routes: [{ name: 'WorkoutMain' }, { name: 'Course', params: { id: 'c1' } }] } },
      { name: 'MoreTab', state: { index: 1, routes: [{ name: 'MoreIndex' }, { name: 'Learn' }] } },
    ] };
    const view = await render(<NavigationContainer ref={ref} initialState={saved}><ClientNavigator /></NavigationContainer>);
    expect(tabOf(ref).name).toBe('MoreTab');
    expect((tabOf(ref).state as NavigationState).routes.map((r) => r.name)).toEqual(['MoreIndex']);
    expect(view.getByText('YouScreen')).toBeTruthy();
    await act(async () => ref.navigate('WorkoutTab'));
    expect((tabOf(ref).state as NavigationState).routes.map((r) => r.name)).toEqual(['WorkoutMain']);
  });

  it('a push, a push with a link and an inbox row that name one of these pages open Notifications', async () => {
    const { ref, at } = await open();
    for (const screen of GONE) {
      for (const tap of [
        () => push.routePushTap(screen, { id: 'x1' }, `tap-${screen}`),
        () => push.routePushTap(screen, undefined, `link-${screen}`, 'tgp://learn'),
        () => { push.routeInAppNotification(screen, { id: 'x1' }); },
      ]) {
        await act(async () => ref.navigate('MoreTab'));
        await act(async () => tap());
        expect({ screen, ...at() }).toEqual({ screen, ...INBOX });
      }
    }
  });

  it('a link to one of these pages leaves the client on the page they are on; in a push it opens Notifications', async () => {
    const { ref, at } = await open();
    for (const link of ['learn', 'learn/l1', 'lessons', 'lessons/l1', 'courses/c1', 'courses/c1/weeks/1', 'bloodwork']) {
      await act(async () => ref.navigate('WorkoutTab'));
      await act(async () => push.routeAppLink(link, true));
      expect({ link, ...at() }).toEqual({ link, tab: 'WorkoutTab', stack: ['WorkoutMain'], page: 'WorkoutScreen' });
      await act(async () => push.routePushTap(undefined, undefined, `n-${link}`, `tgp://${link}`));
      expect({ link, ...at() }).toEqual({ link, ...INBOX });
    }
  });
});

describe('who opens these pages (read as source)', () => {
  const doors = (names: readonly string[]) => {
    const opens = new RegExp(`(?:(?:navigate|push|replace)\\(\\s*|(?:screen|name|actionScreen):\\s*)['"](?:${names.join('|')})['"]`);
    return (fs.readdirSync(SRC, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/__tests__|\.test\./.test(f))
      .filter((f) => opens.test(fs.readFileSync(path.join(SRC, f), 'utf8'))).map((f) => f.split(path.sep).join('/')).sort();
  };

  it('Learn, a lesson and a course are opened only by the You row learnHub lists and by their own pages', () => {
    expect(doors([...LEARN, ...COURSE])).toEqual([
      'screens/client/MoreScreen.tsx',
      'screens/client/learn/CourseBanner.tsx',
      'screens/client/learn/CourseHomeScreen.tsx',
      'screens/client/learn/CourseLessonScreen.tsx',
      'screens/client/learn/CourseMomentSheet.tsx',
      'screens/client/learn/CourseWeekScreen.tsx',
      'screens/client/learn/LearnLessonScreen.tsx',
      'screens/client/learn/LearnScreen.tsx',
    ]);
  });

  it('nothing in the app opens a blood test page, for a client or a coach', () => {
    expect(doors(['Bloodwork', 'BloodworkEntry', 'BloodworkReviewQueue'])).toEqual([]);
  });
});
