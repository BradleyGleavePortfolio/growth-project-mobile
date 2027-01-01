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
const mockUser: { coach_id: string | null; [k: string]: unknown } = { id: 'c1', role: 'student', coach_id: 'k1', name: 'Jordan Lee', profile: {} };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../lib/userCache', () => ({ ...jest.requireActual('../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useServerCoachRefresh', () => ({ useServerCoachRefresh: () => {} }));
let mockUnread = 0;
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: mockUnread }), useCommunityMe: () => ({}), useCommunityCohorts: () => ({}), useCommunityWorkspace: () => ({}), communityKeys: {} }));
jest.mock('../../components/tour/TourHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/tutorial/TutorialTarget', () => ({ children }: { children: React.ReactNode }) => children);
/** The lock around the pages of a plan is left out, but for the case that is about it. */
let mockRealLock = false;
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (Page: React.ComponentType<object>, options?: object) => {
  let Locked: React.ComponentType<object> | undefined;
  return function MaybeLocked(props: object) {
    if (!mockRealLock) return <Page {...props} />;
    Locked ??= jest.requireActual('../../entitlements/withProtectedScreen').withProtectedScreen(Page, options) as React.ComponentType<object>;
    return <Locked {...props} />;
  };
} }));
const PLANNED = { entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn(), openPlans: jest.fn(), refreshEntitlement: jest.fn() };
let mockAccess: object = PLANNED;
jest.mock('../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => mockAccess }));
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
  useHabits: () => ({ data: [], refetch: jest.fn() }), useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
  // CHECKIN-KEPT-M: what the real check-in page needs; a message asks one question that names it.
  useLogHabit: () => ({}), useCreateHabit: () => ({}), useDeleteHabit: () => ({}), useSaveCheckIn: () => ({}), useTodayCheckIn: () => ({ data: null, refetch: jest.fn() }),
  useCheckInAsk: (message?: string) => ({ data: message ? { id: message, ask: [], own: [{ id: 'q', kind: 'words', text: `Asked by ${message}`, value: null }], date: null } : null, refetch: jest.fn() }),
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
const { FoodDayMenu } = require('../../screens/client/kitchen/KitchenMenu');
const { openFood } = require('../openFood');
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
const { opensOpenScreen } = require('../../components/ForegroundNotificationBanner') as typeof import('../../components/ForegroundNotificationBanner');
const { CalendarWeekPage } = real<{ CalendarWeekPage: React.ComponentType<Record<string, unknown>> }>('../../screens/client/calendar/CalendarWeekScreen');
const Inbox = real<{ default: React.ComponentType<Record<string, unknown>> }>('../../screens/client/MessagesInboxScreen').default;
const You = real<{ default: React.ComponentType }>('../../screens/client/YouScreen').default;
const Learn = real<{ default: React.ComponentType }>('../../screens/client/learn/LearnScreen').default;
const Guidelines = real<{ default: React.ComponentType }>('../../screens/client/learn/LearnGuidelinesScreen').default;
/* eslint-enable @typescript-eslint/no-var-requires */

// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
const PLAN = { id: 'a1', scheduled_for: `${getTodayString()}T12:00:00`, completed_at: null, skipped_at: null, snapshot: { plan_name: 'Full body A' }, workout_plan: { name: 'Full body A', exercises: [] } };
const DAY = { coaches: [{ coach_id: 'k1', name: 'Sam', timezone: null }], sessions: [], workouts: [PLAN], checkIns: [], loading: false, failed: false, refreshing: false, offline: false, hasData: true };
const WEEK = { id: 'w2', n: 2, title: 'Second week', note: '', open: false, opensOn: null, finishBy: null, lessons: [] };
const SECTIONS = [{ key: 'dms', title: 'Direct messages', rows: [{ key: 'coach', label: 'Sam', icon: 'chat', badge: 0, target: { kind: 'coach' } }] }];
const nothing = () => undefined;
const parts: Record<string, React.ComponentType> = {
  tiles: () => <HomeTiles day={{ ready: true, carbs: 0, simple: false, waterOz: 0 }} sleep={{ value: '7.3 h', small: 'asleep', sub: '', progress: null, source: 'checkin' }}
    checkIn={null} refreshing={false} noSource={false} />,
  roman: () => <HomeRomanLine />,
  top: () => <HomeHeaderActions />,
  topRings: () => <HomeHeaderActions layout="rings" />,
  inbox: function InboxPart() { return <Inbox navigation={React.useContext(NavigationContext)} />; },
  planCard: () => <PlanExplanationCard />,
  trainMessage: () => <TrainMessageCoach coachId="k1" />,
  refused: () => <RefusedWorkoutCard />,
  foodDay: function FoodDayPart() { return <FoodDayMenu navigation={React.useContext(NavigationContext)} profile={null} />; },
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
/** COACH-CHAT-BOX-M: the chat with the coach is the whole screen, as a space's chat is; every other page keeps the bar. */
const barShows = (view: Awaited<ReturnType<typeof render>>) => view.queryByLabelText('Train') !== null;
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
  [mockRealLock, mockAccess] = [false, PLANNED];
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
  ['Home, Roman in the top row (no Messages list)', 'Home', 'HomeMain', 'HomeScreen', 'top', 'home-roman-chat', 'RomanChat', { flags: { c3StyleB: false } }],
  ['the Messages list, Roman', 'Home', 'MessagesInbox', 'MessagesInboxScreen', 'inbox', 'inbox-roman', 'RomanChat'],
  ['the Messages list, your chats with Roman', 'Home', 'MessagesInbox', 'MessagesInboxScreen', 'inbox', 'inbox-privacy', 'RomanConversations'],
  ['Train, the plan card, next workout', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'planCard', 'plan-next-day', 'WorkoutAssignmentDetail', { params: DETAIL }],
  ['Train, the plan card, your workouts', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'planCard', 'plan-next-day', 'ClientWorkoutViewer', { plans: [] }],
  ['Train, Message Sam', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'trainMessage', 'train-message-coach', 'Messages'],
  ['Train, Tell Sam on a refused workout', 'WorkoutTab', 'WorkoutMain', 'WorkoutScreen', 'refused', 'refused-card-tell', 'Messages'],
  ['Train, Message Sam on a locked week of a course', 'WorkoutTab', 'Course', 'CourseHomeScreen', 'course', 'locked-week-message', 'Messages', { flags: { learnCourses: true } }],
  ['Food, Recipes', 'Log', 'FoodDay', 'LogScreen', 'foodDay', 'kitchen-row-Recipes', 'Recipes'],
  ['Food, Grocery list', 'Log', 'FoodDay', 'LogScreen', 'foodDay', 'kitchen-row-Grocery list', 'GroceryList'],
  ['Food, Prep guide', 'Log', 'FoodDay', 'LogScreen', 'foodDay', 'kitchen-row-Prep guide', 'PrepGuide'],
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
/** The first page of each tab that holds the chat; Food holds none. */
const ROOTS: Record<string, string> = { Home: 'HomeMain', WorkoutTab: 'WorkoutMain', CalendarTab: 'CalendarHome', MoreTab: 'MoreIndex', CommunityTab: 'CommunityTab' };

describe.each([['You was never opened', false], ['You holds another page', true]])('the page opens in the tab the client is in (%s)', (_you, youOpen) => {
  it.each(TAPS)('%s: the bar stays (away in a chat and on the page before a workout), Back leads to where the tap was, and two fast taps open one page', async (_name, from, page, module, draws, press, opens, more = {}) => {
    setFlags(more.flags);
    if (more.plans) mockPlans = more.plans;
    mockBody[module] = parts[draws];
    const view = await start();
    if (youOpen) await go('MoreTab', { screen: 'Membership', initial: false });
    await go(from, page === ROOTS[from] || page === 'FoodDay' ? undefined : { screen: page, initial: false });
    if (page === ROOTS[from] && from === 'MoreTab' && youOpen) await go('MoreTab', { screen: 'MoreIndex', pop: true });
    const before = stack(from) as string[];
    const others = root().routes.filter((r) => r.name !== from).map((r) => [r.name, stack(r.name)]);
    expect([tab(), front().name]).toEqual([from, page]);

    const target = await view.findByTestId(press);
    await act(async () => { fireEvent.press(target); fireEvent.press(target); });
    await waitFor(() => expect([tab(), front().name]).toEqual([from, opens]));
    expect(stack(from)).toEqual([...before, opens]);
    if (more.params) expect(front().params).toEqual(more.params);
    expect(barShows(view)).toBe(!['Messages', 'WorkoutAssignmentDetail'].includes(opens));
    expect(root().routes.filter((r) => r.name !== from).map((r) => [r.name, stack(r.name)])).toEqual(others); // no other tab moved

    await back();
    expect([tab(), front().name, barShows(view)]).toEqual([from, page, page !== 'CommunitySpaceChat']);
    expect(stack(from)).toEqual(before);
  });
});

/** YOU-HEADINGS: a row may leave You only if its page is still found elsewhere, and that is tapped here, not read. */
describe('what has no row on You any more, and what has to keep one', () => {
  afterEach(() => { mockUser.coach_id = 'k1'; });

  it.each<[string, string | null, string, string, string]>([
    ['with a coach, Ask Roman on Home', 'k1', 'roman', 'home-ask-roman', 'RomanChat'],
    ['with no coach, Roman locked on Home', null, 'topRings', 'home-roman-locked-header', 'MessagesInbox'],
  ])('Roman, %s: You has no row, and one tap on Home leads to him', async (_who, coach, draws, press, opens) => {
    mockUser.coach_id = coach;
    mockBody.YouScreen = parts.you;
    mockBody.HomeScreen = parts[draws];
    mockBody.MessagesInboxScreen = parts.inbox;
    const view = await start();
    await go('MoreTab');
    await view.findByTestId('you-row-Community');
    expect(view.queryByTestId('you-row-RomanChat')).toBeNull();
    await fireEvent.press(view.getByLabelText('Home'));
    await fireEvent.press(await view.findByTestId(press));
    await waitFor(() => expect([tab(), front().name]).toEqual(['Home', opens]));
    expect(view.queryByTestId('inbox-roman-lock-title') !== null).toBe(coach === null); // the list says what Roman opens with
  });

  it("Community: its row opens the team's wins, which the Community tab does not hold, so the row stays", async () => {
    mockBody.YouScreen = parts.you;
    const view = await start();
    await fireEvent.press(view.getByLabelText('Community'));
    await waitFor(() => expect(tab()).toBe('CommunityTab'));
    expect(view.getByTestId('page-CommunityHomeScreen')).toBeTruthy();
    expect(root().routes[root().index].state?.routeNames).not.toContain('Community');
    await fireEvent.press(view.getByLabelText('You'));
    await fireEvent.press(await view.findByTestId('you-row-Community'));
    await waitFor(() => expect([tab(), front().name]).toEqual(['MoreTab', 'Community']));
    expect(view.getByTestId('page-CommunityScreen')).toBeTruthy();
  });
});

it.each([['Home', 'Progress'], ['WorkoutTab', 'YourWeeks'], ['CalendarTab', 'Habits'], ['CommunityTab', 'Habits'], ['MoreTab', 'Habits'],
  ...['Recipes', 'RecipeDetail', 'PrepGuide', 'Kitchen', 'GroceryList', 'PlanMeal', 'FoodWeek', 'ClientDailyMealPlan'].map((page) => ['Log', page])])(
  'a second tap on the button of %s, with %s open in it, leads to its first page', async (from, page) => {
    const view = await start();
    await go(from, { screen: page, params: DETAIL, initial: false });
    expect(front().name).toBe(page);
    const label = { Home: 'Home', WorkoutTab: 'Train', CalendarTab: 'Calendar', CommunityTab: 'Community', MoreTab: 'You', Log: 'Log food' }[from] as string;
    await fireEvent.press(view.getByLabelText(label));
    await waitFor(() => expect([tab(), front().name]).toEqual([from, ROOTS[from] ?? 'FoodDay']));
  });

type Host = { type?: unknown; parent: Host | null; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
type View = Awaited<ReturnType<typeof render>>;
/** What the native stack hands the phone for the bar of a page (coachForestBars.test.tsx). */
function bar(view: View, key = front().key): Record<string, unknown> {
  const page = (view.root as unknown as Host).queryAll((n) => n.props?.screenId === key);
  expect(page).toHaveLength(1);
  return page[0].queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
}
/** Everything about the bar but the button's own functions. */
const plain = (props: Record<string, unknown>) => JSON.parse(JSON.stringify(props, (k, v) => (typeof v === 'function' || k === 'children' ? undefined : v))) as object;

describe('a shared page is the same page in every tab that holds it', () => {
  const SHARED: [tab: string, pages: string[]][] = [
    ['Home', ['WorkoutAssignmentDetail', 'Progress', 'Timeline', 'Report', 'Fast', 'RomanChat', 'RomanConversations', 'RomanConversation', 'ContactView', 'Habits']],
    ['WorkoutTab', ['WorkoutAssignmentDetail', 'ClientWorkoutViewer', 'YourWeeks', 'Messages', 'ContactView', 'ExerciseLibrary', 'ExerciseDetail', 'Habits']],
    ['CalendarTab', ['WorkoutAssignmentDetail', 'Messages', 'ContactView', 'Habits']],
    ['CommunityTab', ['Messages', 'ContactView', 'Habits']],
    ['Log', ['PlanMeal', 'FoodWeek', 'ClientDailyMealPlan']],
  ];
  it.each(SHARED)('%s holds them with the bar, the words and the props they have in You', async (holder, pages) => {
    const view = await start();
    const seen = async (at: string, page: string) => {
      await go(at, { screen: page, params: {}, initial: false });
      expect([tab(), front().name]).toEqual([at, page]);
      const drawn = view.getAllByTestId(/^page-/).pop() as unknown as { props: { children: string } };
      const { hidden, ...rest } = bar(view);
      const look = [drawn.props.children, hidden, hidden ? null : plain(rest)];
      await back();
      return look;
    };
    for (const page of pages) expect([page, await seen(holder, page)]).toEqual([page, await seen('MoreTab', page)]);
  });

  it('with its switch off Roman is in no tab, and the chats kept with Roman stay; the share page comes only without the sheet', async () => {
    const names = (at: string) => (root().routes.find((r) => r.name === at)?.state as unknown as { routeNames: string[] }).routeNames;
    setFlags({ romanChat: false, shareSheetV2: false });
    const off = await start();
    await go('MoreTab');
    for (const at of ['Home', 'MoreTab']) {
      expect(names(at)).not.toContain('RomanChat');
      expect(names(at)).toEqual(expect.arrayContaining(['RomanConversations', 'RomanConversation', 'ShareCard']));
    }
    await off.unmount();
    setFlags();
    await start();
    await go('MoreTab');
    for (const at of ['Home', 'MoreTab']) {
      expect(names(at)).toContain('RomanChat');
      expect(names(at)).not.toContain('ShareCard');
    }
  });

  it.each([
    ['weigh-in', 'Progress over Home', 'Home', 'Progress', 'page-ProgressScreen', 'logged_first_weight'],
    ['weigh-in', 'Body weight over Home', 'Home', 'WearableMetricDetail', 'page-MetricDetailScreen', 'logged_first_weight'],
    ['weigh-in', 'Body weight over You', 'MoreTab', 'WearableMetricDetail', 'page-MetricDetailScreen', 'logged_first_weight'],
    ['check-in', 'Habits over Home', 'Home', 'Habits', 'page-HabitsScreen', 'first_checkin'],
    ['check-in', 'Habits over You', 'MoreTab', 'Habits', 'page-HabitsScreen', 'first_checkin'],
  ])('a first %s saved in %s is told once, and not once the page is left', async (_what, _where, at, page, label, told) => {
    const onDay1Saved = jest.fn();
    const view = await start({ onDay1Saved });
    await go(at, { screen: page, initial: false });
    const save = view.getByTestId(label).props.onPress;
    await act(async () => save());
    expect(onDay1Saved.mock.calls).toEqual([[told]]);
    await go('WorkoutTab');
    await act(async () => save());
    expect(onDay1Saved).toHaveBeenCalledTimes(1);
  });

  it('Progress, left open in You, begins anew once Progress was used over Home; so does no page that was used in one tab alone', async () => {
    let opened = 0;
    mockBody.ProgressScreen = function Counted() { React.useEffect(() => { opened += 1; }, []); return null; };
    await start();
    await go('MoreTab', { screen: 'Progress', initial: false });
    await go('WorkoutTab');
    await go('MoreTab');
    expect(opened).toBe(1);
    await go('Home', { screen: 'Progress' });
    expect(opened).toBe(2);
    await go('MoreTab');
    expect([front().name, opened]).toEqual(['Progress', 3]);
    await go('WorkoutTab');
    await go('MoreTab');
    expect(opened).toBe(3);
  });
});

// BACK-TO-ORIGIN-M-2: Log weight on an empty Timeline asks Progress to open its sheet, and that request is used once.
describe.each([['Home', 'MoreTab'], ['MoreTab', 'Home']])('Log weight on the empty Timeline of %s', (at, other) => {
  const sheets = (view: View) => view.queryAllByTestId('log-weight-close', { includeHiddenElements: true }).length;
  const timeline = async () => {
    mockWhole.ProgressScreen = real<{ default: React.ComponentType<object> }>('../../screens/client/ProgressScreen').default;
    mockWhole.TimelinePage = real<{ default: React.ComponentType<object> }>('../../screens/client/timeline/TimelinePage').default;
    const view = await start();
    await go(at, { screen: 'Progress', initial: false });
    await go(at, { screen: 'Timeline' });
    return view;
  };
  const logWeight = async (view: View) => {
    await fireEvent.press(await view.findByTestId('timeline-log-weight'));
    await waitFor(() => expect([tab(), front().name, sheets(view)]).toEqual([at, 'Progress', 1]));
  };

  it('opens the sheet, and once closed it does not come back by itself, whatever tab was in front', async () => {
    const view = await timeline();
    await logWeight(view);
    await fireEvent.press(view.getByTestId('log-weight-close'));
    expect(sheets(view)).toBe(0);
    await go('WorkoutTab');
    await go(at);
    expect([front().name, sheets(view)]).toEqual(['Progress', 0]);
    await go(other, { screen: 'Progress', initial: false });
    expect(sheets(view)).toBe(0);
    await go(at);
    expect([tab(), front().name, sheets(view)]).toEqual([at, 'Progress', 0]);
  });

  it('opens it again at the next tap, also when the Progress of the other tab was in front meanwhile', async () => {
    const view = await timeline();
    await logWeight(view);
    await fireEvent.press(view.getByTestId('log-weight-close'));
    await go(at, { screen: 'Timeline' });
    await go(other, { screen: 'Progress', initial: false });
    await go(at);
    expect([front().name, sheets(view)]).toEqual(['Timeline', 0]);
    await logWeight(view);
  });
});

// BLOCK-MY-COACH-M: the coach's name at the top of the chat is the one way to Block on the client's side.
describe('the name in the chat opens the page with Block over the chat, and Back leads to where the client was', () => {
  const Chat = real<{ default: React.ComponentType }>('../../screens/client/MessagesScreen').default;
  const Contact = real<{ default: React.ComponentType }>('../../screens/messaging/ContactView').default;
  beforeEach(() => {
    mockBody.MessagesScreen = Chat;
    mockBody.ContactView = Contact;
    mockBody.MessagesInboxScreen = parts.inbox;
    jest.spyOn(jest.requireMock('../../services/api').messagesApi, 'list').mockResolvedValue({ data: [], headers: {} });
  });
  afterEach(() => jest.restoreAllMocks());
  const through = async (view: View, at: string, below: string[]) => {
    await waitFor(() => expect([tab(), front().name, barShows(view)]).toEqual([at, 'Messages', false]));
    await fireEvent.press(await view.findByLabelText('View Sam Rivera contact details'));
    expect(front()).toMatchObject({ name: 'ContactView', params: { contactId: 'k1', displayName: 'Sam Rivera', role: 'coach' } });
    expect([tab(), stack(at)]).toEqual([at, [...below, 'Messages', 'ContactView']]);
    expect([!!view.getByLabelText('Block user'), barShows(view)]).toEqual([true, true]);
    await back();
    expect([tab(), stack(at), barShows(view)]).toEqual([at, [...below, 'Messages'], false]);
    await fireEvent.press(view.getByLabelText('Go back')); // the arrow on the chat's own bar
    expect([tab(), stack(at), barShows(view)]).toEqual([at, below, true]);
  };

  it.each(Object.entries(ROOTS))('in %s, over %s', async (at, first) => {
    const view = await start();
    await go(at, { screen: 'Messages', initial: false });
    await through(view, at, [first]);
  });

  it('from the Messages list', async () => {
    const view = await start();
    await go('Home', { screen: 'MessagesInbox', initial: false });
    await fireEvent.press(await view.findByTestId('inbox-coach'));
    await through(view, 'Home', ['HomeMain', 'MessagesInbox']);
  });

  it('from a push, while Train was in front', async () => {
    /* eslint-disable-next-line @typescript-eslint/no-var-requires */
    const push = require('../../services/pushTapRouter') as typeof import('../../services/pushTapRouter');
    const view = await start();
    push.attachPushNavigator(ref as never);
    push.setPushSession({ kind: 'app', userId: 'c1', role: 'student' });
    await go('WorkoutTab');
    await act(async () => { push.routePushTap('Messages', undefined, 'push-3'); });
    await through(view, 'Home', ['HomeMain']);
    push.__resetPushTapRouterForTests();
  });

  it.each(Object.keys(ROOTS).slice(1))('COACH-CHAT-BOX-M: the first page of %s, with nothing under it to go back to: the bar stays', async (at) => {
    const view = await start();
    await go(at, { screen: 'Messages' });
    expect([tab(), stack(at), barShows(view)]).toEqual([at, ['Messages'], true]);
    await fireEvent.press(view.getByLabelText('Home'));
    expect([tab(), barShows(view)]).toEqual(['Home', true]);
  });

  it('COACH-CHAT-BOX-M: Home is always there, so the chat that opens in it with no word about what lies under it has Home there', async () => {
    const view = await start();
    await go('Home', { screen: 'Messages' }); // the crisis card, Membership, a link of the lock
    expect([stack('Home'), barShows(view)]).toEqual([['HomeMain', 'Messages'], false]);
    await fireEvent.press(await view.findByLabelText('Go back'));
    expect([front().name, barShows(view)]).toEqual(['HomeMain', true]);
  });

  // BLOCK-MY-COACH-M-2: the chat stays open for a client whose payment failed, so the page with Block does too.
  describe('a client whose payment failed', () => {
    const locked = async (at: string) => {
      const view = await start({}, Lock);
      await act(async () => { dunningLockoutStore.reportLocked({ requestId: 'req-1', generation: dunningLockoutStore.currentGeneration() }); });
      const covered = () => view.queryByTestId('dunning-lockout-overlay') !== null;
      expect([front().name, covered()]).toEqual(['HomeMain', true]);
      await go(at, { screen: 'Messages', initial: false });
      await fireEvent.press(await view.findByLabelText('View Sam Rivera contact details'));
      expect(front().name).toBe('ContactView');
      return { view, covered };
    };

    it.each(Object.entries(ROOTS))('in %s the page with Block is not covered, nor the chat on the way back; what lies under them is as before (%s)', async (at, first) => {
      const { view, covered } = await locked(at);
      expect(covered()).toBe(false);
      expect(view.getByLabelText('Block user')).toBeTruthy();
      await back();
      expect([front().name, covered()]).toEqual(['Messages', false]);
      await back();
      expect([front().name, covered()]).toEqual([first, at !== 'WorkoutTab']); // Train is open for the client's own logging
    });

    it('"Unblock in Settings" on the closed line leads to Blocked users, which is not covered; You under it is', async () => {
      const { view, covered } = await locked('Home');
      await back();
      await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: 'k1', displayName: 'Sam Rivera', blockedAt: 'x' }] }); });
      await fireEvent.press(await view.findByRole('link', { name: 'You blocked them. Unblock in Settings' }));
      expect([tab(), front().name, covered()]).toEqual(['MoreTab', 'BlockedUsers', false]);
      await back();
      expect([front().name, covered()]).toEqual(['MoreIndex', true]);
    });

    it('while the server still refuses the block, the page says it did not happen', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { view, covered } = await locked('Home');
      jest.mocked(jest.requireMock('../../services/api').default.post).mockRejectedValueOnce(
        Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 403, data: { code: 'LOCKED_DUNNING' } } }));
      await fireEvent.press(view.getByLabelText('Block user'));
      await act(async () => { alert.mock.calls.pop()![2]!.find((b) => b.text === 'Block')!.onPress!(); });
      expect(alert.mock.calls.pop()![0]).toBe('Could not block');
      expect([front().name, covered(), useBlockedUsersStore.getState().isBlocked('k1')]).toEqual(['ContactView', false, false]);
      expect(view.getByLabelText('Block user')).toBeTruthy();
      await back();
      expect(await view.findByLabelText('Message text')).toBeTruthy();
    });
  });
});

