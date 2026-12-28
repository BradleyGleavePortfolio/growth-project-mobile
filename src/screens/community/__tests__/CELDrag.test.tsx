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

describe('the six dots and the line over the rows (l1, l2)', () => {
  it('D1: every row ends in its options and its six dots, 44 by 44; the line says what they are for; nothing is held', async () => {
    serve();
    const view = await openEdit();
    expect(view.getByText('Drag to reorder. Drop a space on a section to put it inside.')).toBeTruthy();
    for (const c of LAYERS()) {
      const dots = view.getByTestId(`edit-layout-grip-${c.id}`);
      expect(dots.props).toMatchObject({ accessible: true, accessibilityLabel: `Drag ${c.name}` });
      expect(flat(dots)).toMatchObject({ width: 44, height: 44 });
      expect(within(view.getByTestId(`edit-layout-row-${c.id}`)).getAllByTestId(/^edit-layout-(options|grip)-/).map((x) => (x.props.testID as string).split('-')[2]))
        .toEqual(['options', 'grip']);
    }
    expect([line(view), strip(view)]).toEqual([null, undefined]);
  });
});

describe('a space held by its dots (l2)', () => {
  it('D2: Week 3 brought under Week 2: the card, the room, the leaf line and the strip; let go it is there, and Done saves it', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    const card = view.getByTestId('edit-layout-held');
    expect(flat(card)).toMatchObject({ backgroundColor: fp.surface, borderColor: fp.forest, borderWidth: 1.5, borderRadius: 12, shadowOpacity: shadows.lg.shadowOpacity });
    expect(strip(view)).toBe('Moving Week 3 into Top level, 3 of 3');
    // Five rows down: Spring, Program chat, Weekly check-ins, Week 1 and Week 2 step up; the card is where the finger is.
    await f.by(5 * H + 9);
    expect(slid(view, 16)).toBe(5 * H + 9 + ROOM);
    expect([13, 14, 15, 22, 23].map((n) => slid(view, n))).toEqual(Array(5).fill(-H));
    expect([11, 12, 17, 18, 19, 20, 24].map((n) => slid(view, n))).toEqual([0, 0, ...Array(5).fill(ROOM)]); // the line has a room of its own
    expect(flat(line(view) as never)).toMatchObject({ backgroundColor: fp.leaf, left: 60, right: 16, top: 7 * H + 1 });
    expect(flat(line(view) as never).zIndex).toBeLessThan(flat(row(view, 16)).zIndex as number); // never through the held name
    expect(flat(what(view, 16)).paddingLeft).toBe(flat(what(view, 23)).paddingLeft); // stepped in to the level
    expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
    expect(mockHaptics.selection).toHaveBeenCalledTimes(2);
    expect(rows(view)).toEqual(ORDER.map(uuid)); // nothing in the draft yet
    await f.up();
    expect(mockHaptics.softImpact).toHaveBeenCalledTimes(1);
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
    expect(rows(view).map((id) => slid(view, Number(id.slice(0, 8))))).toEqual(ORDER.map(() => 0));
    expect([line(view), strip(view), view.queryByTestId('edit-layout-held')]).toEqual([null, undefined, null]);
    expect(mockPatch).not.toHaveBeenCalled(); // before Done nothing is saved
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(listed()).toEqual([[{ id: uuid(16), parent_id: uuid(15), sort_order: 2 }]]);
  });

  it('D3: a light tick for each new place and none between; the finger gone left steps the line out one level', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    await f.by(5 * H);
    await f.by(10);
    await f.by(-10);
    expect(mockHaptics.selection).toHaveBeenCalledTimes(2);
    await f.by(0, -45);
    expect([strip(view), flat(line(view) as never).left]).toEqual(['Moving Week 3 into Spring 8-week program, 3 of 4', 42]);
    expect(mockHaptics.selection).toHaveBeenCalledTimes(3);
    await f.up();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
    expect(flat(what(view, 16)).paddingLeft).toBe(34);
  });

  it('D4: a space let go under a folded section goes inside it, and the section opens', async () => {
    serve();
    const view = await openEdit();
    await press(view, `edit-layout-section-${uuid(18)}`);
    const f = finger(17);
    await f.hold();
    await f.by(H);
    expect(strip(view)).toBe('Moving Food questions into Open to all, 2 of 2');
    await f.up();
    expect(rows(view)).toEqual([11, 12, 16, 13, 14, 15, 22, 23, 18, 19, 17, 20, 24].map(uuid));
    expect(what(view, 18).props.accessibilityState).toMatchObject({ expanded: true });
  });

  it('D5: a section is held with what is inside it, and lands whole among the sections', async () => {
    serve();
    const view = await openEdit();
    const f = finger(13);
    await f.hold();
    expect(rows(view)).toEqual([11, 12, 16, 13, 18, 19, 20, 24].map(uuid));
    expect(flat(view.getByTestId('edit-layout-rows')).minHeight).toBe(ORDER.length * H); // the list keeps its length, so nothing jumps under the finger
    await f.by(2 * H);
    expect(strip(view)).toBe('Moving Spring 8-week program into Top level, 2 of 3');
    await f.up();
    expect(rows(view)).toEqual([11, 12, 16, 18, 19, 13, 14, 15, 22, 23, 17, 20, 24].map(uuid));
  });
});

