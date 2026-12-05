/**
 * COACH-SPACE-LAYERS-M L1 to L7 (the Home, C6CHAT-S-V2 k01) and S1 to S7 (New space, v1 and v2), drawn by the real coach
 * Community stack with every switch on ([R27]); the server is mocked at b#1272's CONTRACT (7325950774): GET
 * /community/cohorts rows carry parent_id and sort_order, and the create body takes parent_id. The create goes through the
 * real useCreateCohort and coachCommunityApi.createCohort, so each case reads the exact POST body the server gets.
 *
 * FIX-CSLM-1 (OPERATOR RULING 7360908084): L8 and L9 (C3, a space made inside a folded section, or with SPACES folded,
 * is in view on return), S8 (LS C1, the picker's levels as l3 draws them) and S9 (LO N1 / LS C2, no Section inside a
 * second-level section).
 *
 * FIX-CSLM-2 (203-D73, owner #ALM-E59; OPERATOR NOTE 7387264141): P1 to P7, the v3 frame "Inside a package section,
 * Next opens the package pick". The list rows carry package_ids as COACH-LIST-PACKAGE-IDS-BE gives them to the coach
 * (string[], null, or absent before that server row deploys); the panel's number is client_count from
 * COMMUNITY-PACKAGE-REACH-BE (b#1277, CONTRACT 7360510188): GET /community/workspaces/:workspaceId/package-reach.
 *
 * FIX-CSLM-3 (OPERATOR RULING 7426891877, LO B1 = LS C1): a package section's ticks stay in it. LO's B-TEST (the top
 * level; a clients section) and X1 to X3, every other way out of a package section: INSIDE moved, the section deleted
 * elsewhere or no longer a package section on any step, All my clients on step 2, and back inside the same section.
 *
 * Stubbed as in D10CCoachHome.test.tsx: the HTTP edge, the theme, icons, the device store, the signed-in coach, haptics,
 * the terms gate and the stack's other pages. Names, ids and counts are made up.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, defaultScheduler, notifyManager } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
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
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (modulePath.endsWith('/CoachSpacesHomeScreen') || modulePath.endsWith('/CoachNewSpaceScreen')) continue;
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
const { coachCommunityKeys } = require('../../../hooks/useCoachCommunity');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const space = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0,
  parent_id: null, sort_order: 0, ...extra,
});
// k01's layers, listed by the server in an order that is not the tree's (siblings follow sort_order), plus a clients
// section (20), a second-level section's own section (21, level 3: nothing more can go inside it).
const LAYERS = [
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
const TREE = [['space', 11], ['space', 12], ['section', 13], ['space', 14], ['section', 15], ['space', 16], ['section', 21],
  ['space', 17], ['section', 18], ['space', 19], ['section', 20]].map(([k, n]) => `coach-home-${k}-${uuid(n as number)}`);
const pkg = (id: string, name: string) => ({
  id, name, status: 'active', archived_at: null, published_at: '2026-10-01T00:00:00.000Z', amount_cents: 9900, currency: 'usd',
  billing_interval: 'month', billing_interval_count: 1, subscriber_count: 24, monthly_revenue_cents: 237600,
});
const PACKAGES = [pkg('pkg-spring', 'Spring 8-week plan'), pkg('pkg-strength', 'Strength 1:1')];
const axiosErr = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
let http: Record<string, unknown> = {};
function serve(cohorts: unknown[] = LAYERS) {
  http = { '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts },
    '/v1/coach/packages': { packages: PACKAGES } };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    return { data: http[key], headers: {} };
  });
}
const created = (name: string) => ({ data: { cohort: { id: uuid(40), workspace_id: WS, name, created_at: '2026-12-01T00:00:00.000Z' } } });

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
async function openHome(): Promise<View> {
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
  return view;
}
async function openNewSpace(): Promise<View> {
  const view = await openHome();
  await act(async () => { fireEvent.press(view.getByTestId('coach-home-new-space')); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
  return view;
}
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const tree = (view: View) => view.getAllByTestId(/^coach-home-(space|section)-/).map((n) => n.props.testID as string);
const tagOf = (view: View, id: string) =>
  within(view.getByTestId(id)).queryByTestId('coach-home-tag', { includeHiddenElements: true });
function iconsIn(scope: unknown, out: unknown[] = []): unknown[] {
  const node = scope as { type?: unknown; props?: Record<string, unknown>; children?: unknown[] } | null;
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'Icon') out.push(node.props?.name);
  for (const child of node.children ?? []) iconsIn(child, out);
  return out;
}
const title = (view: View) => view.getByTestId('new-space-title').props.children;
async function pickInside(view: View, n: number | 'top') {
  await press(view, 'new-space-inside');
  await waitFor(() => expect(view.getByTestId('new-space-inside-sheet')).toBeTruthy());
  await press(view, n === 'top' ? 'new-space-inside-top' : `new-space-inside-${uuid(n)}`);
  await waitFor(() => expect(view.queryByTestId('new-space-inside-sheet')).toBeNull());
}
const postBody = () => {
  expect(mockPost).toHaveBeenCalledTimes(1);
  return mockPost.mock.calls[0][1];
};

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset().mockImplementation(async (_url: string, body: { name: string }) => created(body.name));
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('the Home (k01): sections, nesting and tags', () => {
  it('L1: SPACES lists the tree: each section a header, its spaces and sections under it, siblings by sort_order', async () => {
    serve();
    const view = await openHome();
    expect(tree(view)).toEqual(TREE);
  });

  it('L2: a section header is the eyebrow in capitals with its chevron and tag, a button with its open state', async () => {
    serve();
    const view = await openHome();
    const header = view.getByTestId(`coach-home-section-${uuid(13)}`);
    expect(header.props.accessibilityRole).toBe('button');
    expect(header.props.accessibilityLabel).toBe('Spring 8-week program, Package');
    expect(header.props.accessibilityState).toEqual({ expanded: true });
    expect(flat(within(header).getByText('Spring 8-week program')).textTransform).toBe('uppercase');
    expect(iconsIn(header)).toEqual(['chevron-down', 'cube-outline']);
    // A nested section with its section's visibility: no tag, so its name alone.
    expect(view.getByTestId(`coach-home-section-${uuid(15)}`).props.accessibilityLabel).toBe('Weekly check-ins');
  });

  it('L3: each level steps in 18 pt: spaces and section headers 14, 32, 50 (after the 4 pt fresh edge)', async () => {
    serve();
    const view = await openHome();
    const left = (k: string, n: number) => flat(view.getByTestId(`coach-home-${k}-${uuid(n)}`)).paddingLeft;
    expect([left('space', 12), left('space', 14), left('space', 16)]).toEqual([14, 32, 50]);
    expect([left('section', 13), left('section', 15), left('section', 21)]).toEqual([14, 32, 50]);
  });

  it('L4: tags only on sections and top-level spaces (a nested row like its section has none)', async () => {
    serve();
    const view = await openHome();
    const tagged = TREE.filter((id) => tagOf(view, id) !== null);
    expect(tagged).toEqual([11, 12, 13, 18, 20].map((n) => TREE.find((id) => id.endsWith(uuid(n))) as string));
    expect(view.getByTestId(`coach-home-space-${uuid(14)}`).props.accessibilityLabel).toBe('Program chat');
    expect(view.getByTestId(`coach-home-space-${uuid(19)}`).props.accessibilityLabel).toBe('Morning Mobility, 212 members');
  });

  it('L5: a header folds its own rows and nothing else; a second tap opens them; no page opens', async () => {
    serve();
    const view = await openHome();
    await press(view, `coach-home-section-${uuid(15)}`);
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    expect(tree(view)).toEqual(TREE.filter((id) => !id.endsWith(uuid(16)) && !id.endsWith(uuid(21))));
    const folded = view.getByTestId(`coach-home-section-${uuid(15)}`);
    expect(folded.props.accessibilityState).toEqual({ expanded: false });
    expect(iconsIn(folded)).toEqual(['chevron-forward']);
    await press(view, `coach-home-section-${uuid(13)}`);
    expect(tree(view)).toEqual(TREE.filter((id) => ![14, 15, 16, 21, 17].some((n) => id.endsWith(uuid(n)))));
    await press(view, `coach-home-section-${uuid(13)}`);
    expect(tree(view)).toEqual(TREE.filter((id) => !id.endsWith(uuid(16)) && !id.endsWith(uuid(21))));
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  });

  it('L6: a space whose section is not listed sits at the top level; nothing the server listed is hidden', async () => {
    serve([...LAYERS, space(30, 'Lost', { parent_id: uuid(99), sort_order: 9 })]);
    const view = await openHome();
    const lost = view.getByTestId(`coach-home-space-${uuid(30)}`);
    expect(flat(lost).paddingLeft).toBe(14);
    expect(tree(view)).toHaveLength(LAYERS.length + 1);
  });

  it('L7: a server without layers (no parent_id, no sort_order): rows in its order at the top level; a section still shows', async () => {
    const old = LAYERS.map(({ parent_id: _p, sort_order: _s, ...c }) => c);
    serve(old);
    const view = await openHome();
    expect(tree(view)).toEqual(old.map((c) => `coach-home-${c.kind === 'section' ? 'section' : 'space'}-${c.id}`));
    expect(view.getByTestId(`coach-home-space-${uuid(14)}`).props.accessibilityLabel).toBe('Program chat, Package');
  });

  it('L8 (FIX-CSLM-1 C3): a space made inside a folded section is in view on return; a fold elsewhere stays', async () => {
    serve();
    // The server lists the new space in the section it was made in.
    mockPost.mockReset().mockImplementation(async (_url: string, body: { name: string; parent_id?: string }) => {
      http['/community/cohorts'] = { cohorts: [...LAYERS, space(40, body.name, { visibility: 'package', parent_id: body.parent_id ?? null, sort_order: 9 })] };
      return created(body.name);
    });
    const view = await openHome();
    for (const n of [15, 13, 18]) await press(view, `coach-home-section-${uuid(n)}`);
    expect(tree(view)).toEqual(TREE.filter((id) => ![14, 15, 16, 21, 17, 19].some((n) => id.endsWith(uuid(n)))));
    await press(view, 'coach-home-new-space');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, 15);
    await press(view, 'new-space-next');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
    await press(view, 'new-space-pkg-pkg-spring');
    await press(view, 'new-space-create');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    const made = await waitFor(() => view.getByTestId(`coach-home-space-${uuid(40)}`));
    expect(flat(made).paddingLeft).toBe(50);
    // Its section and the section above it are open again; Open to all stays folded.
    expect(view.getByTestId(`coach-home-section-${uuid(13)}`).props.accessibilityState).toEqual({ expanded: true });
    expect(view.getByTestId(`coach-home-section-${uuid(15)}`).props.accessibilityState).toEqual({ expanded: true });
    expect(view.getByTestId(`coach-home-section-${uuid(18)}`).props.accessibilityState).toEqual({ expanded: false });
    expect(view.queryByTestId(`coach-home-space-${uuid(19)}`)).toBeNull();
  });

  it('L9 (FIX-CSLM-1 C3, its class): with SPACES folded, a space made at the top level is in view on return', async () => {
    serve();
    mockPost.mockReset().mockImplementation(async (_url: string, body: { name: string }) => {
      http['/community/cohorts'] = { cohorts: [...LAYERS, space(40, body.name, { sort_order: 9 })] };
      return created(body.name);
    });
    const view = await openHome();
    await press(view, 'coach-home-spaces');
    expect(view.queryAllByTestId(/^coach-home-(space|section)-/)).toHaveLength(0);
    await press(view, 'coach-home-new-space');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-create');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome'));
    await waitFor(() => expect(view.getByTestId(`coach-home-space-${uuid(40)}`)).toBeTruthy());
    expect(view.getByTestId('coach-home-spaces').props.accessibilityState).toEqual({ expanded: true });
  });
});

describe('New space (v1, v2): Section, Inside and the smart default', () => {
  it('S1: v1 offers a third kind, Section, with its line; it is one of the radio group', async () => {
    serve();
    const view = await openNewSpace();
    const section = view.getByTestId('new-space-kind-section');
    expect(section.props.accessibilityLabel).toBe('Section, A space that holds spaces. It has no chat of its own.');
    expect(section.props.accessibilityState).toEqual({ checked: false });
    expect(iconsIn(section)).toContain('layers-outline');
    await press(view, 'new-space-kind-section');
    expect(view.getByTestId('new-space-kind-section').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: false });
  });

  it('S2: INSIDE shows Top level with a folder and a chevron, and the depth line under it', async () => {
    serve();
    const view = await openNewSpace();
    expect(view.getByText('Inside')).toBeTruthy();
    const inside = view.getByTestId('new-space-inside');
    expect(inside.props.accessibilityRole).toBe('button');
    expect(inside.props.accessibilityLabel).toBe('Inside, Top level');
    expect(within(inside).getByText('Top level')).toBeTruthy();
    expect(iconsIn(inside)).toEqual(['folder-outline', 'chevron-forward']);
    expect(view.getByText('Spaces can sit up to 3 levels deep.')).toBeTruthy();
  });

  it('S3: the picker (l3 look) lists Top level and the sections a space can sit in, indented; a pick closes it', async () => {
    serve();
    const view = await openNewSpace();
    await press(view, 'new-space-inside');
    const sheet = await waitFor(() => view.getByTestId('new-space-inside-sheet'));
    expect(within(sheet).getByText('Put it inside')).toBeTruthy();
    const options = within(sheet).getAllByTestId(/^new-space-inside-(top|\d)/).map((n) => n.props.testID);
    expect(options).toEqual(['new-space-inside-top', ...[13, 15, 18, 20].map((n) => `new-space-inside-${uuid(n)}`)]);
    expect(view.getByTestId('new-space-inside-top').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId(`new-space-inside-${uuid(15)}`).props.accessibilityRole).toBe('radio');
    expect(flat(view.getByTestId(`new-space-inside-${uuid(15)}`)).paddingLeft).toBeGreaterThan(flat(view.getByTestId(`new-space-inside-${uuid(13)}`)).paddingLeft as number);
    await press(view, `new-space-inside-${uuid(15)}`);
    await waitFor(() => expect(view.queryByTestId('new-space-inside-sheet')).toBeNull());
    expect(mockHaptics.selection).toHaveBeenCalled();
    expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe('Inside, Weekly check-ins');
    await press(view, 'new-space-inside');
    await waitFor(() => expect(view.getByTestId(`new-space-inside-${uuid(15)}`).props.accessibilityState).toEqual({ checked: true }));
  });

  it.each([
    ['a chat space at the top level', 'chat', 'top', { visibility: 'clients' }],
    ['a chat space inside a section', 'chat', 20, { visibility: 'clients', parent_id: uuid(20) }],
    ['a section at the top level', 'section', 'top', { visibility: 'clients' }],
    ['a section inside a section', 'section', 20, { visibility: 'clients', parent_id: uuid(20) }],
    ['an announcement space inside a second-level section', 'announcement', 15, { visibility: 'package', package_ids: ['pkg-spring'], parent_id: uuid(15) }],
  ])('S4 the exact body: %s', async (_case, kind, inside, rest) => {
    serve();
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, `new-space-kind-${kind}`);
    if (inside !== 'top') await pickInside(view, inside as number);
    await press(view, 'new-space-next');
    if ((rest as { visibility: string }).visibility === 'package') {
      await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
      await press(view, 'new-space-pkg-pkg-spring');
    } else {
      await waitFor(() => expect(title(view)).toBe('Visibility'));
    }
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind, ...rest });
  });

  it('S5: inside a package section, step 2 starts on its visibility (the package pick); Back offers All my clients', async () => {
    serve();
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'clients', parent_id: uuid(13) });
  });

  it.each(['community.layout.invalid_parent', 'community.layout.too_deep'])(
    'S6: a layout refusal (%s) says the layout changed and keeps every entry',
    async (code) => {
      serve();
      mockPost.mockReset().mockRejectedValue(axiosErr(400, { error: 'Bad Request', code }));
      const view = await openNewSpace();
      await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
      await pickInside(view, 20);
      await press(view, 'new-space-next');
      await press(view, 'new-space-create');
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe('This changed while you were looking at it. Refresh, then try again.');
      expect(title(view)).toBe('Visibility');
      await press(view, 'new-space-back');
      expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe('Inside, Coaching corner');
    },
  );

  it('S7: the provisional row lands inside its section on the Home at once', async () => {
    serve();
    mockPost.mockReset().mockImplementation(() => new Promise(() => undefined));
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, 20);
    await press(view, 'new-space-next');
    await press(view, 'new-space-create');
    const cached = qc.getQueryData<{ id: string; parent_id?: string | null }[]>(coachCommunityKeys.cohorts()) ?? [];
    expect(cached.find((c) => c.id === 'optimistic:Food on the go')).toEqual(expect.objectContaining({ parent_id: uuid(20), kind: 'chat', visibility: 'clients' }));
  });

  it('S8 (FIX-CSLM-1, LS C1): the picker draws Top level and the top-level sections level, a second-level section one step (18 pt) in, as l3', async () => {
    serve();
    const view = await openNewSpace();
    await press(view, 'new-space-inside');
    await waitFor(() => expect(view.getByTestId('new-space-inside-sheet')).toBeTruthy());
    const left = (id: string) => flat(view.getByTestId(`new-space-inside-${id}`)).paddingLeft;
    expect([left('top'), ...[13, 18, 20].map((n) => left(uuid(n))), left(uuid(15))]).toEqual([0, 0, 0, 0, 18]);
  });

  it('S9 (FIX-CSLM-1, LO N1 / LS C2): inside a second-level section Section is not offered (it could hold nothing); a picked Section falls back to Chat space', async () => {
    serve();
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-kind-section');
    await pickInside(view, 15);
    expect(view.queryByTestId('new-space-kind-section')).toBeNull();
    expect(view.getByTestId('new-space-kind-chat').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('new-space-kind-announcement').props.accessibilityState).toEqual({ checked: false });
    // A top-level section can still hold a section.
    await pickInside(view, 13);
    expect(view.getByTestId('new-space-kind-section').props.accessibilityState).toEqual({ checked: false });
    await pickInside(view, 15);
    await press(view, 'new-space-next');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-spring')).toBeTruthy());
    await press(view, 'new-space-pkg-pkg-spring');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring'], parent_id: uuid(15) });
  });
});

describe('FIX-CSLM-2: inside a package section the package pick comes ticked, and the panel counts', () => {
  const REACH = `/community/workspaces/${WS}/package-reach`;
  const PKGS3 = [...PACKAGES, pkg('pkg-checkin', 'Check-in coaching')];
  const SPRING = uuid(13);
  const WEEKLY = uuid(15);
  const PANEL = (n: number) => `${n} ${n === 1 ? 'client gets' : 'clients get'} access now. Access ends when their package ends.`;
  const net = jest.requireMock('@react-native-community/netinfo') as { __setState: (next: { isConnected: boolean }) => void };
  /** LAYERS with package_ids on the rows named (a key left out of `ids` keeps the row without the field). */
  const withIds = (ids: Record<string, unknown>) =>
    LAYERS.map((r) => (r.id in ids ? { ...r, package_ids: ids[r.id] } : r));
  /** The server: the coach's list with these rows, three live packages, and the reach count from `answer`. */
  function serveTicks(rows: unknown[], answer: (ids: string) => Promise<unknown> = async () => { throw axiosErr(404); }) {
    serve(rows);
    http['/v1/coach/packages'] = { packages: PKGS3 };
    const base = mockGet.getMockImplementation() as (url: string, config?: unknown) => Promise<unknown>;
    mockGet.mockImplementation(async (url: string, config?: { params?: { package_ids?: string } }) =>
      (url === REACH ? { data: await answer(config?.params?.package_ids ?? ''), headers: {} } : base(url, config)));
  }
  const reachReads = () => mockGet.mock.calls.filter(([url]) => url === REACH).map(([, c]) => (c as { params: { package_ids: string } }).params.package_ids);
  const ticked = (view: View) => ['pkg-spring', 'pkg-strength', 'pkg-checkin']
    .filter((id) => (view.getByTestId(`new-space-pkg-${id}`).props.accessibilityState as { checked: boolean }).checked);
  async function toPicks(view: View, inside: number) {
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await pickInside(view, inside);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
  }
  afterEach(async () => { await act(async () => net.__setState({ isConnected: true })); });

  it("P1: Next opens the package pick with that section's packages ticked (package_ids on its list row); Create sends them", async () => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin', 'pkg-gone'] }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    // pkg-gone is not one of his live packages: it is neither drawn nor sent.
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    expect(view.queryByTestId('new-space-pkg-pkg-gone')).toBeNull();
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring', 'pkg-checkin'], parent_id: SPRING,
    });
  });

  it.each([
    ['null (not his to see)', null],
    ['[] (a section with no packages)', []],
    ['absent (a server before COACH-LIST-PACKAGE-IDS-BE)', undefined],
    ['a string, not a list', 'pkg-spring'],
    ['a list that is not of ids', [1, 2]],
  ])('P2: package_ids %s: the Home still lists every row, and the package pick opens with none ticked', async (_case, value) => {
    serveTicks(value === undefined ? LAYERS : withIds({ [SPRING]: value }));
    const view = await openHome();
    await waitFor(() => expect(tree(view)).toEqual(TREE));
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-new-space')); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace'));
    await toPicks(view, 13);
    expect(ticked(view)).toEqual([]);
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(reachReads()).toEqual([]);
    await press(view, 'new-space-create');
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("P3: the panel reads client_count (b#1277) for exactly the ticked packages, in the drawn words, a live region; a new pick reads again; none ticked, no panel", async () => {
    const counts: Record<string, number> = { 'pkg-checkin,pkg-spring': 36, 'pkg-spring': 1 };
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async (ids) => ({ client_count: counts[ids] }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    await waitFor(() => expect(view.getByTestId('new-space-reach')).toBeTruthy());
    expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy();
    expect(view.getByTestId('new-space-reach').props.accessibilityLiveRegion).toBe('polite');
    expect(mockGet).toHaveBeenCalledWith(REACH, { params: { package_ids: 'pkg-checkin,pkg-spring' } });
    await press(view, 'new-space-pkg-pkg-checkin');
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(1))).toBeTruthy());
    expect(view.queryByText(PANEL(36))).toBeNull();
    await press(view, 'new-space-pkg-pkg-spring');
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(reachReads()).toEqual(['pkg-checkin,pkg-spring', 'pkg-spring']);
    // KT-13: a count is never saved to the phone, so a later offline open cannot show an old number.
    const kept = qc.getQueryCache().findAll({ queryKey: [...coachCommunityKeys.all, 'reach'] });
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.map((q) => q.meta?.persist)).toEqual(kept.map(() => false));
  });

  it.each([
    ['a server failure (500)', () => axiosErr(500)],
    ['a refused set (400 community.cohort.invalid_packages)', () => axiosErr(400, { error: 'bad_request', code: 'community.cohort.invalid_packages' })],
    ['a reply of another shape', null],
  ])('P4: a failed count (%s) keeps the pick usable and shows no number', async (_case, fail) => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async () => {
      if (fail) throw fail();
      return { count: 36 };
    });
    const view = await openNewSpace();
    await toPicks(view, 13);
    await waitFor(() => expect(reachReads()).toEqual(['pkg-checkin,pkg-spring']));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    expect(view.queryByText(/get access now/)).toBeNull();
    await press(view, 'new-space-pkg-pkg-strength');
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-strength', 'pkg-checkin']);
    expect(view.queryByText(/get access now/)).toBeNull();
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring', 'pkg-strength', 'pkg-checkin'], parent_id: SPRING,
    });
  });

  it('P5: offline, the count cannot be read: the pick stays usable with no number; back online it reads again and shows it', async () => {
    let online = true;
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async () => {
      if (!online) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
      return { client_count: 36 };
    });
    const view = await openNewSpace();
    online = false;
    await act(async () => net.__setState({ isConnected: false }));
    await toPicks(view, 13);
    await waitFor(() => expect(reachReads().length).toBe(1));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByText(/get access now/)).toBeNull();
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(ticked(view)).toEqual(['pkg-spring']);
    await press(view, 'new-space-pkg-pkg-checkin');
    expect(view.queryByText(/get access now/)).toBeNull();
    online = true;
    await act(async () => net.__setState({ isConnected: true }));
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy());
  });

  it("P6: the ticks follow the section: Back and Next keep the coach's own changes; another package section brings its own packages", async () => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring'], [WEEKLY]: ['pkg-strength'] }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring']);
    await press(view, 'new-space-pkg-pkg-spring');
    await press(view, 'new-space-pkg-pkg-checkin');
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    expect(ticked(view)).toEqual(['pkg-checkin']);
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await pickInside(view, 15);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    expect(ticked(view)).toEqual(['pkg-strength']);
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'], parent_id: WEEKLY,
    });
  });

  it('P7: at the top level nothing comes ticked; picks made there still give the panel', async () => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async (ids) => ({ client_count: ids === 'pkg-strength' ? 31 : 0 }));
    const view = await openNewSpace();
    await act(async () => { fireEvent.changeText(view.getByTestId('new-space-name'), 'Food on the go'); });
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-package');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
    expect(ticked(view)).toEqual([]);
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    await press(view, 'new-space-pkg-pkg-strength');
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(31))).toBeTruthy());
  });
  // LO-1053R3 B1: the ticks are the section's (owner #ALM-E59: "inside a package section"), so they stay in it. Visiting a
  // package section's pick and then putting the space at the top level, or in a section that is not a package section,
  // must not carry that section's packages, ticked and counted, into the new place's package pick.
  it.each<[string, number | 'top', string | undefined]>([
    ['the top level', 'top', undefined],
    ['a clients section', 20, uuid(20)],
  ])("LO-1053R3 B1: a package section's ticks stay in it: the package pick at %s opens with none ticked", async (_case, inside, parentId) => {
    serveTicks(withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] }), async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await press(view, 'new-space-back');
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
    await pickInside(view, inside);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-package');
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
    expect(ticked(view)).toEqual([]);
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'],
      ...(parentId ? { parent_id: parentId } : {}),
    });
  });

  // FIX-CSLM-3 (OPERATOR RULING 7426891877: LO B1 = LS C1, and its class): every other way out of a package section once
  // its packages were ticked. The ticks are that section's, so when the space no longer goes inside it (INSIDE moved, the
  // section deleted elsewhere, or no longer a package section) the package pick opens with none ticked, or drops them if
  // it is open, no panel counts them, and Create sends none of them. Each case starts on the pick inside Spring 8-week
  // program with its two packages ticked and counted.
  const SEEDED = withIds({ [SPRING]: ['pkg-spring', 'pkg-checkin'] });
  const DELETED = SEEDED.filter((r) => r.id !== SPRING);
  const NOT_PACKAGE = SEEDED.map((r) => (r.id === SPRING ? { ...r, visibility: 'clients' } : r));
  /** The list as the server now gives it, read again while New space is open. */
  async function listNow(rows: unknown[]) {
    http['/community/cohorts'] = { cohorts: rows };
    await act(async () => { await qc.refetchQueries({ queryKey: coachCommunityKeys.cohorts() }); });
    // React Query tells the screen on its next tick (notifyManager), so Next after this reads the new list.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  async function toStep2(view: View) {
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
  }
  async function toStep1(view: View) {
    await toStep2(view);
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
  }
  async function nextThenPackage(view: View) {
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-package');
  }
  it.each<[string, (view: View) => Promise<void>, string | undefined]>([
    ['Back, INSIDE moved to a public section, Next', async (view) => {
      await toStep1(view);
      await pickInside(view, 18);
      await nextThenPackage(view);
    }, uuid(18)],
    ['the section deleted elsewhere while step 1 is open, Next', async (view) => {
      await toStep1(view);
      await listNow(DELETED);
      await waitFor(() => expect(view.getByTestId('new-space-inside').props.accessibilityLabel).toBe('Inside, Top level'));
      await nextThenPackage(view);
    }, undefined],
    ['the section deleted elsewhere while step 2 is open', async (view) => {
      await toStep2(view);
      await listNow(DELETED);
      await press(view, 'new-space-package');
    }, undefined],
    ['the section deleted elsewhere while the pick is open', async () => {
      await listNow(DELETED);
    }, undefined],
    ['the section no longer a package section while step 1 is open, Next', async (view) => {
      await toStep1(view);
      await listNow(NOT_PACKAGE);
      await nextThenPackage(view);
    }, SPRING],
    ['the section no longer a package section while step 2 is open', async (view) => {
      await toStep2(view);
      await listNow(NOT_PACKAGE);
      await press(view, 'new-space-package');
    }, SPRING],
    ['the section no longer a package section while the pick is open', async () => {
      await listNow(NOT_PACKAGE);
    }, SPRING],
  ])('FIX-CSLM-3 X1: out of a package section (%s): the package pick has none of its ticks, and Create sends none of them', async (_case, leave, parentId) => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await waitFor(() => expect(within(view.getByTestId('new-space-reach')).getByText(PANEL(36))).toBeTruthy());
    await leave(view);
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    await waitFor(() => expect(view.getByTestId('new-space-pkg-pkg-checkin')).toBeTruthy());
    await waitFor(() => expect(ticked(view)).toEqual([]));
    expect(view.queryByTestId('new-space-reach')).toBeNull();
    await press(view, 'new-space-create');
    expect(mockPost).not.toHaveBeenCalled();
    await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'],
      ...(parentId ? { parent_id: parentId } : {}),
    });
  });

  it("FIX-CSLM-3 X2: a visibility change on step 2 (All my clients, Create) sends none of the package section's packages", async () => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await toStep2(view);
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({ name: 'Food on the go', kind: 'chat', visibility: 'clients', parent_id: SPRING });
  });

  it('FIX-CSLM-3 X3: back inside the same package section after leaving it, Next ticks its packages again', async () => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    await press(view, 'new-space-pkg-pkg-spring');
    expect(ticked(view)).toEqual(['pkg-checkin']);
    await toStep1(view);
    await pickInside(view, 'top');
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Visibility'));
    await press(view, 'new-space-back');
    await waitFor(() => expect(title(view)).toBe('New space'));
    await pickInside(view, 13);
    await press(view, 'new-space-next');
    await waitFor(() => expect(title(view)).toBe('Included with a package'));
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-spring', 'pkg-checkin'], parent_id: SPRING,
    });
  });

  // LS-1053R4 B1 (round 4): on the pick, when the list takes the section away, the screen draws once with the new place
  // (Top level, or the section as it now is) and the section's ticks still in the picks; the clear is an update made in a
  // passive effect, which React draws in a later task. A tap handled between the two (a touch is handled ahead of that
  // task) is answered by the frame in between: there Create must be off, and a package ticked there must be the only tick.
  // Inside one act scope React holds the effect's update exactly so, and the tap lands on the frame in between. React Query
  // tells the screen in the same task here (its own next-tick notice would let any other timer draw first, which made
  // two of these rows depend on timer order in CI lane 47452231567), so nothing can draw between the new list and the tap.
  it.each<[string, unknown[], string, string | undefined]>([
    ['the section deleted elsewhere, a Create tap', DELETED, 'new-space-create', undefined],
    ['the section no longer a package section, a Create tap', NOT_PACKAGE, 'new-space-create', SPRING],
    ['the section deleted elsewhere, a package ticked', DELETED, 'new-space-pkg-pkg-strength', undefined],
    ['the section no longer a package section, a package ticked', NOT_PACKAGE, 'new-space-pkg-pkg-strength', SPRING],
  ])("LS-1053R4 B1: on the pick, %s before the clear is drawn: none of the section's ticks is sent or kept", async (_case, rows, tap, parentId) => {
    serveTicks(SEEDED, async () => ({ client_count: 36 }));
    const view = await openNewSpace();
    await toPicks(view, 13);
    expect(ticked(view)).toEqual(['pkg-spring', 'pkg-checkin']);
    await act(async () => {
      http['/community/cohorts'] = { cohorts: rows };
      notifyManager.setScheduler((run) => run());
      try {
        // The list is read again; the screen is told as the reply lands and draws the new list at once (a store update).
        await qc.refetchQueries({ queryKey: coachCommunityKeys.cohorts() });
      } finally {
        notifyManager.setScheduler(defaultScheduler);
      }
      await fireEvent.press(view.getByTestId(tap));
    });
    expect(mockPost.mock.calls.map(([, body]) => body)).toEqual([]);
    const only = tap === 'new-space-create' ? [] : ['pkg-strength'];
    await waitFor(() => expect(ticked(view)).toEqual(only));
    if (only.length === 0) await press(view, 'new-space-pkg-pkg-strength');
    await press(view, 'new-space-create');
    expect(postBody()).toStrictEqual({
      name: 'Food on the go', kind: 'chat', visibility: 'package', package_ids: ['pkg-strength'],
      ...(parentId ? { parent_id: parentId } : {}),
    });
  });
});
