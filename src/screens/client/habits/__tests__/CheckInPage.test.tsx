/**
 * CHECKIN-C-M: the daily check-in as the owner picked it (C8 style C), with ruling #203-E15 on its words. The real
 * HabitsScreen in a real native stack, with the Habits ring on as in the store build: the back bar, the masthead, the
 * white answers, the pinned Save, and each state. What is saved and read is HabitsCheckInGate's.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, NavigationContext, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, habitsRing: true, romanCompetencePill: false } };
});
const mockList = jest.fn();
const mockSave = jest.fn();
const mockAsk = jest.fn();
jest.mock('../../../../services/api', () => {
  const answer = () => jest.fn(async () => ({ data: [] }));
  const group = () => new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= answer()) });
  return {
    __esModule: true, default: { get: jest.fn(async () => ({ data: {} })), post: answer(), delete: answer() },
    habitsApi: group(), profileApi: group(), notificationsApi: group(), workoutApi: group(), consentApi: group(),
    checkInsApi: { list: (...a: unknown[]) => mockList(...a), save: (...a: unknown[]) => mockSave(...a), ask: (...a: unknown[]) => mockAsk(...a) },
  };
});
let mockUser: Record<string, unknown>;
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockMirror: Record<string, unknown> | null;
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => mockMirror }));
let mockCoaches: Array<{ coach_id: string; name: string }> | undefined;
let mockKept: boolean; // the list the phone kept from before is there without being asked for
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: (on: boolean) => ({ data: on || mockKept ? mockCoaches : undefined, isLoading: on && !mockCoaches }) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getGreeting: () => 'Good morning', getTodayString: () => '2026-10-14' }));

import { featureFlags } from '../../../../config/featureFlags';
import { colors, lightTokens, radius } from '../../../../theme/tokens';
import HabitsScreen from '../../HabitsScreen';
import { PlanMasthead } from '../../mealplan/planStyleC';

type Node = { type: string; parent: Node | null; children: Array<Node | string>; props: Record<string, unknown> };
const parents = (node: Node): Node[] => (node.parent ? [node.parent, ...parents(node.parent)] : []);
const styleOf = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, unknown>;
const realOS = Platform.OS;
const flags = featureFlags as { romanCompetencePill: boolean };
/** All the room between two parts of the page, wherever it is set: under the first, over the second, or the gap of what holds both. */
function room(first: Node, second: Node): number {
  const [a, b] = [[first, ...parents(first)], [second, ...parents(second)]];
  const both = a.find((n) => b.includes(n)) as Node;
  const px = (n: Node, ...names: string[]) => Number(names.map((name) => styleOf(n)[name]).find((v) => typeof v === 'number') ?? 0);
  const under = (n: Node, i: number) => px(n, 'marginBottom', 'marginVertical', 'margin') + (i ? px(n, 'paddingBottom', 'paddingVertical', 'padding') : 0);
  const over = (n: Node, i: number) => px(n, 'marginTop', 'marginVertical', 'margin') + (i ? px(n, 'paddingTop', 'paddingVertical', 'padding') : 0);
  return a.slice(0, a.indexOf(both)).reduce((sum, n, i) => sum + under(n, i), 0) + b.slice(0, b.indexOf(both)).reduce((sum, n, i) => sum + over(n, i), 0) + px(both, 'rowGap', 'gap');
}
const ROW = { date: '2026-10-14', mood: 4, energy: 3, sleep_hours: 7.5, notes: 'Legs a little heavy.' };

let client: QueryClient;
let bar: Array<Record<string, unknown>>;
beforeEach(() => {
  mockUser = { id: 'client-1', role: 'student', email: 'jordan@example.org', name: 'Jordan Lee', firstName: 'Jordan', coach_id: 'coach-1' };
  mockMirror = null;
  mockCoaches = [{ coach_id: 'coach-1', name: 'Sam Carter' }];
  mockKept = false;
  flags.romanCompetencePill = false;
  mockList.mockReset().mockResolvedValue({ data: [] });
  mockSave.mockReset().mockResolvedValue({ data: {} });
  mockAsk.mockReset().mockResolvedValue({ data: { ask: null } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  bar = [];
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 } });
});
afterEach(() => {
  client.clear();
  jest.restoreAllMocks();
  jest.useRealTimers();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
});

