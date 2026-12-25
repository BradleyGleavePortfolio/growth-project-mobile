/**
 * S-SCHED-3 (mobile #325 fix round), coach side:
 *  - B-325-2: every coach scheduling screen shows coach-worded errors, not
 *    the client's "message your coach" copy (one test per screen).
 *  - B-634-1 pair: Confirm/Decline send the start time on the card; a request
 *    the client moved meanwhile reads SESSION_MOVED copy and the inbox
 *    refreshes.
 *  - C-325-3: requests and the agenda come from the server status filter,
 *    paged on (start_at, id).
 *  - B-325-1: the coach can save a phone number as the call link.
 *  - U-04-3: ended sessions still confirmed are listed under Past sessions
 *    with Mark done / Mark missed.
 *  - U-04-4: session times read "Wed, Oct 7", then "9:00–9:30 AM" under it;
 *    Confirm shows a success line that is not error-coloured.
 */
import React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession, SessionType } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));

jest.mock('../../../api/schedulingApi', () => {
  const actual = jest.requireActual('../../../api/schedulingApi');
  return {
    ...actual,
    schedulingApi: {
      listSessionTypes: jest.fn(),
      createSessionType: jest.fn(),
      updateSessionType: jest.fn(),
      listMyAvailabilityOverrides: jest.fn(),
      createAvailabilityOverride: jest.fn(),
      deleteAvailabilityOverride: jest.fn(),
      getOpenSlots: jest.fn(),
      listMySessions: jest.fn(),
      getCoachCalendar: () => Promise.reject(Object.assign(new Error('404'), { response: { status: 404 } })), // no week on this server: the lists
      approveSession: jest.fn(),
      declineSession: jest.fn(),
      attachManualVideoLink: jest.fn(),
      cancelSession: jest.fn(),
      completeSession: jest.fn(),
      markNoShow: jest.fn(),
      getAvailability: jest.fn(),
      setAvailability: jest.fn(),
    },
  };
});
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'coach-1', email: 'c@x', role: 'coach' }),
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { COACH_CODE_MESSAGES, COACH_INTENT_CODE_MESSAGES } from '../../../calendar/schedulingErrors';
import { formatSessionSpan } from '../../../calendar/calendarTime';
import { whenLine } from '../calendar/requestWords';
import CoachAppointmentTypesScreen from '../CoachAppointmentTypesScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;

const T: SessionType = {
  id: 'st-1', coach_id: 'coach-1', name: 'Quick Q/A Call', description: null, duration_minutes: 20,
  auto_approve: false, default_video_provider: 'manual', archived_at: null, created_at: '', updated_at: '',
};

function session(over: Partial<CoachingSession> = {}): CoachingSession {
  return {
    id: 'rq-1', coach_id: 'coach-1', client_id: 'client-1', session_type_id: 'st-1',
    status: 'requested', start_at: '2030-10-06T17:00:00.000Z', end_at: '2030-10-06T17:20:00.000Z',
    title: 'Quick Q/A Call', coach_notes_md: null, client_recap_md: null,
    video_provider: 'manual', video_url: null, video_meeting_id: null,
    calendar_provider: 'stub', calendar_event_id: null, approved_at: null,
    ended_at: null, end_reason: null, created_at: '', updated_at: '',
    ...over,
  };
}

const coded = (status: number, code: string) => ({ response: { status, data: { code, message: 'server text' } } });
const CLIENT_ONLY = /message your coach|assigned coach|choose an available time|Refresh Calendar/i;

