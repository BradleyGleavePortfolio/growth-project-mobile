/** LS seat, round 1 of growth-project-mobile#1210: an event, its question and the moderation page, attacked. */
jest.mock('../CoachCommunityEventsScreen', () => jest.requireActual('../CoachCommunityEventsScreen.lsmain'));
jest.mock('../CoachCommunityModerationScreen', () => jest.requireActual('../CoachCommunityModerationScreen.lsmain'));
import React from 'react';
import { Modal, Text } from 'react-native';
import { render, type RenderResult } from '@testing-library/react-native';
import { as, freshPhone, later, phone, say } from '../../../testSupport/phoneWindows';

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
const mockSecond = { ...mockEvent, id: 'ev-2', title: 'Second event', state: 'scheduled' };
const mockReplay = jest.fn((_v: unknown, _a: Answer) => undefined);
const mockReflect = jest.fn((_v: unknown, _a: Answer) => undefined);
const mockAdvance = jest.fn((_v: unknown, _a: Answer) => undefined);
jest.mock('../../../hooks/useCommunityEvents', () => {
  const still = () => ({ mutate: jest.fn(), isPending: false });
  return {
    useCommunityEventsInfiniteList: () => ({ data: { pages: [{ events: [mockEvent, mockSecond], next_before: null }] }, isLoading: false, isError: false, isRefetching: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn(), refetch: jest.fn() }),
    useCreateEvent: still, useAttachReplay: () => ({ mutate: mockReplay, isPending: false }), isOptimisticEventId: () => false,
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
beforeEach(() => { freshPhone(); mockReflect.mockClear(); mockAdvance.mockClear(); mockDecide.mockClear(); mockReplay.mockClear(); });

const EVENT = 'coach-community-events-manage-modal';
const QUESTION = 'coach-community-events-reflect-confirm';
const openEvent = async (view: RenderResult, id = 'ev-1') => { await tap(view, `coach-community-event-row-${id}`); await later(600); expect(seen()).toBe(EVENT); };
const ask = async (view: RenderResult) => { await tap(view, 'coach-community-events-reflect'); await later(600); expect(seen()).toBe(QUESTION); };

describe('LS 5. an event and its question', () => {
  it.each(['a word that never came', 'Done while the question still left'])('an iPhone, after %s: the next event still closes when "Move to" is answered', async (how) => {
    const view = await render(<EventsPage />); await openEvent(view); await ask(view);
    const event = (phone.up as unknown as { under: typeof phone.up }).under;
    if (how.startsWith('a word')) phone.slide = null;
    await tap(view, 'coach-community-events-reflect-cancel');
    if (how.startsWith('a word')) { await later(1000); phone.up = event; phone.slide = 300; }
    await tap(view, 'coach-community-events-manage-close'); await pass(700); phone.up = null;
    await openEvent(view, 'ev-2');
    await tap(view, 'coach-community-events-advance');
    await say(() => mockAdvance.mock.calls[0][1].onSuccess()); await pass(1500);
    expect(seen()).toBe('the page');
  });
  it('an iPhone that says the word twice: the recap closes its own event, and the next one stands', async () => {
    const view = await render(<EventsPage />); await openEvent(view); await ask(view);
    phone.slide = null;
    await tap(view, 'coach-community-events-reflect-confirm-action'); await say(() => mockReflect.mock.calls[0][1].onSuccess()); await later(40);
    const word = phone.word!; phone.slide = 300; await say(word); await pass(500); expect(seen()).toBe('the page');
    await openEvent(view, 'ev-2'); const up = phone.up; await say(word); phone.up = up; await pass(500);
    expect(seen()).toBe(EVENT);
  });
  it.each(['ios', 'android'])('%s: "Attach replay" is answered under the question: both go, once', async (os) => {
    as(os);
    const view = await render(<EventsPage />); await openEvent(view);
    await say(() => { (view.getByTestId('coach-community-events-replay-input').props.onChangeText as (t: string) => void)('https://example.com/r'); });
    await tap(view, 'coach-community-events-attach-replay'); await ask(view);
    await say(() => mockReplay.mock.calls[0][1].onSuccess()); await pass(1000);
    expect([seen(), !!view.getByText('Replay attached.')]).toEqual(['the page', true]);
  });
  it('an iPhone that refused the question: the next tap on "Reflect (close)" brings it', async () => {
    const view = await render(<EventsPage />); await openEvent(view);
    const up = phone.up; phone.up = { props: { visible: true, testID: 'another' } };
    await tap(view, 'coach-community-events-reflect'); await later(600); phone.up = up; expect(seen()).toBe(EVENT);
    await ask(view);
  });
  it.each(['ios', 'android'])('%s: "Move to" with no question asked closes the event with its answer, not later', async (os) => {
    as(os);
    const view = await render(<EventsPage />); await openEvent(view);
    await tap(view, 'coach-community-events-advance'); await say(() => mockAdvance.mock.calls[0][1].onSuccess()); await later(os === 'ios' ? 300 : 0);
    expect(seen()).toBe('the page');
  });
  it('Android: the Back key on the question, then on the event', async () => {
    as('android');
    const view = await render(<EventsPage />); await openEvent(view); await ask(view);
    const back = () => say(() => (phone.up!.props as unknown as { onRequestClose: () => void }).onRequestClose());
    await back(); expect(seen()).toBe(EVENT); await ask(view); await back(); await back(); expect(seen()).toBe('the page');
  });
});

describe('LS 6. the moderation page', () => {
  it('two decisions cancelled while they run, then a third question: no answer takes it, whichever comes last', async () => {
    const view = await render(<ModerationPage />);
    const Q = 'coach-community-moderation-hide-confirm';
    for (const [what, id] of [['hide', 'a'], ['warn', 'b']]) {
      await tap(view, `coach-community-flagged-${what}-${id}`); await later(600); await tap(view, `${Q}-confirm`); await tap(view, `${Q}-cancel`); await later(600);
    }
    await tap(view, 'coach-community-flagged-ban-b'); await later(600); expect(seen()).toBe(Q);
    for (const i of [1, 0]) { await say(() => mockDecide.mock.calls[i][1].onSettled!()); await later(400); expect(seen()).toBe(Q); }
    await tap(view, `${Q}-confirm`); expect(mockDecide.mock.calls[2][0]).toMatchObject({ item: { id: 'b' }, action: 'ban' });
    await say(() => mockDecide.mock.calls[2][1].onSettled!()); await later(600); expect(seen()).toBe('the page');
  });
});
