/**
 * BUILDER-TOP-2-M: the foot of the workout builder (K3 C_day, C_offline): "Add exercise", always in sight, the one filled button.
 * A saved workout saves by itself, and a new one is made by its first exercise. The real page in the real stack under React
 * Native's own Modal, as an iPhone has it (phoneWindows.tsx); a small server that makes one workout for one key, as ours does.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { freshPhone, phone as mockPhone } from '../../../testSupport/phoneWindows';
import { lightTokens } from '../../../theme/tokens';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
const { openRow, rowsOf, tick, typeOn } = builderRows({ act, fireEvent, within });
const [SQUAT, BENCH, PULL] = ['seed:legs-001', 'seed:push-001', 'seed:pull-001'];

type Row = Record<string, unknown> & { id: string; exercise_external_id: string; sets: number };
interface Plan { id: string; name: string; type: string; duration_estimate_minutes: number | null; day_note: null; program_id: string | null; week_index: number | null; day_index: number | null; exercises: Row[] }
/** `answers`, one for each write of a new workout: 'drop' never reaches the server, 'lost' does and its answer does not come back. `takes` and `reads`: how long a write and a read take. */
const mockWorld = { plans: {} as Record<string, Plan>, heads: {} as Record<string, number>, keys: {} as Record<string, string>, wire: [] as { what: string; key?: string; body?: unknown }[], answers: [] as (string | number)[], takes: 0, reads: 0, autosave: true, ids: 0, applied: undefined as undefined | ((ref: object, count: number) => Promise<void>) };
const mockTok = (id: string) => (0xabc000 + (mockWorld.heads[id] ?? 0)).toString(16).padStart(16, '0');
const mockRow = (row: object, i: number): Row => ({ unit: 'reps', weight_lbs: null, superset_group_id: null, notes: null, rest_seconds: null, ...row, order: i + 1, id: `${String((mockWorld.ids += 1)).padStart(8, '0')}-0000-4000-8000-000000000000` } as unknown as Row);
jest.mock('../../../services/api', () => {
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  const idOf = (url: string) => /workout-plans\/([^/]+)/.exec(url)?.[1] ?? '';
  const written = async <T,>(land: () => T): Promise<{ data: T }> => {
    const how = mockWorld.answers.shift();
    if (mockWorld.takes) await new Promise((done) => { setTimeout(done, mockWorld.takes); });
    if (how === 'drop') return fail(0);
    if (typeof how === 'number') return fail(how);
    const data = copy(land());
    return how === 'lost' ? fail(0) : { data };
  };
  return { __esModule: true, default: {
    get: async (url: string) => {
      if (/coach\/programs/.test(url)) return { data: { id: 'prog', name: 'Strength foundations', weeks: 6, can_edit: true, days: [{ week_index: 2, day_index: 1, plan_id: 'p2', name: 'Full body A', exercise_count: 2 }] } };
      mockWorld.wire.push({ what: `GET ${idOf(url)}` });
      if (mockWorld.reads) await new Promise((done) => { setTimeout(done, mockWorld.reads); });
      const plan = mockWorld.plans[idOf(url)];
      return plan ? { data: copy(plan) } : fail(404);
    },
    post: async (url: string, body: { name: string }, how?: { headers: Record<string, string> }) => {
      const key = how?.headers['Idempotency-Key'] ?? '';
      mockWorld.wire.push({ what: `POST ${url}`, key, body: copy(body) });
      return written(() => {
        const id = (mockWorld.keys[key] ??= `made${Object.keys(mockWorld.keys).length + 1}`);
        return (mockWorld.plans[id] ??= { day_note: null, program_id: null, week_index: null, day_index: null, duration_estimate_minutes: null, type: 'strength', exercises: [], ...body, id });
      });
    },
    put: async (url: string, body: { rows: object[] }) => {
      mockWorld.wire.push({ what: `PUT ${idOf(url)}`, body: copy(body) });
      return written(() => (mockWorld.plans[idOf(url)].exercises = body.rows.map(mockRow)));
    },
    patch: async (url: string, body: { lock_token: string; ops: { op: string; meta?: object; row_id?: string; payload?: Row }[] }) => {
      const plan = mockWorld.plans[idOf(url)];
      mockWorld.wire.push({ what: `PATCH ${plan.id}${url.endsWith('/autosave') ? ' by itself' : ''}`, body: copy(body.ops ?? body) });
      if (!url.endsWith('/autosave')) return written(() => Object.assign(plan, body));
      if (body.lock_token !== mockTok(plan.id)) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.heads[plan.id] ?? 0, lock_token: mockTok(plan.id) });
      for (const { op, meta, row_id, payload } of body.ops) {
        if (op === 'plan_meta') Object.assign(plan, meta);
        const at = plan.exercises.findIndex((r) => r.id === row_id);
        if (op === 'upsert_exercise' && payload) { if (at >= 0) Object.assign(plan.exercises[at], payload); else plan.exercises.push(mockRow(payload, plan.exercises.length)); }
      }
      mockWorld.heads[plan.id] = (mockWorld.heads[plan.id] ?? 0) + 1;
      return { data: { head_revision_index: mockWorld.heads[plan.id], lock_token: mockTok(plan.id), saved_at: '2026-12-26T00:00:00.000Z' } };
    },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, label: '', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../components/coach/ai-builder/useAiBuilder', () => {
  const real = jest.requireActual('../../../components/coach/ai-builder/useAiBuilder');
  return { ...real, useAiBuilder: (args: { onApplied: typeof mockWorld.applied }) => { mockWorld.applied = args.onApplied; return real.useAiBuilder(args); } };
});
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockWorld.autosave; } }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text: Sign } = jest.requireActual('react-native');
  return { Ionicons: ({ size, color }: { size: number; color: string }) => <Sign accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Sign> };
});