const clients: QueryClient[] = [];
afterEach(async () => {
  await cleanup();
  for (const client of clients.splice(0)) client.clear();
});
function renderQ(node: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

/** listMySessions answers by the scope and status filter the screen asks for. */
function serveByStatus(rows: CoachingSession[]) {
  api.listMySessions.mockImplementation(async (_limit, opts) => {
    const wanted = opts?.status;
    const past = opts?.scope === 'past';
    const inScope = rows.filter((r) => (Date.parse(r.end_at) <= Date.now()) === past);
    return wanted ? inScope.filter((r) => wanted.includes(r.status)) : inScope;
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  api.listSessionTypes.mockResolvedValue([T]);
  api.listMyAvailabilityOverrides.mockResolvedValue([]);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/Los_Angeles', generated_at: '', slots: [] });
  api.getAvailability.mockResolvedValue([]);
  serveByStatus([]);
});

describe('CoachBookingInboxScreen (S-SCHED-3)', () => {
  it('asks the server for requests and confirmed sessions separately, then confirms with the start time on the card', async () => {
    serveByStatus([session(), session({ id: 'ok-1', status: 'scheduled', start_at: '2030-10-06T18:00:00.000Z', end_at: '2030-10-06T18:20:00.000Z' })]);
    api.approveSession.mockResolvedValue(session({ status: 'scheduled' }));
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByLabelText('Confirm this request')).toBeTruthy());
    expect(api.listMySessions).toHaveBeenCalledWith(50, { status: ['requested'], after: undefined, afterId: undefined });
    expect(api.listMySessions).toHaveBeenCalledWith(50, { status: ['scheduled', 'pending_provider'], after: undefined, afterId: undefined });
    expect(r.getByTestId('coach-agenda-ok-1')).toBeTruthy();
    await fireEvent.press(r.getByLabelText('Confirm this request'));
    await waitFor(() =>
      expect(api.approveSession).toHaveBeenCalledWith('rq-1', { expected_start_at: '2030-10-06T17:00:00.000Z' }),
    );
  });

  it('a request the client moved meanwhile reads coach copy and the inbox refreshes', async () => {
    serveByStatus([session()]);
    api.declineSession.mockRejectedValue(coded(409, 'SESSION_MOVED'));
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByLabelText('Decline this request')).toBeTruthy());
    const before = api.listMySessions.mock.calls.length;
    await fireEvent.press(r.getByLabelText('Decline this request'));
    await waitFor(() => expect(r.getByText(COACH_CODE_MESSAGES.SESSION_MOVED)).toBeTruthy());
    expect(api.declineSession).toHaveBeenCalledWith('rq-1', { expected_start_at: '2030-10-06T17:00:00.000Z' });
    expect(COACH_CODE_MESSAGES.SESSION_MOVED).not.toMatch(CLIENT_ONLY);
    await waitFor(() => expect(api.listMySessions.mock.calls.length).toBeGreaterThan(before));
  });

  it('a full page of requests offers Show more, which pages with after + after_id', async () => {
    const page = Array.from({ length: 50 }, (_, i) =>
      session({ id: `rq-${String(i).padStart(2, '0')}`, start_at: '2030-10-06T17:00:00.000Z' }),
    );
    api.listMySessions.mockImplementation(async (_l, opts) => {
      if (!opts?.status?.includes('requested')) return [];
      return opts.afterId ? [session({ id: 'rq-last', start_at: '2030-10-07T17:00:00.000Z', end_at: '2030-10-07T17:20:00.000Z', title: 'Last request' })] : page;
    });
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByTestId('coach-requests-more')).toBeTruthy());
    await fireEvent.press(r.getByTestId('coach-requests-more'));
    await waitFor(() => expect(r.getByText('A client asks for a last request')).toBeTruthy());
    expect(api.listMySessions).toHaveBeenCalledWith(50, {
      status: ['requested'],
      after: '2030-10-06T17:00:00.000Z',
      afterId: 'rq-49',
    });
  });

  it('a coach can save a phone number as the call link; other schemes are refused with a next step', async () => {
    const confirmed = session({ id: 's1', status: 'scheduled' });
    serveByStatus([confirmed]);
    api.attachManualVideoLink.mockResolvedValue({ ...confirmed, video_url: 'tel:+14255550100' });
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByTestId('coach-call-link-s1')).toBeTruthy());
    await fireEvent.changeText(r.getByTestId('coach-call-link-s1'), 'sms:+14255550100');
    await fireEvent.press(r.getByTestId('coach-save-link-s1'));
    expect(api.attachManualVideoLink).not.toHaveBeenCalled();
    expect(r.getByText(/or a phone number such as \+1 425 555 0100, then tap Save call link\./)).toBeTruthy();
    await fireEvent.changeText(r.getByTestId('coach-call-link-s1'), '+1 425 555 0100');
    await fireEvent.press(r.getByTestId('coach-save-link-s1'));
    await waitFor(() => expect(api.attachManualVideoLink).toHaveBeenCalledWith('s1', { video_url: 'tel:+14255550100' }));
    await waitFor(() => expect(r.getByText('Phone number saved. Your client can call it from their session.')).toBeTruthy());
  });

  it('the agenda reads a saved phone number as ready', async () => {
    serveByStatus([session({ id: 's2', status: 'scheduled', video_url: 'tel:+1 425 555 0100', meeting_link_status: 'ready', client_name: 'Jamie' })]);
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByText('Confirmed with Jamie. Phone call on +1 425 555 0100.')).toBeTruthy());
  });
});

