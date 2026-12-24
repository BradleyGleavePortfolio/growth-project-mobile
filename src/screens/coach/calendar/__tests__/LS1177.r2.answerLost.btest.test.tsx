/**
 * LS round 2 on growth-project-mobile#1177 @ e65a0e82: an answer that is lost, and a request that is called closed too
 * early. Red at that head; none of these cases blocks the merge. The page is the real one, over a server that answers by status.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { COACH_CODE_MESSAGES } from '../../../../calendar/schedulingErrors';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const on = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).toISOString();
const row = (id: string, client_name: string, day: number): CoachingSession => ({
  id, coach_id: 'coach-1', client_id: `client-${id}`, session_type_id: 'st-1', status: 'requested', start_at: on(day, 15), end_at: on(day, 15, 30),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null,
  calendar_provider: 'stub', calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null,
  created_at: on(13, 14, 30), updated_at: on(13, 14, 30), request_expires_at: on(15, 9), client_name,
});
const [NINA, ELENA] = [row('r0', 'Nina Lane', 15), row('r1', 'Elena Lane', 16)];
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let server: CoachingSession[] = [];
let failing = 0; // how many reads of the upcoming sessions still fail
let client: QueryClient;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), advanceTimers: true });
  jest.clearAllMocks();
  server = [NINA, ELENA];
  failing = 0;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  api.listMySessions.mockImplementation(async (_n, o) => {
    await wait(80);
    if (o?.status?.includes('scheduled') && !o.scope && failing-- > 0) throw new Error('Network Error');
    return server.filter((r) => o?.status?.includes(r.status) && !o.scope);
  });
  api.approveSession.mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); await wait(150); return { ...NINA, id, status: 'scheduled' }; });
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); });

const open = async () => {
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText('Pending requests')).toBeTruthy());
  return view;
};
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const answers = (view: Awaited<ReturnType<typeof open>>) => view.queryAllByTestId('coach-request-message').map((n) => String(n.props.children));

describe('the upcoming sessions could not be read when the page opened', () => {
  it('Confirm is answered in words, and the words stay', async () => {
    failing = 1;
    const view = await open();
    await waitFor(() => expect(view.getByTestId('coach-agenda-error')).toBeTruthy());
    await fireEvent.press(view.getByLabelText("Confirm Nina's request"));
    await pass(3000);
    expect(api.approveSession).toHaveBeenCalledTimes(1);
    expect(answers(view)).toEqual(["Confirmed. Check-in call is now in your Calendar and in Nina's."]);
  });

  it('a refusal says why, and the reason stays', async () => {
    failing = 1;
    api.approveSession.mockRejectedValue({ response: { status: 409, data: { code: 'CALENDAR_BUSY', message: 'server text' } } });
    const view = await open();
    await waitFor(() => expect(view.getByTestId('coach-agenda-error')).toBeTruthy());
    await fireEvent.press(view.getByLabelText("Confirm Nina's request"));
    await pass(3000);
    expect(answers(view)).toEqual([COACH_CODE_MESSAGES.CALENDAR_BUSY]);
  });
});

it('the first visit after a start of the app, with the list the phone kept: only open requests are listed', async () => {
  client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'requested'], { pages: [[NINA, ELENA]], pageParams: [null] });
  client.setQueryData(['scheduling', 'sessions', 'me', 'upcoming', 'scheduled,pending_provider'], { pages: [[]], pageParams: [null] });
  server = [ELENA]; // Nina's closed since
  const view = await open();
  await pass(1000);
  expect(view.getByTestId('coach-request-r1')).toBeTruthy();
  expect(answers(view)).toEqual([]);
});

it('a read while a Confirm is under way, which the server has saved already: nothing says that the request is not open', async () => {
  api.approveSession.mockImplementation(async (id) => { server = [ELENA]; await wait(5000); return { ...NINA, id, status: 'scheduled' }; });
  const view = await open();
  await fireEvent.press(view.getByLabelText("Confirm Nina's request"));
  await pass(300);
  await fireEvent.press(view.getByLabelText('Refresh sessions'));
  await pass(300);
  expect(answers(view)).toEqual([]);
});
