/**
 * PUBLIC-SPACE-JOIN-M: a coach's public space link (tgp://s/<token>, https://app.trygrowthproject.com/s/<token>) opens
 * his posts (owner pick #ALM-P5 Style 1, #203-E139), then sign-up, Join and the space; a client with no coach finds
 * the public spaces she joined in Community.
 *
 * The class (R24): every path a public-space token takes (the link, the read, Join, held across sign-up) keeps it in
 * memory only, and nothing of a member is drawn. Members: resolveAppLink, routeAppLink, setPushSession, the API module,
 * the preview. A new file is reached by require() inside the case, so its absence is that case's red.
 *
 * Server shapes: growth-project-backend#1285 CONTRACT 7442354208 (GET /api/public/spaces/:token) and #1271 CONTRACT
 * 7359887564 (POST /api/community/spaces/:token/join). Sample names and words are made up.
 */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, dehydrate, onlineManager } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const mockApi = { get: jest.fn(), post: jest.fn() };
let mockNeedsCoach = false;
let mockCohorts: { data?: { cohorts: Array<Record<string, unknown>> }; isLoading?: boolean } = {};

jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: { communityTab: true, communitySpaceChat: true, coachCommunity: true },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../coachless/JoinCoachState', () => {
  const { Text: T } = require('react-native');
  return {
    useClientNeedsCoach: () => mockNeedsCoach,
    COMMUNITY_LOCK_TITLE: 'Community comes with a coach',
    COMMUNITY_LOCK_BODY: 'Community is where a coach and their clients talk. It opens once you join a coach.',
    JoinCoachState: ({ title }: { title: string }) => <T>{title}</T>,
  };
});
jest.mock('../../../../hooks/useCommunity', () => ({ communityKeys: jest.requireActual('../../../../hooks/useCommunity').communityKeys, useCommunityCohorts: () => mockCohorts }));

const ROUTER = '../../../../services/pushTapRouter';
const LINKS = '../../../../navigation/incomingLinks';
const API = '../../../../api/publicSpacesApi';
const SCREEN = '../../../../screens/community/PublicSpacePreviewScreen';
const SHEET = '../PublicSpaceJoinSheet';
const COACHLESS = '../CoachlessPublicSpaces';

const TOKEN = 'Abcdefghij0123456789_-';
const COHORT = '6f0c2b1e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const POST_TEXT = 'Every weekday I post one 10-minute routine here. Do it, then tell us how it went.';
const PREVIEW = {
  space: { name: 'Morning Mobility', description: 'Ten minutes of mobility every weekday at 7 AM.', member_count: 212 },
  coach: { first_name: 'Sam', business_name: "Sam's Strength Club", role_line: 'Strength coach', photo_url: null, initial: 'S' },
  posts: [
    {
      id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
      title: null,
      text: POST_TEXT,
      created_at: '2026-12-05T15:00:00.000Z',
      pinned: false,
      reply_count: 38,
      reactions: { '\u{1F4AA}': 54, '\u{1F44D}': 12 }, // the server's emoji kinds, escaped (quietLuxuryDoctrine: no pictograph in source)
    },
  ],
  has_older: false,
  viewer: null,
};
const SIGNED_IN = { ...PREVIEW, viewer: { is_member: false, is_coach: false, first_name: 'Alex' } };
const MEMBER = { ...PREVIEW, viewer: { is_member: true, is_coach: false, first_name: 'Alex' } };
const JOINED = { cohort_id: COHORT, workspace_id: '1e2d3c4b-5a69-4788-9a0b-1c2d3e4f5a6b', joined_now: true, joined_at: '2026-12-05T18:00:00.000Z' };

const AUTH_ROUTES = ['Welcome', 'Login', 'CreateAccount', 'RoleSelection', 'PublicSpacePreview', 'PublicSpaceJoin'];
const ONBOARDING_ROUTES = ['LeanQ1'];
const CLIENT_ROUTES = ['Home', 'WorkoutTab', 'Log', 'MoreTab', 'CommunityTab'];
const COACH_ROUTES = ['ClientsStack', 'Messages', 'CommunityStack', 'SettingsStack'];

