/**
 * LS lens, round 1 of growth-project-mobile#1147 (the reported post page): "No replies yet" on a page that stays
 * mounted under its tab. Red today, on main as on the change (the rule of growth-project-mobile#1145). Real tabs, the
 * real page and the real read; only the API is made up.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens, colorScheme: 'light' }),
}));

import CoachCommunityPostDetailScreen from '../CoachCommunityPostDetailScreen';
import { coachCommunityApi } from '../../../api/coachCommunityApi';

const at = '2026-12-22T09:00:00.000Z';
const id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const post = { id, workspace_id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', cohort_id: null, author_user_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', author_name: 'Dana Cruz',
  title: null, body: 'Filming today.', scope: 'cohort' as const, type: 'text' as const, pinned: false, created_at: at, updated_at: at, deleted: false };
const reply = { id: 'aaaa1111-aaaa-1111-aaaa-111111111111', post_id: id, author_user_id: 'cccc2222-cccc-2222-cccc-222222222222', author_name: 'Sam Lee', body: 'Nice.', created_at: at };
const Tabs = createBottomTabNavigator();
const Other = () => <Text>Other tab</Text>;

it('E4: opened with no reply, a reply arrives, another tab and back: the page reads again and shows it', async () => {
  const read = jest.spyOn(coachCommunityApi, 'getCoachPostDetail').mockResolvedValue({ post, comments: [] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nav = createNavigationContainerRef<Record<string, object | undefined>>();
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={nav}>
        <Tabs.Navigator screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="Post" component={CoachCommunityPostDetailScreen} initialParams={{ postId: id }} />
          <Tabs.Screen name="Other" component={Other} />
        </Tabs.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByText('No replies yet')).toBeTruthy());
  read.mockResolvedValue({ post, comments: [reply] });
  await act(async () => { nav.navigate('Other'); });
  await act(async () => { nav.navigate('Post', { postId: id }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(nav.getCurrentRoute()?.name).toBe('Post');
  expect(read.mock.calls.length).toBe(2);
  expect(view.queryByText('No replies yet')).toBeNull();
  qc.clear();
});
