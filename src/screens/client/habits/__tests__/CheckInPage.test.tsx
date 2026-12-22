/**
 * CHECKIN-C-M: the daily check-in as the owner picked it (C8 style C), with ruling #203-E15 on its words. The real
 * HabitsScreen in a real native stack, with the Habits ring on as in the store build: the back bar, the masthead, the
 * white answers, the pinned Save, and each state. What is saved and read is HabitsCheckInGate's.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
jest.mock('../../../../services/api', () => {
  const answer = () => jest.fn(async () => ({ data: [] }));
  const group = () => new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= answer()) });
  return {
    __esModule: true, default: { get: jest.fn(async () => ({ data: {} })), post: answer(), delete: answer() },
    habitsApi: group(), profileApi: group(), notificationsApi: group(), workoutApi: group(), consentApi: group(),
    checkInsApi: { list: (...a: unknown[]) => mockList(...a), save: (...a: unknown[]) => mockSave(...a) },
  };
});
let mockUser: Record<string, unknown>;
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => null }));
let mockCoaches: Array<{ coach_id: string; name: string }>;
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: (on: boolean) => ({ data: on ? mockCoaches : undefined }) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getGreeting: () => 'Good morning', getTodayString: () => '2026-10-14' }));

import { colors, lightTokens } from '../../../../theme/tokens';
import HabitsScreen from '../../HabitsScreen';
import { PlanMasthead } from '../../mealplan/planStyleC';

type Node = { type: string; parent: Node | null; props: Record<string, unknown> };
const parents = (node: Node): Node[] => (node.parent ? [node.parent, ...parents(node.parent)] : []);
const styleOf = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, unknown>;
const realOS = Platform.OS;
const ROW = { date: '2026-10-14', mood: 4, energy: 3, sleep_hours: 7.5, notes: 'Legs a little heavy.' };

let client: QueryClient;
let bar: Array<Record<string, unknown>>;
beforeEach(() => {
  mockUser = { id: 'client-1', role: 'student', email: 'jordan@example.org', name: 'Jordan Lee', firstName: 'Jordan', coach_id: 'coach-1' };
  mockCoaches = [{ coach_id: 'coach-1', name: 'Sam Carter' }];
  mockList.mockReset().mockResolvedValue({ data: [] });
  mockSave.mockReset().mockResolvedValue({ data: {} });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  bar = [];
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 } });
});
afterEach(() => {
  client.clear();
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
});

/** The page on the Home stack, over a page to go back to; `bar` hears everything the page asks of the phone's bar. */
async function open(tab: 'checkin' | 'habits' = 'checkin') {
  const Stack = createNativeStackNavigator();
  function Page() {
    const navigation = React.useContext(NavigationContext) as NavigationProp<ParamListBase>;
    const heard = React.useMemo(() => ({ ...navigation, setOptions: (o: Record<string, unknown>) => { bar.push(o); navigation.setOptions(o); } }), [navigation]);
    return <NavigationContext.Provider value={heard as never}><HabitsScreen initialTab={tab} /></NavigationContext.Provider>;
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

  it('saved now: said aloud', async () => {
    const view = await open();
    await ready(view);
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
