/**
 * CLIENT-FOLLOWS-C-M (K1 Style C, C_sessions): the page Past sessions with its recaps, and the sheet in which a coach writes
 * one. The real page in a stack under tabs. The answers are the server's (b#1378: GET /coach/clients/:id/sessions/past and
 * PUT /scheduling/sessions/:id/recap).
 */
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../services/api';
import { lightTokens } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';

const mockGet = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), put: (...a: unknown[]) => mockPut(...a), post: jest.fn() },
  coachApi: { getClientPastSessions: (...a: unknown[]) => mockGet(...a) },
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), error: jest.fn(), success: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const YEAR = new Date().getFullYear();
const at = (month: number, day: number, hour = 12, year = YEAR) => new Date(year, month - 1, day, hour).toISOString();
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (iso: string) => DAYS[new Date(iso).getDay()];
type Row = { id: string; start_at: string; end_at: string; status: string; with: string; recap: string | null };
const row = (id: string, start_at: string, over: Partial<Row> = {}): Row => ({ id, start_at, end_at: start_at, status: 'completed', with: 'you', recap: null, ...over });
const THREE = [
  row('a', at(10, 8), { recap: 'Kept the four-day split; add one walk on rest days.' }),
  row('b', at(9, 24), { recap: 'Protein up to 150 g; breakfast is the easy win.' }),
  row('c', at(9, 10)),
];
const totals = (over: object = {}) => ({ count: 3, first_at: at(9, 10), with_you: 3, ...over });
const page = (sessions: Row[] = THREE, over: object = {}) => ({ data: { sessions, more: false, totals: totals(), ...over } });
const NONE = page([], { totals: { count: 0, first_at: null, with_you: 0 } });
const http = (status: number) => Object.assign(new Error('refused'), { isAxiosError: true, response: { status, data: {} } });
const later = <T,>() => { let done!: (v: T) => void; const promise = new Promise<T>((a) => { done = a; }); return { promise, done }; };

const ref = createNavigationContainerRef<ParamListBase>();
const Clients = createNativeStackNavigator<ParamListBase>();
const Tabs = createBottomTabNavigator<ParamListBase>();
const Nothing = () => null;
let cache: QueryClient;
let params: { clientId: string; clientName?: string };
async function open(...answers: unknown[]) {
  for (const a of answers) if (a instanceof Error) mockGet.mockRejectedValueOnce(a); else mockGet.mockResolvedValueOnce(a);
  // Asked for here, so that before the page is there each case is red by its own name.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Page = require('../ClientPastSessionsScreen').default;
  const Stack = () => (
    <Clients.Navigator screenOptions={{ headerShown: false }}>
      <Clients.Screen name="ClientDetail" component={Nothing} />
      <Clients.Screen name="ClientPastSessions" component={Page} />
    </Clients.Navigator>
  );
  await render(
    <QueryClientProvider client={cache}>
      <NavigationContainer ref={ref} initialState={{ routes: [{ name: 'ClientsStack', state: { index: 1, routes: [{ name: 'ClientDetail' }, { name: 'ClientPastSessions', params }] } }] }}>
        <Tabs.Navigator screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="ClientsStack" component={Stack} />
          <Tabs.Screen name="CalendarStack" component={Nothing} />
        </Tabs.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
}
const away = async () => { await act(async () => ref.navigate('CalendarStack')); };
const back = async () => { await act(async () => ref.navigate('ClientsStack')); };
/** What a session says, line by line. */
type Node = { children: (Node | string)[]; props: Record<string, unknown>; parent: Node | null };
const text = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(text).join(''));
const lines = (id: string) => (screen.getByTestId(`past-session-${id}-words`) as unknown as Node).children.map(text);
const spoken = (id: string) => screen.getByTestId(`past-session-${id}-words`).props.accessibilityLabel;
const NOT_LOADED = 'Past sessions could not load. Check your connection and try again.';
const EMPTY = 'No past sessions yet.';
const LAID = { nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 130 } } };

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockReset();
  mockPut.mockReset();
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  params = { clientId: 'c-jordan', clientName: 'Jordan Reyes' };
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { cache.clear(); jest.restoreAllMocks(); });

