/**
 * BUILDER-PICKER-M: "Add exercise" opens a page that adds several exercises at once (K3 C_picker, C_offline). The real builder in
 * the real stack, with demo answers in place of the server; the list of exercises is the one in the phone. What a web picture
 * cannot show is laid out by the phone's own engine (phoneScreen.ts). Names of people and programs are made up.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, Text, View as Box } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens } from '../../../theme/tokens';
import { authEvents } from '../../../utils/authEvents';
import { exerciseById, PICKER_ROWS, pickExercises } from '../../../utils/workout/exerciseSearch';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { addExercises, openPicker, openRow, rowsOf, tick } = builderRows({ act, fireEvent, within });

const [SQUAT, BENCH, RDL, PULL] = ['seed:legs-001', 'seed:push-001', 'seed:legs-003', 'seed:pull-001'];
const rowOf = (ex: string, i = 0) => ({
  id: `10000000-0000-4000-8000-00000000000${i}`, workout_plan_id: 'p1', exercise_external_id: ex, order: i + 1, sets: 4, reps_or_duration_seconds: 5,
  unit: 'reps', rest_seconds: 150, weight_lbs: 185, superset_group_id: null, notes: 'Pause one second.',
});
const mockEnv = { rows: [] as object[], name: 'Full body A', program: 'program-1' as string | null, autosave: true, head: 0, puts: [] as unknown[], hold: undefined as Promise<void> | undefined, read: undefined as Promise<void> | undefined };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
jest.mock('../../../services/api', () => {
  const plan = () => ({ id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, program_id: mockEnv.program, exercises: JSON.parse(JSON.stringify(mockEnv.rows)) });
  return { __esModule: true, default: {
    get: async (url: string) => { if (!url.endsWith('/revisions')) await mockEnv.read; return { data: url.endsWith('/revisions') ? { revisions: [] } : plan() }; },
    patch: async (url: string, body: { lock_token: string }) => {
      if (url.endsWith('/autosave') && body.lock_token !== mockTok()) throw Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { code: 'autosave_lock_stale', head_revision_index: mockEnv.head, lock_token: mockTok() }, headers: {} } });
      mockEnv.head += 1;
      return { data: { head_revision_index: mockEnv.head, lock_token: mockTok(), saved_at: '2026-12-25T00:00:00.000Z' } };
    },
    post: async () => ({ data: plan() }),
    put: async (_url: string, body: { rows: unknown[] }) => { mockEnv.puts.push(body.rows); await mockEnv.hold; return { data: [] }; },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined), search: () => { throw new Error('the page asks no server'); } } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => null } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockEnv.autosave; } }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text: Sign } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) => <Sign testID={`sign-${name}`} accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Sign> };
});

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type View = Awaited<ReturnType<typeof render>>;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });

const Stack = createNativeStackNavigator<Record<'Programs' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>>();
const nav = createNavigationContainerRef<Record<'Programs' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>>();
let client: QueryClient;
async function open(planId: 'p1' | 'new' = 'p1', phone: Phone = IPHONE): Promise<View> {
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Programs' }, { name: 'CoachWorkoutBuilder', params: planId === 'new' ? {} : { planId } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Programs">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
            <Stack.Screen name="SupportInbox">{() => <Text>The support inbox</Text>}</Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(500);
  return v;
}
/** The builder with its page to add from open. */
const openIt = async (planId?: 'p1' | 'new', phone?: Phone) => { const v = await open(planId, phone); await openPicker(v); await wait(100); return v; };
const box = (v: View) => v.getByLabelText('Search exercise catalog');
const type = (v: View, text: string) => act(async () => { await fireEvent.changeText(box(v), text); });
const pillsOf = (v: View) => ['picker-muscle', 'picker-equipment'].map((id) => v.getByTestId(id).props.accessibilityLabel);
const foot = (v: View) => { const { accessibilityLabel, accessibilityState } = v.getByTestId('picker-add').props; return [accessibilityLabel, !accessibilityState.disabled]; };
const heads = (v: View) => within(v.getByTestId('picker-list')).getAllByRole('header').map((h) => h.props.children);
const spoken = (v: View) => within(v.getByTestId('picker-list')).queryAllByTestId(/^pick-/).map((r) => r.props.accessibilityLabel as string);
const ticked = (v: View) => v.queryAllByRole('checkbox', { checked: true }).map((r) => r.props.testID);
const recents = (v: View) => v.queryAllByTestId(/^recent-/).map((r) => exerciseById(r.props.testID.slice(7))!.name);
const isOpen = (v: View) => !!v.queryByTestId('exercise-picker');
const choose = async (v: View, pill: 'muscle' | 'equipment', choice: string) => { await press(v.getByTestId(`picker-${pill}`)); await press(v.getByRole('radio', { name: choice })); };
const NEW = '3 \u00d7 8 \u00b7 rest 1:30';
const line = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const signIn = (id: string) => act(async () => { await setUserCache({ id } as CurrentUser); });

