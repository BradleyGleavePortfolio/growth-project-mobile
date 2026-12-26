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
  coachApi: { getClients: (status: string) => mockClients(status), getUnreadCounts: () => mockUnread(), markClientMessagesDone: async () => undefined },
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
import { markDone } from '../../../../store/doneMarksStore';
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

/** LO round 2: the line says what was sent. The four of pickFour are Maya c13, Ben c2, Ana c1 and Omar c15. */
type Way = { page: string; button: string; yes: string };
const WAYS: Way[] = [{ page: 'several-message', button: 'composer-send', yes: 'Send' }, { page: 'several-check-in', button: 'ask-send', yes: 'Ask' }];
const BEN = 'Ben does not get it: messages between you are closed.';
const tick = async () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const questions = () => jest.mocked(Alert.alert).mock.calls.map((c) => c[0]);
const looks = () => mockPost.mock.calls.filter(([url]) => String(url).endsWith('/preview')).length;
const offline = { look: false, send: false };
let nextRun: string | null = null;
const begin = async (w: Way, rows = LONG) => {
  offline.look = false; offline.send = false; nextRun = null;
  const made = mockPost.getMockImplementation()!;
  mockPost.mockImplementation(async (url: string, body: never) => {
    if (url.endsWith('/preview') ? offline.look : offline.send) throw new Error('offline');
    const a = await made(url, body);
    return url.endsWith('/preview') ? a : { data: { ...a.data, next_run_at: nextRun } };
  });
  await open(rows);
  await goSelect();
  await pickFour();
  await press('select-next');
  await waitFor(() => screen.getByTestId(w.page));
  await press(w.page);
  await waitFor(() => screen.getByTestId(w.button));
  await tick();
  if (w.yes === 'Send') await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
};
const number = (w: Way) => words(w.button);

