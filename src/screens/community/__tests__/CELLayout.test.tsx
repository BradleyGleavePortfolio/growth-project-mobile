/**
 * COACH-EDIT-LAYOUT-M E1 to E37: Edit layout (C6CHAT-S-V2 l1 and l3), drawn by the real coach
 * Community stack with every switch on ([R27]); the server is mocked at b#1272's CONTRACT (7325950774): GET
 * /community/cohorts rows carry parent_id and sort_order, and PATCH /community/workspaces/:id/layout takes { spaces: [{ id,
 * parent_id, sort_order }] } and answers every live space. Done goes through the real coachCommunityApi.saveLayout, so
 * each case reads the exact PATCH body the server gets; the mocked server applies it, as the real one does.
 *
 * Stubbed as in CSLLayers.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names, ids and counts are made up.
 *
 * FIX-CELM-1 (ruling 7420864780): the jest preset's Platform is iOS, so React Native's own Modal runs here in place of
 * the preset's stand-in, and `uikit` plays UIKit after each step (LO B1): a Modal set to hide stays on screen until it
 * is reported gone (onDismiss), a Modal that comes up is reported shown (onShow), and a Modal asked to present while
 * another is still going fails the test, as UIKit refuses that present for good. F1 to F7 are the fix round's rows.
 *
 * 12-27, brought over from growth-project-mobile#1058 (35a7d569) onto the white pages: the page is opened by its route (the
 * row that opens it is the Home's), the saved order is read from the list every coach page reads, and E8 is rewritten:
 * the order of 12-27 says "leaving with changes asks first", where #1058 dropped the moves without a word. New: E16 to E26.
 * Fix round 1 (DECISION 8132031686): the top level draws its spaces first and its sections after them, as the Home and the client's
 * list do (E2, E4, E5, E7 and E21 expect that order now), and E27 to E31.
 * COACH-SPACE-SMALL-M (#ALM-E245, the owner's yes to a way out without saving): E32 to E37, Cancel on an iPhone.
 */
