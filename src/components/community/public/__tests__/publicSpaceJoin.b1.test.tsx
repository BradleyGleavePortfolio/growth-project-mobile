/**
 * LS-1072 B1 (B-TEST; fails at a9077d851957db08518eea9fa69b9fbf9c8acf6f): a Join through a public space's preview is
 * followed by a new read of the space list (GET /community/cohorts, communityKeys.cohorts()). That list is what the
 * space chat finds its space in (its name, its message box) and what a client with no coach's Community root draws, so
 * a list read before the Join and kept for its 60 s leaves the space she just joined out of both.
 *
 * Here: her Community root sits under the preview, as the stack keeps it. The list is read once (no space: the coach
 * lock), she joins, and her root must then draw the space. The real useCommunityCohorts runs; only the wire is faked.
 * Sample names are made up.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApi = { get: jest.fn(), post: jest.fn() };

jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: { communityTab: true, communitySpaceChat: true },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../coachless/JoinCoachState', () => {
  const { Text: T } = require('react-native');
  return {
    __esModule: true,
    default: ({ title }: { title: string }) => <T>{title}</T>,
    useClientNeedsCoach: () => true,
    COMMUNITY_LOCK_TITLE: 'Community comes with a coach',
    COMMUNITY_LOCK_BODY: 'Community is where a coach and their clients talk. It opens once you join a coach.',
  };
});

const TOKEN = 'Abcdefghij0123456789_-';
const COHORT = '6f0c2b1e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const WORKSPACE = '1e2d3c4b-5a69-4788-9a0b-1c2d3e4f5a6b';
const PREVIEW = {
  space: { name: 'Morning Mobility', description: null, member_count: 212 },
  coach: { first_name: 'Sam', business_name: null, role_line: 'Strength coach', photo_url: null, initial: 'S' },
  posts: [],
  has_older: false,
  viewer: { is_member: false, is_coach: false, first_name: 'Alex' },
};
const SPACE_ROW = { id: COHORT, workspace_id: WORKSPACE, name: 'Morning Mobility', is_default: false, kind: 'chat', member_count: 213, my_role: 'client', left_at: null };

describe('LS-1072 B1: a Join reads the space list again', () => {
  let client: QueryClient | undefined;
  afterEach(() => {
    client?.clear();
    client = undefined;
  });

  it('B1 after Join a client with no coach finds the space she joined at her Community root, not the coach lock', async () => {
    let joined = false;
    let listReads = 0;
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/community/cohorts') {
        listReads += 1;
        return { data: { feature_flag_state: 'enabled', cohorts: joined ? [SPACE_ROW] : [] } };
      }
      if (url === `/public/spaces/${TOKEN}`) return { data: PREVIEW };
      throw new Error(`unexpected GET ${url}`);
    });
    mockApi.post.mockImplementation(async (url: string) => {
      if (url !== `/community/spaces/${TOKEN}/join`) throw new Error(`unexpected POST ${url}`);
      joined = true;
      return { data: { cohort_id: COHORT, workspace_id: WORKSPACE, joined_now: true, joined_at: '2026-12-05T18:00:00.000Z' } };
    });

    const { CoachlessSpacesScreen } = require('../CoachlessPublicSpaces');
    const { default: PublicSpacePreviewScreen } = require('../../../../screens/community/PublicSpacePreviewScreen');
    const nav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn(), reset: jest.fn() };
    // gcTime Infinity: no five-minute timer is left behind when the test ends (staleness is not changed by it).
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const ui = await render(
      <QueryClientProvider client={client}>
        <CoachlessSpacesScreen navigation={nav} />
        <PublicSpacePreviewScreen navigation={nav} route={{ params: { token: TOKEN } }} />
      </QueryClientProvider>,
    );

    // Before the Join: the list has been read once and holds no space, so her root is the coach lock.
    expect(await ui.findByText('Community comes with a coach')).toBeTruthy();
    expect(listReads).toBe(1);

    await fireEvent.press(await ui.findByTestId('public-space-join'));
    expect(await ui.findByText('You joined.')).toBeTruthy();
    expect(mockApi.post).toHaveBeenCalledTimes(1);

    // After the Join: the list is read again and her root draws the space she joined.
    await waitFor(() => expect(ui.getByTestId(`community-public-space-${COHORT}`)).toBeTruthy());
    expect(ui.queryByText('Community comes with a coach')).toBeNull();
    expect(listReads).toBeGreaterThan(1);
  });
});
