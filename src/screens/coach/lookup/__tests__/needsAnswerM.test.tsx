/**
 * NEEDS-ANSWER-M: a client who was read and not answered stays on the Needs you list until the coach answers or taps
 * Done. The list and the Home (its hook, mounted beside it as under the tabs) run on the real wire: only GET and POST are
 * stood in for. The numbers are the points of the order. The rule alone: utils/coach/__tests__/needsAnswerM.test.ts.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { act, fireEvent, render, waitFor, within, type RenderResult } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockQueue = jest.fn();
let mockMe: { id: string; role: string } | null = null;
let mockBlocked: string[] = [];
let mockHomeOpen = false;
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useIsFocused: () => mockHomeOpen, useFocusEffect: () => undefined, useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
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
jest.mock('../../home-v11/blockList', () => ({
  needsYouReason: jest.requireActual('../../home-v11/blockList').needsYouReason,
  useCoachBlockList: () => ({ blockedIds: mockBlocked, known: true }),
}));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn() } }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../ClientPeekSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('../../client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../../../../ui', () => ({ Overline: jest.requireActual('react-native').Text, useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import ClientLookupScreen from '../ClientLookupScreen';
import { useCoachStore } from '../../../../store/coachStore';
import { alertWhen, needsLead } from '../../../../utils/coach/needsYou';
import { coachHomeSources } from '../../command-center/coachHomeSources';
import { useCoachHomeV11 } from '../../home-v11/useCoachHomeV11';

type View = 'needs' | 'all';
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
const day = (daysAgo: number) => { const d = new Date(Date.now() - daysAgo * 86_400_000); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const person = (id: string, name: string, o: { review?: number; quiet?: number } = {}) => ({
  id, name, email: `${id}@example.com`, role: 'student', created_at: iso(90),
  activity: { shared: true, last_active_on: day(o.quiet ?? 0), check_ins_to_review: o.review ?? 0 },
});
const JORDAN = person('jordan', 'Jordan Lee');
const wait = (id: string, since = 2, last = since) => ({ count: 1, since: iso(since), last_at: iso(last), last_message_id: id });
type Answer = { by_client?: Record<string, number>; unanswered_by_client?: Record<string, ReturnType<typeof wait>> };
/** An answer that comes when the test says so. */
const later = <T,>() => { let send!: (v: T) => void; let fail!: (e: unknown) => void; const comes = new Promise<T>((a, b) => { send = a; fail = b; }); return { comes, send, fail }; };

const heard: Record<string, Set<() => void>> = {};
const on = (where: string) => (event: string, run: () => void) => { const key = `${where} ${event}`; (heard[key] ??= new Set()).add(run); return () => { heard[key].delete(run); }; };
const tell = (key: string) => act(async () => { [...(heard[key] ?? [])].forEach((run) => run()); });
const navigate = jest.fn();
const parent = { navigate, addListener: on('tab') };
const nav = { navigate, setParams: jest.fn(), isFocused: () => true, addListener: on('page'), getParent: () => parent } as never;
const overview = async () => ({ overview: { roster_count: 1 }, home: null, source: 'legacy' }) as never;
function Home() {
  const { areas, steady } = useCoachHomeV11(coachHomeSources, overview).data;
  const lead = needsLead(areas);
  return <><Text testID="home">{`${areas.total} ${lead?.kind === 'client' ? `${lead.row.client.firstName}, ${lead.row.reason.text}` : ''}`.trim()}</Text><Text testID="home-steady">{steady.count}</Text></>;
}
const page = (view: View) => <><ClientLookupScreen navigation={nav} route={{ params: view === 'needs' ? { view } : {} } as never} /><Home /></>;

