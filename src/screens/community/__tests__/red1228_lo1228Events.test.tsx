jest.mock('../CoachCommunityEventsScreen', () => jest.requireActual('../R1CoachCommunityEventsScreen'));
/**
 * LO lens, round 1 of growth-project-mobile#1228: what the coach's Events page says and what it can do. The server's rules:
 * growth-project-backend src/community/events/community-events.service.ts:383 (a replay needs a link, given now or saved
 * with the event), community-events.scheduler.ts (every event goes live by itself when its start is past).
 */
import React from 'react';
import { fireEvent, render, type RenderResult } from '@testing-library/react-native';

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', name: 'Sam' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws-1' } }) }));
let mockEvents: object[] = [];
const mockMove = jest.fn(), mockReflect = jest.fn();
jest.mock('../../../hooks/useCommunityEvents', () => {
  const still = () => ({ mutate: jest.fn(), isPending: false });
  return {
    useCommunityEventsInfiniteList: () => ({ data: { pages: [{ events: mockEvents, next_before: null }] }, isLoading: false, isError: false, isRefetching: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn(), refetch: jest.fn() }),
    useCreateEvent: still, useAttachReplay: still, isOptimisticEventId: () => false,
    useTransitionEvent: () => ({ mutate: mockMove, isPending: false }), useReflectEvent: () => ({ mutate: mockReflect, isPending: false }),
  };
});
import CoachCommunityEventsScreen from '../CoachCommunityEventsScreen';

const LINK = 'https://zoom.us/j/5551234567';
const event = (over: object) => ({
  id: 'ev-1', workspace_id: 'ws-1', cohort_id: null, created_by_user_id: 'coach-1', title: 'Live Q and A', description: null, state: 'scheduled',
  starts_at: '2026-12-20T18:00:00.000Z', ends_at: null, external_url: LINK, reflected_at: null, canceled: false,
  rsvp_counts: { going: 0, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null,
  created_at: '2026-12-01T18:00:00.000Z', updated_at: '2026-12-01T18:00:00.000Z', ...over,
});
const open = async (over: object): Promise<RenderResult> => {
  mockEvents = [event(over)];
  const view = await render(<CoachCommunityEventsScreen />);
  await fireEvent.press(view.getByTestId('coach-community-event-row-ev-1'));
  expect(view.getByTestId('coach-community-events-manage-close')).toBeTruthy();
  return view;
};
beforeEach(() => { mockMove.mockClear(); mockReflect.mockClear(); });

describe('B1: "keep its link in one place"', () => {
  it.each(['scheduled', 'tomorrow', 'live', 'replay'])('if the empty page promises it, the coach finds the saved link again on an event that is %s', async (state) => {
    mockEvents = [];
    const empty = await render(<CoachCommunityEventsScreen />);
    const promised = !!empty.queryByText(/keep its link in one place/);
    await empty.unmount();
    const view = await open({ state });
    const found = [...view.queryAllByText(/zoom\.us/), ...view.queryAllByDisplayValue(/zoom\.us/)].length > 0;
    expect({ promised, found }).toEqual({ promised: found, found });
  });
});

describe('B2: an event that is over can be ended', () => {
  it('live, with the link it was scheduled with and no recording: a step the server takes stands there', async () => {
    const view = await open({ state: 'live' });
    const steps = ['coach-community-events-advance', 'coach-community-events-reflect'].filter((id) => view.queryByTestId(id));
    expect(steps).not.toEqual([]);
  });
  it('and live without a link: no step the server refuses', async () => {
    const view = await open({ state: 'live', external_url: null });
    expect(view.queryByTestId('coach-community-events-advance')).toBeNull();
    expect(view.queryByTestId('coach-community-events-reflect')).toBeNull();
  });
});
