/**
 * KEYBOARD-FOLLOWUP-M: the keyboard no longer covers what a client types in a space, a live workout and the account
 * pages. The real pages, the two events Android sends (ReactRootView.java) and iPhone's, as androidKeyboard.test.tsx
 * has them: a 360 x 800 phone, a 24 status bar, a 48 bottom bar, a keyboard whose top edge is 504 down.
 *
 * `lifted` lists every parent of a field or a button whose bottom padding grew: one parent, by exactly what the keyboard
 * covers. None is a page that lifts nothing, two is a page that lifts twice. A page's scroll area ends at the keyboard once it is lifted; the
 * phone then keeps the box in use in view (ScrollView.onSizeChanged on Android, the keyboard inset on iPhone), and the
 * button under it is in the same scroll area.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, FlatList, Keyboard, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockDrawn = { cards: 0, sets: 0 };
jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../screens/client/active-workout/ExerciseCard', () => {
  const actual = jest.requireActual('../screens/client/active-workout/ExerciseCard');
  return { ...actual, ExerciseCard: (props: object) => { mockDrawn.cards += 1; return actual.ExerciseCard(props); } };
});
jest.mock('../screens/client/active-workout/SetLogger', () => {
  const actual = jest.requireActual('../screens/client/active-workout/SetLogger');
  return { ...actual, SetLogger: (props: object) => { mockDrawn.sets += 1; return actual.SetLogger(props); } };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, isFeatureEnabled: () => true, featureFlags: { ...actual.featureFlags, communityChallenges: true, communitySpaceChat: true, communitySpaceMentions: true, romanChat: false } };
});
let mockParams: Record<string, unknown> = {};
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), replace: jest.fn(), addListener: () => () => undefined,
  getState: () => ({ index: 0, routes: [{ name: 'Here' }], routeNames: ['CommunityTab', 'CommunitySpaceChat'] }),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ params: mockParams }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
const mockUser = { id: 'client-1', role: 'student', email: 'jo@example.org', name: 'Jo Lee', firstName: 'Jo', coach_id: 'coach-1', profile: {} };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../services/api', () => {
  const answer = () => jest.fn(async () => ({ data: [] }));
  const group = () => new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= answer()) });
  return {
    __esModule: true, default: { get: jest.fn(async (url: string) => ({ data: url.endsWith('/members')
      ? { members: [{ user_id: 'u-2', display_name: 'Sam Hall', role: 'student' }], next_cursor: null } : {} })), post: answer(), delete: answer() },
    authApi: { me: jest.fn(async () => ({ data: { id: 'client-1', role: 'student', profile: {} } })),
      getSignupPolicy: jest.fn(async () => ({ data: { invite_code_required: false, providers: ['email'] } })), getInvitePreview: answer() },
    isAccountDeletedError: () => false,
    deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: { state: 'none' } })) },
    profileApi: group(), notificationsApi: group(), habitsApi: group(), checkInsApi: group(), workoutApi: group(), consentApi: group(), listsApi: group(),
  };
});
jest.mock('../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => ({ kind: 'ok', state: {} })) }));
jest.mock('../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../components/BiometricUnlockSetting', () => () => null);
jest.mock('../screens/client/settings/ClientTutorialSetting', () => () => null);
jest.mock('../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
jest.mock('../lib/bloodworkDisclaimerHelper', () => ({ hasAcknowledgedDisclaimer: jest.fn(async () => true) }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null), saveActiveWorkoutSession: jest.fn(async () => undefined), clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../api/communityChallengesApi', () => ({
  communityChallengesApi: {
    getChallenge: jest.fn(async () => ({
      challenge: { id: 'ch-1', workspace_id: 'ws', cohort_id: 'co', created_by_user_id: 'coach-1', title: 'Steps', description: 'Walk.', status: 'active', starts_at: null,
        ends_at: null, metric_key: 'steps', target_value: 1000, unit: 'steps', leaderboard_enabled: false, created_at: '2026-03-01T00:00:00Z', updated_at: '2026-03-01T00:00:00Z', archived: false },
      participation: { challenge_id: 'ch-1', user_id: 'client-1', progress_value: 250, target_value: 1000, progress_fraction: 0.25, completed: false, completed_at: null,
        last_logged_at: '2026-03-05T00:00:00Z', leaderboard_opted_in: false },
    })),
    listComments: jest.fn(async () => ({ comments: [], next_cursor: null })),
  },
  CHALLENGE_COMMENTS_PAGE_LIMIT: 20, CHALLENGE_LEADERBOARD_PAGE_LIMIT: 20,
}));
jest.mock('../hooks/useCommunity', () => ({
  useCommunityMe: () => ({}),
  useCommunityCohorts: () => ({ data: { cohorts: [{ id: 'space-a', workspace_id: 'ws', name: 'Morning crew', member_count: 3, my_role: 'client', kind: 'chat' }] }, isLoading: false, isError: false, refetch: jest.fn() }),
}));
const mockRow = (k: number) => ({ id: `m-${k}`, cohort_id: 'space-a', kind: 'text', body: `Row ${k}`, sender_user_id: 'u-2', created_at: `2026-11-10T10:0${k}:00.000Z`, sender: { name: 'Sam Hall' } });
const mockChat: Record<string, unknown> = {};
jest.mock('../components/community/space-chat/useSpaceChat', () => ({ useSpaceChat: () => mockChat }));
jest.mock('../components/community/space-chat/useSpaceVoiceOutbox', () => ({ useSpaceVoiceOutbox: () => ({ rows: [], send: jest.fn() }) }));
jest.mock('../components/community/SpaceDrawer', () => ({ SpaceListButton: () => null }));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import BloodworkEntryScreen from '../screens/client/BloodworkEntryScreen';
import EditProfileScreen from '../screens/client/EditProfileScreen';
import GroceryListScreen from '../screens/client/GroceryListScreen';
import HabitsScreen from '../screens/client/HabitsScreen';
import SettingsScreen from '../screens/client/SettingsScreen';
import AddCoachCodeScreen from '../screens/client/settings/AddCoachCodeScreen';
import EmailVerifiedScreen from '../screens/auth/EmailVerifiedScreen';
import RoleSelectionScreen from '../screens/auth/RoleSelectionScreen';
import DeleteAccountScreen from '../screens/settings/DeleteAccountScreen';
import CommunityChallengeDetailScreen from '../screens/community/CommunityChallengeDetailScreen';
import CommunitySpaceChatScreen from '../screens/community/CommunitySpaceChatScreen';
import { ScreenArea } from '../ui/layout/ScreenArea';

type Rendered = RenderResult;
type Node = { type: string; parent: Node | null; children: (Node | string)[]; props: Record<string, unknown> };
type Press = Parameters<typeof fireEvent>[0];

const PHONE = { width: 360, height: 800, status: 24, bar: 48, keyboardTop: 504 };
const LIFT = PHONE.height - PHONE.keyboardTop;
const event = (screenY: number, height: number) => ({ endCoordinates: { screenX: 0, screenY, width: PHONE.width, height }, duration: 0, easing: 'keyboard' });
const SHOWN = event(504, LIFT - PHONE.bar);
const HIDDEN = event(PHONE.height - PHONE.status - PHONE.bar, 0);
const emit = (name: string, e: unknown) => act(async () => { DeviceEventEmitter.emit(name, e); });
/** Where the phone says a keyboard view sits: `pageY` down the screen, to its bottom edge. */
let pageY = 0;

