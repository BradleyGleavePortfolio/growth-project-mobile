/**
 * LO lens, round 2, growth-project-mobile#1185. Phone main's own SpaceTree.tsx beside this one, in the same two places,
 * with a full list. The switches are read by the app's own reader from every store build of eas.json. Made-up people.
 */
import * as path from 'path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
let mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
const mockApi = { get: jest.fn(), post: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
let mockChat = { known: true, closed: false };
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => mockChat }));
let mockRows: Array<Record<string, unknown>> = [];
let mockLocked: Array<Record<string, unknown>> = [];
let mockState = 'enabled';
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: mockState, workspace_id: 'ws-1' }, isLoading: false, isError: false }),
    useCommunityCohorts: (on: boolean) => useQuery({ queryKey: ['community', 'cohorts'], enabled: on, queryFn: async () => ({ cohorts: mockRows.map((r) => ({ ...r })), locked: mockLocked }) }),
    useCommunityWorkspace: () => ({ data: { name: "Sam's Strength Club" } }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
let mockFrom: 'head' | 'main' = 'head';
jest.mock('../SpaceTree', () => {
  const both = { head: jest.requireActual('../SpaceTree'), main: jest.requireActual('../SpaceTree.lomain') };
  const out = { __esModule: true };
  for (const k of Object.keys(both.head)) Object.defineProperty(out, k, { enumerable: true, get: () => both[mockFrom][k] });
  return out;
});
const Home = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;
const { SpaceListButton } = require('../SpaceDrawer') as typeof import('../SpaceDrawer');

type Env = Record<string, string | undefined>;
const { loadEas, resolveProfile } = require('../../../../scripts/eas-profile.js');
const eas = loadEas(path.join(__dirname, '..', '..', '..', '..')) as { build: Record<string, unknown> };
const STORES = Object.keys(eas.build).map((n) => resolveProfile(eas, n) as { distribution?: string; env: Env }).filter((p) => p.distribution === 'store').map((p) => p.env);
/** The switches as the app's own reader gives them for one build, in a release. */
function flagsOf(env: Env): Record<string, unknown> {
  const saved = { ...process.env };
  try {
    for (const k of Object.keys(process.env)) if (k.startsWith('EXPO_PUBLIC_')) delete process.env[k];
    Object.assign(process.env, env);
    (process.env as Env).NODE_ENV = 'production';
    let out: Record<string, unknown> = {};
    jest.isolateModules(() => { out = { ...jest.requireActual('../../../config/featureFlags').featureFlags }; });
    return out;
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
}
const row = (id: string, name: string, extra: object = {}) => ({ id, name, kind: 'chat', parent_id: null, ...extra });
const FULL = () => {
  mockRows = [
    row('c-ann', 'Announcements', { kind: 'announcement', unread_count: 99 }), row('c-every', 'Everyone', { unread_count: 3 }),
    row('c-long', 'A very long name for a space that does not fit on one line of a phone'),
    row('s-1', 'Spring program', { kind: 'section', sort_order: 1 }), row('c-in', 'Program chat', { parent_id: 's-1', unread_count: 2 }),
    row('s-2', 'Weekly check-ins', { kind: 'section', parent_id: 's-1', sort_order: 2 }), row('c-in2', 'Week 1', { parent_id: 's-2', unread_count: 7 }),
    row('c-left', 'Old block', { status: 'left', left_at: '2026-12-01T00:00:00.000Z' }),
  ];
  mockLocked = [
    { id: 'l-1', name: 'Small group calls', kind: 'chat', parent_id: null, reason: { kind: 'package', packages: ['12-week plan'] } },
    { id: 'l-2', name: 'Inner circle', kind: 'section', parent_id: null, reason: { kind: 'coach' } },
  ];
};
const LISTS: Array<[string, () => void]> = [
  ['a full list', FULL],
  ['no space at all', () => { mockRows = []; mockLocked = []; }],
  ['a closed coaching chat', () => { FULL(); mockChat = { known: true, closed: true }; }],
  ['Community off on the server', () => { FULL(); mockState = 'disabled'; }],
];
let client: QueryClient;
const settled = async () => {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
};
/** The whole page as drawn: every part, style, word, role and spoken label. */
async function page(place: 'home' | 'list', from: 'head' | 'main', flags: Record<string, unknown>) {
  mockFrom = from;
  mockFlags = flags;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(<QueryClientProvider client={client}>{place === 'home' ? <Home /> : <SpaceListButton />}</QueryClientProvider>);
  if (place === 'list') await fireEvent.press(screen.getByTestId('space-list-open'));
  await settled();
  const drawn = JSON.stringify(screen.toJSON());
  await screen.unmount();
  client.clear();
  return drawn;
}
beforeEach(() => {
  mockChat = { known: true, closed: false };
  mockState = 'enabled';
  FULL();
  mockApi.get.mockImplementation(async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 4 } : { name: 'Sam Carter' }, headers: {} }));
});

it('every store build has the classroom on and Learn off, and a missing switch is off', () => {
  expect(STORES.length).toBeGreaterThan(1);
  for (const env of STORES) expect(flagsOf(env)).toMatchObject({ communityClassroom: true, learnHub: false, coachLessons: false, communityHomeV2: true, communitySpaceChat: true });
  const { EXPO_PUBLIC_FF_LEARN_HUB: _l, EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS: _c, ...without } = STORES[0];
  expect(flagsOf(without)).toMatchObject({ communityClassroom: false, learnHub: false });
});

describe.each(['home', 'list'] as const)('%s', (place) => {
  it('the control: main itself draws the row in the store build, so the comparison can see it', async () => {
    const was = await page(place, 'main', flagsOf(STORES[0]));
    expect(was).toMatch(/space-row-classroom/);
    expect(await page(place, 'head', flagsOf(STORES[0]))).not.toBe(was);
  });
  it.each(LISTS)('%s: every store build is main without the row, and says no word of Learn', async (_n, set) => {
    set();
    for (const env of STORES) {
      const flags = flagsOf(env);
      const now = await page(place, 'head', flags);
      expect(now).toBe(await page(place, 'main', { ...flags, communityClassroom: false }));
      expect(now).toMatch(/space-row-leaderboard/);
      expect(now).not.toMatch(/learn|classroom|lesson|course|coming\s*soon|book-outline/i);
    }
  });
  it.each([
    [true, true, true], [true, false, false], [false, true, false], [false, false, false],
    [true, undefined, false], [undefined, true, false], [undefined, undefined, false],
  ] as const)('classroom %s, learnHub %s: the row %s, the rest as main', async (communityClassroom, learnHub, shown) => {
    const base = flagsOf(STORES[0]);
    const now = await page(place, 'head', { ...base, communityClassroom, learnHub });
    expect(now.includes('space-row-classroom')).toBe(shown);
    expect(now).toBe(await page(place, 'main', { ...base, communityClassroom: shown, learnHub }));
  });
});