const window0 = Dimensions.get('window');
let said: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  await setUserCache({ id: 'coach-1' } as CurrentUser);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockClear().mockImplementation(() => undefined);
  Object.assign(mockEnv, { rows: [rowOf(SQUAT)], name: 'Full body A', program: 'program-1', autosave: true, head: 0, puts: [], hold: undefined, read: undefined });
});
afterEach(async () => {
  await line(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});


const out = (line: string) => process.stdout.write(`LO>> ${line}\n`);
const TYPED: [string, string][] = [
  ['squat', 'Back Squat'], ['rdl', 'Romanian Deadlift'], ['db row', 'Dumbbell Row'], ['bench', 'Barbell Bench Press'], ['incline db press', 'Incline Dumbbell Press'], ['ohp', 'Overhead Press'],
  ['military press', 'Overhead Press'], ['lat pull down', 'Lat Pulldown'], ['pulldowns', 'Lat Pulldown'], ['leg press', 'Leg Press'], ['hip thrusts', 'Hip Thrust'], ['bulgarian split squat', 'Bulgarian Split Squat'], ['bss', 'Bulgarian Split Squat'],
  ['rfess', 'Bulgarian Split Squat'], ['calf raise', 'Standing Calf Raise'], ['leg curl', 'Leg Curl'], ['hamstring curl', 'Leg Curl'], ['leg extensions', 'Leg Extension'], ['quad extension', 'Leg Extension'], ['face pulls', 'Face Pull'], ['skull crushers', 'Skullcrusher'],
  ['tricep pushdown', 'Triceps Pushdown'], ['rope pushdown', 'Triceps Pushdown'], ['hammer curls', 'Dumbbell Hammer Curl'], ['t-bar row', 'T Bar Row'], ['bent over row', 'Barbell Row'], ['cable fly', 'Cable Chest Fly'], ['cable crossover', 'Cable Chest Fly'], ['pec dec', 'Pec Deck'],
  ['ab wheel', 'Ab Wheel Rollout'], ["farmer's carry", 'Farmers Walk'], ['kb swing', 'Kettlebell Swing'], ['treadmill', 'Treadmill Run'], ['run', 'Outdoor Run'], ['1 mile run', 'Easy Run'], ['rower', 'Rowing Machine'], ['row erg', 'Rowing Machine'], ['assault bike', 'Air Bike'],
  ['good mornings', 'Good Morning'], ['glute kickback', 'Cable Glute Kickback'], ['abductor', 'Hip Abduction Machine'], ['nordic curl', 'Nordic Hamstring Curl'], ['goblet', 'Goblet Squat'], ['step ups', 'Box Step Up'], ['pushups', 'Push Up'], ['push-ups', 'Push Up'], ['chinups', 'Chin Up'],
  ['walking lunges', 'Walking Lunge'], ['lunges', 'Forward Lunge'], ['side raise', 'Lateral Raise'], ['shrugs', 'Barbell Shrug'], ['db bench', 'Dumbbell Bench Press'], ['flat bench', 'Barbell Bench Press'], ['deadlifts', 'Deadlift'], ['sldl', 'Stiff Leg Deadlift'], ['single leg rdl', 'Single Leg Romanian Deadlift'],
  ['hyperextension', 'Back Extension'], ['reverse hyper', 'Back Extension'], ['wall sits', 'Wall Sit'], ['landmine row', 'T Bar Row'], ['smith squat', 'Smith Machine Squat'], ['stairmaster', 'Stair Climber'],
];
it('names as people type them, on a page that opened on Legs', async () => {
  const v = await openIt();
  const lost: string[] = [];
  for (const [typed, name] of TYPED) {
    await type(v, typed);
    // The rows of the list itself, not only those that are drawn: the drawn ones first.
    const names = spoken(v).map((w) => w.split(', ')[0]);
    const at = names.indexOf(name);
    if (at < 0) lost.push(typed);
    out(`${typed} | ${name} | ${at < 0 ? 'NOT AMONG THE DRAWN' : at + 1} | ${heads(v).join(' / ')} | ${names.slice(0, 3).join(', ')}`);
  }
  out(`lost: ${lost.join('; ')}`);
});
it('the drawn order is that of pickExercises, the one named exactly apart', async () => {
  const v = await openIt();
  for (const typed of ['press', 'row', 'curl', 'raise', 'band', 'hip', 'run']) {
    await type(v, typed);
    const legs = pickExercises(PICKER_ROWS, typed, 'legs'); const rest = pickExercises(PICKER_ROWS, typed, 'All').filter((r) => r.muscle !== 'legs');
    const want = [...legs, ...rest].map((r) => r.name);
    const got = spoken(v).map((w) => w.split(', ')[0]);
    out(`order ${typed}: ${JSON.stringify(got.filter((n, i) => n !== want.filter((x) => got.includes(x))[i]).slice(0, 4))}`);
  }
});
it('two added on one visit are two rows: one is taken out, the other stays, and the numbers of one are its own', async () => {
  const v = await open();
  await addExercises(v, PULL, RDL, BENCH);
  await openRow(v, 2);
  await press(within(v.getByTestId('builder-exercise')).getByLabelText('Increase sets'));
  expect(rowsOf(v).map((r) => r.numbers.slice(0, 5))).toEqual(['4 \u00d7 5', '3 \u00d7 8', '4 \u00d7 8', '3 \u00d7 8']);
  await press(v.getByText('Remove from this day'));
  expect(rowsOf(v).map((r) => r.name)).toEqual(['Back Squat', 'Pull Up', 'Barbell Bench Press']);
});
it('opened before the workout has been read: what is said, on which muscle it stands, and what is there in the end', async () => {
  let come: () => void = () => undefined;
  mockEnv.read = new Promise<void>((done) => { come = done; });
  const v = await openIt();
  out(`before the read: ${pillsOf(v).join(' / ')} | ${v.queryByText('Add to this workout') ? 'this workout' : 'named'}`);
  await tick(v, PULL);
  await act(async () => { come(); }); await wait(500);
  out(`after the read, page still open: ${pillsOf(v).join(' / ')} | ${v.queryByText('Add to Full body A') ? 'named' : 'this workout'} | ${foot(v)[0]}`);
  await press(v.getByTestId('picker-add'));
  await wait(3_000);
  out(`rows: ${rowsOf(v).map((r) => r.name).join(', ')}`);
  expect(rowsOf(v).map((r) => r.name)).toEqual(['Back Squat', 'Pull Up']);
});
it('without a connection and with a plan that is not read: the words that stand there', async () => {
  mockEnv.read = new Promise<void>(() => undefined);
  const v = await open();
  await line(false);
  out(`offline, unread: ${v.getByTestId('builder-add-line').props.children}`);
});
it('ticks: a pill under Recent and the row of the same exercise are one tick', async () => {
  await AsyncStorage.setItem('prefs:coach.recent_exercises:coach-1', JSON.stringify([RDL]));
  const v = await openIt();
  await press(v.getByTestId(`recent-${RDL}`));
  await type(v, 'romanian deadlift');
  expect(ticked(v).sort()).toEqual([`pick-${RDL}`, `recent-${RDL}`]);
  await press(v.getByTestId(`pick-${RDL}`));
  expect([ticked(v), foot(v)]).toEqual([[], ['Add exercises', false]]);
});
// ─── On the phone ────────────────────────────────────────────────────────────

const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
const wordsOf = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(wordsOf).join(''));
const end = (p: Placed) => p.y + p.height;
const wide = (p: Placed) => p.x + p.width;
describe('on the phone', () => {
  const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };
  /** The page as it is drawn now, laid out; each part that asks for its place is told it, until nothing moves. */
  async function laid(v: View, phone: Phone, fontScale: number) {
    let all: Placed[] = [];
    for (let i = 0; i < 4; i += 1) {
      let page = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, 'exercise-picker-page')) as unknown as Part;
      while (page.props.testID !== 'exercise-picker-page') page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'exercise-picker-page'))!;
      all = onPhone([page], { ...phone, fontScale });
      const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
      const pills = at('picker-recent');
      const tell = (n: unknown, y: number, height: number) => act(async () => { await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: phone.width, height } }, persist: () => undefined }); });
      for (const pill of v.queryAllByTestId(/^recent-/)) await tell((pill.parent as unknown as Node).parent, at(pill.props.testID).y - pills.y, 44);
      if (pills) await tell((v.getByTestId('picker-recent').parent as unknown as Node), 0, end(pills) - all[all.indexOf(at('picker-list')) + 1].y);
      await tell(v.getByTestId('picker-list'), 0, at('picker-list').height);
    }
    return { all, at: (id: string) => all.find((p) => p.part.props.testID === id)! };
  }
  const keyboardUp = async (v: View, phone: Phone, keyboard: number) => {
    await fireEvent(v.getByTestId('exercise-picker-page'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: phone.height } }, persist: () => undefined });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
  };
  const lately = async (...ids: string[]) => { await AsyncStorage.setItem('prefs:coach.recent_exercises:coach-1', JSON.stringify(ids)); };
  /** The names of the rows in sight, whole, where the page has put its list. */
  const inSight = ({ all, at }: Awaited<ReturnType<typeof laid>>, to: jest.SpyInstance) => {
    const list = at('picker-list');
    const content = all[all.indexOf(list) + 1];
    const mine = to.mock.contexts.flatMap((c, i) => ((c as ScrollView).props.testID === 'picker-list' ? [(to.mock.calls[i][0] as { y: number }).y] : []));
    const by = Math.min(mine[mine.length - 1] ?? 0, Math.max(0, content.height - list.height)); // the phone stops at the end of the list
    return all.filter((p) => /^pick-/.test(String(p.part.props.testID)) && p.y - by >= list.y - 0.5 && end(p) - by <= end(list) + 0.5).map((p) => wordsOf((p.part.children![0] as Part).children![0]));
  };


  const PHONES: [string, Phone, number][] = [['320x568', { width: 320, height: 568, top: 20, bottom: 0 }, 216], ['320x693', { width: 320, height: 693, top: 47, bottom: 34 }, 291], ['375x667', SMALL, 260], ['375x812', { width: 375, height: 812, top: 50, bottom: 34 }, 336], ['390x844', IPHONE, 336], ['430x932', { width: 430, height: 932, top: 59, bottom: 34 }, 346]];
  it.each(PHONES.flatMap(([n, p, k]) => [1, 1.3, 2].map((f) => [n, f, p, k] as const)))('iPhone %s at %d', async (name, scale, phone, keyboard) => {
    await size(phone, scale);
    await lately(BENCH, RDL, PULL, SQUAT);
    const v = await openIt('p1', phone);
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    const rest = await laid(v, phone, scale);
    const restNames = inSight(rest, to);
    await keyboardUp(v, phone, keyboard);
    await laid(v, phone, scale);
    await type(v, 'bench press');
    const now = await laid(v, phone, scale);
    const names = inSight(now, to);
    out(`iPhone ${name} x${scale}: at rest top ends ${Math.round(end(rest.at('picker-mast')))}, ${restNames.length} rows; keyboard up: top ends ${Math.round(end(now.at('picker-mast')))}, list ${Math.round(now.at('picker-list').height)} high, ${names.length} rows (${names.slice(0, 2).join(', ')}), button ends ${Math.round(end(now.at('picker-add')))} of ${phone.height - keyboard}`);
  });
  const ANDROIDS: [string, Phone, number][] = [['360x640', { width: 360, height: 640, top: 24, bottom: 48 }, 300], ['360x800', { width: 360, height: 800, top: 24, bottom: 24 }, 320], ['412x915', { width: 412, height: 915, top: 24, bottom: 24 }, 340]];
  it.each(ANDROIDS.flatMap(([n, p, k]) => [1, 1.3, 2].map((f) => [n, f, p, k] as const)))('Android %s at %d', async (name, scale, phone, keyboard) => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Box.prototype, 'measure').mockImplementation((answer) => answer(0, 0, phone.width, phone.height, 0, 0));
    await size(phone, scale);
    await lately(BENCH, RDL, PULL, SQUAT);
    const v = await openIt('p1', phone);
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
    await laid(v, phone, scale);
    await type(v, 'bench press');
    const now = await laid(v, phone, scale);
    const names = inSight(now, to);
    out(`Android ${name} x${scale}: keyboard up: top ends ${Math.round(end(now.at('picker-mast')))}, list ${Math.round(now.at('picker-list').height)} high, ${names.length} rows (${names.slice(0, 2).join(', ')}), button ends ${Math.round(end(now.at('picker-add')))} of ${phone.height - keyboard}`);
    await act(async () => { await fireEvent(v.getByTestId('exercise-picker'), 'requestClose'); });
    expect(isOpen(v)).toBe(false);
  });
  it('the line and the lift under "No Kettlebell exercise matches" with the keyboard up, 375 by 667, Recent of two lines', async () => {
    await size(SMALL, 1);
    await lately(BENCH, RDL, PULL, SQUAT);
    const v = await openIt('p1', SMALL);
    await choose(v, 'equipment', 'Kettlebell');
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    await keyboardUp(v, SMALL, 260);
    await laid(v, SMALL, 1);
    await type(v, 'bench press');
    const { all, at } = await laid(v, SMALL, 1);
    const list = at('picker-list'); const content = all[all.indexOf(list) + 1];
    const mine = to.mock.contexts.flatMap((c, i) => ((c as ScrollView).props.testID === 'picker-list' ? [(to.mock.calls[i][0] as { y: number }).y] : []));
    const by = Math.min(mine[mine.length - 1] ?? 0, Math.max(0, content.height - list.height));
    for (const p of all.filter((q) => q.part.type === 'Text' && /^(No Kettle|All equipment|Not here)/.test(wordsOf(q.part)))) out(`nothing found: "${wordsOf(p.part)}" stands ${Math.round(p.y - by)} to ${Math.round(end(p) - by)}, the list from ${Math.round(list.y)} to ${Math.round(end(list))}`);
  });
});
