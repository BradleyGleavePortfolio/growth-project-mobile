/**
 * FIX-1072-1 F1 (OPERATOR RULING 7454677434, LO and LS B1, LS N3): after a Join answers, the space list
 * (GET /community/cohorts, communityKeys.cohorts()) and this preview are read again before the space opens or p5 says
 * "You joined."; a re-read that fails never shows F06, F10 or F11 (the Join happened). After a Join from the tab's
 * params, the tab loses join '1', and its screen param only once the list read again holds the space.
 *
 * The real useCommunityCohorts and the real CommunityTabRoot run; the list's rows are my_role 'client'; only the wire,
 * the coach check and the two stacks the tab picks between are stand-ins. Sample names are made up.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApi = { get: jest.fn(), post: jest.fn() };
let mockNeedsCoach = true;
let mockLockRenders = 0;
const mockTab: { params?: Record<string, unknown>; setParams?: (p: object) => void; recreate?: () => void } = {};
const mockStackNav = {
  navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn(), reset: jest.fn(),
  addListener: jest.fn(() => () => undefined), getParent: () => ({ setParams: (p: object) => mockTab.setParams?.(p) }),
};

jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { communityTab: true, communitySpaceChat: true } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => true }));
jest.mock('../../../coachless/JoinCoachState', () => {
  const { Text: T } = require('react-native');
  return {
    __esModule: true,
    default: ({ title }: { title: string }) => <T>{title}</T>,
    useClientNeedsCoach: () => mockNeedsCoach,
    COMMUNITY_LOCK_TITLE: 'Community comes with a coach',
    COMMUNITY_LOCK_BODY: 'Community is where a coach and their clients talk. It opens once you join a coach.',
  };
});
// The tab's two stacks: Community as before (counted: the coach lock for her), and her own stack built from the tab's
// params when it is created (a nested navigator's first state), as CoachlessCommunityNavigator is.
jest.mock('../../../../navigation/CommunityNavigator', () => {
  const { Text: T } = require('react-native');
  return { __esModule: true, default: () => { mockLockRenders += 1; return <T>coach lock</T>; } };
});
jest.mock('../CoachlessCommunityNavigator', () => {
  const R = require('react');
  return {
    __esModule: true,
    default: function MockCoachlessStack() {
      const [start] = R.useState(() => mockTab.params as { screen?: string; params?: object } | undefined);
      const { default: Preview } = require('../../../../screens/community/PublicSpacePreviewScreen');
      const { CoachlessSpacesScreen } = require('../CoachlessPublicSpaces');
      return start?.screen === 'PublicSpacePreview'
        ? <Preview navigation={mockStackNav} route={{ params: start.params }} />
        : <CoachlessSpacesScreen navigation={mockStackNav} />;
    },
  };
});

const SCREEN = '../../../../screens/community/PublicSpacePreviewScreen';
const { default: PublicSpacePreviewScreen } = require(SCREEN);
const TOKEN = 'Abcdefghij0123456789_-';
const COHORT = '6f0c2b1e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const WORKSPACE = '1e2d3c4b-5a69-4788-9a0b-1c2d3e4f5a6b';
const SPACE = { name: 'Morning Mobility', description: null, member_count: 212 };
const PREVIEW = {
  space: SPACE,
  coach: { first_name: 'Sam', business_name: null, role_line: null, photo_url: null, initial: 'S' },
  posts: [],
  has_older: false,
  viewer: { is_member: false, is_coach: false, first_name: 'Alex' },
};
const SPACE_ROW = { id: COHORT, workspace_id: WORKSPACE, name: 'Morning Mobility', is_default: false, kind: 'chat', member_count: 213, my_role: 'client', left_at: null };
const JOINED = { cohort_id: COHORT, workspace_id: WORKSPACE, joined_now: true, joined_at: '2026-12-06T08:00:00.000Z' };

function httpError(status: number, data?: unknown): Error {
  return Object.assign(new Error(`status ${status}`), { isAxiosError: true, response: status ? { status, data } : undefined });
}

/** The server: the list and the preview change once the Join is in; a re-read of the preview can fail. */
function wire({ member = false, previewAfter = 'ok' }: { member?: boolean; previewAfter?: 'ok' | 'offline' | 'gone' } = {}) {
  let joined = false;
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/community/cohorts') return { data: { feature_flag_state: 'enabled', cohorts: joined ? [SPACE_ROW] : [] } };
    if (url !== `/public/spaces/${TOKEN}`) throw new Error(`unexpected GET ${url}`);
    if (!joined) return { data: { ...PREVIEW, viewer: { ...PREVIEW.viewer, is_member: member } } };
    if (previewAfter === 'offline') throw httpError(0);
    if (previewAfter === 'gone') throw httpError(404, { error: 'not_found', code: 'community.space.invite_not_found' });
    return { data: { ...PREVIEW, space: { ...SPACE, member_count: 213 }, viewer: { ...PREVIEW.viewer, is_member: true } } };
  });
  mockApi.post.mockImplementation(async (url: string) => {
    if (url !== `/community/spaces/${TOKEN}/join`) throw new Error(`unexpected POST ${url}`);
    joined = true;
    return { data: JOINED };
  });
}