// CHECKIN-BUTTON-M: a message of the coach that asks for a check-in, in every tab that holds the chat.
describe('Check in, under a message of the coach, opens the form over the chat, and Back leads to the chat', () => {
  const Chat = real<{ default: React.ComponentType }>('../../screens/client/MessagesScreen').default;
  const ASK = { initialTab: 'checkin', ask: 'm1' };
  beforeEach(() => {
    mockBody.MessagesScreen = Chat;
    mockWhole.HabitsScreen = ({ initialTab }: { initialTab?: string }) => <Text testID="form">{initialTab ?? 'the list'}</Text>;
    jest.spyOn(jest.requireMock('../../services/api').messagesApi, 'list').mockResolvedValue({
      data: [{ id: 'm1', sender_id: 'k1', body: 'How did this week go?', created_at: new Date().toISOString(), card: { card_type: 'check_in', ref_id: 'piece-1', snapshot: { title: 'Check-in', note: null } } }], headers: {},
    });
  });
  afterEach(() => jest.restoreAllMocks());
  const there = () => root().routes.map((r) => [r.name, stack(r.name)]);

  it.each(Object.entries(ROOTS))('21: in %s, over %s: no tab moves, two fast taps open one form, and it opens again after Back', async (at, first) => {
    const view = await start();
    await go(at, { screen: 'Messages', initial: false });
    const before = there();
    for (let turn = 0; turn < 2; turn += 1) {
      const button = await view.findByRole('button', { name: 'Check in' });
      await act(async () => { fireEvent.press(button); fireEvent.press(button); });
      await waitFor(() => expect([tab(), stack(at)]).toEqual([at, [first, 'Messages', 'Habits']]));
      expect(front().params).toEqual(ASK);
      expect(view.getByTestId('form').props.children).toBe('checkin');
      await back();
      expect([tab(), front().name, there()]).toEqual([at, 'Messages', before]); // no other tab moved
    }
    await back();
    expect([tab(), stack(at)]).toEqual([at, [first]]);
  });

  it('21: with the list of habits open under the chat the form is a page of its own, and Back still leads to the chat', async () => {
    const view = await start();
    await go('Home', { screen: 'Habits', initial: false });
    expect(view.getByTestId('form').props.children).toBe('the list');
    await go('Home', { screen: 'Messages' });
    await fireEvent.press(await view.findByRole('button', { name: 'Check in' }));
    expect([stack('Home'), front().params]).toEqual([['HomeMain', 'Habits', 'Messages', 'Habits'], ASK]);
    await back();
    expect(stack('Home')).toEqual(['HomeMain', 'Habits', 'Messages']);
  });

  it.each(Object.entries(ROOTS))('21: a client whose payment failed can still check in from the chat in %s (over %s)', async (at) => {
    const view = await start({}, Lock);
    await act(async () => { dunningLockoutStore.reportLocked({ requestId: 'req-1', generation: dunningLockoutStore.currentGeneration() }); });
    await go(at, { screen: 'Messages', initial: false });
    await fireEvent.press(await view.findByRole('button', { name: 'Check in' }));
    expect([front().name, view.queryByTestId('dunning-lockout-overlay')]).toEqual(['Habits', null]);
  });

  it('21: a client without a plan can still check in from the chat in Community, with the real lock around the pages', async () => {
    [mockRealLock, mockAccess] = [true, { ...PLANNED, entitlementActive: false, confirmedActive: false, status: 'inactive' }];
    const view = await start();
    await go('CommunityTab', { screen: 'Messages', initial: false });
    await fireEvent.press(await view.findByRole('button', { name: 'Check in' }));
    expect([front().name, view.queryByTestId('form')?.props.children]).toEqual(['Habits', 'checkin']);
  });
});

