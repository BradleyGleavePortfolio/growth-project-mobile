/**
 * KEYBOARD-COACH-M: the keyboard no longer covers what a coach types, and Continue in the consultation stays over it.
 * The real pages and the events of keyboardPages.test.tsx: a 360 x 800 phone whose keyboard starts 504 down.
 *
 * `field` is the box in use and `reach` what has to be reached with it: the button under it, or the last row a search
 * leaves. A page that scrolls ends its scroll area at the keyboard, and `reach` is in it, one scroll away; the phone
 * keeps the box in use in view there. A page that rises lifts both.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, FlatList, Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn(async () => true) }));
let mockParams: Record<string, unknown> = {};
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setOptions: jest.fn(), canGoBack: () => true, addListener: () => () => undefined,
  getState: () => ({ key: 'stack', index: 0, routes: [{ key: 'here', name: 'Here' }] }), getParent: () => undefined,
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ key: 'here', params: mockParams }), usePreventRemove: jest.fn(), useFocusEffect: jest.fn(),
}));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Casey Lee', email: 'casey@example.org' }) }));
const mockPeople = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, name: `Client ${i}`, email: `c${i}@example.org`, archived_at: null }));
const mockGets: Record<string, unknown> = {
  '/coach/broadcasts/segment-options': { tags: [], packages: [], programs: [] },
  '/admin/featured-coach': { config: null, resolved: { configured: false, banner_title: 'Enter coach code', accepting_clients: false, coach: null, package: null } },
  '/admin/featured-coach/coaches': { coaches: [{ id: 'coach-1', name: 'Casey Lee', email: null, business_name: null, packages: [] }] },
};
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => {
    if (url === '/scheduling/coach/calendar') throw Object.assign(new Error('404'), { response: { status: 404 } }); // no week on this server: the lists
    return { data: mockGets[url] ?? {} };
  }), post: jest.fn(async () => ({ data: { recipient_count: 9, excluded_blocked_count: 0, roster_size: 9 } })), put: jest.fn() },
  coachApi: { getClients: jest.fn(async () => ({ data: mockPeople })) },
}));
jest.mock('../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws' } }) }));
jest.mock('../api/coachSetupApi', () => ({
  ...jest.requireActual('../api/coachSetupApi'),
  coachSetupApi: { progress: jest.fn(async () => ({ currentStep: mockParams.step, stepData: { 1: { practice_name: 'Casey', focus: [] } } })) },
}));
jest.mock('../api/packagesApi', () => ({ ...jest.requireActual('../api/packagesApi'), coachPackagesApi: { list: jest.fn(async () => ({ data: [] })) } }));
const mockIdle = { mutate: jest.fn(), isPending: false };
jest.mock('../hooks/useScheduling', () => new Proxy({} as Record<string, unknown>, { get: (_t, name) => (name === '__esModule' ? true
  : name === 'useSession' ? () => ({ ...mockRead('session', () => mockSession), status: 'success' }) : () => mockIdle) }));
const mockSession = { id: 's1', title: 'Check-in', status: 'scheduled', start_at: '2099-01-01T10:00:00Z', end_at: '2099-01-01T10:30:00Z', client_name: 'Sam', video_url: null };
jest.mock('../hooks/useCalendar', () => {
  const options = { min_notice_minutes: 120, booking_window_days: 30, buffer_before_minutes: 10, buffer_after_minutes: 15, daily_max_sessions: 6, cancel_notice_hours: 24 };
  return {
    ...jest.requireActual('../hooks/useCalendar'),
    useUpcomingSessionsByStatus: (statuses: string[]) => mockRead(statuses.join(), () => ({ pages: [statuses.includes('scheduled') ? [mockSession] : []] })),
    useEndedSessionsByStatus: () => mockRead('ended', () => ({ pages: [[]] })),
    useBookingOptions: () => mockRead('options', () => ({ ...options, defaults: options })), useMyAvailabilityOverrides: () => mockRead('off', () => []),
    useSchedulingTimezone: () => mockRead('zone', () => 'America/New_York'), useCoachAppointmentTypes: () => mockRead('types', () => [{ id: 't1', archived_at: null }]),
    useUpdateBookingOptions: () => mockIdle, useCreateAvailabilityOverride: () => mockIdle, useDeleteAvailabilityOverride: () => mockIdle,
  };
});
jest.mock('../hooks/useMacros', () => ({
  useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }), useClientMacroHistory: () => ({ data: [], isLoading: false }), useCreateMacroTarget: () => mockIdle,
}));
const mockKept: Record<string, unknown> = {};
/** One answer per read, the same object on every draw, as react-query gives it. */
const mockRead = (name: string, data: () => unknown) => (mockKept[name] ??= { data: data(), isLoading: false, isError: false, error: null, isFetching: false, hasNextPage: false, isRefetching: false, refetch: jest.fn() });
jest.mock('../hooks/usePrograms', () => {
  const program = { id: 'p', name: 'Base', description: null, goal_tag: null, weeks: 4, days_per_week: 3, filled_days: 3, assigned_count: 0, package_count: 0, is_regime: false, version: 1, can_edit: true };
  const workout = { id: 'w1', plan_id: 'd1', week_index: 1, day_index: 1, name: 'Legs', type: 'strength', exercise_count: 5, duration_estimate_minutes: 45 };
  return {
    ...jest.requireActual('../hooks/usePrograms'), useInvalidatePrograms: () => jest.fn(),
    useProgram: () => mockRead('program', () => ({ ...program, days: [workout] })), useAssignableClients: () => mockRead('clients', () => mockPeople),
    useProgramAssignees: () => mockRead('assignees', () => ({ pages: [{ items: [] }] })), useProgramList: () => mockRead('programs', () => ({ pages: [{ items: [program], goal_tags: [] }] })),
    useSavedWorkouts: () => mockRead('saved', () => ({ pages: [{ items: [workout] }] })),
  };
});
jest.mock('../hooks/useMealTemplates', () => ({
  ...jest.requireActual('../hooks/useMealTemplates'),
  useDailyMealPlan: () => mockRead('day plan', () => ({ id: 'p1', name: 'Lean week', notes: null, slots: [] })), useMealPlanRuns: () => mockRead('runs', () => undefined), useAssignDailyMealPlan: () => mockIdle,
}));
jest.mock('../components/coach/ai-entry/useAiEntryStatus', () => ({ useAiEntryStatus: () => ({ visible: false }) }));
jest.mock('../screens/coach/CoachLessons', () => ({ CoachLessonsEntry: () => null }));
jest.mock('../components/coach/ai-builder/useAiBuilder', () => ({ fireAiHaptic: jest.fn() }));
jest.mock('../api/coachAi', () => ({
  __esModule: true,
  default: { getDraft: jest.fn(async () => ({ data: { draftId: 'd', type: 'WORKOUT_PROGRAM', clientId: 'c1', modelUsed: 'm', tokensIn: 1, tokensOut: 1, costCents: 1, generatedPayload: {
    title: 'Block', summary: '', weeks: [{ week: 1, notes: '', days: [{ day: 1, focus: 'Upper', exercises: [{ name: 'Row', sets: 3, reps: '8', rir: 2 }] }] }],
  } } })) },
}));
jest.mock('../api/subCoachApi', () => ({ subCoachApi: { listSubCoaches: jest.fn(async () => ({ data: [{ id: 's2', name: 'Alex' }] })), invite: jest.fn() } }));
jest.mock('../api/coachCodesApi', () => ({
  ...jest.requireActual('../api/coachCodesApi'),
  coachCodesApi: { list: jest.fn(async () => ({ codes: [], tracking_note: null })), signups: jest.fn(async () => ({ codes: [] })) },
}));

