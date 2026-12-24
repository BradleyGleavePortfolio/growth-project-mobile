/**
 * CLIENT-FOLLOWS-C-M (K1 Style C, C_follows): "What {first} follows" on the Summary tab of a client's file. The real file
 * in its real stack, with the Programs tab beside it. The answers are the server's (b#1378, GET /coach/clients/:id/follows).
 */
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ClientDetailScreen from '../../ClientDetailScreen';
import { coachApi } from '../../../../services/api';
import { macrosApi } from '../../../../api/macrosApi';
import { featureFlags } from '../../../../config/featureFlags';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { useCoachStore } from '../../../../store/coachStore';
import { getTodayString } from '../../../../utils/date';

jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true, mealPlansV2: true } }));
const mockFlags = featureFlags as Record<string, boolean>;
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: { name: string }) => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, name) }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../../../../services/api', () => ({ coachApi: {
  getClientSummary: jest.fn(), getClientTimeline: jest.fn(), getClientWeek: jest.fn(), getClients: jest.fn(), getClientFollows: jest.fn(),
} }));
jest.mock('../../../../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
function mockMarker(id: string) {
  return () => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, id);
}
jest.mock('../SummaryTab', () => ({ SummaryTab: mockMarker('summary-body') }));
jest.mock('../WorkoutsTab', () => ({ WorkoutsTab: mockMarker('workouts-body') }));
jest.mock('../FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../TimelineTab', () => ({ TimelineTab: () => null }));
jest.mock('../ProgressTab', () => ({ ProgressTab: () => null }));
jest.mock('../HealthFitnessTab', () => ({ HealthFitnessTab: () => null }));
jest.mock('../SleepRecoveryTab', () => ({ SleepRecoveryTab: () => null }));
jest.mock('../WeeklySummaryTab', () => ({ WeeklySummaryTab: () => null }));
jest.mock('../NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../../../../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../../../../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

// Every date is of this year in the clock of the machine, so no run depends on its day or its zone.
const YEAR = new Date().getFullYear();
const at = (month: number, day: number, hour = 12, year = YEAR) => new Date(year, month - 1, day, hour).toISOString();
const NEXT = { id: 's-next', start_at: at(10, 15, 18), title: 'Video check-in', status: 'scheduled' };
const nextDay = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(NEXT.start_at).getDay()];
const program = (over: object = {}) => ({ id: 'p1', name: 'Strength base', weeks: 8, week: 3, set_by: 'you', ...over });
const meals = (over: object = {}) => ({ id: 'm1', name: 'Lean and steady', meals: 4, set_by: 'you', mine: true, ...over });
const last = (over: object = {}) => ({ start_at: at(10, 8), status: 'completed', with: 'you', ...over });
const answer = (over: object = {}) => ({ today: getTodayString(), programs: [program()], meal_plans: [meals()], last_session: last(), next_session: NEXT, ...over });
const NEW_CLIENT = answer({ programs: [], meal_plans: [], last_session: null, next_session: null });
const http = (status: number) => Object.assign(new Error('refused'), { isAxiosError: true, response: { status, data: {} } });
const later = <T,>() => { let done!: (v: T) => void; let fail!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { done = a; fail = b; }); return { promise, done, fail }; };