// CHECKIN-KEPT-M: the real page, which reads the message's id, in the real navigators.
describe('10: the check-in page gets the message it was opened for', () => {
  const Habits = real<{ default: React.ComponentType<object> }>('../../screens/client/HabitsScreen').default;
  beforeEach(() => { mockWhole.HabitsScreen = Habits; });
  const form = (ask?: string) => ({ screen: 'Habits', params: { initialTab: 'checkin', ...(ask && { ask }) }, initial: false });

  it.each(Object.keys(ROOTS))('10: in %s it asks what that message asks, and a second message is a page of its own', async (at) => {
    const view = await start();
    await go(at, form('m1'));
    await fireEvent.changeText(await view.findByLabelText('Asked by m1'), 'For the first');
    await go('Habits', form('m2').params); // as the chat of this tab opens it
    expect(view.getByLabelText('Asked by m2').props.value).toBe('');
    expect(view.queryByLabelText('Asked by m1')).toBeNull();
  });

  const openLink = async () => {
    /* eslint-disable-next-line @typescript-eslint/no-var-requires */
    const { resolveAppLink } = require('../incomingLinks') as typeof import('../incomingLinks');
    const link = resolveAppLink('checkin/today', 'student') as { root: string; screen: string; params: object };
    await go(link.root, { screen: link.screen, params: link.params, initial: false });
  };

  it('10: the link to the check-in of today, over the form in Home, keeps the form and what was typed', async () => {
    const view = await start();
    await go('Home', form('m1'));
    await fireEvent.changeText(await view.findByLabelText('Asked by m1'), 'Still here');
    await openLink();
    expect([stack('Home'), front().params]).toEqual([['HomeMain', 'Habits'], { initialTab: 'checkin' }]); // the link names no message
    expect(view.getByLabelText('Asked by m1').props.value).toBe('Still here');
  });

  // The side that is open, the list or the form, stands in the route: what opens the form knows which one is there.
  const missed = () => opensOpenScreen(ref as never, { actionScreen: null, actionParams: {}, deepLink: 'tgp://checkin/today' } as never);
  const side = (view: Awaited<ReturnType<typeof start>>) => (view.queryByTestId('checkin-save') ? 'form' : 'list');
  const turn = async (view: Awaited<ReturnType<typeof start>>, to: 'habits' | 'checkin') => fireEvent.press(view.getByTestId(`habits-tab-${to}`));
  const line = (view: Awaited<ReturnType<typeof start>>) => view.getByLabelText('Check-in notes').props.value as string;

  it.each([['opened as the list and turned to the form by hand', undefined, true], ['opened as the form', { initialTab: 'checkin' }, false]])('the link to the check-in of today keeps a typed line: %s', async (_name, params, byHand) => {
    const view = await start();
    await go('Home', { screen: 'Habits', params, initial: false });
    if (byHand) await turn(view, 'checkin');
    await fireEvent.changeText(await view.findByLabelText('Check-in notes'), 'Knee sore');
    expect(missed()).toBe(true); // a push that leads to the form shows nothing over the form
    await openLink();
    expect([stack('Home'), side(view), line(view)]).toEqual([['HomeMain', 'Habits'], 'form', 'Knee sore']);
  });

  it('the link opens the form where the client had turned to the list by hand, with what was typed', async () => {
    const view = await start();
    await go('Home', { screen: 'Habits', params: { initialTab: 'checkin' }, initial: false });
    await fireEvent.changeText(await view.findByLabelText('Check-in notes'), 'Knee sore');
    await turn(view, 'habits');
    expect([side(view), missed()]).toEqual(['list', false]); // so the push is shown
    await openLink();
    expect([stack('Home'), side(view), line(view)]).toEqual([['HomeMain', 'Habits'], 'form', 'Knee sore']);
  });

  const calendar = async (view: Awaited<ReturnType<typeof start>>) => { await go('CalendarTab'); await fireEvent.press(await view.findByTestId('week-checkin-open')); };
  it.each([['the link tgp://checkin/today', openLink], ['the calendar', calendar]])('fix 2: %s over the form of a message keeps it only while something typed is not saved, and else opens the page of today', async (_name, way) => {
    mockBody.CalendarWeekScreen = parts.week;
    const view = await start();
    const now = () => [tab(), stack('Home'), side(view), view.queryByLabelText('Asked by m1')?.props.value];
    await go('Home', form('m1'));
    await fireEvent.changeText(await view.findByLabelText('Asked by m1'), 'Still here');
    await way(view);
    expect(now()).toEqual(['Home', ['HomeMain', 'Habits'], 'form', 'Still here']);
    await fireEvent.changeText(view.getByLabelText('Asked by m1'), '');
    for (const to of ['habits', 'checkin'] as const) await turn(view, to); // the two tabs of the page are no way in
    expect(now()).toEqual(['Home', ['HomeMain', 'Habits'], 'form', '']);
    await way(view); // the route names no message any more, and the way in is seen all the same
    expect(now()).toEqual(['Home', ['HomeMain', 'Habits'], 'form', undefined]);
  });

  it.each(Object.keys(ROOTS))('fix 2: in %s each way in that names no message is seen, also the second one', async (at) => {
    const view = await start();
    await go(at, form('m1'));
    for (const [typed, stays] of [['Still here', true], ['', false]] as const) {
      await fireEvent.changeText(await view.findByLabelText('Asked by m1'), typed);
      await go('Habits', form().params);
      expect([tab(), side(view), view.queryByLabelText('Asked by m1') !== null]).toEqual([at, 'form', stays]);
    }
  });

  it.each(Object.keys(ROOTS))('in %s the two tabs turn the page, and the route says which side is open', async (at) => {
    const view = await start();
    await go(at, form('m1'));
    await fireEvent.changeText(await view.findByLabelText('Asked by m1'), 'Still here');
    await turn(view, 'habits');
    expect([side(view), front().params]).toEqual(['list', { initialTab: 'habits', ask: 'm1' }]);
    await turn(view, 'checkin');
    expect([side(view), front().params]).toEqual(['form', { initialTab: 'checkin', ask: 'm1' }]);
    expect(view.getByLabelText('Asked by m1').props.value).toBe('Still here');
  });
});

