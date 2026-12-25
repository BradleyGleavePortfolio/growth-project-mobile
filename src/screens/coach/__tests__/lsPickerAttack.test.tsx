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
describe('LS names', () => {
  it.each(['legs', 'chest', 'cardio'])('what the box of today showed first, on a page that opened on %s', async (muscle) => {
    mockEnv.rows = [rowOf(pickExercises(PICKER_ROWS, '', muscle)[0].id)];
    const v = await openIt();
    const lost: string[] = []; const deep: string[] = []; const twice: string[] = []; const nothing: string[] = [];
    for (const [text, want] of TYPED) {
      await type(v, text);
      const lines = data(v); const rows = lines.flatMap((l) => l.exercise ?? []); const ids = rows.map((r) => r.id);
      const today = pickExercises(PICKER_ROWS, text, 'All');
      if (!today.length) { nothing.push(text); continue; }
      const first8 = today.slice(0, 8);
      first8.filter((r) => !ids.includes(r.id)).forEach((r) => lost.push(`${text}: ${r.name}`));
      if (today.length !== ids.length) lost.push(`${text}: ${today.length} against ${ids.length}`);
      if (new Set(ids).size !== ids.length) twice.push(text);
      const at = ids.indexOf(first8[0].id);
      if (at > 2) deep.push(`"${text}": ${first8[0].name} today 1st, here ${at + 1}th of ${ids.length} (${lines[0].head})`);
      if (want && rows[0].name !== want) deep.push(`"${text}": wanted ${want}, first is ${rows[0].name}, it is ${rows.findIndex((r) => r.name === want) + 1}th`);
    }
    say(muscle, 'NOTHING', nothing); say(muscle, 'LOST', lost); say(muscle, 'TWICE', twice); deep.forEach((d) => say(muscle, 'DEEP', d));
    expect([lost, twice]).toEqual([[], []]);
  });
  it('every name and every other name of the list, on every page: in the list once, and first unless two exercises share it', () => {
    // the page's own rule, read from its source, so that a change of it is seen here
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../../components/coach/workout-builder/ExercisePicker.tsx'), 'utf8') as string;
    const fn = src.slice(src.indexOf('function answersTo'), src.indexOf('/** Whether the keyboard is up.'));
    const js = require('@babel/core').transformSync(`${fn}\nmodule.exports = answersTo;`, { filename: 'x.ts', babelrc: false, configFile: false, presets: [require.resolve('@babel/preset-typescript')] }).code;
    const mod = { exports: null as unknown as (q: string, m: string, e: string) => { exercise?: { id: string; name: string } }[] };
    // eslint-disable-next-line no-new-func
    new Function('module', 'PICKER_ROWS', 'pickExercises', 'exerciseByName', 'ALL', js)(mod, PICKER_ROWS, pickExercises, jest.requireActual('../../../utils/workout/exerciseSearch').exerciseByName, 'All');
    const bad: string[] = []; let n = 0;
    for (const muscle of ['All', 'legs', 'chest', 'back', 'cardio', 'stretching', 'core']) for (const row of PICKER_ROWS) for (const q of [row.name, ...(row.aliases ?? [])]) {
      n += 1;
      const ids = mod.exports(q, muscle, 'All').flatMap((l) => l.exercise?.id ?? []);
      const at = ids.indexOf(row.id);
      if (at < 0 || new Set(ids).size !== ids.length || at > 0) bad.push(`${muscle} "${q}" ${row.name} at ${at + 1} of ${ids.length}, first ${PICKER_ROWS.find((r) => r.id === ids[0])?.name}`);
    }
    say('ALLNAMES', n, 'not first:', bad.length); bad.slice(0, 40).forEach((b) => say('NOTFIRST', b));
    expect(bad.filter((b) => / at 0 of/.test(b))).toEqual([]);
  });
});