const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
let client: QueryClient;

beforeEach(() => {
  pageY = 0;
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, PHONE.width, PHONE.height - pageY, 0, pageY));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  Object.assign(mockChat, {
    messages: [3, 2, 1].map(mockRow), pending: [], noAccess: false, readSettled: true, readCursor: { last_read_at: '2026-11-10T10:09:00.000Z', last_read_message_id: 'm-3' },
    list: { isSuccess: true, isLoading: false, isError: false, hasNextPage: false, data: { pages: [{}] } },
    reply: null, held: null, setReply: jest.fn(), setHeld: jest.fn(), readable: jest.fn(), markRead: jest.fn(async () => true), send: jest.fn(),
  });
});
afterEach(async () => {
  await emit('keyboardDidHide', HIDDEN);
  client.clear();
  jest.restoreAllMocks();
  answerAs(realOS);
});

const find = (view: Rendered, id: string) => (view.queryByTestId(id) ?? view.queryByLabelText(id) ?? view.getByPlaceholderText(id)) as unknown as Node;
const parents = (node: Node): Node[] => (node.parent ? [node.parent, ...parents(node.parent)] : []);
const paddingOf = (node: Node) => (StyleSheet.flatten(node.props.style as never) as { paddingBottom?: number } | undefined)?.paddingBottom ?? 0;
const paddings = (view: Rendered, id: string) => parents(find(view, id)).filter((n) => n.type === 'View').map(paddingOf);
const lifted = (view: Rendered, id: string, rest: number[]) => paddings(view, id).map((now, i) => now - (rest[i] ?? 0)).filter((grew) => grew > 0);
const scrollOf = (view: Rendered, id: string) => parents(find(view, id)).find((n) => /ScrollView$/.test(n.type));
/** Where the phone draws a part in its parent, on a page with this bar: below the strip the page pads its top with, and below the bar. */
const BAR = 60;
const holds = (node: Node | string, id: string): boolean => typeof node !== 'string' && (node.props.testID === id || node.children.some((c) => holds(c, id)));
const startIn = (node: Node, bar: string, strip: number): number => {
  const up = node.parent;
  if (!up) return 0;
  return (up.type === 'RNCSafeAreaView' ? strip : 0) + (up.children.slice(0, up.children.indexOf(node)).some((c) => holds(c, bar)) ? BAR : 0);
};
/**
 * The phone lays the page out: every parent that listens hears its own size, and, on a page whose bar is named, its real
 * place, counted from its parent as onLayout counts it (COMMUNITY-C-M fix round 1, B1); the others hear that they start at 0.
 */