type Node = { type: string; props: Record<string, any>; children: (Node | string)[] };
type Drawn = Awaited<ReturnType<typeof render>>;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
const wordsOf = (part: unknown): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : ((part as Node).children ?? []).map(wordsOf).join(''));

type Pages = Record<'List' | 'CoachWorkoutBuilder', object | undefined>;
const Stack = createNativeStackNavigator<Pages>();
const nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
async function open(params: object = {}, phone: Phone = IPHONE): Promise<Drawn> {
  client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'List' }, { name: 'CoachWorkoutBuilder', params }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="List">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(600);
  return v;
}
const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };
const online = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const type = (v: Drawn, label: string, text: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(label), text); });
const foot = (v: Drawn) => within(v.getByTestId('builder-foot'));
const page = (v: Drawn) => within(v.getByTestId('builder-page'));
const params = () => nav.getCurrentRoute()?.params as { planId?: string; y?: number } | undefined;
const pages = () => nav.getRootState().routes.map((r) => r.name);
const saveLine = (v: Drawn) => wordsOf(v.getByTestId('mwb-autosave-pill'));
const sent = (what: RegExp) => mockWorld.wire.filter((one) => what.test(one.what));
/** The page that adds: opened, each ticked, and the tap at its foot. */
const pick = async (v: Drawn, ...ids: string[]) => { await press(v.getByTestId('builder-add')); await wait(100); for (const id of ids) await tick(v, id); };
const add = async (v: Drawn, ...ids: string[]) => { await pick(v, ...ids); await press(v.getByTestId('picker-add')); };
const minutes = async (v: Drawn, text: string) => {
  await press(v.getByLabelText('Workout actions')); await wait(100);
  await press(v.getByTestId('menu-minutes')); await type(v, 'Estimated duration in minutes', text);
  await press(v.getByRole('radio', { name: 'Mobility' })); await press(v.getByTestId('menu-done')); await wait(800);
};
/** What is filled in the dark green of a main button, in the part with this name. */
/** The filled buttons in it. */
const filled = (v: Drawn, id: string) => {
  const found: string[] = [];
  const look = (n: Node | string) => { if (typeof n === 'string') return; if (n.props.accessibilityRole === 'button' && flat(n).backgroundColor === lightTokens.accent) found.push(String(n.props.testID)); (n.children ?? []).forEach(look); };
  look(v.getByTestId(id) as unknown as Node);
  return found;
};

