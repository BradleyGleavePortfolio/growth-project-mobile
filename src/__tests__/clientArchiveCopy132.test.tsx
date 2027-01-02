import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render, renderHook, waitFor, within } from '@testing-library/react-native';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import { useClientDetailData } from '../screens/coach/client-detail/useClientDetailData';
import { useCoachStore } from '../store/coachStore';
import { coachApi } from '../services/api';
import type { Props } from '../screens/coach/client-detail/types';
import { testColors } from '../screens/client/wearables/recoveryTestColors';
import { layout } from '../theme/tokens';

jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: { name: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, name) }));
jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(actual),
    RefreshControl: { enumerable: true, value: ({ onRefresh }: { onRefresh: () => void }) =>
      jest.requireActual('react').createElement(actual.View, { accessible: true, accessibilityLabel: 'Refresh client', onRefresh }) },
  });
});
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test' }) }));
let mockPaymentsOn = false;
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({
  isLoading: false, flags: { coach_payment_actions: mockPaymentsOn },
}) }));
jest.mock('../config/featureFlags', () => ({ featureFlags: {} }));
jest.mock('../services/api', () => ({ coachApi: {
  getClientSummary: jest.fn(), getClients: jest.fn(), archiveClient: jest.fn(), unarchiveClient: jest.fn(),
} }));
let mockShowSummary = false;
jest.mock('../screens/coach/client-detail/SummaryTab', () => ({
  SummaryTab: (props: object) => mockShowSummary
    ? jest.requireActual('react').createElement(jest.requireActual('../screens/coach/client-detail/SummaryTab').SummaryTab, props)
    : null,
}));
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null }) }));
jest.mock('../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({}) }));
jest.mock('../lib/money/headCoachRole', () => ({ useHeadCoachHandlesMoney: () => false }));
jest.mock('../components/coach/CoachAiSection', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/coach/ai-entry/AdjustForClient', () => ({
  AdjustForClientEntry: ({ onOpened }: { onOpened: (id: string) => void }) =>
    jest.requireActual('react').createElement(jest.requireActual('react-native').Button, {
      title: 'Open client copy', onPress: () => onOpened('copied-plan-test'),
    }),
}));
jest.mock('../screens/coach/client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: () => null }));
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: () => null }));
jest.mock('../screens/coach/client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: () => null }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const summary = { client_name: 'Test client', profile: { primaryGoal: 'Build strength' }, today: {}, consent: {} };
let archived = false;
const row = () => ({
  id: 'client-test', name: 'Test client', role: 'student',
  archived_at: archived ? '2026-10-08T09:00:00Z' : null,
});
const navigate: Props['navigation']['navigate'] = jest.fn();
const goBack: Props['navigation']['goBack'] = jest.fn();
const props: Props = {
  navigation: { navigate, goBack } as Props['navigation'],
  route: { key: 'detail-test', name: 'ClientDetail', params: { clientId: 'client-test', clientName: 'Test client' } },
};
const archive = coachApi.archiveClient as jest.Mock;
const unarchive = coachApi.unarchiveClient as jest.Mock;
const clients = coachApi.getClients as jest.Mock;
const confirm = () => {
  const call = jest.mocked(Alert.alert).mock.calls.find(([title]) => title === 'Archive this client?');
  expect(call).toBeDefined();
  return call!;
};

beforeEach(() => {
  jest.clearAllMocks();
  archived = false;
  mockPaymentsOn = false;
  mockShowSummary = false;
  useCoachStore.getState().reset();
  (coachApi.getClientSummary as jest.Mock).mockReset().mockResolvedValue({ data: summary });
  clients.mockReset().mockImplementation(async () => ({ data: [row()] }));
  archive.mockReset().mockImplementation(async () => { archived = true; return { data: row() }; });
  unarchive.mockReset().mockImplementation(async () => { archived = false; return { data: row() }; });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it('an ID-only app link uses the scoped summary name rather than a blank client heading', async () => {
  const view = await render(<ClientDetailScreen {...props} route={{
    ...props.route, params: { clientId: 'client-test', clientName: '' },
  }} />);
  expect(await view.findByText('Test client')).toBeTruthy();
});

it.each([
  ['Christopher Martinez', false],
  ['Jessica Richardson', false],
  ['Christopher Martinez', true],
  ['Jessica Richardson', true],
  ['Christopher Martinez Richardson', true],
] as const)('FIX762: %s has a separate identity row (archived %s), retaining header destinations', async (clientName, isArchived) => {
  archived = isArchived;
  (coachApi.getClientSummary as jest.Mock).mockResolvedValueOnce({
    data: { ...summary, profile: { primaryGoal: 'lose_moderate' } },
  });
  const params = { ...props.route.params, clientName };
  const view = await render(<ClientDetailScreen {...props} route={{ ...props.route, params }} />);
  const action = await view.findByLabelText(isArchived ? 'Unarchive client' : 'Archive client');
  const identity = within(view.getByTestId('client-file-header-identity'));
  expect(identity.getByText(clientName).props.numberOfLines).toBeUndefined();
  expect(identity.getByText(`${isArchived ? 'Archived' : 'Active'} client · lose moderate`).props.numberOfLines).toBeUndefined();
  expect(identity.queryByLabelText('Open messages')).toBeNull();
  const actions = within(view.getByTestId('client-file-header-actions'));
  expect(actions.getByLabelText(isArchived ? 'Unarchive client' : 'Archive client')).toBe(action);
  await fireEvent.press(actions.getByLabelText('Open messages'));
  expect(navigate).toHaveBeenCalledWith('ClientMessages', params);
  await fireEvent.press(actions.getByText('arrow-back'));
  expect(goBack).toHaveBeenCalledTimes(1);
});

// UIFIX-BACKLABEL: the flag-off file header's Back is a named button, so VoiceOver and TalkBack say "Back" ("Back" is
// the Style C masthead's existing label, client-detail/StyleCFile.tsx:38), and it still goes back.
it('UIFIX-BACKLABEL: the header Back is announced as the "Back" button and goes back', async () => {
  const view = await render(<ClientDetailScreen {...props} />);
  const actions = within(await view.findByTestId('client-file-header-actions'));
  await fireEvent.press(actions.getByRole('button', { name: 'Back' }));
  expect(goBack).toHaveBeenCalledTimes(1);
});

// FILEHEAD-44: every control in the file header is itself at least 44 by 44 pt (owner minimum), not a smaller box
// stretched by hitSlop, and each still reaches its destination.
it('FILEHEAD-44: Back, Open messages and Archive client are full 44 pt frames that keep their destinations', async () => {
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByLabelText('Archive client');
  const actions = within(view.getByTestId('client-file-header-actions'));
  for (const name of ['Back', 'Open messages', 'Archive client']) {
    const button = actions.getByRole('button', { name });
    const s = StyleSheet.flatten(button.props.style);
    const frame = [Math.max(Number(s.width ?? 0), Number(s.minWidth ?? 0)), Math.max(Number(s.height ?? 0), Number(s.minHeight ?? 0))];
    expect([name, frame.every((side) => side >= layout.touchMin), button.props.hitSlop]).toEqual([name, true, undefined]);
    await fireEvent.press(button);
  }
  expect(goBack).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith('ClientMessages', props.route.params);
  expect(confirm()).toBeDefined();
});

it('the Workouts tab has the way to the workouts, no second one on Summary, and its builder path carries the client and copied plan', async () => {
  mockShowSummary = true;
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByLabelText('Review client macros');
  expect(view.queryByLabelText('Open client workouts')).toBeNull();
  await fireEvent.press(view.getByRole('tab', { name: 'Workouts' }));
  expect(view.getByText('Recent workouts')).toBeTruthy();
  expect(navigate).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText('Open client copy'));
  expect(navigate).toHaveBeenCalledWith('CoachWorkoutBuilder', {
    planId: 'copied-plan-test', openAi: true, clientId: 'client-test', clientName: 'Test client',
  });
});

it('uses the roster archive status when the current summary has no client object', async () => {
  archived = true;
  await useCoachStore.getState().loadClients('coach-test', 'archived');
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors, 'coach-test'));
  await act(async () => { await result.current.loadData(); });
  expect(summary).not.toHaveProperty('client');
  expect(result.current.isArchived).toBe(true);
  expect(clients).toHaveBeenCalledTimes(1);
});

