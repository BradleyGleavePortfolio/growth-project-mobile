/** LO lens, growth-project-mobile#1210, round 1: an event and its question, in every order of taps. Set-up of coachWindowsClose.test.tsx. */
import React from 'react';
import { Modal, Text } from 'react-native';
import { render, type RenderResult } from '@testing-library/react-native';
import { as, freshPhone, later, phone, say } from '../../../testSupport/phoneWindows';

jest.mock('../CoachCommunityModerationScreen', () => jest.requireActual('../CoachCommunityModerationScreen.lofix'));
jest.mock('../CoachCommunityEventsScreen', () => jest.requireActual('../CoachCommunityEventsScreen.lofix'));
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', name: 'Dana' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws-1' } }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
type Answer = { onSuccess: (what?: unknown) => void; onError: (e: unknown) => void; onSettled?: () => void };
const mockEvent = { id: 'ev-1', workspace_id: 'ws-1', title: 'Live Q and A', state: 'live', starts_at: '2026-08-01T18:00:00.000Z', canceled: false, rsvp_counts: { going: 0, interested: 0, not_going: 0 }, live_url: null, replay_url: null, recap_post_id: null, my_rsvp: null, created_at: '2026-07-01T00:00:00.000Z' };
const mockReflect = jest.fn((_v: unknown, _a: Answer) => undefined);
const mockAdvance = jest.fn((_v: unknown, _a: Answer) => undefined);
jest.mock('../../../hooks/useCommunityEvents', () => {
  const still = () => ({ mutate: jest.fn(), isPending: false });
  return {
    useCommunityEventsInfiniteList: () => ({ data: { pages: [{ events: [mockEvent], next_before: null }] }, isLoading: false, isError: false, isRefetching: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn(), refetch: jest.fn() }),
    useCreateEvent: still, useAttachReplay: still, isOptimisticEventId: () => false,
    useTransitionEvent: () => ({ mutate: mockAdvance, isPending: false }), useReflectEvent: () => ({ mutate: mockReflect, isPending: false }),
  };
});
const mockItem = (id: string, name: string) => ({ id, target_type: 'message', target_id: `t-${id}`, author_name: name, content: `Words of ${name}`, cohort_name: null, reason: 'spam', created_at: '2026-08-01T18:00:00.000Z' });
const mockQueue = [mockItem('a', 'Ana'), mockItem('b', 'Ben')];
const mockDecide = jest.fn((_v: { item: { id: string }; action: string }, _a: Answer) => undefined);
jest.mock('../../../hooks/useCoachCommunity', () => ({
  ...jest.requireActual('../../../hooks/useCoachCommunity'),
  useCoachFlagged: () => ({ data: mockQueue, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn() }),
  useModerateFlagged: () => ({ mutate: mockDecide, isPending: false }), useCoachEmptyStatePayload: () => ({ status: 'loading' }),
}));

import EventsPage from '../CoachCommunityEventsScreen';
import ModerationPage from '../CoachCommunityModerationScreen';

/** A tap, also on a window that an iPhone still draws while it leaves. */
const tap = (view: RenderResult, id: string) => say(() => (view.getByTestId(id, { includeHiddenElements: true }).props.onClick as (e: object) => void)({ stopPropagation: () => undefined }));
const seen = () => phone.up?.props.testID ?? 'the page';
/** Small steps, each drawn: the second window is told to go when the first one has gone. */
const pass = async (ms: number) => { for (let gone = 0; gone < ms; gone += 20) await later(20); };
beforeEach(() => { freshPhone(); mockReflect.mockClear(); mockAdvance.mockClear(); mockDecide.mockClear(); });


const EVENT = 'coach-community-events-manage-modal';
const QUESTION = 'coach-community-events-reflect-confirm';
const openEvent = async (view: RenderResult) => { await tap(view, 'coach-community-event-row-ev-1'); await later(600); expect(seen()).toBe(EVENT); };
const ask = async (view: RenderResult) => { await tap(view, 'coach-community-events-reflect'); await later(600); expect(seen()).toBe(QUESTION); };
const open = async () => { const view = await render(<EventsPage />); await openEvent(view); await ask(view); return view; };

it.each([60, 200])('an iPhone: "Keep open", then Done %i ms later while the question still leaves: the page is free', async (ms) => {
  const view = await open();
  await tap(view, 'coach-community-events-reflect-cancel'); await pass(ms);
  await tap(view, 'coach-community-events-manage-close'); await pass(1500);
  expect(seen()).toBe('the page');
});
it('an iPhone: the recap is posted and Done tapped while the question still leaves: the page is free', async () => {
  const view = await open();
  await tap(view, 'coach-community-events-reflect-confirm-action'); await say(() => mockReflect.mock.calls[0][1].onSuccess()); await pass(100);
  await tap(view, 'coach-community-events-manage-close'); await pass(1500);
  expect(seen()).toBe('the page');
});
it('an iPhone: "Keep open" and "Reflect (close)" again at once: refused, and the next tap brings the question', async () => {
  const view = await open();
  await tap(view, 'coach-community-events-reflect-cancel'); await pass(60);
  await tap(view, 'coach-community-events-reflect'); await pass(1000); expect(seen()).toBe(EVENT);
  await ask(view); await tap(view, 'coach-community-events-reflect-confirm-action'); await say(() => mockReflect.mock.calls[0][1].onSuccess()); await pass(1000);
  expect(seen()).toBe('the page');
});
it('an iPhone: Keep open, then Done after it has gone; and the next event is whole', async () => {
  const view = await open();
  await tap(view, 'coach-community-events-reflect-cancel'); await pass(400); expect(seen()).toBe(EVENT);
  await tap(view, 'coach-community-events-manage-close'); await pass(400); expect(seen()).toBe('the page');
  await openEvent(view); await ask(view);
});
it('Android, the Back key: on the question the event stays, on the event the page is free', async () => {
  as('android');
  const view = await open();
  const back = () => say(() => { (phone.up as unknown as { props: { onRequestClose: () => void } }).props.onRequestClose(); });
  await back(); expect(seen()).toBe(EVENT); await back(); expect(seen()).toBe('the page');
  await openEvent(view); await ask(view);
});
it('the moderation page: the first answer comes after the same question was asked again: that one stays too', async () => {
  const M = 'coach-community-moderation-hide-confirm';
  const view = await render(<ModerationPage />);
  await tap(view, 'coach-community-flagged-hide-a'); await later(600); await tap(view, `${M}-confirm`); await tap(view, `${M}-cancel`); await later(600);
  await tap(view, 'coach-community-flagged-hide-a'); await later(600); expect(seen()).toBe(M);
  await say(() => mockDecide.mock.calls[0][1].onSettled!()); await later(600);
  expect(seen()).toBe(M);
});
