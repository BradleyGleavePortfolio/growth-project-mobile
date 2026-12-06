/**
 * COACH-COMMUNITY-WELCOME-M W1 to W10: the coach's first-open Community Home (C6CHAT-S-V2 S2_d1_first; 203-D62,
 * #203-E124), drawn by the real coach Community stack with every switch on ([R27]); cases flip one switch at a time.
 *
 * The server is mocked at COACH-SPACE-SETTINGS-BE's CONTRACT (b#1275, comment 7360258456): GET /community/me carries
 * `first_run: true` only while the coach's community holds its two default spaces and he has written nothing; absent
 * means false. The spaces are built with spaceSettings.ts's DEFAULT_SPACE_FIELD (the one place the phone names the
 * server's default-space field), so FIX-CSSM-1's alignment to the CONTRACT's name carries these cases with it.
 *
 * Only the HTTP edge (services/api), the theme, icons (a host element carrying its props), the device store, the
 * signed-in coach, haptics, the one-time terms gate and the stack's other pages (labelled leaves) are stubbed. Ids,
 * names and counts are made up.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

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
// Every other page of the stack is a labelled leaf (read from the navigator's own import lines).
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (modulePath.endsWith('/CoachSpacesHomeScreen')) continue;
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
const { forestPop: fp } = require('../../../theme/tokens');
const { DEFAULT_SPACE_FIELD, REPLIES_FIELD } = require('../spaceSettings');
const { featureFlagsKeys } = require('../../../hooks/useFeatureFlags');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const WS_URL = `/community/workspaces/${WS}`;
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const FIRST = { ...ME, first_run: true };
const space = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', posting_policy: 'all',
  visibility: 'clients', unread_count: 0, ...extra,
});
// b#1275's setup spaces (DEFAULT_SPACES): Announcements (announcement, coach posts) and Everyone (chat, all post).
const ANN = space(11, 'Announcements', { kind: 'announcement', posting_policy: 'coach', is_default: true, [DEFAULT_SPACE_FIELD]: true });
const ALL = space(12, 'Everyone', { [DEFAULT_SPACE_FIELD]: true });
const TWO = [ANN, ALL];
const ONLY_YOU = 'Only you post. Members react and reply in threads.';
const EVERYONE = 'Everyone in the space can post.';
const CARD = 'Two spaces are made for you. Every client starts in both. Rename them any time.';

const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const PENDING = Symbol('pending');
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
function serve(answers: Record<string, Answer>) {
  http = answers;
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = typeof a === 'function' ? (a as () => unknown)() : a;
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const base = (extra: Record<string, Answer> = {}) => ({
  '/community/me': FIRST, [`${WS_URL}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: TWO },
  [WS_URL]: { name: 'Sam’s Strength Club' }, ...extra,
});
const meReads = () => mockGet.mock.calls.filter(([url]) => url === '/community/me').length;

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
let qc: QueryClient;
const Probe = ({ label }: { label: string }) => <Text>{label}</Text>;
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen name="Messages">{() => <Probe label="messages-tab" />}</Root.Screen>
          <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
        </Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ref.isReady()).toBe(true));
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityHome' }); });
  return view;
}
type View = Awaited<ReturnType<typeof mount>>;
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const welcome = async (view: View) => waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
const homeList = async (view: View) => waitFor(() => expect(view.getByTestId('coach-home-spaces')).toBeTruthy());
/** The icons drawn inside a rendered element, in order (the mock draws a host element named Icon). */
function iconsIn(scope: unknown, out: unknown[] = []): unknown[] {
  const node = scope as { type?: unknown; props?: Record<string, unknown>; children?: unknown[] } | null;
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'Icon') out.push(node.props?.name);
  for (const child of node.children ?? []) iconsIn(child, out);
  return out;
}
/** HapticPressable's animated wrapper (the nearest ancestor carrying the press transform): the box the row lays out. */
function pressWrapper(node: unknown): Record<string, unknown> {
  for (let p = (node as { parent?: unknown } | null)?.parent as { props?: { style?: unknown }; parent?: unknown } | null; p; p = p.parent as typeof p) {
    const f = StyleSheet.flatten(p.props?.style as never) as Record<string, unknown> | undefined;
    if (f && 'transform' in f) return f;
  }
  throw new Error('no animated wrapper');
}
/** Is `node` inside the element with this testID? */
function inside(node: unknown, testID: string): boolean {
  for (let p = (node as { parent?: unknown } | null)?.parent as { props?: { testID?: string }; parent?: unknown } | null; p; p = p.parent as typeof p) {
    if (p.props?.testID === testID) return true;
  }
  return false;
}

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
});