describe('LS moments', () => {
  it('the page to add from is opened while the workout is still read: the muscle, the order, nothing twice', async () => {
    let go: () => void = () => undefined;
    mockEnv.getHold = new Promise<void>((done) => { go = done; });
    const v = await open();
    await openPicker(v); await wait(100);
    const before = [pillsOf(v)[0], !!v.queryByText('Add to this workout')];
    await tick(v, PULL); await tick(v, RDL);
    await act(async () => { go(); }); await wait(500);
    const after = [pillsOf(v)[0], !!v.queryByText('Add to Full body A'), foot(v)[0]];
    await press(v.getByTestId('picker-add')); await wait(3_000);
    say('LOADING', before, after, rowsOf(v).map((r) => r.name));
    expect(rowsOf(v).map((r) => r.name)).toEqual(['Back Squat', 'Pull Up', 'Romanian Deadlift']);
  });
  it('added before the workout has come: they stand after what is there', async () => {
    let go: () => void = () => undefined;
    mockEnv.getHold = new Promise<void>((done) => { go = done; });
    const v = await open();
    await addExercises(v, PULL, RDL); await wait(1_000);
    say('EARLY-before', rowsOf(v).map((r) => r.name));
    await act(async () => { go(); }); await wait(3_000);
    expect(rowsOf(v).map((r) => r.name)).toEqual(['Back Squat', 'Pull Up', 'Romanian Deadlift']);
  });
  it('support tapped twice opens it once', async () => {
    const v = await openIt();
    const s = v.getByTestId('picker-support');
    await act(async () => { void fireEvent.press(s); void fireEvent.press(s); });
    await wait(500);
    expect(nav.getRootState().routes.map((r) => r.name)).toEqual(['Programs', 'CoachWorkoutBuilder', 'SupportInbox']);
  });
  it('a row and "Add exercise" in the same moment: one page opens, not two', async () => {
    const v = await open();
    const [a, b] = [v.getByTestId('builder-add'), v.getByTestId('row-0-header')];
    await act(async () => { void fireEvent.press(a); void fireEvent.press(b); });
    await wait(300);
    expect([isOpen(v), !!v.queryByTestId('builder-exercise')].filter(Boolean)).toHaveLength(1);
  });
  it('a new workout, support asked for: Back is the workout as it was, no question on the way', async () => {
    const v = await open('new');
    await addExercises(v, SQUAT);
    await openPicker(v); await tick(v, PULL); await press(v.getByTestId('picker-support')); await wait(500);
    expect(nav.getCurrentRoute()?.name).toBe('SupportInbox');
    await act(async () => { nav.goBack(); }); await wait(500);
    expect([nav.getCurrentRoute()?.name, rowsOf(v).map((r) => r.name)]).toEqual(['CoachWorkoutBuilder', ['Back Squat']]);
  });
  it('the phone cannot read what it keeps: no Recent, the page works', async () => {
    const { getItem } = AsyncStorage;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation((key: string) => (/recent_exercises/.test(key) ? Promise.reject(new Error('broken')) : getItem(key)));
    const v = await openIt();
    expect(recents(v)).toEqual([]);
    await tick(v, PULL); await press(v.getByTestId('picker-add')); await wait(100);
    expect(rowsOf(v)).toHaveLength(2);
  });
  it('nobody known on the phone: nothing is kept under no name', async () => {
    const v = await open();
    await act(async () => { await clearUserCache(); });
    await addExercises(v, PULL); await wait(100);
    expect((await AsyncStorage.getAllKeys()).filter((k) => /recent_exercises/.test(k))).toEqual([]);
  });
  it('without a line, a new workout: what is added there is kept and "Create plan" sends it once', async () => {
    const v = await openIt('new');
    await tick(v, PULL); await tick(v, RDL); await line(false);
    await press(v.getByTestId('picker-add'));
    expect(rowsOf(v).map((r) => r.name)).toEqual(['Pull Up', 'Romanian Deadlift']);
    expect(v.getByTestId('builder-add-line').props.children).toBe('Adding exercises needs a connection.');
    await line(true);
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'x'); });
    await press(v.getByTestId('builder-save')); await wait(500);
    expect(mockEnv.puts).toHaveLength(1);
  });
  it('a tick under a pill that hides it is counted, and is found again by its name or under Recent', async () => {
    const v = await openIt();
    await tick(v, BENCH); await type(v, '');
    await choose(v, 'equipment', 'Kettlebell');
    expect([foot(v)[0], ticked(v)]).toEqual(['Add 1 exercise', []]);
    await choose(v, 'equipment', 'All equipment'); await type(v, 'bench press');
    expect(ticked(v)).toEqual([`pick-${BENCH}`]);
  });
  it('the last exercise was typed over by swap or removed: the page opens on the one that is last now', async () => {
    mockEnv.rows = [rowOf(BENCH), rowOf(SQUAT, 1)];
    const v = await open();
    await openRow(v, 1); await press(v.getByText('Remove from this day'));
    await openPicker(v);
    expect(pillsOf(v)[0]).toBe('Muscle: Chest');
  });
  it.each(['ex_123', '0001', '', 'seed:gone-999', 'Barbell-Back-Squat'])('the last exercise is "%s": it opens and adds', async (id) => {
    mockEnv.rows = [rowOf(id)];
    const v = await openIt();
    say('LASTID', id, pillsOf(v)[0]);
    await tick(v, PULL); await press(v.getByTestId('picker-add'));
    expect(rowsOf(v)).toHaveLength(2);
  });
  it.each(['(', '[a-z', '\\', '%', '"squat"', 'squat.', ' squat ', 'SQUAT', 'sq\u00fcat', '\u06f1\u06f2', 'a'.repeat(100), '\u00bd', '\u200bsquat', 'squat\u00a0', 'barbell\u00a0squat'])('typed "%s": it answers or says so', async (text) => {
    const v = await openIt();
    await type(v, text);
    const rows = data(v).flatMap((l) => l.exercise ?? []);
    say('ODD', JSON.stringify(text.slice(0, 20)), rows.length, rows[0]?.name ?? v.queryByText(/^No /)?.props.children ?? 'NEITHER');
    expect(rows.length > 0 || !!v.queryByText(/^No /)).toBe(true);
  });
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
  const PHONES: [string, Phone, number, number][] = [
    ['390 by 844', IPHONE, 336, 1], ['390 by 844', IPHONE, 336, 1.3], ['375 by 667', SMALL, 260, 1], ['375 by 667', SMALL, 260, 1.3], ['360 by 640', { width: 360, height: 640, top: 24, bottom: 0 }, 260, 1], ['360 by 640', { width: 360, height: 640, top: 24, bottom: 0 }, 260, 1.3],
    ['320 by 568', { width: 320, height: 568, top: 20, bottom: 0 }, 253, 1], ['320 by 568', { width: 320, height: 568, top: 20, bottom: 0 }, 253, 1.3], ['430 by 932', { width: 430, height: 932, top: 59, bottom: 34 }, 346, 1], ['390 by 844', IPHONE, 336, 2],
  ];
  it.each(PHONES)('LS in sight, %s keyboard, text', async (what, phone, keyboard, scale) => {
    await size(phone, scale);
    await lately(BENCH, RDL, PULL, SQUAT);
    for (const [text, muscle] of [['bench press', 'legs'], ['shoulder press', 'legs']] as const) {
      const v = await openIt('p1', phone);
      const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
      const rest = await laid(v, phone, scale);
      const free = rest.at('picker-list').height;
      await keyboardUp(v, phone, keyboard);
      await laid(v, phone, scale);
      await type(v, text);
      const now = await laid(v, phone, scale);
      say('SIGHT', what, `x${scale}`, text, muscle, 'mast', Math.round(end(now.at('picker-mast'))), 'list at rest', Math.round(free), 'list with keyboard', Math.round(now.at('picker-list').height), 'foot ends', Math.round(end(now.at('picker-foot'))), 'of', phone.height - keyboard, inSight(now, to));
      await v.unmount(); to.mockRestore();
    }
  });
  it.each([[320, 1], [320, 1.3], [320, 2], [390, 1], [390, 2]] as const)('LS a name of 120 letters, %d wide, text times %d', async (width, scale) => {
    const phone = { ...IPHONE, width };
    mockEnv.name = 'Upper body strength and conditioning with long rests, week three of the autumn block for beginners who train at home';
    await size(phone, scale);
    await lately('seed:gone', ...PICKER_ROWS.slice().sort((a, b) => b.name.length - a.name.length).slice(0, 3).map((r) => r.id));
    const v = await openIt('p1', phone);
    const { all, at } = await laid(v, phone, scale);
    const out = all.filter((p) => p.width > 0 && (p.x < -0.5 || wide(p) > width + 0.5)).map((p) => p.part.props.testID ?? wordsOf(p.part).slice(0, 30));
    say('LONG', width, `x${scale}`, 'mast', Math.round(end(at('picker-mast'))), 'list', Math.round(at('picker-list').height), 'foot', Math.round(end(at('picker-foot'))), recents(v), 'out of the page', out);
    expect(out).toEqual([]);
  });
});