import { CoachSetupWizard } from '../navigation/CoachWizardNavigator';
import { screenById } from '../lib/consultation/definitions';
import K1Card from '../screens/coach/consultation/steps/K1Card';
import { Screen } from '../ui/layout/Screen';
import QuestionScreen from '../screens/consultation/QuestionScreen';
import AIWorkoutDraftScreen from '../screens/coach/AIWorkoutDraftScreen';
import ClientReassignModal from '../screens/coach/ClientReassignModal';
import CoachBookingInboxScreen from '../screens/coach/CoachBookingInboxScreen';
import CoachBookingOptionsScreen from '../screens/coach/CoachBookingOptionsScreen';
import CoachCodesScreen from '../screens/coach/CoachCodesScreen';
import CoachMacrosReviewScreen from '../screens/coach/CoachMacrosReviewScreen';
import CoachTimeOffScreen from '../screens/coach/CoachTimeOffScreen';
import SubCoachInviteModal from '../screens/coach/SubCoachInviteModal';
import BroadcastComposerScreen from '../screens/coach/broadcasts/BroadcastComposerScreen';
import FeaturedCoachEditorScreen from '../screens/coach/featured/FeaturedCoachEditorScreen';
import NeedsYouList from '../screens/coach/lookup/NeedsYouList';
import MealPlanAssignScreen from '../screens/coach/meals/MealPlanAssignScreen';
import ProgramAssignScreen from '../screens/coach/programs/ProgramAssignScreen';
import ProgramDayPickerScreen from '../screens/coach/programs/ProgramDayPickerScreen';
import ProgramsLibraryScreen from '../screens/coach/programs/ProgramsLibraryScreen';
import { CancelSessionSheet } from '../screens/coach/session/CancelSessionSheet';
import CoachSessionScreen from '../screens/coach/session/CoachSessionScreen';
import CoachDmNewScreen from '../screens/community/coach-dm/CoachDmNewScreen';

