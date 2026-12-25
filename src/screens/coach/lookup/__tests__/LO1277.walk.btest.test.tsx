/** LO round 1, m#1277: a coach's morning on the real tabs and stacks, against a server that keeps the truth. */
import React from 'react';
import { AppState, Pressable, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockQueue = jest.fn();
let mockBlocked: string[] = [];
let mockMe = { id: 'coach', role: 'coach' };
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../config/featureFlags', () => { const real = jest.requireActual('../../../../config/featureFlags'); return { ...real, featureFlags: { ...real.featureFlags, coachTabsV2: true } }; });
jest.mock('../../../../services/api', () => {
  const real = jest.requireActual('../../../../services/api');
  Object.assign(real.default, { get: (url: string) => mockGet(url), post: (url: string, body: unknown) => mockPost(url, body) });
  return real;
});
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../../hooks/usePendingAiDrafts', () => ({ usePendingAiDrafts: () => ({ data: { drafts: [] }, isError: false, refetch: jest.fn() }) }));
jest.mock('../../command-center/coachHomeSources', () => ({
  readOpenAlerts: () => mockQueue(),
  coachHomeSources: { actionQueue: () => mockQueue(), atRisk: async () => [], ltv: async () => null, nextPayout: async () => null, monthSoFar: async () => ({ totals: { netCents: 0 } }) },
}));
jest.mock('../../home-v11/blockList', () => ({ needsYouReason: jest.requireActual('../../home-v11/blockList').needsYouReason, useCoachBlockList: () => ({ blockedIds: mockBlocked, known: true }) }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn() } }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../ClientPeekSheet', () => ({ __esModule: true, default: ({ client }: { client: { id: string } | null }) => { const { Text: T } = jest.requireActual('react-native'); return client ? <T testID="peek">{client.id}</T> : null; } }));
jest.mock('../../client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../../../../ui', () => ({ Overline: jest.requireActual('react-native').Text, useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import ClientLookupScreen from '../ClientLookupScreen';
import { useCoachStore } from '../../../../store/coachStore';
import { markDone } from '../../../../store/doneMarksStore';
import { needsLead } from '../../../../utils/coach/needsYou';
import { coachHomeSources } from '../../command-center/coachHomeSources';
import { useCoachHomeV11 } from '../../home-v11/useCoachHomeV11';

const ref = createNavigationContainerRef<ParamListBase>();
const overview = async () => ({ overview: { roster_count: 45 }, home: null, source: 'legacy' }) as never;
function Home() {
  const { areas, rosterState } = useCoachHomeV11(coachHomeSources, overview).data;
  const lead = needsLead(areas);
  return (
    <Pressable testID="open" onPress={() => ref.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true } as never)}>
      <Text testID="home">{rosterState === 'ok' ? `${areas.total}|${lead?.kind === 'client' ? `${lead.row.client.id} ${lead.row.reason.text}` : lead?.kind ?? ''}` : 'wait'}</Text>
    </Pressable>
  );
}
const Page = ({ route }: { route: { name: string } }) => <Text testID={`page-${route.name}`}>{route.name}</Text>;
const [Tab, Clients, Messages] = [createBottomTabNavigator(), createNativeStackNavigator(), createNativeStackNavigator()];
const ClientsStack = () => (
  <Clients.Navigator screenOptions={{ headerShown: false }}>
    <Clients.Screen name="ClientsList" component={ClientLookupScreen as never} />
    {['ClientDetail', 'CoachSafetyAlert', 'InviteCodes', 'ClientMessages'].map((n) => <Clients.Screen key={n} name={n} component={Page as never} />)}
  </Clients.Navigator>
);
const MessagesStack = () => (
  <Messages.Navigator screenOptions={{ headerShown: false }}>{['MessagesInbox', 'ClientMessages'].map((n) => <Messages.Screen key={n} name={n} component={Page as never} />)}</Messages.Navigator>
);
const App = () => (
  <NavigationContainer ref={ref}>
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen name="CommandCenter" component={Home} />
      <Tab.Screen name="Money" component={Page as never} />
      <Tab.Screen name="Messages" component={MessagesStack} />
      <Tab.Screen name="ClientsStack" component={ClientsStack} />
    </Tab.Navigator>
  </NavigationContainer>
);

// The server: messages, answers and Done, by the rule of src/messaging/unanswered.ts.
type Msg = { id: string; at: number; read: boolean };
type Person = { id: string; name: string; quiet: number | null; joined: number; review: number; msgs: Msg[]; answered: number; done: number };
let people: Person[] = [];
let clock = 0;
const DAY = 86_400_000;
const localDay = (daysAgo: number) => { const d = new Date(Date.now() - daysAgo * DAY); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const person = (id: string, o: Partial<Person> = {}): Person => ({ id, name: `${id.toUpperCase()} Fox`, quiet: 0, joined: 90, review: 0, msgs: [], answered: 0, done: 0, ...o });
const wrote = (id: string, daysAgo: number, read: boolean): Msg => ({ id, at: Date.now() - daysAgo * DAY, read });
const byId = (id: string) => people.find((p) => p.id === id) as Person;
const waits = (p: Person) => p.msgs.filter((m) => m.at > Math.max(p.answered, p.done));
const shape = (p: Person) => { const w = waits(p); return w.length ? { count: w.length, since: new Date(w[0].at).toISOString(), last_at: new Date(w[w.length - 1].at).toISOString(), last_message_id: w[w.length - 1].id } : null; };
const mustShow = () => people.filter((p) => waits(p).length || p.review || p.msgs.some((m) => !m.read)).map((p) => p.id).sort();
let handlers: ((s: string) => void)[] = [];
let refuse: unknown = null;
let v: RenderResult;

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  mockMe = { id: `coach-${Math.random()}`, role: 'coach' };
  [mockBlocked, handlers, refuse] = [[], [], null];
  const now = Date.now;
  jest.spyOn(Date, 'now').mockImplementation(() => now() + clock);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, run: (s: string) => void) => { handlers.push(run); return { remove: () => { handlers = handlers.filter((h) => h !== run); } }; }) as never);
  mockQueue.mockResolvedValue([]);
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/coach/messages/unread-count') {
      const by_client = Object.fromEntries(people.map((p) => [p.id, p.msgs.filter((m) => !m.read).length]).filter(([, n]) => n));
      return { data: { total: 0, by_client, closed_client_ids: [], unanswered_by_client: Object.fromEntries(people.map((p) => [p.id, shape(p)]).filter(([, w]) => w)) } };
    }
    if (url.startsWith('/coach/clients')) {
      if (url.includes('archived') || url.includes('cursor')) return { data: [] };
      return { data: people.map((p) => ({ id: p.id, name: p.name, email: `${p.id}@example.com`, role: 'student', created_at: new Date(Date.now() - p.joined * DAY).toISOString(), activity: { shared: true, last_active_on: p.quiet === null ? null : localDay(p.quiet), check_ins_to_review: p.review } })) };
    }
    return { data: [] };
  });
  mockPost.mockImplementation(async (url: string, body: { up_to_message_id?: string }) => {
    const m = /^\/coach\/clients\/([^/]+)\/messages\/done$/.exec(url);
    if (!m) return { data: {} };
    if (refuse) throw refuse;
    const p = byId(m[1]); const msg = p.msgs.find((x) => x.id === body.up_to_message_id);
    if (!msg) throw { response: { status: 404 } };
    p.done = Math.max(p.done, msg.at);
    return { data: { unanswered: shape(p) } };
  });
});
afterEach(async () => { await v?.unmount(); jest.restoreAllMocks(); });

