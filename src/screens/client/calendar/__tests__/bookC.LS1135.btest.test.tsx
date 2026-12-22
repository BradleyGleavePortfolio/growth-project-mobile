/**
 * B-TEST, LS lens round 1 on BOOK-C-M: what the pinned foot of the booking page changed for a person's hands and eyes.
 * Each case fails at 75df634c2.
 */
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../calendar/phoneCalendar', () => ({
  ...jest.requireActual('../../../../calendar/phoneCalendar'),
  addSessionToPhoneCalendar: jest.fn(async () => ({ kind: 'added' })),
}));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/Los_Angeles',
  schedulingApi: { listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), requestSession: jest.fn(), rescheduleSession: jest.fn() },
}));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));

import { schedulingApi } from '../../../../api/schedulingApi';
import CalendarBookScreen from '../CalendarBookScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const SLOT = { start_at: '2030-10-07T16:00:00.000Z', end_at: '2030-10-07T16:30:00.000Z' };
const SESSION = { id: 'sess-1', coach_id: 'coach-1', session_type_id: 'st-1', status: 'scheduled', title: 'Progress review', video_url: null, ...SLOT };
const clients: QueryClient[] = [];
afterEach(async () => { await cleanup(); clients.splice(0).forEach((c) => c.clear()); });

async function bookPage() {
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/New_York' }] as never);
  api.listSessionTypes.mockResolvedValue([{ id: 'st-1', coach_id: 'coach-1', name: 'Progress review', description: null, duration_minutes: 30, auto_approve: true, archived_at: null }] as never);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [SLOT] } as never);
  api.requestSession.mockResolvedValue(SESSION as never);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  const Page = CalendarBookScreen as unknown as React.ComponentType<Record<string, unknown>>;
  const r = await render(
    <QueryClientProvider client={qc}>
      <Page navigation={{ navigate: jest.fn(), popTo: jest.fn() }} route={{ key: 'k', name: 'n', params: { coachId: 'coach-1', sessionTypeId: 'st-1' } }} />
    </QueryClientProvider>,
  );
  await waitFor(() => r.getByTestId(`calendar-slot-${SLOT.start_at}`));
  return r;
}
/** A finger's own clock, as the phone sends it with each press. */
const touch = (timestamp: number) => ({ nativeEvent: { timestamp } });

it('B1: a double tap on a time only chooses it; the Book button that rises under the finger does not take the second tap', async () => {
  const r = await bookPage();
  // Two repairs are fine: a cover over the new sheet that takes the second tap, or a button that ignores it.
  const covers = () => r.getByTestId('calendar-book-footer').queryAll((n) => {
    const s = (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;
    return s.position === 'absolute' && [s.top, s.right, s.bottom, s.left].every((v) => v === 0) && typeof n.props.onStartShouldSetResponder === 'function';
  });
  await fireEvent.press(r.getByTestId(`calendar-slot-${SLOT.start_at}`), touch(10_000));
  if (covers().length === 0) await fireEvent.press(r.getByTestId('calendar-submit'), touch(10_150));
  expect(api.requestSession).not.toHaveBeenCalled();
  // A tap that comes after a look at the sheet still books.
  await act(async () => { await new Promise((done) => setTimeout(done, 900)); });
  expect(covers()).toHaveLength(0);
  await fireEvent.press(r.getByTestId('calendar-submit'), touch(11_200));
  await waitFor(() => expect(api.requestSession).toHaveBeenCalledTimes(1));
});

it('B2: the answer to Add to phone calendar stands with its button in the pinned part, not under it', async () => {
  const r = await bookPage();
  await fireEvent.press(r.getByTestId(`calendar-slot-${SLOT.start_at}`), touch(10_000));
  await act(async () => { await new Promise((done) => setTimeout(done, 900)); });
  await fireEvent.press(r.getByTestId('calendar-submit'), touch(11_200));
  await fireEvent.press(await waitFor(() => r.getByTestId('calendar-add-phone')));
  await waitFor(() => r.getByTestId('calendar-phone-msg'));
  expect(within(r.getByTestId('calendar-book-footer')).queryByTestId('calendar-phone-msg')).not.toBeNull();
});

it('B3: the booked page opens at its top after a time from further down the list (a fresh scroll area, or scrolled to 0)', async () => {
  const r = await bookPage();
  const list = r.getByTestId('calendar-book-scroll');
  await fireEvent.press(r.getByTestId(`calendar-slot-${SLOT.start_at}`), touch(10_000));
  await act(async () => { await new Promise((done) => setTimeout(done, 900)); });
  await fireEvent.press(r.getByTestId('calendar-submit'), touch(11_200));
  await waitFor(() => r.getByTestId('calendar-book-done'));
  const fresh = r.getByTestId('calendar-book-scroll') !== list;
  const toTop = (ScrollView.prototype.scrollTo as jest.Mock).mock.calls.length > 0;
  expect(fresh || toTop).toBe(true);
});