let people: object[] = [];
let answer: Answer = {};
let slow: Promise<unknown>[] = []; // the next reads, when they come later than the others
let v: RenderResult;
let coach = 0;
let clock = 0;
const names = ({ by_client = {}, unanswered_by_client: map }: Answer) => { answer = { by_client, ...(map && { unanswered_by_client: { ...map } }) }; };
const open = async ({ people: who = [JORDAN], ...first }: { people?: object[] } & Answer, view: View = 'needs') => {
  people = who;
  names(first);
  v = await render(page(view));
  await tell('page focus'); // the first one is the mount's own, and the page reads nothing more on it
  await settled(view);
};
const settled = (view: View = 'needs') => waitFor(() => expect(['needs-loading', 'lookup-loading', view === 'needs' ? 'needs-list' : 'lookup-count'].map((id) => !!v.queryByTestId(id))).toEqual([false, false, true]));
const comeBack = async () => { await tell('page focus'); await settled(); };
const title = () => v.getByTestId('needs-title').props.children;
const home = () => v.getByTestId('home').props.children;
const rows = () => v.queryAllByTestId(/^needs-row-/).map((r) => r.props.testID.slice(10));
const says = (id: string) => v.getByTestId(`needs-row-${id}`).props.accessibilityLabel;
const buttons = (id: string) => ['act', 'done'].map((k) => v.queryByTestId(`needs-${k}-${id}`)?.props.accessibilityLabel ?? null);
const tap = async (id: string) => { clock += 5_000; await fireEvent.press(v.getByTestId(id)); }; // people tap seconds apart
const DONE = 'Done, Jordan Lee. No answer needed.';
const WAITING = ['Reply, Jordan Lee', DONE];

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  for (const key of Object.keys(heard)) delete heard[key];
  coach += 1; // the marks stand under the coach's id: each case has its own
  [mockMe, mockBlocked, mockHomeOpen, slow] = [{ id: `coach-${coach}`, role: 'coach' }, [], false, []];
  const now = Date.now;
  jest.spyOn(Date, 'now').mockImplementation(() => now() + clock);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, run: (s: string) => void) => {
    const off = [on('app')('background', () => run('background')), on('app')('inactive', () => run('inactive'))];
    return { remove: () => off.forEach((f) => f()) };
  }) as never);
  mockQueue.mockResolvedValue([]);
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/coach/messages/unread-count') return slow.shift() ?? { data: { total: 0, ...answer, ...(answer.unanswered_by_client && { unanswered_by_client: { ...answer.unanswered_by_client } }) } };
    return { data: url.startsWith('/coach/clients') && !url.includes('archived') ? people : [] };
  });
  mockPost.mockImplementation(async (url: string) => { delete answer.unanswered_by_client?.[url.split('/')[3]]; return { data: { unanswered: null } }; }); // as the server: they wait no more
});
afterEach(() => jest.restoreAllMocks());