const window0 = Dimensions.get('window');
let told: jest.SpyInstance;
beforeEach(async () => {
  freshPhone();
  await AsyncStorage.clear();
  for (const how of ['warn', 'error'] as const) jest.spyOn(console, how).mockImplementation(() => undefined);
  told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  Object.assign(mockWorld, { heads: {}, keys: {}, wire: [], answers: [], takes: 0, reads: 0, autosave: true, ids: 0 });
  const two = () => [SQUAT, BENCH].map((id, i) => mockRow({ exercise_external_id: id, sets: 4, reps_or_duration_seconds: 5 }, i));
  const plan = (id: string, name: string, more: object = {}): Plan => ({ id, name, type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: null, week_index: null, day_index: null, exercises: two(), ...more });
  mockWorld.plans = { p2: plan('p2', 'Full body A', { program_id: 'prog', week_index: 2, day_index: 1 }), p6: plan('p6', 'Travel day') };
});
afterEach(async () => { await online(true); authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks(); });

// ─── Seat LO ────────────────────────────────────────────────────────────────
const say = (line: string) => process.stdout.write(`LOSAYS ${line}\n`);
describe('LO: a new workout that is left while its first save runs', () => {
  it.each([['the workout itself', ['drop']], ['its exercises', ['ok', 'drop']], ['the server is down', [500]]])('the save fails after Back, %s: what was typed is not gone', async (_what, answers) => {
    const v = await open();
    await type(v, 'Plan name', 'Push day A');
    await minutes(v, '45');
    Object.assign(mockWorld, { takes: 3_000, answers: [...answers] });
    await add(v, SQUAT, BENCH, PULL); await wait(1_000);
    const word = saveLine(v);
    await press(v.getByLabelText('Back')); await wait(600);
    const asks = told.mock.calls.map(([title]) => title);
    await wait(20_000);
    const onServer = Object.values(mockWorld.plans).filter((p) => p.id.startsWith('made')).map((p) => [p.name, p.exercises.length]);
    say(`left while saving|${answers.join()}|${word}|asked before leaving: ${asks.join() || 'nothing'}|then told: ${told.mock.calls.map((c) => [c[0], c[1], (c[2] ?? []).map((b: { text: string }) => b.text)]).join(' / ')}|pages ${pages()}|server ${JSON.stringify(onServer)}`);
    const kept = asks.includes('Leave without saving?') || pages().includes('CoachWorkoutBuilder') || onServer.some(([, n]) => n === 3) || told.mock.calls.some((c) => (c[2] ?? []).some((b: { text: string }) => /again/i.test(b.text)));
    expect(kept).toBe(true);
  });
});
describe('LO: Ask AI after a first save that failed', () => {
  it('Ask AI fails too: there is still a button that saves the exercises on the page', async () => {
    const v = await open();
    mockWorld.answers = ['drop', 'drop'];
    await add(v, SQUAT, BENCH); await wait(1_000);
    expect(!!v.queryByLabelText('Try again')).toBe(true);
    await press(v.getByLabelText('Workout actions')); await wait(100);
    await press(v.getByTestId('menu-ai')); await wait(3_000);
    const line = saveLine(v);
    const saves = [v.queryByLabelText('Try again'), v.queryByTestId('builder-save')].filter(Boolean).length;
    say(`ask ai fails|${line}|${wordsOf(v.queryByTestId('ai-save-error') ?? '')}|buttons that save: ${saves}|rows ${rowsOf(v).length}`);
    expect([line, rowsOf(v).length, saves]).toEqual(['Not saved yet', 2, 1]);
  });
});
describe('on the phone', () => {
  const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
  const [end, wide] = [(p: Placed) => p.y + p.height, (p: Placed) => p.x + p.width];
  const has = (box: Part, one: Part): boolean => (box.children ?? []).some((c) => typeof c !== 'string' && (c === one || has(c, one)));
  /** The room of the page: the window without the tab bar (CoachNavigator: 60 and what the phone keeps free). */
  const roomOf = (phone: Phone) => phone.height - 60 - phone.bottom;
  const laid = (v: Drawn, phone: Phone, fontScale: number) => {
    let whole = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, 'builder-screen')) as unknown as Part;
    while (whole.props.testID !== 'builder-screen') whole = whole.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-screen'))!;
    const all = onPhone([whole], { width: phone.width, height: roomOf(phone), fontScale });
    return { all, at: (one: string) => all.find((p) => p.part.props.testID === one)!, inside: (one: string) => all.filter((p) => has(all.find((box) => box.part.props.testID === one)!.part, p.part)) };
  };
  const SIZES = [IPHONE, SMALL, { width: 360, height: 640, top: 24, bottom: 0 }, { width: 320, height: 568, top: 20, bottom: 0 }].flatMap((phone) => [1, 1.3, 2].map((fontScale) => [phone, fontScale] as const));
  /** The black band over every page: its words grow up to 1.3 (OfflineBanner). */
  const band = (phone: Phone) => { const each = 13 * 0.53 * 1.3; const lines = Math.ceil(("You're offline. Workout edits are saved on this phone and sent when you reconnect.".length * each) / (phone.width - 48 - 18)); return 18 + lines * 18 * 1.3; };
  const PHONES: Phone[] = [IPHONE, SMALL, { width: 360, height: 640, top: 24, bottom: 0 }, { width: 320, height: 568, top: 20, bottom: 0 }];
  it.each(PHONES.flatMap((phone) => [1, 1.3, 2, 2.35, 3.1].map((fontScale) => [phone, fontScale] as const)))('LO %j, text times %d, without a connection: a row of the list has room over the foot', async (phone, fontScale) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p2' }, phone);
    const room = (line: boolean) => { const { at } = laid(v, phone, fontScale); return [Math.round(at('builder-page').height), Math.round(at('builder-foot').height), line ? 0 : Math.round(band(phone))]; };
    const on = room(true); await online(false); const off = room(false);
    say(`room|${phone.width}x${phone.height}|x${fontScale}|online list ${on[0]} foot ${on[1]}|offline list ${off[0]} foot ${off[1]} less the band ${off[2]} = ${off[0] - off[2]}`);
    expect(off[0] - off[2] >= 60).toBe(true);
  });
  it.each([[SMALL, 260, 1.3], [SMALL, 260, 2], [IPHONE, 336, 2], [IPHONE, 336, 3.1], [{ width: 320, height: 568, top: 20, bottom: 0 }, 253, 1], [{ width: 320, height: 568, top: 20, bottom: 0 }, 253, 1.3]])('LO %j with a keyboard of %d, text times %d: the name in use stands over the foot, with a line and without', async (phone, keyboard, fontScale) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p2' }, phone);
    await act(async () => { await fireEvent(v.getByTestId('builder-screen'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: roomOf(phone) } }, persist: () => undefined }); });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
    const out = [true, false].map((line) => line);
    const seen: [number, number][] = [];
    for (const line of out) {
      await online(line);
      const { all, at } = laid(v, phone, fontScale);
      const name = all.find((p) => p.part.props.accessibilityLabel === 'Plan name')!;
      seen.push([Math.round(at('builder-foot').y - end(name)), Math.round(at('builder-foot').y - name.y)]);
    }
    say(`keyboard|${phone.width}x${phone.height}|x${fontScale}|under the name online ${seen[0][0]} offline ${seen[1][0]} (band ${Math.round(band(phone))}); from its top ${seen[0][1]} / ${seen[1][1]}`);
    expect(seen[0][1] >= 44).toBe(true);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
  });
  it('LO: what a screen reader hears of the foot, in its order', async () => {
    const v = await open({ planId: 'p2' });
    await online(false);
    const said: string[] = [];
    const walk = (n: Node | string) => { if (typeof n === 'string') return; const p = n.props; if (p.accessibilityLabel || (n.type === 'Text' && p.accessible !== false)) { said.push(`${p.accessibilityLabel ?? wordsOf(n)}${p.accessibilityRole ? ` (${p.accessibilityRole}${p.accessibilityState?.disabled ? ', dimmed' : ''})` : ''}`); return; } (n.children ?? []).forEach(walk); };
    walk(v.getByTestId('builder-foot') as unknown as Node);
    say(`spoken|${said.join(' > ')}`);
    expect(said).toHaveLength(2);
  });
});