const sent = () => mockPost.mock.calls.filter(([u]) => String(u).endsWith('/messages/done')).map(([u, b]) => [String(u).split('/')[3], (b as { up_to_message_id: string }).up_to_message_id]);
const homeSays = () => String(v.getByTestId('home', { includeHiddenElements: true }).props.children);
const homeReady = () => waitFor(() => expect(homeSays()).not.toBe('wait'));
const start = async (who: Person[]) => { people = who; v = await render(<App />); await homeReady(); };
const settled = () => waitFor(() => { expect(v.queryByTestId('needs-loading')).toBeNull(); expect(v.queryByTestId('needs-list')).toBeTruthy(); });
const openList = async () => { await fireEvent.press(v.getByTestId('open')); await settled(); };
const tap = async (id: string) => { clock += 5_000; await fireEvent.press(v.getByTestId(id)); };
const step = (run: () => void) => act(async () => { run(); await new Promise((r) => setTimeout(r, 20)); });
const go = (name: string, params?: object) => step(() => ref.navigate(name as never, params as never));
const title = () => v.getByTestId('needs-title').props.children;
const rows = () => v.queryAllByTestId(/^needs-row-/).map((r) => r.props.testID.slice(10));
const routineHalf = () => tap('needs-switch-routine');
const at = () => ref.getCurrentRoute()?.name;

