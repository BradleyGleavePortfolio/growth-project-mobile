/**
 * BACK-TO-ORIGIN-M: a page a client opens stands in the tab the client is in: the bar does not move, and Back (the
 * button and the swipe from the edge run the same goBack) leads to the page the client left.
 *
 * The real ClientNavigator with the real CommunityNavigator (tabs and native stacks). Every page is a label, made by
 * reading both navigators' own imports; the page a tap stands on draws the real part the tap belongs to. HomeScreen's
 * and WorkoutScreen's own taps are in homeWorkoutEntry130.test.tsx and trainOpensYouStack131.test.tsx.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Pressable, Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, NavigationContext, NavigationRouteContext, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../../testSupport/phoneLayout';

/** The switches of the store build. */
const STORE = {
  clientCalendar: true, clientCalendarV2: true, clientHomeRings: true, clientProgressV2: true, clientTimelineV2: true, clientTrainV2: true,
  clientTutorial: true, youTabV2: true, romanChat: true, c3StyleB: true, shareSheetV2: true, shareSendV1: true, healthPages: true,
  communityTab: true, communityHomeV2: true, communitySpaceChat: true, communityEvents: true, communityChallenges: true, communitySearch: true, communityDm: true,
};
const mockFlags: Record<string, boolean> = {};
const setFlags = (more: Record<string, boolean> = {}) => { for (const k of Object.keys(mockFlags)) delete mockFlags[k]; Object.assign(mockFlags, STORE, more); };
setFlags();
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size }: { name: string; size?: number }) =>
  require('react').createElement(require('react-native').Text, { testID: name, style: { width: size, height: size } }, name) }));