const read = coachApi.getClientFollows as jest.Mock;
const JORDAN = { clientId: 'c-jordan', clientName: 'Jordan Reyes' };
const ref = createNavigationContainerRef<ParamListBase>();
const Clients = createNativeStackNavigator<ParamListBase>();
const Programs = createNativeStackNavigator<ParamListBase>();
const Tabs = createBottomTabNavigator<ParamListBase>();
const Nothing = () => null;
/** The builder keeps what a coach typed for as long as the page stands (DayPlanBuilderScreen.tsx:32). */
let builders = 0;
function Builder({ route }: { route: { params?: object } }) {
  const [born] = React.useState(() => ++builders);
  return <Text>{`day plan ${(route.params as { planId: string }).planId}, page ${born}`}</Text>;
}
function Library() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  return <Pressable onPress={() => navigation.navigate('DayPlanBuilder', { planId: 'other' })}><Text>library</Text></Pressable>;
}
const ClientsStack = () => (
  <Clients.Navigator screenOptions={{ headerShown: false }} initialRouteName="ClientDetail">
    <Clients.Screen name="ClientsList" component={Nothing} />
    <Clients.Screen name="ClientDetail" component={ClientDetailScreen as never} initialParams={JORDAN} />
    <Clients.Screen name="ClientPastSessions" component={Nothing} />
  </Clients.Navigator>
);
const ProgramsStack = () => (
  <Programs.Navigator screenOptions={{ headerShown: false }}>
    <Programs.Screen name="ProgramsLibrary" component={Library} />
    <Programs.Screen name="DayPlanBuilder" component={Builder} />
  </Programs.Navigator>
);
const app = () => (
  <NavigationContainer ref={ref}>
    <Tabs.Navigator screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="ClientsStack" component={ClientsStack} />
      <Tabs.Screen name="Templates" component={ProgramsStack} />
      <Tabs.Screen name="CalendarStack" component={Nothing} />
    </Tabs.Navigator>
  </NavigationContainer>
);
const tab = (key: string) => fireEvent.press(screen.getByTestId(`file-tab-${key}`));
/** The file, open on Summary, with this answer to the block's read. */
async function open(body: unknown = answer()) {
  if (body) read.mockResolvedValue({ data: body });
  await render(app());
  await screen.findByTestId('file-this-week');
  await tab('summary');
}
const card = (key: string) => screen.getByTestId(`file-card-${key}`);
const words = (key: string) => within(card(key)).getAllByText(/.*/).map((t) => t.props.children).filter((t) => t !== 'chevron-forward');
const opens = (key: string) => within(card(key)).queryByText('chevron-forward') !== null;
const EMPTY = 'No past sessions yet.';

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.mealPlansV2 = true;
  builders = 0;
  useCoachStore.getState().reset();
  (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { client_name: 'Jordan Reyes', profile: {}, today: {} } });
  (coachApi.getClientTimeline as jest.Mock).mockResolvedValue({ data: { meals: [], checkIns: [], weights: [] } });
  (coachApi.getClientWeek as jest.Mock).mockResolvedValue({ data: { week_start: getTodayString(), today: getTodayString(), assignments: [] } });
  (macrosApi.currentForClient as jest.Mock).mockResolvedValue({ data: null });
  (coachApi.getClients as jest.Mock).mockResolvedValue({ data: [] });
  read.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('what the block says', () => {
  it('stands first on Summary: a header spoken as written, the program with its week and its thin line, the meals, the past and the next session', async () => {
    await open();
    const head = await screen.findByText('What Jordan follows');
    expect(head.props).toMatchObject({ accessibilityRole: 'header', accessibilityLabel: 'What Jordan follows' });
    expect(words('program-p1')).toEqual(['Strength base', 'Program · week 3 of 8 · set by you']);
    expect(words('meals-m1')).toEqual(['Lean and steady', "Today's meals · 4 meals · set by you"]);
    expect(words('past')).toEqual(['Past sessions', 'Last on Oct 8 · completed']);
    expect(words('next')).toEqual(['Next session', `${nextDay} Oct 15 · 6:00\u00A0pm · Video check-in`]);
    const bar = screen.getByTestId('follows-bar', { includeHiddenElements: true });
    expect(StyleSheet.flatten(bar.props.style)).toMatchObject({ height: 4 });
    expect(StyleSheet.flatten((bar.children[0] as unknown as { props: { style: object } }).props.style)).toMatchObject({ width: '37.5%' });
    expect(screen.queryByTestId('follows-bar')).toBeNull(); // a screen reader hears the line, not the bar
    const order = screen.getAllByText(/^(What Jordan follows|summary-body)$/).map((t) => t.props.children);
    expect(order).toEqual(['What Jordan follows', 'summary-body']);
  });

  it('two of each; "team", "an earlier coach" and nobody; one meal; no name of a coach is asked for or shown', async () => {
    await open(answer({
      programs: [program({ set_by: 'earlier' }), program({ id: 'p2', name: 'Run base', week: 1, weeks: 4, set_by: null })],
      meal_plans: [meals({ set_by: 'team', mine: false, meals: 1 }), meals({ id: 'm2', set_by: 'earlier', mine: false })],
      last_session: last({ status: 'no_show', with: 'earlier' }),
    }));
    await screen.findByText('What Jordan follows');
    expect(words('program-p1')[1]).toBe('Program · week 3 of 8 · set by an earlier coach');
    expect(words('program-p2')[1]).toBe('Program · week 1 of 4');
    expect(words('meals-m1')[1]).toBe("Today's meals · 1 meal · set by your team");
    expect(words('meals-m2')[1]).toBe("Today's meals · 4 meals · set by an earlier coach");
    expect(words('past')[1]).toBe('Last on Oct 8 · missed');
  });

  it.each([
    ['week 9 of 8', program({ week: 9 }), 'Program · set by you', false],
    ['week 0', program({ week: 0 }), 'Program · set by you', false],
    ['the last week', program({ week: 8 }), 'Program · week 8 of 8 · set by you', true],
  ])('%s: only numbers that fit are said, and drawn', async (_name, one, line, bar) => {
    await open(answer({ programs: [one] }));
    await screen.findByText('What Jordan follows');
    expect(words('program-p1')[1]).toBe(line);
    expect(screen.queryByTestId('follows-bar', { includeHiddenElements: true }) !== null).toBe(bar);
  });

  it.each([
    ['cancelled', last({ status: 'canceled' }), 'Last on Oct 8 · cancelled'],
    ['not marked yet', last({ status: 'scheduled', with: 'team' }), 'Last on Oct 8 · waiting for an outcome'],
    ['not marked by an earlier coach', last({ status: 'scheduled', with: 'earlier' }), 'Last on Oct 8'],
    ['of last year', last({ start_at: at(12, 10, 12, YEAR - 1) }), `Last on Dec 10, ${YEAR - 1} · completed`],
  ])('the last session, %s', async (_name, session, line) => {
    await open(answer({ last_session: session }));
    await screen.findByText('What Jordan follows');
    expect(words('past')[1]).toBe(line);
  });

  it('a new client: "No past sessions yet." and nothing else, and nothing to press', async () => {
    await open(NEW_CLIENT);
    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.getAllByTestId(/^file-card-/).map((c) => c.props.testID)).toEqual(['file-card-past']);
    expect(opens('past')).toBe(false);
    expect(card('past').props).toMatchObject({ accessible: true, accessibilityLabel: `Past sessions, ${EMPTY}` });
    expect(card('past').props.accessibilityRole).toBeUndefined();
  });

  it('a client without a name is "this client"', async () => {
    (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { profile: {}, today: {} } });
    await render(app());
    await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: 'c-2', clientName: '' } }));
    read.mockResolvedValue({ data: NEW_CLIENT });
    await screen.findByTestId('file-this-week');
    await tab('summary');
    expect(await screen.findByText('What this client follows')).toBeTruthy();
  });
});