describe('LO round 2', () => {
  it.each(WAYS)('L1 $yes: the page reads a new number between the question and the answer; the line keeps the number of the question', async (w) => {
    await begin(w);
    await press(w.button);
    expect(questions()).toEqual([`${w.yes === 'Send' ? 'Send to' : 'Ask'} 4 clients now?`]);
    blocked = ['c2'];
    await act(async () => { await qc.invalidateQueries({ queryKey: ['broadcasts', 'preview'] }); });
    await tick();
    expect(number(w)).toMatch(/3 clients$/);
    await answer(w.yes);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([creates().length, words('lookup-said')]).toEqual([1, 'Sent to 4 clients.']);
  });

  it('L2 planned: who left since the look is named first; then the question has three, and the line says when, from the answer', async () => {
    const w = WAYS[0];
    await begin(w);
    await press('composer-later');
    gone = ['c15'];
    await press(w.button);
    expect([questions(), !!screen.queryByText('Omar is not on your list any more.')]).toEqual([[], true]);
    nextRun = '2027-01-18T14:00:00.000Z';
    await press(w.button);
    expect(questions()).toEqual(['Schedule for 3 clients?']);
    await answer('Schedule');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(words('lookup-said')).toMatch(/^Planned for .*Jan 18, .*\.$/);
    expect(creates()[0][1].send_at).toEqual(expect.any(String));
  });

  it('L3 planned, and the number moved up: what the first press leaves on the page', async () => {
    const w = WAYS[0];
    blocked = ['c2'];
    await begin(w);
    await press('composer-later');
    expect(!!screen.queryByText(BEN)).toBe(true);
    blocked = [];
    await press(w.button);
    expect([questions(), number(w), screen.queryByText(BEN), screen.queryByTestId('composer-count'), screen.queryByText(/4 clients/)]).toEqual([[], 'Schedule', null, null, null]);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith('4 clients');
    await press(w.button);
    expect(questions()).toEqual(['Schedule for 4 clients?']);
  });

  it.each(WAYS)('L4 $yes: the look fails once, the coach says Not yet, and back online the number is there again', async (w) => {
    await begin(w);
    offline.look = true;
    await press(w.button);
    expect(questions().at(-1)).toMatch(/the selected clients now\?$/);
    await answer('Not yet');
    await press(w.button);
    expect([questions().length, creates().length, /\d/.test(number(w))]).toEqual([2, 0, false]);
    offline.look = false;
    await press(w.button);
    expect(questions().at(-1)).toMatch(/4 clients now\?$/);
    await answer(w.yes);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([creates().length, words('lookup-said')]).toEqual([1, 'Sent to 4 clients.']);
  });

  it.each(WAYS)('L5 $yes: nothing gets through twice, then Ben is blocked: one key, Ben is named, the line says three', async (w) => {
    await begin(w);
    offline.look = true; offline.send = true;
    for (let i = 0; i < 2; i += 1) { await press(w.button); await answer(w.yes); await tick(); }
    expect(screen.getByText(/nothing was sent/)).toBeTruthy();
    offline.look = false; offline.send = false; blocked = ['c2'];
    const asked = questions().length;
    await press(w.button);
    expect([questions().length, !!screen.queryByText(BEN)]).toEqual([asked, true]);
    await press(w.button);
    await answer(w.yes);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(words('lookup-said')).toBe('Sent to 3 clients.');
    expect(new Set(creates().map((c) => c[2].headers['Idempotency-Key'])).size).toBe(1);
  });

  it.each(WAYS)('L6 $yes: everybody is out, one more is picked through Change: that one is asked for, and the line says one', async (w) => {
    blocked = ['c13', 'c2', 'c1', 'c15'];
    await begin(w);
    expect(screen.getByTestId(w.button).props.accessibilityState.disabled).toBe(true);
    expect(number(w)).not.toMatch(/\d/);
    await press('picked-change');
    await waitFor(() => screen.getByTestId('select-next'));
    await act(async () => undefined);
    await press('select-row-c3');
    await press('select-next');
    await tick();
    await waitFor(() => expect(number(w)).toMatch(/1 client$/));
    await press(w.button);
    expect(questions().at(-1)).toMatch(/ 1 client now\?$/);
    await answer(w.yes);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(words('lookup-said')).toBe('Sent to 1 client.');
  });

  it('L7 a second Ben joins the list and the picked Ben leaves it while the page stands: both times the whole name', async () => {
    await begin(WAYS[0]);
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ben, Ana and Omar');
    const ben = useCoachStore.getState().clients.find((c) => c.id === 'c2')!;
    await act(async () => useCoachStore.setState((s) => ({ clients: [...s.clients, { ...ben, id: 'n1', name: 'Ben Zito', firstName: 'Ben', lastName: 'Zito', email: 'n1@example.com' } as never] })));
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ben Carter, Ana and Omar');
    await act(async () => useCoachStore.setState((s) => ({ clients: s.clients.filter((c) => c.id !== 'c2') })));
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ben Carter, Ana and Omar');
  });

  const WAIT = (id: string) => ({ count: 1, since: '2026-12-01T10:00:00.000Z', last_at: '2026-12-01T10:00:00.000Z', last_message_id: `m-${id}` });
  const mixed = (rows: typeof LONG) => rows.map((r) => (r.id === 'c5' ? { ...r, activity: { ...r.activity, check_ins_to_review: 2 } } : r.id === 'c6' ? { ...r, created_at: `${day(1)}T10:00:00.000Z`, activity: { last_active_on: null, check_ins_to_review: 0 } } : r));
  it.each([['14', SHORT, null], ['15', LONG, 'quiet']] as const)('L8 %s clients, all kinds of rows: the picking says the words of the list, and every chip has its count', async (_n, rows, chip) => {
    mockUnread.mockResolvedValue({ data: { total: 2, by_client: { c3: 2 }, closed_client_ids: [], unanswered_by_client: Object.fromEntries(['c2', 'c3', 'c4', 'c7', 'c8', 'c9'].map((id) => [id, WAIT(id)])) } });
    mockBlocked.mockResolvedValue({ data: { blocked: [{ id: 'c4', name: 'Dana Fox' }] } });
    markDone('coach-1', 'c7', { since: WAIT('c7').since, lastAt: WAIT('c7').last_at, lastId: 'm-c7' });
    await open(mixed([...rows]) as typeof LONG);
    if (chip) await press(`lookup-chip-${chip}`);
    await tick();
    const list = Object.fromEntries(screen.getAllByTestId(/^lookup-row-/).map((r) => [String(r.props.testID).slice(11), String(r.props.accessibilityLabel)]));
    const chips = chip ? ['review', 'messages', 'quiet', 'new'].map((f) => screen.getByTestId(`lookup-chip-${f}`).props.accessibilityLabel) : [];
    await goSelect();
    await tick();
    const pick = Object.fromEntries(screen.getAllByTestId(/^select-row-/).map((r) => [String(r.props.testID).slice(11), String(r.props.accessibilityLabel)]));
    expect(Object.keys(pick).sort()).toEqual(Object.keys(list).sort());
    expect(Object.keys(pick).filter((id) => !list[id].startsWith(pick[id])).map((id) => [list[id], pick[id]])).toEqual([]);
    const waits = Object.keys(pick).filter((id) => /Read, not answered/.test(pick[id])).sort();
    expect(waits).toEqual(chip ? [] : ['c2', 'c8', 'c9']);
    if (chip) expect(['review', 'messages', 'quiet', 'new'].map((f) => screen.getByTestId(`select-chip-${f}`).props.accessibilityLabel)).toEqual(chips);
  });

  // Two presses in one breath: the last case, as in the walk.
  it('L9 Send and Change in one breath: the picking opens, nothing is asked over it, and back on the page one press asks once', async () => {
    await begin(WAYS[0]);
    const [a, b] = [fireEvent.press(screen.getByTestId('composer-send')), fireEvent.press(screen.getByTestId('picked-change'))];
    await a; await b; await tick();
    const there = pages().at(-1);
    expect([there, questions().length]).toEqual(there === 'SelectClients' ? ['SelectClients', 0] : ['CoachBroadcastComposer', 1]);
    if (there === 'SelectClients') {
      await act(async () => ref.goBack());
      await press('composer-send');
    }
    expect([questions(), looks() > 1]).toEqual([['Send to 4 clients now?'], true]);
  });
});
