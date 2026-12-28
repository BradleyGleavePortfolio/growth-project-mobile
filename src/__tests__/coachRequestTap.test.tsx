/**
 * COACH-REQUEST-PUSH-M (#ALM-E233): a client sent the coach a request, the phone rings, and a tap lands on Roman's
 * drafts, where the coach can say yes. End to end: the real pushTapOf, routePushTap, resolveAppLink and React Query
 * client; only HTTP is stubbed and the root navigator is a recorder. The push data is the server's, key for key
 * (backend COACH-REQUEST-PUSH-BE: CopilotService.send, pushTapData and the kind the queue adds).
 */
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() },
}));
jest.mock('../api/copilotApi', () => ({ copilotApi: { pathChangeDrafts: jest.fn() } }));

import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { copilotApi } from '../api/copilotApi';
import { featureFlags } from '../config/featureFlags';
import { COACH_AI_PENDING_DRAFTS_QUERY_KEY } from '../hooks/usePendingAiDrafts';
import { PATH_DRAFTS_KEY, usePathChangeDrafts } from '../screens/coach/copilot/PathChangeDrafts';
import { pushTapOf } from '../services/pushNotifications';
import {
  __resetPushTapRouterForTests,
  attachPushNavigator,
  pushTapLanding,
  routePushTap,
  setPushSession,
} from '../services/pushTapRouter';
import { queryClient } from '../services/queryClient';

const PUSH = { actionScreen: 'NotificationCenter', deepLink: 'tgp://coach/roman-drafts', kind: 'coach_request_waiting' };
const TABS_ON = ['CommandCenter', 'Templates', 'MoneyStack', 'CalendarStack', 'Messages', 'ClientsStack', 'SettingsStack', 'CommunityStack'];
const TABS_OFF = ['CommandCenter', 'ClientsStack', 'Templates', 'Messages', 'CommunityStack', 'SettingsStack'];
const DRAFTS = ['ClientsStack', { screen: 'PendingAiDrafts', params: undefined, initial: false }];
const COACH = { kind: 'app', userId: 'coach-1', role: 'coach' } as const;

const flags = featureFlags as { coachTabsV2: boolean; clientPathCopilot: boolean };
const atStart = { ...flags };
const pathDrafts = jest.mocked(copilotApi.pathChangeDrafts);

const attach = (routeNames: string[]) => {
  const navigate = jest.fn();
  attachPushNavigator({ isReady: () => true, navigate, getRootState: () => ({ routeNames }) });
  return navigate;
};
const tap = (data: Record<string, unknown>, id = 'push-1') => {
  const { actionScreen, actionParams, deepLink } = pushTapOf(data);
  routePushTap(actionScreen, actionParams, id, deepLink);
};
const stale = () => [COACH_AI_PENDING_DRAFTS_QUERY_KEY, PATH_DRAFTS_KEY].map((key) => queryClient.getQueryState(key)?.isInvalidated);

beforeEach(() => {
  __resetPushTapRouterForTests();
  queryClient.clear();
  queryClient.setQueryData(COACH_AI_PENDING_DRAFTS_QUERY_KEY, { drafts: [] });
  queryClient.setQueryData(PATH_DRAFTS_KEY, []);
  pathDrafts.mockReset().mockResolvedValue([]);
  flags.clientPathCopilot = true;
});
afterAll(() => {
  Object.assign(flags, atStart);
  __resetPushTapRouterForTests();
  queryClient.clear();
});

describe.each<[string, boolean, string[]]>([
  ['with the six tabs', true, TABS_ON],
  ['without them', false, TABS_OFF],
])('%s', (_what, on, routeNames) => {
  beforeEach(() => { flags.coachTabsV2 = on; });

  it('the app open or in the background: the tap opens the drafts, the list of clients under them', () => {
    setPushSession(COACH);
    const navigate = attach(routeNames);
    tap(PUSH);
    expect(navigate.mock.calls).toEqual([DRAFTS]);
    tap(PUSH); // the same push handed over twice
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('the app closed: the tap waits for the coach\'s app and then opens the drafts once', () => {
    const navigate = attach(routeNames);
    tap(PUSH);
    expect(navigate).not.toHaveBeenCalled();
    setPushSession(COACH);
    expect(navigate.mock.calls).toEqual([DRAFTS]);
  });

  it('the banner in the open app knows the same page, so it stays away while the drafts are in front', () => {
    const { actionScreen, actionParams, deepLink } = pushTapOf(PUSH);
    expect(pushTapLanding(routeNames, actionScreen, actionParams, deepLink)).toEqual({ name: 'PendingAiDrafts', params: undefined });
  });
});

it('for a client the link opens nothing new: Notifications, as any link this app does not know', () => {
  setPushSession({ kind: 'app', userId: 'client-1', role: 'student' });
  const navigate = attach(['Home', 'WorkoutTab', 'Log', 'MoreTab']);
  tap(PUSH);
  expect(navigate.mock.calls).toEqual([['Home', { screen: 'NotificationCenter', params: undefined }]]);
  expect(stale()).toEqual([false, false]);
});

it('a longer link opens nothing new for a coach', () => {
  setPushSession(COACH);
  const navigate = attach(TABS_ON);
  tap({ ...PUSH, deepLink: 'tgp://coach/roman-drafts/d1' });
  expect(navigate.mock.calls).toEqual([['ClientsStack', { screen: 'NotificationCenter', params: undefined }]]);
});

it('both lists of the page are read anew, though they were read a moment ago; another push leaves them alone', async () => {
  setPushSession(COACH);
  attach(TABS_ON);
  tap({ ...PUSH, deepLink: 'tgp://coach/alerts' }, 'push-other');
  expect(stale()).toEqual([false, false]);
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const page = await renderHook(({ front }: { front: boolean }) => usePathChangeDrafts(front), { wrapper, initialProps: { front: false } });
  await act(async () => tap(PUSH));
  expect(stale()).toEqual([true, true]);
  expect(pathDrafts).not.toHaveBeenCalled();
  await page.rerender({ front: true });
  await waitFor(() => expect(pathDrafts).toHaveBeenCalledTimes(1));
  await page.unmount();
});