function httpError(status: number, data?: unknown): Error {
  return Object.assign(new Error(`status ${status}`), { isAxiosError: true, response: status ? { status, data } : undefined });
}

function fakeRoot(routeNames: string[]) {
  const nav = {
    ready: true,
    routeNames,
    navigate: jest.fn(),
    dispatch: jest.fn(),
    isReady: () => nav.ready,
    getRootState: () => ({ routeNames: nav.routeNames, routes: [] }),
  };
  return nav;
}

function screenNav() {
  return { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn(), reset: jest.fn(), addListener: jest.fn(() => jest.fn()), getParent: () => ({ setParams: jest.fn() }) };
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

async function renderWith(el: React.ReactElement, client = newClient()) {
  return { client, ...(await render(<QueryClientProvider client={client}>{el}</QueryClientProvider>)) };
}

/** The app persister's rule (src/services/queryClient.ts shouldDehydrateQuery; paused mutations by default). */
function savedCache(client: QueryClient): string {
  const { serializePersistedClient } = jest.requireActual('../../../../services/queryClient');
  const clientState = dehydrate(client, { shouldDehydrateQuery: (q: { meta?: { persist?: boolean } }) => q.meta?.persist !== false });
  return serializePersistedClient({ buster: 'test', timestamp: 0, clientState });
}

const drawn = (ui: { toJSON: () => unknown }) => JSON.stringify(ui.toJSON());

beforeEach(() => {
  jest.clearAllMocks();
  mockNeedsCoach = false;
  mockCohorts = {};
  onlineManager.setOnline(true);
  require(ROUTER).__resetPushTapRouterForTests();
});

describe('PUBLIC-SPACE-JOIN-M: a public space link opens its preview, then sign-up and Join', () => {
  it('c1 extra member fields (an author name, a members list) draw nothing; the coach post is drawn', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValueOnce({
      data: {
        ...SIGNED_IN,
        members: [{ first_name: 'Priya', photo_url: 'https://example.invalid/p.png' }],
        posts: [{ ...PREVIEW.posts[0], author_name: 'Priya', author: { first_name: 'Priya' }, reactors: ['Priya'] }],
      },
    });
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    expect(await ui.findByText(POST_TEXT)).toBeTruthy();
    expect(ui.getAllByText('Sam').length).toBeGreaterThan(0);
    expect(drawn(ui)).not.toMatch(/Priya|example\.invalid/);
  });

  it('a space with one person in it says "1 member", on its preview and in the list of a client with no coach', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValueOnce({ data: { ...SIGNED_IN, space: { ...SIGNED_IN.space, member_count: 1 } } });
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    expect(await ui.findByText('1 member')).toBeTruthy();
    await ui.unmount();
    const { CoachlessSpacesScreen } = require(COACHLESS);
    mockNeedsCoach = true;
    mockCohorts = { data: { cohorts: [{ id: COHORT, workspace_id: JOINED.workspace_id, name: 'Open walks', is_default: false, kind: 'chat', member_count: 1, my_role: 'student', left_at: null }] } };
    expect((await render(<CoachlessSpacesScreen navigation={screenNav()} />)).getByText('1 member')).toBeTruthy();
  });

  it('c2 a malformed token, an unknown one and the 404 at Join draw one F10', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    const F10 = 'This link doesn’t work';
    const bad = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: 'abc' } }} />);
    expect(await bad.findByText(F10)).toBeTruthy();
    expect(mockApi.get).not.toHaveBeenCalled();
    await bad.unmount();

    mockApi.get.mockRejectedValueOnce(httpError(404, { error: 'not_found', code: 'community.space.invite_not_found' }));
    const unknown = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    expect(await unknown.findByText(F10)).toBeTruthy();
    expect(unknown.getByText('The coach may have reset it, or the space has closed. Ask whoever shared it for a new link.')).toBeTruthy();
    await unknown.unmount();

    // H3: the coach reset the link between the preview and Join.
    mockApi.get.mockResolvedValueOnce({ data: SIGNED_IN });
    mockApi.post.mockRejectedValueOnce(httpError(404, { error: 'not_found', code: 'community.space.invite_not_found' }));
    const reset = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    await fireEvent.press(await reset.findByTestId('public-space-join'));
    expect(await reset.findByText(F10)).toBeTruthy();
  });

  it('c3 cold link, signed out: the preview opens over the auth stack and draws F01', async () => {
    const router = require(ROUTER);
    const root = fakeRoot(AUTH_ROUTES);
    root.ready = false;
    router.attachPushNavigator(root);
    router.routeAppLink(`s/${TOKEN}`);
    root.ready = true;
    router.setPushSession({ kind: 'signedOut' });
    router.flushPendingPushTap();
    expect(root.navigate).toHaveBeenCalledWith('PublicSpacePreview', { token: TOKEN });

    const { SignedOutPublicSpacePreview } = require(SCREEN);
    mockApi.get.mockResolvedValueOnce({ data: PREVIEW });
    const ui = await renderWith(<SignedOutPublicSpacePreview navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    expect(await ui.findByText(POST_TEXT)).toBeTruthy();
    expect(ui.getByText('Join space')).toBeTruthy();
    expect(ui.getByText('Joining is free. Members see first names only.')).toBeTruthy();
    expect(ui.getByText('38 replies. Join to read them.')).toBeTruthy();
    expect(mockApi.get).toHaveBeenCalledWith(`/public/spaces/${TOKEN}`);
  });

  it('c4 warm link, signed in: the preview opens in Community and draws F05', async () => {
    const router = require(ROUTER);
    const root = fakeRoot(CLIENT_ROUTES);
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'app', userId: 'client-a', role: 'student' });
    router.routeAppLink(`s/${TOKEN}`);
    expect(root.navigate).toHaveBeenCalledWith('CommunityTab', { screen: 'PublicSpacePreview', params: { token: TOKEN }, initial: false });

    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValueOnce({ data: SIGNED_IN });
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    expect(await ui.findByText('You’ll show as Alex. Members see first names only.')).toBeTruthy();
    expect(ui.getByText('Join space')).toBeTruthy();
  });

  it('c5 stranger: Join, p4, Create account, the onboarding roots, the same space, one join POST', async () => {
    const router = require(ROUTER);
    const root = fakeRoot(AUTH_ROUTES);
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'signedOut' });
    router.routeAppLink(`s/${TOKEN}`);
    expect(root.navigate).toHaveBeenCalledWith('PublicSpacePreview', { token: TOKEN });

    // F01: Join opens p4 (S2_p4_join).
    const { SignedOutPublicSpacePreview, default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValueOnce({ data: PREVIEW });
    const nav = screenNav();
    const preview = await renderWith(<SignedOutPublicSpacePreview navigation={nav} route={{ params: { token: TOKEN } }} />);
    await fireEvent.press(await preview.findByTestId('public-space-join'));
    expect(nav.navigate).toHaveBeenCalledWith('PublicSpaceJoin', { token: TOKEN, name: 'Morning Mobility' });
    expect(mockApi.post).not.toHaveBeenCalled();
    await preview.unmount();

    // p4: Create account opens today's sign-up; the link stays held with its Join.
    const { default: PublicSpaceJoinSheet } = require(SHEET);
    const sheetNav = screenNav();
    const sheet = await render(<PublicSpaceJoinSheet navigation={sheetNav} route={{ params: { token: TOKEN, name: 'Morning Mobility' } }} />);
    expect(sheet.getByText('Join Morning Mobility')).toBeTruthy();
    expect(sheet.getByText('Make a free TGP account to join, or sign in.')).toBeTruthy();
    expect(sheet.getByText('After that you land back here, in the space.')).toBeTruthy();
    await fireEvent.press(sheet.getByText('Create account'));
    expect(sheetNav.navigate).toHaveBeenCalledWith('CreateAccount');
    await sheet.unmount();

    // Sign-up, then every onboarding root holds it; the app gets the same space with its Join.
    root.navigate.mockClear();
    root.routeNames = ONBOARDING_ROUTES;
    router.setPushSession({ kind: 'onboarding', userId: 'stranger' });
    router.flushPendingPushTap();
    expect(root.navigate).not.toHaveBeenCalled();
    root.routeNames = CLIENT_ROUTES;
    router.setPushSession({ kind: 'app', userId: 'stranger', role: 'student' });
    expect(root.navigate).toHaveBeenCalledTimes(1);
    expect(root.navigate).toHaveBeenCalledWith('CommunityTab', {
      screen: 'PublicSpacePreview', params: { token: TOKEN, join: '1' }, initial: false,
    });

    // The space: one join POST, then p5.
    mockApi.get.mockResolvedValue({ data: SIGNED_IN });
    mockApi.post.mockResolvedValueOnce({ data: JOINED });
    const spaceNav = screenNav();
    const space = await renderWith(<PublicSpacePreviewScreen navigation={spaceNav} route={{ params: { token: TOKEN, join: '1' } }} />);
    expect(await space.findByText('You joined.')).toBeTruthy();
    expect(space.getByText('Say hello or just follow along.')).toBeTruthy();
    await space.rerender(<QueryClientProvider client={space.client}><PublicSpacePreviewScreen navigation={spaceNav} route={{ params: { token: TOKEN, join: '1' } }} /></QueryClientProvider>);
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(1));
    expect(mockApi.post).toHaveBeenCalledWith(`/community/spaces/${TOKEN}/join`);
  });

  it('c6 signed-in non-member: Join posts once, then p5', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValue({ data: SIGNED_IN });
    mockApi.post.mockResolvedValueOnce({ data: JOINED });
    const nav = screenNav();
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN } }} />);
    const join = await ui.findByTestId('public-space-join');
    await fireEvent.press(join);
    await fireEvent.press(join);
    expect(await ui.findByText('You joined.')).toBeTruthy();
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    await fireEvent.press(ui.getByTestId('public-space-box'));
    expect(nav.replace).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: COHORT });
  });

  it('c7 member: F12 opens the join answer\'s cohort_id', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValueOnce({ data: MEMBER });
    mockApi.post.mockResolvedValueOnce({ data: { ...JOINED, joined_now: false } });
    const nav = screenNav();
    await renderWith(<PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN } }} />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: COHORT }));
    expect(mockApi.post).toHaveBeenCalledTimes(1);
  });

  it('c8 coachless joiner: Community lists that space only', async () => {
    const { CoachlessSpacesScreen, useCoachlessPublicSpaces } = require(COACHLESS);
    mockNeedsCoach = true;
    mockCohorts = {
      data: {
        cohorts: [
          { id: COHORT, workspace_id: JOINED.workspace_id, name: 'Morning Mobility', is_default: false, kind: 'chat', member_count: 213, my_role: 'student', left_at: null },
          { id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', workspace_id: JOINED.workspace_id, name: 'Left Space', is_default: false, kind: 'chat', member_count: 9, my_role: 'student', left_at: '2026-12-01T00:00:00.000Z' },
        ],
      },
    };
    function Probe() {
      return <Text>{useCoachlessPublicSpaces(undefined) ? 'her spaces' : 'the coach lock'}</Text>;
    }
    expect((await render(<Probe />)).getByText('her spaces')).toBeTruthy();
    const nav = screenNav();
    const ui = await render(<CoachlessSpacesScreen navigation={nav} />);
    expect(ui.getByText('Morning Mobility')).toBeTruthy();
    expect(ui.queryByText('Left Space')).toBeNull();
    expect(ui.queryByText('Community comes with a coach')).toBeNull();
    await fireEvent.press(ui.getByText('Morning Mobility'));
    expect(nav.navigate).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: COHORT });
  });

  it("KT-2: a coachless joiner's spaces list draws a space's name and count only, never a person; a space she left, or one the next read leaves out (a removal, a ban), is not drawn", async () => {
    const { CoachlessSpacesScreen } = require(COACHLESS);
    mockNeedsCoach = true;
    const SECOND = '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1e';
    const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
      id, workspace_id: JOINED.workspace_id, name, is_default: false, kind: 'chat', member_count: 9, my_role: 'student', left_at: null, ...extra,
    });
    mockCohorts = {
      data: {
        cohorts: [
          row(COHORT, 'Morning Mobility', { last_message: { author_name: 'Priya', text: 'See you at seven' }, members: [{ first_name: 'Priya' }] }),
          row(SECOND, 'Evening Stretch'),
          row('9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f', 'Left Space', { left_at: '2026-12-01T00:00:00.000Z' }),
        ],
      },
    };
    const ui = await render(<CoachlessSpacesScreen navigation={screenNav()} />);
    expect(ui.getByText('Morning Mobility')).toBeTruthy();
    expect(ui.getAllByText('9 members')).toHaveLength(2);
    expect(drawn(ui)).not.toMatch(/Priya|See you|Left Space/);
    mockCohorts = { data: { cohorts: [row(SECOND, 'Evening Stretch')] } };
    await ui.rerender(<CoachlessSpacesScreen navigation={screenNav()} />);
    expect(ui.queryByText('Morning Mobility')).toBeNull();
    expect(ui.getByText('Evening Stretch')).toBeTruthy();
  });

  it('c8b the Community tab: a client with a coach gets Community as before; with no coach, her public spaces (a joined one, or a link\'s preview) behind the terms; with none, the coach lock', async () => {
    let coachless = false;
    const reads: unknown[] = [];
    let Root: React.ComponentType<{ route?: { params?: unknown } }> = () => null;
    jest.isolateModules(() => {
      jest.doMock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => coachless }));
      jest.doMock('../../../../hooks/useCommunity', () => ({ useCommunityCohorts: (enabled: unknown) => (reads.push(enabled), mockCohorts) }));
      jest.doMock('../../../../navigation/CommunityNavigator', () => {
        const { Text: T } = require('react-native');
        return { __esModule: true, default: () => <T>Community as before</T> };
      });
      jest.doMock('../CoachlessCommunityNavigator', () => {
        const { Text: T } = require('react-native');
        return { __esModule: true, default: () => <T>her public spaces</T> };
      });
      Root = require('../CommunityTabRoot').default;
    });
    const joined = { data: { cohorts: [{ id: COHORT, workspace_id: JOINED.workspace_id, name: 'Morning Mobility', is_default: false, kind: 'chat', member_count: 213, my_role: 'student', left_at: null }] } };
    const tab = async (route?: { params?: unknown }) => drawn(await render(<Root route={route} />));
    mockCohorts = joined;
    expect(await tab()).toContain('Community as before'); // a client with a coach
    coachless = true;
    mockNeedsCoach = false;
    expect(await tab()).toContain('Community as before'); // no coach_id, not a client (a coach)
    expect(reads).toEqual([]); // neither mounts the public-space read
    mockNeedsCoach = true;
    expect(await tab()).toContain('her public spaces');
    mockCohorts = { data: { cohorts: [] } };
    expect(await tab()).toContain('Community as before'); // the coach lock, inside CommunityNavigator
    expect(await tab({ params: { screen: 'PublicSpacePreview', params: { token: TOKEN } } })).toContain('her public spaces');
    // her stack sits behind the community terms, and holds only what her public spaces reach (her list at its root)
    const own = fs.readFileSync(path.resolve(__dirname, '../CoachlessCommunityNavigator.tsx'), 'utf8');
    expect(own).toMatch(/export default function CoachlessCommunityNavigator\(\): React\.ReactElement \{\s*return \(\s*<CommunityTermsGate>\s*<CoachlessStack\.Navigator[^>]*>\s*<CoachlessStack\.Screen name="CommunityTab" component=\{CoachlessSpacesScreen\} \/>[\s\S]*<\/CoachlessStack\.Navigator>\s*<\/CommunityTermsGate>/);
    expect([...own.matchAll(/<CoachlessStack\.Screen name="(\w+)"/g)].map((m) => m[1])).toEqual(['CommunityTab', 'PublicSpacePreview', 'CommunitySpaceChat', 'CommunitySafety']);
    // the tab's line as main has it (communityFlagOff.test.ts reads it as text); the name it mounts is this root
    const client = fs.readFileSync(path.resolve(__dirname, '../../../../navigation/ClientNavigator.tsx'), 'utf8');
    expect(client).toMatch(/^import CommunityNavigator from '\.\.\/components\/community\/public\/CommunityTabRoot';$/m);
    expect(client).toMatch(/name="CommunityTab"\s+component=\{CommunityNavigator\}/);
  });

  it('c9 F11: the read fails (offline, 5xx, 503), Try again', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    for (const failure of [httpError(0), httpError(500), httpError(503, { disabled: true, retry_after: null, error: 'community.disabled' })]) {
      mockApi.get.mockReset();
      mockApi.get.mockRejectedValueOnce(failure).mockResolvedValueOnce({ data: SIGNED_IN });
      const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
      expect(await ui.findByText('This space didn’t load.')).toBeTruthy();
      expect(ui.getByText('Check your connection, then try again.')).toBeTruthy();
      await fireEvent.press(ui.getByText('Try again'));
      expect(await ui.findByText(POST_TEXT)).toBeTruthy();
      await ui.unmount();
    }
  });

  it('c10 F06 on an offline Join: no dead end', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValue({ data: SIGNED_IN });
    mockApi.post.mockRejectedValueOnce(httpError(0)).mockResolvedValueOnce({ data: JOINED });
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    await fireEvent.press(await ui.findByTestId('public-space-join'));
    expect(await ui.findByText('You didn’t join yet. Check your connection, then try again.')).toBeTruthy();
    await fireEvent.press(ui.getByText('Try again'));
    expect(await ui.findByText('You joined.')).toBeTruthy();
    expect(mockApi.post).toHaveBeenCalledTimes(2);
  });

  it('c11 app.json has the two s/ rows, pathPrefix "/s/"', () => {
    const app = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../../app.json'), 'utf8'));
    const filters = app.expo.android.intentFilters as Array<{ data: Array<Record<string, string>> }>;
    const rows = filters.flatMap((filter) => filter.data);
    expect(rows).toContainEqual({ scheme: 'tgp', host: 's' });
    expect(rows).toContainEqual({ scheme: 'https', host: 'app.trygrowthproject.com', pathPrefix: '/s/' });
    expect(rows.filter((row) => row.pathPrefix === '/s')).toEqual([]);
  });

  it('c12 a link held signed out never reaches a second account (A in and out, then B)', () => {
    const router = require(ROUTER);
    const root = fakeRoot(AUTH_ROUTES);
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'signedOut' });
    router.routeAppLink(`s/${TOKEN}`);
    root.routeNames = ONBOARDING_ROUTES;
    router.setPushSession({ kind: 'onboarding', userId: 'account-a' });
    root.routeNames = AUTH_ROUTES;
    router.setPushSession({ kind: 'signedOut' });
    router.flushPendingPushTap();
    root.navigate.mockClear();
    root.routeNames = CLIENT_ROUTES;
    router.setPushSession({ kind: 'app', userId: 'account-b', role: 'student' });
    router.flushPendingPushTap();
    expect(root.navigate).not.toHaveBeenCalled();
  });

  it('c12b the Join held at p4 never reaches a second account: B opening the link sees the preview, not a join', () => {
    const router = require(ROUTER);
    const root = fakeRoot(AUTH_ROUTES);
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'signedOut' });
    router.routeAppLink(`s/${TOKEN}`);
    router.holdPublicSpaceJoin(TOKEN);
    root.routeNames = ONBOARDING_ROUTES;
    router.setPushSession({ kind: 'onboarding', userId: 'account-a' });
    root.routeNames = AUTH_ROUTES;
    router.setPushSession({ kind: 'signedOut' });
    root.navigate.mockClear();
    root.routeNames = CLIENT_ROUTES;
    router.setPushSession({ kind: 'app', userId: 'account-b', role: 'student' });
    expect(root.navigate).not.toHaveBeenCalled();
    router.routeAppLink(`s/${TOKEN}`);
    expect(root.navigate).toHaveBeenCalledTimes(1);
    expect(root.navigate).toHaveBeenCalledWith('CommunityTab', { screen: 'PublicSpacePreview', params: { token: TOKEN }, initial: false });
  });

  it('c13 after a preview and an offline Join, the cache as queryClient.ts saves it holds no token', async () => {
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    mockApi.get.mockResolvedValue({ data: SIGNED_IN });
    mockApi.post.mockRejectedValue(httpError(0));
    const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
    const join = await ui.findByTestId('public-space-join');
    await act(async () => { onlineManager.setOnline(false); });
    await fireEvent.press(join);
    expect(await ui.findByText('You didn’t join yet. Check your connection, then try again.')).toBeTruthy();
    expect(ui.client.getQueryCache().getAll().length).toBeGreaterThan(0);
    expect(savedCache(ui.client)).not.toContain(TOKEN);
    expect(savedCache(ui.client)).not.toContain('Abcdefghij');
  });
});