type Rendered = RenderResult;
type Node = { type: string; parent: Node | null; props: Record<string, unknown> };
type Press = Parameters<typeof fireEvent>[0];

const PHONE = { width: 360, height: 800, status: 24, bar: 48, keyboardTop: 504 };
const LIFT = PHONE.height - PHONE.keyboardTop;
const event = (screenY: number, height: number) => ({ endCoordinates: { screenX: 0, screenY, width: PHONE.width, height }, duration: 0, easing: 'keyboard' });
const SHOWN = event(504, LIFT - PHONE.bar);
const HIDDEN = event(PHONE.height - PHONE.status - PHONE.bar, 0);
const emit = (name: string, e: unknown) => act(async () => { DeviceEventEmitter.emit(name, e); });
let pageY = 0;

const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
let client: QueryClient;

beforeEach(() => {
  pageY = 0;
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, PHONE.width, PHONE.height - pageY, 0, pageY));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(async () => {
  await emit('keyboardDidHide', HIDDEN);
  client.clear();
  jest.restoreAllMocks();
  answerAs(realOS);
});

const find = (view: Rendered, id: string) => (view.queryByTestId(id) ?? view.queryByLabelText(id) ?? view.queryByPlaceholderText(id) ?? view.getByText(id, { exact: false })) as unknown as Node;
const parents = (node: Node): Node[] => (node.parent ? [node.parent, ...parents(node.parent)] : []);
const paddingOf = (node: Node) => (StyleSheet.flatten(node.props.style as never) as { paddingBottom?: number } | undefined)?.paddingBottom ?? 0;
const paddings = (view: Rendered, id: string) => parents(find(view, id)).filter((n) => n.type === 'View').map(paddingOf);
/** By how much each parent's bottom padding grew: [296] is one lift by what the keyboard covers, [] none, two is twice. */
const lifted = (view: Rendered, id: string, rest: number[]) => paddings(view, id).map((now, i) => now - (rest[i] ?? 0)).filter((grew) => grew > 0);
const scrollOf = (view: Rendered, id: string) => parents(find(view, id)).find((n) => /ScrollView$/.test(n.type));
const layOut = async (view: Rendered, id: string, height = PHONE.height) => {
  for (const node of parents(find(view, id)).filter((n) => n.type === 'View' && typeof n.props.onLayout === 'function')) {
    await fireEvent(node as unknown as Press, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: PHONE.width, height } }, persist: () => undefined });
  }
};
type Drawn = { type: string; props: { style?: unknown }; children: Drawn[] | null } | string;
const shape = (node: Drawn | Drawn[] | null): unknown => (Array.isArray(node) ? node.map(shape) : !node || typeof node === 'string' ? node
  : [node.type, StyleSheet.flatten(node.props.style as never) ?? null, shape(node.children)]);
const drawn = (view: Rendered) => JSON.stringify(shape(view.toJSON() as unknown as Drawn));