/** The page on the Home stack, over a page to go back to; `bar` hears everything the page asks of the phone's bar. */
async function open(tab: 'checkin' | 'habits' = 'checkin') {
  const Stack = createNativeStackNavigator();
  function Page() {
    const navigation = React.useContext(NavigationContext) as NavigationProp<ParamListBase>;
    const [side, setSide] = React.useState(tab); // the route holds it in the app
    const heard = React.useMemo(() => ({ ...navigation, setOptions: (o: Record<string, unknown>) => { bar.push(o); navigation.setOptions(o); } }), [navigation]);
    return <NavigationContext.Provider value={heard as never}><HabitsScreen initialTab={side} onTab={setSide} /></NavigationContext.Provider>;
  }
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer initialState={{ index: 1, routes: [{ name: 'HomeMain' }, { name: 'Habits' }] }}>
          <Stack.Navigator><Stack.Screen name="HomeMain" component={() => <Text>Home page</Text>} /><Stack.Screen name="Habits" component={Page} /></Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  if (tab === 'checkin') await waitFor(() => expect(view.getByTestId('checkin-masthead')).toBeTruthy());
  return view;
}
type View_ = Awaited<ReturnType<typeof open>>;
const ready = (view: View_) => waitFor(() => expect(view.getByTestId('checkin-save')).toBeTruthy());