it('reads the existing authorized roster when a client opens without a cached row', async () => {
  archived = true;
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors, 'coach-test'));
  await waitFor(() => expect(result.current.isArchived).toBe(true));
  expect(clients).toHaveBeenCalledWith('all', undefined, 50);
});

it('an archived client shows the real state and Unarchive, retaining the goal and message route', async () => {
  archived = true;
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByLabelText('Unarchive client');
  expect(view.getByText('Archived client · Build strength')).toBeTruthy();
  expect(view.queryByLabelText('Archive client')).toBeNull();
  await fireEvent.press(view.getByText('chatbubble-outline'));
  expect(props.navigation.navigate).toHaveBeenCalledWith('ClientMessages', props.route.params);
  await fireEvent.press(view.getByLabelText('Unarchive client'));
  expect(unarchive).toHaveBeenCalledWith('client-test');
  expect(archive).not.toHaveBeenCalled();
  expect(view.getByLabelText('Archive client')).toBeTruthy();
});

it('warns before archiving with payments off, keeps Cancel safe, and refreshes the verified archive state', async () => {
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByLabelText('Archive client');
  await fireEvent.press(view.getByLabelText('Archive client'));
  expect(archive).not.toHaveBeenCalled();
  const [, body, buttons] = confirm();
  expect(body).toContain('It does not stop recurring payments.');
  expect(body).toContain('payments continue');
  expect(body).toContain('End my plan in Your plans');
  expect(body).not.toContain('Manage billing in Payments');
  await act(async () => { buttons?.find((button) => button.style === 'cancel')?.onPress?.(); });
  expect(archive).not.toHaveBeenCalled();
  await act(async () => { await buttons?.find((button) => button.text === 'Archive client')?.onPress?.(); });
  expect(archive).toHaveBeenCalledWith('client-test');
  expect(view.getByLabelText('Unarchive client')).toBeTruthy();
  await fireEvent(view.getByLabelText('Refresh client'), 'refresh');
  expect(view.getByLabelText('Unarchive client')).toBeTruthy();
  expect(view.getByText('Archived client · Build strength')).toBeTruthy();
});

