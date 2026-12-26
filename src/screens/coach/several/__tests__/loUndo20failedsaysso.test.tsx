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

jest.mock('../../broadcasts/BroadcastComposerScreen', () => jest.requireActual('../../broadcasts/BroadcastComposerScreen.lo20failedsaysso'));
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
describe('row words', () => {
  it.each([['under 15 as on the short list', SHORT, 'Read, not answered'], ['from 15 on as on the long one', LONG, 'Logged yesterday']])('3: a client who was read and not answered: %s', async (_name, rows, line) => {
    mockUnread.mockResolvedValue({ data: { total: 0, by_client: {}, closed_client_ids: [], unanswered_by_client: { c2: { count: 1, since: '2026-12-01T10:00:00.000Z', last_at: '2026-12-01T10:00:00.000Z', last_message_id: 'm1' } } } });
    await open(rows);
    if (rows === SHORT) expect(words('lookup-row-c2')).toContain(line);
    await goSelect();
    await waitFor(() => expect(screen.getByTestId('select-row-c2').props.accessibilityLabel).toBe(`Ben Carter, ${line}`));
  });
});
describe('FIX ROUND 1: what is sent is what is said', () => {
  type Way = { page: string; button: string; yes: string; four: string; three: string };
  const WAYS: Way[] = [
    { page: 'several-message', button: 'composer-send', yes: 'Send', four: 'Send to 4 clients', three: 'Send to 3 clients' },
    { page: 'several-check-in', button: 'ask-send', yes: 'Ask', four: 'Ask 4 clients', three: 'Ask 3 clients' },
  ];
  const start = async (w: Way, rows = LONG) => {
    await open(rows);
    await goSelect();
    await pickFour();
    await press('select-next');
    await waitFor(() => screen.getByTestId(w.page));
    await enter(w);
  };
  const enter = async (w: Way) => {
    await press(w.page);
    await waitFor(() => screen.getByTestId(w.button));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    if (w.button === 'composer-send') await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
  };
  const looks = () => mockPost.mock.calls.filter(([url]) => String(url).endsWith('/preview')).length;
  const questions = () => jest.mocked(Alert.alert).mock.calls.map((c) => c[0]);
  const BEN = 'Ben does not get it: messages between you are closed.';
  /** The server's answers go through `gate` first. */
  const through = (gate: (url: string) => Promise<void> | void) => {
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { await gate(url); return made(url, body); });
  };
  const offline = { on: false };
  beforeEach(() => { offline.on = false; through((url) => { if (offline.on && url.endsWith('/preview')) throw new Error('offline'); }); });

  it.each(WAYS)('2: $yes, a client blocked since the look: shown first, asked at the second press, and the line says three', async (w) => {
    await start(w);
    expect(words(w.button)).toBe(w.four);
    blocked = ['c2'];
    await press(w.button);
    expect(questions()).toEqual([]);
    expect(screen.getByText(BEN)).toBeTruthy();
    expect(words(w.button)).toBe(w.three);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(`${BEN} 3 clients`);
    await press(w.button);
    expect(questions()).toEqual([`${w.three} now?`]);
    await answer(w.yes);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([creates().length, words('lookup-said'), looks()]).toEqual([1, 'Sent to 3 clients.', 3]);
  });

  it.each(WAYS)('2: $yes, a number that moved back up is shown first too', async (w) => {
    blocked = ['c2'];
    await start(w);
    expect(words(w.button)).toBe(w.three);
    blocked = [];
    await press(w.button);
    expect([questions(), words(w.button), screen.queryByText(BEN)]).toEqual([[], w.four, null]);
    await press(w.button);
    expect(questions()).toEqual([`${w.four} now?`]);
  });

  it.each(WAYS)('2: $yes, everybody blocked since the look: nothing is asked and the button waits', async (w) => {
    await start(w);
    blocked = ['c13', 'c2', 'c1', 'c15'];
    await press(w.button);
    await press(w.button);
    expect([questions(), screen.getByTestId(w.button).props.accessibilityState.disabled]).toEqual([[], true]);
  });

  it('2: while the look and the send are on their way nothing about them can be changed, and the line says what went out', async () => {
    const [message] = WAYS;
    await start(message);
    let go: () => void = () => undefined;
    through(() => new Promise<void>((r) => { go = r; }));
    const heldNow = () => ['picked-change', 'composer-later', 'composer-now', 'composer-repeat-daily'].map((id) => screen.getByTestId(id).props.accessibilityState.disabled);
    expect(heldNow().some(Boolean)).toBe(false);
    await press('composer-send');
    expect(heldNow()).toEqual([true, true, true, true]);
    expect(screen.getByTestId('composer-body').props.editable).toBe(false);
    await press('composer-send');
    await act(async () => { go(); await new Promise((r) => setTimeout(r, 5)); });
    expect(questions()).toEqual(['Send to 4 clients now?']);
    expect(heldNow().some(Boolean)).toBe(false);
    await answer('Send');
    expect(heldNow()).toEqual([true, true, true, true]);
    expect(screen.getByTestId('composer-send').props).toMatchObject({ accessibilityLabel: 'Sending', accessibilityState: { disabled: true, busy: true } });
    await press('composer-later');
    await press('composer-repeat-daily');
    await press('picked-change');
    expect(pages().at(-1)).toBe('CoachBroadcastComposer');
    await act(async () => { go(); await new Promise((r) => setTimeout(r, 5)); });
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect([creates()[0][1].send_at, creates()[0][1].recurrence, words('lookup-said')]).toEqual([null, null, 'Sent to 4 clients.']);
  });

  it('2: a page left while the look is on its way asks nothing afterwards', async () => {
    const check = WAYS[1];
    await start(check);
    let go: () => void = () => undefined;
    through(() => new Promise<void>((r) => { go = r; }));
    await press('ask-send');
    await act(async () => ref.goBack());
    await act(async () => { go(); await new Promise((r) => setTimeout(r, 5)); });
    expect([pages().at(-1), questions()]).toEqual(['SeveralActions', []]);
  });

  it.each(WAYS)('3: $yes, the look at the press fails: it says so, no number on the button, in the question or in the line', async (w) => {
    await start(w);
    offline.on = true;
    await press(w.button);
    expect(screen.getByText(/^The client count did not load\. /)).toBeTruthy();
    expect(words(w.button)).toBe(w.yes === 'Send' ? 'Send now' : 'Ask the selected clients');
    expect(questions()).toEqual([`${w.yes === 'Send' ? 'Send to' : 'Ask'} the selected clients now?`]);
    await answer(w.yes);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(words('lookup-said')).toBe('Sent.');
  });

  it.each(WAYS)('3: $yes, opened a second time without a connection: the older number is gone; back online the press looks and names Ben first', async (w) => {
    await start(w);
    await act(async () => ref.goBack());
    if (w.yes === 'Send') await answer('Discard');
    await waitFor(() => screen.getByTestId(w.page));
    offline.on = true;
    await enter(w);
    await waitFor(() => expect(screen.getByText(/^The client count did not load\. /)).toBeTruthy());
    expect(words(w.button)).not.toMatch(/\d/);
    jest.mocked(Alert.alert).mockClear();
    offline.on = false;
    blocked = ['c2'];
    await press(w.button);
    expect([questions(), screen.queryByText(/did not load/)]).toEqual([[], null]);
    expect(screen.getByText(BEN)).toBeTruthy();
    await press(w.button);
    expect(questions()).toEqual([`${w.three} now?`]);
  });

  it('4: the check-in waits until it is known who is left out', async () => {
    let go: () => void = () => undefined;
    through((url) => (url.endsWith('/preview') ? new Promise<void>((r) => { go = r; }) : undefined));
    await start(WAYS[1]);
    expect(screen.getByTestId('ask-send').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    await press('ask-send');
    expect(questions()).toEqual([]);
    await act(async () => { go(); await new Promise((r) => setTimeout(r, 5)); });
    await waitFor(() => expect(words('ask-send')).toBe('Ask 4 clients'));
  });

  it('5: a first name stands alone only when nobody else on the whole list has it', async () => {
    await open([...LONG, row('b1', 'Bea Baker'), row('b2', 'Bea Stone'), row('b3', 'Cleo Ray')]);
    await goSelect();
    await press('select-row-b1');
    await press('select-next');
    expect(screen.getByText('Bea Baker')).toBeTruthy();
    await act(async () => ref.goBack());
    await press('select-row-b3');
    blocked = ['b1'];
    await toMessage();
    expect(screen.getByTestId('picked-to').props.children).toBe('Bea Baker and Cleo');
    await screen.findByText('Bea Baker does not get it: messages between you are closed.');
  });

  it('6: "Show picked" stands on the list opened through "Change" with nothing narrowed, and not on the way in', async () => {
    await open();
    await goSelect();
    await pickFour();
    expect(screen.queryByTestId('select-show')).toBeNull();
    await toMessage();
    await press('picked-change');
    await waitFor(() => screen.getByTestId('select-show'));
    expect([shownRows().length, words('select-show'), screen.queryByTestId('select-hidden')]).toEqual([15, 'Show picked', null]);
    await press('select-show');
    expect(shownRows()).toEqual(['c1', 'c2', 'c13', 'c15']);
    await press('select-show');
    expect(shownRows()).toHaveLength(15);
    await press('select-all');
    expect(screen.queryByTestId('select-show')).toBeNull();
  });

  it.each(WAYS)('2, 3: $yes, everybody left out, and the page could not look: back online nothing is asked for 0 clients', async (w) => {
    blocked = ['c13', 'c2', 'c1', 'c15'];
    await start(w);
    await act(async () => ref.goBack());
    if (w.yes === 'Send') await answer('Discard');
    await waitFor(() => screen.getByTestId(w.page));
    offline.on = true;
    await enter(w);
    await waitFor(() => expect(screen.getByText(/^The client count did not load\. /)).toBeTruthy());
    jest.mocked(Alert.alert).mockClear();
    offline.on = false;
    await press(w.button);
    expect([questions(), screen.getByTestId(w.button).props.accessibilityState.disabled]).toEqual([[], true]);
  });

  // Two presses in one breath are not good for a case after this one: it stays the last.
  it('2: two presses in one breath take one look and ask once', async () => {
    await start(WAYS[0]);
    const before = looks();
    const button = screen.getByTestId('composer-send');
    const [a, b] = [fireEvent.press(button), fireEvent.press(button)];
    await a; await b;
    await waitFor(() => expect(questions().length).toBeGreaterThan(0));
    expect([questions(), looks() - before]).toEqual([['Send to 4 clients now?'], 1]);
  });
});

describe('A4', () => { it('A4 two quick taps on Change open one page', async () => {
  await open(); await goSelect(); await pickFour(); await toMessage();
  const el = screen.getByTestId('picked-change'); const a = fireEvent.press(el); const b = fireEvent.press(el); await a; await b; await act(async () => undefined);
  expect(pages()).toEqual(['ClientsList', 'SelectClients', 'SeveralActions', 'CoachBroadcastComposer', 'SelectClients']);
}); });