const nothing = () => undefined;
const props = (params: object = {}) => ({ navigation: mockNavigation, route: { key: 'k', name: 'Here', params } }) as unknown as { navigation: never; route: never };
const needs = { quiet: mockPeople.map(({ id }, i) => ({ client: { id, firstName: 'Client', lastName: `${i}`, email: `${id}@example.org`, status: 'active' }, reason: { text: 'Quiet for 8 days', action: null, ok: false } })) };
const Needs = () => (
  <NeedsYouList {...({ areas: { safety: [], alerts: [], fresh: [], routine: [], attention: 9, routineCount: 0, total: 9, ...needs }, rosterCount: 9, loading: false, error: null, alertsFailed: false,
    refreshing: false, onRefresh: nothing, onRetry: nothing, onBack: nothing, onOpenSafety: nothing, onOpenAlert: nothing, onOpenClient: nothing, onAction: nothing } as unknown as React.ComponentProps<typeof NeedsYouList>)} />
);
const Wizard = () => <NavigationContainer><CoachSetupWizard /></NavigationContainer>;
const NOTE = 'My left shoulder clicks when I press overhead. '.repeat(6).slice(0, 280);
const Question = () => (
  <QuestionScreen screen={screenById('T3')!} answers={{ T3: 'yes', T3_areas: ['shoulder'], T3_note: NOTE }} progress={null} ctx={{ firstName: 'Maya', coachName: 'Sam' }}
    now={new Date('2026-12-22T12:00:00Z')} onAnswer={nothing} onNext={mockNext} onBack={nothing} onFinishLater={nothing} />
);
const mockNext = jest.fn();

type Page = { name: string; field: string; reach: string; el: () => React.ReactElement; params?: Record<string, unknown>; open?: (view: Rendered) => Promise<unknown> };
const SCROLLS: Page[] = [
  { name: 'a new message, its client search', field: 'coach-dm-new-search', reach: 'coach-dm-new-row-c8', el: () => <CoachDmNewScreen /> },
  { name: "the client search on Needs you", field: 'needs-search', reach: 'needs-row-c8', el: Needs },
  { name: 'the first package', field: 'wizard-first-package-price', reach: 'wizard-first-package-create', el: Wizard, params: { step: 3 } },
  { name: 'the practice name before it', field: 'wizard-practice-name', reach: 'wizard-step-1-cta', el: Wizard, params: { step: 1 } },
  { name: 'the call link of a session', field: 'coach-call-link-s1', reach: 'coach-save-link-s1', el: () => <CoachBookingInboxScreen /> },
  { name: 'the call link on the page of one session', field: 'coach-call-link-s1', reach: 'coach-save-link-s1', el: () => <CoachSessionScreen {...props({ sessionId: 's1' })} />,
    open: async (view) => fireEvent.press(await view.findByTestId('session-call-link-open')) },
  { name: 'booking options, the daily maximum', field: 'booking-options-daily-max', reach: 'booking-options-save', el: () => <CoachBookingOptionsScreen /> },
  { name: 'booking options, how late clients can move or cancel', field: 'booking-options-cancel-notice', reach: 'booking-options-save', el: () => <CoachBookingOptionsScreen /> },
  { name: "a client's daily targets", field: 'macros-input-notes', reach: 'macros-save', el: () => <CoachMacrosReviewScreen {...props({ clientId: 'c1' })} /> },
  { name: 'time off, its note', field: 'Note', reach: 'time-off-add', el: () => <CoachTimeOffScreen /> },
  { name: 'the featured coach, its last limit', field: 'featured-cap-roman_max_not_now', reach: 'featured-save', el: () => <FeaturedCoachEditorScreen /> },
  { name: 'an AI workout draft', field: 'Exercise 1 notes', reach: 'workout-reps-0-0-0', el: () => <AIWorkoutDraftScreen />, params: { draftId: 'd', clientId: 'c1', clientName: 'Sam' } },
  { name: 'a new code', field: 'coach-code-create-days', reach: 'coach-code-create-submit', el: () => <CoachCodesScreen {...({ navigation: mockNavigation, initial: { codes: [], tracking_note: null } } as unknown as React.ComponentProps<typeof CoachCodesScreen>)} />,
    open: async (view) => fireEvent.press(await view.findByTestId('coach-code-create-open')) },
  { name: 'Assign a program, its client search', field: 'Search clients by name or email', reach: 'Client 8', el: () => <ProgramAssignScreen {...props({ programId: 'p' })} /> },
  { name: 'a meal plan for a client, its search', field: 'Search', reach: 'Client 8', el: () => <MealPlanAssignScreen {...props({ planId: 'p1' })} /> },
  { name: 'a day to copy', field: 'Search program days', reach: 'Legs', el: () => <ProgramDayPickerScreen {...props({ programId: 'p', week: 0, day: 0, mode: 'copy' })} /> },
  { name: 'a saved workout to use', field: 'Search saved workouts', reach: 'Legs', el: () => <ProgramDayPickerScreen {...props({ programId: 'p', week: 0, day: 0, mode: 'saved' })} /> },
  { name: 'the programs', field: 'Search programs by name', reach: 'Base', el: () => <ProgramsLibraryScreen /> },
  { name: 'the saved workouts', field: 'Search saved workouts by name', reach: 'Legs', el: () => <ProgramsLibraryScreen />, open: async (view) => fireEvent.press(await view.findByText('Saved workouts')) },
];
const RISES: Page[] = [
  { name: 'Continue in the consultation, under a long note', field: 'consult-detail-text-T3', reach: 'consult-continue', el: Question },
  { name: 'the sub-coach invite', field: 'Max clients', reach: 'sub-coach-invite-submit', el: () => <SubCoachInviteModal visible onDismiss={nothing} onInvited={nothing} /> },
  { name: 'the reason for a new coach', field: 'Reason for reassignment', reach: 'Select a coach first', el: () => <ClientReassignModal />, params: { clientId: 'c1', clientName: 'Sam', fromSubCoachId: 's1' } },
  { name: "a note to the client in the sheet that cancels a session", field: 'cancel-note', reach: 'coach-cancel-send-s1',
    el: () => <CancelSessionSheet {...({ session: mockSession, visible: true, onKeep: nothing, onRead: nothing, onCancelled: nothing } as unknown as React.ComponentProps<typeof CancelSessionSheet>)} /> },
  { name: 'a broadcast, its message', field: 'composer-body', reach: 'composer-send', el: () => <BroadcastComposerScreen /> },
  { name: 'a broadcast, its day of the month', field: 'composer-month-day', reach: 'composer-send', el: () => <BroadcastComposerScreen />,
    open: async (view) => fireEvent.press(await view.findByTestId('composer-repeat-monthly')) },
];
const open = async (page: Page): Promise<Rendered> => {
  mockParams = page.params ?? {};
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: PHONE.status, bottom: PHONE.bar, left: 0, right: 0 }, frame: { x: 0, y: 0, width: PHONE.width, height: PHONE.height } }}>
      <QueryClientProvider client={client}>{page.el()}</QueryClientProvider>
    </SafeAreaProvider>,
  );
  await page.open?.(view);
  await waitFor(() => expect([find(view, page.field), find(view, page.reach)].every(Boolean)).toBe(true));
  await act(async () => { for (let i = 0; i < 5 || client.isFetching(); i += 1) await new Promise((done) => setTimeout(done, 0)); }); // every answer is on the page
  await layOut(view, page.reach);
  return view;
};
const rows = (pages: Page[]) => pages.map((p) => [p.name, p] as const);