describe('ways from outside land as before', () => {
  it('a push that opens Timeline over Progress in You leaves the Progress of Home where it is', async () => {
    /* eslint-disable-next-line @typescript-eslint/no-var-requires */
    const push = require('../../services/pushTapRouter') as typeof import('../../services/pushTapRouter');
    await start();
    push.attachPushNavigator(ref as never);
    push.setPushSession({ kind: 'app', userId: 'c1', role: 'student' });
    await go('Home', { screen: 'Progress' });
    await act(async () => { push.routePushTap('Timeline', undefined, 'push-1'); });
    expect([tab(), stack('MoreTab'), stack('Home')]).toEqual(['MoreTab', ['MoreIndex', 'Progress', 'Timeline'], ['HomeMain', 'Progress']]);
    await go('WorkoutTab', { screen: 'Messages', initial: false });
    await act(async () => { push.routePushTap('Messages', undefined, 'push-2'); });
    expect([tab(), stack('Home'), stack('WorkoutTab')]).toEqual(['Home', ['HomeMain', 'Progress', 'Messages'], ['WorkoutMain', 'Messages']]);
    push.__resetPushTapRouterForTests();
  });

  it('with the calendar switched off the other tabs hold their pages', async () => {
    setFlags({ clientCalendar: false });
    await start();
    expect(root().routes.map((r) => r.name)).toEqual(['Home', 'WorkoutTab', 'Log', 'MoreTab', 'CommunityTab']);
    await go('WorkoutTab', { screen: 'WorkoutAssignmentDetail', params: DETAIL, initial: false });
    expect([tab(), stack('WorkoutTab')]).toEqual(['WorkoutTab', ['WorkoutMain', 'WorkoutAssignmentDetail']]);
  });
});

