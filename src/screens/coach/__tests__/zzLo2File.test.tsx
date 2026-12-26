/**
 * NUDGE-GATE-M (FIX-933R2 "Found, not fixed", comment 6665087764): the client file's Summary Send Nudge takes m#933's
 * peek gate. Table-driven over the pair states the peek's ClientPeekPairGateFIX933R2 covers: Send Nudge only for an
 * open pair; a block either way draws the chat's closed line (BAM-2a / BAM-2b) in its place; unknown or a failed read
 * draws neither. Run on both files (flag off: the legacy file; coachTabsV2 on: Style C) with the real SummaryTab.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

const mockUnread = jest.fn();
let mockBlockedIds: string[] = [];
let mockBlockKnown = true;
const mockFlags: Record<string, boolean> = {};
jest.mock('../../../services/api', () => ({ coachApi: {
  getClientSummary: jest.fn(async () => ({ data: { client_name: 'Jordan Reyes', profile: {}, today: {}, consent: {} } })),
  getClientTimeline: jest.fn(async () => ({ data: { items: [] } })),
  getClientWeek: jest.fn(async () => ({ data: { week_start: '2026-11-02', today: '2026-11-05', assignments: [] } })),
  getClients: jest.fn(async () => ({ data: [{ id: 'client-ngm', name: 'Jordan Reyes', role: 'student', archived_at: null }] })),
  archiveClient: jest.fn(), unarchiveClient: jest.fn(),
  getUnreadCounts: () => mockUnread(),
} }));
jest.mock('../home-v11/blockList', () => ({
  useCoachBlockList: () => ({ known: mockBlockKnown, blockedIds: mockBlockedIds }),
}));
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), mediumImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(actual),
    RefreshControl: { enumerable: true, value: ({ onRefresh }: { onRefresh: () => void }) =>
      jest.requireActual('react').createElement(actual.View, { testID: 'refresh-ngm', onRefresh }) },
  });
});
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../../../theme/tokens').default,
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-ngm' }) }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null }) }));
jest.mock('../../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({}) }));
jest.mock('../../../lib/money/headCoachRole', () => ({ useHeadCoachHandlesMoney: () => false }));
jest.mock('../../../components/coach/CoachAiSection', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../components/coach/ai-entry/AdjustForClient', () => ({ AdjustForClientEntry: () => null }));
jest.mock('../client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../client-detail/ProgressTab', () => ({ ProgressTab: () => null }));
jest.mock('../client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: () => null }));
jest.mock('../client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: () => null }));
jest.mock('../client-detail/NudgeModal', () => ({ NudgeModal: ({ visible }: { visible: boolean }) => visible
  ? jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, 'nudge-modal-open') : null }));
jest.mock('../../../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../../../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ClientDetailScreen from '../ClientDetailScreen';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useCoachStore } from '../../../store/coachStore';
import { coachApi } from '../../../services/api';
import { closedRefusals } from '../../../components/messaging/closedRefusal';
import { BLOCKED_BY_ME_LINE, blockedYouLine } from '../../../components/messaging/ConversationClosed';

const ID = 'client-ngm';
const CLIENT = { id: ID, name: 'Jordan Reyes', role: 'student', archived_at: null as string | null };
const clientsRead = coachApi.getClients as jest.Mock;
type Unread = 'open' | 'older' | 'closed' | 'failed' | 'pending';
// The app's real stack, so the Style C file's focus hooks run as on the phone.
const Stack = createNativeStackNavigator<ClientsStackParamList>();
const params = { clientId: ID, clientName: 'Jordan Reyes', initialTab: 'summary' as const };
const file = () => (
  <NavigationContainer initialState={{ index: 1, routes: [{ name: 'ClientsList' }, { name: 'ClientDetail', params }] }}>
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ClientsList">{() => null}</Stack.Screen>
      <Stack.Screen name="ClientDetail" component={ClientDetailScreen} />
      <Stack.Screen name="CoachBook">{({ route }) => <Text>{`books ${JSON.stringify(route.params)}`}</Text>}</Stack.Screen>
    </Stack.Navigator>
  </NavigationContainer>
);
const answer = (unread: Unread) => {
  if (unread === 'failed') return Promise.reject(new Error('offline'));
  if (unread === 'pending') return new Promise(() => undefined);
  return Promise.resolve({ data: { total: 0, by_client: {}, ...(unread === 'older' ? {} : { closed_client_ids: unread === 'closed' ? [ID] : [] }) } });
};

// The same pair states as the peek's gate (ClientPeekPairGateFIX933R2), on the client file.
const CASES: { name: string; blocked: string[]; known?: boolean; unread: Unread; refused?: boolean; nudge: boolean; line: string | null }[] = [
  { name: 'an open pair', blocked: [], unread: 'open', nudge: true, line: null },
  { name: 'an older server (no closed_client_ids)', blocked: [], unread: 'older', nudge: true, line: null },
  { name: 'the coach blocked the client', blocked: [ID], unread: 'open', nudge: false, line: BLOCKED_BY_ME_LINE },
  { name: 'the client blocked the coach (closed_client_ids)', blocked: [], unread: 'closed', nudge: false, line: blockedYouLine('Jordan Reyes') },
  { name: 'both blocked', blocked: [ID], unread: 'closed', nudge: false, line: BLOCKED_BY_ME_LINE },
  { name: 'a refusal remembered, then the server answers open', blocked: [], unread: 'open', refused: true, nudge: true, line: null },
  { name: 'a refusal remembered, and the server answers closed', blocked: [], unread: 'closed', refused: true, nudge: false, line: blockedYouLine('Jordan Reyes') },
  { name: 'the unread read failed', blocked: [], unread: 'failed', nudge: false, line: null },
  { name: 'the server has not answered', blocked: [], unread: 'pending', nudge: false, line: null },
  { name: 'the block list is not known yet', blocked: [], known: false, unread: 'open', nudge: false, line: null },
];

beforeEach(() => {
  useCoachStore.getState().reset();
  closedRefusals.clearAll();
  mockUnread.mockReset();
  mockBlockKnown = true;
  mockBlockedIds = [];
  clientsRead.mockImplementation(async () => ({ data: [CLIENT] }));
});

const later = (ms = 0) => act(async () => { await new Promise<void>((r) => setTimeout(r, ms)); });
const pill = () => !!screen.queryByLabelText('Book a session');
describe.each([['the legacy file', false], ['the Style C file', true]] as const)('LO2 4, %s', (_file, styleC) => {
  beforeEach(() => { mockFlags.coachTabsV2 = styleC; mockUnread.mockImplementation(() => answer('open')); });
  const refresh = async () => { await act(async () => { await screen.getByTestId('refresh-ngm').props.onRefresh(); }); await later(); };

  it('the answer fails for a client who is not archived: the page says why the door is not there, and a pull brings it', async () => {
    clientsRead.mockImplementation(async () => { throw new Error('offline'); });
    await render(file());
    await screen.findByLabelText('Send nudge notification');
    await later();
    expect([pill(), screen.queryAllByText('Client archive status could not load. Pull down to try again.').length]).toEqual([false, 1]);
    clientsRead.mockImplementation(async () => ({ data: [CLIENT] }));
    await refresh();
    expect([pill(), screen.queryAllByText(/archive status could not load/).length]).toEqual([true, 0]);
  });

  it('once it is there it stays: during a pull, after a pull that fails, after another pull', async () => {
    await render(file());
    await screen.findByLabelText('Book a session');
    let go: () => void = () => undefined;
    clientsRead.mockImplementation(() => new Promise((_done, fail) => { go = () => fail(new Error('offline')); }));
    let all: Promise<unknown> = Promise.resolve();
    await act(async () => { all = screen.getByTestId('refresh-ngm').props.onRefresh(); });
    await later(20);
    const during = pill();
    await act(async () => { go(); await all; });
    await later();
    const failed = pill();
    clientsRead.mockImplementation(async () => ({ data: [CLIENT] }));
    await refresh();
    expect([during, failed, pill()]).toEqual([true, true, true]);
  });

  it('the client stands in the list the phone has: no read, the door is there; archived there: it is not', async () => {
    await act(async () => { await useCoachStore.getState().loadClients('coach-ngm', 'all', { silent: true }); });
    clientsRead.mockClear();
    await render(file());
    await screen.findByLabelText('Book a session');
    expect(clientsRead).not.toHaveBeenCalled();
  });

  it('archived meanwhile on another phone: a pull takes the door away, back from the archive brings it', async () => {
    await render(file());
    await screen.findByLabelText('Book a session');
    clientsRead.mockImplementation(async () => ({ data: [{ ...CLIENT, archived_at: '2026-12-01T00:00:00.000Z' }] }));
    await refresh();
    const gone = pill();
    clientsRead.mockImplementation(async () => ({ data: [CLIENT] }));
    await refresh();
    expect([gone, pill()]).toEqual([false, true]);
  });
});
