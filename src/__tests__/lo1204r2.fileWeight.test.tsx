/**
 * LO lens, round 2 of growth-project-mobile#1204: "Weight" in the coach's file of a client. The server's profile keeps the
 * weight of sign-up (or of Edit profile); a weigh-in goes to its own table and never into the profile (its weight.service.ts).
 * The file's one read, GET /coach/clients/:id/summary, carries both: `profile.current_weight_lbs` and `weight_logs`, newest first.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import { coachApi } from '../services/api';
import { SIGNED_UP } from '../lib/__fixtures__/savedProfileRows';
import { bucketDateLocal } from '../utils/date';

jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: false } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), mediumImpact: jest.fn(), softImpact: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default, semanticColors: jest.requireActual('../theme/tokens').lightTokens }) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../services/api', () => ({ coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn(), getClientWeek: jest.fn(), getClients: jest.fn() } }));
jest.mock('../services/commandCenterApi', () => ({ commandCenterApi: { dismissAlert: jest.fn() } }));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
jest.mock('../components/coach/CoachAiSection', () => () => null);
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../screens/coach/client-detail/ProfileRow', () => ({ ProfileRow: ({ label, value }: { label: string; value: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { testID: label }, value) }));
jest.mock('../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }) }));
jest.mock('../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({}) }));
jest.mock('../lib/money/headCoachRole', () => ({ useHeadCoachHandlesMoney: () => false }));
jest.mock('../screens/coach/client-detail/useNudgeGate', () => ({ useNudgeGate: () => ({ open: false, closed: false, reload: async () => undefined, close: () => false }) }));
jest.mock('../screens/coach/client-detail/useThisWeek', () => ({ useThisWeek: () => ({ read: { kind: 'loading' }, refresh: async () => undefined, retry: () => undefined }) }));
jest.mock('../screens/coach/client-detail/WorkoutsTab', () => ({ WorkoutsTab: () => null }));
jest.mock('../screens/coach/client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../screens/coach/client-detail/TimelineTab', () => ({ TimelineTab: () => null }));
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: () => null }));
jest.mock('../screens/coach/client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: () => null }));
jest.mock('../screens/coach/client-detail/WeeklySummaryTab', () => ({ WeeklySummaryTab: () => null }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${bucketDateLocal(d)}T00:00:00.000Z`; };
const weighIn = (id: string, weight_lbs: number, n: number) => ({ id, user_id: 'client-test', date: daysAgo(n), weight_lbs, notes: null });
async function file(profile: object, weight_logs: object[]) {
  (coachApi.getClients as jest.Mock).mockResolvedValue({ data: [{ id: 'client-test', name: 'Sam Rivera', role: 'student', archived_at: null }] });
  (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { client_name: 'Sam Rivera', profile, today: {}, weight_logs, open_safety_alert: null } });
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined };
  const view = await render(<ClientDetailScreen {...({ navigation, route: { params: { clientId: 'client-test', clientName: 'Sam Rivera', initialTab: 'summary' } } } as any)} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return view;
}
const rowOf = (view: Awaited<ReturnType<typeof file>>) => ['Weight', 'Profile weight'].flatMap((label) => (view.queryByTestId(label) ? [`${label}: ${view.getByTestId(label).props.children}`] : []));
const PROFILE = { ...SIGNED_UP, current_weight_lbs: 200 };
const logged = (w: object, at: string) => ({ ...w, logged_at: `${daysAgo(0).slice(0, 10)}T${at}:00.000Z` });

it.each<[string, object, object[], string]>([
  ['no weigh-in at all', PROFILE, [], 'Profile weight: 200 lbs'],
  ['one today', PROFILE, [weighIn('a', 182, 0)], 'Weight: 182 lbs'],
  ['an older day entered late, first in the answer', PROFILE, [weighIn('late', 199, 9), weighIn('a', 182, 0)], 'Weight: 182 lbs'],
  ['today taken away again', PROFILE, [weighIn('old', 188, 12)], 'Weight: 188 lbs'],
  ['kilos: 82.5 kg is kept as 181.8810 pounds', PROFILE, [weighIn('kg', 181.881, 1)], 'Weight: 181.9 lbs'],
  ['sign-up not finished, no weigh-in', { ...PROFILE, onboardingCompleted: false, dietary_pattern: null }, [], 'Profile weight: 200 lbs'],
  ['sign-up not finished, no number', { ...PROFILE, onboardingCompleted: false, current_weight_lbs: null }, [], 'Weight: \u2014'],
])('LO2-8 the row about weight says what its number is: %s', async (_, profile, logs, expected) => {
  expect(rowOf(await file(profile, logs))).toEqual([expected]);
});

it.each([['the later one first', true], ['the earlier one first', false]])('LO2-9 two weigh-ins on one day, %s in the answer: the one entered last is the newest', async (_, laterFirst) => {
  const [morning, evening] = [logged(weighIn('m', 128, 0), '07:00'), logged(weighIn('e', 182, 0), '19:00')]; // a slip of the finger, put right by a second entry
  expect(rowOf(await file(PROFILE, laterFirst ? [evening, morning] : [morning, evening]))).toEqual(['Weight: 182 lbs']);
});
