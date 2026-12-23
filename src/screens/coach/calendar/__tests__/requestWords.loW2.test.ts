jest.mock('../requestWords', () => jest.requireActual('../requestWords.loW2'));
/** COACH-REQUESTS-M part 2: what a booking request says, on one coach's phone clock against a given now. */
import type { CoachingSession } from '../../../../api/schedulingApi';
import { answerBy, askedAt, askedLine, clientName, closedLine, detailLine, firstToClose, fromLine, requestsLine, whenLine } from '../requestWords';

const LA = 'America/Los_Angeles';
/** An instant on the coach's clock in Los Angeles, summer time unless told. */
const at = (day: string, time: string, offset = '-07:00') => new Date(`2026-${day}T${time}:00${offset}`).toISOString();
const NOW = Date.parse(at('10-14', '09:41')); // Wednesday, as drawn
const plain = (line: string | null) => line?.replace(/\u00A0/g, ' ') ?? null;

let n = 0;
const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: `rq-${++n}`, coach_id: 'coach-1', client_id: `client-${n}`, session_type_id: 'st-1', status: 'requested',
  start_at: at('10-14', '15:30'), end_at: at('10-14', '16:00'), title: 'Check-in call', coach_notes_md: null, client_recap_md: null,
  video_provider: 'manual', video_url: null, video_meeting_id: null, calendar_provider: 'stub', calendar_event_id: null,
  approved_at: null, ended_at: null, end_reason: null, created_at: at('10-13', '14:30'), updated_at: at('10-13', '14:30'),
  request_expires_at: at('10-14', '14:30'), ...over,
});
const kind = (name: string) => ({ id: 'st-1', name, duration_minutes: 30, auto_approve: false, is_welcome: false, archived: false });

describe('when it is', () => {
  it.each([
    ['today', at('10-14', '15:30'), 'Today · 3:30 PM'],
    ['tomorrow', at('10-15', '12:00'), 'Thu Oct 15 · 12:00 PM'],
    ['another day', at('10-19', '10:00'), 'Mon Oct 19 · 10:00 AM'],
    ['the last minute of today', at('10-14', '23:59'), 'Today · 11:59 PM'],
    ['midnight, which is tomorrow', at('10-15', '00:00'), 'Thu Oct 15 · 12:00 AM'],
  ])('%s', (_name, iso, words) => expect(plain(whenLine(iso, NOW, LA))).toBe(words));

  it('no time, or one that cannot be read: nothing', () => {
    for (const none of ['', 'soon', null, undefined]) expect(whenLine(none, NOW, LA)).toBeNull();
  });

  it('without a zone it is the clock of the phone, and the date changes at its midnight', () => {
    const local = (day: number, h: number, m: number) => new Date(2026, 9, day, h, m);
    expect(plain(whenLine(local(14, 0, 5).toISOString(), local(14, 23, 59).getTime()))).toBe('Today · 12:05 AM');
    expect(plain(whenLine(local(14, 23, 59).toISOString(), local(15, 0, 0).getTime()))).toBe('Wed Oct 14 · 11:59 PM');
  });

  it('the hour never leaves its AM or PM, and no line can end in the dot', () => {
    expect(whenLine(at('10-19', '10:00'), NOW, LA)).toBe('Mon Oct 19 \u00B7\u00A010:00\u00A0AM');
  });
});