describe("the word beside an iPhone's Back arrow", () => {
  /** react-native-screens: the page's own backTitle, else the title handed over by the page below, else the phone's "Back". */
  const word = (page: Record<string, unknown>, below: Record<string, unknown>) => page.backTitle || below.title || 'Back';
  const EVERY = { learnHub: true, learnCourses: true, bloodwork: true, clientPathCopilot: true, privateCommunityHub: true, communityClassroom: true, communityVoiceNotes: true, shareSheetV2: false };

  it.each([
    ['WorkoutTab', 'ExerciseLibrary', 'Train'],
    ['MoreTab', 'ExerciseLibrary', 'You'],
    ['MoreTab', 'Habits', 'Back'],
    ['CalendarTab', 'CalendarBook', 'Calendar'],
    ['CalendarTab', 'CalendarSession', 'Calendar'],
    ['Home', 'Progress', 'Back'],
    ['MoreTab', 'Progress', 'Back'],
  ])('%s, %s over the first page says "%s"', async (at, page, said) => {
    const view = await start();
    await go(at, { screen: page, params: {}, initial: false });
    const [below] = (root().routes.find((r) => r.name === at)?.state as StateLike).routes;
    expect(bar(view).hidden).toBe(false);
    expect(word(bar(view), bar(view, below.key))).toBe(said);
  });

  it.each(Object.keys(ROOTS))('no page of %s hands the page over it the name of a route', async (at) => {
    setFlags(EVERY);
    const view = await start();
    await go(at);
    const { routeNames } = root().routes.find((r) => r.name === at)?.state as unknown as { routeNames: string[] };
    const bars: Record<string, unknown>[] = [];
    const titles: [string, Record<string, unknown>][] = [];
    for (const name of routeNames) {
      await act(async () => ref.dispatch(StackActions.push(name, {})));
      titles.push([name, bar(view)]);
      if (!bar(view).hidden) bars.push(bar(view));
      await act(async () => ref.dispatch(StackActions.pop()));
    }
    const wrong = titles.filter(([, below]) => bars.some((page) => routeNames.includes(String(word(page, below))))).map(([name]) => name);
    expect(wrong).toEqual([]);
    // Holding the arrow lists the titles below it: none is a route's name there either.
    if (bars.length) expect(titles.filter(([, { title }]) => routeNames.includes(String(title))).map(([name]) => name)).toEqual([]);
  });
});

