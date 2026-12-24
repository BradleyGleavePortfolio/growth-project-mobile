/**
 * LO lens, round 1 of growth-project-mobile#1204: "Weight" in the coach's file of a client. The server's profile keeps the
 * weight of sign-up (or of Edit profile); a weigh-in goes to its own table and never into the profile (its weight.service.ts).
 * The file's one read, GET /coach/clients/:id/summary, carries both: `profile.current_weight_lbs` and `weight_logs`, newest first.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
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
const weight = (view: Awaited<ReturnType<typeof file>>) => String(view.getByTestId('Weight').props.children);

it('no weigh-in yet: the weight of sign-up (holds today)', async () => {
  expect(weight(await file({ ...SIGNED_UP, current_weight_lbs: 200 }, []))).toBe('200 lbs');
});

it('B2 a client who signed up at 200 and weighed in at 182 yesterday does not stand in the file at 200', async () => {
  const view = await file({ ...SIGNED_UP, current_weight_lbs: 200 }, [weighIn('w2', 182, 1), weighIn('w1', 191.5, 20)]);
  const summary = weight(view);
  await fireEvent.press(view.getByLabelText('Progress'));
  expect(view.getByText('Latest')).toBeTruthy(); // the same file, one tab on
  expect(view.getAllByText('182').length).toBe(1);
  expect(summary).not.toBe('200 lbs');
});
