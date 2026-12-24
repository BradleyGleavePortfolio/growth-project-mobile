/**
 * LO round 2 on growth-project-mobile#1177. The first look at the Calendar tab after the app was started: the phone has kept
 * the lists of the last time (PersistedQueryCacheGate, 24 hours), and the first read brings what is open now.
 */
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn() },
}));

jest.mock('../../CoachBookingInboxScreen', () => jest.requireActual('../../CoachBookingInboxScreen.FX'));

import { schedulingApi } from '../../../../api/schedulingApi';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const on = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).toISOString();
const row = (id: string, name: string, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id, coach_id: 'coach-1', client_id: `client-${id}`, session_type_id: 'st-1', status: 'requested', start_at: on(15, 15), end_at: on(15, 15, 30),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: on(15, 14), client_name: name, ...over,
});
const clients: QueryClient[] = [];
beforeEach(() => { jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true }); });
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.useRealTimers(); });

it('the app was shut over night and two of three requests closed in that time: the first visit lists open requests only', async () => {
  const [nina, elena, ben] = [row('r0', 'Nina Lane', { start_at: on(14, 9), request_expires_at: on(14, 8) }), row('r1', 'Elena Park'), row('r2', 'Ben Hale', { start_at: on(16, 9), end_at: on(16, 9, 30) })];
  api.listMySessions.mockImplementation(async (_n, o) => { await new Promise((ok) => setTimeout(ok, 300)); return o?.status?.includes('requested') ? [ben] : []; });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const last = { updatedAt: new Date(2026, 9, 13, 21).getTime() };
  client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[nina, elena, ben]], pageParams: [null] }, last);
  client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'scheduled,pending_provider'], { pages: [[]], pageParams: [null] }, last);
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('coach-request-r2')).toBeTruthy());
  await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
  const said = view.queryAllByTestId('coach-request-message').map((n) => n.props.children);
  console.log('FXNOTE first look:', JSON.stringify(said)); // eslint-disable-line no-console
  expect(view.getByTestId('coach-requests-line')).toBeTruthy();
  expect(said).toEqual([]);
});