describe('after round 1 (DECISION 8142258330)', () => {
  it('D16: the list read again with only new numbers keeps the hold; the space lands, and Done sends it alone', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    await f.by(5 * H);
    served = served.map((c) => (c.id === uuid(12) ? { ...c, unread_count: 1, member_count: 13 } : c));
    void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
    await wait(200);
    expect((qc.getQueryData(coachCommunityKeys.cohorts()) as Row[]).find((c) => c.id === uuid(12))).toMatchObject({ unread_count: 1, member_count: 13 });
    expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
    await f.by(H); // and it still goes with the finger
    expect(strip(view)).toBe('Moving Week 3 into Spring 8-week program, 4 of 4');
    await f.up();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 17, 16, 18, 19, 20, 24].map(uuid));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(listed()[0].map((x) => x.id)).toEqual([uuid(16)]);
  });

  it('D17: from below, a space laid on the name of a folded section goes inside it, and the section opens', async () => {
    serve();
    const view = await openEdit();
    await press(view, `edit-layout-section-${uuid(15)}`); // rows: 11 12 16 13 14 15 17 18 19 20 24
    const f = finger(19);
    await f.hold();
    await f.by(-H);
    await f.by(-H);
    await f.by(-H);
    expect([strip(view), slid(view, 15)]).toEqual(['Moving Morning Mobility into Weekly check-ins, 3 of 3', 0]);
    await f.up();
    expect(rows(view)).toEqual([11, 12, 16, 13, 14, 15, 22, 23, 19, 17, 18, 20, 24].map(uuid));
  });

  it('D20: with sections only, a space goes out above the first name once the finger has passed it, and the card stays over the list', async () => {
    serve([space(13, 'Spring', { kind: 'section' }), space(14, 'Program chat', { parent_id: uuid(13) })]);
    const view = await openEdit();
    const f = finger(14);
    await f.hold();
    await f.by(-H - 15);
    expect(strip(view)).toBe('Moving Program chat into Spring, 1 of 1');
    await f.by(-10);
    expect([strip(view), slid(view, 14)]).toEqual(['Moving Program chat into Top level, 1 of 1', ROOM - H]);
    await f.up();
    expect(rows(view)).toEqual([14, 13].map(uuid));
  });

  it('D18: on an iPhone the double tap of a screen reader on the dots opens the Move sheet; its list of actions says "Move to"', async () => {
    serve();
    const view = await openEdit();
    const dots = view.getByTestId(`edit-layout-grip-${uuid(12)}`);
    await act(async () => { fireEvent(dots, 'accessibilityTap'); });
    await waitFor(() => expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Everyone'));
    expect(dots.props.accessibilityActions[0]).toEqual({ name: 'activate', label: 'Move to' });
  });

  it('D19: one step further moves one row: only that one glides', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    await f.by(4 * H);
    const glides = jest.spyOn(require('react-native').Animated, 'timing');
    await f.by(H);
    expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
    expect(glides).toHaveBeenCalledTimes(1);
    await f.by(0, -45); // out one level: the same gap, so no row moves
    expect(strip(view)).toBe('Moving Week 3 into Spring 8-week program, 3 of 4');
    expect(glides).toHaveBeenCalledTimes(1);
    await f.up();
    expect(rows(view).map((id) => slid(view, Number(id.slice(0, 8))))).toEqual(ORDER.map(() => 0));
  });
});

