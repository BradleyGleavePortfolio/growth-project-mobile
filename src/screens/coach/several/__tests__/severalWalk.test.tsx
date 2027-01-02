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
// What stands on broadcasts, alone: the rows of the Programs tab's own switches are in severalGive.test.tsx.
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, mwbPrograms: false, mealPlansV2: false } };
});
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
import { drawn } from '../../../../testSupport/answers';
import BroadcastComposerScreen from '../../broadcasts/BroadcastComposerScreen';
import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import AskCheckInScreen from '../AskCheckInScreen';
import SelectClientsScreen from '../SelectClientsScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';

// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
const oneDay = () => jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
oneDay();
beforeEach(() => { oneDay(); }); // a case with a clock of its own ends with the real one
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
  if (id === 'composer-send' || id === 'ask-send') await drawn(qc); // the look at the press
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

describe('1: the way in', () => {
  it.each([['14 clients, at the sentence over the card', SHORT], ['15 clients, at the head of the section', LONG]])('%s', async (_name, rows) => {
    await open(rows);
    await waitFor(() => expect(screen.getByTestId('lookup-select')).toBeTruthy());
    const beside = rows === SHORT ? 'lookup-sentence' : 'lookup-everyone';
    expect(rows === SHORT ? screen.queryByTestId('lookup-search') : screen.getByTestId('lookup-search')).toEqual(rows === SHORT ? null : expect.anything());
    expect(screen.getByTestId(beside)).toBeTruthy();
    await press('lookup-select');
    await waitFor(() => expect(pages()).toEqual(['ClientsList', 'SelectClients']));
    expect(ref.getCurrentRoute()?.params).toEqual({ from: { filter: null, query: '' } });
  });

  it('not with one client, not on Archived, and not among the results when there are none', async () => {
    await open([SHORT[0]]);
    expect(screen.queryByTestId('lookup-select')).toBeNull();
    await cleanup();
    await open();
    await waitFor(() => screen.getByTestId('lookup-select'));
    await fireEvent.changeText(screen.getByTestId('lookup-search'), 'nobody');
    expect(screen.queryByTestId('lookup-select')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('lookup-search'), '');
    await press('lookup-chip-archived');
    await waitFor(() => screen.getByText('Zed Old'));
    expect(screen.queryByTestId('lookup-select')).toBeNull();
  });

  it('13: not while the server has no broadcasts; a first look without an answer is asked again on a pull', async () => {
    mockGet.mockRejectedValue({ response: { status: 503, data: { code: 'broadcasts.disabled' } } });
    await open();
    expect(screen.queryByTestId('lookup-select')).toBeNull();
    await fireEvent(screen.getByTestId('lookup-az-c2'), 'longPress');
    expect(pages()).toEqual(['ClientsList']);
    await cleanup();
    appQueryClient()?.clear();
    mockGet.mockRejectedValue(new Error('offline'));
    await open();
    expect(screen.queryByTestId('lookup-select')).toBeNull();
    mockGet.mockResolvedValue({ data: { items: [], next_cursor: null } });
    await act(async () => { await screen.getByTestId('lookup-scroll').props.refreshControl.props.onRefresh(); });
    // The app's query client asks a lost read again by itself after a second or two; the pull joins that one.
    await waitFor(() => expect(screen.getByTestId('lookup-select')).toBeTruthy(), { timeout: 10000 });
  }, 20000);

  it('a long press on a row opens it with that client picked; a press still opens the sheet', async () => {
    await open();
    await waitFor(() => screen.getByTestId('lookup-select'));
    await fireEvent(screen.getByTestId('lookup-az-c2'), 'longPress');
    await waitFor(() => expect(pages()).toEqual(['ClientsList', 'SelectClients']));
    expect(checked()).toEqual(['c2']);
  });

  it('the filter and the words of the list come along, and the same clients stand in the same order', async () => {
    await open();
    await press('lookup-chip-quiet');
    const list = screen.getAllByTestId(/^lookup-row-/).map((r) => String(r.props.testID).slice(11));
    expect(list).toHaveLength(12);
    await goSelect();
    expect(ref.getCurrentRoute()?.params).toEqual({ from: { filter: 'quiet', query: '' } });
    expect(shownRows()).toEqual(list);
    for (const f of ['review', 'messages', 'quiet', 'new']) {
      await act(async () => ref.goBack());
      const there = screen.getByTestId(`lookup-chip-${f}`).props.accessibilityLabel;
      await goSelect();
      await waitFor(() => expect(screen.getByTestId(`select-chip-${f}`).props.accessibilityLabel).toBe(there));
    }
  });

  it('ended plans come along too, in the order of the server', async () => {
    await open();
    await waitFor(() => screen.getByTestId('lookup-chip-ended'));
    await press('lookup-chip-ended');
    await goSelect();
    await waitFor(() => expect(shownRows()).toEqual(['c9', 'c4']));
    expect(words('select-row-c9')).toContain('Plan ended 1 day ago');
  });
});

