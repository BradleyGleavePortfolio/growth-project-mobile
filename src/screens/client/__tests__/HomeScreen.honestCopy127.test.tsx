import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { getTodayString } from '../../../utils/date';
import { StyleSheet } from 'react-native';
import { homeCells } from '../../../macros/macroDisplay';
import { lightTokens, typography } from '../../../theme/tokens';
import { withQueuedFoods } from '../../../utils/log/queuedDay';
import type { PendingFoodLog } from '../../../services/foodLogQueue';
const mockNavigate = jest.fn();
const mockHistory = jest.fn();
const mockAssignments = jest.fn();
const mockActive = jest.fn();
let mockMacroMode = 'full';
const mockUser: { id: string; coach_id: string; profile: Record<string, unknown> } = { id: 'u1', coach_id: 'c1', profile: {} };
let mockTargets: { calories: number; protein: number; carbs: number; fat: number } | null = null;
const mockSavedWorkout = {
  routineName: 'Saved strength',
  exercisesJson: '[{"exerciseId":"seed:push-001","exerciseName":"Push-up","sets":3,"reps":8}]',
  assignmentId: 'saved-assignment',
};
const mockResumeDestination = ['WorkoutTab', {
  screen: 'ActiveWorkout',
  initial: false,
  pop: true,
  params: {
    routineName: mockSavedWorkout.routineName,
    exercises: mockSavedWorkout.exercisesJson,
    assignmentId: mockSavedWorkout.assignmentId,
    resume: true,
  },
}] as const;
const mockDay = { foodLogs: [{ mealType: 'lunch' }], dailyTotals: {}, waterOz: 24,
  selectedDate: getTodayString(), hasLoadedDay: true,
  loadDayData: jest.fn(), loadProfile: jest.fn(), isLoading: false, loadError: null };
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => mockTargets }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockDay }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => mockMacroMode }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: async () => ({ data: { name: 'Bradley' } }) },
  workoutApi: { getAll: () => mockHistory() },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: () => mockAssignments() },
}));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => mockActive() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../../components/PendingInviteBanner', () => () => null);
import HomeScreen from '../HomeScreen';
import { homeDateLine } from '../homeDate';
import { featureFlags } from '../../../config/featureFlags';

