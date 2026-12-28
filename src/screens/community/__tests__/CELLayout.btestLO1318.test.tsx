/**
 * Seat LO, round 1 of growth-project-mobile#1318 (AUDIT 8131850567), taken in with fix round 1.
 * New space, opened from Edit layout's own foot, leaves a public space with popTo(Home), past Edit layout. With a move not
 * saved, Edit layout under it holds that and asks "Discard edits?" over New space, whose button is then dead.
 * B3 and B4 were red at e1372315. The harness is CELLayout.test.tsx's.
 */
import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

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
const rows = (view: View) => view.getAllByTestId(/^edit-layout-row-/).map((n) => (n.props.testID as string).slice('edit-layout-row-'.length));
const menuFor = async (view: View, n: number) => {
  await press(view, `edit-layout-options-${uuid(n)}`);
  await waitFor(() => expect(view.getByTestId('edit-layout-menu')).toBeTruthy());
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

type Ask = [string, string, { text: string; style?: string; onPress?: () => void }[] | undefined];
const asked = () => (Alert.alert as jest.Mock).mock.calls as Ask[];
const page = () => ref.getCurrentRoute()?.name;
/** The server makes the space, last of all, as b#1272 does. */
function serveCreate() {
  mockPost.mockImplementation(async (_url: string, body: { name: string; kind?: string; visibility?: string; parent_id?: string }) => {
    const row = space(40, body.name, { kind: body.kind ?? 'chat', visibility: body.visibility ?? 'clients', parent_id: body.parent_id ?? null,
      sort_order: Math.max(...served.map((c) => c.sort_order)) + 1, created_at: '2026-12-27T20:00:00.000Z' });
    served = [...served, row];
    return { data: { cohort: row }, headers: {} };
  });
}
async function newSpace(view: View, name: string, isPublic: boolean) {
  await press(view, 'edit-layout-new-space');
  await waitFor(() => expect(page()).toBe('CoachCommunityNewSpace'));
  await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), name); });
  await press(view, 'new-space-next');
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  if (isPublic) { await press(view, 'new-space-public'); await press(view, 'new-space-next'); await act(async () => { await new Promise((r) => setTimeout(r, 450)); }); }
  await press(view, 'new-space-create');
  await waitFor(() => expect(mockPost).toHaveBeenCalled());
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}

const MOVED = [11, 12, 13, 14, 17, 15, 16, 21, 18, 19, 20];

describe('New space from Edit layout, with a move not saved', () => {
  it('B1: a space for all clients: back on Edit layout, the move and the new space both there, nothing asked', async () => {
    serve(); serveCreate();
    const view = await openEdit();
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await newSpace(view, 'Recipes', false);
    expect([page(), asked().length]).toEqual(['CoachCommunityEditLayout', 0]);
    expect(rows(view)).toEqual([11, 12, 40, ...MOVED.slice(2)].map(uuid)); // last among the spaces (point 2 of the DECISION)
  });

  it('B2: a public space with nothing moved: the Home, nothing asked', async () => {
    serve(); serveCreate();
    const view = await openEdit();
    await newSpace(view, 'Open mobility', true);
    expect([page(), asked().length]).toEqual(['CoachCommunityHome', 0]);
  });

  it('B3: a public space with a move not saved: the coach is not told that changes will be removed right after it was made', async () => {
    serve(); serveCreate();
    const view = await openEdit();
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await newSpace(view, 'Open mobility', true);
    expect(asked().map((a) => a[0])).toEqual([]);
  });

  it('B4: the same: New space does not stay in front with a green button that does nothing', async () => {
    serve(); serveCreate();
    const view = await openEdit();
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await newSpace(view, 'Open mobility', true);
    // "Keep editing" only closes the phone's window: this is the page the coach is left on.
    expect(page()).not.toBe('CoachCommunityNewSpace');
  });

  it('B5: the same: Edit layout has the move and the new space, and Done saves both', async () => {
    serve(); serveCreate();
    const view = await openEdit();
    await menuFor(view, 17);
    await press(view, 'edit-layout-menu-up');
    await newSpace(view, 'Open mobility', true);
    expect(page()).toBe('CoachCommunityEditLayout');
    expect(rows(view)).toEqual([11, 12, 40, ...MOVED.slice(2)].map(uuid));
    await press(view, 'edit-layout-done');
    await waitFor(() => expect(page()).toBe('CoachCommunityHome'));
    const sent = mockPatch.mock.calls.map(([, body]) => (body as { spaces: Row[] }).spaces.map((r) => r.id));
    expect(sent).toEqual([[40, 13, 18, 20, 17, 15].map(uuid)]);
    expect(asked()).toHaveLength(0);
  });
});