describe('Android: what a coach types and what has to be reached with it come clear of the keyboard', () => {
  beforeEach(() => answerAs('android'));

  it.each(rows([...SCROLLS, ...RISES]))('%s: nothing at rest, clear while the keyboard is up, back to the same place after', async (_name, page) => {
    const view = await open(page);
    const [before, rest] = [drawn(view), paddings(view, page.reach)];
    await emit('keyboardDidShow', SHOWN);
    expect(lifted(view, page.reach, rest)).toEqual([LIFT]);
    await emit('keyboardDidHide', HIDDEN);
    expect(drawn(view)).toBe(before);
  });

  it.each(rows([...SCROLLS, ...RISES]))('%s: opened with the keyboard already up, and under a bar, it is clear as well', async (_name, page) => {
    const view = await open(page);
    const rest = paddings(view, page.reach);
    await view.unmount();
    pageY = 96; // what is above it (a header, the offline band): its bottom is still the bottom of the screen
    await emit('keyboardDidShow', SHOWN);
    expect(lifted(await open(page), page.reach, rest)).toEqual([LIFT]);
  });

  it.each(rows(SCROLLS))('%s: what has to be reached is in the scroll area the keyboard shortens, and the first tap on it lands', async (_name, page) => {
    const view = await open(page);
    expect(scrollOf(view, page.reach)?.props.keyboardShouldPersistTaps).toBe('handled');
  });
});

describe('iPhone: the same pages', () => {
  const up = event(PHONE.keyboardTop, LIFT);
  beforeEach(() => answerAs('ios'));

  it.each(rows(SCROLLS))('%s: the scroll area lifts itself, with no view added and nothing moved', async (_name, page) => {
    const view = await open(page);
    expect(scrollOf(view, page.reach)?.props.automaticallyAdjustKeyboardInsets).toBe(true);
    const rest = drawn(view);
    await emit('keyboardWillShow', up);
    expect(drawn(view)).toBe(rest);
  });

  it.each(rows(RISES))("%s: React Native's own padding, nothing at rest", async (_name, page) => {
    const view = await open(page);
    const rest = paddings(view, page.reach);
    await emit('keyboardWillShow', up);
    expect(lifted(view, page.reach, rest)).toEqual([LIFT]);
    await emit('keyboardWillHide', event(PHONE.height, 0));
    expect(paddings(view, page.reach)).toEqual(rest);
  });
});