describe('PUBLIC-SPACE-JOIN-M: unchanged', () => {
  it('U1 client, no coach, no public space: the coach lock', async () => {
    const { useCoachlessPublicSpaces } = require(COACHLESS);
    mockNeedsCoach = true;
    mockCohorts = { data: { cohorts: [] } };
    function Probe() {
      return <Text>{useCoachlessPublicSpaces(undefined) ? 'her spaces' : 'the coach lock'}</Text>;
    }
    expect((await render(<Probe />)).getByText('the coach lock')).toBeTruthy();
  });

  it('U2 tgp://join/<code>: CreateAccount and its code, never the queue', () => {
    const router = require(ROUTER);
    const { incomingLinkPath, isPublicLinkPath } = require(LINKS);
    const root = fakeRoot(AUTH_ROUTES);
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'signedOut' });
    const joinPath = incomingLinkPath('tgp://join/ABC123');
    expect(joinPath).toBe('join/ABC123');
    expect(isPublicLinkPath(joinPath)).toBe(true);
    router.routeAppLink(joinPath);
    router.flushPendingPushTap();
    expect(root.navigate).not.toHaveBeenCalled();
    expect(isPublicLinkPath(`s/${TOKEN}`)).toBe(false);
  });

  it('U3 a held push tap at sign-out is dropped', () => {
    const router = require(ROUTER);
    const root = fakeRoot(CLIENT_ROUTES);
    root.ready = false;
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'app', userId: 'account-a', role: 'student' });
    router.routePushTap('Habits', undefined, 'n-1');
    router.setPushSession({ kind: 'signedOut' });
    root.ready = true;
    router.setPushSession({ kind: 'app', userId: 'account-b', role: 'student' });
    router.flushPendingPushTap();
    expect(root.navigate).not.toHaveBeenCalled();
  });

  it('U4 a coach account opens s/<token>: their Community, never the preview (FIX-1104-1)', () => {
    const router = require(ROUTER);
    const { resolveAppLink } = require(LINKS);
    const root = fakeRoot(COACH_ROUTES);
    router.attachPushNavigator(root);
    router.setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
    router.routeAppLink(`s/${TOKEN}`);
    router.flushPendingPushTap();
    expect(root.navigate.mock.calls).toEqual([['CommunityStack', undefined]]);
    expect(resolveAppLink(`s/${TOKEN}`, 'coach')).toEqual({ root: 'CommunityStack' });
  });
});

