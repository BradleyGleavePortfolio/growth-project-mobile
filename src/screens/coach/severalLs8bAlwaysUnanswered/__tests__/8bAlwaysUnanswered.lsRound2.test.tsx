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
import BroadcastComposerScreen from '../../broadcastsLs8bAlwaysUnanswered/BroadcastComposerScreen';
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
const press = async (id: string) => {
  await fireEvent.press(screen.getByTestId(id));
  if (id === 'composer-send' || id === 'ask-send') await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); // the look at the press
};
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

/** LS round 2 on growth-project-mobile#1266 at 71bd77cf: THE RULE, tried from the outside. */
describe('LS round 2', () => {
  type Way = { page: string; button: string; yes: string; ask: string };
  const WAYS: Way[] = [{ page: 'several-message', button: 'composer-send', yes: 'Send', ask: 'Send to' }, { page: 'several-check-in', button: 'ask-send', yes: 'Ask', ask: 'Ask' }];
  const BEN = 'Ben does not get it: messages between you are closed.';
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  const enter = async (w: Way) => {
    await press(w.page);
    await waitFor(() => screen.getByTestId(w.button));
    await settle();
    if (w.yes === 'Send') await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
  };
  const start = async (w: Way, rows = LONG) => { await open(rows); await goSelect(); await pickFour(); await press('select-next'); await waitFor(() => screen.getByTestId(w.page)); await enter(w); };
  const looks = () => mockPost.mock.calls.filter(([url]) => String(url).endsWith('/preview')).length;
  const questions = () => jest.mocked(Alert.alert).mock.calls.map((c) => c[0]);
  const through = (gate: (url: string) => Promise<void> | void) => {
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { await gate(url); return made(url, body); });
  };
  const line = async () => { await waitFor(() => expect(pages()).toEqual(['ClientsList'])); return words('lookup-said'); };

  it.each(WAYS)('R1 $yes: the number moves under the open question: the line says the number that was asked about', async (w) => {
    await start(w);
    await press(w.button);
    expect(questions()).toEqual([`${w.ask} 4 clients now?`]);
    blocked = ['c2', 'c1'];
    await act(async () => { await qc.refetchQueries({ queryKey: ['broadcasts', 'preview'] }); });
    expect(words(w.button)).toBe(`${w.ask} 2 clients`);
    await answer(w.yes);
    expect([await line(), creates().length]).toEqual(['Sent to 4 clients.', 1]);
  });

  it.each(WAYS)('R2 $yes: the look fails at the opening and at two presses, then comes: no number, no number, then Ben first', async (w) => {
    let down = true;
    through((url) => { if (down && url.endsWith('/preview')) throw new Error('offline'); });
    await start(w);
    expect([!!screen.queryByText(/^The client count did not load\. /), /\d/.test(words(w.button))]).toEqual([true, false]);
    await press(w.button);
    await answer('Not yet');
    await press(w.button);
    expect(questions()).toEqual(Array(2).fill(`${w.ask} the selected clients now?`));
    expect([creates().length, !!screen.queryByText(/^The client count did not load\. /)]).toEqual([0, true]);
    down = false;
    blocked = ['c2'];
    await press(w.button);
    expect([questions().length, words(w.button), !!screen.queryByText(BEN), screen.queryByText(/did not load/)]).toEqual([2, `${w.ask} 3 clients`, true, null]);
    await press(w.button);
    expect(questions().at(-1)).toBe(`${w.ask} 3 clients now?`);
    down = true; // and it is gone again before the answer
    await answer(w.yes);
    expect(await line()).toBe('Sent to 3 clients.');
  });

  it('R3 a client leaves before a repeating message is started: named first, then "Repeat this for 3 clients?", and the line is a plan', async () => {
    const at = new Date(2027, 0, 18, 9, 0).toISOString();
    await start(WAYS[0]);
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { const r = await made(url, body); return url.endsWith('/preview') ? r : { data: { ...r.data, next_run_at: at, recurrence: { ...r.data.recurrence, anchor_date: day(0) } } }; });
    await press('composer-repeat-weekly');
    gone = ['c15'];
    await press('composer-send');
    expect([questions(), !!screen.queryByText('Omar is not on your list any more.')]).toEqual([[], true]);
    await press('composer-send');
    expect(questions()).toEqual(['Repeat this for 3 clients?']);
    await answer('Start');
    expect(await line()).toMatch(/^Planned for Mon, Jan 18, 9:00\sAM\.$/);
  });

  it('R4 from later to now between the two presses: one message now, and the line says sent', async () => {
    await start(WAYS[0]);
    await press('composer-later');
    blocked = ['c2'];
    await press('composer-send');
    expect(questions()).toEqual([]);
    await press('composer-now');
    await press('composer-send');
    expect(questions()).toEqual(['Send to 3 clients now?']);
    await answer('Send');
    expect([await line(), creates()[0][1].send_at]).toEqual(['Sent to 3 clients.', null]);
  });

  it('R5 Ben is named at the press, taken out through Change: the three go out and nobody is named any more', async () => {
    await start(WAYS[0]);
    blocked = ['c2'];
    await press('composer-send');
    mockPost.mockImplementation(async (url: string, body: { segment: { rules: { values: string[] }[] } }) => {
      const ids = body.segment.rules[0].values;
      const out = ids.filter((id) => blocked.includes(id));
      return { data: url.endsWith('/preview') ? { recipient_count: ids.length - out.length, excluded_blocked_count: out.length, roster_size: 15, blocked_client_ids: out, not_on_list_ids: [] }
        : { id: 'b1', ...body, next_run_at: null, occurrences_sent: 0, last_run_at: null, failure_code: null, created_at: '2026-12-25T10:00:00.000Z' } };
    });
    await press('picked-change');
    await waitFor(() => screen.getByTestId('select-row-c2'));
    await act(async () => undefined);
    await press('select-row-c2');
    await press('select-next');
    await settle();
    expect([words('composer-send'), screen.queryByText(BEN), screen.getByTestId('composer-body').props.value]).toEqual(['Send to 3 clients', null, 'Hi']);
    await press('composer-send');
    expect(questions()).toEqual(['Send to 3 clients now?']);
    await answer('Send');
    expect([await line(), creates()[0][1].segment.rules[0].values]).toEqual(['Sent to 3 clients.', ['c13', 'c1', 'c15']]);
  });

  it.each(WAYS)('R6 $yes: opened again while the second look is slow: a press waits for it and names Ben first', async (w) => {
    await start(w);
    await act(async () => ref.goBack());
    if (w.yes === 'Send') await answer('Discard');
    await waitFor(() => screen.getByTestId(w.page));
    jest.mocked(Alert.alert).mockClear();
    const go: (() => void)[] = [];
    through((url) => (url.endsWith('/preview') ? new Promise<void>((r) => { go.push(r); }) : undefined));
    blocked = ['c2'];
    await enter(w);
    await press(w.button);
    expect(questions()).toEqual([]);
    await act(async () => { go.forEach((g) => g()); await new Promise((r) => setTimeout(r, 5)); });
    await act(async () => { go.forEach((g) => g()); await new Promise((r) => setTimeout(r, 5)); });
    expect([questions(), !!screen.queryByText(BEN), words(w.button)]).toEqual([[], true, `${w.ask} 3 clients`]);
  });

  it('R7 a second Bea joins the list while the message stands open: the name grows, the picks do not', async () => {
    await open([...LONG, row('b1', 'Bea Baker')]);
    await goSelect();
    await press('select-row-b1');
    await toMessage();
    expect(screen.getByTestId('picked-to').props.children).toBe('Bea');
    mockClients.mockResolvedValue({ data: [...LONG, row('b1', 'Bea Baker'), row('b2', 'bea Stone')] });
    await act(async () => { await useCoachStore.getState().loadClients('coach-1', 'active', { silent: true }); });
    expect(screen.getByTestId('picked-to').props.children).toBe('Bea Baker');
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press('composer-send');
    await answer('Send');
    expect([await line(), creates()[0][1].segment.rules[0].values]).toEqual(['Sent to 1 client.', ['b1']]);
  });

  const wait = (id: string) => ({ [id]: { count: 1, since: '2026-12-01T10:00:00.000Z', last_at: '2026-12-01T10:00:00.000Z', last_message_id: `m-${id}` } });
  it('R8 14 clients: every row of the picking says what the list says, also the blocked, the new message and the review', async () => {
    mockBlocked.mockResolvedValue({ data: { blocked: [{ id: 'c5', name: 'Eli Moss' }] } });
    mockUnread.mockResolvedValue({ data: { total: 2, by_client: { c3: 2 }, closed_client_ids: [], unanswered_by_client: { ...wait('c2'), ...wait('c3'), ...wait('c5'), ...wait('c7'), ...wait('c9') } } });
    const rows = SHORT.map((r) => (r.id === 'c9' ? row('c9', 'Ivy Stone', 8, 1) : r));
    await open(rows);
    await waitFor(() => screen.getByTestId('lookup-select'));
    await act(async () => undefined);
    const there = Object.fromEntries(rows.map((r) => [r.id, String(screen.getByTestId(`lookup-row-${r.id}`).props.accessibilityLabel)]));
    await goSelect();
    await settle();
    const here = Object.fromEntries(rows.map((r) => [r.id, String(screen.getByTestId(`select-row-${r.id}`).props.accessibilityLabel)]));
    expect(rows.filter((r) => here[r.id].includes('not answered')).map((r) => r.id)).toEqual(['c2', 'c7']);
    expect(rows.filter((r) => !there[r.id].startsWith(here[r.id])).map((r) => [there[r.id], here[r.id]])).toEqual([]);
  });

  it('R9 15 clients: every row under a filter says what the list says, and nobody "not answered"', async () => {
    mockUnread.mockResolvedValue({ data: { total: 0, by_client: {}, closed_client_ids: [], unanswered_by_client: { ...wait('c5'), ...wait('c7') } } });
    await open();
    await press('lookup-chip-quiet');
    const there = screen.getAllByTestId(/^lookup-row-/).map((r) => String(r.props.accessibilityLabel));
    await goSelect();
    await settle();
    const here = screen.getAllByTestId(/^select-row-/).map((r) => String(r.props.accessibilityLabel));
    expect(here.filter((x) => x.includes('not answered'))).toEqual([]);
    expect(here.map((x, i) => there[i].startsWith(x))).toEqual(here.map(() => true));
  });

  it('R10 Back while a slow look is on its way: what a coach is asked, in order', async () => {
    await start(WAYS[0]);
    let go: () => void = () => undefined;
    through((url) => (url.endsWith('/preview') ? new Promise<void>((r) => { go = r; }) : undefined));
    await press('composer-send');
    await act(async () => ref.goBack());
    await act(async () => { go(); await new Promise((r) => setTimeout(r, 5)); });
    expect(questions()).toEqual(['Discard this message?']);
  });

  it('R11 one look at the opening, one at each press, none after the answer', async () => {
    await start(WAYS[0]);
    expect(looks()).toBe(1);
    await press('composer-send');
    expect(looks()).toBe(2);
    await answer('Send');
    await line();
    expect(looks()).toBe(2);
  });
});