describe('2 to 6: the picking', () => {
  it('2, 6: none, one, four; the title counts, the foot waits', async () => {
    await open();
    await goSelect();
    expect(screen.getByText('None selected yet')).toBeTruthy();
    expect(screen.getByTestId('select-next').props.accessibilityState.disabled).toBe(true);
    await press('select-next');
    expect(pages()).toEqual(['ClientsList', 'SelectClients']);
    expect(words('select-next')).toBe('Pick clients first');
    await press('select-row-c1');
    expect(words('select-next')).toBe('Next, 1 client');
    await press('select-row-c1');
    await pickFour();
    expect(screen.getByText('4 selected')).toBeTruthy();
    expect(words('select-next')).toBe('Next, 4 clients');
  });

  it('3: the row is the checkbox and says name, line and whether it is picked', async () => {
    await open();
    await goSelect();
    const ana = screen.getByTestId('select-row-c1');
    expect(ana.props).toMatchObject({ accessibilityRole: 'checkbox', accessibilityLabel: 'Ana Lopez, Logged today', accessibilityState: { checked: false } });
    await press('select-row-c1');
    expect(screen.getByTestId('select-row-c1').props.accessibilityState).toEqual({ checked: true });
  });

  it('4: Select all takes what is shown and adds to what was picked; Clear lets all go', async () => {
    await open();
    await goSelect();
    expect(words('select-all')).toBe('Select all');
    await press('select-row-c1');
    await press('select-row-c2'); // both logged less than three days ago
    await press('select-chip-quiet');
    expect(words('select-all')).toBe('Select all 12');
    expect(screen.getByText('2 more are picked but not shown.')).toBeTruthy();
    await press('select-all');
    expect(screen.getByText('14 selected')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith('14 selected');
    expect(screen.getByText('2 more are picked but not shown.')).toBeTruthy();
    await press('select-show');
    expect(checked()).toHaveLength(14);
    expect(shownRows()).toHaveLength(14);
    await press('select-row-c1'); // stays in sight, so a slip can be mended
    expect([shownRows().length, checked().length]).toEqual([14, 13]);
    expect(words('select-all')).toBe('Select all 14');
    await press('select-show');
    expect(shownRows()).toHaveLength(15);
    await press('select-all');
    expect(words('select-all')).toBe('Clear');
    await press('select-all');
    expect(screen.getByText('None selected yet')).toBeTruthy();
  });

  it('3, 4: who is picked is shown in the order of the list, not in the order of the taps', async () => {
    await open();
    await goSelect();
    await pickFour();
    await press('select-chip-new');
    await press('select-show');
    expect(shownRows()).toEqual(['c1', 'c2', 'c13', 'c15']);
  });

  it('4: a search that finds nobody offers Clear for what is picked, and nothing when nobody is', async () => {
    await open();
    await goSelect();
    await fireEvent.changeText(screen.getByTestId('select-search'), 'nobody');
    expect(screen.queryByTestId('select-all')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('select-search'), 'quiet nina');
    expect(shownRows()).toEqual(['c14']);
    await press('select-row-c14');
    await fireEvent.changeText(screen.getByTestId('select-search'), 'nobody');
    expect(words('select-all')).toBe('Clear');
    expect(screen.getByText('1 more is picked but not shown.')).toBeTruthy();
  });

  it('4: a filter whose numbers did not come shows nobody, so Select all cannot take everybody', async () => {
    await open();
    mockUnread.mockRejectedValue(new Error('offline'));
    await goSelect();
    await press('select-chip-messages');
    await waitFor(() => expect(screen.getByTestId('select-error')).toBeTruthy());
    expect([shownRows(), screen.queryByTestId('select-all')]).toEqual([[], null]);
    mockUnread.mockResolvedValue({ data: { by_client: { c3: 1 } } });
    await fireEvent.press(within(screen.getByTestId('select-error')).getByRole('button'));
    await waitFor(() => expect(shownRows()).toEqual(['c3']));
  });

  it.each([['under 15 as on the short list', SHORT, 'Read, not answered'], ['from 15 on as on the long one', LONG, 'Logged yesterday']])('3: a client who was read and not answered: %s', async (_name, rows, line) => {
    mockUnread.mockResolvedValue({ data: { total: 0, by_client: {}, closed_client_ids: [], unanswered_by_client: { c2: { count: 1, since: '2026-12-01T10:00:00.000Z', last_at: '2026-12-01T10:00:00.000Z', last_message_id: 'm1' } } } });
    await open(rows);
    if (rows === SHORT) expect(words('lookup-row-c2')).toContain(line);
    await goSelect();
    await waitFor(() => expect(screen.getByTestId('select-row-c2').props.accessibilityLabel).toBe(`Ben Carter, ${line}`));
  });

  it('5: a client with a closed chat can be picked', async () => {
    mockBlocked.mockResolvedValue({ data: { blocked: [{ id: 'c2', name: 'Ben Carter' }] } });
    await open();
    await goSelect();
    await press('select-row-c2');
    expect(checked()).toEqual(['c2']);
  });

  it('6: 201 picked wait, and say what helps', async () => {
    await open(Array.from({ length: 201 }, (_, i) => row(`n${i}`, `Client ${1000 + i}`)));
    await goSelect();
    await press('select-all');
    expect(words('select-next')).toBe('Pick 200 clients or fewer.');
    await press('select-next');
    expect(pages()).toEqual(['ClientsList', 'SelectClients']);
    await press('select-row-n0');
    expect(words('select-next')).toBe('Next, 200 clients');
  });

  it('a client who leaves while the page stands open is not picked any more; the others are', async () => {
    await open();
    await goSelect();
    await pickFour();
    mockClients.mockResolvedValue({ data: LONG.filter((r) => r.id !== 'c2') });
    await act(async () => { await screen.getByTestId('select-clients-scroll').props.refreshControl.props.onRefresh(); });
    expect(screen.getByText('3 selected')).toBeTruthy();
    await press('select-next');
    expect(ref.getCurrentRoute()?.params).toEqual({ ids: ['c13', 'c1', 'c15'] });
  });

  it('the numbers are read again on a pull, and a chat the server closed meanwhile counts no more', async () => {
    await open();
    await goSelect();
    expect(screen.getByTestId('select-chip-messages').props.accessibilityLabel).toBe('New messages, 1');
    expect(words('select-row-c3')).toContain('2 new messages');
    mockUnread.mockResolvedValue({ data: { total: 0, by_client: {}, closed_client_ids: ['c3'] } });
    await act(async () => { await screen.getByTestId('select-clients-scroll').props.refreshControl.props.onRefresh(); });
    expect(screen.getByTestId('select-chip-messages').props.accessibilityLabel).toBe('New messages, 0');
    expect(words('select-row-c3')).toBe('CH Chris Hall Logged 2 days ago'.replace('Logged', 'Last logged'));
  });

  it('two clients with one name show their email', async () => {
    await open([...SHORT, row('s1', 'Sam Lee'), row('s2', 'Sam Lee')]);
    await goSelect();
    expect(words('select-row-s1')).toContain('s1@example.com');
    expect(words('select-row-s2')).toContain('s2@example.com');
    expect(words('select-row-c1')).not.toContain('@');
  });
});

describe('7: what to do', () => {
  it('four, nine and one: the title, the names, and only what works', async () => {
    await open();
    await goSelect();
    await pickFour();
    await press('select-next');
    expect(screen.getByText('4 clients')).toBeTruthy();
    expect(screen.getByText('Maya, Ben, Ana and Omar')).toBeTruthy();
    await waitFor(() => screen.getByTestId('several-message'));
    expect(screen.getByTestId('several-message').props.accessibilityLabel).toBe('Send a message. Each gets it in their own chat.');
    expect(screen.getByTestId('several-check-in').props.accessibilityLabel).toBe('Ask for a check-in. Mood, energy, sleep and a line.');
    expect(screen.queryAllByTestId(/^several-(?!actions)/)).toHaveLength(2);
    await act(async () => ref.goBack());
    expect(checked()).toHaveLength(4);
    for (const id of ['c13', 'c2', 'c1']) await press(`select-row-${id}`);
    await press('select-next');
    expect(screen.getAllByText('Omar')).toHaveLength(1);
    expect(screen.queryByText('1 client')).toBeNull();
  });

  it('13: no row for a message once the server has no broadcasts', async () => {
    await open();
    await goSelect();
    await press('select-row-c1');
    appQueryClient()?.clear(); // the answer of five minutes ago is used up
    mockGet.mockRejectedValue({ response: { status: 503, data: { code: 'broadcasts.disabled' } } });
    await press('select-next');
    await act(async () => undefined);
    expect(screen.queryAllByTestId(/^several-(?!actions)/)).toEqual([]);
  });
});

describe('8 to 10, 12: the message', () => {
  const start = async () => { await open(); await goSelect(); await pickFour(); await toMessage(); };

  it('8, 10: now: the ids in the request, one question, back on the list with one line for six seconds, nobody picked', async () => {
    blocked = ['c2'];
    await start();
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ben, Ana and Omar');
    expect(screen.queryByTestId('composer-audience-all')).toBeNull();
    await screen.findByText('Ben does not get it: messages between you are closed.');
    expect(words('composer-send')).toBe('Send to 3 clients');
    await fireEvent.changeText(screen.getByTestId('composer-body'), ' Hi {first_name}, all right? ');
    await press('composer-send');
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Send to 3 clients now?');
    expect(creates()).toHaveLength(0);
    jest.useFakeTimers({ now: Date.now() });
    await answer('Send');
    await act(async () => { await jest.advanceTimersByTimeAsync(10); });
    expect(creates()).toHaveLength(1);
    expect(creates()[0][1]).toEqual({
      body: 'Hi {first_name}, all right?', segment: { match: 'all', rules: [{ field: 'client', op: 'in', values: ['c13', 'c2', 'c1', 'c15'] }] },
      timezone: expect.any(String), send_at: null, recurrence: null, status: 'scheduled',
    });
    expect(pages()).toEqual(['ClientsList']);
    expect(words('lookup-said')).toBe('Sent to 3 clients.');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Sent to 3 clients.');
    await act(async () => { await jest.advanceTimersByTimeAsync(5900); });
    expect(screen.getByTestId('lookup-said')).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(200); });
    expect(screen.queryByTestId('lookup-said')).toBeNull();
    jest.useRealTimers();
    await goSelect();
    expect(checked()).toEqual([]);
  });

  it.each([['later', 'Schedule', null], ['repeat-weekly', 'Start', 'weekly']])('8, 10: %s: the same ids, and the line says when', async (which, button, freq) => {
    const at = new Date(2027, 0, 18, 9, 0).toISOString();
    await start();
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { const r = await made(url, body); return url.endsWith('/preview') ? r : { data: { ...r.data, next_run_at: at, recurrence: freq ? { ...r.data.recurrence, anchor_date: day(0) } : null } }; });
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await press(`composer-${which}`);
    await press('composer-send');
    await answer(button);
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    const sent = creates()[0][1];
    expect(sent.segment).toEqual({ match: 'all', rules: [{ field: 'client', op: 'in', values: ['c13', 'c2', 'c1', 'c15'] }] });
    expect([typeof sent.send_at, sent.recurrence?.freq ?? null]).toEqual([freq ? 'object' : 'string', freq]);
    expect(words('lookup-said')).toMatch(/^Planned for Mon, Jan 18, 9:00\sAM\.$/);
  });

  it('9: who is not on the list any more is named; all out: the button waits', async () => {
    blocked = ['c2'];
    gone = ['c15'];
    await start();
    await screen.findByText('Omar is not on your list any more.');
    expect(words('composer-send')).toBe('Send to 2 clients');
    await cleanup();
    blocked = ['c13', 'c2', 'c1', 'c15'];
    gone = [];
    await start();
    await screen.findByText('Maya, Ben, Ana and 1 more do not get it: messages between you are closed.');
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    expect(screen.getByTestId('composer-send').props.accessibilityState.disabled).toBe(true);
    await press('composer-send');
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('8: two hundred with names of sixty letters, two of them without a name: all of them are in the request', async () => {
    const many = Array.from({ length: 198 }, (_, i) => row(`n${i}`, `Maximiliana${i} Alexandrovna Featherstonehaugh-Wollstonecraft`));
    await open([...many, { ...row('x1', ''), email: '' }, row('x2', '')]);
    await goSelect();
    expect(screen.getByTestId('select-row-x1').props.accessibilityLabel).toMatch(/^Unnamed client, /);
    expect(screen.getByTestId('select-row-x2').props.accessibilityLabel).toMatch(/^x2@example.com, /);
    await press('select-all');
    await toMessage();
    expect(screen.getByTestId('picked-to').props.children).toMatch(/^Maximiliana0, Maximiliana1 and 198 more$/);
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    await waitFor(() => expect(words('composer-send')).toBe('Send to 200 clients'));
    await press('composer-send');
    await answer('Send');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(new Set(creates()[0][1].segment.rules[0].values).size).toBe(200);
  });

  it('10: ten presses and ten answers send once; a lost answer goes again under the same key', async () => {
    await start();
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { if (url.endsWith('/preview')) return made(url, body); throw new Error('no answer'); });
    for (let i = 0; i < 10; i += 1) await press('composer-send');
    const asked = jest.mocked(Alert.alert).mock.calls.map((c) => c[2]?.find((b) => b.text === 'Send'));
    await act(async () => { asked.forEach((b) => b?.onPress?.()); });
    await waitFor(() => screen.getByTestId('composer-error'));
    expect(creates()).toHaveLength(1);
    mockPost.mockImplementation(made);
    await press('composer-send');
    await answer('Send');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    const keys = creates().map((c) => c[2].headers['Idempotency-Key']);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
  });

  it('12: Change lays the picking over the message: the words stay, and every page has the new picks', async () => {
    await start();
    await fireEvent.changeText(screen.getByTestId('composer-body'), 'Typed already');
    await press('picked-change');
    await waitFor(() => expect(pages()).toEqual(['ClientsList', 'SelectClients', 'SeveralActions', 'CoachBroadcastComposer', 'SelectClients']));
    expect(Alert.alert).not.toHaveBeenCalled();
    await waitFor(() => expect(checked().sort()).toEqual(['c1', 'c13', 'c15', 'c2']));
    await press('select-row-c2');
    await press('select-next');
    await waitFor(() => expect(pages()).toEqual(['ClientsList', 'SelectClients', 'SeveralActions', 'CoachBroadcastComposer']));
    expect(screen.getByTestId('composer-body').props.value).toBe('Typed already');
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ana and Omar');
    await act(async () => ref.goBack());
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Discard this message?');
    expect(pages()).toHaveLength(4);
    await answer('Discard');
    await waitFor(() => expect(screen.getByText('3 clients')).toBeTruthy());
    await act(async () => ref.goBack());
    expect(checked().sort()).toEqual(['c1', 'c13', 'c15']);
  });
});

