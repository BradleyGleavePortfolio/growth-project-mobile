/**
 * LO lens, round 2, growth-project-mobile#1185. The real CommunityNavigator, the real Community Home and the real
 * classroom page: every row is tapped with the store switches, then the row is opened with both switches on.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';

const mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockId = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const mockUser = { id: mockId(10), role: 'student', coach_id: mockId(20), name: 'Jordan Lee' };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../CommunityTermsGate', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children, withCommunityTerms: (s: unknown) => s }));
jest.mock('../space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(async () => ({ data: {} })) } }));
function mockPage(label: string) { return () => <Text testID={`page-${label}`}>{label}</Text>; }
for (const [, module] of fs.readFileSync(path.join(__dirname, '../../../navigation/CommunityNavigator.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
  if (/CommunityHomeScreen$|CommunityClassroomScreen$/.test(module)) continue;
  jest.doMock(`../../../${module}`, () => ({ __esModule: true, default: mockPage(module.split('/').pop() as string) }));
}
const CommunityNavigator = require('../../../navigation/CommunityNavigator').default as React.ComponentType;
const WS = mockId(1);
const cohort = (n: number, name: string) => ({
  id: mockId(n), workspace_id: WS, name, description: null, is_default: n === 40, kind: 'chat', visibility: 'clients', posting_policy: 'all', replies_enabled: true,
  member_count: 24, my_role: 'client', unread_count: 0,
});
const AT = '2026-12-01T10:00:00.000Z';
const lesson = {
  id: mockId(92), workspace_id: WS, cohort_id: null, coach_id: mockId(20), title: 'Bracing before a squat', body_markdown: 'read me', status: 'published', pinned: false,
  pinned_order: null, release_at: null, release_locked: false, published_at: AT, created_at: AT, updated_at: AT, media: [],
};
let lessons: unknown[] = [];
const ref = createNavigationContainerRef<ParamListBase>();
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
async function start(flags: Record<string, boolean>) {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, { communityTab: true, communityHomeV2: true, communitySpaceChat: true, communitySearch: true, communityDm: true, communityChallenges: true, communityEvents: true }, flags);
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: WS, membership: { id: mockId(30), role: 'client', notify_level: 'live', dm_enabled_effective: true, last_read_message_at: null, joined_at: AT }, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 }, flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true } } };
    if (url.startsWith('/community/cohorts')) return { data: { feature_flag_state: 'enabled', cohorts: [cohort(40, 'Everyone'), cohort(41, 'Learn')] } };
    if (url.endsWith('/classroom')) return { data: { posts: lessons, next_cursor: null } };
    if (url === '/v1/clients/me/coach') return { data: { id: mockId(20), name: 'Sam Carter' } };
    if (url === '/messages/unread-count') return { data: { total: 0 } };
    return { data: {}, headers: {} };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><NavigationContainer ref={ref}><CommunityNavigator /></NavigationContainer></QueryClientProvider>);
  await waitFor(() => expect(screen.getByTestId('space-row-leaderboard')).toBeTruthy());
  await waitFor(() => expect(screen.getByTestId(`space-row-${mockId(40)}`)).toBeTruthy());
  await waitFor(() => expect(screen.getByTestId('space-row-coach')).toBeTruthy());
  await settle();
}
const front = () => (ref.getCurrentRoute() as { name: string; params?: object });
const home = () => act(async () => { while (ref.canGoBack()) ref.goBack(); });

it('the store build: every row and button of Community Home, tapped, leads elsewhere than Learn or a lesson', async () => {
  await start({ communityClassroom: true, learnHub: false });
  const taps = screen.getAllByTestId(/^(space-row-|community-home-(search|messages|safety))/).map((n) => String(n.props.testID)).filter((id) => !id.endsWith('-badge'));
  const led: string[] = [];
  for (const id of taps) {
    await fireEvent.press(screen.getByTestId(id));
    await settle();
    led.push(front().name);
    await home();
    await settle();
  }
  expect(led).toEqual(expect.arrayContaining(['CommunityFind', 'CommunityDmList', 'CommunitySpaceChat', 'Leaderboard', 'Messages', 'CommunitySafety']));
  expect(taps).toHaveLength(7);
  expect(led.filter((r) => /classroom|lesson|learn/i.test(r))).toEqual([]);
});

it('both switches on: the row opens the real classroom page with its lesson, and Back leads home', async () => {
  lessons = [lesson];
  await start({ communityClassroom: true, learnHub: true });
  await fireEvent.press(screen.getByTestId('space-row-classroom'));
  await settle();
  expect(front().name).toBe('CommunityClassroom');
  expect(await screen.findByText('Bracing before a squat')).toBeTruthy();
  await home();
  await settle();
  expect(front().name).toBe('CommunityTab');
  expect(screen.getByTestId('space-row-classroom')).toBeTruthy();
});

it('OBSERVED: both switches on, a coach whose lessons were written for Learn alone: the classroom page is empty', async () => {
  lessons = [];
  await start({ communityClassroom: true, learnHub: true });
  await fireEvent.press(screen.getByTestId('space-row-classroom'));
  await settle();
  expect(await screen.findByText('No lessons yet')).toBeTruthy();
  expect(mockGet.mock.calls.map(([u]) => u).filter((u) => /lessons/.test(String(u)))).toEqual([]);
});