describe('when it reads, and what stays on the screen', () => {
  it('not with the file; when Summary opens, each time it opens, on a pull there, and on the way back from another page', async () => {
    read.mockResolvedValue({ data: answer() });
    await render(app());
    await screen.findByTestId('file-this-week');
    const pull = () => act(async () => { await screen.getByTestId('client-detail').queryAll((n) => !!n.props.refreshControl)[0].props.refreshControl.props.onRefresh(); });
    await pull();
    expect(read).not.toHaveBeenCalled();
    await tab('summary');
    await screen.findByText('Strength base');
    expect(read.mock.calls).toEqual([['c-jordan']]);
    await tab('week');
    await tab('summary');
    expect(read).toHaveBeenCalledTimes(2);
    await pull();
    expect(read).toHaveBeenCalledTimes(3);
    await act(async () => ref.navigate('CalendarStack'));
    await act(async () => ref.navigate('ClientsStack'));
    expect(read).toHaveBeenCalledTimes(4);
    await tab('week');
    await act(async () => ref.navigate('CalendarStack'));
    await act(async () => ref.navigate('ClientsStack'));
    expect(read).toHaveBeenCalledTimes(4); // Summary is not open
  });

  it('Summary does not wait: still cards first, then the answer; a read again keeps the cards, also when it fails', async () => {
    const first = later<unknown>();
    read.mockReturnValueOnce(first.promise);
    await open(null);
    expect(screen.getByText('summary-body')).toBeTruthy();
    expect(screen.getByLabelText('Loading what Jordan follows')).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
    await act(async () => first.done({ data: answer() }));
    expect(words('program-p1')[0]).toBe('Strength base');
    const again = later<unknown>();
    read.mockReturnValueOnce(again.promise);
    await tab('week');
    await tab('summary');
    expect(words('program-p1')[0]).toBe('Strength base');
    await act(async () => again.fail(http(500)));
    expect(words('program-p1')[0]).toBe('Strength base');
    expect(screen.queryByTestId('follows-failed')).toBeNull();
    expect(HapticService.error).not.toHaveBeenCalled();
  });

  it('a server without the route: the block is not there, and Summary is as it was', async () => {
    read.mockRejectedValue(http(404));
    await open(null);
    expect(await screen.findByText('summary-body')).toBeTruthy();
    expect(screen.queryByTestId('follows')).toBeNull();
    expect(screen.queryByText('What Jordan follows')).toBeNull();
    expect(HapticService.error).not.toHaveBeenCalled();
  });

  it('any other failure: one card that says so, and Try again reads', async () => {
    read.mockRejectedValueOnce(http(500));
    await open(null);
    expect(await screen.findByText('What Jordan follows did not load. Check the connection and try again.')).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryAllByTestId(/^file-card-/)).toEqual([]);
    expect(HapticService.error).toHaveBeenCalledTimes(1);
    read.mockResolvedValue({ data: answer() });
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Strength base')).toBeTruthy();
    expect(screen.queryByTestId('follows-failed')).toBeNull();
  });

  // The file stays mounted under the tabs (growth-project-mobile#1145): the sentence is never an older read's.
  it.each([
    ['arrives', () => read.mockResolvedValueOnce({ data: answer() }), 'Last on Oct 8 · completed'],
    ['is still none', () => read.mockResolvedValueOnce({ data: NEW_CLIENT }), EMPTY],
    ['cannot be read', () => read.mockRejectedValueOnce(http(500)), null],
  ])('the first session %s while another tab is open: "No past sessions yet." is not said while it reads again', async (_name, then, line) => {
    await open(NEW_CLIENT);
    await screen.findByText(EMPTY);
    const again = later<void>();
    await act(async () => ref.navigate('CalendarStack'));
    read.mockImplementationOnce(() => again.promise.then(() => coachApi.getClientFollows('c-jordan')));
    await act(async () => ref.navigate('ClientsStack'));
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.getByText('Past sessions')).toBeTruthy();
    then();
    await act(async () => again.done());
    if (line) expect(await screen.findByText(line)).toBeTruthy();
    else {
      expect(screen.queryByText(EMPTY)).toBeNull();
      expect(opens('past')).toBe(true); // the page reads for itself and says what is true
    }
  });

  it('two clients one after the other: the first one\'s late answer never shows on the second', async () => {
    const jordan = later<unknown>();
    read.mockImplementation((id: string) => (id === 'c-jordan' ? jordan.promise : Promise.resolve({ data: answer({ programs: [program({ id: 'p9', name: 'Run base' })] }) })));
    await open(null);
    await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: 'c-leah', clientName: 'Leah Ortiz' } }));
    await screen.findByTestId('file-this-week');
    expect(read).toHaveBeenCalledTimes(1);
    await tab('summary');
    await screen.findByText('Run base');
    await act(async () => jordan.done({ data: answer() }));
    expect(screen.getByText('What Leah follows')).toBeTruthy();
    expect(screen.queryByText('Strength base')).toBeNull();
  });
});