describe('11, 12: the check-in', () => {
  const start = async (button = /^Ask \d/) => {
    await open();
    await goSelect();
    await pickFour();
    await press('select-next');
    await waitFor(() => screen.getByTestId('several-check-in'));
    await press('several-check-in');
    await waitFor(() => screen.getByTestId('ask-body'));
    await waitFor(() => expect(words('ask-send')).toMatch(button));
  };

  it('11: a message now, with the card and without a note, to the picked who get it', async () => {
    blocked = ['c2'];
    await start();
    expect(screen.getByTestId('ask-body').props.value).toBe('How was your week, {first name}? It takes a minute.');
    expect(screen.getByText('They answer with mood, energy, sleep and a line for you.')).toBeTruthy();
    expect(screen.getByText('Ben does not get it: messages between you are closed.')).toBeTruthy();
    expect(words('ask-send')).toBe('Ask 3 clients');
    await press('ask-send');
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.slice(0, 2)).toEqual(['Ask 3 clients now?', 'Each client gets it in their own thread now. If a client picked quiet hours, the phone stays silent until they end.']);
    expect(creates()).toHaveLength(0);
    await answer('Ask');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(creates().map((c) => c[1])).toEqual([{
      body: 'How was your week, {first_name}? It takes a minute.', segment: { match: 'all', rules: [{ field: 'client', op: 'in', values: ['c13', 'c2', 'c1', 'c15'] }] },
      timezone: expect.any(String), send_at: null, recurrence: null, card: { type: 'check_in' }, status: 'scheduled',
    }]);
    expect(words('lookup-said')).toBe('Sent to 3 clients.');
  });

  it('11: refused, it says why over the button and goes again under the same key; without words it does not go; all out, it waits', async () => {
    await start();
    const made = mockPost.getMockImplementation()!;
    mockPost.mockImplementation(async (url: string, body: never) => { if (url.endsWith('/preview')) return made(url, body); throw { response: { status: 500, data: {} } }; });
    await press('ask-send');
    await answer('Ask');
    await waitFor(() => expect(screen.getByTestId('ask-error').props.children).toMatch(/nothing was sent/));
    mockPost.mockImplementation(made);
    await press('ask-send');
    await answer('Ask');
    await waitFor(() => expect(pages()).toEqual(['ClientsList']));
    expect(new Set(creates().map((c) => c[2].headers['Idempotency-Key'])).size).toBe(1);
    await cleanup();
    await start();
    await fireEvent.changeText(screen.getByTestId('ask-body'), '  ');
    await press('ask-send');
    expect(screen.getByTestId('ask-error').props.children).toBe('Write the message first.');
    await fireEvent.changeText(screen.getByTestId('ask-body'), 'How was {week}?');
    await press('ask-send');
    expect(screen.getByTestId('ask-error').props.children).toMatch(/^\{week\} cannot be filled in\./);
    await cleanup();
    blocked = ['c13', 'c2', 'c1', 'c15'];
    await start(/^Ask the selected clients$/);
    expect(screen.getByTestId('ask-send').props.accessibilityState.disabled).toBe(true);
  });

  it('12: Back leaves at once from the first words and asks from changed ones; Change keeps them', async () => {
    await start();
    await act(async () => ref.goBack());
    expect(Alert.alert).not.toHaveBeenCalled();
    await press('several-check-in');
    await waitFor(() => screen.getByTestId('ask-body'));
    await fireEvent.changeText(screen.getByTestId('ask-body'), 'My own words');
    await press('picked-change');
    await waitFor(() => screen.getByTestId('select-next'));
    await waitFor(() => expect(checked()).toHaveLength(4));
    await press('select-row-c1');
    await press('select-next');
    expect(screen.getByTestId('ask-body').props.value).toBe('My own words');
    expect(screen.getByTestId('picked-to').props.children).toBe('Maya, Ben and Omar');
    await act(async () => ref.goBack());
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Discard this message?');
    expect(pages().at(-1)).toBe('AskCheckIn');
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
    await drawn(qc);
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
    go(); await drawn(qc);
    expect(questions()).toEqual(['Send to 4 clients now?']);
    expect(heldNow().some(Boolean)).toBe(false);
    await answer('Send');
    expect(heldNow()).toEqual([true, true, true, true]);
    expect(screen.getByTestId('composer-send').props).toMatchObject({ accessibilityLabel: 'Sending', accessibilityState: { disabled: true, busy: true } });
    await press('composer-later');
    await press('composer-repeat-daily');
    await press('picked-change');
    expect(pages().at(-1)).toBe('CoachBroadcastComposer');
    go(); await drawn(qc);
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
    go(); await drawn(qc);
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
    go(); await drawn(qc);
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
