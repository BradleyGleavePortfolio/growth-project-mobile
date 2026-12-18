/**
 * FIX-1072-1 F2 (OPERATOR RULING 7454677434): "a Join runs only for the account that tapped Join on this link and went
 * straight through p4's Create account or Log in, once; any other way of leaving that path drops the held Join".
 *
 * The real AuthNavigator (a native stack in a NavigationContainer) with its auth screens made shallow, the real signed-out
 * preview and p4, the real pushTapRouter. Back is the container's goBack. Sign-in is the auth stack unmounting (no
 * beforeRemove: trap 1), then the app session on a client root that records what it is sent. Sample names are made up.
 */
import React from 'react';
import { Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  NavigationContext,
  NavigationRouteContext,
  type ParamListBase,
} from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApi = { get: jest.fn(), post: jest.fn() };
const mockLeafNavs = new Map<string, { replace(name: string): void }>();

function mockLeaf(label: string) {
  return function LeafScreen() {
    const navigation = React.useContext(NavigationContext);
    const route = React.useContext(NavigationRouteContext);
    if (navigation && route) mockLeafNavs.set(route.name, navigation as unknown as { replace(name: string): void });
    return <Text>{label}</Text>;
  };
}

jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { communityTab: true, communitySpaceChat: true } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
for (const screen of [
  'auth/WelcomeScreen', 'auth/LoginScreen', 'auth/CreateAccountScreen', 'auth/ForgotPasswordScreen', 'auth/ResetPasswordScreen',
  'auth/RoleSelectionScreen', 'auth/AcceptInviteScreen', 'auth/AuthCallbackScreen', 'auth/EmailVerifiedScreen', 'support/SupportInboxScreen',
]) {
  jest.doMock(`../../../../screens/${screen}`, () => ({ __esModule: true, default: mockLeaf(screen) }));
}

const ROUTER = '../../../../services/pushTapRouter';
const SCREEN = '../../../../screens/community/PublicSpacePreviewScreen';
const TOKEN = 'Abcdefghij0123456789_-';
const OTHER = 'Zyxwvutsrq9876543210-_';
const COHORT = '6f0c2b1e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const PREVIEW = {
  space: { name: 'Morning Mobility', description: null, member_count: 212 },
  coach: { first_name: 'Sam', business_name: null, role_line: null, photo_url: null, initial: 'S' },
  posts: [],
  has_older: false,
  viewer: null,
};
const SIGNED_IN = { ...PREVIEW, viewer: { is_member: false, is_coach: false, first_name: 'Alex' } };
const JOINED = { cohort_id: COHORT, workspace_id: '1e2d3c4b-5a69-4788-9a0b-1c2d3e4f5a6b', joined_now: true, joined_at: '2026-12-06T08:00:00.000Z' };
const AUTH_ROUTES = ['Welcome', 'Login', 'CreateAccount', 'RoleSelection', 'PublicSpacePreview', 'PublicSpaceJoin'];
const CLIENT_ROUTES = ['Home', 'WorkoutTab', 'Log', 'MoreTab', 'CommunityTab'];

type Call = [string, { screen?: string; params?: { token?: string; join?: string } } | undefined];

function fakeRoot(routeNames: string[]) {
  const nav = {
    routeNames,
    navigate: jest.fn(),
    dispatch: jest.fn(),
    isReady: () => true,
    getRootState: () => ({ routeNames: nav.routeNames, routes: [] }),
  };
  return nav;
}