describe('the count on the Community tab where the phone puts it', () => {
  beforeAll(buildPhoneLayout, 120_000);
  afterAll(removePhoneLayout);
  /** The count has no font of its own, so the phone's stands for it; Inter SemiBold's letters are as wide within a hair (hmtx, 2048 to the em). */
  const ADVANCE = { 1: 942 / 2048, 4: 1364 / 2048, 8: 1311 / 2048, 9: 1310 / 2048, '+': 1378 / 2048 };
  // The count has no cap of its own: 1.3 is the cap of the word under the icon, 3.1 the phone's largest text.
  it.each(['1', '48', '99+'].flatMap((words) => [1, 1.3, 3.1].map((size) => [words, size] as const)))('"%s" at %d times the normal text size is whole, and the icon stands still', async (words, size) => {
    mockUnread = words === '99+' ? 150 : Number(words);
    const view = await start();
    const round = view.getAllByTestId('community-tab-badge')[0] as unknown as Host;
    const wrap = round.parent as Host;
    const frames = phoneLayout(wrap as unknown as Part, size, ADVANCE);
    const at = (part: unknown) => frames.get(part) as Frame;
    const count = at(within(round as never).getByText(words));
    expect(count.width).toBeGreaterThanOrEqual(count.needs as number);
    expect([at(wrap).width, at(wrap).height]).toEqual([28, 28]);
    expect(at(within(wrap as never).getByTestId('chatbubbles-outline'))).toMatchObject({ x: 2, y: 2, width: 24, height: 24 });
    expect(at(round).x + at(round).width).toBeCloseTo(34, 3); // 6 pt past the box, over its top right corner
    expect(at(round).y).toBe(-4);
  });
});