import React from 'react';
import { AccessibilityInfo, Alert, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { coachSpaceTree } from '../coachSpaceTree';
import { forestPop as fp } from '../../../theme/tokens';
import type { CoachCohort } from '../../../api/coachCommunityApi';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const RN = require('react-native') as typeof import('react-native');

// React Native's own Modal, so a Modal set to hide stays on screen until iOS reports it gone (see uikit below).
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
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
/** The Home's own "Edit layout" row is COACH-COMMUNITY-HOME-M's (its sheet behind the name); here the route is opened as that row does. */
async function openEdit(view?: View): Promise<View> {
  const v = view ?? await openHome();
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEditLayout' }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
  await waitFor(() => expect(v.getAllByTestId(/^edit-layout-row-/).length).toBeGreaterThan(0));
  return v;
}
/**
 * The Modal hosts on screen (React Native's own Modal draws one RCTModalHostView each). On iOS a host set to visible
 * false stays until onDismiss; `shown` holds the hosts UIKit has presented.
 */
type ModalHost = { props: { identifier: number; visible?: boolean; onDismiss: () => void; onShow?: () => void } };
const hosts = (view: View): ModalHost[] =>
  view.container.queryAll((n) => typeof n.props.identifier === 'number' && typeof n.props.onDismiss === 'function') as unknown as ModalHost[];
const shown = new Set<number>();
/** Hosts on their way out (hidden, not yet reported gone) and hosts asked to present that UIKit has not shown yet. */
const going = (view: View) => hosts(view).filter((m) => m.props.visible !== true);
const coming = (view: View) => hosts(view).filter((m) => m.props.visible === true && !shown.has(m.props.identifier));
/** UIKit ends a dismissal: each going host is reported gone. */
async function reportGone(view: View) {
  for (const m of going(view)) {
    shown.delete(m.props.identifier);
    await act(async () => { m.props.onDismiss(); });
  }
}
/** UIKit ends a presentation: each coming host is reported shown. */
async function reportShown(view: View) {
  for (const m of coming(view)) {
    shown.add(m.props.identifier);
    await act(async () => { m.props.onShow?.(); });
  }
}
/** UIKit after a step: a present asked while another Modal is going is refused (the test fails); else both settle. */
async function uikit(view: View) {
  for (let i = 0; i < 6; i += 1) {
    const [out, up] = [going(view), coming(view)];
    if (out.length > 0 && up.length > 0) throw new Error('UIKit refuses: a Modal was asked to present while another was still going');
    if (out.length === 0 && up.length === 0) return;
    await reportGone(view);
    await reportShown(view);
  }
}
/**
 * A tap with no time for UIKit to finish anything. `finger`: a finger reaches a button a screen reader cannot (the page
 * beside a sheet sliding away, or a sheet's scrim, which accessibilityViewIsModal hides from a screen reader).
 */
const tap = (view: View, id: string, finger = false) =>
  act(async () => { fireEvent.press(view.getByTestId(id, finger ? { includeHiddenElements: true } : undefined)); });
const press = async (view: View, id: string) => { await tap(view, id); await uikit(view); };
const scrim = async (view: View) => { await tap(view, 'move-sheet-scrim', true); await uikit(view); };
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
/** The order in the list that the Home and every coach page read. */
const listOrder = () => coachSpaceTree(qc.getQueryData<CoachCohort[]>(coachCommunityKeys.cohorts()) ?? []).map((r) => r.cohort.id);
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
  shown.clear();
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('Edit layout (l1)', () => {
  it('E1: every space and section in the order the coach made, each with its options', async () => {
    serve();
    const view = await openEdit();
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
    await tap(view, 'edit-layout-menu-scrim', true);
    await menuFor(view, 20);
    expect([disabled(view, 'edit-layout-menu-up'), disabled(view, 'edit-layout-menu-down')]).toEqual([false, true]);
    await tap(view, 'edit-layout-menu-scrim', true);
    await uikit(view);
    // The last space and the first section are the edges of their kind: no space goes under a section.
    await menuFor(view, 11);
    expect([disabled(view, 'edit-layout-menu-up'), disabled(view, 'edit-layout-menu-down')]).toEqual([false, true]);
    await tap(view, 'edit-layout-menu-scrim', true);
    await uikit(view);
    // A section moves with what it holds.
    await menuFor(view, 13);
    expect([disabled(view, 'edit-layout-menu-up'), disabled(view, 'edit-layout-menu-down')]).toEqual([true, false]);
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
    // A section with two levels goes only where it stays within 3 levels, never into itself. FIX-CELM-1 (LS C2): the
    // section it holds (Deep) counts as two levels, so the level-1 sections Open to all and Coaching corner would put
    // Deep at level 3 with no room; only Top level and its own section now are offered.
    await scrim(view);
    await moveTo(view, 15);
    expect(view.getAllByTestId(/^move-sheet-(top|\d)/).map((n) => n.props.testID)).toEqual(['move-sheet-top', `move-sheet-${uuid(13)}`]);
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
    expect(rows(view)).toEqual([11, 12, 17, 13, 14, 15, 16, 21, 18, 19, 20].map(uuid));
    expect(flat(what(view, 17)).paddingLeft).toBe(16);
    // The scrim closes it with nothing moved.
    await moveTo(view, 12);
    await press(view, `move-sheet-${uuid(20)}`);
    await scrim(view);
    expect(view.queryByTestId('move-sheet')).toBeNull();
    expect(rows(view)).toEqual([11, 12, 17, 13, 14, 15, 16, 21, 18, 19, 20].map(uuid));
  });
});

describe('Done', () => {
  it('E5: one PATCH with only the rows that changed, exactly id, parent_id and sort_order; every page\'s list has the new order', async () => {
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
      { id: uuid(17), parent_id: null, sort_order: 2 },
      { id: uuid(13), parent_id: null, sort_order: 3 },
      { id: uuid(18), parent_id: null, sort_order: 4 },
      { id: uuid(20), parent_id: null, sort_order: 5 },
    ] });
    expect(mockHaptics.success).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(listOrder()).toEqual([12, 11, 17, 13, 14, 15, 16, 21, 18, 19, 20].map(uuid)));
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
    await waitFor(() => expect(listOrder()).toEqual([11, 12, 13, 14, 17, 15, 16, 21, 18, 19, 20].map(uuid)));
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

  // FIX-CELM-1 (LO C1 = LS C4, ruling 7420864780): E7 said "Refresh, then try again." and kept the draft; the page had no
  // refresh. A refusal that means the layout changed elsewhere now re-reads the spaces and shows the server's layout.
  it.each(['community.layout.unknown_space', 'community.layout.invalid_parent'])(
    'E7: a layout refusal (%s) re-reads the spaces, shows the latest layout and says so; the page stays',
    async (code) => {
      serve();
      // Meanwhile, on another phone: Everyone was deleted and Program chat moved to the top level, last.
      mockPatch.mockReset().mockImplementation(async () => {
        served = served.filter((c) => c.id !== uuid(12)).map((c) => (c.id === uuid(14) ? { ...c, parent_id: null, sort_order: 9 } : c));
        throw axiosErr(400, { error: 'Bad Request', code });
      });
      const view = await openEdit();
      await menuFor(view, 17);
      await press(view, 'edit-layout-menu-up');
      const reads = mockGet.mock.calls.filter(([url]) => String(url).split('?')[0] === '/community/cohorts').length;
      await press(view, 'edit-layout-done');
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe('This changed while you were looking at it. The latest layout is shown now.');
      expect(mockGet.mock.calls.filter(([url]) => String(url).split('?')[0] === '/community/cohorts').length).toBe(reads + 1);
      // The draft is the server's layout now: Food questions back in its place, Everyone gone, Program chat at the top.
      expect(rows(view)).toEqual([11, 14, 13, 15, 16, 21, 17, 18, 19, 20].map(uuid));
      expect(mockHaptics.error).toHaveBeenCalledTimes(1);
      expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout');
      expect(view.getByTestId('edit-layout-done').props.accessibilityState).toEqual({ disabled: false, busy: false });
      // Done with nothing moved since goes back with no second call.
      await press(view, 'edit-layout-done');
      await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
      expect(mockPatch).toHaveBeenCalledTimes(1);
    },
  );

  it('E7b: too_deep says the drawn depth line (S2_v1_new), keeps every move and stays (LO C3)', async () => {
    serve();
    mockPatch.mockReset().mockRejectedValue(axiosErr(400, { error: 'Bad Request', code: 'community.layout.too_deep' }));
    const view = await openEdit();
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe('Spaces can sit up to 3 levels deep.');
    expect(rows(view)).toEqual([11, 12, 13, 14, 17, 15, 16, 21, 18, 19, 20].map(uuid));
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout');
    expect(view.getByTestId('edit-layout-done').props.accessibilityState).toEqual({ disabled: false, busy: false });
  });
});

