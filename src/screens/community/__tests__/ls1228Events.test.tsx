/**
 * LS seat, round 1 of growth-project-mobile#1228: what a live event can still do. The server takes live to replay when the event
 * keeps a link of its own (growth-project-backend src/community/events/community-events.service.ts:379-386, data.live_url ??
 * event.live_url), which the phone knows as external_url (:99).
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', name: 'Dana' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws-1' } }) }));
const mockMove = jest.fn();
let mockEvents: object[] = [];
jest.mock('../../../hooks/useCommunityEvents', () => {
  const still = () => ({ mutate: jest.fn(), isPending: false });
  return {
    useCommunityEventsInfiniteList: () => ({ data: { pages: [{ events: mockEvents, next_before: null }] }, isLoading: false, isError: false, isRefetching: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn(), refetch: jest.fn() }),
    useCreateEvent: still, useAttachReplay: still, useReflectEvent: still, isOptimisticEventId: () => false,
    useTransitionEvent: () => ({ mutate: mockMove, isPending: false }),
  };
});

import CoachCommunityEventsScreen from '../CoachCommunityEventsScreen';

const event = (over: object) => ({
  id: 'ev-1', workspace_id: 'ws-1', cohort_id: null, created_by_user_id: 'me-1', title: 'Live Q and A', description: null, state: 'live',
  starts_at: '2026-12-20T18:00:00.000Z', ends_at: null, external_url: null, reflected_at: null, canceled: false,
  rsvp_counts: { going: 0, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null,
  created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', ...over,
});
const open = async (over: object) => {
  mockEvents = [event(over)];
  const view = await render(<CoachCommunityEventsScreen />);
  await fireEvent.press(view.getByTestId('coach-community-event-row-ev-1'));
  return view;
};
beforeEach(() => mockMove.mockClear());

it('EV1 live and it keeps its link: the coach can still move it on, as the server allows, without a second link', async () => {
  const view = await open({ external_url: 'https://zoom.us/j/1' });
  await fireEvent.press(view.getByTestId('coach-community-events-advance'));
  expect(mockMove).toHaveBeenCalledWith('replay', expect.any(Object));
});
it('EV2 live without a link: no Move, for the server refuses it', async () => {
  const view = await open({});
  expect(view.queryByTestId('coach-community-events-advance')).toBeNull();
  expect(view.getByTestId('coach-community-events-attach-replay')).toBeTruthy();
});