// ---- LS-CCWM-3 probe (a lens's throwaway file, never on a PR branch): the card's line and label in every state ----
const P_SHORT = 'Only you post. Members react.';
const P_MISSING = Symbol('missing');
const P_POLICIES: Array<[string, unknown]> = [['coach', 'coach'], ['all', 'all'], ['missing', P_MISSING], ['null', null], ['another string', 'members']];
const P_REPLIES: Array<[string, unknown]> = [['true', true], ['false', false], ['null', null], ['missing', P_MISSING], ['0', 0]];
// Written by hand, one entry per kind and Who can post: is a member's message box hidden in main's chat?
// (CommunitySpaceChatScreen.tsx:139-141; the chat probe file proves this same table on the real chat.)
const P_HIDDEN: Record<string, boolean> = {
  'announcement|coach': true, 'announcement|all': false, 'announcement|missing': true, 'announcement|null': true, 'announcement|another string': true,
  'chat|coach': true, 'chat|all': false, 'chat|missing': false, 'chat|null': false, 'chat|another string': false,
};
const P_ROWS: Array<[string, string, unknown, unknown, boolean]> = [];
for (const kind of ['announcement', 'chat']) for (const [pn, pv] of P_POLICIES) for (const [rn, rv] of P_REPLIES) {
  P_ROWS.push([`${kind}, Who can post ${pn}, replies ${rn}`, kind, pv, rv, P_HIDDEN[`${kind}|${pn}`] as boolean]);
}
const pRow = (kind: string, pv: unknown, rv: unknown, isDefault: boolean) => {
  const row: Record<string, unknown> = space(21, 'Renamed', { kind, [DEFAULT_SPACE_FIELD]: isDefault });
  if (pv === P_MISSING) delete row.posting_policy; else row.posting_policy = pv;
  if (rv !== P_MISSING) row[REPLIES_FIELD] = rv;
  return row;
};

describe('LS-CCWM-3 probe 1b: "Only you post. ..." shows exactly where the chat hides the box; drawn and spoken agree', () => {
  it('the table has all 50 states', () => { expect(P_ROWS).toHaveLength(50); });

  it.each(P_ROWS)('%s', async (_what, kind, pv, rv, hidden) => {
    const line = hidden ? (rv === false ? P_SHORT : ONLY_YOU) : EVERYONE;
    serve(base({ '/community/cohorts': { cohorts: [pRow(kind, pv, rv, true), ALL] } }));
    const view = await mount();
    await welcome(view);
    const row = view.getByTestId(`coach-welcome-space-${uuid(21)}`);
    // Drawn: exactly one of the three approved lines.
    expect(within(row).getByText(line)).toBeTruthy();
    for (const other of [P_SHORT, ONLY_YOU, EVERYONE].filter((l) => l !== line)) expect(within(row).queryByText(other)).toBeNull();
    // Spoken: the same line.
    expect(view.getByTestId(`coach-welcome-open-${uuid(21)}`).props.accessibilityLabel).toBe(`Renamed, Default space, ${line}`);
  });

  it.each([
    ['announcement on All members', 'announcement', 'all', EVERYONE],
    ['announcement on Only you', 'announcement', 'coach', ONLY_YOU],
  ])('a space that is not a default space speaks the same line with no tag: %s', async (_what, kind, pv, line) => {
    serve(base({ '/community/cohorts': { cohorts: [pRow(kind, pv, P_MISSING, false), ALL] } }));
    const view = await mount();
    await welcome(view);
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(21)}`)).getByText(line)).toBeTruthy();
    expect(view.getByTestId(`coach-welcome-open-${uuid(21)}`).props.accessibilityLabel).toBe(`Renamed, ${line}`);
  });

  it('no other visible word: the row holds only the name, the tag, one line and Rename (the # glyph is hidden)', async () => {
    serve(base({ '/community/cohorts': { cohorts: [pRow('announcement', 'all', false, true), ALL] } }));
    const view = await mount();
    await welcome(view);
    const words = within(view.getByTestId(`coach-welcome-space-${uuid(21)}`)).getAllByText(/\S/).map((n) => ([] as unknown[]).concat(n.props.children).join(''));
    expect(words).toEqual(['Renamed', 'Default space', EVERYONE, 'Rename']);
    expect(iconsIn(view.getByTestId(`coach-welcome-space-${uuid(21)}`))).toEqual(['megaphone-outline']);
  });
});
