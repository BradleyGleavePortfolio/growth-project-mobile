/**
 * SEVERAL-PICK-M on the app's own pages in one stack: the client list, the picking, what to do, the message, and back.
 * Only the server, the phone's storage and native parts are stood in for. The number in a case's name is the point of
 * the order it holds.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockClients = jest.fn();
const mockUnread = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClients: (status: string) => mockClients(status), getUnreadCounts: () => mockUnread() },
}));
const mockBlocked = jest.fn();
jest.mock('../../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: () => mockBlocked() } }));
const mockEnded = jest.fn();
jest.mock('../../home-v11/planEndedData', () => ({ ...jest.requireActual('../../home-v11/planEndedData'), readPlanEnded: () => mockEnded() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import type { ClientsStackParamList } from '../../../../navigation/CoachNavigator';
import { appQueryClient } from '../../../../lib/blockSync';
import { useCoachStore } from '../../../../store/coachStore';
import BroadcastComposerScreen from '../../broadcasts/BroadcastComposerScreen';
import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import AskCheckInScreen from '../AskCheckInScreen';
import SelectClientsScreen from '../SelectClientsScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (back: number) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** A client of the server's list, who logged `ago` days ago. */
const row = (id: string, name: string, ago: number | null = 0, review = 0) => ({
  id, name, email: `${id}@example.com`, created_at: '2026-01-01T10:00:00.000Z',
  activity: { last_active_on: ago === null ? null : day(ago), check_ins_to_review: review },
});
const NAMES = ['Ana Lopez', 'Ben Carter', 'Chris Hall', 'Dana Fox', 'Eli Moss', 'Finn Walsh', 'Grace Kim', 'Hugo Reed', 'Ivy Stone', 'Jo Banks', 'Kai Moon', 'Lea Brandt', 'Maya Chen', 'Nina Shah'];
const SHORT = NAMES.map((n, i) => row(`c${i + 1}`, n, i)); // 14: c1 logged today, c14 13 days ago
const LONG = [...SHORT, row('c15', 'Omar Reyes', 4)]; // 15

const Stack = createNativeStackNavigator<ClientsStackParamList>();
const ref = createNavigationContainerRef<ParamListBase>();
const pages = () => ref.getRootState().routes.map((r) => r.name);
let qc: QueryClient;

async function open(rows = LONG) {
  mockClients.mockImplementation(async (status: string) => ({ data: status === 'archived' ? [row('z1', 'Zed Old'), row('z2', 'Yan Old')] : rows }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="ClientsList" component={ClientLookupScreen} />
          <Stack.Screen name="SelectClients" component={SelectClientsScreen} />
          <Stack.Screen name="SeveralActions" component={SeveralActionsScreen} />
          <Stack.Screen name="AskCheckIn" component={AskCheckInScreen} />
          <Stack.Screen name="CoachBroadcastComposer" component={BroadcastComposerScreen} />
          <Stack.Screen name="ClientDetail">{() => <Text>file</Text>}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('lookup-count')).toBeTruthy());
  await act(async () => undefined);
}
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const goSelect = async () => { await waitFor(() => screen.getByTestId('lookup-select')); await press('lookup-select'); await waitFor(() => screen.getByTestId('select-next')); await act(async () => undefined); };
const shownRows = () => screen.queryAllByTestId(/^select-row-/).map((r) => String(r.props.testID).slice(11));
const checked = () => screen.queryAllByTestId(/^select-row-/).filter((r) => r.props.accessibilityState.checked).map((r) => String(r.props.testID).slice(11));
const words = (id: string) => within(screen.getByTestId(id)).queryAllByText(/./).map((t) => [t.props.children].flat(3).join('').trim()).filter((t) => /\w/.test(t)).join(' ');
const pickFour = async () => { for (const id of ['c13', 'c2', 'c1', 'c15']) await press(`select-row-${id}`); };
const toMessage = async () => { await press('select-next'); await waitFor(() => screen.getByTestId('several-message')); await press('several-message'); await waitFor(() => screen.getByTestId('composer-body')); await act(async () => undefined); };
const answer = async (label: string) => {
  const last = jest.mocked(Alert.alert).mock.calls.at(-1);
  await act(async () => { last?.[2]?.find((b) => b.text === label)?.onPress?.(); });
};
const creates = () => mockPost.mock.calls.filter(([url]) => url === '/coach/broadcasts');
let blocked: string[] = [];
let gone: string[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  appQueryClient()?.clear();
  [blocked, gone] = [[], []];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  mockUnread.mockResolvedValue({ data: { total: 2, by_client: { c3: 2 }, closed_client_ids: [] } });
  mockBlocked.mockResolvedValue({ data: { blocked: [] } });
  mockEnded.mockResolvedValue({ total: 2, time_zone: 'UTC', items: [
    { client_id: 'c9', name: 'Ivy Stone', package_name: 'Monthly', ended_at: `${day(1)}T10:00:00.000Z`, days_since: 1, last_coach_message_at: null },
    { client_id: 'c4', name: 'Dana Fox', package_name: 'Monthly', ended_at: `${day(2)}T10:00:00.000Z`, days_since: 2, last_coach_message_at: null },
  ] });
  mockGet.mockImplementation(async (url: string) => ({ data: url.endsWith('segment-options') ? { roster_size: 15, packages: [], programs: [], tags: [] } : { items: [], next_cursor: null } }));
  mockPost.mockImplementation(async (url: string, body: { segment: { rules: { values: string[] }[] } }) => {
    if (url.endsWith('/preview')) {
      const ids = body.segment.rules[0]?.values ?? [];
      const get = ids.filter((id) => !blocked.includes(id) && !gone.includes(id));
      return { data: { recipient_count: get.length, excluded_blocked_count: blocked.length, roster_size: 15, client_ids: get, blocked_client_ids: blocked, not_on_list_ids: gone } };
    }
    return { data: { id: 'b1', ...body, next_run_at: null, occurrences_sent: 0, last_run_at: null, failure_code: null, created_at: '2026-12-25T10:00:00.000Z' } };
  });
});
afterEach(async () => { await cleanup(); qc?.clear(); jest.useRealTimers(); });