const layOut = async (view: Rendered, { field, bar }: Page, height = PHONE.height, strip = PHONE.status) => {
  for (const node of parents(find(view, field)).filter((n) => n.type === 'View' && typeof n.props.onLayout === 'function')) {
    const [y, top] = bar ? [startIn(node, bar, strip), [node, ...parents(node)].reduce((sum, n) => sum + startIn(n, bar, strip), 0)] : [0, 0];
    await fireEvent(node as unknown as Press, 'layout', { nativeEvent: { layout: { x: 0, y, width: PHONE.width, height: height - top } }, persist: () => undefined });
  }
};
/** The page as it is drawn, for "nothing moved": every view, in its place, with its style. */
type Drawn = { type: string; props: { style?: unknown }; children: Drawn[] | null } | string;
const shape = (node: Drawn | Drawn[] | null): unknown => (Array.isArray(node) ? node.map(shape) : !node || typeof node === 'string' ? node
  : [node.type, StyleSheet.flatten(node.props.style as never) ?? null, shape(node.children)]);
const drawn = (view: Rendered) => JSON.stringify(shape(view.toJSON() as unknown as Drawn));

const exercises = (count: number, sets: number) => Array.from({ length: count }, (_, i) => ({
  exerciseId: `ex-${i}`, exerciseName: `Exercise ${i + 1}`, muscleGroup: 'back', restSec: 60, sets, reps: 8, weightLbs: 100,
}));
const openLast = async (view: Rendered) => {
  await fireEvent.press(await view.findByTestId('exercise-waiting-11'));
  await fireEvent.press(await view.findByTestId('set-value-11-4'));
};
const nav = mockNavigation as never;
const route = (params: object) => ({ key: 'k', name: 'Here', params }) as never;