/**
 * Class-first (R24): one table over the class. Each member keeps the token in memory (no AsyncStorage, no SecureStore
 * write carries it) and draws nothing of a member.
 */
describe('PUBLIC-SPACE-JOIN-M class: the public-space token in memory only, nothing of a member drawn', () => {
  const written = async (): Promise<string> => {
    const keys = await AsyncStorage.getAllKeys();
    const saved = await AsyncStorage.getMany(keys);
    const secure = (SecureStore as unknown as { __store: Map<string, string> }).__store;
    return JSON.stringify([saved, Array.from(secure.entries())]);
  };
  const members: Array<[string, () => Promise<void> | void]> = [
    ['resolveAppLink: s/<token> opens the preview for a client, a coach\'s Community without the token', () => {
      const { resolveAppLink } = require(LINKS);
      expect(resolveAppLink(`s/${TOKEN}`, 'student')).toEqual({ root: 'CommunityTab', screen: 'PublicSpacePreview', params: { token: TOKEN }, initial: false });
      expect(resolveAppLink(`s/${TOKEN}`, 'coach')).toEqual({ root: 'CommunityStack' });
    }],
    ['routeAppLink: held in memory to sign-in', () => {
      const router = require(ROUTER);
      router.attachPushNavigator(fakeRoot(AUTH_ROUTES));
      router.setPushSession({ kind: 'signedOut' });
      router.routeAppLink(`s/${TOKEN}`);
    }],
    ['setPushSession: sign-out drops it once an account held it', () => {
      const router = require(ROUTER);
      const root = fakeRoot(ONBOARDING_ROUTES);
      router.attachPushNavigator(root);
      router.routeAppLink(`s/${TOKEN}`);
      router.setPushSession({ kind: 'onboarding', userId: 'account-a' });
      router.setPushSession({ kind: 'signedOut' });
      root.routeNames = CLIENT_ROUTES;
      router.setPushSession({ kind: 'app', userId: 'account-b', role: 'student' });
      expect(root.navigate).not.toHaveBeenCalled();
    }],
    ['the API module: the token encodeURIComponent’d in both routes', async () => {
      const { publicSpacesApi } = require(API);
      mockApi.get.mockResolvedValueOnce({ data: PREVIEW });
      mockApi.post.mockResolvedValueOnce({ data: JOINED });
      await publicSpacesApi.getPreview('a/b?c');
      await publicSpacesApi.join('a/b?c');
      expect(mockApi.get).toHaveBeenCalledWith('/public/spaces/a%2Fb%3Fc');
      expect(mockApi.post).toHaveBeenCalledWith('/community/spaces/a%2Fb%3Fc/join');
    }],
    ['the preview: its read is never saved, and no member is drawn', async () => {
      const { default: PublicSpacePreviewScreen } = require(SCREEN);
      mockApi.get.mockResolvedValueOnce({ data: { ...SIGNED_IN, members: [{ first_name: 'Priya' }] } });
      const ui = await renderWith(<PublicSpacePreviewScreen navigation={screenNav()} route={{ params: { token: TOKEN } }} />);
      expect(await ui.findByText(POST_TEXT)).toBeTruthy();
      expect(drawn(ui)).not.toContain('Priya');
      expect(savedCache(ui.client)).not.toContain(TOKEN);
    }],
  ];
  it.each(members)('%s', async (_name, run) => {
    await run();
    expect(await written()).not.toContain(TOKEN);
  });
});
