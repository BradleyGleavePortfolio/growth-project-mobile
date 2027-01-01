/**
 * A nudge in two taps: the form opens with a sentence picked, Send sends that one. Every sentence fits any client, the
 * first only one with nothing logged for three days; the coach can change it or write another; the title is the coach's own first
 * name from the account. On the client lists (useLookupNudge) and on the client's page (ClientDetailScreen).
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockSend = jest.fn();
let mockSummary: object = {};
jest.mock('../../../../services/api', () => ({ coachApi: {
  sendNudge: (...a: unknown[]) => mockSend(...a),
  getClientSummary: async () => ({ data: { client_name: 'Marcus Webb', profile: {}, today: {}, consent: {}, ...mockSummary } }),
  getClientTimeline: async () => ({ data: { meals: [], checkIns: [], weights: [] } }),
  getClientWeek: async () => ({ data: { week_start: '2027-01-04', today: '2027-01-05', assignments: [] } }),
  getClients: async () => ({ data: [{ id: 'c1', name: 'Marcus Webb', role: 'student', archived_at: null }] }),
} }));
let mockCoach: object | null = null;
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockCoach }));
jest.mock('../../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), mediumImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../../../../theme/tokens').default,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../components/messaging/ConversationClosed', () => ({
  ...jest.requireActual('../../../../components/messaging/ConversationClosed'),
  useConversationClosed: () => ({ closed: false, close: () => false }), useClosedBy: () => null,
}));
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../../components/coach/useDraftLook', () => ({ useDraftLook: () => undefined }));
jest.mock('../useNudgeGate', () => ({ useNudgeGate: () => ({ open: true, closed: false, by: null, reload: async () => undefined, close: () => false }) }));
jest.mock('../SummaryTab', () => ({ SummaryTab: ({ onOpenNudge }: { onOpenNudge?: () => void }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { onPress: onOpenNudge }, 'open-nudge') }));
for (const tab of ['FoodLogReviewSection', 'WorkoutsTab', 'TimelineTab', 'ProgressTab', 'HealthFitnessTab', 'SleepRecoveryTab', 'WeeklySummaryTab']) {
  jest.doMock(`../${tab}`, () => ({ [tab]: () => null }));
}
jest.mock('../../../../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../../../../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

import { useCoachStore } from '../../../../store/coachStore';
import type { RosterClient } from '../../../../utils/coach/clientRoster';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { useLookupNudge } from '../../lookup/useLookupNudge';
/* eslint-disable-next-line @typescript-eslint/no-var-requires */
const ClientDetailScreen = require('../../ClientDetailScreen').default;

const AWAY = 'Marcus, I have not seen you here in a while. How are you?';
const WORKOUT = 'Ready for a short workout today?';
const WAY = 'Is anything in the way? One line back is enough.';
const colors = jest.requireActual('../../../client/wearables/recoveryTestColors').testColors as ThemeColors;
/** With a day in `lastActiveOn` he has trained before: on December 20, unless `extra` says otherwise. */
const marcus = (lastActiveOn: string | null | undefined, extra: object = {}) => ({
  id: 'c1', firstName: 'Marcus', lastName: 'Webb', email: 'marcus@example.org', createdAt: '2026-07-03T09:00:00.000Z',
  ...(lastActiveOn === undefined ? {} : { activity: { lastActiveOn, checkInsToReview: null, ...(lastActiveOn ? { lastWorkoutOn: '2026-12-20' } : {}) } }), ...extra,
}) as unknown as RosterClient;

const week = (workout: boolean) => ({ day: 3, signedUp: true, plan: workout, workout, meal: true, stuck: null, messagedOn: null });

/** The form on a list, as Needs you, the search rows and the quick look open it. */
function List({ client }: { client: RosterClient }) {
  const nudge = useLookupNudge(colors, () => 'open', () => undefined, false);
  return <><Text onPress={() => nudge.open(client)}>open-nudge</Text>{nudge.modal}</>;
}
const onList = async (client: RosterClient) => { await render(<List client={client} />); await fireEvent.press(screen.getByText('open-nudge')); };
const onPage = async (client?: RosterClient) => {
  useCoachStore.setState({ clients: client ? [client] : [] });
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), push: jest.fn(), isFocused: () => true, addListener: () => () => undefined };
  await render(<ClientDetailScreen navigation={navigation} route={{ key: 'k', name: 'ClientDetail', params: { clientId: 'c1', clientName: 'Marcus Webb', initialTab: 'summary' } }} />);
  await fireEvent.press(await screen.findByText('open-nudge'));
};
const offered = () => screen.getAllByRole('radio').map((r) => r.props.accessibilityLabel);
const picked = () => screen.getAllByRole('radio').filter((r) => r.props.accessibilityState.checked).map((r) => r.props.accessibilityLabel);

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 5, 10, 0), doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
  mockSend.mockReset().mockResolvedValue({});
  mockCoach = { id: 'coach-1', name: 'Sam Carter', email: 'sam@example.org' };
  mockSummary = {};
  useCoachStore.getState().reset();
});
afterEach(() => jest.useRealTimers());