type Page = { name: string; field: string; button: string; bar?: string; el: () => React.ReactElement; params?: Record<string, unknown>; open?: (view: Rendered) => Promise<unknown> };
/** Pages that scroll: the scroll area ends at the keyboard, and the field and its button are both in it. */
const SCROLLS: Page[] = [
  { name: 'the live workout, last set of the last of 12 exercises', field: 'set-reps-11-4', button: 'set-done-11-4', el: () => <ActiveWorkoutScreen />,
    params: { routineName: 'Pull day', exercises: JSON.stringify(exercises(12, 5)) }, open: openLast },
  { name: 'the live workout, its notes', field: 'Workout notes', button: 'Workout notes', el: () => <ActiveWorkoutScreen />,
    params: { routineName: 'Pull day', exercises: JSON.stringify(exercises(2, 3)) } },
  { name: 'Add a coach code', field: 'Coach code', button: 'Join coach', el: () => <AddCoachCodeScreen navigation={nav} /> },
  { name: 'Lab results', field: 'Reference high (optional)', button: 'Submit to coach for review', el: () => <BloodworkEntryScreen /> },
  { name: 'the grocery list, its Qty, Unit and Add line', field: 'Qty', button: 'Add item', el: () => <GroceryListScreen />,
    open: (view) => view.findByText('Your grocery list is empty') }, // the list has loaded, or it changes the page under the test
  { name: "the coach's code at sign-up", field: 'role-invite-code-input', button: 'role-continue', el: () => <RoleSelectionScreen navigation={nav} route={route({})} /> },
  { name: 'Delete account', field: 'password-input', button: 'confirm-button', el: () => <DeleteAccountScreen navigation={nav} /> },
  { name: 'a new email link', field: 'link-problem-resend-email', button: 'Contact support', el: () => <EmailVerifiedScreen navigation={nav} route={route({ status: 'link_problem' })} /> },
];
/** Pages and sheets that rise as a whole. */
const RISES: Page[] = [
  { name: 'the message box in a space', field: 'space-chat-composer-field', button: 'space-chat-composer', el: () => <CommunitySpaceChatScreen />, params: { cohortId: 'space-a' } },
  { name: "a challenge's comment box", field: 'community-challenge-composer-field', button: 'community-challenge-composer-send', bar: 'community-challenge-header', el: () => <CommunityChallengeDetailScreen />, params: { challengeId: 'ch-1' } },
  { name: 'the Change password sheet', field: 'Confirm new password', button: 'Update password', el: () => <SettingsScreen navigation={nav} />,
    open: async (view) => fireEvent.press(await view.findByLabelText('Change password')) },
  // CHECKIN-C-M: Save is pinned under the scroll area, so the page rises as a whole.
  { name: 'the daily check-in', field: 'Check-in notes', button: 'Save check-in', el: () => <HabitsScreen initialTab="checkin" /> },
  // PROFILE-EDIT-C-M: its Save is pinned too.
  { name: 'Edit profile', field: 'Target weight in pounds', button: 'Save profile', el: () => <EditProfileScreen /> },
];
const open = async (page: Page, wrap: (el: React.ReactElement) => React.ReactElement = (el) => el): Promise<Rendered> => {
  mockParams = page.params ?? {};
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: PHONE.status, bottom: PHONE.bar, left: 0, right: 0 }, frame: { x: 0, y: 0, width: PHONE.width, height: PHONE.height } }}>
      {wrap(<QueryClientProvider client={client}>{page.el()}</QueryClientProvider>)}
    </SafeAreaProvider>,
  );
  await page.open?.(view);
  await waitFor(() => expect(find(view, page.field)).toBeTruthy());
  await act(async () => { for (let i = 0; i < 5 || client.isFetching(); i += 1) await new Promise((done) => setTimeout(done, 0)); }); // every answer is on the page
  await layOut(view, page);
  return view;
};
const EVERY = [...SCROLLS, ...RISES].map((p) => [p.name, p] as const);

const WORKOUT = SCROLLS[0];
const SPACE = RISES[0];

