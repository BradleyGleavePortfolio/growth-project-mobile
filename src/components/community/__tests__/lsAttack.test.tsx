/** Review LS round 2 of growth-project-mobile#1185: main's own tree beside this one, with the switches of the store builds. */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace, goBack: jest.fn() }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
let mockCoachId: string | null = 'coach-1';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: mockCoachId }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
let mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => () => undefined }) }));
const mockApi = { get: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
let mockClosed = false;
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: mockClosed }) }));
let mockRows: Array<Record<string, unknown>> = [];
let mockLocked: Array<Record<string, unknown>> = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1' }, isLoading: false, isError: false }),
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], queryFn: async () => ({ cohorts: mockRows.map((r) => ({ ...r })), locked: mockLocked }) }),
    useCommunityWorkspace: () => ({ data: { name: "Sam's Strength Club" } }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
jest.mock('../space-chat/useSpaceLeaveMute', () => ({ ...jest.requireActual('../space-chat/useSpaceLeaveMute'), useJoinSpace: () => ({ join: () => undefined, busy: new Set(), failed: {} }) }));
let mockTree = '../SpaceTree';
const mockTrees: Record<string, () => Record<string, unknown>> = {
  '../SpaceTree': () => jest.requireActual('../SpaceTree'),
  main: () => jest.requireActual('../SpaceTree.lsmain'),
};
jest.mock('../SpaceTree', () => new Proxy({ __esModule: true }, {
  get: (_t, k) => (k === '__esModule' ? true : mockTrees[mockTree]()[k as string]),
}));

const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;
const { SpaceListButton } = require('../SpaceDrawer') as typeof import('../SpaceDrawer');

/** The switches of each build that goes to a store, read by the app's own reader from the build file. */
const ROOT = path.join(__dirname, '..', '..', '..', '..');
type Build = { distribution?: string; extends?: string; env?: Record<string, string> };
const builds = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8')).build as Record<string, Build>;
const whole = (k: string): { env: Record<string, string>; distribution?: string } => {
  const b = builds[k];
  const up = b.extends ? whole(b.extends) : { env: {}, distribution: undefined };
  return { env: { ...up.env, ...b.env }, distribution: b.distribution ?? up.distribution };
};
const stores = Object.keys(builds).map(whole).filter((b) => b.distribution === 'store' && Object.keys(b.env).length > 0);
const readBy = (env: Record<string, string | undefined>): Record<string, unknown> => {
  const kept = { ...process.env };
  let flags: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  jest.isolateModules(() => { flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags }; });
  process.env = kept;
  return flags;
};

let client: QueryClient;
const settled = async () => {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
};
const open = async (place: string, tree: string) => {
  mockTree = tree;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(<QueryClientProvider client={client}>{place === 'home' ? <CommunityHomeScreen /> : <SpaceListButton />}</QueryClientProvider>);
  if (place === 'home') await waitFor(() => expect(screen.getByTestId('community-home-list')).toBeTruthy());
  else await fireEvent.press(screen.getByTestId('space-list-open'));
  await settled();
};
type Node = { props: Record<string, unknown>; children: ReadonlyArray<Node | string> };
const words = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(words).join(''));
const drawn = () => (screen.queryAllByTestId(/^(space-(?!list$)|locked-)/) as unknown as Node[])
  .map((n) => JSON.stringify([n.props.testID, n.props.accessibilityRole, n.props.accessibilityLabel, n.props.accessibilityState, n.props.accessibilityHint, words(n)]));
const all = () => JSON.stringify(screen.toJSON());
const sp = (id: string, name: string, x: Record<string, unknown> = {}) => ({ id, name, kind: 'chat', parent_id: null, ...x });

const FULL = () => {
  mockRows = [
    sp('c-ann', 'Announcements', { kind: 'announcement', sort_order: 1 }), sp('c-every', 'Everyone', { unread_count: 99, sort_order: 0 }),
    sp('s-1', 'Spring', { kind: 'section' }), sp('s-2', 'Inner', { kind: 'section', parent_id: 's-1' }),
    sp('c-in', 'Program chat', { parent_id: 's-1', unread_count: 2 }), sp('c-in2', 'Deep chat', { parent_id: 's-2', unread_count: 5 }),
    sp('c-gone', 'Old space', { left_at: '2026-12-01T00:00:00Z' }),
  ];
  mockLocked = [
    { id: 'l-1', name: 'Small group calls', kind: 'chat', parent_id: null, reason: { kind: 'package', packages: ['12-week plan'] } },
    { id: 'l-2', name: 'Hidden section', kind: 'section', parent_id: null, reason: { kind: 'coach' } },
  ];
};
const SETS: Record<string, () => void> = {
  full: FULL,
  'coach chat closed': () => { FULL(); mockClosed = true; },
  'no space yet': () => { mockRows = []; mockLocked = []; },
  'no coach, one space': () => { mockCoachId = null; mockRows = [sp('c-pub', 'Public club')]; mockLocked = []; },
  'no coach, no space': () => { mockCoachId = null; mockRows = []; mockLocked = []; },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCoachId = 'coach-1';
  mockClosed = false;
  mockApi.get.mockImplementation(async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 120 } : { name: 'Sam Carter' } }));
});
afterEach(() => client?.clear());