describe('the masthead', () => {
  it("draws the coach's initial, the small line and the greeting as the one header, on the Habits tab's green", async () => {
    const view = await open();
    expect(styleOf(view.getByTestId('checkin-masthead')).backgroundColor).toBe(lightTokens.surface.masthead);
    expect(view.getByText('Daily check-in for Sam')).toBeTruthy();
    expect(view.getByText('Good morning, Jordan').props.accessibilityRole).toBe('header');
    expect(view.getByTestId('checkin-coach-initial', { includeHiddenElements: true })).toHaveTextContent('S');
    expect(view.queryByText('Habits & check-in')).toBeNull();
  });

  it('paints the back bar in the same green, with Back on the page margin, and gives the bar back when the page goes', async () => {
    const view = await open();
    const set = bar.filter((o) => o.headerLeft).at(-1) as { headerStyle: { backgroundColor: string }; headerTintColor: string };
    expect(set.headerStyle.backgroundColor).toBe(lightTokens.surface.masthead);
    expect(set.headerTintColor).toBe(lightTokens.textOnAccent);
    // The phone starts its left button 16 in from the edge (20 on a wide iPhone); 7 is the chevron's own empty space: 24 in all.
    const back = () => styleOf(view.getByTestId('checkin-back'));
    expect(back()).toEqual(expect.objectContaining({ width: 44, height: 44, marginLeft: 24 - 16 - 7 }));
    await act(async () => Dimensions.set({ window: { width: 430, height: 932, scale: 3, fontScale: 1 } }));
    expect(back().marginLeft).toBe(24 - 20 - 7);
    await fireEvent.press(view.getByLabelText('Back'));
    await waitFor(() => expect(view.queryByTestId('checkin-masthead')).toBeNull());
    expect(view.getByText('Home page')).toBeTruthy();
    expect(bar.at(-1)).toEqual({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink, headerLeft: undefined, headerRight: undefined });
  });

  // REFINE-2-2: the library gives the right side of the bar the same inset as the left (16; 20 on a wide iPhone).
  it.each<['ios' | 'android', number, number]>([['ios', 390, 24 - 16], ['ios', 430, 24 - 20], ['android', 412, 24 - 16]])(
    'on %s at %i wide the two tabs end on the page margin, the same on both pages', async (os, width, marginRight) => {
      Dimensions.set({ window: { width, height: 915, scale: 3, fontScale: 1 } });
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
      const view = await open();
      const tabs = () => styleOf(view.getByTestId('habits-bar-tabs'));
      expect(tabs()).toEqual(expect.objectContaining({ flexDirection: 'row', marginRight }));
      await fireEvent.press(view.getByTestId('habits-tab-habits'));
      await waitFor(() => expect(view.getByTestId('habits-ring-tab-checkin')).toBeTruthy());
      expect(tabs()).toEqual(expect.objectContaining({ flexDirection: 'row', marginRight }));
    });

  it('goes to Habits and back from the bar', async () => {
    const view = await open();
    expect(view.getByTestId('habits-tab-checkin').props.accessibilityState).toEqual({ selected: true });
    expect(view.getByLabelText('Daily check-in')).toBeTruthy();
    await fireEvent.press(view.getByTestId('habits-tab-habits'));
    await waitFor(() => expect(view.getByTestId('habits-ring-tab-checkin')).toBeTruthy());
    expect(view.queryByTestId('checkin-back')).toBeNull();
    await fireEvent.press(view.getByTestId('habits-ring-tab-checkin'));
    await waitFor(() => expect(view.getByTestId('checkin-masthead')).toBeTruthy());
  });

  // 24 in all on both phones: the phone starts its left button 16 in, and the drawn sign has 7 or 3 of empty space before it.
  it.each<['ios' | 'android', string, number]>([['ios', 'chevron-back', 24 - 16 - 7], ['android', 'arrow-back', 24 - 16 - 3]])(
    'on %s Back is the sign of the phone, the same and in the same place on both tabs', async (os, sign, marginLeft) => {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
      const view = await open();
      const back = (id: string) => {
        const button = view.getByTestId(id);
        expect(button.props.accessibilityLabel).toBe('Back');
        expect(styleOf(button)).toEqual(expect.objectContaining({ width: 44, height: 44, marginLeft }));
        expect(parents(view.getByTestId(`icon-${sign}`) as unknown as Node)).toContain(button);
      };
      back('checkin-back');
      await fireEvent.press(view.getByTestId('habits-tab-habits'));
      await waitFor(() => back('habits-ring-back'));
      expect(bar.at(-1)).toEqual(expect.objectContaining({ headerLeft: expect.any(Function), headerRight: expect.any(Function) }));
      await fireEvent.press(view.getByTestId('habits-ring-back'));
      await waitFor(() => expect(view.getByText('Home page')).toBeTruthy());
      expect(bar.at(-1)).toStrictEqual({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink, headerLeft: undefined, headerRight: undefined });
    });

  it('says only Daily check-in when the name would take a second line', async () => {
    mockCoaches = [{ coach_id: 'coach-1', name: 'Maximiliana-Alexandrina Hall' }];
    const view = await open();
    const long = view.getByText('Daily check-in for Maximiliana-Alexandrina');
    await fireEvent(long, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 280, height: 13 } } });
    expect(view.getByText('Daily check-in for Maximiliana-Alexandrina')).toBeTruthy(); // one line: it stays
    await fireEvent(long, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 280, height: 26 } } });
    expect(view.queryByText('Daily check-in for Maximiliana-Alexandrina')).toBeNull();
    expect(view.getByText('Daily check-in')).toBeTruthy();
  });
});