describe('New section and New space (l1 foot)', () => {
  // The page it opens reads `kind` and `levels` with COACH-NEW-SPACE-M; this page's half is what it hands over.
  it('E9: New section opens New space and asks for a section; New space opens it as it is; Back is Edit layout again', async () => {
    serve();
    const view = await openEdit();
    await press(view, 'edit-layout-new-section');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(ref.getCurrentRoute()?.params).toMatchObject({ kind: 'section' });
    await press(view, 'new-space-back');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
    await press(view, 'edit-layout-new-space');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(ref.getCurrentRoute()?.params).not.toHaveProperty('kind');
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

describe('FIX-CELM-1 (ruling 7420864780): one Modal at a time on an iPhone (LO B1, LO C2 and their class)', () => {
  const sheetHere = async (v: View) => { await moveTo(v, 17); await tap(v, 'move-sheet-here'); };
  const sheetScrim = async (v: View) => { await moveTo(v, 17); await tap(v, 'move-sheet-scrim', true); };
  const sheetEscape = async (v: View) => {
    await moveTo(v, 17);
    await act(async () => { fireEvent(v.getByTestId('move-sheet', { includeHiddenElements: true }), 'accessibilityEscape'); });
  };
  const menuUp = async (v: View) => { await menuFor(v, 17); await tap(v, 'edit-layout-menu-up'); };
  const menuScrim = async (v: View) => { await menuFor(v, 17); await tap(v, 'edit-layout-menu-scrim', true); };
  const options = (v: View) => tap(v, `edit-layout-options-${uuid(12)}`, true);
  // Each way a Modal of this page goes away, then (with it still going) the tap that opens the next one. A finger can
  // reach the page as a sheet slides down; a fade covers it, but a second tap or switch control can land.
  const ways: ReadonlyArray<readonly [string, (v: View) => Promise<void>, (v: View) => Promise<void>]> = [
    ['Move to: the menu fades while the Move sheet waits (B1)', (v) => menuFor(v, 12), (v) => tap(v, 'edit-layout-menu-move-to')],
    ['Move here, then Options (C2)', sheetHere, options],
    ["the sheet's scrim, then Options (C2)", sheetScrim, options],
    ["the screen reader's escape on the sheet, then Options (C2)", sheetEscape, options],
    ['Move up from the menu, then Options again', menuUp, options],
    ["the menu's scrim, then Options again", menuScrim, options],
  ];
  it.each(ways)('F1 %s: nothing presents while a Modal is going; once it has gone, the next one shows', async (_name, before, next) => {
    serve();
    const view = await openEdit();
    await before(view);
    const out = going(view);
    await next(view);
    // One Modal is still going (the menu fading or the sheet sliding away), and nothing is asked to present meanwhile.
    expect([going(view).length, coming(view).length]).toEqual([1, 0]);
    expect(out.every((m) => m.props.visible !== true)).toBe(true);
    // iOS reports it gone; the next one comes up, for the row tapped.
    await uikit(view);
    if (view.queryByTestId('edit-layout-menu')) await press(view, 'edit-layout-menu-move-to');
    await waitFor(() => expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Everyone'));
  });

  it('F1 on Android (no onDismiss there): Move to opens the Move sheet at once, and Options right after Move here opens the menu', async () => {
    jest.replaceProperty(RN.Platform, 'OS', 'android');
    serve();
    const view = await openEdit();
    await menuFor(view, 12);
    await tap(view, 'edit-layout-menu-move-to');
    expect(view.getByTestId('move-sheet-title').props.children).toBe('Move Everyone');
    await tap(view, 'move-sheet-here');
    await tap(view, `edit-layout-options-${uuid(17)}`, true);
    expect(view.getByTestId('edit-layout-menu')).toBeTruthy();
  });

  it("F2 (LO N2): the Move sheet's title takes the screen reader's focus once iOS has shown the sheet (onShow), not on mount", async () => {
    serve();
    const view = await openEdit();
    const focus = jest.spyOn(RN.AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined);
    jest.spyOn(RN, 'findNodeHandle').mockReturnValue(42);
    await menuFor(view, 17);
    await tap(view, 'edit-layout-menu-move-to');
    await reportGone(view);
    await waitFor(() => expect(view.getByTestId('move-sheet-title', { includeHiddenElements: true })).toBeTruthy());
    expect(focus).not.toHaveBeenCalled();
    await reportShown(view);
    expect(focus).toHaveBeenCalledWith(42);
  });
});

describe('FIX-CELM-1: New space from Edit layout fits the draft (LO C3)', () => {
  it("F5: New section and New space pass each section's level in the draft", async () => {
    serve();
    const view = await openEdit();
    // Coaching corner, an empty top-level section, into Open to all: level 2 in the draft, still level 1 on the server.
    await moveTo(view, 20);
    await press(view, `move-sheet-${uuid(18)}`);
    await press(view, 'move-sheet-here');
    const levels = { [uuid(13)]: 1, [uuid(15)]: 2, [uuid(21)]: 3, [uuid(18)]: 1, [uuid(20)]: 2 };
    await press(view, 'edit-layout-new-section');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(ref.getCurrentRoute()?.params).toEqual({ kind: 'section', levels });
    await press(view, 'new-space-back');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
    await press(view, 'edit-layout-new-space');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    expect(ref.getCurrentRoute()?.params).toEqual({ levels });
  });
});

describe('FIX-CELM-1: the foot and Done (LS C1, LS C3)', () => {
  const footOf = (view: View) => {
    let foot = (view.getByTestId('edit-layout-new-section') as unknown as Host).parent;
    while (foot && !('borderTopWidth' in ((StyleSheet.flatten(foot.props.style as never) ?? {}) as object))) foot = foot.parent;
    return flat(foot as Host);
  };
  // #1058 stacked at 360 as well: its words were 17 and its icon 22. At the drawn 16 and 20 both fit there, as l1 draws them.
  it.each([[320, 1, 'column'], [360, 1, 'row'], [393, 1, 'row'], [360, 1.3, 'column'], [412, 1.3, 'column'], [440, 1.3, 'column']])(
    'F6 (LS C1): at %i pt and text at %d the foot is a %s: "New section" never wraps in a half (l1 at 100 and 130 percent)',
    async (width, fontScale, direction) => {
      jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: width as number, height: 800, scale: 3, fontScale: fontScale as number });
      serve();
      const view = await openEdit();
      expect(footOf(view).flexDirection ?? 'row').toBe(direction);
    },
  );

  it('F7 (LS C3): while Done saves, the row options, New section and New space are off; a save that ends off the page leaves Done ready', async () => {
    serve();
    const ok = mockPatch.getMockImplementation() as (url: string, body: unknown) => Promise<unknown>;
    let answer: () => void = () => undefined;
    mockPatch.mockImplementation((url: string, body: unknown) => new Promise((resolve) => { answer = () => resolve(ok(url, body)); }));
    const view = await openEdit();
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-up');
    await tap(view, 'edit-layout-done');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    const off = () => [`edit-layout-options-${uuid(12)}`, `edit-layout-options-${uuid(13)}`, 'edit-layout-new-section', 'edit-layout-new-space']
      .map((id) => view.getByTestId(id).props.accessibilityState?.disabled === true);
    expect(off()).toEqual([true, true, true, true]);
    await press(view, `edit-layout-options-${uuid(17)}`);
    expect(view.queryByTestId('edit-layout-menu')).toBeNull();
    await press(view, 'edit-layout-new-space');
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout');
    // Something else takes the coach off the page mid-save (a notification, say): the save ends there, with no Back.
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityNewSpace' }); });
    await act(async () => { answer(); });
    await waitFor(() => expect(mockHaptics.success).toHaveBeenCalledTimes(1));
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityEditLayout'));
    expect(view.getByTestId('edit-layout-done').props.accessibilityState).toEqual({ disabled: false, busy: false });
    expect(off()).toEqual([false, false, false, false]);
    // The move is saved, so Done now goes back with no second call.
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });
});

/**
 * The order of 12-27: "Nothing is saved until Done; leaving with changes asks first". The words are the app's own
 * (AIWorkoutDraftScreen). Back, Android's Back and the iPhone's swipe all go through the same hold.
 */
describe('leaving with moves asks first (order of 12-27; #1058 dropped them without a word)', () => {
  type Ask = [string, string, { text: string; style?: string; onPress?: () => void }[]];
  const asked = () => (Alert.alert as jest.Mock).mock.calls as Ask[];
  const back = () => act(async () => { ref.goBack(); });
  const answer = (text: string) => act(async () => { asked()[asked().length - 1][2].find((b) => b.text === text)?.onPress?.(); });
  const page = () => ref.getCurrentRoute()?.name;
  /** Whether the iPhone itself may finish a swipe back from the page in front. */
  const swipeHeld = (view: View) => {
    const key = ref.getCurrentRoute()?.key;
    const native = view.container.queryAll((n) => n.props?.screenId === key && typeof n.props?.onDismissed === 'function');
    expect(native.length).toBeGreaterThan(0);
    return native[0].props.preventNativeDismiss === true;
  };
  const moveUp = async (view: View, n: number) => { await menuFor(view, n); await press(view, 'edit-layout-menu-up'); };

  it('E8: Back with a move asks; Keep editing keeps every move; Discard leaves, sends nothing and the old order stands', async () => {
    serve();
    const view = await openEdit();
    await moveTo(view, 17);
    await press(view, 'move-sheet-top');
    await press(view, 'move-sheet-here');
    const moved = rows(view);
    expect(swipeHeld(view)).toBe(true);
    await back();
    expect(page()).toBe('CoachCommunityEditLayout');
    expect(asked()).toHaveLength(1);
    expect(asked()[0].slice(0, 2)).toEqual(['Discard edits?', 'Changes that have not been saved will be removed.']);
    expect(asked()[0][2].map((b) => [b.text, b.style])).toEqual([['Keep editing', 'cancel'], ['Discard', 'destructive']]);
    await answer('Keep editing');
    expect(page()).toBe('CoachCommunityEditLayout');
    expect(rows(view)).toEqual(moved);
    await back();
    await answer('Discard');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
    await openEdit(view);
    expect(rows(view)).toEqual(ORDER.map(uuid));
  });

  it('E16: nothing moved, or moved back: Back leaves at once and nothing asks', async () => {
    serve();
    const view = await openEdit();
    expect(swipeHeld(view)).toBe(false);
    await moveUp(view, 12);
    expect(swipeHeld(view)).toBe(true);
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-down');
    expect(swipeHeld(view)).toBe(false);
    await back();
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(asked()).toHaveLength(0);
  });

  it('E17: Done saves and leaves, and nothing asks; opened again, Back leaves at once', async () => {
    serve();
    const view = await openEdit();
    await moveUp(view, 12);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    await openEdit(view);
    expect(rows(view).slice(0, 2)).toEqual([uuid(12), uuid(11)]);
    await back();
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(asked()).toHaveLength(0);
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it('E18: while Done saves, Back waits without a question; a second tap on Done sends nothing; a failed save keeps the moves, then Back asks', async () => {
    serve();
    let fail: () => void = () => undefined;
    mockPatch.mockReset().mockImplementation(() => new Promise((_, reject) => { fail = () => reject(axiosErr(503)); }));
    const view = await openEdit();
    await moveUp(view, 12);
    const moved = rows(view);
    await tap(view, 'edit-layout-done');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(view.getByTestId('edit-layout-done').props.accessibilityState).toEqual({ disabled: true, busy: true });
    await tap(view, 'edit-layout-done');
    await back();
    expect([page(), asked().length, swipeHeld(view)]).toEqual(['CoachCommunityEditLayout', 0, true]);
    await act(async () => { fail(); });
    await waitFor(() => expect(asked()).toHaveLength(1)); // why it was not saved
    expect(asked()[0][0]).not.toBe('Discard edits?');
    expect(rows(view)).toEqual(moved);
    expect(mockPatch).toHaveBeenCalledTimes(1);
    await back();
    expect(asked().map((a) => a[0])[1]).toBe('Discard edits?');
    expect(page()).toBe('CoachCommunityEditLayout');
  });

  it('E26: two fingers at once: a row menu opened as Done was pressed moves nothing while Done saves', async () => {
    serve();
    mockPatch.mockReset().mockImplementation(() => new Promise(() => undefined));
    const view = await openEdit();
    await moveUp(view, 12);
    const moved = rows(view);
    await menuFor(view, 17);
    await tap(view, 'edit-layout-done', true);
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    await press(view, 'edit-layout-menu-up');
    expect(rows(view)).toEqual(moved);
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it("E25: the page draws no Back, so a screen reader's escape is its Back: it leaves, and asks first when something moved", async () => {
    serve();
    const view = await openEdit();
    const escape = () => act(async () => { fireEvent(view.getByTestId('edit-layout-page'), 'accessibilityEscape'); });
    await moveUp(view, 12);
    await escape();
    expect([page(), asked().length]).toEqual(['CoachCommunityEditLayout', 1]);
    await answer('Discard');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    await openEdit(view);
    await escape();
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(asked()).toHaveLength(1);
  });

  it('E19: Back pressed while Done saves is not remembered: the saved page leaves once, to the page under it', async () => {
    serve();
    const ok = mockPatch.getMockImplementation() as (url: string, body: unknown) => Promise<unknown>;
    let save: () => void = () => undefined;
    mockPatch.mockImplementation((url: string, body: unknown) => new Promise((resolve) => { save = () => resolve(ok(url, body)); }));
    const view = await openEdit();
    await moveUp(view, 12);
    await tap(view, 'edit-layout-done');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    await back();
    await back();
    await act(async () => { save(); });
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(asked()).toHaveLength(0);
  });

  it('E32 (#ALM-E245): Cancel is the way of Back: nothing moved, the page closes; something moved, "Discard edits?" first, once', async () => {
    serve();
    const view = await openEdit();
    await press(view, 'edit-layout-cancel');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(asked()).toHaveLength(0);
    await openEdit(view);
    await moveUp(view, 12);
    const moved = rows(view);
    await press(view, 'edit-layout-cancel');
    expect(page()).toBe('CoachCommunityEditLayout');
    expect(asked()).toHaveLength(1);
    expect(asked()[0].slice(0, 2)).toEqual(['Discard edits?', 'Changes that have not been saved will be removed.']);
    expect(asked()[0][2].map((b) => b.text)).toEqual(['Keep editing', 'Discard']);
    await answer('Keep editing');
    expect(rows(view)).toEqual(moved);
    await press(view, 'edit-layout-cancel');
    await answer('Discard');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
    await openEdit(view);
    expect(rows(view)).toEqual(ORDER.map(uuid));
  });

  it('E33: while Done saves Cancel is off, like Done, and a tap on it does nothing; a failed save brings both back', async () => {
    serve();
    let fail: () => void = () => undefined;
    mockPatch.mockReset().mockImplementation(() => new Promise((_, reject) => { fail = () => reject(axiosErr(503)); }));
    const view = await openEdit();
    await moveUp(view, 12);
    expect(disabled(view, 'edit-layout-cancel')).toBe(false);
    await tap(view, 'edit-layout-done');
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(disabled(view, 'edit-layout-cancel')).toBe(true);
    expect(flat(view.getByTestId('edit-layout-cancel')).opacity).toBe(flat(view.getByTestId('edit-layout-done')).opacity);
    const haptics = mockHaptics.softImpact.mock.calls.length;
    await tap(view, 'edit-layout-cancel');
    expect([page(), asked().length, mockHaptics.softImpact.mock.calls.length]).toEqual(['CoachCommunityEditLayout', 0, haptics]);
    await act(async () => { fail(); });
    await waitFor(() => expect(asked()).toHaveLength(1)); // why it was not saved
    expect([disabled(view, 'edit-layout-cancel'), disabled(view, 'edit-layout-done')]).toEqual([false, false]);
  });
});

describe('a newer list while the page is open', () => {
  const newer = async (list: Row[]) => {
    served = list;
    await act(async () => { await qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); });
  };
  /** Another phone put Everyone first. */
  const elsewhere = () => LAYERS().map((c) => (c.id === uuid(12) ? { ...c, sort_order: 0 } : c.id === uuid(11) ? { ...c, sort_order: 1 } : c));

  it('E20: nothing moved here: the new order stands whole, is not taken for a move of this coach, and Done sends nothing', async () => {
    serve();
    const view = await openEdit();
    await newer(elsewhere());
    await waitFor(() => expect(rows(view)).toEqual([12, 11, ...ORDER.slice(2)].map(uuid)));
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(Alert.alert).not.toHaveBeenCalled();
    await openEdit(view);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('E21: a move made here stays when a space made meanwhile comes in, last among the spaces', async () => {
    serve();
    const view = await openEdit();
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await newer([...LAYERS(), space(30, 'Food on the go', { sort_order: 9 })]);
    await waitFor(() => expect(rows(view)).toEqual([11, 12, 30, 13, 14, 17, 15, 16, 21, 18, 19, 20].map(uuid)));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    expect(patchBody().spaces.map((r: Row) => r.id)).toEqual([30, 13, 18, 20, 17, 15].map(uuid)); // the top level's own order too: the server had 30 last
  });
});

describe('fix round 1 (DECISION 8132031686)', () => {
  const page = () => ref.getCurrentRoute()?.name;
  const asked = () => (Alert.alert as jest.Mock).mock.calls.map((c) => c[0] as string);
  /** Morning Mobility's section was numbered first of all, over Announcements. */
  const mixed = () => LAYERS().map((c) => (c.id === uuid(18) ? { ...c, sort_order: -1 } : c));

  it('E27: an old order with a section over the spaces is shown as everybody sees it; that alone asks nothing and sends nothing', async () => {
    serve(mixed());
    const view = await openEdit();
    expect(rows(view)).toEqual([11, 12, 18, 19, 13, 14, 15, 16, 21, 17, 20].map(uuid));
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    await openEdit(view);
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect([asked().length, mockPatch.mock.calls.length]).toEqual([0, 0]);
    // The next Done that saves a move, here one inside a section, saves this order with it.
    await openEdit(view);
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(patchBody().spaces.filter((r: Row) => r.parent_id === null).map((r: Row) => [r.id, r.sort_order]))
      .toEqual([[uuid(18), 2], [uuid(13), 3]]);
    await waitFor(() => expect(listOrder()).toEqual([11, 12, 18, 19, 13, 14, 17, 15, 16, 21, 20].map(uuid)));
  });

  it('E28: a space moved into a folded section opens it, and every section it sits in', async () => {
    serve();
    const view = await openEdit();
    await press(view, `edit-layout-section-${uuid(15)}`);
    await press(view, `edit-layout-section-${uuid(13)}`);
    await press(view, `edit-layout-section-${uuid(18)}`);
    expect(rows(view)).toEqual([11, 12, 13, 18, 20].map(uuid));
    await moveTo(view, 12);
    await press(view, `move-sheet-${uuid(15)}`);
    await press(view, 'move-sheet-here');
    expect(rows(view)).toEqual([11, 13, 14, 15, 16, 21, 12, 17, 18, 20].map(uuid)); // Open to all stays folded
    expect(what(view, 15).props.accessibilityState).toEqual({ expanded: true });
  });

  it('E29: a move is told aloud, once, with the name and its new place; on an iPhone once the window has gone', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    say.mockClear(); // the preset's stand-in keeps the calls of the cases before
    const said = () => say.mock.calls.map((c) => c[0]);
    serve();
    const view = await openEdit();
    await menuFor(view, 12);
    await tap(view, 'edit-layout-menu-up');
    expect(said()).toEqual([]); // the menu still slides away: the screen reader would drop the words
    await uikit(view);
    expect(said()).toEqual(['Everyone, now 1 of 2.']);
    // In the Move sheet, which stays: at once.
    await moveTo(view, 17);
    await press(view, 'move-sheet-up');
    expect(said()).toEqual(['Everyone, now 1 of 2.', 'Food questions, now 2 of 3 in Spring 8-week program.']);
    await press(view, `move-sheet-${uuid(18)}`);
    await press(view, 'move-sheet-here');
    expect(said().slice(2)).toEqual(['Food questions, now 2 of 2 in Open to all.']);
    // A section among the sections.
    await menuFor(view, 20);
    await press(view, 'edit-layout-menu-up');
    expect(said().slice(3)).toEqual(['Coaching corner, now 2 of 3.']);
    // Nothing moved, nothing said: the place it already has, and a sheet that is only closed.
    await moveTo(view, 17);
    await press(view, 'move-sheet-here');
    await moveTo(view, 17);
    await scrim(view);
    expect(said()).toHaveLength(4);
  });

  it('E30: on Android, where a window goes at once, the move is told once too', async () => {
    jest.replaceProperty(RN.Platform, 'OS', 'android');
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    say.mockClear(); // the preset's stand-in keeps the calls of the cases before
    serve();
    const view = await openEdit();
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-up');
    expect(say.mock.calls).toEqual([['Everyone, now 1 of 2.']]);
  });

  it('E31: a save that landed and whose answer was lost: the list is read again, so the Home has what the clients have and nothing asks', async () => {
    serve();
    const landed = mockPatch.getMockImplementation() as (url: string, body: unknown) => Promise<unknown>;
    mockPatch.mockImplementation(async (url: string, body: unknown) => {
      await landed(url, body);
      throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    });
    const view = await openEdit();
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-up');
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(asked()).toHaveLength(1)); // why there was no answer
    await waitFor(() => expect(listOrder().slice(0, 2)).toEqual([uuid(12), uuid(11)]));
    expect(page()).toBe('CoachCommunityEditLayout');
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    expect(asked()).toHaveLength(1);
  });
});

describe('the look: white pages, sage for the one line (#DYN-E101, GOAL 13)', () => {
  const up = (node: unknown, has: string): Record<string, unknown> => {
    for (let p = node as Host | null; p; p = p.parent) {
      const f = (StyleSheet.flatten(p.props.style as never) ?? {}) as Record<string, unknown>;
      if (f[has] !== undefined) return f;
    }
    throw new Error(`nothing above it has ${has}`);
  };

  it.each([['ios', 'center'], ['android', 'left']])('E22: on %s the title stands %s, 17 on 21, in the bar with Done, 44 high', async (os, side) => {
    jest.replaceProperty(RN.Platform, 'OS', os as 'ios');
    serve();
    const view = await openEdit();
    expect(flat(view.getByTestId('edit-layout-title'))).toMatchObject({ fontSize: 17, lineHeight: 21, textAlign: side, color: fp.ink });
    expect(flat(view.getByTestId('edit-layout-done')).minHeight).toBe(44);
    expect(flat(within(view.getByTestId('edit-layout-done')).getByText('Done'))).toMatchObject({ fontSize: 16, color: fp.forest });
  });

  it('E34 (#ALM-E245): on an iPhone Cancel is the twin of Done, and a screen reader hears "Cancel, button", the title, then Done', async () => {
    serve();
    const view = await openEdit();
    const [cancel, done] = ['cancel', 'done'].map((n) => view.getByTestId(`edit-layout-${n}`));
    expect([cancel.props.accessibilityRole, cancel.props.accessibilityLabel]).toEqual(['button', 'Cancel']);
    expect(flat(cancel)).toEqual(flat(done)); // the height of touch and the 12 at each side
    expect(flat(within(cancel).getByText('Cancel'))).toEqual(flat(within(done).getByText('Done')));
    expect(view.getAllByTestId(/^edit-layout-(cancel|title|done)$/).map((n) => n.props.testID)).toEqual(['edit-layout-cancel', 'edit-layout-title', 'edit-layout-done']);
  });

  it('E35: both ends of the bar are as wide as the wider word, so the title stands in the middle, and Done stays at the edge', async () => {
    serve();
    const view = await openEdit();
    const laid = (id: string, width: number) => act(async () => { fireEvent(view.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } } }); });
    await laid('edit-layout-done', 65);
    await laid('edit-layout-cancel', 78);
    expect(up(view.getByTestId('edit-layout-cancel'), 'minWidth').minWidth).toBe(78);
    expect(up(view.getByTestId('edit-layout-done'), 'minWidth')).toMatchObject({ minWidth: 78, alignItems: 'flex-end' });
  });

  // Inter 600: "Cancel" 53.8 and "Done" 40.6 at 16, "Edit layout" 86.7 at 17. Round the words: 8 and 12 at each end, 12 and 4 beside the title.
  it.each([[320, 1], [320, 2], [320, 3.1], [360, 1.3], [360, 2], [393, 1], [393, 2], [440, 2], [440, 3.1]])(
    'E36: at %i wide and text at %d the three words stand on one line and none runs into another; what gives way is their growth, together',
    async (width, fontScale) => {
      jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width, height: 852, scale: 3, fontScale });
      serve();
      const view = await openEdit();
      const words = [within(view.getByTestId('edit-layout-cancel')).getByText('Cancel'), view.getByTestId('edit-layout-title'), within(view.getByTestId('edit-layout-done')).getByText('Done')];
      const most = words.map((w) => w.props.maxFontSizeMultiplier as number);
      expect(new Set(most).size).toBe(1);
      const grown = Math.min(fontScale, most[0]);
      expect(grown).toBeGreaterThanOrEqual(1);
      const end = 8 + 12 + 53.8 * grown + 12 + 4;
      expect(2 * end + 86.7 * grown).toBeLessThanOrEqual(width);
      // No more than it must: the words are as large as the text setting, or as large as the line holds.
      if (grown < fontScale) expect(2 * end + 86.7 * grown).toBeGreaterThan(width - 6);
    },
  );

  it('E37: Android has its own Back: no Cancel, the left side stays empty, the title grows with the text setting', async () => {
    jest.replaceProperty(RN.Platform, 'OS', 'android' as 'ios');
    serve();
    const view = await openEdit();
    expect(view.queryByTestId('edit-layout-cancel')).toBeNull();
    expect(view.queryByText('Cancel')).toBeNull();
    expect(view.getByTestId('edit-layout-title').props.maxFontSizeMultiplier).toBeUndefined();
    expect(within(view.getByTestId('edit-layout-done')).getByText('Done').props.maxFontSizeMultiplier).toBeUndefined();
  });

  it('E23: the page, the foot and the Move sheet are white, the visibility line is sage, and no cream stands on them', async () => {
    serve();
    const view = await openEdit();
    expect(up(view.getByTestId('edit-layout'), 'backgroundColor').backgroundColor).toBe('#FFFDF8');
    expect(up(view.getByTestId('edit-layout-new-section'), 'borderTopWidth')).toMatchObject({ borderTopWidth: 1, borderTopColor: fp.sageLine });
    await moveTo(view, 17);
    expect(flat(view.getByTestId('move-sheet')).backgroundColor).toBe('#FFFDF8');
    const note = flat(view.getByTestId('move-sheet-note'));
    expect(note).toMatchObject({ backgroundColor: '#E0EBE4', borderRadius: 16 });
    expect(note.borderLeftWidth).toBeUndefined();
  });

  it('E24: every button is 44 high or more, and a row names its space once, with who sees it', async () => {
    serve();
    const view = await openEdit();
    const high = (id: string) => { const f = flat(view.getByTestId(id)); return Number(f.minHeight ?? f.height); };
    const seen = [`edit-layout-options-${uuid(12)}`, `edit-layout-section-${uuid(13)}`, 'edit-layout-done', 'edit-layout-new-section', 'edit-layout-new-space'];
    expect(seen.map(high).every((h) => h >= 44)).toBe(true);
    expect([11, 13, 14, 19].map((n) => what(view, n).props.accessibilityLabel)).toEqual(
      ['Announcements, Clients', 'Spring 8-week program, Package', 'Program chat', 'Morning Mobility']);
    await menuFor(view, 17);
    expect(['edit-layout-menu-move-to', 'edit-layout-menu-up', 'edit-layout-menu-down'].map(high).every((h) => h >= 44)).toBe(true);
    await press(view, 'edit-layout-menu-move-to');
    expect(['move-sheet-top', `move-sheet-${uuid(13)}`, 'move-sheet-up', 'move-sheet-down', 'move-sheet-here'].map(high).every((h) => h >= 44)).toBe(true);
  });
});