describe('CoachBookingInboxScreen past sessions and times (U-04-3, U-04-4)', () => {
  const ended = session({
    id: 'past-1', status: 'scheduled', start_at: '2026-01-05T17:00:00.000Z', end_at: '2026-01-05T17:20:00.000Z', client_name: 'Jamie',
  });

  it('lists ended sessions still marked confirmed under Past sessions and marks one complete', async () => {
    serveByStatus([ended]);
    api.completeSession.mockResolvedValue({ ...ended, status: 'completed' });
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByTestId('coach-ended-past-1')).toBeTruthy());
    expect(api.listMySessions).toHaveBeenCalledWith(20, { scope: 'past', status: ['scheduled'], before: undefined, beforeId: undefined });
    expect(r.queryByTestId('coach-agenda-past-1')).toBeNull();
    // The day, a line break, the hours: no dot hangs at the end of the day. Read as drawn, no space folded away.
    expect(r.getByText(formatSessionSpan(ended.start_at, ended.end_at).replace(' \u00B7 ', '\n'), { normalizer: (words) => words })).toBeTruthy();
    await fireEvent.press(r.getByTestId('coach-complete-past-1'));
    await waitFor(() => expect(api.completeSession).toHaveBeenCalledWith('past-1', undefined));
    await waitFor(() =>
      expect(r.getByText('Marked done. Quick Q/A Call shows as completed in Calendar for Jamie.')).toBeTruthy(),
    );
  });

  it('Mark missed asks first, then sends the start time on the card', async () => {
    serveByStatus([ended]);
    api.markNoShow.mockResolvedValue({ ...ended, status: 'no_show' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByTestId('coach-no-show-past-1')).toBeTruthy());
    await fireEvent.press(r.getByTestId('coach-no-show-past-1'));
    expect(alert).toHaveBeenCalledWith('Mark this session missed?', expect.stringMatching(/Jamie did not join/), expect.any(Array));
    await waitFor(() => expect(api.markNoShow).toHaveBeenCalledWith('past-1', { expected_start_at: ended.start_at }));
    await waitFor(() => expect(r.getByText('Marked missed. Quick Q/A Call shows as missed in Calendar for Jamie.')).toBeTruthy());
    alert.mockRestore();
  });

  it('an outcome on a session closed elsewhere reads coach copy, not a generic error', async () => {
    serveByStatus([ended]);
    api.completeSession.mockRejectedValue(coded(409, 'SESSION_STATE_CHANGED'));
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByTestId('coach-complete-past-1')).toBeTruthy());
    await fireEvent.press(r.getByTestId('coach-complete-past-1'));
    const expected = COACH_INTENT_CODE_MESSAGES.complete?.SESSION_STATE_CHANGED ?? 'missing';
    await waitFor(() => expect(r.getByText(expected)).toBeTruthy());
  });

  it('no ended sessions -> a calm empty line', async () => {
    serveByStatus([session()]);
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByTestId('coach-ended-empty')).toBeTruthy());
  });

  it('request times read weekday, date and time on one line; Confirm shows a success line', async () => {
    const rq = session();
    serveByStatus([rq]);
    api.approveSession.mockResolvedValue({ ...rq, status: 'scheduled' });
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByLabelText('Confirm this request')).toBeTruthy());
    expect(r.getByText(whenLine(rq.start_at, Date.now())!)).toBeTruthy();
    expect(r.getByText('20 min')).toBeTruthy();
    expect(r.queryByText(/\d{1,2}\/\d{1,2}\/\d{4}/)).toBeNull();
    await fireEvent.press(r.getByLabelText('Confirm this request'));
    await waitFor(() => expect(r.getByTestId('coach-request-message')).toBeTruthy());
    expect(r.getByTestId('coach-request-message').props.children).toMatch(/^Confirmed\. Quick Q\/A Call is now in your Calendar and in your client's\.$/);
  });
});