describe("the coach's words", () => {
  it("names the note and says who sees it, over Save, for a client with a coach", async () => {
    const view = await open();
    await ready(view);
    expect(view.getByText('A line for Sam (optional)')).toBeTruthy();
    expect(view.getByText('Sam sees check-ins')).toBeTruthy();
    expect(view.queryByText('Notes')).toBeNull();
    expect(view.getByLabelText('Check-in notes')).toBeTruthy(); // what the box is called aloud stays
  });

  it.each<[string, () => void]>([
    ['no coach', () => { mockUser = { ...mockUser, coach_id: null }; }],
    ['no coach any more, with the old record and the old list still on the phone', () => { mockMirror = { ...mockUser, coach_id: null }; mockKept = true; }],
    ['a coach whose saved name is an address', () => { mockCoaches = [{ coach_id: 'coach-1', name: 'sam@example.org' }]; }],
  ])('%s: Daily check-in and Notes, and no line about a coach', async (_name, set) => {
    set();
    const view = await open();
    await ready(view);
    expect(view.getByText('Daily check-in')).toBeTruthy();
    expect(view.getByText('Notes')).toBeTruthy();
    expect(view.queryByTestId('checkin-coach-initial', { includeHiddenElements: true })).toBeNull();
    expect(view.queryByText(/sees check-ins|A line for/)).toBeNull();
  });

  it("keeps the coach's place on the masthead and over Save while the name is on its way, and says nothing there", async () => {
    mockCoaches = undefined;
    const view = await open();
    await ready(view);
    const place = (id: string) => {
      const box = view.getByTestId(id, { includeHiddenElements: true });
      const { opacity, ...room } = styleOf(box);
      return { room, opacity, hidden: box.props.accessibilityElementsHidden };
    };
    const [initial, sees] = [place('checkin-coach-initial'), place('checkin-coach-sees')];
    expect([initial.opacity, initial.hidden, sees.opacity, sees.hidden]).toEqual([0, true, 0, true]);
    expect(view.queryByText(/sees check-ins/, { includeHiddenElements: true })).toBeNull();
    mockCoaches = [{ coach_id: 'coach-1', name: 'Sam Carter' }];
    await act(async () => Dimensions.set({ window: { width: 390, height: 845, scale: 3, fontScale: 1 } })); // the page is drawn again
    expect(view.getByText('Sam sees check-ins')).toBeTruthy();
    expect(place('checkin-coach-initial')).toEqual({ ...initial, opacity: undefined });
    expect(place('checkin-coach-sees')).toEqual({ room: sees.room, opacity: undefined, hidden: false });
  });
});

describe('the answers', () => {
  it('are white and fill forest when chosen, 44 high, with no small words beside the questions', async () => {
    const view = await open();
    await ready(view);
    const look = (label: string) => styleOf(view.getByLabelText(label));
    expect(look('Good')).toEqual(expect.objectContaining({ backgroundColor: lightTokens.bgSurface, minHeight: 44, borderRadius: 12 }));
    await fireEvent.press(view.getByLabelText('Good'));
    expect(look('Good').backgroundColor).toBe(lightTokens.accent);
    expect(styleOf(view.getByText('Good')).color).toBe(lightTokens.textOnAccent);
    expect(look('Okay').backgroundColor).toBe(lightTokens.bgSurface);
    for (const word of ['Mood', 'Energy', 'Sleep']) expect(view.queryByText(word)).toBeNull();
    for (const spoken of ['Mood. How are you feeling?', 'Energy. How is your energy?', 'Sleep. Hours slept last night']) expect(view.getByLabelText(spoken)).toBeTruthy();
  });

  it('the hours stand in one white box, spaced from their unit and spoken as hours', async () => {
    const view = await open();
    await ready(view);
    await fireEvent.press(view.getByLabelText('Increase sleep hours')); // 7 h, the first tap
    await fireEvent.press(view.getByLabelText('Increase sleep hours'));
    const hours = view.getByText('7.5\u00A0h');
    expect(hours.props.accessibilityLabel).toBe('7.5 hours');
    expect(styleOf(parents(hours as unknown as Node)[0]).backgroundColor).toBe(lightTokens.bgSurface);
  });
});