describe('the foot of a long list stays where it is, one drag away', () => {
  it.each([['Assign a program', 'Assign to 0 clients'], ['an AI workout draft', 'Save edits']])('%s: a drag puts the keyboard down and shows %s', async (name, button) => {
    answerAs('android');
    const page = SCROLLS.find((p) => p.name.startsWith(name))!;
    const view = await open(page);
    const rest = paddings(view, button);
    await emit('keyboardDidShow', SHOWN);
    expect(lifted(view, button, rest)).toEqual([]);
    expect(scrollOf(view, page.reach)?.props.keyboardDismissMode).toBe('on-drag');
  });
});

describe('the consultation with a long note', () => {
  const page = RISES[0];
  const NODE = { measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, 640, 312, 210) };

  it.each(['android', 'ios'] as const)('%s: the note and Continue rise together once, the note scrolls over Continue, and one tap on Continue goes on', async (os) => {
    answerAs(os);
    const view = await open(page);
    const [note, scroll] = [find(view, page.field), scrollOf(view, page.field)];
    expect([note.props.value, scrollOf(view, page.reach)]).toEqual([NOTE, undefined]);
    // The scroll area must not lift itself as well on iPhone: that would be a second lift.
    expect([scroll?.props.automaticallyAdjustKeyboardInsets ?? false, scroll?.props.keyboardShouldPersistTaps]).toEqual([false, 'handled']);
    const rest = paddings(view, page.field);
    await emit(os === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', SHOWN);
    expect(lifted(view, page.field, rest)).toEqual([LIFT]);
    await fireEvent.press(view.getByTestId('consult-continue'));
    expect(mockNext).toHaveBeenCalledTimes(1);
    mockNext.mockClear();
  });

  it.each([['low on the page is brought back over Continue', 400, 100, 450], ['taller than the room left stops at its own top', 180, 100, 640], ['already in view is left alone', 900, 100, null]])(
    'iPhone, which no longer does it for us: a note %s', async (_name, height, from, to) => {
      answerAs('ios');
      const view = await open(page);
      const scroll = view.getByTestId('consult-scroll');
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(NODE as never);
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
      await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: from } } });
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: PHONE.width, height } } });
      await emit('keyboardDidShow', event(PHONE.keyboardTop, LIFT));
      expect(scrollTo.mock.calls).toEqual(to === null ? [] : [[{ y: to, animated: true }]]);
    });
});