describe('who asks for what', () => {
  it.each([
    ['Check-in call', 'asks for a check-in call'],
    ['Intro call', 'asks for an intro call'],
    ['Strength session', 'asks for a strength session'],
    ['Hour of power', 'asks for an hour of power'],
    ['One-to-one', 'asks for a one-to-one'],
    ['Quick Q/A Call', 'asks for Quick Q/A Call'],
    ['VIP 1:1', 'asks for VIP 1:1'],
    ['1:1 call', 'asks for 1:1 call'],
    ['check-in', 'asks for check-in'],
  ])('%s', (name, words) => expect(askedLine(session({ session_type: kind(name), title: 'Other' }))).toBe(words));

  it('without a kind it is the title', () => {
    expect(askedLine(session({ session_type: null, title: 'Form review' }))).toBe('asks for a form review');
    expect(askedLine(session({ session_type: kind(' '), title: '' }))).toBe('asks for a session');
  });

  it('a client who moved a session asks to move it, and the old time is said', () => {
    const move = { moved_by_role: 'client' as const, moved_from_start_at: at('10-15', '14:00'), title: 'Form review' };
    expect(askedLine(session(move))).toBe('asks to move a form review');
    expect(askedLine(session({ ...move, title: 'Quick Q/A Call' }))).toBe('asks to move Quick Q/A Call');
    expect(plain(fromLine(session(move), NOW, LA))).toBe('From Thu Oct 15 · 2:00 PM');
    expect(plain(fromLine(session({ ...move, moved_from_start_at: at('10-14', '14:00') }), NOW, LA))).toBe('From today · 2:00 PM');
  });

  it.each([
    ['the coach moved it', { moved_by_role: 'coach' as const, moved_from_start_at: at('10-15', '14:00') }],
    ['the old time is not there', { moved_by_role: 'client' as const, moved_from_start_at: null }],
    ['the old time cannot be read', { moved_by_role: 'client' as const, moved_from_start_at: '' }],
  ])('no move when %s', (_name, over) => {
    expect(askedLine(session(over))).toBe('asks for a check-in call');
    expect(fromLine(session(over), NOW, LA)).toBeNull();
  });
});

describe('since when', () => {
  it.each([
    ['yesterday', at('10-13', '14:30'), 'Asked yesterday, 2:30 PM'],
    ['today', at('10-14', '08:05'), 'Asked today, 8:05 AM'],
    ['two days ago', at('10-12', '19:05'), 'Asked Mon, 7:05 PM'],
    ['a week ago, the same weekday', at('10-07', '19:05'), 'Asked Wed Oct 7, 7:05 PM'],
    ['one minute before midnight', at('10-13', '23:59'), 'Asked yesterday, 11:59 PM'],
  ])('%s', (_name, created_at, words) => expect(plain(askedAt(session({ created_at }), NOW, LA))).toBe(words));

  it('a move by the client counts from the move, one by the coach does not', () => {
    const over = { created_at: at('10-10', '08:00'), last_moved_at: at('10-14', '08:05') };
    expect(plain(askedAt(session({ ...over, moved_by_role: 'client' }), NOW, LA))).toBe('Asked today, 8:05 AM');
    expect(plain(askedAt(session({ ...over, moved_by_role: 'coach' }), NOW, LA))).toBe('Asked Sat, 8:00 AM');
    expect(askedAt(session({ ...over, moved_by_role: 'client', last_moved_at: null }), NOW, LA)).toBeNull();
  });

  it('the night the clocks change (November 1 has 25 hours): yesterday is the calendar day before', () => {
    const now = Date.parse(at('11-01', '23:30', '-08:00'));
    expect(plain(askedAt(session({ created_at: at('11-01', '00:30') }), now, LA))).toBe('Asked today, 12:30 AM');
    expect(plain(askedAt(session({ created_at: at('10-31', '23:45') }), now, LA))).toBe('Asked yesterday, 11:45 PM');
    expect(plain(askedAt(session({ created_at: at('11-01', '01:30', '-08:00') }), now, LA))).toBe('Asked today, 1:30 AM');
  });

  it('the line has the minutes and since when, or the half that is known', () => {
    expect(plain(detailLine(session(), NOW, LA))).toBe('30 min · Asked yesterday, 2:30 PM');
    expect(detailLine(session({ created_at: '' }), NOW, LA)).toBe('30 min');
    expect(plain(detailLine(session({ end_at: '' }), NOW, LA))).toBe('Asked yesterday, 2:30 PM');
    expect(detailLine(session({ end_at: '', created_at: '' }), NOW, LA)).toBeNull();
  });
});