describe('Save', () => {
  const scrollsOver = (view: View_, id: string) => parents(view.getByTestId(id) as unknown as Node).some((n) => /ScrollView$/.test(n.type));

  it('is pinned under the answers, and is not drawn while there is nothing to save', async () => {
    const view = await open();
    await ready(view);
    expect(scrollsOver(view, 'checkin-save')).toBe(false);
    expect(scrollsOver(view, 'checkin-paper')).toBe(true);
    await view.unmount();
    client.clear();
    mockList.mockRejectedValue(new Error('Network Error'));
    const failed = await open();
    await waitFor(() => expect(failed.getByTestId('checkin-error')).toBeTruthy());
    expect(failed.queryByTestId('checkin-save')).toBeNull();
  });

  it('on iPhone rises to the keyboard from under the back bar, and the note is brought into view', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    // The page starts 91 down (the clock and the back bar) and ends at 761, where the tab bar starts.
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 390, 670, 0, 91));
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
    jest.spyOn(TextInput.prototype, 'isFocused').mockReturnValue(true);
    const end = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    const view = await open();
    await ready(view);
    const up = () => parents(view.getByTestId('checkin-save') as unknown as Node).filter((n) => n.type === 'View');
    for (const node of up().filter((n) => typeof n.props.onLayout === 'function')) {
      await fireEvent(node as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 670 } }, persist: () => undefined });
    }
    const keyboard = { endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 }, duration: 0, easing: 'keyboard' };
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', keyboard); });
    expect(Math.max(...up().map((n) => Number(styleOf(n).paddingBottom ?? 0)))).toBe(761 - 508);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', keyboard); });
    expect(end).toHaveBeenCalledWith({ animated: false });
  });

  const keyboardUp = () => act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 } }); });
  const scrolls = () => [jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockClear(), jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear()];

  it('on iPhone stays where it is while a field on another page has the keyboard', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never); // some field, not this page's note
    jest.spyOn(TextInput.prototype, 'isFocused').mockReturnValue(false);
    const [end, to] = scrolls();
    await ready(await open());
    await keyboardUp();
    expect(end).not.toHaveBeenCalled();
    expect(to).not.toHaveBeenCalled();
  });

  it('on iPhone keeps the line that was tapped in a long note just under the top of what is left', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
    jest.spyOn(TextInput.prototype, 'isFocused').mockReturnValue(true);
    // The note starts 540 down the page. The phone itself stops at the page's end, so a short note stands as before.
    jest.spyOn(TextInput.prototype as unknown as { measureLayout: (page: unknown, done: (...at: number[]) => void) => void }, 'measureLayout').mockImplementation((_page, done) => done(24, 540, 342, 420));
    const [, to] = scrolls();
    const view = await open();
    await ready(view);
    await fireEvent(view.getByLabelText('Check-in notes'), 'pressIn', { nativeEvent: { locationY: 63 } });
    await keyboardUp();
    expect(to.mock.calls).toEqual([[{ y: 540 + 63 - 44, animated: false }]]);
  });

  // CHECKIN-KEPT-M: a question of the coach's own stands anywhere on the page, and its box grows as it is typed in.
  describe('12: on iPhone, a box of a question of the coach', () => {
    const [TOP, BOX, ROOM] = [700, 760, 320];
    // The test's View and TextInput share one measureLayout: `tall` is the box's own height.
    const down = (tall: number) => jest.spyOn(TextInput.prototype as unknown as { measureLayout: (page: unknown, done: (...at: number[]) => void) => void }, 'measureLayout')
      .mockImplementation(function where(this: unknown, _page, done) { if (this instanceof TextInput) done(24, BOX, 342, tall); else done(24, TOP, 342, 200); });
    const start = async (kind = 'words') => {
      DeviceEventEmitter.emit('keyboardDidHide'); // the one of the case before
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
      jest.spyOn(TextInput.prototype, 'isFocused').mockReturnValue(true);
      down(104);
      mockAsk.mockResolvedValue({ data: { ask: { id: 'm1', piece: 'p1', sent_at: 'x', ask: ['mood'], own: [{ id: 'q1', kind, text: 'What was hard?', value: null }], date: null } } });
      const [, to] = scrolls();
      const view = await open();
      await ready(view);
      const area = view.getByTestId('habits-screen-scroll');
      await fireEvent(area, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROOM } }, persist: () => undefined });
      return { to, view, area, box: await view.findByLabelText('What was hard?') };
    };

    it.each([['the question stands over its box', 20, TOP - 12], ['in a long answer, the line that was tapped', 400, BOX + 400 - 44]])('%s, over the keyboard', async (_name, tapped, y) => {
      const { to, box } = await start();
      down(tapped + 84);
      await fireEvent(box, 'pressIn', { nativeEvent: { locationY: tapped } });
      await fireEvent(box, 'focus');
      expect(to).not.toHaveBeenCalled(); // the page is not shorter yet
      await keyboardUp();
      expect(to.mock.calls).toEqual([[{ y, animated: false }]]);
    });

    it.each([['with its question', ROOM, TOP - 12], ['where there is less room, by itself', 140, BOX + 56 - 44]])('a number that is none, when Save is tapped: the box %s, and under it "Enter a number."', async (_name, room, y) => {
      const { to, view, area, box } = await start('number');
      down(56);
      await fireEvent(area, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: room } }, persist: () => undefined });
      await fireEvent(box, 'focus');
      await keyboardUp();
      await fireEvent.changeText(box, '7,');
      await fireEvent.changeText(box, '7,,');
      to.mockClear();
      await fireEvent.press(view.getByTestId('checkin-save'));
      expect(view.getByText('Enter a number.')).toBeTruthy();
      expect(to.mock.calls).toEqual([[{ y, animated: false }]]);
      expect(BOX + 56 + 10 + 29 - y).toBeLessThanOrEqual(room); // the line under the box, with text at 130 percent
    });

    it('a number that is none, with no keyboard on the glass (one that is plugged in): its line is brought in sight all the same', async () => {
      const { to, view, box } = await start('number');
      const focused = jest.spyOn(TextInput.prototype, 'isFocused').mockReturnValue(false);
      const focus = jest.spyOn(TextInput.prototype, 'focus').mockClear().mockImplementation(() => { focused.mockReturnValue(true); });
      await fireEvent.changeText(box, '7,,');
      await fireEvent.press(view.getByTestId('checkin-save'));
      expect([focus.mock.calls.length, to.mock.calls]).toEqual([1, [[{ y: TOP - 12, animated: false }]]]);
    });

    it('keeps its end in sight as it grows, unless the client has gone up to read', async () => {
      const { to, box, area } = await start();
      await fireEvent(box, 'focus');
      await keyboardUp();
      await fireEvent(area, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: TOP - 12 } } });
      down(260 + 26);
      await fireEvent(area, 'contentSizeChange', 390, 2000);
      expect(to).toHaveBeenCalledTimes(2);
      expect(to).toHaveBeenLastCalledWith({ y: BOX + 286 - ROOM, animated: false });
      await fireEvent(area, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
      down(260 + 52);
      await fireEvent(area, 'contentSizeChange', 390, 2026);
      expect(to).toHaveBeenCalledTimes(2);
    });
  });

  it.each([[false, 'moves'], [true, 'goes at once']])('after a save (reduce motion %s) the note lets go of the keyboard and the page %s to its top, where it says so', async (still) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(still as boolean);
    let answer!: (reply: unknown) => void;
    mockSave.mockReturnValue(new Promise((done) => { answer = done; }));
    const [, to] = scrolls();
    const blur = jest.spyOn(TextInput.prototype, 'blur').mockClear();
    const view = await open();
    await ready(view);
    await fireEvent.press(view.getByLabelText('Good')); // CHECKIN-FINISH-M: a check-in needs one answer
    await fireEvent.press(view.getByText('Save check-in'));
    expect(to).not.toHaveBeenCalled(); // not before the server has it
    await act(async () => answer({ data: {} }));
    expect(await view.findByText('Check-in saved')).toBeTruthy();
    expect(to.mock.calls).toEqual([[{ y: 0, animated: !still }]]);
    expect(blur).toHaveBeenCalledTimes(1);
  });

  it('an update on a day that is already saved ends the same way: the keyboard goes, and the page is at its top and says so', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    mockList.mockResolvedValue({ data: [ROW] });
    const [, to] = scrolls();
    const blur = jest.spyOn(TextInput.prototype, 'blur').mockClear();
    const view = await open();
    const update = await view.findByText('Update check-in');
    expect(to).not.toHaveBeenCalled(); // a day saved before is not a save just now
    await fireEvent.press(update);
    expect(await view.findByText('Check-in saved')).toBeTruthy();
    expect(to.mock.calls).toEqual([[{ y: 0, animated: true }]]);
    expect(blur).toHaveBeenCalledTimes(1);
  });

  it('rests while it saves: one tap, one check-in', async () => {
    mockSave.mockReturnValue(new Promise(() => undefined));
    const view = await open();
    await ready(view);
    await fireEvent.press(view.getByLabelText('Good'));
    await fireEvent.press(view.getByTestId('checkin-save'));
    await waitFor(() => expect(view.getByTestId('checkin-save').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true, busy: true })));
    await fireEvent.press(view.getByTestId('checkin-save'));
    expect(mockSave).toHaveBeenCalledTimes(1);
  });
});

