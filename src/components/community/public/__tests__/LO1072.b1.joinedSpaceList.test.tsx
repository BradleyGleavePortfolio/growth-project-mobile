/**
 * LO-1072 B1 (B-TEST for growth-project-mobile#1072 @ a9077d851957db08518eea9fa69b9fbf9c8acf6f): after Join, the space
 * that p5's box opens must be in the space list the space chat reads. CommunitySpaceChatScreen.tsx:135-136 takes the
 * space's name, its rules and its box from useCommunityCohorts (staleTime 60 s), and the Community tab read that list
 * a moment before Join (CoachlessPublicSpaces.tsx:85 and :93, CommunityHomeScreen under the preview). The server's join
 * puts her read line at its newest message (b#1271), so no read mark re-reads the list either: until the list is read
 * again, the chat draws no name and no box, and her Community list still shows the coach lock.
 */
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApi = { get: jest.fn(), post: jest.fn() };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const TOKEN = 'Abcdefghij0123456789_-';
const COHORT = '6f0c2b1e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const WORKSPACE = '1e2d3c4b-5a69-4788-9a0b-1c2d3e4f5a6b';
const PREVIEW = {
  space: { name: 'Morning Mobility', description: null, member_count: 212 },
  coach: { first_name: 'Sam', business_name: null, role_line: null, photo_url: null, initial: 'S' },
  posts: [{ id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', title: null, text: 'One routine a day.', created_at: '2026-12-05T15:00:00.000Z', pinned: false, reply_count: 0, reactions: {} }],
  has_older: false,
  viewer: { is_member: false, is_coach: false, first_name: 'Alex' },
};
const JOINED = { cohort_id: COHORT, workspace_id: WORKSPACE, joined_now: true, joined_at: '2026-12-06T08:00:00.000Z' };
const SPACE_ROW = { id: COHORT, workspace_id: WORKSPACE, name: 'Morning Mobility', is_default: false, kind: 'chat', member_count: 213, my_role: 'client', left_at: null };

/** What the space chat reads for the space it opens (CommunitySpaceChatScreen.tsx:135-136). */
function SpaceAsTheChatReadsIt({ testID }: { testID: string }): React.ReactElement {
  const { useCommunityCohorts } = require('../../../../hooks/useCommunity');
  const cohorts = useCommunityCohorts();
  const cohort = (cohorts.data?.cohorts ?? []).find((c: { id: string }) => c.id === COHORT);
  return <Text testID={testID}>{cohort ? cohort.name : 'not in the list'}</Text>;
}

function nav() {
  return { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn(), reset: jest.fn() };
}

it("LO-1072 B1: after Join, the space p5's box opens is in the list the space chat reads (its name and its box)", async () => {
  let joined = false;
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.startsWith('/public/spaces/')) return { data: PREVIEW };
    if (url === '/community/cohorts') return { data: { feature_flag_state: 'enabled', cohorts: joined ? [SPACE_ROW] : [] } };
    throw new Error(`unexpected GET ${url}`);
  });
  mockApi.post.mockImplementation(async () => {
    joined = true;
    return { data: JOINED };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { default: PublicSpacePreviewScreen } = require('../../../../screens/community/PublicSpacePreviewScreen');
  const screenNav = nav();
  const ui = await render(
    <QueryClientProvider client={client}>
      {/* The Community tab's list, read as the tab and the stack's root mount under the preview. */}
      <SpaceAsTheChatReadsIt testID="tab-list" />
      <PublicSpacePreviewScreen navigation={screenNav} route={{ params: { token: TOKEN } }} />
    </QueryClientProvider>,
  );
  // The list answered (a read that failed would also say "not in the list").
  const { communityKeys } = require('../../../../hooks/useCommunity');
  await waitFor(() => expect(client.getQueryState(communityKeys.cohorts())?.status).toBe('success'));
  expect(ui.getByTestId('tab-list').props.children).toBe('not in the list');
  await fireEvent.press(await ui.findByTestId('public-space-join'));
  expect(await ui.findByText('You joined.')).toBeTruthy();

  // p5's box opens the space chat, a new reader of the same list.
  await fireEvent.press(ui.getByTestId('public-space-box'));
  expect(screenNav.replace).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: COHORT });
  await ui.rerender(
    <QueryClientProvider client={client}>
      <SpaceAsTheChatReadsIt testID="tab-list" />
      <SpaceAsTheChatReadsIt testID="space-chat" />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ui.getByTestId('space-chat').props.children).toBe('Morning Mobility'), { timeout: 2000 });
  expect(ui.getByTestId('tab-list').props.children).toBe('Morning Mobility');
});