const gym = () => {
  const roster = Array.from({ length: 45 }, (_, i) => person(`c${i}`));
  [4, 1, 6, 2, 5, 3].forEach((d, i) => { roster[i].msgs = [wrote(`m${i}`, d, true)]; }); // six read in the gym
  roster[1].answered = Date.now(); roster[3].answered = Date.now(); // two answered
  roster[10].msgs = [wrote('m10', 0.1, false)];
  roster[11].review = 1;
  return roster;
};

it('the morning after: Home and the list name the four who wait, the longest first, beside the new message and the check-in; nobody is lost', async () => {
  await start(gym());
  expect(homeSays().split('|')[0]).toBe('6');
  await openList();
  expect([title(), rows()]).toEqual(['Needs you, 6', ['c10', 'c11', 'c2', 'c4', 'c0', 'c5']]);
  expect([...rows()].sort()).toEqual(mustShow());
  await tap('needs-done-c4');
  expect([title(), rows().length, sent()]).toEqual(['Needs you, 5', 6, []]);
  await tap('needs-back');
  await homeReady();
  await waitFor(() => expect(homeSays().split('|')[0]).toBe('5'));
  expect([at(), sent()]).toEqual(['CommandCenter', [['c4', 'm4']]]);
  await openList();
  expect([title(), [...rows()].sort()]).toEqual(['Needs you, 5', mustShow()]);
  byId('c4').msgs.push(wrote('m99', 0, false)); // the same client writes again
  await go('CommandCenter');
  await waitFor(() => expect(homeSays().split('|')[0]).toBe('6'));
});