describe('the page', () => {
  it('the green top: Back, the client, Past sessions as the one header, and the line', async () => {
    await open(page());
    expect(await screen.findByText('Three since September. Three with you.')).toBeTruthy();
    expect(mockGet.mock.calls).toEqual([['c-jordan', { limit: 20 }]]);
    expect(screen.getAllByRole('header').map((h) => h.props.children)).toEqual(['Past sessions']);
    expect(screen.getByText('Jordan Reyes').props.accessibilityLabel).toBe('Jordan Reyes'); // drawn in capitals, spoken as written
    expect(StyleSheet.flatten(screen.getByTestId('past-pull').props.style).backgroundColor).toBe(lightTokens.surface.masthead);
    await fireEvent.press(screen.getByLabelText('Back'));
    expect(ref.getCurrentRoute()?.name).toBe('ClientDetail');
  });

  it('the line of time: the day, the state and with whom, the whole recap; one session is one stop for a screen reader', async () => {
    await open(page([THREE[0], row('m', at(9, 24), { status: 'no_show', with: 'team' }), row('x', at(9, 10), { status: 'canceled', with: 'earlier' }), row('y', at(12, 10, 12, YEAR - 1), { recap: 'First squat.\n\nKeep the tempo slow. ' + 'word '.repeat(190), with: 'earlier' })]));
    await screen.findByTestId('past-session-a');
    expect(lines('a')).toEqual(['Oct 8 · Completed · with you', 'Recap: Kept the four-day split; add one walk on rest days.']);
    expect(lines('m')).toEqual(['Sep 24 · Missed · with your team']);
    expect(lines('x')).toEqual(['Sep 10 · Cancelled · with an earlier coach']);
    const long = within(screen.getByTestId('past-session-y')).getByText(/^Recap: First squat/);
    expect(text(long as never)).toContain('First squat.\n\nKeep the tempo slow.');
    expect(long.props.numberOfLines).toBeUndefined();
    expect(lines('y')[0]).toBe(`Dec 10, ${YEAR - 1} · Completed · with an earlier coach`);
    expect(spoken('a')).toBe(`${weekday(at(10, 8))}, October 8, Completed, with you. Recap: Kept the four-day split; add one walk on rest days.`);
    expect(spoken('m')).toBe(`${weekday(at(9, 24))}, September 24, Missed, with your team.`);
    expect(screen.getAllByTestId('past-line-down', { includeHiddenElements: true })).toHaveLength(3); // none after the last
  });

  it('a session nobody marked waits for an outcome, and says nothing in that place for an earlier coach', async () => {
    await open(page([row('a', at(10, 8), { status: 'scheduled' }), row('b', at(9, 24), { status: 'scheduled', with: 'team' }), row('c', at(9, 10), { status: 'scheduled', with: 'earlier' })]));
    await screen.findByTestId('past-session-a');
    expect([lines('a'), lines('b'), lines('c')]).toEqual([['Oct 8 · Waiting for an outcome · with you'], ['Sep 24 · Waiting for an outcome · with your team'], ['Sep 10 · with an earlier coach']]);
  });

  it.each([
    [{ count: 1, with_you: 1 }, 'One since September. One with you.'],
    [{ count: 10, with_you: 0 }, 'Ten since September. None with you yet.'],
    [{ count: 48, with_you: 11, first_at: at(1, 5, 12, YEAR - 1) }, `48 since January ${YEAR - 1}. 11 with you.`],
  ])('totals %j read "%s"', async (some, line) => {
    await open(page(THREE, { totals: totals(some) }));
    expect(await screen.findByText(line)).toBeTruthy();
  });

  it('while it loads: the green with name and title, still rows, no line and no "none"; opened without a name it says "this client"', async () => {
    params = { clientId: 'c-jordan' };
    const first = later<unknown>();
    mockGet.mockReturnValueOnce(first.promise);
    await open();
    expect(screen.getByText('This client')).toBeTruthy();
    expect(screen.getByLabelText('Loading past sessions')).toBeTruthy();
    expect(screen.queryByTestId('past-totals')).toBeNull();
    expect(screen.queryByText(EMPTY)).toBeNull();
    await act(async () => first.done(NONE));
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryByTestId('past-totals')).toBeNull();
  });

  it('did not load: a card that says so, and Try again reads', async () => {
    await open(http(500), page());
    expect(await screen.findByText(NOT_LOADED)).toBeTruthy();
    expect(HapticService.error).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByTestId('past-session-a')).toBeTruthy();
    expect(screen.queryByText(NOT_LOADED)).toBeNull();
  });

  // The page stays mounted under the tabs (growth-project-mobile#1145).
  it('back from Calendar it reads again: "No past sessions yet." is not said meanwhile, and the first session is there', async () => {
    await open(NONE);
    await screen.findByText(EMPTY);
    await away();
    const again = later<unknown>();
    mockGet.mockReturnValueOnce(again.promise);
    await back();
    expect(screen.queryByText(EMPTY)).toBeNull();
    await act(async () => again.done(page([THREE[0]])));
    expect(screen.getByTestId('past-session-a')).toBeTruthy();
  });

  it('a read again keeps the sessions, also when it fails; a client who is no longer this coach\'s leaves nothing behind', async () => {
    await open(page());
    await screen.findByTestId('past-session-a');
    await away();
    mockGet.mockRejectedValueOnce(http(500));
    await back();
    expect(screen.getByTestId('past-session-a')).toBeTruthy();
    expect(screen.queryByText(NOT_LOADED)).toBeNull();
    await away();
    mockGet.mockRejectedValueOnce(http(404));
    await back();
    expect(screen.queryByTestId('past-session-a')).toBeNull();
    expect(screen.queryByTestId('past-totals')).toBeNull();
    expect(screen.getByText(NOT_LOADED)).toBeTruthy();
  });

  it('another client is another page: neither the sessions, nor a late answer, nor words not saved yet of the first one are on it', async () => {
    await open(page());
    await fireEvent.press(await screen.findByTestId('recap-door-c'));
    await fireEvent.changeText(screen.getByTestId('recap-text'), 'For Jordan alone');
    const [jordan, leah] = [later<unknown>(), later<unknown>()];
    await away();
    mockGet.mockReturnValueOnce(jordan.promise).mockReturnValueOnce(leah.promise);
    await back();
    await act(async () => ref.navigate('ClientsStack', { screen: 'ClientPastSessions', params: { clientId: 'c-leah', clientName: 'Leah Ortiz' } }));
    expect(screen.getByText('Leah Ortiz')).toBeTruthy();
    expect(screen.queryByTestId('recap-sheet')).toBeNull();
    expect(screen.queryByTestId('past-session-a')).toBeNull();
    await act(async () => { leah.done(page([row('l', at(8, 2))])); jordan.done(page()); });
    expect(screen.getByTestId('past-session-l')).toBeTruthy();
    expect(screen.queryByTestId('past-session-a')).toBeNull();
  });
});