describe('until when', () => {
  it.each([
    ['today', at('10-14', '14:30'), 'Answer by today, 2:30 PM'],
    ['tomorrow', at('10-15', '09:00'), 'Answer by Thu, 9:00 AM'],
    ['a week from now', at('10-21', '09:00'), 'Answer by Wed Oct 21, 9:00 AM'],
  ])('%s', (_name, request_expires_at, words) => expect(plain(answerBy(session({ request_expires_at }), NOW, LA))).toBe(words));

  it('missing or unreadable: no line, and it never counts as closed', () => {
    for (const none of ['', null, undefined]) {
      expect(answerBy(session({ request_expires_at: none }), NOW, LA)).toBeNull();
      expect(closedLine(session({ request_expires_at: none }), NOW, LA)).toBeNull();
    }
  });

  it('once it has passed, it says when it closed', () => {
    const s = session({ request_expires_at: at('10-14', '14:30') });
    const closes = Date.parse(at('10-14', '14:30'));
    expect(closedLine(s, closes - 1, LA)).toBeNull();
    expect(plain(closedLine(s, closes, LA))).toBe('This request closed at 2:30 PM.');
    expect(plain(closedLine(s, closes + 86_400_000, LA))).toBe('This request closed yesterday at 2:30 PM.');
  });
});

describe('how many wait, and which closes first', () => {
  const later = () => session({ request_expires_at: at('10-15', '09:00') });

  it('three, one, another day, none', () => {
    const today = session();
    expect(plain(requestsLine([later(), today, later()], false, NOW, LA))).toBe('3 waiting · the first closes at 2:30 PM');
    expect(plain(requestsLine([today], false, NOW, LA))).toBe('1 waiting · closes at 2:30 PM');
    expect(plain(requestsLine([later(), later()], false, NOW, LA))).toBe('2 waiting · the first closes Thu at 9:00 AM');
    expect(plain(requestsLine([later()], false, NOW, LA))).toBe('1 waiting · closes Thu at 9:00 AM');
    expect(requestsLine([], false, NOW, LA)).toBeNull();
  });

  it('with another page the first to close may stand on it: only how many, and none is the first', () => {
    const page = Array.from({ length: 50 }, () => session());
    expect(requestsLine(page, true, NOW, LA)).toBe('50+ waiting');
    expect(firstToClose(page, true, NOW)).toBeNull();
  });

  it('a request without its time could close before the others: only how many', () => {
    expect(requestsLine([session(), session({ request_expires_at: undefined })], false, NOW, LA)).toBe('2 waiting');
    expect(firstToClose([session(), session({ request_expires_at: '' })], false, NOW)).toBeNull();
  });

  it('one closes first, whatever the order; a closed one does not wait any more', () => {
    const [a, b, gone] = [later(), session(), session({ request_expires_at: at('10-14', '09:00') })];
    expect(firstToClose([gone, a, b], false, NOW)).toBe(b);
    expect(plain(requestsLine([gone, a, b], false, NOW, LA))).toBe('2 waiting · the first closes at 2:30 PM');
    expect(requestsLine([gone], false, NOW, LA)).toBeNull();
    const same = session();
    expect(firstToClose([b, same], false, NOW)).toBe(b);
  });
});

describe('whose request', () => {
  const of = (client_name: string | null, ...others: (string | null)[]) => {
    const [s, ...rest] = [client_name, ...others].map((name) => session({ client_name: name }));
    return clientName(s, [s, ...rest]);
  };
  it('the first name; with the letter of the last name when two share it', () => {
    expect(of('Nina Ortiz', 'Ben Hale')).toBe('Nina');
    expect(of('Nina Ortiz', 'nina Park')).toBe('Nina O.');
    expect(of('Nina van Dijk', 'Nina')).toBe('Nina D.');
    expect(of('Nina', 'Nina Park')).toBe('Nina');
    expect(of('Nina Ortiz', 'Nina Olsen')).toBe('Nina Ortiz');
  });
  it('two requests of one client are no two clients', () => {
    const s = session({ client_name: 'Nina Ortiz' });
    expect(clientName(s, [s, session({ client_id: s.client_id, client_name: 'Nina Ortiz' })])).toBe('Nina');
  });
  it('an address, or nothing, is no name', () => {
    for (const none of ['nina@example.com', '  ', null]) expect(of(none, 'Nina Ortiz')).toBeNull();
  });
});