describe('the row', () => {
  it('1: read and not answered: in Routine with the time of the oldest message, Reply and Done; the Home names it too', async () => {
    const since = wait('m1', 2);
    await open({ unanswered_by_client: { jordan: since } });
    expect([title(), home()]).toEqual(['Needs you, 1', '1 Jordan, Read, not answered']);
    const row = within(v.getByTestId('needs-row-jordan'));
    expect([!!row.queryByText('Read, not answered'), !!row.queryByText(alertWhen(since.since))]).toEqual([true, true]);
    expect([says('jordan'), buttons('jordan')]).toEqual([`Jordan Lee, ${alertWhen(since.since)}, Read, not answered`, WAITING]);
    await tap('needs-act-jordan');
    expect(JSON.stringify(navigate.mock.calls)).toContain('"ClientMessages","params":{"clientId":"jordan"');
  });

  it('2: new messages lead without Done; a check-in as well is the tag', async () => {
    await open({ people: [JORDAN, person('ana', 'Ana Ruiz', { review: 1 })], by_client: { jordan: 3 }, unanswered_by_client: { jordan: wait('m1'), ana: wait('m2') } });
    expect([title(), rows(), says('jordan'), buttons('jordan')]).toEqual(['Needs you, 2', ['jordan', 'ana'], 'Jordan Lee, 3 new messages', ['Reply, Jordan Lee', null]]);
    expect([!!v.queryByText('Also 1 check-in to review'), buttons('ana')]).toEqual([true, ['Reply, Ana Ruiz', 'Done, Ana Ruiz. No answer needed.']]);
  });

  it('4: the short list has one line for each client, Reply and no Done, and leaves out who was marked Done', async () => {
    const all = [person('c', 'Cy Fox', { review: 1 }), person('n', 'Nia Cole'), JORDAN, person('s', 'Sam Okafor')];
    await open({ people: all, by_client: { n: 1 }, unanswered_by_client: { c: wait('m1'), n: wait('m2'), jordan: wait('m3') } }, 'all');
    const line = (id: string) => [v.getByTestId(`lookup-row-${id}`).props.accessibilityLabel, v.queryByTestId(`lookup-act-${id}`)?.props.accessibilityLabel ?? null];
    expect([line('c'), line('n'), line('jordan'), line('s')]).toEqual([
      ['Cy Fox, 1 check-in to review', 'Review, Cy Fox'], ['Nia Cole, 1 new message', 'Reply, Nia Cole'],
      ['Jordan Lee, Read, not answered', 'Reply, Jordan Lee'], ['Sam Okafor, Logged today', null],
    ]);
    expect([v.getByTestId('lookup-sentence').props.children, home().slice(0, 1), !!v.queryByText('Done')]).toEqual(['Three need you today. One is steady.', '3', false]);
    await v.rerender(page('needs'));
    await settled();
    await tap('needs-done-jordan');
    await tell('page blur');
    await v.rerender(page('all'));
    expect(line('jordan')).toEqual(['Jordan Lee, Logged today', null]);
  });

  it('5: a blocked client is never named for a message, an open check-in still shows; the Home follows', async () => {
    mockBlocked = ['jordan', 'ana'];
    await open({ people: [JORDAN, person('ana', 'Ana Ruiz', { review: 1 })], unanswered_by_client: { jordan: wait('m1'), ana: wait('m2') } });
    expect([title(), rows(), says('ana'), buttons('ana')]).toEqual(['Needs you, 1', ['ana'], 'Ana Ruiz, 1 check-in to review', ['Review, Ana Ruiz', null]]);
    expect([home(), !!v.queryByText(/^Also/)]).toEqual(['1 Ana, 1 check-in to review', false]);
  });

  it('5: the chips and the plain list go on counting new messages only', async () => {
    const many = Array.from({ length: 15 }, (_, i) => person(`p${i}`, `Client${i} Fox`));
    await open({ people: [...many, JORDAN], by_client: { p1: 1 }, unanswered_by_client: { jordan: wait('m1') } }, 'all');
    expect(v.getByTestId('lookup-chip-messages').props.accessibilityLabel).toBe('New messages, 1');
    await fireEvent.changeText(v.getByTestId('lookup-search'), 'jordan');
    expect(v.getByTestId('lookup-row-jordan').props.accessibilityLabel).toBe('Jordan Lee, Logged today');
  });

  it('13: a server without the map: the list, the Home and the row are as today', async () => {
    await open({ people: [JORDAN, person('ana', 'Ana Ruiz')], by_client: { ana: 2 } });
    expect([title(), home(), rows(), buttons('ana')]).toEqual(['Needs you, 1', '1 Ana, 2 new messages', ['ana'], ['Reply, Ana Ruiz', null]]);
  });
});