function screenNav() {
  return {
    navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn(), reset: jest.fn(),
    addListener: jest.fn(() => jest.fn()), getParent: () => ({ setParams: jest.fn() }),
  };
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

/** Sign-in on a client root: the held Joins it is sent (a navigate to the tab's preview with join '1'). */
function signInHeldJoins(): Call[] {
  const router = require(ROUTER);
  const root = fakeRoot(CLIENT_ROUTES);
  router.attachPushNavigator(root);
  router.setPushSession({ kind: 'app', userId: 'stranger', role: 'student' });
  return (root.navigate.mock.calls as Call[]).filter(([, p]) => p?.params?.join === '1');
}

/** A cold link signed out: the real auth stack opens its preview, and Join opens p4. */
async function openLinkSignedOut() {
  const router = require(ROUTER);
  const AuthNavigator = require('../../../../navigation/AuthNavigator').default;
  const ref = createNavigationContainerRef<ParamListBase>();
  const client = newClient();
  const app = (signedIn: boolean) => (
    <QueryClientProvider client={client}>
      <NavigationContainer ref={ref}>{signedIn ? <Text>the app</Text> : <AuthNavigator />}</NavigationContainer>
    </QueryClientProvider>
  );
  const ui = await render(app(false));
  await waitFor(() => expect(ref.isReady()).toBe(true));
  router.attachPushNavigator(ref);
  router.setPushSession({ kind: 'signedOut' });
  await act(async () => router.routeAppLink(`s/${TOKEN}`));
  await fireEvent.press(await ui.findByTestId('public-space-join'));
  expect(await ui.findByText('Join Morning Mobility')).toBeTruthy();
  return {
    ui,
    ref,
    stack: () => ref.getRootState().routes.map((r) => r.name),
    back: async () => act(() => ref.goBack()),
    /** The auth stack unmounts with no beforeRemove (sign-in), then the app session. */
    signIn: async () => {
      await ui.rerender(app(true));
      return signInHeldJoins();
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLeafNavs.clear();
  require(ROUTER).__resetPushTapRouterForTests();
  mockApi.get.mockResolvedValue({ data: PREVIEW });
});

describe('FIX-1072-1 F2: a held Join runs once, only on the straight path through p4', () => {
  it('H1 p4, Create account, Back to p4, Back out of p4 (the preview still open), then a sign-in: not joined', async () => {
    const s = await openLinkSignedOut();
    await fireEvent.press(s.ui.getByTestId('public-space-join-create'));
    expect(s.stack()).toEqual(['Welcome', 'PublicSpacePreview', 'PublicSpaceJoin', 'CreateAccount']);
    await s.back(); // sign-up left: p4 shows again
    await s.back(); // p4 removed; the preview stays open
    expect(s.stack()).toEqual(['Welcome', 'PublicSpacePreview']);
    expect(await s.signIn()).toEqual([]);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('H1b p4, Log in, Back to p4, then a sign-in lands while p4 shows: not joined', async () => {
    const s = await openLinkSignedOut();
    await fireEvent.press(s.ui.getByTestId('public-space-join-signin'));
    await s.back(); // sign-in left: p4 shows again
    expect(s.stack()).toEqual(['Welcome', 'PublicSpacePreview', 'PublicSpaceJoin']);
    expect(await s.signIn()).toEqual([]);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('H1c p4, Log in, Back to p4, then Create account and a sign-in: the straight path again, joined once', async () => {
    const s = await openLinkSignedOut();
    await fireEvent.press(s.ui.getByTestId('public-space-join-signin'));
    await s.back();
    await fireEvent.press(s.ui.getByTestId('public-space-join-create'));
    expect(s.stack()).toEqual(['Welcome', 'PublicSpacePreview', 'PublicSpaceJoin', 'CreateAccount']);
    expect(await s.signIn()).toEqual([['CommunityTab', { screen: 'PublicSpacePreview', params: { token: TOKEN, join: '1' }, initial: false }]]);
  });

  it('H2 the signed-out preview removed (a swipe or Back) after the hold: not joined; another link\'s preview removed keeps it', async () => {
    const router = require(ROUTER);
    router.attachPushNavigator(fakeRoot(AUTH_ROUTES));
    router.setPushSession({ kind: 'signedOut' });
    const { SignedOutPublicSpacePreview } = require(SCREEN);
    const listen = (on: Record<string, Array<() => void>>) => ({
      ...screenNav(),
      addListener: jest.fn((type: string, cb: () => void) => {
        (on[type] ??= []).push(cb);
        return () => undefined;
      }),
    });
    const mine: Record<string, Array<() => void>> = {};
    const other: Record<string, Array<() => void>> = {};
    await render(
      <QueryClientProvider client={newClient()}>
        <SignedOutPublicSpacePreview navigation={listen(mine)} route={{ params: { token: TOKEN } }} />
        <SignedOutPublicSpacePreview navigation={listen(other)} route={{ params: { token: OTHER } }} />
      </QueryClientProvider>,
    );
    router.holdPublicSpaceJoin(TOKEN); // p4's Create account on this link
    await act(async () => (other.beforeRemove ?? []).forEach((cb) => cb()));
    await act(async () => (mine.beforeRemove ?? []).forEach((cb) => cb()));
    expect(signInHeldJoins()).toEqual([]);

    router.__resetPushTapRouterForTests();
    router.attachPushNavigator(fakeRoot(AUTH_ROUTES));
    router.setPushSession({ kind: 'signedOut' });
    router.holdPublicSpaceJoin(TOKEN);
    await act(async () => (other.beforeRemove ?? []).forEach((cb) => cb()));
    expect(signInHeldJoins()).toHaveLength(1);
  });

  it('H3 p4, Log in, Back three times, Log in from Welcome: not joined', async () => {
    const s = await openLinkSignedOut();
    await fireEvent.press(s.ui.getByTestId('public-space-join-signin'));
    expect(s.stack()).toEqual(['Welcome', 'PublicSpacePreview', 'PublicSpaceJoin', 'Login']);
    await s.back();
    await s.back();
    await s.back();
    expect(s.stack()).toEqual(['Welcome']);
    await act(() => s.ref.navigate('Login'));
    expect(await s.signIn()).toEqual([]);
  });

  it('H4 p4, Create account, role selection, Back to p4, Back out of p4 and the preview, sign-in from Welcome: not joined', async () => {
    const s = await openLinkSignedOut();
    await fireEvent.press(s.ui.getByTestId('public-space-join-create'));
    await act(() => mockLeafNavs.get('CreateAccount')?.replace('RoleSelection'));
    expect(s.stack()).toEqual(['Welcome', 'PublicSpacePreview', 'PublicSpaceJoin', 'RoleSelection']);
    await s.back(); // role selection left: p4 shows again
    await s.back();
    await s.back();
    expect(s.stack()).toEqual(['Welcome']);
    await act(() => s.ref.navigate('Login'));
    expect(await s.signIn()).toEqual([]);
  });

  it('H6 p4, Create account, sign-in (the auth stack unmounts): the held Join reaches the app once, one POST, then p5', async () => {
    const s = await openLinkSignedOut();
    await fireEvent.press(s.ui.getByTestId('public-space-join-create'));
    const held = await s.signIn();
    expect(held).toEqual([['CommunityTab', { screen: 'PublicSpacePreview', params: { token: TOKEN, join: '1' }, initial: false }]]);

    mockApi.get.mockResolvedValue({ data: SIGNED_IN });
    mockApi.post.mockResolvedValue({ data: JOINED });
    const { default: PublicSpacePreviewScreen } = require(SCREEN);
    const space = await render(
      <QueryClientProvider client={newClient()}>
        <PublicSpacePreviewScreen navigation={screenNav()} route={{ params: held[0][1]?.params }} />
      </QueryClientProvider>,
    );
    expect(await space.findByText('You joined.')).toBeTruthy();
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect(mockApi.post).toHaveBeenCalledWith(`/community/spaces/${TOKEN}/join`);
  });
});
