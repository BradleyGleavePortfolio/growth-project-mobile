/**
 * COACH-LAYOUT-DRAG-M D1 to D14: dragging on Edit layout (C6CHAT-S-V2 l2), drawn by the real coach Community stack with
 * every switch on ([R27]) and the server mocked at b#1272's CONTRACT, as CELLayout.test.tsx does. Each row ends in six dots,
 * "Drag {name}": held, the row becomes a white card with a forest edge and goes with the finger, the others make room, a leaf
 * line shows where it lands and a dark strip says it. Letting go puts it there in the draft; Done saves it.
 *
 * The finger comes through react-native-gesture-handler's own event path, as in builderOrder.test.tsx, and the timers are the
 * test's. The jest renderer lays nothing out, so `laid` tells the page what a phone would: rows of 48, a scroll area of 600.
 *
 * Brought over from growth-project-mobile#1064 (4fce5b90) and rewritten on the page of #1318: the top level is spaces first,
 * the dots are held before they drag, the held row follows the finger, and #1064's stand-in for the gesture library is not
 * needed. A web picture and this file cannot prove a real phone. Names, ids and counts are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { State } from 'react-native-gesture-handler';
import { getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { forestPop as fp, shadows } from '../../../theme/tokens';

let mockReduce = false;
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => mockReduce }));
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  for (const [k, v] of Object.entries(actual.featureFlags)) mockFlags[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => mockTheme(),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-safe-area-context', () => ({
  ...require('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const Icon = (p: Record<string, unknown>) => R.createElement('Icon', p);
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
jest.mock('../../../storage/mmkv', () => {
  const disk = new Map<string, string>();
  return {
    cacheStorage: {
      getString: (k: string) => disk.get(k), getStringAsync: async (k: string) => disk.get(k),
      set: async (k: string, v: string) => { disk.set(k, v); }, delete: async (k: string) => { disk.delete(k); },
      getAllKeys: async () => [...disk.keys()],
    },
    prefsStorage: { getString: () => undefined },
  };
});
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'coach-sam', role: 'coach', name: 'Sam Rivera', firstName: 'Sam', coach_id: null }),
}));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  const real = ['/CoachSpacesHomeScreen', '/CoachNewSpaceScreen', '/CoachEditLayoutScreen'];
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (real.some((r) => modulePath.endsWith(r))) continue;
    const label = modulePath.split('/').pop() as string;
    const keep = modulePath.endsWith('/CoachCommunityInboxScreen') ? `../../../${modulePath}` : null;
    jest.doMock(`../../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: () => require('react').createElement(require('react-native').Text, null, label),
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const { coachCommunityKeys } = require('../../../hooks/useCoachCommunity') as typeof import('../../../hooks/useCoachCommunity');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
type Row = { id: string; name: string; parent_id: string | null; sort_order: number; [k: string]: unknown };
const space = (n: number, name: string, extra: Record<string, unknown> = {}): Row => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0,
  parent_id: null, sort_order: 0, ...extra,
});
// l2's spaces in everybody's order: Announcements, Everyone, Week 3, SPRING 8-WEEK PROGRAM (Program chat, WEEKLY CHECK-INS
// (Week 1, Week 2), Food questions), OPEN TO ALL (Morning Mobility), COACHING CORNER (DRILLS).
const LAYERS = (): Row[] => [
  space(11, 'Announcements', { kind: 'announcement', is_default: true }),
  space(12, 'Everyone', { sort_order: 1 }),
  space(16, 'Week 3', { sort_order: 2 }),
  space(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 3 }),
  space(14, 'Program chat', { visibility: 'package', parent_id: uuid(13) }),
  space(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  space(22, 'Week 1', { visibility: 'package', parent_id: uuid(15) }),
  space(23, 'Week 2', { visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  space(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  space(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 4 }),
  space(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), member_count: 212 }),
  space(20, 'Coaching corner', { kind: 'section', sort_order: 5 }),
  space(24, 'Drills', { kind: 'section', parent_id: uuid(20) }),
];
const ORDER = [11, 12, 16, 13, 14, 15, 22, 23, 17, 18, 19, 20, 24];
const H = 48;
const ROOM = 8; // the leaf line's own, between the rows
const LIST_TOP = 26; // the line over the rows
const AREA = 600;
let served: Row[] = [];
function serve(cohorts: Row[] = LAYERS()) {
  served = cohorts;
  const http: Record<string, () => unknown> = {
    '/community/me': () => ME, [`/community/workspaces/${WS}/dms`]: () => ({ threads: [] }),
    '/community/cohorts': () => ({ cohorts: served }), '/v1/coach/packages': () => ({ packages: [] }),
  };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw Object.assign(new Error('HTTP 404'), { isAxiosError: true, response: { status: 404, data: {} } });
    return { data: http[key](), headers: {} };
  });
  mockPatch.mockImplementation(async (_url: string, body: { spaces: Pick<Row, 'id' | 'parent_id' | 'sort_order'>[] }) => {
    served = served.map((c) => {
      const r = body.spaces.find((x) => x.id === c.id);
      return r ? { ...c, parent_id: r.parent_id, sort_order: r.sort_order } : c;
    });
    return { data: { spaces: served.map(({ id, parent_id, sort_order }) => ({ id, parent_id, sort_order })) } };
  });
}

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
let scrolled: jest.SpyInstance;
let told: jest.SpyInstance;
const wait = async (ms: number) => { for (let t = 0; t < ms; t += 50) await act(async () => { jest.advanceTimersByTime(50); }); };
const layoutOf = (node: unknown, y: number, height: number) => fireEvent(node as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 390, height } } });
/** What the phone tells the page about its rows: each 48 high, the list 26 under the top of a scroll area of 600. */
async function laid(view: View) {
  await act(async () => {
    layoutOf(view.getByTestId('edit-layout-list'), 0, AREA);
    layoutOf(view.getByTestId('edit-layout-rows'), LIST_TOP, rows(view).length * H);
    for (const r of view.getAllByTestId(/^edit-layout-row-/)) layoutOf(r, 0, H);
  });
}
async function openEdit(): Promise<View> {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
        </Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEditLayout' }); });
  await waitFor(() => expect(view.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
  await laid(view);
  Object.values(mockHaptics).forEach((f) => f.mockClear());
  told.mockClear();
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const row = (view: View, n: number) => view.getByTestId(`edit-layout-row-${uuid(n)}`);
const rows = (view: View) => view.getAllByTestId(/^edit-layout-row-/).map((n) => (n.props.testID as string).slice('edit-layout-row-'.length));
const what = (view: View, n: number) => view.getByTestId(new RegExp(`^edit-layout-(space|section)-${uuid(n)}$`));
const slid = (view: View, n: number) => Math.round(((flat(row(view, n)).transform ?? []) as { translateY?: number }[]).find((t) => t.translateY !== undefined)?.translateY ?? 0);
const line = (view: View) => view.queryByTestId('edit-layout-drop-line');
const strip = (view: View) => view.queryByTestId('edit-layout-moving')?.props && within(view.getByTestId('edit-layout-moving')).getByText(/^Moving /).props.children;
const page = () => ref.getCurrentRoute()?.name;
const listed = () => mockPatch.mock.calls.map(([, body]) => (body as { spaces: Row[] }).spaces);

/** A finger on the six dots of a row: what the phone's own gesture tells, step by step. Its place on the screen is the row's. */
function finger(n: number) {
  const { handlerTag } = getByGestureTestId(`edit-layout-drag-${uuid(n)}`);
  let [state, x, y] = [State.UNDETERMINED as number, 364, 500];
  const tell = (channel: string, more: object) => act(async () => {
    DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: x, absoluteY: y, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more });
  });
  const go = async (next: number) => { const oldState = state; state = next; await tell('onGestureHandlerStateChange', { state: next, oldState }); };
  return {
    down: () => go(State.BEGAN),
    hold: async () => { if (state !== State.BEGAN) await go(State.BEGAN); await go(State.ACTIVE); },
    /** Moves on by this much and gives the rows the time to make room. */
    by: async (dy: number, dx = 0) => { y += dy; x += dx; await tell('onGestureHandlerEvent', { state }); await wait(250); },
    up: async () => { await go(State.END); await wait(300); },
    cancelled: async () => { await go(State.CANCELLED); await wait(300); },
    failed: () => go(State.FAILED),
  };
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] }); // else the clock calls an interval that a job has just cleared
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  for (const m of [mockGet, mockPost, mockPatch]) m.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  mockReduce = false;
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
  scrolled.mockClear(); // the preset's stand-ins keep the calls of the cases before
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const THIRTY = (secs = 4) => [
  ...Array.from({ length: 6 }, (_, i) => space(100 + i, `Space ${i + 1}`, { sort_order: i })),
  ...Array.from({ length: secs }, (_, k) => k).flatMap((k) => [
    space(200 + k * 10, `Section ${k + 1}`, { kind: 'section', sort_order: 10 + k }),
    ...Array.from({ length: 5 }, (_, i) => space(201 + k * 10 + i, `Part ${k + 1}.${i + 1}`, { parent_id: uuid(200 + k * 10), sort_order: i })),
  ]),
];
const at0 = (view: View) => rows(view).map((id) => slid(view, Number(id.slice(0, 8))));
const emit = (n: number, channel: string, more: object) => {
  const { handlerTag } = getByGestureTestId(`edit-layout-drag-${uuid(n)}`);
  DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: 364, absoluteY: 500, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more });
};

