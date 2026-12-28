/**
 * SHEET-AFTER-SHEET-M-2, from the LO seat of growth-project-mobile#1205. C4: an iPhone told to take away two windows, one
 * in the other, in one moment takes the upper one only, so an event closes after its question. N4: the answer of a decision
 * takes away its own question, never the next one. Through React Native's own Modal. SMALL-TRUTHS-M: C2 of the LS seat and
 * C3 of the LO seat of growth-project-mobile#1210, with their cases (btest/LS-1210-r1, btest/LO-1210-r1).
 */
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
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', name: 'Dana' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws-1' } }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
type Answer = { onSuccess: (what?: unknown) => void; onError: (e: unknown) => void; onSettled?: () => void };
const mockEvent = { id: 'ev-1', workspace_id: 'ws-1', title: 'Live Q and A', state: 'replay', starts_at: '2026-08-01T18:00:00.000Z', canceled: false, rsvp_counts: { going: 0, interested: 0, not_going: 0 }, live_url: null, replay_url: null, recap_post_id: null, my_rsvp: null, created_at: '2026-07-01T00:00:00.000Z' };
const mockReflect = jest.fn((_v: unknown, _a: Answer) => undefined);
const mockAdvance = jest.fn((_v: unknown, _a: Answer) => undefined);
const mockReplay = jest.fn((_v: unknown, _a: Answer) => undefined);
jest.mock('../../../hooks/useCommunityEvents', () => {
  const still = () => ({ mutate: jest.fn(), isPending: false });
  return {
    useCommunityEventsInfiniteList: () => ({ data: { pages: [{ events: [mockEvent, { ...mockEvent, id: 'ev-2' }], next_before: null }] }, isLoading: false, isError: false, isRefetching: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn(), refetch: jest.fn() }),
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
beforeEach(() => { freshPhone(); mockReflect.mockClear(); mockAdvance.mockClear(); mockReplay.mockClear(); mockDecide.mockClear(); });

it('the stand-in: a window in another comes up over it; both told to go in one moment, the lower one stays on an iPhone', async () => {
  const Two = ({ lower, upper }: { lower: boolean; upper: boolean }) => <Modal visible={lower} testID="lower"><Text>x</Text><Modal visible={upper} testID="upper"><Text>y</Text></Modal></Modal>;
  for (const [os, left] of [['ios', 'lower'], ['android', 'the page']]) {
    phone.up = null; as(os);
    const view = await render(<Two lower upper={false} />); await view.rerender(<Two lower upper />); expect(seen()).toBe('upper');
    await view.rerender(<Two lower upper={false} />); await later(400); expect(seen()).toBe('lower');
    await view.rerender(<Two lower upper />); await view.rerender(<Two lower={false} upper={false} />); await later(5000); expect(seen()).toBe(left);
  }
});

describe('an event and its question "Reflect and close this event?"', () => {
  const EVENT = 'coach-community-events-manage-modal';
  const QUESTION = 'coach-community-events-reflect-confirm';
  const openEvent = async (view: RenderResult, id = 'ev-1') => { await tap(view, `coach-community-event-row-${id}`); await later(600); expect(seen()).toBe(EVENT); };
  const ask = async (view: RenderResult) => { await tap(view, 'coach-community-events-reflect'); await later(600); expect(seen()).toBe(QUESTION); };
  const open = async () => { const view = await render(<EventsPage />); await openEvent(view); await ask(view); return view; };

  it('an iPhone: the recap is posted: the question goes, then the event, and the page is free, each time', async () => {
    const view = await open();
    for (let i = 0; i < 3; i += 1) {
      await tap(view, 'coach-community-events-reflect-confirm-action');
      await say(() => mockReflect.mock.calls[i][1].onSuccess());
      expect(seen()).toBe(QUESTION);
      await later(300); expect(seen()).toBe(EVENT);
      await later(300); expect(seen()).toBe('the page');
      expect(view.getByText('Recap posted.')).toBeTruthy();
      await openEvent(view); await ask(view);
    }
  });
  it.each(['android', 'web'])('%s: both go in the same moment, as before', async (os) => {
    as(os);
    const view = await open();
    await tap(view, 'coach-community-events-reflect-confirm-action');
    await say(() => mockReflect.mock.calls[0][1].onSuccess());
    expect([seen(), !!view.getByText('Recap posted.')]).toEqual(['the page', true]);
  });
  it('an iPhone, "Keep open" while the recap is on its way: the answer closes the event, whether the question has gone or still leaves', async () => {
    const view = await open();
    for (const [i, ms] of [[0, 600], [1, 100]]) {
      await tap(view, 'coach-community-events-reflect-confirm-action'); await tap(view, 'coach-community-events-reflect-cancel'); await later(ms);
      await say(() => mockReflect.mock.calls[i][1].onSuccess()); await pass(700);
      expect(seen()).toBe('the page');
      await openEvent(view); await ask(view);
    }
  });
  it('an iPhone: "Move to" is answered under a question opened since: both go', async () => {
    const view = await render(<EventsPage />); await openEvent(view);
    await tap(view, 'coach-community-events-advance'); await ask(view);
    await say(() => mockAdvance.mock.calls[0][1].onSuccess()); await pass(1000);
    expect(seen()).toBe('the page');
  });
  it('an iPhone: a recap that fails: the question goes, the event stays and says why, and the next try works', async () => {
    const view = await open();
    await tap(view, 'coach-community-events-reflect-confirm-action');
    await say(() => mockReflect.mock.calls[0][1].onError(new Error('offline'))); await later(600);
    expect([seen(), !!view.getByTestId('coach-community-events-manage-error', { includeHiddenElements: true })]).toEqual([EVENT, true]);
    await ask(view); await tap(view, 'coach-community-events-reflect-confirm-action');
    await say(() => mockReflect.mock.calls[1][1].onSuccess()); await pass(1000);
    expect(seen()).toBe('the page');
  });
  it('an iPhone draws the question until it is gone: a second tap that still meets it posts nothing', async () => {
    const view = await open();
    await tap(view, 'coach-community-events-reflect-confirm-action');
    await say(() => mockReflect.mock.calls[0][1].onSuccess()); await later(100);
    await tap(view, 'coach-community-events-reflect-confirm-action'); await pass(1000);
    expect([mockReflect.mock.calls.length, seen()]).toEqual([1, 'the page']);
  });
  it('an iPhone whose word never comes: the event stands and its Done closes it', async () => {
    const view = await open();
    const event = (phone.up as unknown as { under: typeof phone.up }).under;
    phone.slide = null;
    await tap(view, 'coach-community-events-reflect-confirm-action');
    await say(() => mockReflect.mock.calls[0][1].onSuccess()); await later(5000);
    phone.up = event; phone.slide = 300;
    await tap(view, 'coach-community-events-manage-close'); await later(600);
    expect(seen()).toBe('the page');
  });
  it.each([['Move to', true], ['Move to', false], ['Attach replay', true], ['Attach replay', false]])('an iPhone, the next event after a lost word: "%s" closes it with its answer (the word never came: %s)', async (step, lost) => {
    const view = await open();
    const event = (phone.up as unknown as { under: typeof phone.up }).under;
    if (lost) phone.slide = null;
    await tap(view, 'coach-community-events-reflect-cancel');
    if (lost) { await later(1000); phone.up = event; phone.slide = 300; }
    await tap(view, 'coach-community-events-manage-close'); await pass(700); expect(seen()).toBe('the page');
    await openEvent(view, 'ev-2');
    if (step === 'Attach replay') await say(() => { (view.getByTestId('coach-community-events-replay-input').props.onChangeText as (t: string) => void)('https://example.com/r'); });
    await tap(view, step === 'Move to' ? 'coach-community-events-advance' : 'coach-community-events-attach-replay');
    await say(() => (step === 'Move to' ? mockAdvance : mockReplay).mock.calls[0][1].onSuccess()); await pass(1500);
    expect(seen()).toBe('the page');
  });
  it.each([60, 200])('an iPhone: "Keep open", then Done %i ms later while the question still leaves: the page is free', async (ms) => {
    const view = await open();
    await tap(view, 'coach-community-events-reflect-cancel'); await pass(ms);
    await tap(view, 'coach-community-events-manage-close'); await pass(1500);
    expect(seen()).toBe('the page');
    await openEvent(view, 'ev-2'); await ask(view);
  });
  it('an iPhone: the recap is posted and Done tapped while the question still leaves: the page is free', async () => {
    const view = await open();
    await tap(view, 'coach-community-events-reflect-confirm-action'); await say(() => mockReflect.mock.calls[0][1].onSuccess()); await pass(100);
    await tap(view, 'coach-community-events-manage-close'); await pass(1500);
    expect([seen(), !!view.getByText('Recap posted.')]).toEqual(['the page', true]);
  });
  it('an iPhone whose word never comes: Done at once waits for it, and a second later Done closes the event', async () => {
    const view = await open();
    const event = (phone.up as unknown as { under: typeof phone.up }).under;
    phone.slide = null;
    await tap(view, 'coach-community-events-reflect-cancel'); await later(100);
    await tap(view, 'coach-community-events-manage-close'); await later(1000);
    phone.up = event; phone.slide = 300;
    await tap(view, 'coach-community-events-manage-close'); await later(600);
    expect(seen()).toBe('the page');
  });
});

describe('the questions of the moderation page', () => {
  const QUESTION = 'coach-community-moderation-hide-confirm';
  // COACH-REPORTS-M (k06): the choices stand on an open report, so the report is opened first.
  const ask = async (view: RenderResult, action: string, id: string) => { await tap(view, `coach-community-flagged-open-${id}`); await tap(view, `coach-community-flagged-${action}-${id}`); await later(600); expect(seen()).toBe(QUESTION); };
  const says = (view: RenderResult, words: string) => { expect(seen()).toBe(QUESTION); expect(view.getByText(words)).toBeTruthy(); };
  it.each(['ios', 'android'])('%s: cancelled while the decision runs: its answer does not take the next question away, and that one still decides', async (os) => {
    as(os);
    const view = await render(<ModerationPage />);
    await ask(view, 'hide', 'a'); await tap(view, `${QUESTION}-confirm`);
    await tap(view, `${QUESTION}-cancel`); await later(600); expect(seen()).toBe('the page');
    await ask(view, 'ban', 'b');
    await say(() => { mockDecide.mock.calls[0][1].onSuccess(undefined); mockDecide.mock.calls[0][1].onSettled!(); }); await later(600);
    says(view, 'Remove Ben from this community space and hide this message from Ben? They lose access to every space in your community.');
    await tap(view, `${QUESTION}-confirm`);
    expect(mockDecide.mock.calls.map(([v]) => [v.item.id, v.action])).toEqual([['a', 'hide'], ['b', 'ban']]);
    await say(() => mockDecide.mock.calls[1][1].onSettled!()); await later(600);
    expect(seen()).toBe('the page');
  });
});