it('the store builds are there, and each has the classroom on and Learn off', () => {
  expect(stores.length).toBeGreaterThan(0);
  for (const b of stores) {
    const f = readBy(b.env);
    expect([f.communityClassroom, f.learnHub, f.communityHomeV2, f.communitySpaceChat]).toEqual([true, false, true, true]);
  }
});

it('a missing or a strange switch gives no row', () => {
  const env = stores[0].env;
  for (const v of [undefined, '', 'maybe', '0', 'no', 'FALSE ']) {
    expect(readBy({ ...env, EXPO_PUBLIC_FF_LEARN_HUB: v }).learnHub).toBe(false);
    expect(readBy({ ...env, EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS: v, EXPO_PUBLIC_FF_LEARN_HUB: 'true' }).communityClassroom).toBe(false);
  }
});

describe.each(Object.keys(SETS))('%s', (set) => {
  describe.each(['home', 'list'])('%s', (place) => {
    it.each(stores.map((b, i) => [i, b] as const))('store build %s: main less the one row', async (_i, b) => {
      SETS[set]();
      mockFlags = readBy(b.env);
      await open(place, '../SpaceTree');
      const mine = drawn();
      expect(all()).not.toMatch(/learn|classroom|lesson|coming\s+soon/i);
      await screen.unmount();
      await open(place, 'main');
      const old = drawn();
      const row = old.filter((x) => x.includes('space-row-classroom'));
      expect(row).toHaveLength(1);
      const rest = old.filter((x) => !x.includes('space-row-classroom'));
      // With no coach and no space the header Spaces held that one row alone, so it goes with it.
      expect(mine).toEqual(set === 'no coach, no space' ? rest.filter((x) => !x.includes('space-section-spaces')) : rest);
    });

    it.each([[true, true], [false, false], [false, true]])('classroom %s, learnHub %s: the same as main', async (communityClassroom, learnHub) => {
      SETS[set]();
      mockFlags = { ...readBy(stores[0].env), communityClassroom, learnHub };
      await open(place, '../SpaceTree');
      const mine = [drawn(), all()];
      await screen.unmount();
      await open(place, 'main');
      expect(mine).toEqual([drawn(), all()]);
    });
  });
});

/** Every button of the tree is tapped once, the ways in of the locked rows too; what each one opens. */
const taps = async (place: string, tree: string) => {
  await open(place, tree);
  const again = async () => {
    if (place === 'list' && !screen.queryByTestId('space-list')) { await fireEvent.press(screen.getByTestId('space-list-open')); await settled(); }
  };
  const ids = () => screen.queryAllByTestId(/^(space-row-(?!.*(badge|join)$)|locked-way-)/).map((n) => String(n.props.testID));
  const done = new Set<string>();
  for (let next = ids()[0]; next; next = ids().find((x) => !done.has(x)) as string) {
    done.add(next);
    await fireEvent.press(screen.getByTestId(next));
    await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
    await again();
  }
  return { ids: [...done], to: [...mockNavigate.mock.calls, ...mockReplace.mock.calls].map((c) => String(c[0])) };
};
it.each(['home', 'list'])('%s: every button tapped, none opens one of the four pages; main does', async (place) => {
  FULL();
  mockFlags = readBy(stores[0].env);
  const mine = await taps(place, '../SpaceTree');
  await screen.unmount();
  mockNavigate.mockClear(); mockReplace.mockClear();
  const old = await taps(place, 'main');
  const four = /^(CommunityClassroom|CommunityLessonDetail|Learn|LearnLesson)$/;
  expect(mine.to.filter((x) => four.test(x))).toEqual([]);
  expect(old.to.filter((x) => four.test(x))).toEqual(['CommunityClassroom']);
  expect(mine.ids.length).toBeGreaterThan(6);
  expect(mine.ids).toEqual(old.ids.filter((x) => x !== 'space-row-classroom'));
}, 30000);

it('no link of either role, and no notice, leads to the four pages', () => {
  const env = stores[0].env;
  mockFlags = readBy(env);
  const { resolveAppLink } = require('../../../navigation/incomingLinks') as typeof import('../../../navigation/incomingLinks');
  const push = require('../../../services/pushTapRouter') as typeof import('../../../services/pushTapRouter');
  const id = '11111111-2222-4333-8444-555555555555';
  for (const p of ['learn', 'lessons', `learn/${id}`, `lesson/${id}`, `lessons/${id}`, 'classroom', 'community/classroom', 'community/learn', 'community/lessons',
    `community/classroom/${id}`, `community/lesson/${id}`, `community/lessons/${id}`, 'CommunityClassroom', 'community/CommunityClassroom', `community/CommunityLessonDetail/${id}`, 'community/%63lassroom']) {
    expect([p, resolveAppLink(p, 'student'), resolveAppLink(p, 'coach')]).toEqual([p, null, null]);
  }
  for (const routes of [push.CLIENT_PUSH_ROUTES, push.COACH_PUSH_ROUTES]) {
    expect(JSON.stringify(Object.entries(routes).map(([k, f]) => [k, f()]))).not.toMatch(/learn|lesson|classroom/i);
  }
});