describe('more than twenty', () => {
  const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => row(`s${from + i}`, new Date(YEAR, 6, 1, 12 - (from + i)).toISOString()));
  const shown = () => screen.getAllByTestId(/^past-session-s\d+$/).map((r) => r.props.testID.slice(13));

  it('"Show earlier sessions" asks from the last one on; none stands twice; gone after the last', async () => {
    const first = many(0, 20);
    await open(page(first, { more: true }));
    const more = await screen.findByLabelText('Show earlier sessions');
    expect(StyleSheet.flatten(more.props.style)).toMatchObject({ minHeight: 48 });
    const next = later<unknown>();
    mockGet.mockReturnValueOnce(next.promise);
    await fireEvent.press(more);
    await fireEvent.press(screen.getByLabelText('Show earlier sessions'));
    expect(mockGet.mock.calls.slice(1)).toEqual([['c-jordan', { before: first[19].start_at, before_id: 's19', limit: 20 }]]);
    expect(screen.getByLabelText('Show earlier sessions').props.accessibilityState).toMatchObject({ busy: true });
    await act(async () => next.done({ data: { sessions: [first[19], ...many(20, 3)], more: false, totals: null } }));
    expect(shown()).toEqual(Array.from({ length: 23 }, (_, i) => `s${i}`));
    expect(screen.queryByLabelText('Show earlier sessions')).toBeNull();
    expect(screen.getByTestId('past-totals')).toBeTruthy(); // the line keeps the first answer's numbers
  });

  it('when they do not load the answer stands right above the button, the sessions stay, and a press tries again', async () => {
    await open(page(many(0, 20), { more: true }), http(500), { data: { sessions: many(20, 1), more: false, totals: null } });
    await fireEvent.press(await screen.findByLabelText('Show earlier sessions'));
    expect(await screen.findByTestId('past-more-failed')).toHaveTextContent(NOT_LOADED);
    expect(shown()).toHaveLength(20);
    await fireEvent(screen.getByTestId('past-more-failed'), 'layout', LAID);
    expect(ScrollView.prototype.scrollToEnd).toHaveBeenCalledTimes(1); // both in sight
    await fireEvent.press(screen.getByLabelText('Show earlier sessions'));
    expect(shown()).toHaveLength(21);
    expect(screen.queryByTestId('past-more-failed')).toBeNull();
  });

  it('back from another tab the later sessions that were shown stay, and what changed meanwhile is new', async () => {
    const all = many(0, 23);
    await open(page(all.slice(0, 20), { more: true }), { data: { sessions: all.slice(20), more: false, totals: null } });
    await fireEvent.press(await screen.findByLabelText('Show earlier sessions'));
    expect(shown()).toHaveLength(23);
    await away();
    mockGet.mockResolvedValueOnce(page(all.map((s, i) => (i === 21 ? { ...s, status: 'no_show' } : s))));
    await back();
    expect(mockGet).toHaveBeenLastCalledWith('c-jordan', { limit: 23 });
    expect(shown()).toHaveLength(23);
    expect(lines('s21')[0]).toMatch(/Missed/);
  });
});