const communityKeys = () => require('../../../../hooks/useCommunity').communityKeys;
const listed = (client: QueryClient) =>
  ((client.getQueryData(communityKeys().cohorts()) as { cohorts?: Array<{ id: string }> } | undefined)?.cohorts ?? []).map((c) => c.id);

/** A reader of the space list as the space chat reads it; each frame is reported. */
function SpaceReader({ onFrame }: { onFrame?: (name: string) => void }): React.ReactElement {
  const { useCommunityCohorts } = require('../../../../hooks/useCommunity');
  const cohort = (useCommunityCohorts().data?.cohorts ?? []).find((c: { id: string }) => c.id === COHORT);
  onFrame?.(cohort ? cohort.name : 'not in the list');
  return <Text>{cohort ? cohort.name : 'not in the list'}</Text>;
}

/** The Community tab: its params (setParams merges, as React Navigation's does) and CommunityTabRoot under them. */
function Tab({ initial }: { initial: Record<string, unknown> }): React.ReactElement {
  const [params, setParams] = React.useState(initial);
  const [generation, setGeneration] = React.useState(0);
  mockTab.params = params;
  mockTab.setParams = (p) => setParams((prev) => ({ ...prev, ...p }));
  mockTab.recreate = () => setGeneration((g) => g + 1);
  const CommunityTabRoot = require('../CommunityTabRoot').default;
  return <CommunityTabRoot key={generation} route={{ params }} />;
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

async function renderWith(el: React.ReactElement, client = newClient()) {
  return { client, ...(await render(<QueryClientProvider client={client}>{el}</QueryClientProvider>)) };
}

function screenNav() {
  return { ...mockStackNav, navigate: jest.fn(), replace: jest.fn(), setParams: jest.fn(), getParent: () => ({ setParams: jest.fn() }) };
}

const HELD = { screen: 'PublicSpacePreview', params: { token: TOKEN, join: '1' }, initial: false };

beforeEach(() => {
  jest.clearAllMocks();
  mockNeedsCoach = true;
  mockLockRenders = 0;
});

describe('FIX-1072-1 F1: a Join reads the space list and the preview again', () => {
  it('H6b the held Join (join 1): p5 draws the count read after the Join, 213 members, not 212', async () => {
    wire();
    const nav = screenNav();
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN, join: '1' } }} />);
    expect(await ui.findByText('You joined.')).toBeTruthy();
    expect(ui.getByText('213 members')).toBeTruthy();
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it.each(['offline', 'gone'] as const)('H6c the held Join, then the preview re-read fails (%s): p5 stays', async (previewAfter) => {
    wire({ previewAfter });
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN, join: '1' } }} />);
    expect(await ui.findByText('You joined.')).toBeTruthy();
    await act(async () => undefined);
    expect(ui.getByText('You joined.')).toBeTruthy();
    expect(ui.getByTestId('public-space-box')).toBeTruthy();
    expect(ui.queryByTestId('public-space-failed')).toBeNull();
    expect(ui.queryByTestId('public-space-dead')).toBeNull();
    expect(mockApi.post).toHaveBeenCalledTimes(1);
  });

  it("H7 a coached client's Join from F05, the list cached but watched by no one: the space chat's first frame finds the space", async () => {
    wire();
    mockNeedsCoach = false;
    const client = newClient();
    const seed = await renderWith(<SpaceReader />, client); // the Community tab read it, then the preview covered it
    await waitFor(() => expect(client.getQueryState(communityKeys().cohorts())?.status).toBe('success'));
    await seed.unmount();
    const nav = screenNav();
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN } }} />, client);
    await fireEvent.press(await ui.findByTestId('public-space-join'));
    expect(await ui.findByText('You joined.')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('public-space-box'));
    expect(nav.replace).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: COHORT });
    const frames: string[] = [];
    await renderWith(<SpaceReader onFrame={(name) => frames.push(name)} />, client);
    expect(frames[0]).toBe('Morning Mobility');
  });

  it("H8 a member's link (F12): one Join POST, and the list holds the space when the space opens", async () => {
    wire({ member: true });
    const client = newClient();
    const nav = screenNav();
    let atOpen: string[] = [];
    nav.replace.mockImplementation(() => void (atOpen = listed(client)));
    await renderWith(<><SpaceReader /><PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN } }} /></>, client);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: COHORT }));
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect(atOpen).toEqual([COHORT]);
  });

  it("H6 coachless: the held Join from the tab's params joins once, and her tab never flips to the coach lock", async () => {
    wire();
    const ui = await renderWith(<Tab initial={HELD} />);
    expect(await ui.findByText('You joined.')).toBeTruthy();
    await act(async () => undefined);
    expect(ui.getByText('You joined.')).toBeTruthy();
    expect(mockLockRenders).toBe(0);
    expect(mockApi.post).toHaveBeenCalledTimes(1);
  });

  it("H6d coachless, the Join and the list re-read slow: her tab keeps the preview, never the coach lock", async () => {
    wire();
    const get = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    const post = mockApi.post.getMockImplementation() as (url: string) => Promise<unknown>;
    let answerJoin = (): void => undefined;
    let answerList = (): void => undefined;
    const joinAnswered = new Promise<void>((resolve) => void (answerJoin = resolve));
    const listAnswered = new Promise<void>((resolve) => void (answerList = resolve));
    let posted = false;
    mockApi.post.mockImplementation(async (url: string) => {
      posted = true;
      await joinAnswered;
      return post(url);
    });
    mockApi.get.mockImplementation(async (url: string) => {
      if (posted && url === '/community/cohorts') await listAnswered;
      return get(url);
    });
    const ui = await renderWith(<Tab initial={HELD} />);
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(1)); // the Join runs
    await act(async () => undefined);
    expect(mockLockRenders).toBe(0);
    await act(async () => answerJoin()); // the Join answered; the list read again has not
    await act(async () => undefined);
    expect(mockLockRenders).toBe(0);
    await act(async () => answerList());
    expect(await ui.findByText('You joined.')).toBeTruthy();
    expect(mockLockRenders).toBe(0);
    expect(mockApi.post).toHaveBeenCalledTimes(1);
  });

  it("H5 a navigator re-created from the tab's params after the Join: no second Join, no space opened, her root lists it", async () => {
    wire();
    const ui = await renderWith(<Tab initial={HELD} />);
    expect(await ui.findByText('You joined.')).toBeTruthy();
    await act(async () => mockTab.recreate?.());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect(mockStackNav.replace).not.toHaveBeenCalled();
    expect(mockTab.params).toEqual(expect.not.objectContaining({ params: expect.objectContaining({ join: '1' }) }));
    expect(await ui.findByTestId(`community-public-space-${COHORT}`)).toBeTruthy();
  });

  // Class-first ([R24]): each member of the class, as it behaves after the fix, in one table.
  it.each([
    ["runJoin 'p5' (Join on F05)", async () => {
      wire();
      const client = newClient();
      const ui = await renderWith(<><SpaceReader /><PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} /></>, client);
      await fireEvent.press(await ui.findByTestId('public-space-join'));
      expect(await ui.findByText('You joined.')).toBeTruthy();
      expect(listed(client)).toEqual([COHORT]);
    }],
    ["runJoin 'space' (a member's link, F12)", async () => {
      wire({ member: true });
      const client = newClient();
      const nav = screenNav();
      let atOpen: string[] = [];
      nav.replace.mockImplementation(() => void (atOpen = listed(client)));
      await renderWith(<><SpaceReader /><PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN } }} /></>, client);
      await waitFor(() => expect(nav.replace).toHaveBeenCalledTimes(1));
      expect(atOpen).toEqual([COHORT]);
    }],
    ["holdPublicSpaceJoin's caller (p4's Create account, then p4 removed)", async () => {
      const router = require('../../../../services/pushTapRouter');
      router.__resetPushTapRouterForTests();
      router.setPushSession({ kind: 'signedOut' });
      const on: Record<string, Array<() => void>> = {};
      const nav = { ...screenNav(), addListener: jest.fn((type: string, cb: () => void) => ((on[type] ??= []).push(cb), () => undefined)) };
      const { default: Sheet } = require('../PublicSpaceJoinSheet');
      const ui = await render(<Sheet navigation={nav} route={{ params: { token: TOKEN, name: 'Morning Mobility' } }} />);
      await fireEvent.press(ui.getByTestId('public-space-join-create'));
      await act(async () => (on.beforeRemove ?? []).forEach((cb) => cb()));
      const root = { navigate: jest.fn(), dispatch: jest.fn(), isReady: () => true, getRootState: () => ({ routeNames: ['Home', 'CommunityTab'], routes: [] }) };
      router.attachPushNavigator(root);
      router.setPushSession({ kind: 'app', userId: 'stranger', role: 'student' });
      expect(root.navigate).not.toHaveBeenCalled();
    }],
    ["the tab params' readers (useCoachlessPublicSpaces, CommunityTabRoot)", async () => {
      wire();
      const ui = await renderWith(<Tab initial={HELD} />);
      expect(await ui.findByText('You joined.')).toBeTruthy();
      expect((mockTab.params?.params as { join?: string } | undefined)?.join).toBeUndefined();
      expect(mockLockRenders).toBe(0);
    }],
  ])('K1 class: %s', async (_member, run) => run());
});
