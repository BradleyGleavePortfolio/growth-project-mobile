/**
 * COACH-BUILDER-C-M: the workout builder in Style C (K3 C_day, C_row, C_picker). The real page in the real stack, with demo
 * answers in place of the server. What a web picture cannot show is laid out by the phone's own engine (phoneScreen.ts).
 */
jest.mock('../client-plan/PlanExercisePage', () => jest.requireActual('../client-plan/PlanExercisePageLsFix'));
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, TextInput } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens, radius } from '../../../theme/tokens';
import { ScreenTopBar } from '../../../ui';
import { queryClient as appClient } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { closeRow, openRow, restBox } = builderRows({ act, fireEvent, within });

const mockNames: Record<string, string> = {
  squat: 'Back Squat', bench: 'Bench Press', plank: 'Plank', row: 'Single Arm Dumbbell Row With One Knee And Hand On A Flat Bed', hinge: 'Romanian Deadlift',
};
const LONG = mockNames.row; // 60 letters
const rowOf = (ex: string, i: number, more: object = {}) => ({
  id: `10000000-0000-4000-8000-00000000000${i}`, workout_plan_id: 'p1', exercise_external_id: ex, order: i + 1, sets: 3, reps_or_duration_seconds: 10,
  unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null, ...more,
});
const FIVE = [
  rowOf('squat', 0, { notes: 'Pause one second at the bottom.' }), rowOf('bench', 1), rowOf('plank', 2, { unit: 'seconds', reps_or_duration_seconds: 45 }),
  rowOf('row', 3), rowOf('hinge', 4),
];
const mockEnv = { plan: 'here' as 'here' | 'never' | 'fail', exercises: FIVE as object[], name: 'Full body A', search: 'three' as 'three' | 'fail', undo: 'ok' as 'ok' | 'lost' | 'refused', head: 0 };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
const mockHttp = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data, headers: {} } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: (url: string) => (url.endsWith('/revisions') ? Promise.resolve({ data: { revisions: [] } }) : mockEnv.plan === 'never' ? new Promise(() => undefined) : mockEnv.plan === 'fail' ? mockHttp(402)
    : Promise.resolve({ data: { id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, exercises: JSON.parse(JSON.stringify(mockEnv.exercises)) } })),
  patch: (url: string, body: { lock_token: string }) => {
    if (mockEnv.undo === 'refused') return mockHttp(403);
    if (!url.endsWith('/autosave') || body.lock_token !== mockTok()) return mockHttp(409, { code: 'autosave_lock_stale', head_revision_index: mockEnv.head, lock_token: mockTok() });
    mockEnv.head += 1;
    return Promise.resolve({ data: { head_revision_index: mockEnv.head, lock_token: mockTok(), saved_at: '2026-12-22T00:00:00.000Z' } });
  },
  post: () => { if (mockEnv.undo === 'lost') return mockHttp(500); mockEnv.head += 1; return Promise.resolve({ data: { head_revision_index: mockEnv.head, lock_token: mockTok() } }); },
  put: () => new Promise(() => undefined),
} }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: mockNames[id] } }),
  search: async () => { if (mockEnv.search === 'fail') throw { response: { status: 403, data: {} } };
    return { data: { items: ['Back Squat', 'Goblet Squat', 'Split Squat'].map((name) => ({ id: name, name, bodyPart: 'upper legs' })), nextCursor: null, total: 3 } }; },
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
// Each sign says its name and its colour, and is as large as on the phone.
jest.mock('@expo/vector-icons', () => {
  const { Text } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) => <Text testID={`sign-${name}`} accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Text> };
});

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type View = Awaited<ReturnType<typeof render>>;
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const up = (n: unknown) => { const all: Node[] = []; for (let p = (n as Node).parent; p; p = p.parent) all.push(p); return all; };
const GREEN = lightTokens.surface.masthead;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 100) await act(async () => { await jest.advanceTimersByTimeAsync(100); }); };

const Stack = createNativeStackNavigator<Record<'Programs' | 'CoachWorkoutBuilder', object | undefined>>();
const nav = createNavigationContainerRef<Record<'Programs' | 'CoachWorkoutBuilder', object | undefined>>();
let client: QueryClient;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
async function open(planId: string | undefined, phone: Phone = IPHONE): Promise<View> {
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Programs' }, { name: 'CoachWorkoutBuilder', params: { planId } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Programs">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBarBand />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(1_000);
  return v;
}
const clock = (v: View) => flat(v.getByTestId('status-bar-band')).backgroundColor;
const type = (v: View, l: string, t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(l), t); });
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });

const window0 = Dimensions.get('window');
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  Object.assign(mockEnv, { plan: 'here', exercises: FIVE, name: 'Full body A', search: 'three', undo: 'ok', head: 0 });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('the forest top', () => {
  it.each([
    ['a saved workout', 'p1', 'here', 'Edit workout plan'], ['a new workout', undefined, 'here', 'New workout plan'],
    ['while it loads', 'p1', 'never', 'Edit workout plan'], ['when it did not load', 'p1', 'fail', 'Edit workout plan'],
  ] as const)('%s: Back and the page name stand in one green row that never scrolls, green up to the clock; Back gives the clock its own colour back', async (_state, planId, plan, words) => {
    mockEnv.plan = plan;
    const v = await open(planId);
    const bar = v.getByTestId('builder-top-bar');
    const title = within(bar).getByText(words);
    expect(title.props.accessibilityRole).toBe('header');
    expect(flat(title)).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 17, color: lightTokens.textOnAccent });
    expect(flat(within(bar).getByTestId('sign-chevron-back')).color).toBe(lightTokens.textOnAccent);
    expect(up(bar).some((n) => /ScrollView/.test(n.type))).toBe(false);
    expect(flat(bar.parent).backgroundColor).toBe(GREEN);
    // Behind the clock: from the very top of the page to the row.
    const page = up(bar).find((n) => flat(n).paddingTop === IPHONE.top + 12) as Node;
    const strip = page.children.find((c) => typeof c !== 'string' && flat(c).position === 'absolute');
    expect(flat(strip)).toMatchObject({ top: 0, left: 0, right: 0, backgroundColor: GREEN });
    expect(flat(strip).height).toBeGreaterThanOrEqual(IPHONE.top + 12);
    expect(clock(v)).toBe(GREEN);
    await press(v.getByLabelText('Back'));
    await wait(1_000);
    expect(nav.getCurrentRoute()?.name).toBe('Programs');
    expect(clock(v)).toBe(STATUS_BAR_BONE);
  });

  it('the name is typed in the green, in the serif, whole; under it the save state, Undo, Redo and History, and the answer of Undo', async () => {
    const v = await open('p1');
    const green = v.getByTestId('builder-masthead');
    expect(flat(green)).toMatchObject({ backgroundColor: GREEN, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet });
    // A pull shows green, not sand.
    expect((green.children[0] as unknown as Node).props.pointerEvents).toBe('none');
    expect(flat(green.children[0])).toMatchObject({ backgroundColor: GREEN });
    expect(flat(green.children[0]).top).toBeLessThanOrEqual(-1000);
    const name = within(green).getByLabelText('Plan name');
    expect(flat(name)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 28, color: lightTokens.textOnAccent, minHeight: 52 });
    // A long name takes a second line, and the return key still ends the typing.
    expect(name.props).toMatchObject({ value: 'Full body A', maxLength: 120, multiline: true, submitBehavior: 'blurAndSubmit', placeholder: 'e.g. Push day A' });
    await type(v, 'Plan name', 'Upper\n body');
    expect(within(green).getByLabelText('Plan name').props.value).toBe('Upper body');
    await wait(3_000);
    expect(within(green).getByTestId('mwb-autosave-pill').props.accessibilityLabel).toMatch(/^Saved/);
    await press(within(green).getByLabelText('Undo last change'));
    await wait(1_000);
    const answer = within(green).getByText('Undone. Redo puts the change back.');
    expect(answer.props.accessibilityLiveRegion).toBe('polite');
    expect(within(green).getByLabelText('Redo change').props.accessibilityState).toEqual({ disabled: false });
    expect(within(green).getByLabelText('Show the history of this workout')).toBeTruthy();
    mockEnv.undo = 'lost';
    await press(within(green).getByLabelText('Redo change'));
    await wait(1_000);
    expect(within(green).getByLabelText('Check again')).toBeTruthy();
  });

  it('the shared top bar is as it was where no page asks for the light chevron', async () => {
    const v = await render(<><ScreenTopBar onBack={jest.fn()} testID="a" /><ScreenTopBar onBack={jest.fn()} onDark testID="b" /></>);
    expect(['a', 'b'].map((id) => flat(within(v.getByTestId(id)).getByTestId('sign-chevron-back')).color)).toEqual([lightTokens.textPrimary, lightTokens.textOnAccent]);
    client = new QueryClient();
  });
});