describe('B-325-2: coach-worded errors on every coach scheduling screen', () => {
  it('CoachAppointmentTypesScreen: an archive that lost a race reads coach copy', async () => {
    api.updateSessionType.mockRejectedValue(coded(409, 'SESSION_STATE_CHANGED'));
    const r = await renderQ(<CoachAppointmentTypesScreen />);
    await waitFor(() => expect(r.getByTestId('coach-type-archive-st-1')).toBeTruthy());
    await fireEvent.press(r.getByTestId('coach-type-archive-st-1'));
    await waitFor(() => expect(r.getByText(COACH_CODE_MESSAGES.SESSION_STATE_CHANGED)).toBeTruthy());
    expect(r.queryByText(/Refresh Calendar/)).toBeNull();
  });

  it('CoachAppointmentTypesScreen: an unavailable type tells the coach where to restore it', async () => {
    api.updateSessionType.mockRejectedValue(coded(404, 'SESSION_TYPE_UNAVAILABLE'));
    const r = await renderQ(<CoachAppointmentTypesScreen />);
    await waitFor(() => expect(r.getByTestId('coach-type-archive-st-1')).toBeTruthy());
    await fireEvent.press(r.getByTestId('coach-type-archive-st-1'));
    await waitFor(() => expect(r.getByText(/Open Appointment types to restore it/)).toBeTruthy());
  });

  it('CoachTimeOffScreen: a load failure gives a coach next step', async () => {
    api.listMyAvailabilityOverrides.mockRejectedValue({ response: { status: 403, data: {} } });
    const r = await renderQ(<CoachTimeOffScreen />);
    await waitFor(() => expect(r.getAllByText(/Refresh your schedule, or contact support\./).length).toBeGreaterThan(0));
    expect(r.queryAllByText(CLIENT_ONLY)).toHaveLength(0);
  });

  it('CoachAvailabilityEditorScreen: a load failure gives a coach next step', async () => {
    api.getAvailability.mockRejectedValue({ response: { status: 403, data: {} } });
    const r = await renderQ(
      <CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />,
    );
    await waitFor(() => expect(r.getAllByText(/Refresh your schedule, or contact support\./).length).toBeGreaterThan(0));
    expect(r.queryAllByText(CLIENT_ONLY)).toHaveLength(0);
  });

  it('the generic coach SESSION_STARTED copy offers only a step that exists (refresh), never complete / no-show', () => {
    expect(COACH_CODE_MESSAGES.SESSION_STARTED).not.toMatch(/complete|no-show/i);
    expect(COACH_CODE_MESSAGES.SESSION_STARTED).toMatch(/Refresh the inbox/);
    expect(COACH_CODE_MESSAGES.SESSION_STARTED).not.toMatch(CLIENT_ONLY);
  });
});

describe('S-SCHED-4 B-325-2: an expired request gets the action the card actually offers', () => {
  // The backend's real refusal (approvalTooLate): requested + start_at passed.
  const tooLate = {
    response: {
      status: 409,
      data: {
        code: 'SESSION_STARTED',
        message: 'The requested time has already passed. Decline it so the client can pick a new time.',
      },
    },
  };
  // Started 10 minutes ago, ends in 10: still "upcoming" (end_at > now), so
  // the refreshed inbox still shows it with Confirm / Decline.
  const expired = () =>
    session({
      id: 'rq-late',
      start_at: new Date(Date.now() - 10 * 60_000).toISOString(),
      end_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });

  it('Confirm on an expired request says the time passed and to tap Decline; Decline then works', async () => {
    const row = expired();
    serveByStatus([row]);
    api.approveSession.mockRejectedValue(tooLate);
    api.declineSession.mockResolvedValue({ ...row, status: 'declined' });
    const r = await renderQ(<CoachBookingInboxScreen />);
    await waitFor(() => expect(r.getByLabelText('Confirm this request')).toBeTruthy());
    await fireEvent.press(r.getByLabelText('Confirm this request'));
    await waitFor(() =>
      expect(
        r.getByText(
          'The requested time has already passed, so it can no longer be confirmed. Tap Decline on this request so your client can choose another time.',
        ),
      ).toBeTruthy(),
    );
    // The proposed next step exists on the card after the refresh; the
    // impossible ones (complete / no-show on a request) are neither offered
    // as controls nor suggested.
    expect(r.queryByText(/complete|no-show/i)).toBeNull();
    const declineBtn = await waitFor(() => r.getByLabelText('Decline this request'));
    await fireEvent.press(declineBtn);
    await waitFor(() =>
      expect(api.declineSession).toHaveBeenCalledWith('rq-late', { expected_start_at: row.start_at }),
    );
  });
});
