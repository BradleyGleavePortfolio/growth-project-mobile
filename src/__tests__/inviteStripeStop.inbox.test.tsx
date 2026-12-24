/**
 * INVITE-STRIPE-STOP-M, fix round 1: the empty Clients page where it stands. A pull on each page that draws it asks again
 * whether the coach may share, and while the stop stands "Get paid" is the one loud action: "Open invite codes" is the quiet
 * second button. The answers are the server's (growth-project-backend#1383, src/invite-codes/invite-codes.controller.ts linkAnswer).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lightTokens as sc } from '../theme/tokens';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
for (const entry of ['broadcasts/BroadcastsEntry', 'CommunityReportsEntry', 'CommunityEntry']) {
  jest.doMock(`../screens/coach/${entry}`, () => ({ [entry.split('/').pop()!]: () => null }));
}
jest.mock('../components/home/PushPermissionCard', () => () => null);
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
let mockV2 = false;
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockV2 }, isLoading: false }) }));
const mockStore = { clients: [], isLoading: false, loadError: null, searchQuery: '', filterStatus: 'active', loadClients: async () => undefined, setSearchQuery: () => undefined, setFilterStatus: () => undefined, getFilteredClients: () => [] };
jest.mock('../store/coachStore', () => ({ useCoachStore: () => mockStore }));
let mockNeeds = true;
let mockCodes: object[] = [];
const mockLink = jest.fn(async () => ({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: mockNeeds } }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => (url === '/coaches/me/invite-link' ? mockLink() : { data: { items: [], next_cursor: null, total_unread: 0 } }) },
  coachApi: { listInviteCodes: async () => ({ data: mockCodes }), getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) },
}));

import { featureFlags } from '../config/featureFlags';
const ClientsListScreen = require('../screens/coach/ClientsListScreen').default;
const MessagesScreen = require('../screens/coach/MessagesScreen').default;

const SENTENCE = 'Finish Get paid setup to share your link.';
const OPEN_CODES = 'empty-no-clients-settings-btn';
const nav = { navigate: jest.fn(), dispatch: jest.fn(), isFocused: () => true, canGoBack: () => false, addListener: () => () => undefined, getParent: () => undefined, getState: () => ({ type: 'stack', routes: [], routeNames: [] }) };
const PAGES: Array<[string, () => React.ReactElement, boolean]> = [
  ['the older client list', () => <ClientsListScreen navigation={nav} />, false],
  ['the older messages page', () => <MessagesScreen />, false],
  ['the inbox', () => <MessagesScreen />, true],
];
async function open(page: () => React.ReactElement, v2: boolean): Promise<RenderResult> {
  mockV2 = v2;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(<QueryClientProvider client={client}><NavigationContext.Provider value={nav as never}>{page()}</NavigationContext.Provider></QueryClientProvider>);
  await view.findByText(SENTENCE); // every case opens with the stop, once the list is known to be empty
  await waitFor(() => expect(view.queryByTestId(OPEN_CODES) === null).toBe(mockCodes.length > 0));
  return view;
}
type Host = { props: Record<string, unknown>; children: Array<Host | string> | null };
const hosts = (p: Host | string | null): Host[] => (!p || typeof p === 'string' ? [] : [p, ...(p.children ?? []).flatMap(hosts)]);
const pull = (view: RenderResult) => act(async () => {
  const page = [view.toJSON() as unknown as Host].flatMap(hosts).find((h) => h.props.refreshControl)!;
  await (page.props.refreshControl as { props: { onRefresh: () => unknown } }).props.onRefresh();
});
const look = (view: RenderResult) => StyleSheet.flatten(view.getByTestId(OPEN_CODES).props.style as object) as { backgroundColor?: string; minHeight?: number };

beforeEach(() => { jest.clearAllMocks(); mockNeeds = true; mockCodes = []; jest.replaceProperty(featureFlags, 'coachClientLookup', false); });
afterEach(() => jest.restoreAllMocks());

it.each(PAGES)('%s: a pull asks again whether the coach may share', async (_name, page, v2) => {
  mockCodes = [{ id: 'c1', code: 'TGP-FRNT234' }];
  const view = await open(page, v2);
  expect(view.getAllByText(SENTENCE)).toHaveLength(1);
  expect(mockLink).toHaveBeenCalledTimes(1);
  mockNeeds = false;
  await pull(view);
  await waitFor(() => expect(view.queryByText(SENTENCE)).toBeNull());
  expect(mockLink).toHaveBeenCalledTimes(2);
  expect(view.getByTestId('share-code-btn')).toBeTruthy();
  mockNeeds = true;
  await pull(view);
  await waitFor(() => expect(view.getAllByText(SENTENCE)).toHaveLength(1));
  expect(mockLink).toHaveBeenCalledTimes(3);
});

it.each(PAGES)('%s, no code yet: with the stop "Open invite codes" is the quiet second button, without it the forest one of today', async (_name, page, v2) => {
  const view = await open(page, v2);
  expect(view.getByRole('button', { name: 'Get paid' })).toBeTruthy();
  expect(look(view).backgroundColor).toBeUndefined();
  expect(look(view).minHeight).toBeGreaterThanOrEqual(44);
  nav.navigate.mockClear();
  await fireEvent.press(view.getByRole('button', { name: 'Open invite codes' }));
  expect(JSON.stringify(nav.navigate.mock.calls)).toContain('InviteCodes');
  mockNeeds = false;
  await pull(view);
  await waitFor(() => expect(look(view).backgroundColor).toBe(sc.accent));
  expect(view.queryByRole('button', { name: 'Get paid' })).toBeNull();
});
