/**
 * COACH-BUILDER-C-M: the workout builder in Style C (K3 C_day, C_row, C_picker). The real page in the real stack, with demo
 * answers in place of the server. What a web picture cannot show is laid out by the phone's own engine (phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, TextInput } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens, radius } from '../../../theme/tokens';
import { ScreenTopBar } from '../../../ui';
import { queryClient as appClient } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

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
const mockEnv = { plan: 'here' as 'here' | 'never' | 'fail', exercises: FIVE as object[], name: 'Full body A', search: 'three' as 'three' | 'fail', undo: 'ok' as 'ok' | 'lost', head: 0 };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
const mockHttp = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data, headers: {} } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: (url: string) => (url.endsWith('/revisions') ? Promise.resolve({ data: { revisions: [] } }) : mockEnv.plan === 'never' ? new Promise(() => undefined) : mockEnv.plan === 'fail' ? mockHttp(402)
    : Promise.resolve({ data: { id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, exercises: JSON.parse(JSON.stringify(mockEnv.exercises)) } })),
  patch: (url: string, body: { lock_token: string }) => {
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
it('what is read, and in which order: the words of today; the name comes before the save state and Undo', async () => {
  mockEnv.exercises = FIVE.slice(0, 2);
  const v = await open('p1');
  const page = up(v.getByTestId('builder-top-bar')).find((n) => flat(n).paddingTop === IPHONE.top + 12) as Node;
  const exercise = (n: number, name: string) => [
    `${n} ${name}`, 'Move exercise up', 'Move exercise down', 'Edit exercise', 'Remove exercise', 'Count by', 'Reps', 'Seconds',
    ...['Sets', 'Reps', 'Rest (s)'].flatMap((l) => { const w = l === 'Rest (s)' ? 'rest' : l.toLowerCase(); return [l, `Decrease ${w}`, l, `Increase ${w}`]; }),
    'Note for your client', `Note for ${name}`,
  ];
  expect(spoken(page)).toEqual([
    'Back', 'Edit workout plan', 'Plan name', 'Plan name', 'Ask AI to change this workout', 'Undo last change', 'Redo change', 'Show the history of this workout',
    '2 exercises, 6 sets.', 'Type', 'Strength', 'Cardio', 'Mobility', 'Estimated duration (minutes, optional)', 'Estimated duration in minutes', 'Exercises',
    ...exercise(1, 'Back Squat'), ...exercise(2, 'Bench Press'),
    'Add exercise (search)', 'Search exercise catalog', 'Save changes', 'Ask AI to change this workout',
  ]);
});

it('an exercise is a white card: its number in a square, its whole name in the serif, four quiet signs, no dark band; the note is in italic, its example is not', async () => {
  const v = await open('p1');
  FIVE.forEach((_, i) => {
    const head = v.getByTestId(`row-${i}-header`);
    expect(flat(head).backgroundColor).toBeUndefined();
    expect(flat(head.parent)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.card });
    const number = within(head).getByText(String(i + 1));
    expect(flat(number.parent)).toMatchObject({ borderColor: lightTokens.data.moss, borderWidth: 1.5, minWidth: 28, minHeight: 28 });
    for (const [label, sign] of [['Move exercise up', 'chevron-up-outline'], ['Remove exercise', 'trash-outline']]) {
      expect(flat(within(head).getByLabelText(label)).borderWidth).toBeUndefined();
      expect(flat(within(head).getByTestId(`sign-${sign}`)).color).toBe(lightTokens.textPrimary);
    }
  });
  const long = within(v.getByTestId('row-3-header')).getByText(LONG);
  expect(long.props.numberOfLines).toBeUndefined();
  expect(flat(long)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 24, color: lightTokens.textPrimary });
  const [written, empty] = [v.getByTestId('row-0-note'), v.getByTestId('row-1-note')].map(flat);
  expect([written.fontFamily, written.fontSize]).toEqual([expect.stringMatching(/^CormorantGaramond_400Regular/), 19]);
  expect(written.lineHeight).toBe(empty.lineHeight); // the box is as high as before
  expect(empty.fontFamily).toBe('Inter_400Regular');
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

/** What phoneScreen.ts does not know, as what it is on a phone: a left edge is room at the left, the italic is no wider than the upright, an auto margin moves a part sideways only. */
function known(part: Part): Part {
  const { marginStart, borderLeftWidth = 0, ...style } = flat(part);
  if (/_Italic$/.test(style.fontFamily ?? '')) style.fontFamily = style.fontFamily.replace('_Italic', '');
  if (marginStart !== undefined && marginStart !== 'auto') throw new Error('a margin with a width moves the parts beside it');
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
const said = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(said).join(''));
const end = (p: Placed) => p.y + p.height;
const wide = (p: Placed) => p.x + p.width;
/** The page alone, as the phone's engine places it before any scroll, and at any size of text. */
async function laid(v: View, phone: Phone, fontScale: number, tabs = 0) {
  let page = [v.toJSON()].flat()[0] as unknown as Part;
  for (;;) { // down to the page itself: the stack around it stands on parts of the phone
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
  it('first sight at 390 by 844 with the six tabs: the name, the save state, Undo, the type and the first exercise with its four signs', async () => {
    const v = await open('p1');
    const { at, text, buttons } = await laid(v, IPHONE, 1, 94);
    const bar = at('ai-prompt-bar');
    expect(end(text('Back Squat'))).toBeLessThan(bar.y);
    expect(end(buttons.find((b) => b.part.props.accessibilityLabel === 'Remove exercise')!)).toBeLessThanOrEqual(bar.y);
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
      const cardEdge = width - 24 - 16;
      expect(seen.filter((p) => p.x < -0.5 || wide(p) > width + 0.5).map((p) => said(p.part) || p.part.props.testID)).toEqual([]);
      expect(seen.filter((p) => p.x > 16.5 && wide(p) > width - 24 + 0.5).map((p) => said(p.part) || p.part.props.testID)).toEqual([]); // the margin stays free
      expect(buttons.filter((b) => b.width < 43.5 || b.height < 43.5).map((b) => b.part.props.accessibilityLabel ?? said(b.part))).toEqual([]);
      const over = (a: Placed, b: Placed) => Math.min(wide(a), wide(b)) - Math.max(a.x, b.x) > 0.5 && Math.min(end(a), end(b)) - Math.max(a.y, b.y) > 0.5;
      const scrolled = buttons.filter((b) => b !== at('ai-prompt-bar') && b !== at('builder-top-bar-back'));
      expect(scrolled.flatMap((a, i) => scrolled.slice(i + 1).filter((b) => over(a, b)).map((b) => `${said(a.part)}, ${said(b.part)}`))).toEqual([]);
      // The names of the exercises stand whole in their cards, over the four signs.
      FIVE.forEach((_, i) => {
        const [name] = inside(at(`row-${i}-header`)).filter((p) => p.part.type === 'Text' && flat(p.part).fontSize === 24);
        expect(wide(name)).toBeLessThanOrEqual(cardEdge + 0.5);
        const least = Math.max(...said(name.part).split(' ').map((w) => w.length)) * 24 * fontScale * 0.42;
        expect(name.width).toBeGreaterThan(least);
        expect(end(name)).toBeLessThanOrEqual(inside(at(`row-${i}-header`)).find((p) => p.part.props.accessibilityLabel === 'Move exercise up')!.y + 0.5);
        expect(Math.max(...['count-by', 'steppers', 'note'].map((part) => wide(at(`row-${i}-${part}`))))).toBeLessThanOrEqual(cardEdge + 0.5);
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
});
