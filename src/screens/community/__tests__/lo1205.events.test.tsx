/**
 * LO lens, growth-project-mobile#1205, THE LIST: "The second window lies inside the first one: CoachCommunityEventsScreen.tsx:880".
 * After "Reflect (close)" both windows go in one moment. An iPhone asked to take away a window that has another one over it
 * takes away the one over it (Apple, dismiss(animated:completion:)), so the lower one stays: PlanExercisePage.tsx:166 waits for that.
 */
import React from 'react';
import { Modal, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { as, freshPhone, later, say } from '../../../testSupport/phoneWindows';

/** An iPhone's windows as a pile: `gone` counts from the top, and only the top one can go; one that leaves counts until it has gone. */
const mockPile: { up: { name: string }[] } = { up: [] };
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => {
  const R = jest.requireActual('react');
  class HostView extends R.Component {
    me = { name: '' }; wanted = false;
    componentDidMount() { this.look(this.props.visible); }
    componentDidUpdate() { this.look(this.props.visible); }
    componentWillUnmount() { this.look(false); }
    look(wanted: boolean) {
      if (wanted === this.wanted) return;
      this.wanted = wanted; this.me.name = this.props.testID ?? '';
      if (wanted) { mockPile.up.push(this.me); return; }
      if (mockPile.up[mockPile.up.length - 1] !== this.me) return; // another one lies over it, or still leaves: that one goes, this one stays
      setTimeout(() => { mockPile.up = mockPile.up.filter((w) => w !== this.me); this.props.onDismiss?.(); }, 300);
    }
    render() { return R.createElement('RCTModalHostView', this.props, this.props.children); }
  }
  return { __esModule: true, default: HostView };
});
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', name: 'Dana' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws-1' } }) }));
const mockEvent = { id: 'ev-1', workspace_id: 'ws-1', title: 'Live Q and A', state: 'replay', starts_at: '2026-08-01T18:00:00.000Z', canceled: false, rsvp_counts: { going: 0, interested: 0, not_going: 0 }, live_url: null, replay_url: 'https://example.com/r', recap_post_id: null, my_rsvp: null, created_at: '2026-07-01T00:00:00.000Z' };
type Answer = { onSuccess: () => void; onError: (e: unknown) => void };
const mockReflect = jest.fn((_v: unknown, _a: Answer) => undefined);
jest.mock('../../../hooks/useCommunityEvents', () => {
  const still = () => ({ mutate: jest.fn(), isPending: false });
  return {
    useCommunityEventsInfiniteList: () => ({ data: { pages: [{ events: [mockEvent], next_before: null }] }, isLoading: false, isError: false, isRefetching: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn(), refetch: jest.fn() }),
    useCreateEvent: still, useTransitionEvent: still, useAttachReplay: still, useReflectEvent: () => ({ mutate: mockReflect, isPending: false }), isOptimisticEventId: () => false,
  };
});
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

import CoachCommunityEventsScreen from '../CoachCommunityEventsScreen';

const names = () => mockPile.up.map((w) => w.name);
beforeEach(() => { freshPhone(); as('ios'); mockPile.up = []; mockReflect.mockClear(); });

it('the pile is right: the upper one first, then the lower one, and both go', async () => {
  const Two = ({ a, b }: { a: boolean; b: boolean }) => <Modal visible={a} testID="lower"><Text>x</Text><Modal visible={b} testID="upper"><Text>y</Text></Modal></Modal>;
  const view = await render(<Two a b={false} />); await view.rerender(<Two a b />); expect(names()).toEqual(['lower', 'upper']);
  await view.rerender(<Two a b={false} />); await later(400); expect(names()).toEqual(['lower']);
  await view.rerender(<Two a={false} b={false} />); await later(400); expect(names()).toEqual([]);
});

it('C4, red, by the rule of the pile: an iPhone: a coach posts the recap of an event ("Reflect (close)"): both windows go, and the page is free', async () => {
  const view = await render(<CoachCommunityEventsScreen />);
  await fireEvent.press(view.getByTestId('coach-community-event-row-ev-1')); await later(600);
  await fireEvent.press(view.getByTestId('coach-community-events-reflect', { includeHiddenElements: true })); await later(600);
  expect(names()).toEqual(['coach-community-events-manage-modal', 'coach-community-events-reflect-confirm']);
  await fireEvent.press(view.getByTestId('coach-community-events-reflect-confirm-action', { includeHiddenElements: true }));
  await say(() => mockReflect.mock.calls[0][1].onSuccess()); for (let i = 0; i < 100; i += 1) await later(20);
  expect(names()).toEqual([]);
});