describe('the recap', () => {
  const door = (id: string) => screen.queryByTestId(`recap-door-${id}`);
  const box = () => screen.getByTestId('recap-text');
  const save = () => screen.getByTestId('recap-save');
  const waits = () => save().props.accessibilityState.disabled;
  const write = (words: string) => fireEvent.changeText(box(), words);
  /** The page with three sessions, and the sheet of one of them. */
  async function openSheet(id = 'c') {
    await open(page());
    await screen.findByTestId('past-session-a');
    await fireEvent.press(door(id)!);
  }

  it('the door stands under the coach\'s own completed sessions and nowhere else', async () => {
    await open(page([...THREE, row('t', at(8, 9), { with: 'team' }), row('e', at(8, 8), { with: 'earlier', recap: 'Old words' }), row('n', at(8, 7), { status: 'no_show' }), row('x', at(8, 6), { status: 'canceled' }), row('w', at(8, 5), { status: 'scheduled' })]));
    await screen.findByTestId('past-session-a');
    expect(['a', 'b', 'c', 't', 'e', 'n', 'x', 'w'].map((id) => door(id) && text(within(door(id)!).getByText(/recap/) as never)))
      .toEqual(['Edit recap', 'Edit recap', 'Write a recap', null, null, null, null, null]);
    expect(StyleSheet.flatten(door('c')!.props.style)).toMatchObject({ minHeight: 44 });
  });

  it('Save sends the words once; the sheet closes, they stand under the date, and "Recap saved." is said', async () => {
    const stale = jest.spyOn(cache, 'invalidateQueries');
    await openSheet();
    expect(screen.getByText('Recap for Jordan').props.accessibilityRole).toBe('header');
    expect(screen.getByText('Jordan reads this under the session in Calendar.')).toBeTruthy();
    expect(waits()).toBe(true);
    await write('   ');
    expect(waits()).toBe(true);
    await write(' Swapped lunges for split squats.\nKeep the pace. ');
    const answer = later<unknown>();
    mockPut.mockReturnValueOnce(answer.promise);
    await fireEvent.press(save());
    await fireEvent.press(save());
    expect(mockPut.mock.calls).toEqual([['/scheduling/sessions/c/recap', { recap: 'Swapped lunges for split squats.\nKeep the pace.' }]]);
    await fireEvent.press(screen.getByTestId('recap-scrim', { includeHiddenElements: true }));
    expect(screen.getByTestId('recap-sheet')).toBeTruthy(); // not while it is on its way
    await act(async () => answer.done({ data: {} }));
    expect(screen.queryByTestId('recap-sheet')).toBeNull();
    expect(lines('c')).toEqual(['Sep 10 · Completed · with you', 'Recap: Swapped lunges for split squats.\nKeep the pace.']);
    expect(screen.getByText('Recap saved.').props.accessibilityLiveRegion).toBe('polite');
    expect(stale).toHaveBeenCalledWith({ queryKey: ['scheduling', 'sessions'] });
    expect(api.post).not.toHaveBeenCalled(); // never the route that marks a session complete
    expect(text(within(door('c')!).getByText(/recap/) as never)).toBe('Edit recap');
  });

  it('the words behind an empty box are taken away by "Remove recap"', async () => {
    await openSheet('a');
    expect(box().props.value).toBe(THREE[0].recap);
    expect(waits()).toBe(true);
    await write('');
    expect([text(save() as never), waits()]).toEqual(['Remove recap', false]);
    mockPut.mockResolvedValueOnce({ data: {} });
    await fireEvent.press(save());
    expect(mockPut.mock.calls).toEqual([['/scheduling/sessions/a/recap', { recap: null }]]);
    expect(await screen.findByText('Recap removed.')).toBeTruthy();
    expect(within(screen.getByTestId('past-session-a')).queryByText(/^Recap: /)).toBeNull();
  });

  it.each([
    ['no signal', new Error('Network Error'), 'The recap did not save. Check the connection and try again.'],
    ['a server in trouble', http(500), 'The recap did not save. Check the connection and try again.'],
    ['a session that is not completed', http(409), 'Mark this session complete first, then write the recap.'],
    ['a client who moved away', http(404), 'This session is no longer yours to change.'],
    ['another coach\'s session', http(403), 'This session is no longer yours to change.'],
  ])('%s: the sheet and the words stay, and the answer stands over Save', async (_name, refusal, line) => {
    await openSheet();
    await write('Swapped lunges.');
    mockPut.mockRejectedValueOnce(refusal);
    await fireEvent.press(save());
    expect(await screen.findByTestId('recap-answer')).toHaveTextContent(line);
    expect(screen.getByTestId('recap-answer').props.accessibilityRole).toBe('alert');
    expect(box().props.value).toBe('Swapped lunges.');
    expect(mockPut).toHaveBeenCalledTimes(1);
    await fireEvent(screen.getByTestId('recap-room'), 'layout', LAID);
    expect(ScrollView.prototype.scrollToEnd).toHaveBeenCalledTimes(1); // the whole box, over the answer
    mockPut.mockResolvedValueOnce({ data: {} });
    await fireEvent.press(save());
    expect(await screen.findByText('Recap saved.')).toBeTruthy();
  });

  it('closed with unsaved words, the sheet of that session has them again, and no other', async () => {
    await openSheet();
    await write('Half a thought');
    await fireEvent.press(screen.getByTestId('recap-scrim', { includeHiddenElements: true }));
    expect(screen.queryByTestId('recap-sheet')).toBeNull();
    expect(lines('c')).toEqual(['Sep 10 · Completed · with you']);
    expect(screen.queryByText(/Half a thought/)).toBeNull();
    await fireEvent.press(door('b')!);
    expect(box().props.value).toBe(THREE[1].recap);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' })); // the one Close of a screen reader
    await fireEvent.press(door('c')!);
    expect(box().props.value).toBe('Half a thought');
    expect(mockPut).not.toHaveBeenCalled();
  });

  it.each([[799, null], [800, '800 of 1,000'], [1000, '1,000 of 1,000']])('%i letters: %s', async (n, count) => {
    await openSheet();
    expect(box().props.maxLength).toBe(1000);
    await write('x'.repeat(n));
    expect(screen.queryByTestId('recap-count') && text(screen.getByTestId('recap-count') as never)).toBe(count);
  });
});

it('the client\'s name, every recap and the box are kept out of what the app records', async () => {
  await open(page());
  await screen.findByTestId('past-session-a');
  await fireEvent.press(screen.getByTestId('recap-door-a'));
  const hidden = (node: Node | null): boolean => !!node && (!!node.props['ph-no-capture'] || hidden(node.parent));
  for (const node of [screen.getByText('Jordan Reyes'), screen.getByText(/^Recap: Kept/), screen.getByText('Recap for Jordan'), screen.getByTestId('recap-text')]) expect(hidden(node as never)).toBe(true);
});