describe('large text', () => {
  const phone = (width: number, height: number, fontScale: number) => Dimensions.set({ window: { width, height, scale: 2, fontScale } });
  const inThePage = (view: View_) => parents(view.getByText('Sam sees check-ins') as unknown as Node).some((n) => /ScrollView$/.test(n.type));

  it.each<[number, number, number, boolean]>([
    [390, 844, 1, false], [390, 844, 1.3, false], [320, 568, 1, false], [320, 568, 1.3, true], [390, 844, 3.1, true],
  ])('on %i x %i at %f, Save stays pinned and the coach line is in the page: %s', async (width, height, scale, moved) => {
    phone(width, height, scale);
    const view = await open();
    await ready(view);
    expect(inThePage(view)).toBe(moved);
    expect(parents(view.getByTestId('checkin-save') as unknown as Node).some((n) => /ScrollView$/.test(n.type))).toBe(false);
  });

  it('the greeting grows a little less on the narrowest phones', async () => {
    const view = await open();
    expect(view.getByText('Good morning, Jordan').props.maxFontSizeMultiplier).toBe(1.3);
    await act(async () => phone(320, 568, 1.3));
    expect(view.getByText('Good morning, Jordan').props.maxFontSizeMultiplier).toBe(1.1);
  });

  it('New habit: the unit ends at the 30 letters the server takes', async () => {
    const view = await open('habits');
    await fireEvent.press(await view.findByText('Add habit'));
    expect(view.getByLabelText('Habit unit').props.maxLength).toBe(30);
  });

  it.each([[1, 'row'], [3.1, 'column']])('New habit at %f: Target and Unit stand in a %s', async (scale, direction) => {
    phone(390, 844, scale as number);
    const view = await open('habits');
    await fireEvent.press(await view.findByText('Add habit'));
    const row = parents(view.getByLabelText('Habit target') as unknown as Node).filter((n) => n.type === 'View')[1];
    expect(styleOf(row).flexDirection).toBe(direction);
  });
});