describe.each([['on a list', onList], ['on the client\'s page', onPage]] as const)('%s', (_, open) => {
  it('opens with the first sentence picked and sends nothing until Send; two fast taps send it once, from the coach by name', async () => {
    await open(marcus('2026-12-24'));
    expect(screen.getByText('Nudge Marcus')).toBeTruthy();
    expect(screen.getByText('Last logged 12 days ago')).toBeTruthy();
    expect([offered(), picked()]).toEqual([[AWAY, WORKOUT, WAY], [AWAY]]);
    await fireEvent.press(screen.getByLabelText(WORKOUT));
    expect(picked()).toEqual([WORKOUT]);
    expect(mockSend).not.toHaveBeenCalled();
    let done: (v: unknown) => void = () => undefined;
    mockSend.mockImplementation(() => new Promise((yes) => { done = yes; }));
    const { onClick } = screen.getByLabelText('Send nudge').props;
    await act(async () => { for (let i = 0; i < 2; i += 1) onClick({ stopPropagation: () => undefined }); });
    await act(async () => done({}));
    expect(mockSend.mock.calls).toEqual([['c1', { title: 'From Sam', body: WORKOUT }]]);
    expect(screen.queryByText('Nudge Marcus')).toBeNull();
  });

  it('"Write your own" starts from the picked sentence, which can be changed; the coach can go back to the sentences and find the words again', async () => {
    await open(marcus('2026-12-24'));
    await fireEvent.press(screen.getByLabelText(WAY));
    await fireEvent.press(screen.getByLabelText('Write your own'));
    expect(screen.getByLabelText('Nudge message').props.value).toBe(WAY);
    await fireEvent.changeText(screen.getByLabelText('Nudge message'), 'Is anything in the way, Marcus?');
    await fireEvent.press(screen.getByLabelText('Pick a sentence'));
    expect(picked()).toEqual([WAY]);
    await fireEvent.press(screen.getByLabelText('Write your own'));
    await fireEvent.changeText(screen.getByLabelText('Nudge message'), '  ');
    await fireEvent.press(screen.getByLabelText('Send nudge'));
    expect(screen.getByText('Write the message first.')).toBeTruthy();
    expect(mockSend).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Nudge message'), 'See you Thursday, Marcus.');
    await fireEvent.press(screen.getByLabelText('Send nudge'));
    expect(mockSend.mock.calls).toEqual([['c1', { title: 'From Sam', body: 'See you Thursday, Marcus.' }]]);
  });

  it.each([
    ['logged three days ago', marcus('2027-01-02'), [AWAY, WORKOUT, WAY]],
    ['logged two days ago', marcus('2027-01-03'), [WORKOUT, WAY]],
    ['logged yesterday', marcus('2027-01-04'), [WORKOUT, WAY]],
    ['logged today', marcus('2027-01-05'), [WORKOUT, WAY]],
    ['nothing logged yet: no day is known', marcus(null), [WAY]],
    ['a day the server does not say', marcus(undefined), [WAY]],
    ['the list was read yesterday: they may have logged since', marcus('2026-12-24', { readOn: '2027-01-04' }), [WORKOUT, WAY]],
    ['trained today: no "Ready for a short workout today?"', marcus('2027-01-05', { activity: { lastActiveOn: '2027-01-05', lastWorkoutOn: '2027-01-05', checkInsToReview: null } }), [WAY]],
    ['after the first week, logs food and has never trained (may still wait for the physician, or has no program)', marcus('2027-01-04', { firstWeek: null, activity: { lastActiveOn: '2027-01-04', checkInsToReview: null } }), [WAY]],
    ['in the first week, with no workout done (no program yet, or the physician is asked first)', marcus('2027-01-05', { firstWeek: week(false) }), [WAY]],
    ['in the first week, and has trained', marcus('2027-01-04', { firstWeek: week(true) }), [WORKOUT, WAY]],
  ])('%s', async (_case, client, sentences) => {
    await open(client);
    expect([offered(), picked()]).toEqual([sentences, [sentences[0]]]);
  });
});

it("the client's page, opened before the list is loaded: nothing is known, no workout is offered", async () => {
  await onPage(undefined);
  expect([offered(), picked()]).toEqual([[WAY], [WAY]]);
});

it('no name, no name in the words: a client saved as an address, a coach without a name', async () => {
  mockCoach = { id: 'coach-1', name: 'sam@example.org', email: 'sam@example.org' };
  await onList(marcus('2026-12-24', { firstName: 'marcus@example.org', lastName: '' }));
  expect(offered()[0]).toBe('I have not seen you here in a while. How are you?');
  await fireEvent.press(screen.getByLabelText('Send nudge'));
  expect(mockSend).toHaveBeenCalledWith('c1', { title: 'From your coach', body: 'I have not seen you here in a while. How are you?' });
});

it.each([
  ['a workout of today', { recent_workouts: [{ id: 'w', workout_name: 'Session A', date: '2027-01-05', created_at: '2027-01-05T08:00:00', exercises: [] }] }, [WAY], 'Logged today'],
  ['a weigh-in of yesterday', { weight_logs: [{ id: 'k', weight_lbs: 180, date: '2027-01-04' }] }, [WORKOUT, WAY], 'Logged yesterday'],
  ['a food of today', { today: { entries: [{ id: 'f', food_item: { name: 'Oats' } }] } }, [WORKOUT, WAY], 'Logged today'],
])("the client's page has read %s since the list: it counts", async (_what, summary, sentences, line) => {
  mockSummary = summary;
  await onPage(marcus('2026-12-24'));
  expect(offered()).toEqual(sentences);
  expect(screen.getByText(line)).toBeTruthy();
});

it('each row of the list knows the day it was read', async () => {
  await useCoachStore.getState().loadClients('coach-1');
  expect(useCoachStore.getState().clients[0].readOn).toBe('2027-01-05');
});