describe('KEYBOARD-COACH-2-M: a client search low on its page goes to the top of the room over the keyboard, so what it finds is seen', () => {
  const TOP = 450; // where the search row starts on the page
  const SEARCHES = [['Assign a program', 'Search clients by name or email'], ['the programs', 'Search programs by name'], ['the saved workouts', 'Search saved workouts by name'], ['a meal plan for a client', 'Search']] as const;
  const start = async (name: string, field: string) => {
    const view = await open(SCROLLS.find((p) => p.name.startsWith(name))!);
    const list = scrollOf(view, field) as unknown as Press;
    // The mock's own host views answer where they are at once, as the phone does.
    for (const proto of [View.prototype, TextInput.prototype] as unknown as { measureLayout: unknown }[]) {
      jest.spyOn(proto as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void }, 'measureLayout').mockImplementation((_within, done) => done(16, TOP, 328, 44));
    }
    const to = jest.fn<void, [number | undefined, boolean | null | undefined]>(); // how far down, with a slide: a list and a page say it each in its own way
    jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(({ offset, animated }) => to(offset, animated));
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((at: { y: number; animated: boolean }) => to(at.y, at.animated)) as never);
    const scrolled = (y: number) => fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 1400 }, layoutMeasurement: { width: 360, height: 264 } } });
    const grows = (height: number) => fireEvent(list, 'contentSizeChange', 360, height);
    return { view, list, to, scrolled, grows, input: find(view, field) as unknown as Press };
  };
  const last = (to: jest.Mock<void, [number | undefined, boolean | null | undefined]>) => to.mock.calls.at(-1)?.[0];

  it.each(SEARCHES)('%s: with the keyboard up the search goes to the top, and again as Android shortens the list and as the results change', async (name, field) => {
    answerAs('android');
    const { list, to, scrolled, grows, input } = await start(name, field);
    await fireEvent(input, 'focus');
    expect(to).not.toHaveBeenCalled(); // no keyboard, no move
    await emit('keyboardDidShow', SHOWN);
    expect(last(to)).toBeLessThanOrEqual(TOP);
    expect(last(to)).toBeGreaterThanOrEqual(TOP - 16);
    to.mockClear();
    await scrolled(200); // the list was still long: it stopped short
    await fireEvent(list, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 264 } } });
    expect(to).toHaveBeenCalledTimes(1);
    to.mockClear();
    await grows(700);
    expect(to).toHaveBeenCalledTimes(1);
  });

  it('a coach who scrolled on through the results is left there when more of them load', async () => {
    answerAs('android');
    const { to, scrolled, grows, input } = await start('the programs', 'Search programs by name');
    await fireEvent(input, 'focus');
    await emit('keyboardDidShow', SHOWN);
    await scrolled(900);
    to.mockClear();
    await grows(2400);
    expect(to).not.toHaveBeenCalled();
  });

  it('a meal plan for a client: a pick puts the keyboard away, so the button under it is there; its search and the two boxes of the page for workouts have no line height, at whose foot an iPhone would draw their text', async () => {
    const away = jest.spyOn(Keyboard, 'dismiss');
    const { view } = await start('a meal plan for a client', 'Search');
    await fireEvent.press(find(view, 'client-c8') as unknown as Press);
    expect(away).toHaveBeenCalledTimes(1);
    expect(find(view, 'Assign to Client')).toBeTruthy();
    const line = (id: string, on: Rendered) => (StyleSheet.flatten(find(on, id).props.style as never) as { lineHeight?: number }).lineHeight;
    const lines = [line('Search', view)];
    await view.unmount();
    const workouts = (await start('Assign a program', 'Search clients by name or email')).view;
    lines.push(line('Search clients by name or email', workouts), line('Start date, month, day, year', workouts));
    expect(lines).toEqual([undefined, undefined, undefined]);
  });

  it('only the search does it: the start date on Assign, and a page with the keyboard closed again, stay where they are', async () => {
    answerAs('android');
    const { view, to, grows, input } = await start('Assign a program', 'Search clients by name or email');
    await fireEvent(find(view, 'Start date, month, day, year') as unknown as Press, 'focus');
    await emit('keyboardDidShow', SHOWN);
    expect(to).not.toHaveBeenCalled();
    await fireEvent(input, 'focus'); // from the date to the search: Android sends no second event for a keyboard that is up
    expect(to).toHaveBeenCalledTimes(1);
    to.mockClear();
    await emit('keyboardDidHide', HIDDEN);
    await grows(700);
    expect(to).not.toHaveBeenCalled();
  });

  it.each([SEARCHES[0], SEARCHES[3]])('%s, iPhone: the same, and no slide when motion is reduced', async (name, field) => {
    answerAs('ios');
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { to, input } = await start(name, field);
    await fireEvent(input, 'focus');
    await emit('keyboardDidShow', event(PHONE.keyboardTop, LIFT));
    expect(to).toHaveBeenLastCalledWith(expect.any(Number), false);
  });
});

describe('KEYBOARD-COACH-2-M: a consultation note on an iPhone while it grows', () => {
  const ROOM = 240;
  /** The note ends right over Continue; `type` makes it this tall, with the events the phone sends. */
  const start = async (box: { top: number; height: number }, from = 380) => {
    answerAs('ios');
    const view = await open(RISES[0]);
    const scroll = view.getByTestId('consult-scroll');
    const place = { y: from };
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, box.top, 327, box.height) } as never);
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(((to: { y: number }) => { place.y = to.y; }) as never);
    const at = async (y: number) => { place.y = y; await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } }); };
    await at(from);
    await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: PHONE.width, height: ROOM } } });
    const type = async (height: number) => { box.height = height; await fireEvent(scroll, 'contentSizeChange', PHONE.width, 700 + height); };
    return { place, scrollTo, at, type, keyboard: () => emit('keyboardDidShow', event(PHONE.keyboardTop, LIFT)) };
  };

  it('the line being typed stays over Continue, also once the note is taller than the room', async () => {
    const { place, type, keyboard } = await start({ top: 640, height: 72 });
    await keyboard();
    expect(place.y + ROOM).toBe(712);
    for (const height of [96, 160, 232, 280]) {
      await type(height); // the next line before the page has told where it is: a quick typist
      expect(place.y + ROOM).toBe(640 + height);
    }
  });

  it('a client who scrolled away from the end of the note is left there, and nothing moves with the keyboard closed', async () => {
    const { scrollTo, at, type, keyboard } = await start({ top: 640, height: 72 });
    await type(96);
    expect(scrollTo).not.toHaveBeenCalled();
    await keyboard();
    await at(300);
    scrollTo.mockClear();
    await type(160);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('no slide when motion is reduced', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { scrollTo, keyboard } = await start({ top: 640, height: 72 });
    await keyboard();
    expect(scrollTo.mock.calls).toEqual([[{ y: 472, animated: false }]]);
  });
});