/** LS round 1: what a coach reads against what the server did. */
describe('LS attack', () => {
  const start = async () => { await open(); await goSelect(); await pickFour(); await toMessage(); };
  const twice = async (id: string) => { const el = screen.getByTestId(id); const a = fireEvent.press(el); const b = fireEvent.press(el); await a; await b; await act(async () => undefined); };

  it('A1 a client is blocked between the look and the press: the line does not count that client', async () => {
    await start();
    await waitFor(() => expect(words('composer-send')).toBe('Send to 4 clients'));
    blocked = ['c2'];
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press('composer-send');
    await answer('Send');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([words('lookup-said'), mockPost.mock.calls.filter(([u]) => String(u).endsWith('/preview')).length]).not.toEqual(['Sent to 4 clients.', 1]);
  });

  it('A2 the check-in pressed before the look came: nobody is asked before it is known who is left out', async () => {
    blocked = ['c2'];
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation((url: string, body: never) => (url.endsWith('/preview') ? new Promise(() => undefined) : made(url, body)));
    await open(); await goSelect(); await pickFour();
    await press('select-next');
    await waitFor(() => screen.getByTestId('several-check-in'));
    await press('several-check-in');
    await waitFor(() => screen.getByTestId('ask-body'));
    await press('ask-send');
    await answer('Ask');
    await act(async () => undefined);
    const seen = { asked: jest.mocked(Alert.alert).mock.calls.map((c) => c[0]), sent: creates().length, line: screen.queryByTestId('lookup-said') ? words('lookup-said') : null, ben: !!screen.queryByText(/Ben does not get it/) };
    expect(seen).toEqual({ asked: [], sent: 0, line: null, ben: false });
  });

  it('A3 the picks changed while a send is on its way: the line counts who was in the request', async () => {
    await start();
    const made = mockPost.getMockImplementation()!;
    let done: () => void = () => undefined;
    mockPost.mockImplementation((url: string, body: never) => (url.endsWith('/preview') ? made(url, body) : new Promise((r) => { done = () => r(made(url, body)); })));
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press('composer-send');
    await answer('Send');
    expect(creates()).toHaveLength(1);
    await press('picked-change');
    await waitFor(() => screen.getByTestId('select-next'));
    await press('select-row-c3');
    await press('select-row-c4');
    await press('select-next');
    await waitFor(() => expect(pages().at(-1)).toBe('CoachBroadcastComposer'));
    await act(async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); });
    await act(async () => { done(); });
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([creates()[0][1].segment.rules[0].values.length, words('lookup-said')]).toEqual([4, 'Sent to 4 clients.']);
  });

  it('A4 two quick taps on Change lay one picking over the message', async () => {
    await start();
    await twice('picked-change');
    expect(pages()).toEqual(['ClientsList', 'SelectClients', 'SeveralActions', 'CoachBroadcastComposer', 'SelectClients']);
  });

  it('A5 Clear with a filter on lets go of what is shown and keeps who is out of sight', async () => {
    await open(); await goSelect();
    await press('select-row-c1');
    await press('select-row-c2');
    await press('select-chip-quiet');
    await press('select-all');
    expect(words('select-all')).toBe('Clear');
    await press('select-all');
    expect(screen.getByText('2 selected')).toBeTruthy();
  });

  it('A6 back from Archived without an answer: Select does not stand over archived clients', async () => {
    await open();
    await waitFor(() => screen.getByTestId('lookup-select'));
    await press('lookup-chip-archived');
    await waitFor(() => screen.getByText('Zed Old'));
    mockClients.mockRejectedValue(new Error('offline'));
    await press('lookup-chip-archived');
    await act(async () => undefined);
    expect([!!screen.queryByText('Zed Old'), !!screen.queryByTestId('lookup-select')]).not.toEqual([true, true]);
  });

  it('A7 two quick taps on Select, Next and Send a message open one page each', async () => {
    await open();
    await waitFor(() => screen.getByTestId('lookup-select'));
    await twice('lookup-select');
    await waitFor(() => screen.getByTestId('select-row-c1'));
    expect(pages()).toEqual(['ClientsList', 'SelectClients']);
    await pickFour();
    await twice('select-next');
    expect(pages()).toEqual(['ClientsList', 'SelectClients', 'SeveralActions']);
    await waitFor(() => screen.getByTestId('several-message'));
    await twice('several-message');
    expect(pages()).toEqual(['ClientsList', 'SelectClients', 'SeveralActions', 'CoachBroadcastComposer']);
  });

  it('A8 a client leaves while the message stands open: Change takes that client out, and the request has the rest', async () => {
    await start();
    await act(async () => { useCoachStore.setState((st) => ({ clients: st.clients.filter((c) => c.id !== 'c2') })); });
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ben, Ana and Omar');
    gone = ['c2'];
    await press('picked-change');
    await waitFor(() => expect(screen.getByText('3 selected')).toBeTruthy());
    await press('select-next');
    await waitFor(() => expect(words('composer-send')).toBe('Send to 3 clients'));
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press('composer-send');
    await answer('Send');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(creates().at(-1)?.[1].segment).toEqual({ match: 'all', rules: [{ field: 'client', op: 'in', values: ['c13', 'c1', 'c15'] }] });
  });

  it('A9 the look is taken anew each time the message opens', async () => {
    blocked = ['c2'];
    await start();
    await screen.findByText(/Ben does not get it/);
    await act(async () => ref.goBack());
    blocked = [];
    await press('several-message');
    await waitFor(() => expect(words('composer-send')).toBe('Send to 4 clients'));
    expect(screen.queryByText(/Ben does not get it/)).toBeNull();
  });

  it('A10 the look fails: it says so, and the line after sending names no number', async () => {
    await start();
    await act(async () => ref.goBack());
    qc.clear();
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { if (url.endsWith('/preview')) throw new Error('offline'); return made(url, body); });
    await press('several-message');
    await waitFor(() => expect(words('composer-count')).toContain('The client count did not load.'));
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press('composer-send');
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Send to the selected clients now?');
    await answer('Send');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(words('lookup-said')).toBe('Sent.');
  });

  it('A11 a filter picked, all taken, another filter, all taken: the request has exactly the two filters', async () => {
    await open(LONG.map((r, i) => (i < 2 ? { ...r, activity: { ...r.activity, check_ins_to_review: 1 } } : r)));
    await goSelect();
    await press('select-chip-review');
    await waitFor(() => expect(shownRows()).toHaveLength(2));
    await press('select-all');
    await press('select-chip-messages');
    await waitFor(() => expect(shownRows()).toEqual(['c3']));
    await press('select-all');
    expect(screen.getByText('3 selected')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('select-search'), 'nina');
    await press('select-chip-messages');
    await toMessage();
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press('composer-send');
    await answer('Send');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([...creates()[0][1].segment.rules[0].values].sort()).toEqual(['c1', 'c2', 'c3']);
  });
});
