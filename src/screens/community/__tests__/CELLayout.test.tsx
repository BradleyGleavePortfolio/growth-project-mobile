/**
 * COACH-EDIT-LAYOUT-M E1 to E15: Edit layout (C6CHAT-S-V2 k01's Edit layout, l1 and l3), drawn by the real coach
 * Community stack with every switch on ([R27]); the server is mocked at b#1272's CONTRACT (7325950774): GET
 * /community/cohorts rows carry parent_id and sort_order, and PATCH /community/workspaces/:id/layout takes { spaces: [{ id,
 * parent_id, sort_order }] } and answers every live space. Done goes through the real coachCommunityApi.saveLayout, so
 * each case reads the exact PATCH body the server gets; the mocked server applies it, as the real one does.
 *
 * Stubbed as in CSLLayers.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names, ids and counts are made up.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const RN = require('react-native') as typeof import('react-native');
// COACH-LAYOUT-DRAG-M: the grips' gestures and the rows' slide, stubbed as CELDrag.test.tsx drives them.
jest.mock('react-native-gesture-handler', () => require('../testSupport/gestureHandlerMock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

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
// k01's layers (CSLLayers.test.tsx), listed by the server out of tree order: Announcements, Everyone, SPRING 8-WEEK
// PROGRAM (Program chat, WEEKLY CHECK-INS (Week 3, DEEP), Food questions), OPEN TO ALL (Morning Mobility), COACHING CORNER.
const LAYERS = (): Row[] => [
  space(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), member_count: 212 }),
  space(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  space(11, 'Announcements', { kind: 'announcement', is_default: true }),
  space(12, 'Everyone', { sort_order: 1 }),
  space(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 2 }),
  space(14, 'Program chat', { visibility: 'package', parent_id: uuid(13) }),
  space(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  space(16, 'Week 3', { visibility: 'package', parent_id: uuid(15) }),
  space(21, 'Deep', { kind: 'section', visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  space(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 3 }),
  space(20, 'Coaching corner', { kind: 'section', visibility: 'clients', sort_order: 4 }),
];
const ORDER = [11, 12, 13, 14, 15, 16, 21, 17, 18, 19, 20];
const axiosErr = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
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
  // The server applies the rows it is sent (a space not sent keeps its place) and answers every live space.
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
async function openHome(ready = 'coach-home-new-space'): Promise<View> {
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
  await waitFor(() => expect(view.getByTestId(ready)).toBeTruthy());
  return view;
}
async function openEdit(view?: View): Promise<View> {
  const v = view ?? await openHome();
  await press(v, 'coach-home-edit-layout');
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
  await waitFor(() => expect(v.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
  return v;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
// The sheet is accessibilityViewIsModal, so a screen reader never reaches the scrim behind it (it escapes instead); a
// finger still taps it.
const scrim = (view: View) => act(async () => { fireEvent.press(view.getByTestId('move-sheet-scrim', { includeHiddenElements: true })); });
const what = (view: View, n: number) => view.getByTestId(new RegExp(`^edit-layout-(space|section)-${uuid(n)}$`));
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
type Host = { parent: Host | null; props: { style?: unknown } };
// HapticPressable draws its style on the pressable inside an animated wrapper (the nearest host ancestor carrying the
// press transform); only its containerStyle lays the wrapper out in the row (HapticPressable.containerStyle196.test.tsx).
const wrapper = (node: unknown): Record<string, unknown> => {
  for (let p = (node as Host).parent; p; p = p.parent) {
    const f = StyleSheet.flatten(p.props.style as never) as Record<string, unknown> | undefined;
    if (f && 'transform' in f) return f;
  }
  throw new Error('no animated wrapper');
};
const rows = (view: View) => view.getAllByTestId(/^edit-layout-row-/).map((n) => (n.props.testID as string).slice('edit-layout-row-'.length));
const homeTree = (view: View) => view.getAllByTestId(/^coach-home-(space|section)-/).map((n) => (n.props.testID as string).replace(/^coach-home-(space|section)-/, ''));
const menuFor = async (view: View, n: number) => {
  await press(view, `edit-layout-options-${uuid(n)}`);
  await waitFor(() => expect(view.getByTestId('edit-layout-menu')).toBeTruthy());
};
const disabled = (view: View, id: string) => view.getByTestId(id).props.accessibilityState?.disabled === true;
async function moveTo(view: View, n: number) {
  await menuFor(view, n);
  await press(view, 'edit-layout-menu-move-to');
  await waitFor(() => expect(view.getByTestId('move-sheet')).toBeTruthy());
}
const patchBody = () => {
  expect(mockPatch).toHaveBeenCalledTimes(1);
  expect(mockPatch.mock.calls[0][0]).toBe(`/community/workspaces/${WS}/layout`);
  return mockPatch.mock.calls[0][1];
};

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('Edit layout (k01 and l1)', () => {
  it("E1: the Home's SPACES line ends in Edit layout, which opens every row in the Home's order with its options", async () => {
    serve();
    const view = await openHome();
    const button = view.getByTestId('coach-home-edit-layout');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Edit layout');
    expect(within(button).getByText('Edit layout')).toBeTruthy();
    await openEdit(view);
    expect(view.getByTestId('edit-layout-title').props.children).toBe('Edit layout');
    expect(within(view.getByTestId('edit-layout-done')).getByText('Done')).toBeTruthy();
    expect(rows(view)).toEqual(ORDER.map(uuid));
    expect(view.getByTestId(`edit-layout-options-${uuid(17)}`).props.accessibilityLabel).toBe('Options for Food questions');
    expect(view.getByTestId(`edit-layout-options-${uuid(13)}`).props.accessibilityLabel).toBe('Options for Spring 8-week program');
    // Each level steps in 18 pt, as on the Home; a section is its name in capitals.
    const left = (n: number) => flat(what(view, n)).paddingLeft;
    expect([left(12), left(17), left(16)]).toEqual([16, 34, 52]);
    expect(flat(within(view.getByTestId(`edit-layout-section-${uuid(13)}`)).getByText('Spring 8-week program')).textTransform).toBe('uppercase');
    expect(view.getByTestId('edit-layout-new-section').props.accessibilityLabel).toBe('New section');
    expect(view.getByTestId('edit-layout-new-space').props.accessibilityLabel).toBe('New space');
  });

  it('E2: Move up and Move down act at once among siblings, and are off at the first and last place', async () => {
    serve();
    const view = await openEdit();
    await menuFor(view, 12);
    expect(['edit-layout-menu-move-to', 'edit-layout-menu-up', 'edit-layout-menu-down'].map((id) => within(view.getByTestId(id)).getByText(/Move/).props.children))
      .toEqual(['Move to', 'Move up', 'Move down']);
    await press(view, 'edit-layout-menu-up');
    expect(view.queryByTestId('edit-layout-menu')).toBeNull();
    expect(rows(view).slice(0, 2)).toEqual([uuid(12), uuid(11)]);
    await menuFor(view, 12);
    expect([disabled(view, 'edit-layout-menu-up'), disabled(view, 'edit-layout-menu-down')]).toEqual([true, false]);
    await press(view, 'edit-layout-menu-up');
    expect(rows(view).slice(0, 2)).toEqual([uuid(12), uuid(11)]);
    await act(async () => { fireEvent.press(view.getByTestId('edit-layout-menu-scrim')); });
    await menuFor(view, 20);
    expect([disabled(view, 'edit-layout-menu-up'), disabled(view, 'edit-layout-menu-down')]).toEqual([false, true]);
    await press(view, 'edit-layout-menu-scrim');
    // A section moves with what it holds.
    await menuFor(view, 13);
    await press(view, 'edit-layout-menu-down');
    expect(rows(view)).toEqual([12, 11, 18, 19, 13, 14, 15, 16, 21, 17, 20].map(uuid));
    expect(mockPatch).not.toHaveBeenCalled();
  });
});

describe('the Move sheet (l3)', () => {
  it('E3: "Move {space}", its section now picked and marked, only places within 3 levels, the visibility line', async () => {
    serve();
    const view = await openEdit();
    await moveTo(view, 17);
    expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Food questions');
    const options = view.getAllByTestId(/^move-sheet-(top|\d)/).map((n) => n.props.testID as string);
    expect(options).toEqual(['move-sheet-top', ...[13, 15, 18, 20].map((n) => `move-sheet-${uuid(n)}`)]);
    const now = view.getByTestId(`move-sheet-${uuid(13)}`);
    expect(now.props.accessibilityLabel).toBe('Spring 8-week program (now)');
    expect(now.props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('move-sheet-top').props.accessibilityState).toEqual({ checked: false });
    expect(view.getByTestId('move-sheet-note').props.children).toBe('Food questions keeps its own visibility: Included with a package.');
    // A section with two levels goes only where it stays within 3 levels, never into itself.
    await scrim(view);
    await moveTo(view, 15);
    expect(view.getAllByTestId(/^move-sheet-(top|\d)/).map((n) => n.props.testID)).toEqual(['move-sheet-top', `move-sheet-${uuid(13)}`, `move-sheet-${uuid(18)}`, `move-sheet-${uuid(20)}`]);
  });

  it('E4: Move here puts it last in the picked place and closes; Move up and Move down in the sheet act at once', async () => {
    serve();
    const view = await openEdit();
    await moveTo(view, 17);
    await press(view, 'move-sheet-up');
    expect(rows(view)).toEqual([11, 12, 13, 14, 17, 15, 16, 21, 18, 19, 20].map(uuid));
    expect(view.getByTestId('move-sheet')).toBeTruthy();
    await press(view, 'move-sheet-top');
    expect(view.getByTestId('move-sheet-top').props.accessibilityState).toEqual({ checked: true });
    await press(view, 'move-sheet-here');
    expect(view.queryByTestId('move-sheet')).toBeNull();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 16, 21, 18, 19, 20, 17].map(uuid));
    expect(flat(what(view, 17)).paddingLeft).toBe(16);
    // The scrim closes it with nothing moved.
    await moveTo(view, 12);
    await press(view, `move-sheet-${uuid(20)}`);
    await scrim(view);
    expect(view.queryByTestId('move-sheet')).toBeNull();
    expect(rows(view)).toEqual([11, 12, 13, 14, 15, 16, 21, 18, 19, 20, 17].map(uuid));
  });
});

describe('Done', () => {
  it('E5: one PATCH with only the rows that changed, exactly id, parent_id and sort_order; the Home shows the new order', async () => {
    serve();
    const view = await openEdit();
    await moveTo(view, 17);
    await press(view, 'move-sheet-top');
    await press(view, 'move-sheet-here');
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-up');
    await act(async () => {
      fireEvent.press(view.getByTestId('edit-layout-done'));
      fireEvent.press(view.getByTestId('edit-layout-done'));
    });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(patchBody()).toStrictEqual({ spaces: [
      { id: uuid(12), parent_id: null, sort_order: 0 },
      { id: uuid(11), parent_id: null, sort_order: 1 },
      { id: uuid(17), parent_id: null, sort_order: 5 },
    ] });
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(homeTree(view)).toEqual([12, 11, 13, 14, 15, 16, 21, 18, 19, 20, 17].map(uuid)));
  });

  it('E11: the server numbers spaces across the community (b#1272): nothing moved sends nothing; Move up sends one section', async () => {
    const n: Record<number, number> = { 11: 0, 12: 1, 13: 2, 18: 3, 20: 4, 14: 5, 15: 6, 16: 7, 21: 8, 17: 9, 19: 10 };
    serve(LAYERS().map((c) => ({ ...c, sort_order: n[Number(c.id.slice(0, 8))] })));
    const view = await openEdit();
    expect(rows(view)).toEqual(ORDER.map(uuid));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
    await openEdit(view);
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(patchBody()).toStrictEqual({ spaces: [
      { id: uuid(14), parent_id: uuid(13), sort_order: 0 },
      { id: uuid(17), parent_id: uuid(13), sort_order: 1 },
      { id: uuid(15), parent_id: uuid(13), sort_order: 2 },
    ] });
    await waitFor(() => expect(homeTree(view)).toEqual([11, 12, 13, 14, 17, 15, 16, 21, 18, 19, 20].map(uuid)));
  });

  it('E6: nothing moved (or moved back): Done sends nothing and goes back', async () => {
    serve();
    const view = await openEdit();
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-up');
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-down');
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it.each(['community.layout.unknown_space', 'community.layout.invalid_parent', 'community.layout.too_deep'])(
    'E7: a layout refusal (%s) says the layout changed, keeps the draft and stays',
    async (code) => {
      serve();
      mockPatch.mockReset().mockRejectedValue(axiosErr(400, { error: 'Bad Request', code }));
      const view = await openEdit();
      await moveTo(view, 17);
      await press(view, 'move-sheet-top');
      await press(view, 'move-sheet-here');
      await press(view, 'edit-layout-done');
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe('This changed while you were looking at it. Refresh, then try again.');
      expect(mockHaptics.error).toHaveBeenCalledTimes(1);
      expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout');
      expect(rows(view)).toEqual([11, 12, 13, 14, 15, 16, 21, 18, 19, 20, 17].map(uuid));
      expect(view.getByTestId('edit-layout-done').props.accessibilityState).toEqual({ disabled: false, busy: false });
    },
  );

  it("E8: Back without Done sends nothing and drops the draft", async () => {
    serve();
    const view = await openEdit();
    await moveTo(view, 17);
    await press(view, 'move-sheet-top');
    await press(view, 'move-sheet-here');
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
    await openEdit(view);
    expect(rows(view)).toEqual(ORDER.map(uuid));
  });
});

describe('New section and New space (l1 foot)', () => {
  it('E9: New section opens New space with Section picked; New space opens it with Chat space picked', async () => {
    serve();
    const view = await openEdit();
    await press(view, 'edit-layout-new-section');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(view.getByTestId('new-space-kind-section').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: false });
    await press(view, 'new-space-back');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
    await press(view, 'edit-layout-new-space');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: true });
  });

  it('E10: a failed read says so with Try again (the Home words); Try again draws the rows', async () => {
    serve();
    const ok = mockGet.getMockImplementation() as (url: string) => Promise<unknown>;
    mockGet.mockImplementation(async (url: string) => {
      if (url.split('?')[0] === '/community/cohorts') throw axiosErr(503);
      return ok(url);
    });
    const view = await openHome('coach-home-error');
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEditLayout' }); });
    await waitFor(() => expect(view.getByTestId('edit-layout-error')).toBeTruthy());
    expect(within(view.getByTestId('edit-layout-error')).getByText('Your community did not load. Check your connection, then try again.')).toBeTruthy();
    mockGet.mockImplementation(ok);
    await press(view, 'edit-layout-retry');
    await waitFor(() => expect(rows(view)).toEqual(ORDER.map(uuid)));
  });
});

describe('the rows, the foot and the sheet laid out as drawn (l1, l3)', () => {
  it("E12: a section's options sit at the row's end as a space's do, and New section and New space share the foot (l1)", async () => {
    serve();
    const view = await openEdit();
    // A space's name is a plain View that fills the row; a section's is a button, so its wrapper must fill it too.
    expect(flat(what(view, 12)).flex).toBe(1);
    expect([wrapper(what(view, 13)).flex, wrapper(what(view, 15)).flex, wrapper(what(view, 18)).flex]).toEqual([1, 1, 1]);
    expect([wrapper(view.getByTestId('edit-layout-new-section')).flex, wrapper(view.getByTestId('edit-layout-new-space')).flex]).toEqual([1, 1]);
    // Move up and Move down share the sheet's Position line (l3).
    await moveTo(view, 17);
    expect([wrapper(view.getByTestId('move-sheet-up')).flex, wrapper(view.getByTestId('move-sheet-down')).flex]).toEqual([1, 1]);
  });

  it('E13: at 130% text on a 390 pt phone New section sits over New space, each the full width (l1 at 130%)', async () => {
    jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1.3 });
    serve();
    const view = await openEdit();
    const section = view.getByTestId('edit-layout-new-section');
    expect([wrapper(section).flex, wrapper(view.getByTestId('edit-layout-new-space')).flex]).toEqual([undefined, undefined]);
    let foot = (section as unknown as Host).parent;
    while (foot && !('borderTopWidth' in ((StyleSheet.flatten(foot.props.style as never) ?? {}) as object))) foot = foot.parent;
    expect(flat(foot as Host).flexDirection).toBe('column');
  });

  it("E14: the Move sheet's title takes the screen reader's focus on a phone; the web preview skips the native-only call", async () => {
    serve();
    const view = await openEdit();
    const focus = jest.spyOn(RN.AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined);
    const handle = jest.spyOn(RN, 'findNodeHandle').mockReturnValue(42);
    await moveTo(view, 17);
    expect(focus).toHaveBeenCalledWith(42);
    await scrim(view);
    // react-native-web throws from findNodeHandle (as importJourneyUI.tsx says); the sheet opens with no call.
    jest.replaceProperty(RN.Platform, 'OS', 'web');
    focus.mockClear();
    handle.mockReset().mockImplementation(() => { throw new Error('findNodeHandle is not supported on web'); });
    await moveTo(view, 12);
    expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Everyone');
    expect(handle).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
  });

  it('E15: on a narrow phone Move up and Move down take a second line rather than cut a word (l3 at 130%)', async () => {
    serve();
    const view = await openEdit();
    await moveTo(view, 17);
    // l3 at 130% draws "Move down" over two lines in its half; one line cut it to "Move do..." at 320 pt.
    const label = (id: string, words: string) => within(view.getByTestId(id)).getByText(words).props.numberOfLines;
    expect([label('move-sheet-up', 'Move up'), label('move-sheet-down', 'Move down')]).toEqual([2, 2]);
  });
});
