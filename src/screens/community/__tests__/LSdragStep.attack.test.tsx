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

const ids = (view: View) => rows(view).map((x) => Number(x.slice(0, 8)));
const isHeldNow = (view: View) => !!view.queryByTestId('edit-layout-held');
const again = async () => { await act(async () => { void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); }); await wait(250); };
describe('LS step look: a hold while the list changes', () => {
  const cases: [string, (c: Row) => Row, boolean][] = [
    ['unread', (c) => ({ ...c, unread_count: 7 }), true],
    ['members of every space', (c) => ({ ...c, member_count: 99 }), true],
    ['a field nobody draws', (c) => ({ ...c, last_message_at: '2026-12-28T10:00:00Z', muted: true }), true],
    ['orders numbered anew, the same order', (c) => ({ ...c, sort_order: c.sort_order * 10 + 5 }), true],
    ['a name', (c) => (c.id === uuid(14) ? { ...c, name: 'Program talk' } : c), false],
    ['a tag', (c) => (c.id === uuid(12) ? { ...c, visibility: 'package' } : c), false],
    ['a kind', (c) => (c.id === uuid(12) ? { ...c, kind: 'announcement' } : c), false],
    ['an order', (c) => (c.id === uuid(17) ? { ...c, sort_order: -1 } : c), false],
    ['a section', (c) => (c.id === uuid(17) ? { ...c, parent_id: uuid(18), sort_order: 9 } : c), false],
  ];
  it.each(cases)('R1 %s', async (_name, change, kept) => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold(); await f.by(5 * H);
    served = served.map(change);
    await again();
    expect(isHeldNow(view)).toBe(kept);
    if (kept) expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
    const stood = ids(view);
    await f.by(H); await f.up();
    if (kept) expect(ids(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 17, 16, 18, 19, 20, 24]);
    else expect(ids(view)).toEqual(stood);
    expect(new Set(at0(view))).toEqual(new Set([0]));
    // the next hold is right in both cases
    await laid(view);
    const g = finger(12); await g.hold(); await g.by(-H); await g.up();
    expect(ids(view).slice(0, 2)).toEqual([12, 11]);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(mockPatch).toHaveBeenCalledTimes(1);
    // what the server has now is what the coach saw
    const under = (p: string | null) => served.filter((c) => c.parent_id === p).sort((a, b) => a.sort_order - b.sort_order).map((c) => Number(c.id.slice(0, 8)));
    if (kept) expect([under(uuid(13)), under(uuid(15))]).toEqual([[14, 15, 17, 16], [22, 23]]);
    expect(under(null).slice(0, 2)).toEqual([12, 11]);
  });
  it('R2 a dirty draft, numbers and orders come twice in the hold, the finger at the edge: all moves are sent, from the newest list', async () => {
    serve(THIRTY());
    const view = await openEdit();
    const g = finger(101); await g.hold(); await g.by(-H); await g.up();
    const f = finger(102); await f.hold(); await f.by(9 * H);
    for (const k of [1, 2]) { served = served.map((c) => ({ ...c, unread_count: k, sort_order: c.sort_order + 1 })); await again(); expect(isHeldNow(view)).toBe(true); }
    await wait(2500);
    const words = strip(view) as string;
    await f.up();
    const saw = ids(view);
    expect(new Set(at0(view))).toEqual(new Set([0]));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    console.log('R2', words, JSON.stringify(listed()[0].map((x) => [Number(x.id.slice(0, 8)), x.sort_order])));
    const tree = (p: string | null): number[] => served.filter((c) => c.parent_id === p).sort((a, b) => Number(a.kind === 'section') - Number(b.kind === 'section') || a.sort_order - b.sort_order).flatMap((c) => [Number(c.id.slice(0, 8)), ...tree(c.id)]);
    expect(tree(null)).toEqual(saw);
  });
  it('R3 Done and all that rests on the hold still wait after new numbers came; the save sent before keeps a row from being held', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16); await f.hold(); await f.by(5 * H);
    served = served.map((c) => ({ ...c, unread_count: 2 })); await again();
    for (const id of ['edit-layout-done', `edit-layout-options-${uuid(12)}`, 'edit-layout-new-space', 'edit-layout-new-section', `edit-layout-section-${uuid(13)}`]) await press(view, id);
    const dots = view.getByTestId(`edit-layout-grip-${uuid(12)}`);
    await act(async () => { fireEvent(dots, 'accessibilityTap'); fireEvent(dots, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } }); fireEvent(dots, 'accessibilityAction', { nativeEvent: { actionName: 'up' } }); });
    await wait(300);
    expect([page(), isHeldNow(view), mockPatch.mock.calls.length, !!view.queryByTestId('move-sheet-title'), !!view.queryByTestId('edit-layout-menu-up')]).toEqual(['CoachCommunityEditLayout', true, 0, false, false]);
    await f.up();
    expect(ids(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24]);
    let land = () => undefined as void; const gate = new Promise<void>((ok) => { land = () => ok(); });
    const real = mockPatch.getMockImplementation() as (u: string, b: unknown) => Promise<unknown>;
    mockPatch.mockImplementation(async (u: string, b: unknown) => { await gate; return real(u, b); });
    await press(view, 'edit-layout-done');
    const g = finger(12); await g.hold(); await g.by(-H);
    expect(isHeldNow(view)).toBe(false);
    await act(async () => { fireEvent(view.getByTestId(`edit-layout-grip-${uuid(12)}`), 'accessibilityTap'); }); await wait(300);
    expect(view.queryByTestId('move-sheet-title')).toBeNull();
    await act(async () => { land(); });
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(listed().map((c) => c.map((x) => x.id))).toEqual([[uuid(16)]]);
  });
  it('R4 the list fails to come, then is gone (signed out): the first keeps the hold, the second ends it', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16); await f.hold(); await f.by(5 * H);
    const real = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
    mockGet.mockImplementation(async (u: string) => { if (u.startsWith('/community/cohorts')) throw Object.assign(new Error('Network Error'), { isAxiosError: true }); return real(u); });
    await again();
    expect(isHeldNow(view)).toBe(true);
    await act(async () => { void qc.resetQueries({ queryKey: coachCommunityKeys.cohorts() }); }); await wait(300);
    expect(isHeldNow(view)).toBe(false);
    await f.by(H); await f.up();
    expect(mockPatch).not.toHaveBeenCalled();
  });
  /** An iPhone's windows: a Modal set to visible: false stays until it is told gone (as CELLayout.test.tsx does it). */
  const settle = async (view: View) => {
    for (let k = 0; k < 6; k += 1) {
      const hosts = view.container.queryAll((n) => typeof n.props.identifier === 'number' && typeof n.props.onDismiss === 'function') as unknown as { props: { visible?: boolean; onDismiss: () => void } }[];
      const gone = hosts.filter((m) => m.props.visible === false);
      if (gone.length === 0) return;
      for (const m of gone) await act(async () => { m.props.onDismiss(); });
      await wait(100);
    }
  };
  const sheetUp = (view: View) => view.container.queryAll((n) => typeof n.props.identifier === 'number' && typeof n.props.onDismiss === 'function').map((n) => (n.props as { visible?: boolean }).visible);
  it('R5 a screen reader: one tap opens one sheet with the right space, every action has a name to read, and each only once', async () => {
    serve();
    const view = await openEdit();
    const dots = view.getByTestId(`edit-layout-grip-${uuid(16)}`);
    for (const n of ORDER) {
      const a = view.getByTestId(`edit-layout-grip-${uuid(n)}`).props.accessibilityActions as { name: string; label?: string }[];
      expect(a.every((x) => x.label)).toBe(true);
      expect([new Set(a.map((x) => x.name)).size, new Set(a.map((x) => x.label)).size]).toEqual([a.length, a.length]);
    }
    await act(async () => { fireEvent(dots, 'accessibilityTap'); });
    await wait(300);
    expect(view.getAllByTestId('move-sheet-title')).toHaveLength(1);
    expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Week 3');
  });
  it('R9 a second tap while the sheet comes up', async () => {
    serve();
    const view = await openEdit();
    const seen: unknown[] = [];
    const dots = view.getByTestId(`edit-layout-grip-${uuid(16)}`);
    await act(async () => { fireEvent(dots, 'accessibilityTap'); }); seen.push(['first tap', sheetUp(view)]);
    await wait(250);
    await act(async () => { fireEvent(dots, 'accessibilityTap'); }); seen.push(['second tap', sheetUp(view)]);
    await settle(view); await wait(300); seen.push(['settled', sheetUp(view), !!view.queryByTestId('move-sheet-title')]);
    console.log('R9 sheet', JSON.stringify(seen));
    const o = view.getByTestId(`edit-layout-options-${uuid(16)}`, { includeHiddenElements: true } as never);
    void o;
  });
  it('R10 the same with the three dots', async () => {
    serve();
    const view = await openEdit();
    const seen: unknown[] = [];
    await press(view, `edit-layout-options-${uuid(16)}`); seen.push(['first tap', sheetUp(view)]);
    await wait(250);
    await act(async () => { fireEvent.press(view.getByTestId(`edit-layout-options-${uuid(16)}`, { includeHiddenElements: true } as never)); }); seen.push(['second tap', sheetUp(view)]);
    await settle(view); await wait(300); seen.push(['settled', sheetUp(view)]);
    console.log('R10 menu', JSON.stringify(seen));
  });
});
describe('LS step look: rows that glide', () => {
  let seed = 7;
  const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  it.each([[false], [true]])('R6 random walks, motion reduced: %s: at every step each row stands exactly where the line leaves room for it', async (reduced) => {
    mockReduce = reduced;
    serve();
    const view = await openEdit();
    let steps = 0;
    for (let walk = 0; walk < 14; walk += 1) {
      const start = ids(view);
      if (any(2)) { const secs = served.filter((c) => c.kind === 'section' && start.includes(Number(c.id.slice(0, 8)))); await press(view, `edit-layout-section-${secs[any(secs.length)].id}`); }
      const tallOf = new Map(ids(view).map((n) => [n, 44 + ((n * 37) % 90)]));
      await act(async () => { for (const n of ids(view)) layoutOf(row(view, n), 0, tallOf.get(n) as number); });
      const now = ids(view);
      const n = now[any(now.length)];
      const f = finger(n);
      await f.hold(); await wait(250);
      const others = ids(view).filter((x) => x !== n);
      const from = ids(view).indexOf(n);
      let y = 0;
      for (let k = 0; k < 9; k += 1) {
        const dy = any(3) === 0 ? any(900) - 450 : any(120) - 60;
        y += dy;
        await f.by(dy, any(5) === 0 ? -45 + any(2) * 65 : 0);
        for (let was = ''; was !== at0(view).join();) { was = at0(view).join(); await wait(250); } // near an edge the list goes along: until it rests
        const l = line(view);
        const tops = others.map((_, i) => others.slice(0, i).reduce((a, x) => a + (tallOf.get(x) as number), 0));
        const end = others.reduce((a, x) => a + (tallOf.get(x) as number), 0);
        const at = l ? (flat(l as never).top as number) - 1 : null;
        const gap = at === null ? -1 : [...tops, end].indexOf(at);
        if (at !== null) expect(gap).toBeGreaterThanOrEqual(0);
        const tall = tallOf.get(n) as number;
        const want = others.map((_, j) => (j >= (gap < 0 ? from : gap) ? tall + (gap < 0 ? 0 : ROOM) : 0) - (j >= from ? tall : 0));
        expect(others.map((x) => slid(view, x))).toEqual(want);
        steps += 1;
      }
      if (any(4) === 0) await f.cancelled(); else await f.up();
      expect(new Set(at0(view))).toEqual(new Set([0]));
      expect(isHeldNow(view)).toBe(false);
      for (const s of served.filter((c) => c.kind === 'section')) { // open all again for the next walk
        const el = view.queryByTestId(`edit-layout-section-${s.id}`);
        if (el && el.props.accessibilityState?.expanded === false) await press(view, `edit-layout-section-${s.id}`);
      }
    }
    expect([...ids(view)].sort()).toEqual([...ORDER].sort());
    console.log('R6', reduced, 'steps', steps, ids(view).join());
  }, 120000);
  it('R7 steps faster than a glide: after they rest every row stands right, and one more step moves one row', async () => {
    serve(THIRTY(9));
    const view = await openEdit();
    const f = finger(102); await f.hold();
    for (let k = 1; k <= 12; k += 1) await act(async () => { emit(102, 'onGestureHandlerEvent', { state: State.ACTIVE, absoluteY: 500 + (k % 5) * H }); jest.advanceTimersByTime(20); });
    await wait(300);
    const others = ids(view).filter((x) => x !== 102);
    const gap = ((flat(line(view) as never).top as number) - 1) / H;
    expect(others.map((x) => slid(view, x))).toEqual(others.map((_, j) => (j >= gap ? H + ROOM : 0) - (j >= 2 ? H : 0)));
    await f.up();
  });
});
describe('LS step look: a name with rows moving under it', () => {
  it('R8 empty and folded, first and last, tall names, from above and from below, and back out', async () => {
    const list = [
      space(11, 'Hello'), space(30, 'Empty one', { kind: 'section', sort_order: 1 }), space(31, 'Empty two', { kind: 'section', sort_order: 2 }),
      space(32, 'Full', { kind: 'section', sort_order: 3 }), space(33, 'In full', { parent_id: uuid(32) }), space(34, 'Last', { kind: 'section', sort_order: 4 }),
    ];
    const tall: Record<number, number> = { 11: 48, 30: 104, 31: 48, 32: 146, 33: 48, 34: 104 };
    const openAt = async (fold32: boolean) => {
      serve(list); const view = await openEdit();
      if (fold32) await press(view, `edit-layout-section-${uuid(32)}`);
      await act(async () => { for (const n of ids(view)) layoutOf(row(view, n), 0, tall[n]); });
      return view;
    };
    // from above: Hello down over every name in steps of 8
    let view = await openAt(true);
    let f = finger(11); await f.hold(); const down: string[] = [];
    for (let y = 0; y < 420; y += 8) { await f.by(8); const w = strip(view) as string; if (down.at(-1) !== w) down.push(w); }
    const up: string[] = [];
    for (let y = 0; y < 440; y += 8) { await f.by(-8); const w = strip(view) as string; if (up.at(-1) !== w) up.push(w); }
    console.log('R8 down:', down.join(' | '), '\nup:', up.join(' | '));
    for (const name of ['Empty one', 'Empty two', 'Full', 'Last']) { expect(down.some((w) => w.includes(`into ${name}`))).toBe(true); expect(up.some((w) => w.includes(`into ${name}`))).toBe(true); }
    await f.cancelled(); await act(async () => { view.unmount(); });
    // from below: In full up over every name
    view = await openAt(false);
    f = finger(33); await f.hold(); const rise: string[] = [];
    for (let y = 0; y < 360; y += 8) { await f.by(-8); const w = strip(view); if (typeof w === 'string' && rise.at(-1) !== w) rise.push(w); }
    console.log('R8 rise:', rise.join(' | '));
    for (const name of ['Empty one', 'Empty two', 'Top level']) expect(rise.some((w) => w.includes(`into ${name}`))).toBe(true);
    await f.cancelled(); await act(async () => { view.unmount(); });
  }, 60000);
});