describe('Android: the field in use and its button come clear of the keyboard', () => {
  beforeEach(() => answerAs('android'));

  it.each(EVERY)('%s: nothing at rest, clear while the keyboard is up, back to the same place after', async (_name, page) => {
    const view = await open(page);
    const rest = drawn(view);
    const [field, button] = [paddings(view, page.field), paddings(view, page.button)];
    await emit('keyboardDidShow', SHOWN);
    expect([lifted(view, page.field, field), lifted(view, page.button, button)]).toEqual([[LIFT], [LIFT]]);
    await emit('keyboardDidHide', HIDDEN);
    expect(drawn(view)).toBe(rest);
  });

  it.each(EVERY)('%s: opened with the keyboard already up, and under the offline band, it is clear as well', async (_name, page) => {
    const rest = await open(page);
    const field = paddings(rest, page.field);
    await rest.unmount();
    pageY = 96; // the band and a bar above it: its bottom is still the bottom of the screen
    await emit('keyboardDidShow', SHOWN);
    const view = await open(page);
    expect(lifted(view, page.field, field)).toEqual([LIFT]);
  });

  it.each(SCROLLS.map((p) => [p.name, p] as const))('%s: the field and its button are in the scroll area the keyboard shortens, and one tap reaches the button', async (_name, page) => {
    const view = await open(page);
    const scroll = scrollOf(view, page.field);
    expect(scroll).toBeTruthy();
    expect(scrollOf(view, page.button)).toBe(scroll);
    expect(scroll?.props.keyboardShouldPersistTaps).toBe('handled');
  });
});

describe('iPhone: the same pages', () => {
  const up = event(PHONE.keyboardTop, LIFT);
  beforeEach(() => answerAs('ios'));

  it.each(SCROLLS.map((p) => [p.name, p] as const))('%s: the scroll area lifts itself, with no view added and nothing moved', async (_name, page) => {
    const view = await open(page);
    const scroll = scrollOf(view, page.field);
    expect(scroll?.props.automaticallyAdjustKeyboardInsets).toBe(true);
    const rest = drawn(view);
    await emit('keyboardWillShow', up);
    expect(drawn(view)).toBe(rest);
  });

  it.each(RISES.map((p) => [p.name, p] as const))("%s: React Native's own padding, nothing at rest", async (_name, page) => {
    const view = await open(page);
    const field = paddings(view, page.field);
    await emit('keyboardWillShow', up);
    expect(lifted(view, page.field, field)).toEqual([LIFT]);
    await emit('keyboardWillHide', event(PHONE.height, 0));
    expect(paddings(view, page.field)).toEqual(field);
  });

  it.each(RISES.slice(0, 2).map((p) => [p.name, p] as const))('%s: under the offline band it still sits on the keyboard', async (_name, page) => {
    const view = await open(page, (el) => <ScreenArea>{el}</ScreenArea>);
    await fireEvent(view.getByTestId('screen-area'), 'insetsChange', { nativeEvent: {
      insets: { top: 0, bottom: PHONE.bar, left: 0, right: 0 }, frame: { x: 0, y: 96, width: PHONE.width, height: PHONE.height - 96 } } });
    const field = paddings(view, page.field);
    await layOut(view, page, PHONE.height - 96, 0);
    await emit('keyboardWillShow', up);
    expect(lifted(view, page.field, field)).toEqual([LIFT]);
  });
});