describe('each state, in the same look', () => {
  it('loading: still blocks, said once', async () => {
    mockList.mockReturnValue(new Promise(() => undefined));
    const view = await open();
    expect(view.getByTestId('checkin-loading').props.accessibilityLabel).toBe('Loading check-in');
    expect(view.queryByTestId('checkin-save')).toBeNull();
  });

  it('did not load: the words and an outlined Try again that asks again', async () => {
    mockList.mockRejectedValueOnce(new Error('Network Error'));
    const view = await open();
    await waitFor(() => expect(view.getByText("Today's check-in did not load. Check your connection, then try again.")).toBeTruthy());
    const again = view.getByTestId('checkin-error-retry');
    expect(styleOf(again)).toEqual(expect.objectContaining({ borderColor: lightTokens.accentText, borderWidth: 1 }));
    expect(styleOf(again).backgroundColor).toBeUndefined();
    await fireEvent.press(again);
    await ready(view);
  });

  it('done already today: the forest tick, its line and Update', async () => {
    mockList.mockResolvedValue({ data: [ROW] });
    const view = await open();
    await waitFor(() => expect(view.getByText('Update check-in')).toBeTruthy());
    expect(view.getByText('Saved for today. Change anything and update.')).toBeTruthy();
    expect(styleOf(parents(view.getByTestId('icon-checkmark') as unknown as Node)[0]).backgroundColor).toBe(lightTokens.accent);
  });

  it.each([['reviewed', new Date(2026, 9, 14, 10).toISOString()], ['not reviewed', null]])('done and %s by the coach', async (name, coach_reviewed_at) => {
    // Noon on the page's own day, by the clock of the machine: two hours back is that same day at every hour and in every time zone.
    jest.useFakeTimers({ now: new Date(2026, 9, 14, 12), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
      'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
    flags.romanCompetencePill = true;
    mockList.mockResolvedValue({ data: [{ ...ROW, coach_reviewed_at }] });
    const view = await open();
    const [saved, question] = [await view.findByText('Saved for today. Change anything and update.'), view.getByText('How are you feeling?')] as unknown as Node[];
    if (name === 'not reviewed') {
      expect(view.queryByTestId('checkin-competence-pill')).toBeNull();
      expect(room(saved, question)).toBe(16 + 20); // to the gold line, and the room under it
      const both = parents(saved).find((n) => parents(question).includes(n)) as Node;
      const at = (n: Node) => both.children.findIndex((c) => parents(n).includes(c as Node));
      expect(at(question) - at(saved)).toBe(1); // nothing between them, not even an empty card
      return;
    }
    expect(view.getByText('Your coach reviewed this 2 hours ago.')).toBeTruthy();
    const line = view.getByTestId('checkin-competence-pill') as unknown as Node;
    expect(room(line, question)).toBe(20);
    expect(styleOf(parents(line)[0])).toEqual(expect.objectContaining({ borderRadius: radius.card, overflow: 'hidden' }));
  });

  it('pulled down: the wheel is light on the green (one colour on iPhone, its own disc on Android)', async () => {
    const view = await open();
    const page = parents(view.getByTestId('checkin-paper') as unknown as Node).find((n) => n.props.refreshControl) as Node;
    expect((page.props.refreshControl as React.ReactElement<object>).props).toEqual(expect.objectContaining({ tintColor: lightTokens.textOnAccent, colors: [lightTokens.accent] }));
  });

  it('saved now: said aloud', async () => {
    const view = await open();
    await ready(view);
    await fireEvent.press(view.getByLabelText('Good'));
    await fireEvent.press(view.getByText('Save check-in'));
    const saved = await view.findByText('Check-in saved');
    expect(parents(saved as unknown as Node).some((n) => n.props.accessibilityLiveRegion === 'polite')).toBe(true);
  });
});

it('the shared masthead is drawn as before for a page that asks for none of the new parts', async () => {
  const view = await render(<PlanMasthead eyebrow="Today" title="Fasting" foot="short" testID="mast" />);
  const title = view.getByText('Fasting');
  expect(parents(title as unknown as Node).filter((n) => n.type === 'View')[0].props.testID).toBe('mast'); // no row, no box between
  expect(title.props.maxFontSizeMultiplier).toBeUndefined();
  expect(view.getByText('Today').props.maxFontSizeMultiplier).toBeUndefined();
});
