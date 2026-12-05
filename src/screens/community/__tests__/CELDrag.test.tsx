/**
 * COACH-LAYOUT-DRAG-M D1 to D7: dragging on Edit layout (C6CHAT-S-V2 l2), drawn by the real coach Community stack with
 * every switch on ([R27]) and the server mocked at b#1272's CONTRACT, as CELLayout.test.tsx does. Each row ends in a
 * grip, "Reorder {name}"; dragging it lifts the row (selection haptic, the lifted card: 8% shadow, scale 1.02 over
 * 150 ms), moves the other rows aside (200 ms), draws the leaf-green line where it will land and says "Moving {space}
 * into {section}, {i} of {n}"; letting go puts it there (softImpact) and Done saves it. Tapping the grip (a screen
 * reader's double tap) opens the Move sheet, the path for screen readers.
 *
 * react-native-gesture-handler is stubbed as the chart tests stub it (testSupport/gestureHandlerMock.ts): each grip's
 * Pan keeps its callbacks under "edit-layout-drag-{id}", so a case drives a drag by calling them with the finger's
 * place. Reanimated is stubbed below: a shared value is a plain box, withTiming lands at once and is recorded, and an
 * animated style is read when the case reads it. The jest renderer lays nothing out, so each row is 48 pt high (the
 * screen's default before a row reports its height). Names, ids and counts are made up.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { forestPop as fp, shadows } from '../../../theme/tokens';
import { pans } from '../testSupport/gestureHandlerMock';

jest.mock('react-native-gesture-handler', () => require('../testSupport/gestureHandlerMock'));
const mockTimings: [number, number | undefined][] = [];
jest.mock('react-native-reanimated', () => {
  const R = require('react');
  const { View } = require('react-native');
  // Read when the case reads it, so it holds what the screen set after drawing.
  const live = (fn: () => Record<string, unknown>) => new Proxy({}, {
    get: (_t, k) => fn()[k as string],
    ownKeys: () => Reflect.ownKeys(fn()),
    getOwnPropertyDescriptor: (_t, k) => ({ enumerable: true, configurable: true, value: fn()[k as string] }),
  });
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (v: unknown) => R.useRef({ value: v }).current,
    useAnimatedStyle: (fn: () => Record<string, unknown>) => live(fn),
    withTiming: (to: number, config?: { duration?: number }) => { mockTimings.push([to, config?.duration]); return to; },
  };
});

// eslint-disable-next-line @typescript-eslint/no-var-requires
const RN = require('react-native') as typeof import('react-native');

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
// l2's layers: Announcements, Everyone, SPRING 8-WEEK PROGRAM (Program chat, WEEKLY CHECK-INS (Week 1, Week 2), Food
// questions), OPEN TO ALL (Morning Mobility), Week 3 at the top level, COACHING CORNER.
const LAYERS = (): Row[] => [
  space(11, 'Announcements', { kind: 'announcement', is_default: true }),
  space(12, 'Everyone', { sort_order: 1 }),
  space(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 2 }),
  space(14, 'Program chat', { visibility: 'package', parent_id: uuid(13) }),
  space(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  space(22, 'Week 1', { visibility: 'package', parent_id: uuid(15) }),
  space(23, 'Week 2', { visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  space(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  space(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 3 }),
  space(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), member_count: 212 }),
  space(16, 'Week 3', { visibility: 'package', sort_order: 4 }),
  space(20, 'Coaching corner', { kind: 'section', visibility: 'clients', sort_order: 5 }),
];
const ORDER = [11, 12, 13, 14, 15, 22, 23, 17, 18, 19, 16, 20];
const H = 48;
const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
let served: Row[] = [];
function serve(cohorts: Row[] = LAYERS()) {
  served = cohorts;
  const http: Record<string, () => unknown> = {
    '/community/me': () => ME, [`/community/workspaces/${WS}/dms`]: () => ({ threads: [] }),
    '/community/cohorts': () => ({ cohorts: served }), '/v1/coach/packages': () => ({ packages: [] }),
  };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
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
async function openEdit(): Promise<View> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
        </Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByTestId('coach-home-edit-layout')).toBeTruthy());
  await press(view, 'coach-home-edit-layout');
  await waitFor(() => expect(view.getAllByTestId(/^edit-layout-row-/).length).toBe(ORDER.length));
  // The Home's Edit layout button has its own light tap (softImpact): each case counts from the open page.
  Object.values(mockHaptics).forEach((f) => f.mockClear());
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const row = (view: View, n: number) => view.getByTestId(`edit-layout-row-${uuid(n)}`);
const rows = (view: View) => view.getAllByTestId(/^edit-layout-row-/).map((n) => (n.props.testID as string).slice('edit-layout-row-'.length));
const what = (view: View, n: number) => view.getByTestId(new RegExp(`^edit-layout-(space|section)-${uuid(n)}$`));
const moved = (view: View, n: number) => {
  const t = (flat(row(view, n)).transform ?? []) as Record<string, number>[];
  return { y: t.find((x) => 'translateY' in x)?.translateY ?? 0, scale: t.find((x) => 'scale' in x)?.scale ?? 1 };
};
// The finger: down on the grip at y 600, then dy points up or down; the Pan's callbacks are read fresh each time.
type Pan = Record<'start' | 'update', (e: object) => void> & Record<'end' | 'finalize', (e: object, ok: boolean) => void>;
const pan = (n: number) => pans.get(`edit-layout-drag-${uuid(n)}`) as unknown as Pan;
const lift = (n: number) => act(async () => { pan(n).start({ absoluteY: 600, translationY: 0 }); });
const drag = (n: number, dy: number) => act(async () => { pan(n).update({ absoluteY: 600 + dy, translationY: dy }); });
const release = (n: number, ok = true) => act(async () => { pan(n).end({}, ok); pan(n).finalize({}, ok); });
const line = (view: View) => view.queryByTestId('edit-layout-moving');
let announce: jest.SpyInstance;

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  mockTimings.length = 0;
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  announce = jest.spyOn(RN.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('the grips and the hint line (l1, l2)', () => {
  it('D1: "Drag to reorder" over the rows; every row ends in "Reorder {name}" after its options', async () => {
    serve();
    const view = await openEdit();
    expect(view.getByTestId('edit-layout-hint').props.children).toBe('Drag to reorder. Drop a space on a section to put it inside.');
    for (const n of ORDER) {
      const name = LAYERS().find((c) => c.id === uuid(n))?.name;
      const grip = view.getByTestId(`edit-layout-grip-${uuid(n)}`);
      expect([grip.props.accessibilityRole, grip.props.accessibilityLabel]).toEqual(['button', `Reorder ${name}`]);
      expect(within(row(view, n)).getAllByTestId(/^edit-layout-(options|grip)-/).map((x) => (x.props.testID as string).split('-')[2]))
        .toEqual(['options', 'grip']);
    }
    expect(line(view)).toBeNull();
    expect(moved(view, 16)).toEqual({ y: 0, scale: 1 });
  });
});

describe('dragging (l2)', () => {
  it('D2: Week 3 lifted and dragged under Week 2 lands last in Weekly check-ins; Done saves it', async () => {
    serve();
    const view = await openEdit();
    await lift(16);
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    // The lifted row: the page's card on the forest edge with the 8% shadow, scaled 1.02 over 150 ms.
    expect(flat(row(view, 16))).toEqual(expect.objectContaining({
      backgroundColor: fp.surface, borderColor: fp.forest, shadowOpacity: shadows.lg.shadowOpacity, shadowRadius: shadows.lg.shadowRadius,
    }));
    expect(shadows.lg.shadowOpacity).toBe(0.08);
    expect(moved(view, 16).scale).toBe(1.02);
    expect(mockTimings).toContainEqual([1.02, 150]);
    // Up three rows: Food questions, OPEN TO ALL and Morning Mobility step down to make room, over 200 ms.
    await drag(16, -3 * H);
    expect(moved(view, 16).y).toBe(-3 * H);
    expect([17, 18, 19].map((n) => moved(view, n).y)).toEqual([H, H, H]);
    expect([11, 12, 13, 14, 15, 22, 23, 20].map((n) => moved(view, n).y)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(mockTimings).toContainEqual([H, 200]);
    // The leaf line where it lands, at Week 2's step; Week 3 steps in to it; the line is said and shown.
    const drop = within(row(view, 16)).getByTestId('edit-layout-drop-line');
    expect([flat(drop).backgroundColor, flat(drop).height]).toEqual([fp.leaf, 3]);
    expect(flat(what(view, 16)).paddingLeft).toBe(flat(what(view, 23)).paddingLeft);
    expect(within(line(view) as never).getByText('Moving Week 3 into Weekly check-ins, 3 of 3')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('Moving Week 3 into Weekly check-ins, 3 of 3');
    // Nothing is in the draft until it is let go.
    expect(rows(view)).toEqual(ORDER.map(uuid));
    await release(16);
    expect(mockHaptics.softImpact).toHaveBeenCalledTimes(1);
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 22, 23, 16, 17, 18, 19, 20].map(uuid));
    expect(flat(what(view, 16)).paddingLeft).toBe(52);
    expect(line(view)).toBeNull();
    expect(within(row(view, 16)).queryByTestId('edit-layout-drop-line')).toBeNull();
    expect(flat(row(view, 16)).shadowOpacity).toBeUndefined();
    expect([16, 17, 18, 19].map((n) => moved(view, n))).toEqual([16, 17, 18, 19].map(() => ({ y: 0, scale: 1 })));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(mockPatch.mock.calls[0][1]).toStrictEqual({ spaces: [{ id: uuid(16), parent_id: uuid(15), sort_order: 2 }] });
  });

  it('D3: dropped on an open section a space goes first inside it, at its step', async () => {
    serve();
    const view = await openEdit();
    await lift(12);
    // Down past Spring and what it holds (seven rows) onto OPEN TO ALL.
    await drag(12, 7 * H);
    expect([13, 14, 15, 22, 23, 17, 18].map((n) => moved(view, n).y)).toEqual(Array(7).fill(-H));
    expect([11, 19, 16, 20].map((n) => moved(view, n).y)).toEqual([0, 0, 0, 0]);
    expect(within(line(view) as never).getByText('Moving Everyone into Open to all, 1 of 2')).toBeTruthy();
    expect(flat(what(view, 12)).paddingLeft).toBe(34);
    await release(12);
    expect(rows(view)).toEqual([11, 13, 14, 15, 22, 23, 17, 18, 12, 19, 16, 20].map(uuid));
    expect(mockHaptics.softImpact).toHaveBeenCalledTimes(1);
  });

  it('D4: a section lifts with what it holds; above every row it goes first at the top level', async () => {
    serve();
    const view = await openEdit();
    await lift(15);
    expect(view.queryByTestId(`edit-layout-row-${uuid(22)}`)).toBeNull();
    expect(view.queryByTestId(`edit-layout-row-${uuid(23)}`)).toBeNull();
    await drag(15, -10 * H);
    expect(moved(view, 15).y).toBe(-4 * H);
    expect(within(line(view) as never).getByText('Moving Weekly check-ins into Top level, 1 of 7')).toBeTruthy();
    expect(flat(what(view, 15)).paddingLeft).toBe(16);
    await release(15);
    expect(rows(view)).toEqual([15, 22, 23, 11, 12, 13, 14, 17, 18, 19, 16, 20].map(uuid));
  });

  it('D5: a drag that is cancelled changes nothing, and Done then sends nothing', async () => {
    serve();
    const view = await openEdit();
    await lift(16);
    await drag(16, -3 * H);
    await release(16, false);
    expect(mockHaptics.softImpact).not.toHaveBeenCalled();
    expect(rows(view)).toEqual(ORDER.map(uuid));
    expect(line(view)).toBeNull();
    expect(ORDER.map((n) => moved(view, n).y)).toEqual(ORDER.map(() => 0));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('D6: with Reduce Motion on the row lifts and the rows move aside at once, with no animation', async () => {
    jest.spyOn(RN.AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    serve();
    const view = await openEdit();
    await lift(16);
    await drag(16, -3 * H);
    expect(moved(view, 16)).toEqual({ y: -3 * H, scale: 1.02 });
    expect(moved(view, 17).y).toBe(H);
    expect(mockTimings).toEqual([]);
  });
});

describe('the Move sheet, the path for screen readers (l3)', () => {
  it('D7: tapping a grip opens the Move sheet for that row; the touch that ends a drag does not', async () => {
    serve();
    const view = await openEdit();
    await press(view, `edit-layout-grip-${uuid(16)}`);
    await waitFor(() => expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Week 3'));
    await act(async () => { fireEvent.press(view.getByTestId('move-sheet-scrim', { includeHiddenElements: true })); });
    expect(view.queryByTestId('move-sheet')).toBeNull();
    await lift(16);
    await drag(16, -3 * H);
    await release(16);
    await press(view, `edit-layout-grip-${uuid(16)}`);
    expect(view.queryByTestId('move-sheet')).toBeNull();
  });
});
