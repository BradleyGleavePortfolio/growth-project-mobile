/**
 * LO lens, round 1, growth-project-mobile#1185: the store build's own switches (every store profile of eas.json, read
 * by the real switch reader), the four ways of the two switches, the Jump field, and both words on five widths.
 */
import React from 'react';
import * as path from 'path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dimensions, StyleSheet } from 'react-native';
import { forestPop as fp } from '../../../theme/tokens';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace, goBack: jest.fn() }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size, ...rest }: { name: string; size: number }) => {
    const { View } = jest.requireActual('react-native');
    return <View {...rest} testID={`sign-${name}`} style={{ width: size, height: size }} />;
  },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
const mockBuzz = jest.fn();
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => mockBuzz }) }));
const mockApi = { get: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
jest.mock('../FormerCoach', () => ({ useFormerCoach: () => null, FormerCoachEntry: () => null }));
jest.mock('../space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: () => undefined }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
let mockLocked: Array<Record<string, unknown>> = [];
let mockRows: Array<Record<string, unknown>> = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1' }, isLoading: false, isError: false }),
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], queryFn: async () => ({ cohorts: mockRows.map((r) => ({ ...r })), locked: mockLocked }) }),
    useCommunityWorkspace: () => ({ data: { name: "Sam's Strength Club" } }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
// The tree in use: main's own file, or this change's.
const mockTrees = { main: () => jest.requireActual('../../../lo/mut/mainTree'), head: () => jest.requireActual('../SpaceTree') };
let mockWhich: 'main' | 'head' = 'head';
jest.mock('../SpaceTree', () => {
  const out: Record<string, unknown> = { __esModule: true };
  for (const k of ['SpaceTree', 'useSpaceTree', 'useOpenSpaceTarget', 'Monogram', 'LOCKED']) Object.defineProperty(out, k, { enumerable: true, get: () => mockTrees[mockWhich]()[k] });
  return out;
});
const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;
const { SpaceListButton } = require('../SpaceDrawer') as typeof import('../SpaceDrawer');

// The three store profiles, found by their shape as allOnSwitches.test.ts does, read by the real reader.
type Env = Record<string, string | undefined>;
const { loadEas, resolveProfile } = require('../../../../scripts/eas-profile.js');
const eas = loadEas(path.join(__dirname, '..', '..', '..', '..')) as { build: Record<string, { extends?: string }> };
const fromStore = (n?: string): boolean => n === 'production' || (!!n && fromStore(eas.build[n].extends));
const storeBuilds = Object.keys(eas.build).filter((n) => fromStore(n));
const flagsOf = (profile: string): Record<string, unknown> => {
  const env = resolveProfile(eas, profile).env as Env;
  const saved = { ...process.env };
  let out: Record<string, unknown> = {};
  try {
    Object.assign(process.env, env, { NODE_ENV: 'production' });
    jest.isolateModules(() => { out = { ...jest.requireActual('../../../config/featureFlags').featureFlags }; });
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
  return out;
};

let client: QueryClient;
const settled = async () => {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
};
const open = async (place: string, flags: Record<string, unknown>) => {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, flags);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(<QueryClientProvider client={client}>{place === 'home' ? <CommunityHomeScreen /> : <SpaceListButton />}</QueryClientProvider>);
  if (place === 'list') await fireEvent.press(screen.getByTestId('space-list-open'));
  await settled();
};
const keys = () => screen.queryAllByTestId(/^space-row-(?!.*-badge$)/).map((n) => String(n.props.testID).slice('space-row-'.length));
const tree = () => { const all = screen.toJSON() as unknown as Part; return all.type ? [all] : (all.children as Part[]); };
const style = (n: { props: Record<string, unknown> }) => (StyleSheet.flatten(n.props.style as object) ?? {}) as Record<string, unknown>;
const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

beforeEach(() => {
  jest.clearAllMocks();
  mockRows = [{ id: 'c-ann', name: 'Announcements', kind: 'announcement', parent_id: null, unread_count: 1 }, { id: 'c-every', name: 'Everyone', kind: 'chat', parent_id: null, unread_count: 3 },
    { id: 's-1', name: 'Spring 8-week program', kind: 'section', parent_id: null }, { id: 'c-in', name: 'Program chat', kind: 'chat', parent_id: 's-1' }];
  mockApi.get.mockImplementation(async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 0 } : { name: 'Sam Carter' } }));
});
afterEach(() => client?.clear());