const mockUser = { id: 'c1', role: 'student', coach_id: 'k1', name: 'Jordan Lee', profile: {} };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../lib/userCache', () => ({ ...jest.requireActual('../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useServerCoachRefresh', () => ({ useServerCoachRefresh: () => {} }));
let mockUnread = 0;
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: mockUnread }), useCommunityMe: () => ({}), useCommunityCohorts: () => ({}), useCommunityWorkspace: () => ({}), communityKeys: {} }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/tutorial/TutorialTarget', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }) }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../components/community/CommunityTermsGate', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children, withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock('../../services/realtime', () => ({ ...jest.requireActual('../../services/realtime'), subscribeToMessages: () => () => undefined }));
jest.mock('../../services/api', () => ({
  ...jest.requireActual('../../services/api'),
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({ data: url === '/v1/clients/me/coach' ? { id: 'k1', name: 'Sam Rivera' } : /^\/(messages\?|weight\/history|workouts)/.test(url) ? [] : url.startsWith('/me/timeline') ? { events: [], nextCursor: null } : {}, headers: {} })), post: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../lib/packagePayment', () => ({ ...jest.requireActual('../../lib/packagePayment'), listClientPlans: async () => [] }));
jest.mock('../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'k1', name: 'Sam Rivera' }] }) }));
let mockPlans: unknown[] = [];
jest.mock('../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: mockPlans, isLoading: false }) }));
jest.mock('../../hooks/useWearableSamples', () => ({ useWearableSamples: () => ({ data: undefined, isSuccess: false, refetch: jest.fn() }) }));
jest.mock('../../hooks/useHolisticInsights', () => ({ useHolisticInsights: () => ({ data: undefined }) }));
jest.mock('../../hooks/useApi', () => ({
  useWeightHistory: () => ({ isSuccess: false, refetch: jest.fn() }), useHabits: () => ({ data: [], refetch: jest.fn() }), useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
}));
jest.mock('../../components/home/rings/useLatestFast', () => ({ useLatestFast: () => ({ rows: [], refetch: jest.fn() }) }));
jest.mock('../../offline/sync/sync-engine', () => ({
  ...jest.requireActual('../../offline/sync/sync-engine'),
  listRefusedWorkouts: async () => [{ id: 'a', body: { date: '2026-10-10', workout_name: 'Upper body B', workout_type: 'strength', duration_minutes: 48, notes: '', exercises: [] },
    refusal: { status: 400, code: 'WORKOUT_INVALID', said: 'no', nextStep: 'Send it again.' } }],
}));
jest.mock('../../screens/client/learn/learnData', () => ({
  ...jest.requireActual('../../screens/client/learn/learnData'),
  useLearn: () => ({ user: mockUser, coachId: 'k1', name: 'Sam', copy: jest.requireActual('../../screens/client/learn/learnData').learnCopy('Sam'), lessons: [],
    guidelines: null, guidelinesQuery: { isError: false, isLoading: false, refetch: jest.fn() }, known: true, error: null, hasContent: false, refetch: jest.fn() }),
}));

/** What a page draws above its label, and each page's own navigation, by route key. */
const mockBody: Record<string, React.ComponentType | undefined> = {};
/** A page drawn whole, with the props the navigator gives it. */
const mockWhole: Record<string, React.ComponentType<object> | undefined> = {};
const mockNavs = new Map<string, { goBack: () => void }>();
function mockPage(label: string) {
  return function Page(props: { onSaved?: () => void; surface?: string }) {
    const route = React.useContext(NavigationRouteContext);
    const navigation = React.useContext(NavigationContext);
    if (route && navigation) mockNavs.set(route.key, navigation);
    const Whole = mockWhole[label];
    if (Whole) return <Whole {...props} />;
    const Body = mockBody[label];
    return <>{Body ? <Body /> : null}<Text testID={`page-${label}`} onPress={props.onSaved}>{[label, props.surface].filter(Boolean).join(' ')}</Text></>;
  };
}
for (const file of ['ClientNavigator.tsx', 'CommunityNavigator.tsx']) {
  for (const [, module] of fs.readFileSync(path.join(__dirname, '..', file), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    // The real You draws MoreScreen's rows, so that one keeps the rest of what it hands out.
    const rest = () => (module.endsWith('/MoreScreen') ? jest.requireActual(`../${module}`) as object : {});
    jest.doMock(`../${module}`, () => ({ ...rest(), __esModule: true, default: mockPage(module.split('/').pop() as string) }));
  }
}
/* eslint-disable @typescript-eslint/no-var-requires */
const ClientNavigator = require('../ClientNavigator').default;
const real = <T,>(module: string): T => jest.requireActual(module) as T;
const HomeTiles = require('../../components/home/rings/HomeTiles').default;
const HomeRomanLine = require('../../components/home/rings/HomeRomanLine').default;
const HomeHeaderActions = require('../../components/home/HomeHeaderActions').default;
const PlanExplanationCard = require('../../components/tutorial/PlanExplanationCard').default;
const TrainMessageCoach = require('../../screens/client/train/TrainMessageCoach').default;
const RefusedWorkoutCard = require('../../components/workout/RefusedWorkoutCard').default;
const { LockedWeekSheet } = require('../../screens/client/learn/CourseMomentSheet');
const { useOpenMessages } = require('../../screens/client/calendar/calendarUi');
const { SpaceTree, useOpenSpaceTarget } = require('../../components/community/SpaceTree');
const { useTutorialStore } = require('../../tutorial/tutorialStore');
const { initialTutorialState } = require('../../tutorial/tutorialMachine');
const { TUTORIAL_STEPS } = require('../../tutorial/tutorialSteps');
const { queryClient } = require('../../services/queryClient');
const { DunningLockoutProvider } = require('../../entitlements/dunning/DunningLockoutProvider');
const { dunningLockoutStore } = require('../../entitlements/dunning/dunningLockoutStore');
const { useBlockedUsersStore } = require('../../store/blockedUsersStore');
const { getTodayString } = require('../../utils/date');
const { CalendarWeekPage } = real<{ CalendarWeekPage: React.ComponentType<Record<string, unknown>> }>('../../screens/client/calendar/CalendarWeekScreen');
const Inbox = real<{ default: React.ComponentType<Record<string, unknown>> }>('../../screens/client/MessagesInboxScreen').default;
const You = real<{ default: React.ComponentType }>('../../screens/client/YouScreen').default;
const Learn = real<{ default: React.ComponentType }>('../../screens/client/learn/LearnScreen').default;
const Guidelines = real<{ default: React.ComponentType }>('../../screens/client/learn/LearnGuidelinesScreen').default;
/* eslint-enable @typescript-eslint/no-var-requires */

const PLAN = { id: 'a1', scheduled_for: `${getTodayString()}T12:00:00`, completed_at: null, skipped_at: null, snapshot: { plan_name: 'Full body A' }, workout_plan: { name: 'Full body A', exercises: [] } };
const DAY = { coaches: [{ coach_id: 'k1', name: 'Sam', timezone: null }], sessions: [], workouts: [PLAN], checkIns: [], loading: false, failed: false, refreshing: false, offline: false, hasData: true };
const WEEK = { id: 'w2', n: 2, title: 'Second week', note: '', open: false, opensOn: null, finishBy: null, lessons: [] };
const SECTIONS = [{ key: 'dms', title: 'Direct messages', rows: [{ key: 'coach', label: 'Sam', icon: 'chatbubble-outline', badge: 0, target: { kind: 'coach' } }] }];
const nothing = () => undefined;
const parts: Record<string, React.ComponentType> = {
  tiles: () => <HomeTiles day={{ ready: true, protein: 0, simple: false, waterOz: 0 }} checkIn={null} refreshing={false} noSource={false} />,
  roman: () => <HomeRomanLine coached />,
  romanLocked: () => <HomeRomanLine coached={false} />,
  top: () => <HomeHeaderActions />,
  inbox: function InboxPart() { return <Inbox navigation={React.useContext(NavigationContext)} />; },
  planCard: () => <PlanExplanationCard />,
  trainMessage: () => <TrainMessageCoach coachId="k1" />,
  refused: () => <RefusedWorkoutCard />,
  week: () => <CalendarWeekPage data={DAY} onRefresh={nothing} onSession={nothing} onBook={nothing} />,
  calendarMessage: function CalendarMessage() { return <Pressable testID="calendar-message" onPress={useOpenMessages()} />; },
  you: You,
  learn: Learn,
  guidelines: Guidelines,
  course: () => <LockedWeekSheet course={{ id: 'x', title: 'Course', coach: 'Sam', startsOn: null, weeks: [WEEK] }} week={WEEK} onClose={nothing} />,
  spaces: function Spaces() { return <SpaceTree sections={SECTIONS} onOpen={useOpenSpaceTarget()} />; },
  spacesDrawer: function SpacesDrawer() { return <SpaceTree sections={SECTIONS} onOpen={useOpenSpaceTarget(true)} />; },
};

type StateLike = { index: number; routes: { key: string; name: string; params?: object; state?: StateLike; routeNames?: string[] }[]; routeNames: string[] };
const ref = createNavigationContainerRef<ParamListBase>();
const root = () => ref.getRootState() as unknown as StateLike;
const tab = () => root().routes[root().index].name;
const stack = (name: string) => root().routes.find((r) => r.name === name)?.state?.routes.map((r) => r.name);
const front = () => ref.getCurrentRoute() as { key: string; name: string; params?: object };
const go = (to: string, params?: object) => act(async () => { ref.navigate(to, params); });
/** The page's own Back. */
const back = () => act(async () => { mockNavs.get(front().key)?.goBack(); });

/** The lock of a failed payment around the client's pages, wired as RootNavigator.tsx wires it (currentRouteName, subscribeToRouteChanges). */
const Lock = ({ children }: { children: React.ReactNode }) => (
  <DunningLockoutProvider
    enabled onMessageCoach={jest.fn()} onOpenDataExport={jest.fn()} onOpenDeleteAccount={jest.fn()} onOpenUpdateCard={jest.fn()} onSignOut={jest.fn()}
    getCurrentRouteName={() => (ref.isReady() ? ref.getCurrentRoute()?.name : undefined)}
    subscribeToRouteChanges={(listener: () => void) => ref.addListener('state', listener)}
  >{children}</DunningLockoutProvider>
);
async function start(props: object = {}, Around: React.ComponentType<{ children: React.ReactNode }> = React.Fragment as never) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}><NavigationContainer ref={ref}><Around><ClientNavigator {...props} /></Around></NavigationContainer></QueryClientProvider>);
}
beforeEach(() => {
  setFlags();
  for (const k of Object.keys(mockBody)) delete mockBody[k];
  for (const k of Object.keys(mockWhole)) delete mockWhole[k];
  mockNavs.clear();
  mockUnread = 0;
  mockPlans = [PLAN];
  queryClient.clear();
  useTutorialStore.setState({
    payload: { macros: {}, program: { id: 'p1', name: 'Considered Strength', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'k1', display_name: 'Sam' } },
    tutorial: { ...initialTutorialState(), status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((s: { id: string }) => s.id === 'plan'), gateIndex: 1 },
  });
});

const DETAIL = { assignmentId: 'a1' };
type Tap = [name: string, tab: string, from: string, page: string, draws: string, press: string, opens: string, more?: { params?: object; flags?: Record<string, boolean>; plans?: unknown[] }];
const TAPS: Tap[] = [
  ['Home, Weight', 'Home', 'HomeMain', 'HomeScreen', 'tiles', 'home-tile-weight', 'Progress'],
  ['Home, Fasting', 'Home', 'HomeMain', 'HomeScreen', 'tiles', 'home-tile-fasting', 'Fast'],
  ['Home, Start fast', 'Home', 'HomeMain', 'HomeScreen', 'tiles', 'home-tile-fasting-start', 'Fast'],
  ['Home, Ask Roman', 'Home', 'HomeMain', 'HomeScreen', 'roman', 'home-ask-roman', 'RomanChat'],
  ['Home, Roman with no coach', 'Home', 'HomeMain', 'HomeScreen', 'romanLocked', 'home-roman-locked', 'RomanChat'],
  ['Home, Roman in the top row (no Messages list)', 'Home', 'HomeMain', 'HomeScreen', 'top', 'home-roman-chat', 'RomanChat', { flags: { c3StyleB: false } }],
  ['the Messages list, Roman', 'Home', 'MessagesInbox', 'MessagesInboxScreen', 'inbox', 'inbox-roman', 'RomanChat'],
  ['the Messages list, your chats with Roman', 'Home', 'MessagesInbox', 'MessagesInboxScreen', 'inbox', 'inbox-privacy', 'RomanConversations'],
  ['Train, the plan card, next workout', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'planCard', 'plan-next-day', 'WorkoutAssignmentDetail', { params: DETAIL }],
  ['Train, the plan card, your workouts', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'planCard', 'plan-next-day', 'ClientWorkoutViewer', { plans: [] }],
  ['Train, Message Sam', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'trainMessage', 'train-message-coach', 'Messages'],
  ['Train, Tell Sam on a refused workout', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'refused', 'refused-card-tell', 'Messages'],
  ['Train, Message Sam on a locked week of a course', 'WorkoutTab', 'Course', 'CourseHomeScreen', 'course', 'locked-week-message', 'Messages', { flags: { learnCourses: true } }],
  ['Calendar, a planned workout', 'CalendarTab', 'CalendarHome', 'CalendarWeekScreen', 'week', 'week-workout-a1', 'WorkoutAssignmentDetail', { params: DETAIL }],
  ['Calendar, message the coach', 'CalendarTab', 'CalendarHome', 'CalendarWeekScreen', 'calendarMessage', 'calendar-message', 'Messages'],
  ['Calendar, message the coach from a session', 'CalendarTab', 'CalendarSession', 'CalendarSessionScreen', 'calendarMessage', 'calendar-message', 'Messages'],
  ['You, Message Sam', 'MoreTab', 'MoreIndex', 'YouScreen', 'you', 'you-message-coach', 'Messages'],
  ['You, Habits and check-in', 'MoreTab', 'MoreIndex', 'YouScreen', 'you', 'you-row-Habits', 'Habits'],
  ['You, Exercise library', 'MoreTab', 'MoreIndex', 'YouScreen', 'you', 'you-row-ExerciseLibrary', 'ExerciseLibrary'],
  ['Learn, Message Sam', 'MoreTab', 'Learn', 'LearnScreen', 'learn', 'learn-message', 'Messages', { flags: { learnHub: true } }],
  ['the coach guidelines, Message Sam', 'MoreTab', 'CoachGuidelines', 'LearnGuidelinesScreen', 'guidelines', 'guidelines-message', 'Messages', { flags: { learnHub: true } }],
  ['Community, the coach under Direct messages', 'CommunityTab', 'CommunityTab', 'CommunityHomeScreen', 'spaces', 'space-row-coach', 'Messages'],
  ['Community, the coach in the drawer of a space', 'CommunityTab', 'CommunitySpaceChat', 'CommunitySpaceChatScreen', 'spacesDrawer', 'space-row-coach', 'Messages'],
];
const ROOTS: Record<string, string> = { Home: 'HomeMain', WorkoutTab: 'WorkoutMain', CalendarTab: 'CalendarHome', MoreTab: 'MoreIndex', CommunityTab: 'CommunityTab' };

type View = Awaited<ReturnType<typeof render>>;
describe('LS: every row of You', () => {
  it.each([['You was never opened', false], ['Home and Train hold pages', true]])('D1 opens in You, and Back leads to You (%s)', async (_n, others) => {
    mockBody.YouScreen = parts.you;
    const view = await start();
    if (others) {
      await go('Home', { screen: 'Habits', params: { initialTab: 'checkin' }, initial: false });
      await go('WorkoutTab', { screen: 'ExerciseLibrary', initial: false });
      await go('WorkoutTab', { screen: 'ExerciseDetail', params: { idOrSlug: 'x' } });
    }
    await go('MoreTab');
    const before = [stack('Home'), stack('WorkoutTab')];
    const rows = (await view.findAllByTestId(/^you-row-/)).map((r) => r.props.testID as string);
    process.stderr.write(`LSROWS ${rows.join(' ')}\n`);
    expect(rows).toEqual(expect.arrayContaining(['you-row-Habits', 'you-row-ExerciseLibrary']));
    for (const id of rows) {
      const row = view.getByTestId(id);
      await act(async () => { fireEvent.press(row); fireEvent.press(row); });
      expect([id, tab(), stack('MoreTab')?.length, stack('MoreTab')?.[0]]).toEqual([id, 'MoreTab', 2, 'MoreIndex']);
      await back();
      expect([id, tab(), stack('MoreTab')]).toEqual([id, 'MoreTab', ['MoreIndex']]);
    }
    expect([stack('Home'), stack('WorkoutTab')]).toEqual(before);
  });
  it('D2 the library in You and in Train are apart; an exercise opened in You closes in You; a push over it leaves You as it is', async () => {
    mockBody.YouScreen = parts.you;
    const view = await start();
    await go('WorkoutTab', { screen: 'ExerciseLibrary', initial: false });
    await go('MoreTab');
    await fireEvent.press(await view.findByTestId('you-row-ExerciseLibrary'));
    await act(async () => { (mockNavs.get(front().key) as unknown as { navigate: (n: string, p: object) => void }).navigate('ExerciseDetail', { idOrSlug: 'x' }); });
    expect([tab(), stack('MoreTab')]).toEqual(['MoreTab', ['MoreIndex', 'ExerciseLibrary', 'ExerciseDetail']]);
    await go('Home', { screen: 'Habits', initial: false }); // as a check-in reminder does
    await go('MoreTab');
    expect(stack('MoreTab')).toEqual(['MoreIndex', 'ExerciseLibrary', 'ExerciseDetail']);
    await back(); await back();
    expect([tab(), stack('MoreTab'), stack('WorkoutTab'), stack('Home')]).toEqual(['MoreTab', ['MoreIndex'], ['WorkoutMain', 'ExerciseLibrary'], ['HomeMain', 'Habits']]);
  });
});

describe.each([['Home', 'MoreTab'], ['MoreTab', 'Home']])('LS: the Log weight sheet, Timeline of %s', (at, other) => {
  const sheets = (view: View) => view.queryAllByTestId('log-weight-close', { includeHiddenElements: true }).length;
  const open = async (under: boolean) => {
    mockWhole.ProgressScreen = real<{ default: React.ComponentType<object> }>('../../screens/client/ProgressScreen').default;
    mockWhole.TimelinePage = real<{ default: React.ComponentType<object> }>('../../screens/client/timeline/TimelinePage').default;
    const view = await start();
    if (under) await go(at, { screen: 'Progress', initial: false });
    await go(at, { screen: 'Timeline', initial: false });
    await fireEvent.press(await view.findByTestId('timeline-log-weight'));
    await waitFor(() => expect([tab(), front().name, sheets(view)]).toEqual([at, 'Progress', 1]));
    return view;
  };
  it.each([[true], [false]])('E1 Progress under it: %s. What stands under Progress after the tap, and the request is spent when Progress is left', async (under) => {
    const view = await open(under);
    expect(stack(at)).toEqual([ROOTS[at], 'Progress']);
    expect((front().params as { logWeightAt?: number }).logWeightAt).toEqual(expect.any(Number));
    await fireEvent.press(view.getByTestId('log-weight-close'));
    await go(other);
    const kept = root().routes.find((r) => r.name === at)?.state?.routes.at(-1)?.params as { logWeightAt?: number } | undefined;
    expect(kept?.logWeightAt).toBeUndefined();
    await go(other, { screen: 'Progress', initial: false });
    expect(sheets(view)).toBe(0);
    await go(at);
    expect(sheets(view)).toBe(0);
    await go(other); await go('WorkoutTab'); await go(at); await go(other);
    expect(sheets(view)).toBe(0);
  });
  it('E2 a page opened over Progress, and Back: no sheet', async () => {
    const view = await open(true);
    await fireEvent.press(view.getByTestId('log-weight-close'));
    await go(at, { screen: 'Report' });
    await go(other, { screen: 'Progress', initial: false });
    await go(at);
    await act(async () => { ref.goBack(); });
    expect([front().name, sheets(view)]).toEqual(['Progress', 0]);
  });
});
