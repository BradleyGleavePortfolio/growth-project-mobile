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

// ---- LO round 1: what a coach meets. Each case writes down what came back.
import { appendFileSync } from 'fs';
const note = (what: string, v: unknown) => appendFileSync('/tmp/lo-seen.txt', `${what} => ${typeof v === 'string' ? v : JSON.stringify(v)}\n`);
const lastAlert = () => jest.mocked(Alert.alert).mock.calls.at(-1)?.[0] ?? null;
const FIRST = ['Ada', 'Bea', 'Cal', 'Dan', 'Eva', 'Fay', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim', 'Leo', 'Mia', 'Ned', 'Oda', 'Pam', 'Quin', 'Ray', 'Sue', 'Tom'];
const LAST = ['Archer', 'Baker', 'Cole', 'Drew'];
/** 80 clients; every seventh is quiet (4 or more days). Four share each first name. */
const EIGHTY = Array.from({ length: 80 }, (_, i) => row(`m${i}`, `${FIRST[i % 20]} ${LAST[Math.floor(i / 20)]}`, i % 7 === 0 ? 4 + (i % 5) : i % 3));
const QUIET = EIGHTY.filter((_, i) => i % 7 === 0).map((r) => r.id);
const text = (re: RegExp) => screen.queryAllByText(re).map((t) => [t.props.children].flat(3).join(''));
const presses = { n: 0 };
const tap = async (id: string) => { presses.n += 1; await press(id); };

it('LO 1: Monday, 80 clients: to all who are quiet, tap by tap', async () => {
  await open(EIGHTY);
  await waitFor(() => screen.getByTestId('lookup-select'));
  presses.n = 0;
  await tap('lookup-chip-quiet');
  const list = screen.getAllByTestId(/^lookup-row-/).map((r) => String(r.props.testID).slice(11));
  await tap('lookup-select');
  await waitFor(() => screen.getByTestId('select-next'));
  await act(async () => undefined);
  note('1 the button of the picking', words('select-all'));
  await tap('select-all');
  note('1 foot', words('select-next'));
  await tap('select-next');
  await waitFor(() => screen.getByTestId('several-message'));
  note('1 what to do, title and names', [text(/^\d+ clients$/), text(/more$/)]);
  await tap('several-message');
  await waitFor(() => screen.getByTestId('composer-body'));
  await waitFor(() => expect(words('composer-send')).toMatch(/Send to/));
  await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi {first_name}, all right?');
  await tap('composer-send');
  note('1 question', lastAlert());
  presses.n += 1;
  await answer('Send');
  await waitFor(() => expect(pages()).toEqual(['ClientsList']));
  const went = creates()[0][1].segment.rules;
  note('1 taps', presses.n);
  note('1 line', words('lookup-said'));
  note('1 the filter of the list is still on', screen.getByTestId('lookup-chip-quiet').props.accessibilityState);
  expect(went).toHaveLength(1);
  expect([...went[0].values].sort()).toEqual([...QUIET].sort());
  expect(went[0].values).toEqual(list);
});

it('LO 2: one of four with the same first name is picked: which one do the pages name', async () => {
  await open(EIGHTY);
  await goSelect();
  await press('select-row-m21'); // Bea Baker; Bea Archer, Bea Cole and Bea Drew are on the list too
  await press('select-next');
  await waitFor(() => screen.getByTestId('several-message'));
  note('2 one picked, title', text(/^Bea/));
  await press('several-message');
  await waitFor(() => screen.getByTestId('composer-body'));
  await waitFor(() => expect(words('composer-send')).toMatch(/Send to/));
  note('2 To', screen.getByTestId('picked-to').props.children);
  blocked = ['m21'];
  await cleanup();
  await open(EIGHTY);
  await goSelect();
  await press('select-row-m21');
  await press('select-row-m2');
  await toMessage();
  await screen.findByText(/does not get it/);
  note('2 To, and who is left out', [screen.getByTestId('picked-to').props.children, text(/does not get it/)]);
});

it('LO 3: nothing narrows the list: is there a way to see who is picked', async () => {
  await open(EIGHTY);
  await press('lookup-chip-quiet');
  await goSelect();
  await press('select-all');
  await toMessage();
  await press('picked-change');
  await waitFor(() => expect(pages().at(-1)).toBe('SelectClients'));
  await act(async () => undefined);
  const rows = shownRows();
  note('3 Change: rows shown, picked, the places of the picked', [rows.length, checked().length, checked().map((id) => rows.indexOf(id))]);
  note('3 Change: the line and "Show picked"', [screen.queryByTestId('select-hidden') !== null, screen.queryByTestId('select-show') !== null]);
  await cleanup();
  await open(EIGHTY);
  await waitFor(() => screen.getByTestId('lookup-select'));
  await fireEvent(screen.getByTestId('lookup-az-m79'), 'longPress'); // Tom Drew, the last but none
  await waitFor(() => expect(pages()).toEqual(['ClientsList', 'SelectClients']));
  await act(async () => undefined);
  note('3 long press on Tom Drew: place of the row, line, "Show picked"', [shownRows().indexOf('m79'), screen.queryByTestId('select-hidden') !== null, screen.queryByTestId('select-show') !== null]);
});

const four = async () => { await open(); await goSelect(); await pickFour(); await toMessage(); };
const looks = () => mockPost.mock.calls.filter(([url]) => String(url).endsWith('/preview')).length;

it('LO 4: a block between the look and the press', async () => {
  await four();
  await waitFor(() => expect(words('composer-send')).toBe('Send to 4 clients'));
  const before = looks();
  blocked = ['c2'];
  await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
  await press('composer-send');
  note('4 question', lastAlert());
  await answer('Send');
  await waitFor(() => expect(pages()).toEqual(['ClientsList']));
  note('4 three get it; the line; looks taken after the page opened', [words('lookup-said'), looks() - before]);
});

it('LO 5: the look fails, then the connection is back and Ben is closed', async () => {
  blocked = ['c2'];
  const made = mockPost.getMockImplementation()!;
  mockPost.mockImplementation(async (url: string, body: never) => { if (url.endsWith('/preview')) throw new Error('offline'); return made(url, body); });
  await four();
  await waitFor(() => expect(text(/did not load/)).toHaveLength(1));
  note('5 the words', text(/did not load/));
  note('5 a control that looks again', screen.queryAllByText(/^(Try again|Retry)$/).length);
  mockPost.mockImplementation(made);
  await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
  const before = looks();
  await press('composer-send');
  note('5 question, looks taken at the press', [lastAlert(), looks() - before]);
  await answer('Send');
  await waitFor(() => expect(pages()).toEqual(['ClientsList']));
  note('5 the line; was Ben named anywhere', [words('lookup-said'), text(/not get it/).length > 0]);
});

it('LO 6: the same four again, the new look fails: what stands there', async () => {
  await four();
  await waitFor(() => expect(words('composer-send')).toBe('Send to 4 clients'));
  await act(async () => ref.goBack());
  blocked = ['c2'];
  const made = mockPost.getMockImplementation()!;
  mockPost.mockImplementation(async (url: string, body: never) => { if (url.endsWith('/preview')) throw new Error('offline'); return made(url, body); });
  await press('several-message');
  await waitFor(() => screen.getByTestId('composer-body'));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  note('6 button, any word that the look failed', [words('composer-send'), text(/did not load/).length]);
});

it('LO 7: Clear while a filter is on, with others picked out of sight', async () => {
  await open();
  await goSelect();
  await press('select-row-c1');
  await press('select-row-c2');
  await press('select-chip-quiet');
  await press('select-all');
  note('7 before', [text(/selected$/), words('select-hidden'), words('select-all')]);
  await press('select-all');
  note('7 after Clear', [text(/selected/), screen.queryByTestId('select-hidden') !== null]);
});

it('LO 8: "Change" pressed twice at once', async () => {
  await four();
  const change = screen.getByTestId('picked-change');
  await Promise.all([fireEvent.press(change), fireEvent.press(change)]);
  await act(async () => undefined);
  note('8 pages', pages());
});

it('LO 9: "Schedule" pressed while the message is on its way', async () => {
  await four();
  await waitFor(() => expect(words('composer-send')).toBe('Send to 4 clients'));
  const made = mockPost.getMockImplementation()!;
  let go: (() => void) | undefined;
  mockPost.mockImplementation(async (url: string, body: never) => { const r = await made(url, body); if (url.endsWith('/preview')) return r; await new Promise<void>((d) => { go = d; }); return { data: { ...r.data, next_run_at: new Date().toISOString() } }; });
  await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
  await press('composer-send');
  await answer('Send');
  await press('composer-later');
  await act(async () => { go?.(); });
  await waitFor(() => expect(pages()).toEqual(['ClientsList']));
  note('9 the line of a message that went out now', words('lookup-said').replace(/\d/g, '9'));
});

it('LO 10: a lost answer: what the coach reads, then leaves', async () => {
  await open();
  await goSelect();
  await pickFour();
  await press('select-next');
  await waitFor(() => screen.getByTestId('several-check-in'));
  await press('several-check-in');
  await waitFor(() => expect(words('ask-send')).toBe('Ask 4 clients'));
  const made = mockPost.getMockImplementation()!;
  mockPost.mockImplementation(async (url: string, body: never) => { const r = await made(url, body); if (url.endsWith('/preview')) return r; throw new Error('timeout'); });
  await press('ask-send');
  await answer('Ask');
  await waitFor(() => screen.getByTestId('ask-error'));
  note('10 the server has it, the answer is lost', screen.getByTestId('ask-error').props.children);
  await act(async () => ref.goBack());
  note('10 Back asks nothing', [lastAlert(), pages().at(-1)]);
});

it('LO 11: all out on the check-in; the page while it counts', async () => {
  blocked = ['c13', 'c2', 'c1', 'c15'];
  const made = mockPost.getMockImplementation()!;
  let go: (() => void) | undefined;
  mockPost.mockImplementation(async (url: string, body: never) => { await new Promise<void>((d) => { go = d; }); return made(url, body); });
  await open();
  await goSelect();
  await pickFour();
  await press('select-next');
  await waitFor(() => screen.getByTestId('several-check-in'));
  await press('several-check-in');
  await waitFor(() => screen.getByTestId('ask-body'));
  note('11 while it counts: button, words', [words('ask-send'), screen.getByTestId('ask-send').props.accessibilityState, text(/ount/)]);
  await act(async () => { go?.(); });
  await waitFor(() => expect(screen.getByTestId('ask-send').props.accessibilityState.disabled).toBe(true));
  note('11 all out: button, why', [words('ask-send'), text(/not get it/)]);
});

it('LO 12: the answer about broadcasts is used up and there is no connection', async () => {
  await open();
  await goSelect();
  await press('select-row-c1');
  appQueryClient()?.clear();
  mockGet.mockRejectedValue(new Error('offline'));
  await press('select-next');
  await act(async () => { await new Promise((r) => setTimeout(r, 4000)); });
  note('12 the words of the page', words('several-actions'));
}, 20000);

it('LO 13: pick, filter, words, Clear, back and forth: the ids at the end are the ones on the screen', async () => {
  await open(EIGHTY);
  await goSelect();
  await press('select-row-m1');
  await fireEvent.changeText(screen.getByTestId('select-search'), 'quiet drew');
  const quietDrew = shownRows();
  await press('select-all');
  await fireEvent.changeText(screen.getByTestId('select-search'), 'ada');
  await press('select-row-m0');
  await press('select-show');
  const seen = checked();
  await press('select-next');
  await waitFor(() => screen.getByTestId('several-message'));
  await act(async () => ref.goBack());
  await press('select-row-m1');
  await press('select-next');
  await waitFor(() => screen.getByTestId('several-message'));
  const ids = (ref.getCurrentRoute()?.params as { ids: string[] }).ids;
  expect([...ids].sort()).toEqual(seen.filter((id) => id !== 'm1').sort());
  expect([...seen].sort()).toEqual([...new Set(['m1', 'm0', ...quietDrew])].sort());
  await press('several-message');
  await waitFor(() => expect(words('composer-send')).toBe(`Send to ${ids.length} clients`));
  await fireEvent.changeText(screen.getByTestId('composer-body'), 'Hi');
  await press('composer-repeat-daily');
  await press('composer-later');
  await press('composer-send');
  await answer('Start');
  await waitFor(() => expect(pages()).toEqual(['ClientsList']));
  expect(creates()[0][1].segment.rules).toEqual([{ field: 'client', op: 'in', values: ids }]);
  note('13 ids picked, filtered and sent agree', ids.length);
});