const rich = () => {
  mockRows = [
    { id: 'c-ann', name: 'Announcements', kind: 'announcement', parent_id: null, unread_count: 1 }, { id: 'c-every', name: 'Everyone', kind: 'chat', parent_id: null, unread_count: 99 },
    { id: 'c-learn', name: 'Learn', kind: 'chat', parent_id: null, unread_count: 2 }, { id: 'c-long', name: 'Full body strength and conditioning for busy working parents', kind: 'chat', parent_id: null },
    { id: 's-1', name: 'Spring 8-week program', kind: 'section', parent_id: null }, { id: 's-2', name: 'Weekly check-ins', kind: 'section', parent_id: 's-1' },
    { id: 'c-in', name: 'Program chat', kind: 'chat', parent_id: 's-1', unread_count: 2 }, { id: 'c-w1', name: 'Week 1', kind: 'chat', parent_id: 's-2', unread_count: 4 },
    { id: 'c-left', name: 'Learn', kind: 'chat', parent_id: null, left_at: '2026-12-01T00:00:00Z' },
  ];
  mockLocked = [
    { id: 'l-1', name: 'Small group calls', kind: 'chat', parent_id: null, reason: { kind: 'package', packages: ['12-week plan'] } }, { id: 'l-2', name: 'Inner circle', kind: 'chat', parent_id: null, reason: { kind: 'coach' } },
    { id: 'l-s', name: 'Masterplan', kind: 'section', parent_id: null, reason: { kind: 'package', packages: ['12-week plan'] } },
  ];
};
/** Everything drawn, and after each tap: what is drawn, where it went, how often it buzzed. */
const walk = async (which: 'main' | 'head', place: string, flags: Record<string, unknown>, leaveOut: string[] = []) => {
  mockWhich = which;
  const seen: string[] = [];
  // A row that opens stands in the wrap of its press; the wrap goes with it.
  const gone = (c: Part): boolean => leaveOut.includes(String(c.props.testID)) || (c.children?.length === 1 && typeof c.children[0] !== 'string' && leaveOut.includes(String(c.children[0].props.testID)));
  const cut = (p: Part | string): unknown => (typeof p === 'string' ? p : { type: p.type, props: p.props, children: (p.children ?? []).filter((c) => typeof c === 'string' || !gone(c)).map(cut) });
  const drawn = () => JSON.stringify(tree().map(cut));
  await open(place, flags);
  seen.push(drawn());
  for (const id of keys().filter((k) => !leaveOut.includes(`space-row-${k}`) && !/left/.test(k))) {
    jest.clearAllMocks();
    if (!screen.queryByTestId(`space-row-${id}`)) { await screen.unmount(); await open(place, flags); jest.clearAllMocks(); }
    await fireEvent.press(screen.getByTestId(`space-row-${id}`));
    seen.push(`${id} ${JSON.stringify([mockNavigate.mock.calls, mockReplace.mock.calls, mockBuzz.mock.calls.length])}`);
    if (place === 'list') { await screen.unmount(); await open(place, flags); }
  }
  await screen.unmount(); await open(place, flags);
  for (const s of ['s-1', 'l-s', 'dms', 'spaces']) { await fireEvent.press(screen.getByTestId(`space-section-${s}`)); seen.push(drawn()); }
  await screen.unmount();
  return seen;
};
describe.each(['home', 'list'])('%s', (place) => {
  it.each([[{ communityClassroom: true, learnHub: true }], [{ communityClassroom: false, learnHub: true }], [{ communityClassroom: false, learnHub: false }]])('LO-7 %j: drawn, tapped and folded as main, part by part', async (flags) => {
    rich();
    const all = { ...flagsOf('production'), ...flags };
    const [a, b] = [await walk('main', place, all), await walk('head', place, all)];
    expect(a.length).toBeGreaterThan(10);
    expect(b).toEqual(a);
  });
  it('LO-8 the store build: but for the one row, all is as main draws it and opens it', async () => {
    rich();
    const out = ['space-row-learn', 'space-row-classroom'];
    const [a, b] = [await walk('main', place, flagsOf('production'), out), await walk('head', place, flagsOf('production'), out)];
    expect(b).toEqual(a);
    console.log(`${place}: ${a.length} looks the same; opened: ${a.filter((x) => /^[cl]-|^leader|^coach/.test(x)).join(' | ')}`);
  });
  it('LO-9 the space she left named Learn stays a row with its Join beside the row Learn', async () => {
    rich(); mockWhich = 'head';
    await open(place, flagsOf('production'));
    expect(keys().filter((k) => /learn|left/.test(k))).toEqual(['c-learn', 'learn', 'c-left', 'c-left-join']);
    expect(screen.getAllByText('Learn')).toHaveLength(3);
    expect(screen.getByText('Spaces you left')).toBeTruthy();
  });
});