describe('a chevron stands only where a real page opens', () => {
  it('the program and the next session have no page yet: a plain card, one spoken line', async () => {
    await open();
    await screen.findByText('Strength base');
    for (const key of ['program-p1', 'next']) {
      expect(opens(key)).toBe(false);
      expect(card(key).props.accessible).toBe(true);
      expect(card(key).props.accessibilityRole).toBeUndefined();
    }
    expect(card('program-p1').props.accessibilityLabel).toBe('Strength base, Program, week 3 of 8, set by you');
    await fireEvent.press(card('program-p1'));
    expect(HapticService.selection).toHaveBeenCalledTimes(1); // the tab's own
  });

  it('Past sessions opens the page of this client', async () => {
    await open();
    await screen.findByText('Strength base');
    expect(opens('past')).toBe(true);
    await fireEvent.press(card('past'));
    expect(ref.getCurrentRoute()).toMatchObject({ name: 'ClientPastSessions', params: JORDAN });
  });

  it('meals open the coach\'s own day plan in Programs, over the coach\'s list; never one of another coach, nor without the page', async () => {
    await open(answer({ meal_plans: [meals(), meals({ id: 'm2', mine: false })] }));
    await screen.findByText('Strength base');
    expect([opens('meals-m1'), opens('meals-m2')]).toEqual([true, false]);
    await fireEvent.press(card('meals-m1'));
    expect(screen.getByText('day plan m1, page 1')).toBeTruthy();
    await act(async () => ref.goBack());
    expect(ref.getCurrentRoute()?.name).toBe('ProgramsLibrary');
    mockFlags.mealPlansV2 = false;
    await act(async () => ref.navigate('ClientsStack'));
    await tab('week');
    await tab('summary');
    expect(opens('meals-m1')).toBe(false);
  });

  // The builder saves a name typed for one plan when the page closes: with another plan under it, it would name that one.
  it('while another day plan stands open in Programs, the client\'s plan opens on a page of its own, and Back leads to the list', async () => {
    await open();
    await screen.findByText('Strength base');
    await act(async () => ref.navigate('Templates'));
    await fireEvent.press(screen.getByText('library'));
    expect(screen.getByText('day plan other, page 1')).toBeTruthy();
    await act(async () => ref.navigate('ClientsStack'));
    await fireEvent.press(card('meals-m1'));
    expect(screen.getByText('day plan m1, page 2')).toBeTruthy();
    await act(async () => ref.goBack());
    expect(ref.getCurrentRoute()?.name).toBe('ProgramsLibrary');
  });
});
