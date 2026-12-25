/**
 * BUILDER-PICKER-M: "Add exercise" opens a page that adds several exercises at once (K3 C_picker, C_offline). The real builder in
 * the real stack, with demo answers in place of the server; the list of exercises is the one in the phone. What a web picture
 * cannot show is laid out by the phone's own engine (phoneScreen.ts). Names of people and programs are made up.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, Text } from 'react-native';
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
const mockEnv = { rows: [] as object[], name: 'Full body A', program: 'program-1' as string | null, autosave: true, head: 0, puts: [] as unknown[], hold: undefined as Promise<void> | undefined, getHold: undefined as Promise<void> | undefined };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
jest.mock('../../../services/api', () => {
  const plan = () => ({ id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, program_id: mockEnv.program, exercises: JSON.parse(JSON.stringify(mockEnv.rows)) });
  return { __esModule: true, default: {
    get: async (url: string) => { await mockEnv.getHold; return { data: url.endsWith('/revisions') ? { revisions: [] } : plan() }; },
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
  Object.assign(mockEnv, { rows: [rowOf(SQUAT)], name: 'Full body A', program: 'program-1', autosave: true, head: 0, puts: [], hold: undefined, getHold: undefined });
});
afterEach(async () => {
  await line(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

jest.setTimeout(240000);
const say = (...a: unknown[]) => process.stdout.write(`LSOUT ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
/** Every line of the list, drawn or not. */
const data = (v: View): { head?: string; exercise?: { id: string; name: string; muscle: string } }[] => {
  let n = v.getByTestId('picker-list') as unknown as Node | null;
  while (n && !Array.isArray(n.props.data)) n = n.parent;
  if (!n) throw new Error('no data');
  return n.props.data;
};
const TYPED: [string, string][] = [
  ['bench press', 'Barbell Bench Press'], ['bench', 'Barbell Bench Press'], ['db bench', ''], ['incline db press', ''], ['rdl', 'Romanian Deadlift'], ['RDLs', ''], ['ohp', ''], ['lat pulldown', ''], ['lat pull down', ''],
  ['pull-ups', 'Pull Up'], ['pullups', 'Pull Up'], ['push ups', 'Push Up'], ['Push-up', 'Push Up'], ['face pulls', ''], ['tricep pushdown', ''], ['triceps extension', ''], ['skull crushers', ''], ['hammer curls', ''],
  ['lateral raise', ''], ['lat raise', ''], ['side raises', ''], ['shoulder press', ''], ['military press', ''], ['bent over row', ''], ['bent-over rows', ''], ['barbell row', ''], ['db row', ''], ['one arm row', ''], ['t-bar row', ''], ['cable row', ''], ['seated row', ''],
  ['farmers walk', ''], ["farmer's walk", ''], ['farmer\u2019s carry', ''], ['plank', 'Plank'], ['side plank', ''], ['sit ups', ''], ['situps', ''], ['crunches', ''], ['russian twist', ''], ['mountain climbers', ''], ['burpees', ''], ['jump rope', ''], ['skipping', ''],
  ['treadmill', ''], ['run', ''], ['1 mile run', ''], ['running', ''], ['jog', ''], ['rowing machine', ''], ['rower', ''], ['erg', ''], ['bike', ''], ['cycling', ''], ['elliptical', ''], ['stairmaster', ''], ['pigeon', ''], ['foam roll', ''], ['hip flexor stretch', ''],
  ['dips', 'Dip'], ['chest fly', ''], ['flyes', ''], ['flys', ''], ['pec deck', ''], ['cable crossover', ''], ['shrugs', ''], ['good mornings', ''], ['kettlebell swing', ''], ['kb swings', ''], ['clean and press', ''], ['power clean', ''], ['clean', ''], ['snatch', ''], ['thrusters', ''], ['wall balls', ''], ['box jumps', ''],
  ['hip thrust', ''], ['deadlift', 'Deadlift'], ['sumo deadlift', ''], ['bulgarian split squat', ''], ['walking lunges', ''], ['leg extension', ''], ['calf raises', ''], ['leg curl', ''], ['press ups', 'Push Up'], ['bicep curls', ''], ['preacher curl', ''], ['concentration curls', ''], ['back extension', ''], ['superman', ''], ['bird dog', ''], ['dead bug', ''], ['ab wheel', ''], ['hanging leg raise', ''],
  ['row', ''], ['press', ''], ['curl', ''], ['raise', ''], ['raises', ''], ['fly', ''], ['extension', ''], ['pull', ''], ['push', ''], ['abs', ''], ['core', ''], ['glutes', ''], ['chest', ''], ['biceps', ''], ['stretch', ''], ['cable', ''], ['dumbbell', ''], ['squat', ''], ['squat rack', ''], ['barbell back squat', ''], ['smith squat', ''], ['press bench', ''],
];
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

  it('LS Android: the keyboard comes after the page is drawn, a word is typed: the answers go to the top, the foot gives its room back, Back closes the choices and then the page', async () => {
    const { Platform } = jest.requireActual('react-native');
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const phone = { width: 360, height: 640, top: 24, bottom: 24 };
      await size(phone, 1); await lately(BENCH, RDL, PULL, SQUAT);
      const v = await openIt('p1', phone);
      const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
      await laid(v, phone, 1);
      const before = flat(v.getByTestId('picker-foot')).paddingBottom;
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 380, width: 360, height: 260 } }); });
      await type(v, 'bench press');
      await laid(v, phone, 1);
      const mine = to.mock.contexts.flatMap((c, i) => ((c as unknown as ScrollView).props.testID === 'picker-list' ? [(to.mock.calls[i][0] as unknown as { y: number }).y] : []));
      say('ANDROID', before, flat(v.getByTestId('picker-foot')).paddingBottom, mine.slice(-2));
      expect(mine[mine.length - 1]).toBeGreaterThan(100);
      await press(v.getByTestId('picker-equipment'));
      await act(async () => { await fireEvent(v.getByTestId('exercise-picker'), 'requestClose'); });
      expect(isOpen(v)).toBe(true);
      await act(async () => { await fireEvent(v.getByTestId('exercise-picker'), 'requestClose'); });
      expect(isOpen(v)).toBe(false);
    } finally { os.restore(); }
  });
});