// From the LS seat's LS1106.spaceGapAfterKeyboard: the page before puts the keyboard down and the space opens in that
// quarter second, when the keyboard still counts as visible and iPhone's "will hide" has already passed.
describe('iPhone: a space opened while the keyboard of the page before is going', () => {
  const [up, down] = [event(PHONE.keyboardTop, LIFT), event(PHONE.height, 0)];
  const gap = (view: Rendered) => paddingOf(find(view, 'space-chat-composer'));
  beforeEach(() => answerAs('ios'));

  const openAsItGoes = async () => {
    expect(Keyboard.isVisible()).toBe(false); // in the app the keyboard module is awake long before this page
    await emit('keyboardWillShow', up);
    await emit('keyboardDidShow', up);
    await emit('keyboardWillHide', down);
    return open(SPACE);
  };

  it('the message box keeps clear of the home indicator once the keyboard is gone', async () => {
    const view = await openAsItGoes();
    await emit('keyboardDidHide', down);
    expect(gap(view)).toBe(8 + PHONE.bar);
  });

  it('the box tapped before the old keyboard is quite gone: no second gap over the new one', async () => {
    const view = await openAsItGoes();
    await emit('keyboardWillShow', up);
    await emit('keyboardDidHide', down);
    await emit('keyboardDidShow', up);
    expect(gap(view)).toBeLessThan(PHONE.bar);
  });

  it('a space already open: the second gap goes as the keyboard is announced, before it has moved', async () => {
    const view = await open(SPACE);
    expect(gap(view)).toBe(8 + PHONE.bar);
    await emit('keyboardWillShow', up);
    expect(gap(view)).toBeLessThan(PHONE.bar);
  });

  it('a space that is left no longer listens to the keyboard', async () => {
    const heard = () => ['keyboardWillShow', 'keyboardDidShow', 'keyboardWillHide', 'keyboardDidHide'].map((name) => DeviceEventEmitter.listenerCount(name));
    const before = heard();
    const view = await open(SPACE);
    expect(heard().every((now, i) => now > before[i])).toBe(true);
    await view.unmount();
    expect(heard()).toEqual(before);
  });
});

describe.each(['android', 'ios'] as const)('the live workout on %s, 12 exercises of 5 sets', (os) => {
  const [show, hide] = os === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] : ['keyboardDidShow', 'keyboardDidHide'];
  beforeEach(() => {
    answerAs(os);
    // The workout and rest clocks draw the page every second of their own; they stand still here.
    jest.spyOn(global, 'setInterval').mockReturnValue(0 as never);
  });

  it('the header, the rest timer and Finish stay where they are; only the list between them shortens', async () => {
    const view = await open(WORKOUT);
    await fireEvent.press(view.getByTestId('set-done-11-0'));
    const fixed = ['rest-timer', 'finish-workout', 'Leave workout'];
    const rest = fixed.map((id) => paddings(view, id));
    await emit(show, SHOWN);
    expect(fixed.map((id) => paddings(view, id))).toEqual(rest);
    expect(fixed.map((id) => scrollOf(view, id))).toEqual([undefined, undefined, undefined]);
  });

  it('no row is drawn again when the keyboard opens, stays up from weight to reps, or goes; the page never scrolls itself', async () => {
    const view = await open(WORKOUT);
    expect(view.getByTestId('set-weight-11-4')).toBeTruthy();
    expect(mockDrawn.cards).toBeGreaterThanOrEqual(12);
    const moves = (['scrollTo', 'scrollToEnd'] as const).map((name) => jest.spyOn(ScrollView.prototype, name).mockClear());
    const before = { ...mockDrawn };
    await emit(show, SHOWN);
    const up = drawn(view);
    await emit(show, SHOWN); // weight to reps: the same keyboard, asked for again
    expect(drawn(view)).toBe(up);
    await emit(hide, HIDDEN);
    expect(mockDrawn).toEqual(before);
    moves.forEach((move) => expect(move).not.toHaveBeenCalled());
  });
});

