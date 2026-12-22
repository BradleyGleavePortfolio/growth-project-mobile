/**
 * LO round 1 (BOOK-C-M), B1: the answer to "Add to phone calendar" must be in view after the tap.
 * The button is pinned at the foot, but its message is drawn at the end of the scrolling page. On a 375 x 667 phone at
 * normal text the message starts at 542 and the pinned foot starts at 451, so the tap seems to do nothing.
 * Green when the message stands with its button in the pinned foot, or when the page is scrolled to it.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/Los_Angeles',
  schedulingApi: { listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), requestSession: jest.fn() },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn() }));
jest.mock('../../../../calendar/phoneCalendar', () => ({
  ...jest.requireActual('../../../../calendar/phoneCalendar'),
  addSessionToPhoneCalendar: jest.fn().mockResolvedValue({ kind: 'unavailable' }),
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import CalendarBookScreen from '../CalendarBookScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const SLOT = { start_at: '2030-10-07T16:00:00.000Z', end_at: '2030-10-07T16:30:00.000Z' };
const nav = { setOptions: jest.fn(), navigate: jest.fn(), popTo: jest.fn(), goBack: jest.fn() };
const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
afterEach(async () => { await cleanup(); qc.clear(); });

it('booked: the answer to Add to phone calendar is in view, not left under the pinned buttons', async () => {
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/New_York' }] as never);
  api.listSessionTypes.mockResolvedValue([{
    id: 'st-1', coach_id: 'coach-1', name: 'Progress review', description: 'Bring your questions.', duration_minutes: 30,
    auto_approve: true, default_video_provider: 'manual', archived_at: null, created_at: '', updated_at: '',
  }] as never);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [SLOT] } as never);
  api.requestSession.mockResolvedValue({
    id: 'sess-1', coach_id: 'coach-1', client_id: 'c', session_type_id: 'st-1', status: 'scheduled', ...SLOT,
    title: 'Progress review', client_recap_md: null, video_url: null, cancellable: true, reschedulable: true,
  } as never);
  const scrolls = (['scrollTo', 'scrollToEnd'] as const).map((m) => {
    const p = ScrollView.prototype as unknown as Record<string, jest.Mock>;
    const spy = jest.fn(); p[m] = spy; return spy;
  });
  const Page = CalendarBookScreen as unknown as React.ComponentType<Record<string, unknown>>;
  const r = await render(
    <QueryClientProvider client={qc}>
      <NavigationContext.Provider value={nav as never}>
        <Page route={{ params: { coachId: 'coach-1', sessionTypeId: 'st-1' } }} navigation={nav} />
      </NavigationContext.Provider>
    </QueryClientProvider>,
  );
  await fireEvent.press(await waitFor(() => r.getByTestId(`calendar-slot-${SLOT.start_at}`)));
  await fireEvent.press(r.getByTestId('calendar-submit'));
  await waitFor(() => r.getByTestId('calendar-book-done'));
  scrolls.forEach((s) => s.mockClear());
  await fireEvent.press(r.getByTestId('calendar-add-phone'));
  await waitFor(() => r.getByText(/No calendar editor is available on this device/));
  const besideItsButton = within(r.getByTestId('calendar-book-footer')).queryAllByTestId('calendar-phone-msg').length > 0;
  const scrolledTo = scrolls.some((s) => s.mock.calls.length > 0);
  expect({ inView: besideItsButton || scrolledTo }).toEqual({ inView: true });
});
