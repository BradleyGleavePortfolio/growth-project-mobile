/**
 * LS-COACH-EDIT-LAYOUT-M-1, growth-project-mobile#1318, round 1, B1: a public space made from Edit layout while a move is not
 * saved. New space ends a public Create with popTo('CoachCommunityHome') (its invite sheet), which takes Edit layout away
 * too, so Edit layout's hold asked "Discard edits?" over New space, after the space was made. Red at e1372315; taken in with
 * fix round 1.
 *
 * The harness is CELLayout.test.tsx's own: the real coach Community stack, the HTTP edge mocked.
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

describe('B1: a space made from the foot of Edit layout while a move is not saved', () => {
  const NEW = uuid(40);
  const page = () => ref.getCurrentRoute()?.name;
  const asked = () => (Alert.alert as jest.Mock).mock.calls.map((c) => c[0] as string);
  /** Everyone moved up, New space, a name, who can see it, Create; the server makes it. */
  async function make(who: 'clients' | 'public'): Promise<View> {
    serve();
    mockPost.mockImplementation(async (url: string) => {
      if (url !== `/community/workspaces/${WS}/cohorts`) throw axiosErr(404);
      const row = space(40, 'Open gym talk', { visibility: who, sort_order: 22 });
      served = [...served, row];
      return { data: { cohort: { ...row, created_at: '2026-12-01T00:00:00.000Z' } }, headers: {} };
    });
    const view = await openEdit();
    await menuFor(view, 12);
    await press(view, 'edit-layout-menu-up');
    await press(view, 'edit-layout-new-space');
    await waitFor(() => expect(page()).toBe('CoachCommunityNewSpace'));
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Open gym talk'); });
    await tap(view, 'new-space-next');
    await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
    if (who === 'public') { await tap(view, 'new-space-public'); await tap(view, 'new-space-next'); await act(async () => { await new Promise((r) => setTimeout(r, 450)); }); }
    await tap(view, 'new-space-create');
    await waitFor(() => expect(mockHaptics.success).toHaveBeenCalledTimes(1)); // it was made
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    return view;
  }

  it.each(['clients', 'public'] as const)('%s: made, and the coach is back on Edit layout with the move kept; nothing asks to discard', async (who) => {
    const view = await make(who);
    expect({ page: page(), asked: asked() }).toEqual({ page: 'CoachCommunityEditLayout', asked: [] });
    expect(rows(view).slice(0, 2)).toEqual([uuid(12), uuid(11)]);
    expect(rows(view)).toContain(NEW);
  });

  it('public: whatever is asked, "Keep editing" never leaves the coach on New space with a Create that does nothing', async () => {
    const view = await make('public');
    const buttons = (Alert.alert as jest.Mock).mock.calls[0]?.[2] as { text: string; onPress?: () => void }[] | undefined;
    await act(async () => { buttons?.find((b) => b.text === 'Keep editing')?.onPress?.(); });
    expect({ page: page(), create: view.queryByTestId('new-space-create') !== null }).toEqual({ page: 'CoachCommunityEditLayout', create: false });
  });
});
