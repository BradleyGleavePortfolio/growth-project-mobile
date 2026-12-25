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
const mockSent: unknown[] = [];
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: mockUnread }), useCommunityMe: () => ({}), useCommunityCohorts: () => ({}), useCommunityWorkspace: () => ({}), communityKeys: {} }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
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
  useWeightHistory: () => ({ isSuccess: false, refetch: jest.fn() }), useHabits: () => ({ data: [], refetch: jest.fn() }), useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
  // CHECKIN-KEPT-M: what the real check-in page needs; a message asks one question that names it.
  useLogHabit: () => ({}), useCreateHabit: () => ({}), useDeleteHabit: () => ({}), useSaveCheckIn: () => ({ mutate: (body: unknown) => { mockSent.push(body); } }), useTodayCheckIn: (date: string) => ({ data: date === '2026-01-01' ? { date: `${date}T00:00:00.000Z`, mood: 2, answers: { asks: [{ id: 'm1', own: [{ id: 'q', kind: 'words', text: 'Asked by m1', value: 'Of that day' }] }] } } : null, refetch: jest.fn() }),
  useCheckInAsk: (message?: string) => ({ data: message ? { id: message, ask: [], own: [{ id: 'q', kind: 'words', text: `Asked by ${message}`, value: 'Of that day' }], date: '2026-01-01' } : null, refetch: jest.fn() }),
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
const { opensOpenScreen } = require('../../components/ForegroundNotificationBanner') as typeof import('../../components/ForegroundNotificationBanner');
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
  [mockRealLock, mockAccess] = [false, PLANNED];
  mockPlans = [PLAN];
  queryClient.clear();
  useTutorialStore.setState({
    payload: { macros: {}, program: { id: 'p1', name: 'Considered Strength', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'k1', display_name: 'Sam' } },
    tutorial: { ...initialTutorialState(), status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((s: { id: string }) => s.id === 'plan'), gateIndex: 1 },
  });
});


it('LS A1 the real calendar over the real navigators: a check-in of an earlier day is open in Home, and "Open today\u2019s check-in" opens the one of today', async () => {
  mockWhole.HabitsScreen = real<{ default: React.ComponentType<object> }>('../../screens/client/HabitsScreen').default;
  mockBody.CalendarWeekScreen = parts.week;
  const view = await start();
  await go('Home', { screen: 'Habits', params: { initialTab: 'checkin', ask: 'm1' }, initial: false });
  expect((await view.findByLabelText('Asked by m1')).props.value).toBe('Of that day');
  await go('CalendarTab');
  await fireEvent.press(await view.findByTestId('week-checkin-open'));
  await waitFor(() => expect([tab(), front().name]).toEqual(['Home', 'Habits']));
  await fireEvent.press(view.getByLabelText('Great'));
  await fireEvent.press(view.getByTestId('checkin-save'));
  expect(mockSent).toEqual([{ date: getTodayString(), mood: 5 }]);
});