describe('Android: what sits around the message box in a space', () => {
  beforeEach(() => answerAs('android'));
  const answering = { id: 'm-2', authorLabel: 'Sam Hall', body: 'Row 2' };
  const BARS: Array<[string, string, (view: Rendered) => Promise<unknown> | void, () => void]> = [
    ['the reply bar', 'Cancel reply', () => undefined, () => { mockChat.reply = answering; }],
    ['the mention list', 'space-mention-row-u-2', async (view) => {
      await fireEvent.changeText(view.getByTestId('space-chat-composer-field'), 'hi @');
      await view.findByTestId('space-mention-row-u-2');
    }, () => undefined],
    ['the messages, newest last', 'space-chat-list', () => undefined, () => undefined],
    ['a locked space', 'space-chat-no-access', () => undefined, () => { mockChat.noAccess = true; }],
  ];

  it.each(BARS)('%s: above the keyboard with the box', async (_name, id, then, set) => {
    set();
    const view = await open({ ...SPACE, field: mockChat.noAccess ? id : SPACE.field });
    await then(view);
    const rest = paddings(view, id);
    await emit('keyboardDidShow', SHOWN);
    expect(lifted(view, id, rest)).toEqual([LIFT]);
  });

  it('New messages, which floats 88 over the bottom: it floats over the lifted bottom, not over the keyboard', async () => {
    const view = await open(SPACE);
    mockChat.messages = [mockRow(4), ...(mockChat.messages as object[])];
    mockParams = { ...mockParams };
    await emit('keyboardDidShow', SHOWN); // draws the space again
    const pill = find(view, 'space-chat-pill');
    // A floating view is placed from its parent's edge, whatever that parent's padding: the lift must be one up.
    expect(parents(pill).slice(0, 2).map(paddingOf)).toEqual([0, LIFT]);
  });

  it('the newest message stays in view for a reader at the bottom: the list hangs from its newest row and is not scrolled', async () => {
    const view = await open(SPACE);
    const moves = (['scrollToOffset', 'scrollToIndex'] as const).map((name) => jest.spyOn(FlatList.prototype, name).mockClear());
    await emit('keyboardDidShow', SHOWN);
    expect(view.getByTestId('space-chat-list').props.inverted).toBe(true);
    moves.forEach((move) => expect(move).not.toHaveBeenCalled());
  });

  it.each([['opens', false], ['is already up', true]])('the box sits on the keyboard when it %s, with no second gap for the bottom bar', async (_name, already) => {
    if (already) await emit('keyboardDidShow', SHOWN);
    const view = await open(SPACE);
    const gap = () => paddingOf(find(view, 'space-chat-composer'));
    if (!already) {
      expect(gap()).toBe(8 + PHONE.bar);
      await emit('keyboardDidShow', SHOWN);
    }
    expect(gap()).toBeLessThan(PHONE.bar);
  });
});

describe('a small phone with large text: what is over the box gives way, never the box or the way out', () => {
  beforeEach(() => answerAs('android'));
  const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style as never) ?? {}) as { flex?: number; flexShrink?: number; flexGrow?: number };

  it('the messages give way first, then the mention list gets shorter and scrolls; the message box under it keeps its height', async () => {
    const view = await open(SPACE);
    await fireEvent.changeText(view.getByTestId('space-chat-composer-field'), 'hi @');
    await view.findByTestId('space-mention-row-u-2');
    expect(styleOf(find(view, 'space-chat-list')).flex).toBe(1); // no height of its own to share the squeeze with
    expect(styleOf(find(view, 'space-mention-sheet')).flexShrink).toBe(1);
    expect(styleOf(find(view, 'space-chat-composer')).flexShrink ?? 0).toBe(0);
    expect(!!scrollOf(view, 'space-mention-row-u-2')).toBe(true);
  });

  it('the Change password sheet never passes the top: both boxes and the button scroll under a title and a Close that stay', async () => {
    const view = await open(RISES[2]);
    const scroll = scrollOf(view, 'New password') as Node;
    const inIt = (id: string) => !!scroll && scrollOf(view, id) === scroll;
    expect(['New password', 'Confirm new password', 'Update password', 'Close'].map(inIt)).toEqual([true, true, true, false]);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    const sheet = parents(scroll).find((n) => n.type === 'View') as Node;
    // At rest the sheet is as tall as what it holds: the scroll area does not grow, and only the sheet may shrink.
    expect([styleOf(scroll).flexGrow, styleOf(sheet).flexShrink]).toEqual([0, 1]);
  });
});