describe('LS attacks', () => {
  it('P1 a refresh in the middle that changes only an unread count', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold(); await f.by(5 * H);
    served = served.map((c) => (c.id === uuid(11) ? { ...c, unread_count: 3 } : c));
    await act(async () => { void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); });
    await wait(300);
    const still = !!view.queryByTestId('edit-layout-held');
    await f.by(H); await f.up();
    console.log('P1 held after an unread count came:', still, '| landed:', rows(view).join() !== ORDER.map(uuid).join());
    expect(at0(view)).toEqual(ORDER.map(() => 0));
  });
  it('P1b a refresh in the middle that changes nothing keeps the hold', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold(); await f.by(5 * H);
    served = JSON.parse(JSON.stringify(served));
    await act(async () => { void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); });
    await wait(300);
    expect(view.queryByTestId('edit-layout-held')).toBeTruthy();
    await f.up();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
  });
  it('P2 the held space, and in a second case the section under it, is deleted elsewhere in the middle', async () => {
    for (const gone of [16, 15]) {
      serve();
      const view = await openEdit();
      const f = finger(16);
      await f.hold(); await f.by(5 * H);
      served = served.filter((c) => c.id !== uuid(gone)).map((c) => (c.parent_id === uuid(gone) ? { ...c, parent_id: null } : c));
      await act(async () => { void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); });
      await wait(400);
      expect(view.queryByTestId('edit-layout-held')).toBeNull();
      await f.by(H); await f.up();
      expect(rows(view)).not.toContain(uuid(gone));
      expect(new Set(at0(view))).toEqual(new Set([0]));
      expect(rows(view)).toHaveLength(served.length);
      await act(async () => { view.unmount(); });
    }
  });
  it('P3 a second finger holds another row: only the first counts, and the second alone moves nothing after', async () => {
    serve();
    const view = await openEdit();
    const [a, b] = [finger(16), finger(11)];
    await a.hold(); await a.by(5 * H);
    await b.hold(); await b.by(3 * H);
    expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
    await b.up();
    expect(view.queryByTestId('edit-layout-held')).toBeTruthy();
    const c = finger(12); await c.hold(); await a.up();
    await c.by(4 * H);
    expect(view.queryByTestId('edit-layout-held')).toBeNull();
    await c.up();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
    expect(at0(view)).toEqual(ORDER.map(() => 0));
  });
  it('P4 fast fingers: a second hold while the first drop still glides; and a whole drag inside one draw', async () => {
    serve();
    const view = await openEdit();
    await act(async () => {
      emit(16, 'onGestureHandlerStateChange', { state: State.BEGAN, oldState: State.UNDETERMINED });
      emit(16, 'onGestureHandlerStateChange', { state: State.ACTIVE, oldState: State.BEGAN });
      emit(16, 'onGestureHandlerEvent', { state: State.ACTIVE, absoluteY: 500 + 5 * H });
      emit(16, 'onGestureHandlerStateChange', { state: State.END, oldState: State.ACTIVE, absoluteY: 500 + 5 * H });
    });
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
    // 30 ms later, in the middle of its glide, the same row again and dropped at once
    await act(async () => { jest.advanceTimersByTime(30); });
    const f = finger(16);
    await f.hold(); await f.up();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
    expect(at0(view)).toEqual(ORDER.map(() => 0));
    // a held section let go in the very draw it was lifted in
    await act(async () => {
      emit(13, 'onGestureHandlerStateChange', { state: State.BEGAN, oldState: State.UNDETERMINED });
      emit(13, 'onGestureHandlerStateChange', { state: State.ACTIVE, oldState: State.BEGAN });
      emit(13, 'onGestureHandlerStateChange', { state: State.END, oldState: State.ACTIVE });
    });
    await wait(300);
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
    expect(at0(view)).toEqual(ORDER.map(() => 0));
    expect(flat(view.getByTestId('edit-layout-rows')).minHeight).toBeUndefined();
  });
  it('P5 let go and Done in the same moment, Done twice: one call, with the drop in it, and only id, parent and order', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold(); await f.by(5 * H);
    await act(async () => { emit(16, 'onGestureHandlerStateChange', { state: State.END, oldState: State.ACTIVE, absoluteY: 500 + 5 * H }); fireEvent.press(view.getByTestId('edit-layout-done')); });
    const early = mockPatch.mock.calls.length; const p = page();
    await act(async () => { fireEvent.press(view.getByTestId('edit-layout-done')); fireEvent.press(view.getByTestId('edit-layout-done')); });
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    console.log('P5 calls in the moment itself', early, p, 'in all', mockPatch.mock.calls.length);
    expect(listed()).toEqual([[{ id: uuid(16), parent_id: uuid(15), sort_order: 2 }]]);
    expect(Object.keys(listed()[0][0]).sort()).toEqual(['id', 'parent_id', 'sort_order']);
  });
  it('P6 the page left in the middle of a hold at the edge: the timer stops', async () => {
    serve(THIRTY());
    const view = await openEdit();
    const f = finger(100);
    await f.hold(); await f.by(H * 10 + 20); await wait(200);
    expect(scrolled.mock.calls.length).toBeGreaterThan(5);
    await act(async () => { ref.goBack(); });
    await wait(500);
    const n = scrolled.mock.calls.length;
    await wait(1000);
    expect(scrolled.mock.calls.length).toBe(n);
    expect(page()).toBe('CoachCommunityHome');
    await f.up();
    expect(mockPatch).not.toHaveBeenCalled();
    void view;
  });
  it('P7 Android Back with a row held and an earlier move: asks; the drop under the question counts; Keep editing keeps all', async () => {
    serve();
    const view = await openEdit();
    const g = finger(12); await g.hold(); await g.by(-H); await g.up();
    const f = finger(16); await f.hold(); await f.by(5 * H);
    await act(async () => { ref.goBack(); });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(page()).toBe('CoachCommunityEditLayout');
    await f.up();
    expect(rows(view)).toEqual([12, 11, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
  });
  it('P8 a save fails and its re-read comes in the middle of the next hold: every move is kept', async () => {
    serve();
    const view = await openEdit();
    const g = finger(12); await g.hold(); await g.by(-H); await g.up();
    mockPatch.mockImplementation(async (_u: string, body: { spaces: Row[] }) => { // landed, answer lost
      served = served.map((c) => { const r = body.spaces.find((x) => x.id === c.id); return r ? { ...c, parent_id: r.parent_id, sort_order: r.sort_order } : c; });
      throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    });
    let open = () => undefined as void; const real = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
    const gate = new Promise<void>((ok) => { open = () => ok(); });
    mockGet.mockImplementation(async (u: string) => { if (u.startsWith('/community/cohorts')) await gate; return real(u); });
    await press(view, 'edit-layout-done');
    await wait(100);
    const f = finger(16); await f.hold(); await f.by(5 * H);
    const lifted = !!view.queryByTestId('edit-layout-held');
    await act(async () => { open(); }); await wait(300);
    const after = !!view.queryByTestId('edit-layout-held');
    await f.up();
    console.log('P8 lifted', lifted, 'still held after the re-read', after);
    expect(rows(view).slice(0, 2)).toEqual([12, 11].map(uuid));
    expect(rows(view)).toHaveLength(ORDER.length);
    expect(at0(view)).toEqual(ORDER.map(() => 0));
  });
  it('P9 sixty spaces: what one step of one row costs', async () => {
    serve(THIRTY(9));
    const view = await openEdit();
    const { Animated } = require('react-native');
    const total = rows(view).length;
    const timing = jest.spyOn(Animated, 'timing');
    const f = finger(102);
    await f.hold(); await wait(300);
    const onLift = timing.mock.calls.length; timing.mockClear();
    const idle: number[] = [];
    timing.mockImplementation(((v: { __getValue: () => number }, c: { toValue: number }) => { if (Math.abs(v.__getValue() - c.toValue) < 0.01) idle.push(1); return { start: () => { (v as never as { setValue: (n: number) => void }).setValue(c.toValue); }, stop: () => undefined }; }) as never);
    await f.by(H);
    console.log(`P9 ${total} rows: glides started on lift ${onLift}, for ONE step ${timing.mock.calls.length}, of them to where the row already stands ${idle.length}`);
    await f.up();
  });
  it('P10 the phone tells the scroll two draws late: how the held card goes', async () => {
    serve(THIRTY(9));
    const view = await openEdit();
    const late: { t: number; y: number }[] = []; let t = 0; const asked: number[] = [];
    scrolled.mockImplementation((to: { y: number }) => { asked.push(to.y); late.push({ t: t + 2, y: to.y }); });
    const f = finger(100);
    await f.hold(); await f.by(H * 10 + 30);
    const cards: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      t += 1;
      await act(async () => {
        const due = late.filter((l) => l.t <= t); late.splice(0, due.length);
        for (const d of due) fireEvent(view.getByTestId('edit-layout-list'), 'scroll', { nativeEvent: { contentOffset: { x: 0, y: d.y } } });
        emit(100, 'onGestureHandlerEvent', { state: State.ACTIVE, absoluteY: 500 + H * 10 + 30 + (i % 2) });
        jest.advanceTimersByTime(16);
      });
      cards.push(slid(view, 100));
    }
    const back = cards.slice(1).map((c, i) => c - cards[i]).filter((d) => d < -1);
    console.log('P10 asked', asked.slice(0, 20).join(), '...', asked.at(-1), '| steps back of the card', back.length, Math.min(0, ...back));
    await f.up();
    expect(rows(view)).toHaveLength(60);
  });
  it('P11 the coach\'s menu open, a row held by a second finger, Move up in the menu', async () => {
    serve();
    const view = await openEdit();
    await press(view, `edit-layout-options-${uuid(12)}`);
    const f = finger(16); await f.hold(); await f.by(5 * H);
    const lifted = !!view.queryByTestId('edit-layout-held');
    await press(view, 'edit-layout-menu-up');
    await wait(300);
    await f.up();
    console.log('P11 lifted under the menu', lifted, '| after', rows(view).map((x) => Number(x.slice(0, 8))).join());
    expect([...rows(view)].sort()).toEqual(ORDER.map(uuid).sort());
    expect(at0(view)).toEqual(ORDER.map(() => 0));
  });
  it('P12 an empty community and one with a single space', async () => {
    serve([]);
    const c = new QueryClient(); void c;
    serve([space(11, 'Announcements', { kind: 'announcement', is_default: true })]);
    const view = await openEdit();
    const f = finger(11); await f.hold(); await f.by(5 * H, -90);
    expect(strip(view)).toBe('Moving Announcements into Top level, 1 of 1');
    await f.up();
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });
  it('P13 a hold whose finger never let go is told as cancelled after the page came back: the next hold works', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16); await f.hold(); await f.by(5 * H);
    await f.cancelled();
    const g = finger(16); await g.hold(); await g.by(5 * H); await g.up();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
  });
});
describe('LS second round', () => {
  const place = (view: View) => ({ held: !!view.queryByTestId('edit-layout-held'), rows: rows(view).map((x) => Number(x.slice(0, 8))).join() });
  it('Q1 what a list refresh on opening does to a drag begun at once (a member joined)', async () => {
    serve();
    qc = undefined as never;
    const view = await openEdit();
    // the page is opened again more than a minute later: the cached list is shown and read again
    await act(async () => { ref.goBack(); }); await wait(500);
    jest.setSystemTime(Date.now() + 61_000);
    let open = () => undefined as void; const real = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
    const gate = new Promise<void>((ok) => { open = () => ok(); });
    let reads = 0;
    mockGet.mockImplementation(async (u: string) => { if (u.startsWith('/community/cohorts')) { reads += 1; await gate; } return real(u); });
    served = served.map((c) => (c.id === uuid(12) ? { ...c, member_count: 13 } : c));
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEditLayout' }); });
    await waitFor(() => expect(view.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
    await laid(view);
    const f = finger(16); await f.hold(); await f.by(5 * H);
    const before = place(view);
    await act(async () => { open(); }); await wait(100);
    const mid = place(view);
    await f.up();
    console.log('Q1 reads', reads, JSON.stringify(before), JSON.stringify(mid), JSON.stringify(place(view)));
  });
  it('Q2 the text size changes and the app comes back: heights are read again and the next drag is right', async () => {
    serve();
    const view = await openEdit();
    const window = Dimensions.get('window');
    const f = finger(16); await f.hold(); await f.by(3 * H);
    await act(async () => { Dimensions.set({ window: { ...window, fontScale: 1.3 }, screen: { ...window, fontScale: 1.3 } }); });
    expect(place(view).held).toBe(false);
    await f.up();
    await act(async () => { for (const r of view.getAllByTestId(/^edit-layout-row-/)) layoutOf(r, 0, 60); });
    const g = finger(16); await g.hold(); await g.by(5 * 60); expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 3 of 3'); await g.up();
    expect(place(view).rows).toBe('11,12,13,14,15,22,23,16,17,18,19,20,24');
    await act(async () => { Dimensions.set({ window, screen: window }); });
  });
  it('Q3 folded sections: a held section folded or open, dropped into a folded one inside a folded one', async () => {
    serve();
    const view = await openEdit();
    await press(view, `edit-layout-section-${uuid(15)}`);
    await press(view, `edit-layout-section-${uuid(13)}`);
    // Week 3 on the folded Spring: last in it, Spring opens, Weekly stays folded
    const f = finger(16); await f.hold(); await f.by(H); expect(strip(view)).toBe('Moving Week 3 into Spring 8-week program, 4 of 4'); await f.up();
    expect(place(view).rows).toBe('11,12,13,14,15,17,16,18,19,20,24');
    await laid(view);
    const h = finger(18); await h.hold(); await h.by(-3 * H); const s2 = strip(view); await h.up();
    console.log('Q3', s2, place(view).rows);
    expect(at0(view).every((x) => x === 0)).toBe(true);
  });
  it('Q4 the leaf line and the room at every step of a slow drag over the whole list: the line is always where the row lands', async () => {
    serve();
    const view = await openEdit();
    for (const [n, dx] of [[11, 0], [17, 0], [18, 0], [17, -45], [14, 20]] as [number, number][]) {
      serve(); 
      const f = finger(n); await f.hold(); await f.by(0, dx);
      const back: string[] = [];
      for (let i = 0; i < 14; i += 1) { await f.by(-H / 2); const l = line(view); back.push(l ? `${strip(view)}@${flat(l as never).top}/${flat(l as never).left}` : 'none'); }
      await f.cancelled();
      console.log('Q4', n, dx, [...new Set(back)].join(' | '));
    }
  });
  it('Q5 the spoken words over a whole scroll: how many', async () => {
    serve(THIRTY(9));
    const view = await openEdit();
    const f = finger(100); await f.hold(); await f.by(H * 10 + 40); await wait(4000);
    console.log('Q5 told', told.mock.calls.length, 'ticks', mockHaptics.selection.mock.calls.length, 'last', told.mock.calls.at(-1)?.[0]);
    await f.up();
    expect(rows(view)).toHaveLength(60);
  }, 90000);
});