// Pins EXPO_PUBLIC_FF_CLIENT_HOME_RINGS off: this file is the classic Home grid (HomeScreen.tsx:369 swaps in the rings layout).
jest.replaceProperty(featureFlags, 'clientHomeRings', false);
beforeEach(() => {
  jest.clearAllMocks();
  mockDay.foodLogs = [{ mealType: 'lunch' }];
  mockUser.coach_id = 'c1'; mockUser.profile = {}; mockTargets = null; mockMacroMode = 'full';
  mockHistory.mockResolvedValue({ data: [] });
  mockAssignments.mockResolvedValue([]);
  mockActive.mockResolvedValue(null);
});
it('keeps Messages registered on Home and reachable from More/Membership', () => {
  const read = (file: string) => require('fs').readFileSync(require.resolve(file), 'utf8');
  expect(read('../../../navigation/ClientNavigator.tsx')).toContain('name="Messages"');
  expect(read('../../../navigation/ClientNavigator.tsx')).toContain('name="Membership"');
  expect(read('../MembershipScreen.tsx')).toContain("parent.navigate('Home', { screen: 'Messages' })");
});
it.each([
  ['assigned', 'One meal logged. Foundations is ready.', 'Start Foundations',
    ['WorkoutAssignmentDetail', { assignmentId: 'pending-assignment' }]],
  ['active', 'One meal logged. A workout is in progress.', 'Resume workout', mockResumeDestination],
  ['active-only', 'One meal logged. A workout is in progress.', 'Resume workout', mockResumeDestination],
  ['active-assigned', 'One meal logged. A workout is in progress.', 'Resume workout', mockResumeDestination],
  ['done', 'One meal logged. Workout complete.', 'Open Train', ['WorkoutTab', { screen: 'WorkoutMain', pop: true }]],
  ['empty', 'One meal logged.', 'Log a meal', ['Log', { screen: 'FoodDay', pop: true }]],
  ['coachless', 'One meal logged.', 'Log a meal', ['Log', { screen: 'FoodDay', pop: true }]],
] as const)('%s: truthful line and a CTA that opens what it names', async (state, line, label, destination) => {
  if (state === 'assigned' || state === 'done' || state === 'active-assigned') mockAssignments.mockResolvedValue([
    { id: 'pending-assignment', completed_at: null, workout_plan: { name: 'Foundations' } },
  ]);
  if (state === 'active' || state === 'active-assigned') {
    mockHistory.mockResolvedValue({ data: [{ date: '2026-09-01' }] });
  }
  if (state.startsWith('active')) mockActive.mockResolvedValue({ session: mockSavedWorkout });
  if (state === 'done') mockHistory.mockResolvedValue({ data: [{ date: getTodayString() }] });
  if (state === 'coachless') mockUser.coach_id = '';
  await render(<HomeScreen />);
  expect(await screen.findByText(line)).toBeTruthy();
  const button = await screen.findByLabelText(label);
  await fireEvent.press(button);
  expect(mockNavigate).toHaveBeenCalledWith(...destination);
  if (label !== 'Log a meal') {
    expect(button.props.accessibilityHint).toBe(label === 'Resume workout'
      ? 'Opens your saved workout' : label === 'Open Train' ? 'Opens Train' : 'Opens the assigned workout');
  }
  expect(screen.queryByText(/One workout to go|Explore the app/)).toBeNull();
  // B25: Home never offers a coach action to a client without a coach.
  if (state === 'coachless') expect(screen.queryByText(/coach/i)).toBeNull();
});
it('opens the first unfinished assignment, not a completed workout or a different plan', async () => {
  mockAssignments.mockResolvedValue([
    { id: 'completed-assignment', completed_at: 'done', workout_plan: { name: 'Finished' } },
    { id: 'next-assignment', completed_at: null, workout_plan: { name: '  Next session  ' } },
    { id: 'later-assignment', completed_at: null, workout_plan: { name: 'Later session' } },
  ]);
  await render(<HomeScreen />);
  await fireEvent.press(await screen.findByLabelText('Start Next session'));
  expect(mockNavigate).toHaveBeenCalledWith('WorkoutAssignmentDetail', { assignmentId: 'next-assignment' });
});
it.each(['history', 'assignments'] as const)('keeps Train reachable when the %s read fails', async (failedRead) => {
  (failedRead === 'history' ? mockHistory : mockAssignments).mockRejectedValueOnce(new Error('Offline'));
  await render(<HomeScreen />);
  await fireEvent.press(await screen.findByLabelText('Open Train'));
  expect(mockNavigate).toHaveBeenCalledWith('WorkoutTab', { screen: 'WorkoutMain', pop: true });
  expect(screen.queryByText(/is ready|Workout complete/)).toBeNull();
});
it.each([false, true])('profile copy reflects coach plan presence: %s', async (hasPlan) => {
  mockAssignments.mockResolvedValue(hasPlan ? [{ completed_at: 'done', workout_plan: { name: 'Foundations' } }] : []);
  await render(<HomeScreen />);
  await screen.findByLabelText('Log a meal');
  expect(screen.getByText(hasPlan ? /so your plan reflects you/ : /to set daily targets/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Complete your profile/));
  expect(mockNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'EditProfile', initial: false });
});
// B29 (SHOTS-134B e): every answer saved except the named ones; the sentence says what they change.
const savedProfile = {
  sex: 'female', dob: '1992-04-15', target_weight: 150, diet_type: 'omnivore', workout_days_per_week: 3,
  gym_membership: 'yes_regular', current_weight: 160, height_cm: 168, activity_level: 'moderate',
  primary_goal: 'maintain', diet_restrictions: [] as string[],
};
it.each([
  ['allergies, targets shown', 'diet_restrictions', true,
    'Add allergies and restrictions so food suggestions take them into account.', 'allergies and restrictions'],
  ['allergies, no targets yet', 'diet_restrictions', false,
    'Add allergies and restrictions so food suggestions take them into account.', 'allergies and restrictions'],
  ['height, no targets yet', 'height_cm', false, 'Add height to set daily targets.', 'height'],
  ['height, targets shown', 'height_cm', true, 'Add height to your profile.', 'height'],
] as const)('B29 %s: sentence case, claims targets only when they depend on it, opens Edit profile', async (_s, field, targets, line, missing) => {
  mockUser.profile = Object.fromEntries(Object.entries(savedProfile).filter(([key]) => key !== field));
  if (targets) mockTargets = { calories: 1789, protein: 150, carbs: 185, fat: 50 };
  await render(<HomeScreen />);
  await screen.findByLabelText('Log a meal');
  expect(screen.getByText(line)).toBeTruthy();
  expect(screen.queryByText(/Add Allergies/)).toBeNull();
  const row = screen.getByLabelText(`Complete your profile. Missing ${missing}.`);
  expect(screen.getByText('91% complete')).toBeTruthy();
  await fireEvent.press(row);
  expect(mockNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'EditProfile', initial: false });
});
it.each([['simple', 0], ['full', 24]] as const)('keeps coachless actions in %s mode with %s oz', async (mode, oz) => {
  mockUser.coach_id = ''; mockMacroMode = mode;
  mockDay.waterOz = oz;
  await render(<HomeScreen />);
  await screen.findByLabelText('Log a meal');
  expect(screen.getByText(`${oz} oz`)).toBeTruthy();
  // B25: no coach, so no coach entry (it used to open an empty Messages thread).
  expect(screen.queryByTestId('home-message-coach')).toBeNull();
  for (const [label, destination] of [['home-notification-bell', 'NotificationCenter'],
    ['Log a meal to see your protein', 'Log'], [mode === 'simple' ? 'Log a meal to see your calories' : 'Log a meal to see your carbs', 'Log'], ...(mode === 'full' ? [['Log a meal to see your fat', 'Log']] : [])]) {
    await fireEvent.press(label.startsWith('home-') ? screen.getByTestId(label) : screen.getByLabelText(label));
    expect(mockNavigate).toHaveBeenLastCalledWith(destination, ...(destination === 'Log' ? [{ screen: 'FoodDay', pop: true }] : []));
  }
  await act(async () => screen.getByTestId('home-scroll').props.refreshControl.props.onRefresh());
  for (const load of [mockDay.loadDayData, mockDay.loadProfile]) expect(load).toHaveBeenCalledTimes(2);
});