// RECIPES-FOOD-M (owner #CABO-E34): "The recipes should be under food, not yet another crammed overflow item inside the general You bucket".
// GROCERY-FOOD-M (owner #CABO-E38): "may it move from You into the Food menu - yes".
describe('Recipes, a recipe, the Grocery list, the Prep guide and the Kitchen are pages of Food', () => {
  const MOVED = [['Recipes', undefined], ['RecipeDetail', { recipeId: 'r1' }], ['GroceryList', undefined], ['PrepGuide', undefined], ['Kitchen', undefined]] as const;
  /** The Food day counts how often it began: what stands on it, the day and what was typed, is kept as long as it does not begin again. */
  let began = 0;
  beforeEach(() => {
    began = 0;
    mockBody.LogScreen = function Counted() { React.useEffect(() => { began += 1; }, []); return <parts.foodDay />; };
  });

  it('Recipes, a recipe, its grocery list and all the way back: Food stays lit, and the Food day is the one that was left', async () => {
    const view = await start();
    await go('Log');
    await fireEvent.press(await view.findByTestId('kitchen-row-Recipes'));
    for (const [page, params] of [['RecipeDetail', { recipeId: 'r1' }], ['GroceryList', undefined]] as const) {
      await act(async () => { (mockNavs.get(front().key) as unknown as { navigate: (to: string, p?: object) => void }).navigate(page, params); });
      expect([tab(), front().name]).toEqual(['Log', page]);
    }
    expect(stack('Log')).toEqual(['FoodDay', 'Recipes', 'RecipeDetail', 'GroceryList']);
    expect(view.getByLabelText('Log food').props.accessibilityState).toMatchObject({ selected: true });
    for (const page of ['RecipeDetail', 'Recipes', 'FoodDay']) { await back(); expect([tab(), front().name]).toEqual(['Log', page]); }
    expect([began, stack('MoreTab')]).toEqual([1, undefined]);
  });

  it.each([...MOVED])('what still names You with %s opens it in Food over the Food day, and You is as it was', async (screen, params) => {
    const view = await start();
    const arrives = async (over: string[]) => {
      await waitFor(() => expect([tab(), stack('Log'), stack('MoreTab')]).toEqual(['Log', ['FoodDay', screen], over]));
      if (params) expect(front().params).toEqual(params);
      await back();
      expect([tab(), front().name]).toEqual(['Log', 'FoodDay']);
    };
    await go('MoreTab', { screen, params }); // You never opened, and nothing said of what lies under it
    await arrives(['MoreIndex']);
    await go('MoreTab', { screen: 'Membership', initial: false });
    await go('MoreTab', { screen, params, initial: false });
    await arrives(['MoreIndex', 'Membership']);
    await fireEvent.press(view.getByLabelText('You'));
    expect([tab(), front().name]).toEqual(['MoreTab', 'Membership']);
  });

  it('what asks for food finds the Food day, also with a recipe left open over it: a tile of Home, the first page of a push', async () => {
    /* eslint-disable-next-line @typescript-eslint/no-var-requires */
    const push = require('../../services/pushTapRouter') as typeof import('../../services/pushTapRouter');
    mockBody.HomeScreen = parts.tiles;
    const view = await start();
    push.attachPushNavigator(ref as never);
    push.setPushSession({ kind: 'app', userId: 'c1', role: 'student' });
    const ways = [
      async () => fireEvent.press(await view.findByTestId('home-tile-water')),
      () => act(async () => { push.routePushTap('Log', undefined, 'push-food'); }),
      () => act(async () => { openFood(ref); }),
    ];
    for (const way of ways) {
      await go('Log', { screen: 'Recipes', initial: false });
      await go('Home');
      await way();
      await waitFor(() => expect([tab(), stack('Log')]).toEqual(['Log', ['FoodDay']]));
    }
    expect(began).toBe(1);
    push.__resetPushTapRouterForTests();
  });

  it('a tap on Food from another tab brings back the page left open there, as every tab does', async () => {
    const view = await start();
    await go('Log', { screen: 'Recipes', initial: false });
    await fireEvent.press(view.getByLabelText('Home'));
    await fireEvent.press(view.getByLabelText('Log food'));
    expect([tab(), stack('Log')]).toEqual(['Log', ['FoodDay', 'Recipes']]);
  });

  it('nothing in the app opens the tab without saying which page of it (openFood)', () => {
    const src = path.join(__dirname, '..', '..');
    const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'));
    expect(files.filter((f) => /navigate\(\s*['"]Log['"]\s*\)/.test(fs.readFileSync(path.join(src, f), 'utf8')))).toEqual([]);
  });
});