/** What a screen reader comes to, from the top of the page to its end: each control by its name, each other line by its words. */
function spoken(node: Node | string): string[] {
  if (typeof node === 'string') return [node];
  const p = node.props;
  if (p.accessibilityElementsHidden || p.importantForAccessibility === 'no-hide-descendants' || /^sign-/.test(p.testID ?? '')) return [];
  if (/TextInput/.test(node.type)) return [p.accessibilityLabel];
  const inside = (node.children ?? []).flatMap(spoken);
  if (p.accessibilityLabel) return [p.accessibilityLabel];
  return p.accessible || p.accessibilityRole === 'button' || node.type === 'Text' ? (inside.length ? [inside.join(' ')] : []) : inside;
}
it('what is read, and in which order: the words of today, each exercise as one sentence; the name comes before the save state and Undo', async () => {
  mockEnv.exercises = FIVE.slice(0, 2);
  const v = await open('p1');
  const page = up(v.getByTestId('builder-top-bar')).find((n) => flat(n).paddingTop === IPHONE.top + 12) as Node;
  expect(spoken(page)).toEqual([
    'Back', 'Edit workout plan', 'Plan name', 'Plan name', 'Ask AI to change this workout', 'Undo last change', 'Redo change', 'Show the history of this workout',
    '2 exercises, 6 sets.', 'Type', 'Strength', 'Cardio', 'Mobility', 'Estimated duration (minutes, optional)', 'Estimated duration in minutes', '2 exercises \u00b7 about 55 min',
    'A, Back Squat, 3 by 10, rest 1 minute. Pause one second at the bottom.', 'B, Bench Press, 3 by 10, rest 1 minute',
    'Add exercise (search)', 'Search exercise catalog', 'Save changes', 'Ask AI to change this workout',
  ]);
  // The page of one exercise, from its top to its end.
  await openRow(v, 0);
  expect(spoken(v.getByTestId('builder-exercise-page') as unknown as Node)).toEqual([
    'Back', 'Full body A', 'Saved as you change it.', 'Swap exercise', 'A', 'Back Squat', 'Legs \u00b7 Barbell', 'Count by', 'Reps', 'Seconds',
    ...['Sets', 'Reps'].flatMap((l) => [l, `Decrease ${l.toLowerCase()}`, l, `Increase ${l.toLowerCase()}`]),
    'Load in lb', 'Decrease load', 'Load in pounds', 'Increase load', 'Rest', 'Decrease rest', 'Rest, 1 minute', 'Increase rest',
    'Note for the client', 'Note for Back Squat', 'Your client sees, A, Back Squat, 3 sets of 10', 'Remove from this workout', 'Reorder', 'Move up', 'Move down', 'Done',
  ]);
});