it('mentions the separate coach Payments controls only when their server flag is on', async () => {
  mockPaymentsOn = true;
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByLabelText('Archive client');
  await fireEvent.press(view.getByLabelText('Archive client'));
  expect(confirm()[1]).toContain('Manage billing in Payments');
  expect(archive).not.toHaveBeenCalled();
});

it('does not label an unknown archive status active and recovers through the existing refresh action', async () => {
  clients.mockRejectedValueOnce(new Error('Network Error'));
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByText('Client archive status could not load. Pull down to try again.');
  expect(view.queryByLabelText('Archive client')).toBeNull();
  expect(view.queryByText(/Active client/)).toBeNull();
  expect(view.getByText('Build strength')).toBeTruthy();
  await fireEvent(view.getByLabelText('Refresh client'), 'refresh');
  await view.findByLabelText('Archive client');
});

it('a failed confirmed archive retains the active state and never reports success', async () => {
  archive.mockRejectedValueOnce(new Error('Network Error'));
  const view = await render(<ClientDetailScreen {...props} />);
  await view.findByLabelText('Archive client');
  await fireEvent.press(view.getByLabelText('Archive client'));
  await act(async () => { await confirm()[2]?.find((button) => button.text === 'Archive client')?.onPress?.(); });
  expect(view.getByLabelText('Archive client')).toBeTruthy();
  expect(view.queryByLabelText('Unarchive client')).toBeNull();
  expect(Alert.alert).not.toHaveBeenCalledWith('Archived', expect.any(String));
});