it.each(['simple', 'full'] as const)('keeps every %s metric in one hairline row with serif tabular figures', async (mode) => {
  mockMacroMode = mode;
  await render(<HomeScreen />);
  await screen.findByLabelText('Log a meal');
  const row = screen.getByTestId(mode === 'simple' ? 'home-number-grid-simple' : 'home-number-grid');
  expect(StyleSheet.flatten(row.props.style)).toMatchObject({
    flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
  });
  expect(StyleSheet.flatten(row.props.style).flexWrap).not.toBe('wrap');
  for (const cell of homeCells(mode)) {
    expect(screen.getByText(cell)).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId(`home-value-${cell}`).props.style)).toMatchObject({
      fontFamily: typography.h2.fontFamily, fontVariant: ['tabular-nums'],
    });
  }
  expect(StyleSheet.flatten(screen.getByTestId('home-date').props.style).fontFamily).toBe(typography.eyebrow.fontFamily);
  // B34: weekday, day and month in the phone's locale; no "the eighth." ordinal words.
  expect(screen.getByTestId('home-date').props.children).toBe(homeDateLine(new Date()));
  expect(screen.getByTestId('home-date').props.children).not.toMatch(/\bthe\b|\.$/);
  expect(StyleSheet.flatten(screen.getByText('One meal logged.').props.style).fontFamily).toBe(typography.h1.fontFamily);
  expect(StyleSheet.flatten(screen.getByTestId('home-explore-cta').props.style)).toMatchObject({
    backgroundColor: lightTokens.accent, minHeight: 44,
  });
  const home = require('fs').readFileSync(require.resolve('../HomeScreen.tsx'), 'utf8');
  expect(home).not.toContain('marginTop: 96');
  const sections = ['<DunningBanner', '<CoachlessHomeSlot part="roman"', '<PendingInviteBanner', '<PushPermissionCard',
    '<ProfileNudge', '<CoachIntroductionBanner', '<FullMacrosIntroCard', '<TutorialHomeSlot', '<HolisticInsightsTile'];
  const positions = sections.map((section) => home.indexOf(section));
  expect(positions.every((position) => position > 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
});

// LS-931R2B: the real day join retains refused rows for removal, but they count in nothing.
it.each([
  ['waiting only', [false], 'One meal logged.'],
  ['refused only', [true], null],
  ['waiting lunch and refused snack', [false, true], 'One meal logged.'],
  ['two refused meals', [true, true], null],
] as const)('%s: Home counts only meals that count in the food day', async (_name, parked, expected) => {
  const queue: PendingFoodLog[] = parked.map((refused, i) => ({
    id: `ls931-home-${i}`, createdAt: Date.now(), kind: 'search',
    foodItemId: `food-${i}`,
    shown: { name: `Food ${i}`, calories: 150, protein_g: 10, carbs_g: 20, fat_g: 4 },
    log: { date: getTodayString(), meal_type: i === 0 ? 'lunch' : 'snack', quantity_multiplier: 1 },
    ...(refused ? { parkedAt: Date.now() } : {}),
  }));
  const joined = withQueuedFoods([], { calories: 0, protein: 0, carbs: 0, fat: 0 }, queue, getTodayString(), mockUser.id);
  expect(joined.foodLogs).toHaveLength(queue.length);
  expect(joined.dailyTotals.calories).toBe(parked.filter((v) => !v).length * 150);
  mockDay.foodLogs = joined.foodLogs;
  await render(<HomeScreen />);
  await screen.findByLabelText('Log a meal');
  if (expected) expect(screen.getByText(expected)).toBeTruthy();
  else expect(screen.queryByText(/meals? logged\./)).toBeNull();
});