const BLOCK = { superset_group_id: 'g' };
const DRAWN = [
  rowOf('squat', 0, { sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185, rest_seconds: 150, notes: 'Pause one second at the bottom.' }),
  rowOf('seed:push-001', 1, { reps_or_duration_seconds: 6, weight_lbs: 155, rest_seconds: 120, notes: 'Elbows tucked, bar to the lower chest.' }),
  rowOf('hinge', 2, { reps_or_duration_seconds: 8, weight_lbs: 135 }), rowOf('row', 3, BLOCK), rowOf('plank', 4, BLOCK),
];
it('an exercise is a closed row between hairlines: its letter in a square, its whole name, the bold numbers, the note in italic of three lines at most; no card and no dark number', async () => {
  mockEnv.exercises = DRAWN;
  const v = await open('p1');
  FIVE.forEach((_, i) => {
    const head = v.getByTestId(`row-${i}-header`);
    expect(flat(head).backgroundColor).toBeUndefined();
    expect([head.props.accessibilityRole, flat(head).minHeight >= 44]).toEqual(['button', true]);
    expect(within(head).queryAllByTestId(/^sign-/).map((n) => n.props.testID)).toEqual(['sign-chevron-forward']);
  });
  const list = within(v.getByTestId('builder-rows'));
  expect(['A', 'B', 'C', 'D'].map((l) => flat(list.getByText(l).parent))).toEqual(Array(4).fill(expect.objectContaining({ borderColor: lightTokens.data.moss, borderWidth: 1.5, minWidth: 28, minHeight: 28 })));
  expect(list.queryByText('E')).toBeNull();
  const long = within(v.getByTestId('row-3-header')).getByText(LONG);
  expect(long.props.numberOfLines).toBeUndefined();
  const [name, numbers, note] = ['name', 'numbers', 'words'].map((part) => v.getByTestId(`row-0-${part}`));
  expect(flat(name)).toMatchObject({ fontFamily: 'Inter_500Medium', fontSize: 17, color: lightTokens.textPrimary });
  expect(flat(numbers)).toMatchObject({ fontSize: 14, color: lightTokens.textMuted });
  expect(flat(within(numbers).getByText('4 \u00d7 5'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', color: lightTokens.textPrimary });
  expect([flat(note).fontFamily, flat(note).fontSize, note.props.numberOfLines]).toEqual([expect.stringMatching(/^CormorantGaramond_400Regular/), 19, 3]);
  expect(v.queryByTestId('row-2-words')).toBeNull();
});

it('the page of one exercise as drawn: the leaf letter, muscle and gear, the pale green card, the coach\'s italic, the white panel with the forest edge; its clock is light', async () => {
  mockEnv.exercises = DRAWN;
  const v = await open('p1');
  await openRow(v, 1);
  const page = within(v.getByTestId('builder-exercise'));
  expect(flat(page.getAllByText('B')[0].parent)).toMatchObject({ backgroundColor: lightTokens.data.leaf });
  expect(flat(page.getByText('Chest \u00b7 Barbell'))).toMatchObject({ fontSize: 14, color: lightTokens.textOnMastheadMuted });
  expect(flat(page.getByTestId('row-1-steppers'))).toMatchObject({ backgroundColor: lightTokens.surface.sage, borderColor: lightTokens.surface.sageLine });
  const note = flat(page.getByTestId('row-1-note'));
  expect([note.fontFamily, note.fontSize]).toEqual([expect.stringMatching(/^CormorantGaramond_400Regular/), 19]);
  expect(flat(page.getByTestId('builder-exercise-sees'))).toMatchObject({ backgroundColor: lightTokens.bgSurface });
  expect(flat(page.getByLabelText('Sets'))).toMatchObject({ fontSize: 22 });
  await openRow(v, 2);
  const [written, empty] = [note, flat(v.getByTestId('row-2-note'))];
  expect([written.lineHeight, empty.fontFamily]).toEqual([empty.lineHeight, 'Inter_400Regular']); // the box is as high as before
});

it.each([['never', 'Loading workout plan'], ['fail', 'This workout plan could not be loaded. Check your connection and try again.']] as const)(
  'a workout that is not there (%s): the words of today on a white card, and nothing says that there are no exercises', async (plan, words) => {
    mockEnv.plan = plan;
    const v = await open('p1');
    const card = v.getByTestId('mwb-plan-loading');
    expect(within(card).getByText(words)).toBeTruthy();
    expect(card.props.accessibilityLiveRegion).toBe('polite');
    expect(flat(card)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.card });
    expect(v.queryByText(/No exercises yet\. Search/)).toBeNull();
    if (plan !== 'fail') return;
    mockEnv.plan = 'here';
    await press(within(card).getByLabelText('Try loading the workout plan again'));
    await wait(1_000);
    expect(v.getByText('Back Squat')).toBeTruthy();
  });

it('what the search finds: white rows with the name, the muscle and a round plus that is not read; a tap adds the exercise and empties the search', async () => {
  mockEnv.exercises = [];
  const v = await open('p1');
  expect(v.getByText('No exercises yet. Search below to add some.')).toBeTruthy();
  await type(v, 'Search exercise catalog', 'squat');
  await wait(600);
  const hit = up(v.getByText('Goblet Squat')).find((n) => n.props.accessibilityRole === 'button') as Node;
  expect(spoken(hit)).toEqual(['Goblet Squat upper legs']);
  expect(flat(hit).minHeight).toBe(56);
  await press(hit);
  expect(within(v.getByTestId('row-0-header')).getByText('Goblet Squat')).toBeTruthy();
  expect(v.getByLabelText('Search exercise catalog').props.value).toBe('');
  expect(v.queryByText('Split Squat')).toBeNull();
});

// ─── On the phone ────────────────────────────────────────────────────────────

/** What phoneScreen.ts does not know, as what it is on a phone: a left edge is room at the left, the italic is no wider than the upright, and the start is the left. */
function known(part: Part): Part {
  const { marginStart, borderLeftWidth = 0, ...style } = flat(part);
  if (/_Italic$/.test(style.fontFamily ?? '')) style.fontFamily = style.fontFamily.replace('_Italic', '');
  if (marginStart !== undefined && marginStart !== 'auto') throw new Error('a margin with a width moves the parts beside it');
  if (marginStart) style.marginLeft = 'auto';
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
const said = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(said).join(''));
const end = (p: Placed) => p.y + p.height;
const wide = (p: Placed) => p.x + p.width;
/** The page alone, as the phone's engine places it before any scroll, and at any size of text. */
async function laid(v: View, phone: Phone, fontScale: number, tabs = 0, exercise = false) {
  let page = [v.toJSON()].flat()[0] as unknown as Part;
  if (exercise) while (page.props.testID !== 'builder-exercise-page') page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-exercise-page'))!;
  else for (;;) { // down to the page itself: the stack around it stands on parts of the phone
    const next = page.children?.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-top-bar'));
    if (!next || flat(page).paddingTop === phone.top + 12) break;
    page = next;
  }
  const all = onPhone([known(page)], { width: phone.width, height: phone.height - tabs, fontScale });
  const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
  const inside = (p: Placed) => { const ids = new Set<Part>(); const walk = (q: Part) => { ids.add(q); q.children?.forEach((c) => typeof c !== 'string' && walk(c)); }; walk(p.part); return all.filter((q) => ids.has(q.part)); };
  return { all, at, inside, buttons: all.filter((p) => p.part.props.accessibilityRole === 'button'), text: (w: string) => all.find((p) => p.part.type === 'Text' && said(p.part) === w)! };
}
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const ANDROID: Phone = { width: 360, height: 640, top: 24, bottom: 0 };
const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };

describe('on the phone', () => {
  it('first sight at 390 by 844 with the six tabs: the name, the save state, Undo, the type and the first exercise whole', async () => {
    await size(IPHONE, 1);
    mockEnv.exercises = DRAWN;
    const v = await open('p1');
    const { at } = await laid(v, IPHONE, 1, 94);
    expect(end(at('row-0-header'))).toBeLessThanOrEqual(at('ai-prompt-bar').y);
    // Five exercises were four screens long; as rows they are not two.
    expect(at('builder-rows').height).toBeLessThan(at('builder-page').height);
  });

  it.each([[320, 1], [320, 1.3], [320, 2], [360, 1], [360, 1.3], [360, 2], [390, 1], [390, 1.3], [390, 2]])(
    '%d wide, text times %d: nothing leaves the page, no name breaks inside a word, every button takes a thumb and none stands on another', async (width, fontScale) => {
      const phone = { ...IPHONE, width };
      await size(phone, fontScale);
      mockEnv.name = 'Upper body strength, week three, heavy top sets and back off';
      const v = await open('p1', phone);
      await type(v, 'Search exercise catalog', 'squat');
      await wait(600);
      const { all, at, buttons, inside, text } = await laid(v, phone, fontScale);
      const seen = all.filter((p) => p.width > 0 && p.height > 0 && flat(p.part).position !== 'absolute');
      expect(seen.filter((p) => p.x < -0.5 || wide(p) > width + 0.5).map((p) => said(p.part) || p.part.props.testID)).toEqual([]);
      expect(seen.filter((p) => p.x > 16.5 && wide(p) > width - 24 + 0.5).map((p) => said(p.part) || p.part.props.testID)).toEqual([]); // the margin stays free
      expect(buttons.filter((b) => b.width < 43.5 || b.height < 43.5).map((b) => b.part.props.accessibilityLabel ?? said(b.part))).toEqual([]);
      const over = (a: Placed, b: Placed) => Math.min(wide(a), wide(b)) - Math.max(a.x, b.x) > 0.5 && Math.min(end(a), end(b)) - Math.max(a.y, b.y) > 0.5;
      const scrolled = buttons.filter((b) => b !== at('ai-prompt-bar') && b !== at('builder-top-bar-back'));
      expect(scrolled.flatMap((a, i) => scrolled.slice(i + 1).filter((b) => over(a, b)).map((b) => `${said(a.part)}, ${said(b.part)}`))).toEqual([]);
      // The names stand whole beside the letter and before the chevron, over their numbers; nothing of a row is cut but a long note.
      FIVE.forEach((_, i) => {
        const inRow = inside(at(`row-${i}-header`));
        const [name, numbers] = ['name', 'numbers'].map((part) => at(`row-${i}-${part}`));
        const chevron = inRow.find((p) => p.part.props.testID === 'sign-chevron-forward')!;
        expect(wide(name)).toBeLessThanOrEqual(chevron.x + 0.5);
        const least = Math.max(...said(name.part).split(' ').map((w) => w.length)) * 17 * fontScale * 0.42;
        expect(name.width).toBeGreaterThan(least);
        expect(end(name)).toBeLessThanOrEqual(numbers.y + 1); // the tool rounds each place to a third of a point
      });
      // The label of the time keeps room for its longest word, or its box goes under it.
      expect(text('Estimated duration (minutes, optional)').width).toBeGreaterThanOrEqual(80 * fontScale);
      // The long name of the workout is in the box as a whole: as high as its lines.
      const name = all.find((p) => p.part.props.accessibilityLabel === 'Plan name' && /TextInput/.test(p.part.type))!;
      expect(name.height).toBeGreaterThanOrEqual(Math.min(2, Math.ceil((mockEnv.name.length * 10 * fontScale) / (width - 48))) * 35 * fontScale);
    });

  it('at the largest text an iPhone has, the label of the time still ends inside its card, and its box stands under it', async () => {
    const phone = { ...IPHONE, width: 320 };
    await size(phone, 3.1);
    const { all, text } = await laid(await open('p1', phone), phone, 3.1);
    const label = text('Estimated duration (minutes, optional)');
    const box = all.find((p) => p.part.props.accessibilityLabel === 'Estimated duration in minutes' && /TextInput/.test(p.part.type))!;
    expect([wide(label), wide(box)].filter((x) => x > 320 - 24 - 16)).toEqual([]);
    expect(box.y).toBeGreaterThanOrEqual(end(label));
  });

  it.each([[ANDROID, 1], [ANDROID, 1.3], [ANDROID, 2], [SMALL, 1], [SMALL, 1.3], [SMALL, 2], [IPHONE, 1], [IPHONE, 1.3], [IPHONE, 2]] as const)(
    '%j, text times %d: the row of Back and the foot stay whole, and the page keeps its room between them', async (phone, fontScale) => {
      await size(phone, fontScale);
      const v = await open('p1', phone);
      const tabs = 60 + phone.bottom;
      const { all, at, text } = await laid(v, phone, fontScale, tabs);
      const area = all.find((p) => /ScrollView/.test(p.part.type))!;
      const bar = at('ai-prompt-bar');
      expect(end(bar)).toBeLessThanOrEqual(phone.height - tabs);
      expect(bar.x).toBe(24);
      expect(bar.width).toBe(phone.width - 48);
      const words = text('Ask AI to change this workout');
      expect([words.x - bar.x > 12, wide(bar) - wide(words) > 12, words.y - bar.y > 8, end(bar) - end(words) > 8]).toEqual([true, true, true, true]);
      expect(end(area)).toBeLessThanOrEqual(bar.y);
      expect(area.y).toBeGreaterThanOrEqual(end(at('builder-top-bar')) - 0.5);
      expect(area.height).toBeGreaterThan(phone.height * 0.4);
    });

  it.each([['390 by 844', IPHONE, 336], ['375 by 667', SMALL, 260]] as const)(
    'iPhone %s: with the keyboard up the page ends above it, counted from the top of the window, and a box has its room', async (_s, phone, keyboard) => {
      await size(phone, 1);
      const v = await open('p1', phone);
      const page = up(v.getByTestId('builder-top-bar')).find((n) => flat(n).paddingTop === phone.top + 12) as Node;
      expect(typeof page.props.onLayout).toBe('function'); // the keyboard view stands around the bar and the page
      await fireEvent(page as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: phone.height } }, persist: () => undefined });
      await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
      const { all, at } = await laid(v, phone, 1);
      const area = all.find((p) => /ScrollView/.test(p.part.type))!;
      expect(end(at('ai-prompt-bar'))).toBeLessThanOrEqual(phone.height - keyboard);
      expect(area.height).toBeGreaterThanOrEqual(3 * 52); // six lines of a note, or a box and what is under it
      // A note low on the page comes over the keyboard, and stays there line by line as it grows.
      const [scroll, box] = [v.getByTestId('builder-page'), { top: 1_400, height: 52 }];
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(40, box.top, 310, box.height) } as never);
      const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: area.height } } });
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
      expect(to.mock.calls).toEqual([[{ y: 1_452 - area.height, animated: false }]]);
      for (const lines of [2, 6]) {
        box.height = 18 + 26 * lines;
        await fireEvent(scroll, 'contentSizeChange', phone.width, 3_000);
        expect(to).toHaveBeenLastCalledWith({ y: 1_400 + box.height - area.height, animated: false });
      }
    });

  // A superset has two lines more: its rounds in the panel, and the place of the exercise.
  const SCENES = [['a load and a note', 1, 0], ['one of a superset', 4, 44]] as const;
  it.each(SCENES)('one exercise (%s) at 390 by 844: the page is in one view, a superset but for its two lines, Done under it, every button takes a thumb', async (_, i, more) => {
    await size(IPHONE, 1);
    mockEnv.exercises = DRAWN;
    const v = await open('p1');
    await openRow(v, i);
    const { all, at, buttons } = await laid(v, IPHONE, 1, 0, true);
    const area = at('builder-exercise-page-scroll');
    expect(all[all.indexOf(area) + 1].height).toBeLessThanOrEqual(area.height + more);
    expect(end(at('builder-exercise-done'))).toBeLessThanOrEqual(IPHONE.height - IPHONE.bottom);
    expect(Math.round(at(`row-${i}-steppers`).height / 4)).toBeGreaterThanOrEqual(60); // the lines of the drawing
    expect(buttons.filter((b) => b.width < 43.5 || b.height < 43.5).map((b) => b.part.props.accessibilityLabel)).toEqual([]);
  });
  it.each([[320, 568, 1], [320, 568, 1.3], [320, 568, 2], [360, 640, 1.3], [375, 667, 1], [375, 667, 1.3], [390, 844, 1.3], [390, 844, 2]])(
    'one exercise at %d by %d, text times %d: Done stands in sight, every line, its number and both signs are whole, and the last button is reached', async (width, height, fontScale) => {
      const phone = { width, height, top: 20, bottom: 0 };
      await size(phone, fontScale);
      mockEnv.exercises = [...DRAWN.slice(0, 3), rowOf('row', 3, { ...BLOCK, unit: 'seconds', reps_or_duration_seconds: 3600, weight_lbs: 157.5 }), DRAWN[4]];
      const v = await open('p1', phone);
      await openRow(v, 3);
      const { all, at, buttons, inside, text } = await laid(v, phone, fontScale, 0, true);
      const [area, card] = [at('builder-exercise-page-scroll'), at('row-3-steppers')];
      expect(end(at('builder-exercise-done'))).toBeLessThanOrEqual(height);
      expect(Math.round(end(area))).toBeLessThanOrEqual(Math.round(at('builder-exercise-page-footer').y));
      expect(area.height).toBeGreaterThan(height * 0.4);
      expect(buttons.filter((b) => b.width < 43.5 || b.height < 43.5 || b.x < 0 || wide(b) > width).map((b) => b.part.props.accessibilityLabel ?? said(b.part))).toEqual([]);
      expect(['Rounds', 'Seconds', 'Load in lb', 'Rest'].map((w) => Math.round(inside(card).find((p) => p.part.type === 'Text' && said(p.part) === w)!.height / (26 * fontScale)))).toEqual([1, 1, 1, 1]);
      expect(inside(card).filter((p) => p.x < card.x || wide(p) > wide(card)).map((p) => p.part.props.accessibilityLabel)).toEqual([]);
      const last = buttons.filter((b) => b !== at('builder-exercise-done')).reduce((a, b) => (end(b) > end(a) ? b : a));
      const content = all[all.indexOf(area) + 1];
      expect(end(last) - content.y).toBeLessThanOrEqual(content.height);
      expect(wide(text('Remove from this workout'))).toBeLessThanOrEqual(width - 24 + 0.5);
    });
  describe.each([320, 360, 390, 430].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale] as const)))('one exercise %d wide, text times %d', (width, fontScale) => {
    const phone = { ...IPHONE, width };
    const drawn = async (rest_seconds: number) => {
      await size(phone, fontScale);
      mockEnv.exercises = [rowOf('row', 0, { unit: 'seconds', reps_or_duration_seconds: 3600, weight_lbs: 1987.5, rest_seconds })];
      const v = await open('p1', phone);
      await openRow(v, 0);
      return { v, now: () => laid(v, phone, fontScale, 0, true) };
    };
    const restOf = (all: Placed[]) => all.find((p) => /^Rest(,| in )/.test(p.part.props.accessibilityLabel as string))!;
    const place = (p: Placed) => [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 10) / 10);

    it('a tap on the rest moves nothing: the box is as wide as the words and stands where they stood', async () => {
      const { v, now } = await drawn(120);
      const before = await now();
      await restBox(v);
      const after = await now();
      const others = ({ all }: typeof before) => all.filter((p) => p !== restOf(all) && !(p.part.props.accessibilityRole === 'button' && said(p.part) === '2:00') && !/^R(CT|N)/.test(p.part.type))
        .map((p) => [p.part.props.accessibilityLabel ?? p.part.props.testID ?? said(p.part), ...place(p)].join(' '));
      const same = new Set(others(after));
      expect(others(before).filter((p) => !same.has(p) && !/2:00/.test(p))).toEqual([]);
      const [words, box] = [restOf(before.all), restOf(after.all)];
      expect([words.part.type, /TextInput/.test(box.part.type)]).toEqual(['Text', true]);
      expect([place(box)[0], place(box)[2]]).toEqual([place(words)[0], place(words)[2]]);
      expect(Math.abs(box.y + box.height / 2 - words.y - words.height / 2)).toBeLessThan(0.5);
      expect([box.height >= 44, box.height]).toEqual([true, before.buttons.find((b) => said(b.part) === '2:00')!.height]);
    });
    it('the number has the 94 points of the drawing from 360 wide with normal text, else 76; no line turns for it, and every number is whole', async () => {
      const { all, at, inside, buttons, text } = await (await drawn(3599)).now();
      const card = at('row-0-steppers');
      const signs = (way: string) => inside(card).filter((p) => new RegExp(`^${way} `).test(p.part.props.accessibilityLabel as string));
      const [minus, plus] = [signs('Decrease'), signs('Increase')];
      expect(minus.map((m, i) => Math.round(plus[i].x - wide(m)))).toEqual(Array(4).fill(width / fontScale >= 360 ? 94 : 76));
      const apart = (signed: Placed[]) => Math.max(...signed.map((s) => s.x)) - Math.min(...signed.map((s) => s.x));
      expect([apart(minus) < 1, apart(plus) < 1]).toEqual([true, true]); // under each other; the tool rounds to a third of a point
      expect(minus.concat(plus).filter((b) => b.x < card.x || wide(b) > wide(card))).toEqual([]);
      const labels = ['Sets', 'Seconds', 'Load in lb', 'Rest'].map((w) => inside(card).find((p) => p.part.type === 'Text' && said(p.part) === w)!);
      expect(labels.map((l) => Math.round(l.height / (26 * fontScale)))).toEqual([1, 1, 1, 1]);
      // Beside its buttons with normal text from 360 wide on, as drawn.
      if (width / fontScale >= 360) expect(labels.filter((l, i) => wide(l) > minus[i].x || Math.abs(l.y + l.height / 2 - minus[i].y - 22) > 1)).toEqual([]);
      const words = restOf(all);
      expect([said(words.part), Math.round(words.height / (28 * Math.min(fontScale, 1.5 * (17 / 22))))]).toEqual(['59:59', 1]);
      expect(buttons.filter((b) => b.width < 43.5 || b.height < 43.5).map((b) => said(b.part))).toEqual([]);
      expect(text('59:59')).toBe(words);
    });
  });
  it.each([[320, 568, 253, 1], [320, 568, 253, 2], [375, 667, 260, 1], [390, 844, 336, 1], [390, 844, 336, 2], [430, 932, 346, 1.3]])(
    'iPhone %d by %d, a keyboard of %d, text times %d: while the rest is typed its label and its number stand over the keyboard, and Done too', async (width, height, keyboard, fontScale) => {
      const phone = { width, height, top: height > 700 ? 47 : 20, bottom: height > 700 ? 34 : 0 };
      await size(phone, fontScale);
      mockEnv.exercises = DRAWN;
      const v = await open('p1', phone);
      const typed = await restBox(v, 1);
      const lift = up(typed).find((n) => typeof n.props.onLayout === 'function' && !/ScrollView/.test(n.type) && n.children.length === 3) as Node; // the bar, the page and the foot
      await fireEvent(lift as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: () => undefined });
      const up_ = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keyboard, width, height: keyboard } };
      await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', up_); });
      const { all, at, inside } = await laid(v, phone, fontScale, 0, true);
      const [area, card] = [at('builder-exercise-page-scroll'), at('row-1-steppers')];
      const top = all[all.indexOf(area) + 1].y;
      const box = all.find((p) => p.part.props.accessibilityLabel === 'Rest in seconds')!;
      const label = inside(card).find((p) => p.part.type === 'Text' && said(p.part) === 'Rest')!;
      const scroll = v.getByTestId('builder-exercise-page-scroll');
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(box.x, box.y - top, box.width, box.height) } as never);
      const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: area.height } } });
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', up_); });
      // The page behind listens too; on a phone the box is not on it.
      const mine = to.mock.contexts.findIndex((c) => (c as unknown as ScrollView).props.testID === 'builder-exercise-page-scroll');
      const by = (to.mock.calls[mine]?.[0] as { y: number } | undefined)?.y ?? 0;
      expect(end(at('builder-exercise-done'))).toBeLessThanOrEqual(height - keyboard);
      const [middle, letters] = [label.y + label.height / 2, (16 * 1.21 * fontScale) / 2]; // Inter is 1.21 of its size high; the rest of the line is empty
      expect([Math.min(middle - letters, box.y) - by >= area.y - 0.5, Math.max(middle + letters, end(box)) - by <= end(area) + 0.5]).toEqual([true, true]);
    });
  it('the line under the title is one button with the title when it can be tapped, and nothing under it moves', async () => {
    const v = await open('p1');
    await openRow(v, 0);
    const top = async () => (await laid(v, IPHONE, 1, 0, true)).at('row-0-steppers').y;
    const before = await top();
    mockEnv.undo = 'refused';
    await press(v.getByLabelText('Increase sets'));
    await wait(3_000);
    expect(v.getByTestId('builder-exercise-call').props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: expect.stringMatching(/^Full body A, Not saved/), accessibilityHint: 'Tap to try saving again' });
    expect(await top()).toBe(before);
    await closeRow(v);
  });
});