const ALERT = { alert_id: 'a1', client_id: 'c20', client_name: 'C20 Fox', alert_type: 'high_churn_risk', message: 'C20 Fox crossed into the red risk band', created_at: new Date().toISOString(), dismissed_at: null };
const SAFE = { ...ALERT, alert_id: 's1', alert_type: 'roman_crisis_reply', client_id: 'c21', client_name: 'C21 Fox' };
const WAYS: [string, () => Promise<unknown>, string | null][] = [
  ['Reply on another client', () => tap('needs-act-c10'), 'ClientMessages'],
  ['Reply on the next who waits', () => tap('needs-act-c2'), 'ClientMessages'],
  ['Review of a check-in', () => tap('needs-act-c11'), 'ClientDetail'],
  ['Back', () => tap('needs-back'), 'CommandCenter'],
  ['the tab Messages', () => go('Messages'), 'MessagesInbox'],
  ['the tab Money', () => go('Money'), 'Money'],
  ['a push that opens a chat', () => go('Messages', { screen: 'ClientMessages', params: { clientId: 'c30' }, initial: false }), 'ClientMessages'],
  ['an alert', async () => { await tap('needs-switch-attention'); await tap('needs-alert-a1'); }, 'CommandCenter'],
  ['a safety alert', async () => { await tap('needs-switch-attention'); await tap('needs-safety-s1'); }, 'CoachSafetyAlert'],
  ['the background', () => step(() => handlers.forEach((h) => h('background'))), 'ClientsList'],
  ['a pull', () => act(async () => { await v.getByTestId('needs-list').props.refreshControl.props.onRefresh(); }), 'ClientsList'],
];
it.each(WAYS)('leaving by %s: Done goes out once, with the message of the row; an Undo before it sends nothing', async (_way, leave, where) => {
  mockQueue.mockResolvedValue([ALERT, SAFE]);
  await start(gym());
  await openList();
  await routineHalf();
  await tap('needs-done-c4');
  await tap('needs-done-c0'); await tap('needs-done-c0'); // Done and Undo on another
  await tap('needs-row-c5'); // the sheet over the list
  await fireEvent.changeText(v.getByTestId('needs-search'), 'fox');
  await tap('needs-switch-attention'); await routineHalf();
  await step(() => handlers.forEach((h) => h('inactive')));
  expect([sent(), !!v.queryByTestId('needs-done-c4')]).toEqual([[], true]);
  await leave();
  await step(() => undefined);
  expect([at(), sent()]).toEqual([where, [['c4', 'm4']]]);
  await go('Money'); await go('CommandCenter');
  await waitFor(() => expect(homeSays().split('|')[0]).toBe('7')); // five clients and two alerts
  expect(sent()).toEqual([['c4', 'm4']]);
});

it('no signal, 404, 403, 429, 500: no word about it, and the client stands on Home and on the list again', async () => {
  for (const status of [0, 404, 403, 429, 500]) {
    refuse = status ? { response: { status, data: {} } } : new Error('Network Error');
    mockPost.mockClear();
    await start(gym());
    await openList();
    await tap('needs-done-c4');
    await tap('needs-back');
    await homeReady();
    await waitFor(() => expect(homeSays().split('|')[0]).toBe('6'));
    await openList();
    expect([status, sent().length, title(), rows().includes('c4'), !!v.queryByTestId('needs-error')]).toEqual([status, 1, 'Needs you, 6', true, false]);
    await v.unmount();
    mockMe = { id: `coach-${Math.random()}`, role: 'coach' };
    useCoachStore.getState().reset();
  }
});

it('in the background the client had written again: the list in front tells it at the next look, not before', async () => {
  await start(gym());
  await openList();
  await tap('needs-done-c4');
  byId('c4').msgs.push(wrote('m99', 0, false));
  await step(() => handlers.forEach((h) => h('background')));
  await step(() => handlers.forEach((h) => h('active')));
  const inFront = title();
  await act(async () => { await v.getByTestId('needs-list').props.refreshControl.props.onRefresh(); });
  await settled();
  expect([inFront, title(), rows().includes('c4')]).toEqual(['Needs you, 5', 'Needs you, 6', true]);
});

it('the page thrown away with a mark open sends nothing and keeps the client', async () => {
  await start(gym());
  await openList();
  await tap('needs-done-c4');
  await v.unmount();
  expect(sent()).toEqual([]);
  await start(gym());
  expect(homeSays().split('|')[0]).toBe('6');
});