describe('what a drag never does', () => {
  it('D6: a fourth level is refused before the finger lets go: Coaching corner, which holds a section, passes over Spring', async () => {
    serve();
    const view = await openEdit();
    const f = finger(20);
    await f.hold();
    const seen = new Set<unknown>();
    for (let i = 0; i < 12; i += 1) { await f.by(-H); seen.add(strip(view)); }
    expect([...seen]).toEqual(['Moving Coaching corner into Top level, 2 of 3', 'Moving Coaching corner into Top level, 1 of 3']);
    // Over the spaces of the top level it stops at the first place under them.
    expect(flat(line(view) as never).top).toBe(3 * H + 1);
    await f.up();
    expect(rows(view)).toEqual([11, 12, 16, 20, 24, 13, 14, 15, 22, 23, 17, 18, 19].map(uuid));
  });

  it('D7: let go over the title or over the foot, or taken away by the phone: all as it was, and Done sends nothing', async () => {
    serve();
    const view = await openEdit();
    for (const away of [-400, 700]) {
      const f = finger(16);
      await f.hold();
      await f.by(4 * H);
      expect(strip(view)).toBe('Moving Week 3 into Weekly check-ins, 2 of 3');
      await f.by(away - 4 * H);
      expect([line(view), strip(view)]).toEqual([null, undefined]); // seen before letting go
      expect([13, 14, 15, 22].map((n) => slid(view, n))).toEqual([0, 0, 0, 0]);
      await f.up();
      expect(rows(view)).toEqual(ORDER.map(uuid));
    }
    const f = finger(16);
    await f.hold();
    await f.by(4 * H);
    await f.cancelled();
    expect(rows(view)).toEqual(ORDER.map(uuid));
    expect(ORDER.map((n) => slid(view, n))).toEqual(ORDER.map(() => 0));
    expect(mockHaptics.softImpact).not.toHaveBeenCalled();
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('D8: a swipe that starts on the dots is a scroll, and a held finger that moves under 8 points moves nothing', async () => {
    serve();
    const view = await openEdit();
    // The phone starts the drag only for a finger that rests 200 ms; one that moves before is the list's.
    expect((getByGestureTestId(`edit-layout-drag-${uuid(16)}`) as unknown as { config: Record<string, number> }).config).toMatchObject({ activateAfterLongPress: 200, maxPointers: 1 });
    const swipe = finger(16);
    await swipe.down();
    await swipe.failed();
    expect(view.queryByTestId('edit-layout-held')).toBeNull();
    // Food questions stands right under the last space of another section: held and let go, it stays in its own.
    const f = finger(17);
    await f.hold();
    await f.by(7, -7);
    await f.up();
    expect(rows(view)).toEqual(ORDER.map(uuid));
    expect([mockHaptics.selection.mock.calls.length, scrolled.mock.calls.length]).toEqual([1, 0]);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('D9: while a row is held the list stays, and Done, the options, the folds and the foot wait; while Done saves no row is held', async () => {
    serve();
    const view = await openEdit();
    const off = () => ['edit-layout-cancel', 'edit-layout-done', 'edit-layout-new-section', 'edit-layout-new-space', `edit-layout-options-${uuid(11)}`, `edit-layout-section-${uuid(18)}`]
      .map((id) => { fireEvent.press(view.getByTestId(id)); return [page(), view.queryByTestId('edit-layout-menu'), rows(view).length]; });
    const f = finger(16);
    await f.hold();
    await act(async () => { expect(off()).toEqual(Array(6).fill(['CoachCommunityEditLayout', null, ORDER.length])); });
    expect(view.getByTestId('edit-layout-list').props.scrollEnabled).toBe(false);
    await f.by(-H);
    await f.up();
    expect(rows(view).slice(0, 3)).toEqual([11, 16, 12].map(uuid));
    expect(view.getByTestId('edit-layout-list').props.scrollEnabled).toBe(true);
    let answer = () => undefined as void;
    mockPatch.mockImplementation(() => new Promise((ok) => { answer = () => ok({ data: { spaces: [] } }); }));
    await press(view, 'edit-layout-done');
    const late = finger(16);
    await late.hold();
    expect(view.queryByTestId('edit-layout-held')).toBeNull();
    await act(async () => { answer(); });
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
  });

  it.each([
    ['a newer list', async () => { served = [...served, space(30, 'New one', { sort_order: 9 })]; void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); await wait(200); }],
    ['the app put away', async () => { await act(async () => { away.forEach((tell) => tell('background')); }); }],
    ['the phone turned', async () => { await act(async () => { Dimensions.set({ window: { width: 844, height: 390, scale: 3, fontScale: 1 }, screen: { width: 844, height: 390, scale: 3, fontScale: 1 } }); }); }],
  ])('D10: %s ends the hold with every space where it was', async (_what, happens) => {
    const window = Dimensions.get('window');
    away.length = 0;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, tell) => { away.push(tell as never); return { remove: () => undefined } as never; });
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    await f.by(5 * H);
    await happens();
    await wait(300);
    expect([view.queryByTestId('edit-layout-held'), strip(view)]).toEqual([null, undefined]);
    await f.up();
    expect(rows(view).filter((id) => id !== uuid(30))).toEqual(ORDER.map(uuid));
    expect(mockHaptics.softImpact).not.toHaveBeenCalled();
    Dimensions.set({ window, screen: window });
  });
  const away: ((state: string) => void)[] = [];
});

describe('a long list', () => {
  /** 30 spaces: 6 at the top level, then 4 sections of 5 (one holds a section of 3). */
  const THIRTY = () => [
    ...Array.from({ length: 6 }, (_, i) => space(100 + i, `Space ${i + 1}`, { sort_order: i })),
    ...[0, 1, 2, 3].flatMap((k) => [
      space(200 + k * 10, `Section ${k + 1}`, { kind: 'section', sort_order: 10 + k }),
      ...Array.from({ length: 5 }, (_, i) => space(201 + k * 10 + i, `Part ${k + 1}.${i + 1}`, { parent_id: uuid(200 + k * 10), sort_order: i, ...(k === 1 && i === 2 ? { kind: 'section' } : {}) })),
    ]),
  ];

  it('D11: near either edge the list scrolls by itself under a finger that rests, and the place goes with it; at the end it stops', async () => {
    serve(THIRTY());
    const view = await openEdit();
    const all = LIST_TOP + 30 * H + 64;
    const f = finger(100);
    await f.hold();
    await f.by(H * 9);
    expect(scrolled).not.toHaveBeenCalled();
    const before = strip(view);
    await f.by(H + 20); // into the edge over the strip
    await wait(400);
    const downs = scrolled.mock.calls.map(([to]) => (to as { y: number }).y);
    expect(downs.length).toBeGreaterThan(10);
    expect(downs).toEqual([...downs].sort((a, b) => a - b));
    expect(strip(view)).not.toBe(before);
    await wait(1600);
    expect(Math.max(...scrolled.mock.calls.map(([to]) => (to as { y: number }).y))).toBe(all - AREA);
    const ended = scrolled.mock.calls.length;
    await wait(300);
    expect(scrolled.mock.calls.length).toBe(ended);
    // Back up to the other edge: over the place it was lifted from.
    await f.by(-H * 10 - 60);
    await wait(2000);
    expect((scrolled.mock.calls.at(-1)?.[0] as { y: number }).y).toBe(0);
    await f.up();
    expect(rows(view)).toHaveLength(30);
  }, 60000);

  it('D15: large words: the list ends above a strip of two lines, so its last place can be seen', async () => {
    serve();
    const view = await openEdit();
    const room = () => (StyleSheet.flatten(view.getByTestId('edit-layout-list').props.contentContainerStyle) as { paddingBottom: number }).paddingBottom;
    expect(room()).toBe(64);
    const f = finger(16);
    await f.hold();
    await act(async () => { layoutOf(view.getByTestId('edit-layout-moving'), 0, 76); });
    expect(room()).toBe(76 + 8 + 8);
    await f.up();
    expect(room()).toBe(76 + 8 + 8); // it stays, or the list would jump
  });

  it('D12: thirty spaces, eight drags to anywhere: every space is there once, and Done saves what the page shows', async () => {
    serve(THIRTY());
    const view = await openEdit();
    const all = [...rows(view)].sort();
    let seed = 7;
    const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (let i = 0; i < 8; i += 1) {
      const ids = rows(view);
      const f = finger(Number(ids[any(ids.length)].slice(0, 8)));
      await f.hold();
      await f.by((any(16) - 8) * H, -any(90));
      await f.up();
      expect([...rows(view)].sort()).toEqual(all);
      await laid(view);
    }
    const seen = rows(view);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    const { coachSpaceTree } = jest.requireActual('../coachSpaceTree');
    expect(coachSpaceTree(served).map((r: { cohort: Row }) => r.cohort.id)).toEqual(seen);
  }, 60000);
});

describe('without motion, and by ear', () => {
  it('D13: with reduced motion the row does not lift and the others are in their new place at once', async () => {
    mockReduce = true;
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    const card = flat(view.getByTestId('edit-layout-held'));
    expect([card.shadowOpacity, card.elevation, card.borderColor]).toEqual([undefined, undefined, fp.forest]);
    const moved = jest.spyOn(require('react-native').Animated, 'timing');
    await f.by(5 * H);
    expect([13, 14, 15, 22, 23].map((n) => slid(view, n))).toEqual(Array(5).fill(-H));
    await f.up();
    expect(moved).not.toHaveBeenCalled();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20, 24].map(uuid));
  });

  it('D14: a screen reader hears each place and, once let go, where it is; without a drag the dots open the Move sheet and move up and down', async () => {
    serve();
    const view = await openEdit();
    const f = finger(16);
    await f.hold();
    await f.by(5 * H);
    expect(told.mock.calls.map((c) => c[0])).toEqual(['Moving Week 3 into Top level, 3 of 3', 'Moving Week 3 into Weekly check-ins, 3 of 3']);
    await f.up();
    expect(told.mock.calls.slice(2)).toEqual([['Week 3, now 3 of 3 in Weekly check-ins.']]);
    const act2 = (n: number, actionName: string) => act(async () => { fireEvent(view.getByTestId(`edit-layout-grip-${uuid(n)}`), 'accessibilityAction', { nativeEvent: { actionName } }); });
    expect(view.getByTestId(`edit-layout-grip-${uuid(12)}`).props.accessibilityActions).toEqual([{ name: 'activate', label: 'Move to' }, { name: 'up', label: 'Move up' }]);
    await act2(12, 'up');
    expect(rows(view).slice(0, 2)).toEqual([12, 11].map(uuid));
    expect(told.mock.calls.at(-1)).toEqual(['Everyone, now 1 of 2.']);
    await act2(12, 'activate');
    await waitFor(() => expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Everyone'));
  });
});