describe.only('LS round 2: the builder\'s page at other sizes of text', () => {
  it.each([320, 360, 390].flatMap((w) => [0.82, 0.88, 0.94, 1, 1.05].map((f) => [w, f] as const)))('%d wide, text times %d', async (width, fontScale) => {
    const phone = { ...IPHONE, width };
    await size(phone, fontScale);
    const lines: string[] = [];
    for (const rest_seconds of [0, 120, 5999]) {
      mockEnv.exercises = [rowOf('row', 0, { unit: 'seconds', reps_or_duration_seconds: 3600, weight_lbs: 1987.5, rest_seconds })];
      const v = await open('p1', phone);
      await openRow(v, 0);
      const a = await laid(v, phone, fontScale, 0, true);
      const words = a.all.find((p) => p.part.type === 'Text' && /^Rest, /.test(String(p.part.props.accessibilityLabel)))!;
      await restBox(v);
      const b = await laid(v, phone, fontScale, 0, true);
      const box = b.all.find((p) => p.part.props.accessibilityLabel === 'Rest in seconds')!;
      const card = b.at('row-0-steppers');
      const minus = b.inside(card).filter((p) => /^Decrease /.test(String(p.part.props.accessibilityLabel)));
      const labels = ['Sets', 'Seconds', 'Load in lb', 'Rest'].map((w) => b.inside(card).find((p) => p.part.type === 'Text' && said(p.part) === w)!);
      const under = labels.filter((l, i) => end(l) <= minus[i].y + 1).map((l) => said(l.part));
      const heights = [a, b].map((x) => Math.round(x.at('row-0-steppers').height));
      lines.push(`rest ${rest_seconds}: number ${Math.round(box.width)}, "${said(words.part)}" high ${Math.round(words.height)}, buttons under ${JSON.stringify(under)}, card ${heights.join(' then ')}`);
      expect(heights[0]).toBe(heights[1]);
      expect([words.x, words.width].map(Math.round)).toEqual([box.x, box.width].map(Math.round));
      expect(b.inside(card).filter((p) => p.x < card.x || wide(p) > wide(card)).map((p) => said(p.part))).toEqual([]);
      await v.unmount();
    }
    console.log(`LS-OUT builder ${width}x${fontScale}: ${lines.join(' | ')}`);
  });
});
jest.setTimeout(90_000);