describe('Done and Undo', () => {
  const three = [person('ana', 'Ana Ruiz'), JORDAN, person('cy', 'Cy Fox', { review: 1 })];
  const waits = { ana: wait('m9', 5), jordan: wait('m1', 3), cy: wait('m5', 1) };

  it('6: the row stays in its place and has one button; list and Home count one less, with a check-in the same', async () => {
    await open({ people: three, unanswered_by_client: waits });
    expect([rows(), title(), home()]).toEqual([['ana', 'jordan', 'cy'], 'Needs you, 3', '3 Ana, Read, not answered']);
    await tap('needs-done-ana');
    expect([rows(), title(), home()]).toEqual([['ana', 'jordan', 'cy'], 'Needs you, 2', '2 Jordan, Read, not answered']);
    expect([!!within(v.getByTestId('needs-row-ana')).queryByText('No answer needed.'), buttons('ana')]).toEqual([true, [null, 'Undo, Ana Ruiz']]);
    await tap('needs-done-cy');
    expect([rows(), title(), buttons('cy'), !!v.queryByText('Also 1 check-in to review')]).toEqual([['ana', 'jordan', 'cy'], 'Needs you, 2', [null, 'Undo, Cy Fox'], true]);
    expect(home()).toBe('2 Cy, 1 check-in to review');
  });

  it('7: Undo puts all back; nothing was sent, then or later', async () => {
    await open({ people: three, unanswered_by_client: waits });
    await tap('needs-done-jordan');
    await tap('needs-done-jordan');
    expect([rows(), title(), home(), buttons('jordan'), says('jordan')]).toEqual([['ana', 'jordan', 'cy'], 'Needs you, 3', '3 Ana, Read, not answered', WAITING, `Jordan Lee, ${alertWhen(waits.jordan.since)}, Read, not answered`]);
    for (const leave of ['app background', 'page blur']) await tell(leave);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('7: a second quick tap on Done is no Undo, and one on Undo opens no chat', async () => {
    await open({ people: three, unanswered_by_client: waits });
    await tap('needs-done-jordan');
    for (const id of ['jordan', 'ana']) await fireEvent.press(v.getByTestId(`needs-done-${id}`)); // the next row is no second tap
    expect([buttons('jordan'), buttons('ana')]).toEqual([[null, 'Undo, Jordan Lee'], [null, 'Undo, Ana Ruiz']]);
    await tap('needs-done-jordan');
    await fireEvent.press(v.getByTestId('needs-act-jordan'));
    expect([buttons('jordan'), navigate.mock.calls.length]).toEqual([WAITING, 0]);
  });

  it.each([
    ['a chat, a file, Back or another tab', () => tell('page blur')],
    ['the app going to the background', () => tell('app background')],
    ['a pull', () => act(async () => { await v.getByTestId('needs-list').props.refreshControl.props.onRefresh(); })],
  ])('8: it is sent once with the message of the row, on %s', async (_how, leave) => {
    await open({ people: three, unanswered_by_client: waits });
    await tap('needs-done-jordan');
    await tell('app inactive'); // a call or the control center: the coach is still on the list
    expect(mockPost).not.toHaveBeenCalled();
    await leave();
    const once = [['/coach/clients/jordan/messages/done', { up_to_message_id: 'm1' }]];
    expect(mockPost.mock.calls).toEqual(once); // by this way alone
    await tell('page blur');
    expect(mockPost.mock.calls).toEqual(once);
    await settled();
    expect([rows(), title(), home()]).toEqual([['ana', 'cy'], 'Needs you, 2', '2 Ana, Read, not answered']); // no Undo: the server has none
  });

  it('8: the message that stood in the row at the tap is sent, also when a newer one came before the coach left', async () => {
    mockQueue.mockRejectedValue(new Error('down')); // Try again reads without leaving
    await open({ unanswered_by_client: { jordan: wait('m1', 3) } });
    await tap('needs-done-jordan');
    names({ unanswered_by_client: { jordan: wait('m2', 3, 0) } });
    mockQueue.mockResolvedValue([]);
    await tap('needs-alerts-error-retry');
    await settled();
    expect([title(), buttons('jordan')]).toEqual(['Needs you, 1', WAITING]);
    await tell('page blur');
    expect(mockPost.mock.calls.map((c) => c[1])).toEqual([{ up_to_message_id: 'm1' }]);
  });

  it('8: the app was closed before: nothing was sent, and the client is on the list again', async () => {
    await open({ unanswered_by_client: { jordan: wait('m1') } });
    await tap('needs-done-jordan');
    await v.unmount();
    await open({ unanswered_by_client: { jordan: wait('m1') } });
    expect([mockPost.mock.calls.length, title(), buttons('jordan')]).toEqual([0, 'Needs you, 1', WAITING]);
  });

  it('9: list and Home leave the client out while the server names the same message, before and after its answer', async () => {
    const sent = later<unknown>();
    mockPost.mockReturnValue(sent.comes);
    await open({ unanswered_by_client: { jordan: wait('m1') } });
    await tap('needs-done-jordan');
    await tell('page blur');
    await comeBack(); // a read that began before the sending was answered
    expect([title(), home(), rows()]).toEqual(['Needs you, 0', '0', []]);
    await act(async () => sent.send({ data: { unanswered: null } }));
    expect([title(), home(), rows()]).toEqual(['Needs you, 0', '0', []]);
  });

  it('9: a newer message brings the client back at once, also while the mark is on its way', async () => {
    mockPost.mockReturnValue(later().comes);
    await open({ unanswered_by_client: { jordan: wait('m1', 3) } });
    await tap('needs-done-jordan');
    await tell('page blur');
    names({ by_client: { jordan: 1 }, unanswered_by_client: { jordan: wait('m2', 3, 0) } });
    await comeBack();
    expect([title(), says('jordan')]).toEqual(['Needs you, 1', 'Jordan Lee, 1 new message']);
    names({ unanswered_by_client: { jordan: wait('m2', 3, 0) } });
    await comeBack();
    expect([title(), buttons('jordan')]).toEqual(['Needs you, 1', WAITING]);
  });

  it('9: the Home leaves the client out at the tap also when its own read is older and names an older message', async () => {
    await open({ unanswered_by_client: { jordan: wait('m1', 3) } });
    names({ unanswered_by_client: { jordan: wait('m2', 3, 0) } });
    await comeBack(); // the list alone reads again
    expect(home()).toBe('1 Jordan, Read, not answered');
    await tap('needs-done-jordan');
    expect(home()).toBe('0');
  });

  it('9: the answer to an older mark leaves a newer one alone', async () => {
    const first = later<unknown>();
    mockPost.mockReturnValueOnce(first.comes);
    await open({ unanswered_by_client: { jordan: wait('m1', 3) } });
    await tap('needs-done-jordan');
    await tell('page blur');
    names({ unanswered_by_client: { jordan: wait('m2', 3, 0) } });
    await comeBack();
    await tap('needs-done-jordan');
    await act(async () => first.fail(new Error('Network Error')));
    expect(buttons('jordan')).toEqual([null, 'Undo, Jordan Lee']);
  });

  it.each([['a failure', new Error('Network Error')], ['a 404', { response: { status: 404, data: { code: 'messaging.message_not_found' } } }]])('9: %s is quiet: the client stands on the list again', async (_what, error) => {
    mockPost.mockRejectedValue(error);
    await open({ unanswered_by_client: { jordan: wait('m1') } });
    await tap('needs-done-jordan');
    await tell('page blur');
    await comeBack();
    expect([title(), home(), buttons('jordan'), !!v.queryByTestId('needs-error')]).toEqual(['Needs you, 1', '1 Jordan, Read, not answered', WAITING, false]);
  });

  it('9: a read that began after the sending was answered has the last word', async () => {
    mockPost.mockResolvedValue({ data: { unanswered: null } });
    await open({ unanswered_by_client: { jordan: wait('m1') } });
    await tap('needs-done-jordan');
    await tell('page blur');
    expect(home()).toBe('0');
    await comeBack();
    expect([title(), buttons('jordan')]).toEqual(['Needs you, 1', WAITING]);
    mockHomeOpen = true;
    await v.rerender(page('needs'));
    await waitFor(() => expect(home()).toBe('1 Jordan, Read, not answered'));
  });

  it.each([
    ['brings no row back', {}, { by_client: { jordan: 2 }, unanswered_by_client: { jordan: wait('m1') } }, []],
    ['takes no new one away', { unanswered_by_client: { jordan: wait('m2') } }, {}, ['jordan']],
  ])('9: a slow old answer %s', async (_what, fresh, old, left) => {
    await open({ unanswered_by_client: {} });
    const first = later<unknown>();
    slow = [first.comes];
    await tell('page focus');
    names(fresh);
    await comeBack();
    expect(rows()).toEqual(left);
    await act(async () => first.send({ data: { total: 0, by_client: {}, ...old } }));
    expect([rows(), !!v.queryByTestId('needs-error')]).toEqual([left, false]);
  });

  it('10: another coach on the same phone sees no mark, and none goes out with the other sign-in', async () => {
    await open({ people: three, unanswered_by_client: waits });
    mockPost.mockReturnValue(later().comes);
    await tap('needs-done-ana');
    await tell('page blur'); // sent by the first coach, not answered yet
    await comeBack();
    await tap('needs-done-jordan'); // not sent yet
    mockPost.mockClear();
    mockMe = { id: `coach-${coach}-b`, role: 'coach' };
    await v.rerender(page('needs'));
    await settled();
    expect([rows(), title(), buttons('jordan'), buttons('ana')]).toEqual([['ana', 'jordan', 'cy'], 'Needs you, 3', WAITING, ['Reply, Ana Ruiz', 'Done, Ana Ruiz. No answer needed.']]);
    for (const leave of ['app background', 'page blur']) await tell(leave);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('11: the last row marked Done: the half, the switch, the search and the row stay; the empty page comes when the coach is back', async () => {
    await open({ unanswered_by_client: { jordan: wait('m1') } });
    await tap('needs-done-jordan');
    const stands = () => [title(), rows(), !!v.queryByTestId('needs-search'), !!v.queryByTestId('needs-switch-routine'), !!v.queryByText('Nobody needs you right now.'), !!v.queryByText('No replies or check-ins waiting.')];
    expect(stands()).toEqual(['Needs you, 0', ['jordan'], true, true, false, false]);
    expect(v.getByTestId('needs-switch-routine').props.accessibilityState).toEqual({ selected: true });
    names({});
    await tell('page blur');
    await comeBack();
    expect(stands()).toEqual(['Needs you, 0', [], false, false, true, false]);
  });

  it('11: the open half stays open when the client then counts as quiet, until the coach comes back', async () => {
    await open({ people: [person('jordan', 'Jordan Lee', { quiet: 8 })], unanswered_by_client: { jordan: wait('m1') } });
    await tap('needs-done-jordan');
    const half = () => ['attention', 'routine'].map((k) => v.getByTestId(`needs-switch-${k}`).props.accessibilityState.selected);
    expect([title(), half(), buttons('jordan')]).toEqual(['Needs you, 1', [false, true], [null, 'Undo, Jordan Lee']]);
    names({});
    await tell('page blur');
    await comeBack();
    expect([title(), half(), buttons('jordan')]).toEqual(['Needs you, 1', [true, false], ['Nudge, Jordan Lee', null]]);
  });
});

describe('COACH-MENDS-M 7: Home and Clients say the same number, and it is clients', () => {
  const open7 = (client_id: string, client_name: string, alert_type = 'risk_red_transition') => ({
    alert_id: `a-${client_id}`, alert_type, client_id, client_name, message: `${client_name} crossed into the red risk band (73%).`, created_at: iso(1), dismissed_at: null,
  });
  const sentence = () => v.getByTestId('lookup-sentence').props.children;
  const four = [person('paul', 'Paul Jensen', { quiet: 10 }), person('ana', 'Ana Ruiz', { review: 1 }), person('hana', 'Hana Kim'), person('ben', 'Ben Ode')];

  it('a client with an alert and a reason is one; a client with an alert alone counts in both places and says why in Clients', async () => {
    mockQueue.mockResolvedValue([open7('paul', 'Paul Jensen'), open7('hana', 'Hana Kim')]);
    await open({ people: four }, 'all');
    await waitFor(() => expect([home(), sentence()]).toEqual(['3', 'Three need you today. One is steady.']));
    expect(v.getByTestId('home-steady').props.children).toBe(1);
    expect(v.getByLabelText('Hana Kim, Crossed into the red risk band')).toBeTruthy();
    expect(v.getByLabelText(/^Paul Jensen, Last logged/)).toBeTruthy(); // the row with a button keeps its own reason
  });

  it('a safety alert is named as one, never by its words', async () => {
    mockQueue.mockResolvedValue([open7('hana', 'Hana Kim', 'roman_crisis_reply')]);
    await open({ people: four }, 'all');
    await waitFor(() => expect(v.getByLabelText('Hana Kim, Safety alert')).toBeTruthy());
    expect(sentence()).toBe('Three need you today. One is steady.');
  });
});