// Every pair of reasons, blocked or not, marked or not: 108 clients, twelve at a time.
const STATES = [0, 1, 2].flatMap((life) => [0, 1].flatMap((review) => ['none', 'new', 'read', 'done', 'both', 'answered'].flatMap((mail) => [false, true].map((blocked) => ({ life, review, mail, blocked })))));
const SLICES = Array.from({ length: Math.ceil(STATES.length / 12) }, (_, i) => STATES.slice(i * 12, i * 12 + 12));
it.each(SLICES.map((x, i) => [i, x] as const))('who stands where, twelve clients, part %i: Home, the short list and the list agree with the table', async (_i, slice) => {
  const who = slice.map((x, i) => person(`p${i}`, {
    review: x.review, quiet: x.life === 1 ? 8 : x.life === 2 ? null : 0, joined: x.life === 2 ? 2 : 90,
    msgs: x.mail === 'none' ? [] : x.mail === 'both' ? [wrote(`r${i}`, 3, true), wrote(`n${i}`, 1, false)] : [wrote(`r${i}`, 3, x.mail !== 'new')],
    answered: x.mail === 'answered' ? Date.now() : 0,
  }));
  mockBlocked = who.filter((_, i) => slice[i].blocked).map((p) => p.id);
  slice.forEach((x, i) => { if (x.mail === 'done') { const w = shape(who[i])!; markDone(mockMe.id, `p${i}`, { since: w.since, lastAt: w.last_at, lastId: w.last_message_id }); } });
  const table = slice.map((x) => {
    const mail = x.blocked ? 'none' : x.mail;
    if (mail === 'new' || mail === 'both') return { half: 'routine', word: '1 new message', also: x.review > 0, short: x.review ? '1 check-in to review' : '1 new message' };
    if (mail === 'read') return { half: 'routine', word: 'Read, not answered', also: x.review > 0, short: x.review ? '1 check-in to review' : 'Read, not answered' };
    if (x.review) return { half: 'routine', word: '1 check-in to review', also: false, short: '1 check-in to review' };
    if (x.blocked || x.life === 0) return null;
    return x.life === 1 ? { half: 'attention', word: 'Last logged 8 days ago', also: false, short: 'Last logged 8 days ago' } : { half: 'attention', word: 'New, no logs yet', also: false, short: 'New, no logs yet' };
  });
  const total = table.filter(Boolean).length;
  await start(who);
  expect(homeSays().split('|')[0]).toBe(String(total));
  await go('ClientsStack'); // the short list
  await waitFor(() => expect(v.queryByTestId('lookup-sentence')).toBeTruthy());
  await step(() => undefined);
  table.forEach((x, i) => {
    const line = v.getByTestId(`lookup-row-p${i}`).props.accessibilityLabel as string;
    expect([i, slice[i], !!v.queryByTestId(`lookup-act-p${i}`)]).toEqual([i, slice[i], !!x]);
    if (x) expect([i, line]).toEqual([i, `P${i} Fox, ${x.short}`]);
  });
  expect([v.queryAllByTestId(/^lookup-act-/).length, !!v.queryByText('Done')]).toEqual([total, false]);
  await step(() => ref.navigate('ClientsStack' as never, { screen: 'ClientsList', params: { view: 'needs' } } as never));
  await settled();
  expect(title()).toBe(`Needs you, ${total}`);
  for (const half of ['attention', 'routine']) {
    if (!v.queryByTestId(`needs-switch-${half}`)) continue;
    await tap(`needs-switch-${half}`);
    const n = table.filter((x) => x?.half === half).length;
    expect(v.getByTestId(`needs-switch-${half}`).props.accessibilityLabel).toContain(`, ${n} item`);
    table.forEach((x, i) => {
      const label = v.queryByTestId(`needs-row-p${i}`)?.props.accessibilityLabel as string | undefined;
      const marked = slice[i].mail === 'done' && !slice[i].blocked;
      if (half === 'routine' && marked) expect([i, label?.includes('No answer needed.'), v.queryByTestId(`needs-done-p${i}`)?.props.accessibilityLabel, !!v.queryByTestId(`needs-act-p${i}`)]).toEqual([i, true, `Undo, P${i} Fox`, false]);
      else if (x?.half !== half) expect([i, half, label]).toEqual([i, half, undefined]);
      else expect([i, label?.includes(x.word), label?.includes('Also 1 check-in to review') ?? false, !!v.queryByTestId(`needs-done-p${i}`)]).toEqual([i, true, x.also, x.word === 'Read, not answered']);
    });
  }
});