describe("KEYBOARD-COACH-2-M: a box low on a page of the shared Screen, whose footer rises", () => {
  const page = React.createRef<ScrollView>();
  const Card = () => <K1Card answers={{}} setAnswers={nothing} onNext={nothing} onBack={null} onFinishLater={nothing} progress={null} eyebrow="Your practice" firstName="" completing={false} />;
  const box = (footer: boolean, own = {}) => () => <Screen testID="page" scrollRef={page} footer={footer ? <View testID="next" /> : null} {...own}><TextInput testID="box" /></Screen>;
  /** The phones of the audit: the page ends `room` down once Continue stands on the keyboard. */
  const at = async (id: string, el: () => React.ReactElement, room: number, [top, height]: readonly [number, number], os: 'ios' | 'android' = 'ios') => {
    answerAs(os);
    const view = await open({ name: id, field: id, reach: id, el });
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, top, 327, height) } as never);
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(nothing as never);
    await fireEvent(scrollOf(view, id) as unknown as Press, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: room } }, persist: nothing });
    expect(scrollTo).not.toHaveBeenCalled(); // the keyboard is closed
    await emit('keyboardDidShow', SHOWN);
    return scrollTo.mock.calls.map(([to]) => (to as { y: number }).y);
  };

  it.each([
    ['name', [372, 44], [16, 99, 191]], ['business', [457, 44], [101, 184, 276]], ['bio', [555, 88], [243, 326, 418]],
  ] as const)("iPhone, the coach's first setup page: %s ends right over Continue at 390, 375 and 320 wide", async (field, place, moves) => {
    for (const [i, room] of [400, 317, 225].entries()) {
      expect(await at(`coach-consult-K1-${field}`, Card, room, place)).toEqual([moves[i]]);
      await cleanup();
    }
  });

  it("a page's own hold on its scroll area still works, and a box in view stays", async () => {
    expect(await at('box', box(true), 317, [100, 44])).toEqual([]);
    expect(page.current).not.toBeNull();
  });

  it.each([
    ['Android does it by itself', box(true), 'android'], ['no footer', box(false), 'ios'], ['a scroll area that lifts itself', box(false, { scrollClearsKeyboard: true }), 'ios'],
    ['a footer that stays put', box(true, { keyboardAware: false, scrollClearsKeyboard: true }), 'ios'],
  ] as const)('left as it is: %s', async (_name, el, os) => {
    expect(await at('box', el, 317, [555, 88], os)).toEqual([]);
    expect(page.current).not.toBeNull();
  });
});

describe('KEYBOARD-COACH-2-M: New message while the clients load, or did not', () => {
  it('iPhone: the area that makes room for the keyboard is there from the start, and is the same one once the clients are in it', async () => {
    answerAs('ios');
    // The clients wait until the loading line was read: on a slow machine their answer was drawn before it.
    let answer = (): void => undefined;
    (jest.requireMock('../services/api').coachApi.getClients as jest.Mock)
      .mockImplementationOnce(() => new Promise((resolve) => { answer = () => resolve({ data: mockPeople }); }));
    const view = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 48, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 800 } }}>
        <QueryClientProvider client={client}><CoachDmNewScreen /></QueryClientProvider>
      </SafeAreaProvider>,
    );
    const area = scrollOf(view, 'coach-dm-new-loading');
    expect(area?.props.automaticallyAdjustKeyboardInsets).toBe(true);
    expect(StyleSheet.flatten(area?.props.contentContainerStyle as never)).toEqual({ flexGrow: 1 }); // the line stays in the middle
    await act(async () => answer());
    await view.findByTestId('coach-dm-new-row-c8');
    expect(scrollOf(view, 'coach-dm-new-row-c8')).toBe(area);
  });
});
