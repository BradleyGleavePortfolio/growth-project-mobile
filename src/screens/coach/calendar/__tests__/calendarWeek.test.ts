/** COACH-WEEK-M: the numbers, the ring, the days, the names and the words of the coach's week. */
import type { CoachingSession } from '../../../../api/schedulingApi';
import {
  clockOn, holds, namesOf, numbersLine, numbersOf, ofWeek, place, ringLabel, ringParts, todayWords, waitingWords, weekDays, weekRange, weekWords, type Numbers,
} from '../calendarWeek';

const NOW = new Date(2026, 9, 14, 9, 41); // Wednesday
const MONDAY = new Date(2026, 9, 12);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);
const one = (id: string, start: Date, minutes: number, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id, client_id: `client-${id}`, status: 'scheduled', title: 'Quick Q/A Call', session_type: { name: 'Check-in call' }, client_name: 'Ana Reyes',
  start_at: start.toISOString(), end_at: new Date(+start + minutes * 60_000).toISOString(), video_url: 'https://meet.example.com/a', meeting_link_status: 'ready', ...over,
}) as CoachingSession;
const plain = (words: string | null) => (words === null ? null : words.replace(/\u00A0/g, ' '));
const words = (s: CoachingSession, next = false, now = NOW) => { const [p] = place([s], now); const w = todayWords(p, namesOf([p])(s), next, now); return [plain(w.title), plain(w.line), w.label]; };
const rest = (s: CoachingSession, now = NOW) => { const [p] = place([s], now); const w = weekWords(p, namesOf([p])(s), now); return [plain(w.title), plain(w.line), w.label]; };

describe('the numbers', () => {
  it('done, to mark done, missed and to come; one under way is to come, a request is no session, a closed or unknown one is left out', () => {
    const list = place([
      one('done', at(12, 9), 30, { status: 'completed' }), one('missed', at(12, 10), 30, { status: 'no_show' }), one('ended', at(14, 9), 30),
      one('provider', at(13, 9), 30, { status: 'pending_provider' }), one('underway', at(14, 9, 30), 60), one('later', at(15, 9), 30),
      one('asked', at(16, 9), 30, { status: 'requested', request_expires_at: at(15, 9).toISOString() }),
      one('lapsed', at(16, 10), 30, { status: 'requested', request_expires_at: at(14, 9).toISOString() }),
      one('cancelled', at(16, 11), 30, { status: 'canceled' }), one('unknown', at(16, 12), 30, { status: 'paused' as CoachingSession['status'] }),
      one('broken', at(16, 12), 30, { start_at: 'soon' }),
    ], NOW);
    expect(list.map((p) => [p.s.id, p.is])).toEqual([
      ['done', 'done'], ['missed', 'missed'], ['provider', 'mark'], ['ended', 'mark'], ['underway', 'now'], ['later', 'coming'], ['asked', 'request'],
    ]);
    const n = numbersOf(ofWeek(list, MONDAY));
    expect(n).toEqual({ all: 6, done: 1, mark: 2, missed: 1, come: 2 });
    expect(plain(numbersLine(n))).toBe('1 done \u00B7 2 to mark done \u00B7 1 missed');
    expect(ringLabel(n, 'This week')).toBe('This week: 6 sessions, 1 done, 2 to mark done, 1 missed, 2 to come');
    expect(numbersLine({ ...n, done: 0, mark: 0, missed: 0 })).toBe('');
    expect(plain(holds(list))).toBe('6 sessions \u00B7 1 request');
  });

  it('in the very minute it starts a session is under way, and in the very minute it ends it waits for its answer', () => {
    const s = one('a', at(14, 10), 30);
    expect([at(14, 9, 59), at(14, 10), at(14, 10, 29), at(14, 10, 30)].map((now) => place([s], now)[0].is)).toEqual(['coming', 'now', 'now', 'mark']);
  });

  it.each([
    [1, { done: 0, mark: 0, missed: 0, come: 1 }], [18, { done: 3, mark: 1, missed: 1, come: 13 }], [19, { done: 0, mark: 1, missed: 1, come: 17 }],
    [45, { done: 20, mark: 1, missed: 1, come: 23 }], [120, { done: 1, mark: 1, missed: 1, come: 117 }], [21, { done: 7, mark: 7, missed: 0, come: 7 }],
  ])('%i sessions: the ring has at most 18 parts, and every number that counts has one', (all, some) => {
    const n: Numbers = { all, ...some };
    const parts = ringParts(n);
    expect(parts).toHaveLength(Math.min(all, 18));
    const has = (state: string) => parts.filter((p) => p === state).length;
    expect([has('done') > 0, has('missed') > 0, has('planned') > 0]).toEqual([n.done + n.mark > 0, n.missed > 0, n.come > 0]);
    if (all <= 18) expect([has('done'), has('missed'), has('planned')]).toEqual([n.done + n.mark, n.missed, n.come]);
    // In the order of the drawing: thick, dotted, thin.
    expect([...parts].sort((a, b) => ['done', 'missed', 'planned'].indexOf(a) - ['done', 'missed', 'planned'].indexOf(b))).toEqual(parts);
  });
});

describe('the seven days', () => {
  it('a check when all have an answer, a thin ring while one waits, dots when all were missed; read with what they hold', () => {
    const list = place([
      one('a', at(12, 9), 30, { status: 'completed' }), one('b', at(12, 10), 30, { status: 'no_show' }), one('c', at(13, 9), 30, { status: 'completed' }), one('d', at(13, 10), 30),
      one('e', at(16, 9), 30), one('f', at(16, 10), 30, { status: 'requested' }),
    ], NOW);
    expect(weekDays(list, MONDAY, NOW).map((d) => [d.state, d.label])).toEqual([
      ['done', 'Mon 12: 2 sessions'], ['planned', 'Tue 13: 2 sessions'], ['today', 'Wed 14: no sessions'], ['rest', 'Thu 15: no sessions'],
      ['planned', 'Fri 16: 1 session, 1 request'], ['rest', 'Sat 17: no sessions'], ['rest', 'Sun 18: no sessions'],
    ]);
    expect(weekDays(place([one('a', at(12, 9), 30, { status: 'no_show' })], NOW), MONDAY, NOW)[0].state).toBe('missed');
    // Not read yet: the dates and today, and nothing about sessions.
    expect(weekDays(null, MONDAY, NOW).map((d) => [d.state, d.label]).slice(1, 4)).toEqual([['rest', 'Tue 13'], ['today', 'Wed 14'], ['rest', 'Thu 15']]);
  });

  it.each([[new Date(2026, 9, 26), 'Oct 26 to Nov 1'], [new Date(2026, 11, 28), 'Dec 28 to Jan 3']])('over the end of a month and of the year', (monday, range) => {
    expect(weekRange(monday)).toBe(range);
  });
});

const FROM = (from: Date, by: 'coach' | 'client') => ({ moved_from_start_at: from.toISOString(), moved_by_role: by });
describe('a row of today', () => {
  it.each<[string, CoachingSession, boolean, string, string, string]>([
    ['ended, not marked', one('a', at(14, 9), 30), false, 'Ana \u00B7 Check-in call', 'Ended 9:30', '9:00 AM, Ana, Check-in call, Ended 9:30'],
    ['done', one('a', at(14, 9), 30, { status: 'completed' }), false, 'Ana \u00B7 Check-in call', 'Done', '9:00 AM, Ana, Check-in call, Done'],
    ['missed', one('a', at(14, 9), 30, { status: 'no_show' }), false, 'Ana \u00B7 Check-in call', 'Missed', '9:00 AM, Ana, Check-in call, Missed'],
    ['next, in 19 minutes', one('a', at(14, 10), 30), true, 'Ana \u00B7 Check-in call', 'In 19 min \u00B7 call link ready', 'Up next, Check-in call with Ana, 10:00 AM, in 19 minutes, call link ready'],
    ['next, an hour away', one('a', at(14, 10, 41), 45), true, 'Ana \u00B7 Check-in call', '45 min \u00B7 call link ready', 'Up next, Check-in call with Ana, 10:41 AM, 45 min, call link ready'],
    ['under way', one('a', at(14, 9, 30), 60), false, 'Ana \u00B7 Check-in call', 'Until 10:30 \u00B7 call link ready', '9:30 AM, Ana, Check-in call, Until 10:30, call link ready'],
    ['later, no link', one('a', at(14, 13), 60, { video_url: null, meeting_link_status: 'pending' }), false, 'Ana \u00B7 Check-in call', '60 min \u00B7 no call link yet', '1:00 PM, Ana, Check-in call, 60 min, no call link yet'],
    ['its link is being made', one('a', at(14, 13), 60, { status: 'pending_provider' }), false, 'Ana \u00B7 Check-in call', '60 min \u00B7 no call link yet', '1:00 PM, Ana, Check-in call, 60 min, no call link yet'],
    ['a phone number', one('a', at(14, 13), 60, { video_url: 'tel:+14255550100' }), false, 'Ana \u00B7 Check-in call', '60 min \u00B7 phone call', '1:00 PM, Ana, Check-in call, 60 min, phone call'],
    ['a request', one('a', at(14, 15, 30), 30, { status: 'requested', client_name: 'Nina Ortiz', request_expires_at: at(14, 14, 30).toISOString() }), false,
      'Nina asks for a check-in call', 'Answer by 2:30 PM', '3:30 PM, Nina asks for a check-in call, Answer by 2:30 PM'],
    ['a request that closes on another day', one('a', at(14, 15, 30), 30, { status: 'requested', client_name: 'Nina Ortiz', request_expires_at: at(15, 9).toISOString() }), false,
      'Nina asks for a check-in call', 'Answer by Thu, 9:00 AM', '3:30 PM, Nina asks for a check-in call, Answer by Thu, 9:00 AM'],
  ])('%s', (_name, s, next, title, line, label) => expect(words(s, next)).toEqual([title, line, label]));

  it.each<[string, CoachingSession, boolean, string | null, string]>([
    ['by the coach', one('a', at(14, 16), 60, { ...FROM(at(14, 13), 'coach'), meeting_link_status: 'pending' }), false, 'Moved by you from Wed', '4:00 PM, Ana, Check-in call, Moved by you from Wed, 60 min, no call link yet'],
    ['by the client, from more than six days away, next', one('a', at(14, 16), 60, FROM(at(7, 9), 'client')), true, 'Moved by Ana from Wed, Oct 7', 'Up next, Check-in call with Ana, 4:00 PM, Moved by Ana from Wed, Oct 7, 60 min, call link ready'],
    ['next, in 19 minutes', one('a', at(14, 10), 30, FROM(at(16, 9), 'coach')), true, 'Moved by you from Fri', 'Up next, Check-in call with Ana, 10:00 AM, Moved by you from Fri, in 19 minutes, call link ready'],
    ['under way', one('a', at(14, 9, 30), 60, FROM(at(13, 9), 'coach')), false, 'Moved by you from Tue', '9:30 AM, Ana, Check-in call, Moved by you from Tue, Until 10:30, call link ready'],
    ['over: that is no news any more', one('a', at(14, 9), 30, FROM(at(13, 9), 'coach')), false, null, '9:00 AM, Ana, Check-in call, Ended 9:30'],
    ['a request to move, which says so itself', one('a', at(14, 15), 30, { status: 'requested', ...FROM(at(13, 9), 'client') }), false, null, '3:00 PM, Ana asks to move a check-in call here'],
  ])('moved %s', (_name, s, next, line, label) => {
    const [p] = place([s], NOW);
    const w = todayWords(p, 'Ana', next, NOW);
    expect([plain(w.moved), w.label]).toEqual([line, label]);
  });

  it('minutes are whole and rounded up: never "In 0 min"', () => {
    const s = one('a', at(14, 10), 30);
    expect(words(s, true, new Date(2026, 9, 14, 9, 59, 40))[1]).toBe('In 1 min \u00B7 call link ready');
    expect(words(s, true, new Date(2026, 9, 14, 9, 0, 30))[1]).toBe('30 min \u00B7 call link ready');
    expect(words(s, true, new Date(2026, 9, 14, 9, 1, 0))[1]).toBe('In 59 min \u00B7 call link ready');
  });
});

describe('a row of another day has a second line only when there is something to know', () => {
  const moved = (from: Date, by: 'coach' | 'client') => ({ client_name: 'Ruth Hall', moved_from_start_at: from.toISOString(), moved_by_role: by });
  it.each<[string, CoachingSession, string, string | null, string]>([
    ['nothing', one('a', at(15, 11), 30), 'Ana \u00B7 Check-in call', null, 'Thu 15, 11:00 AM, Ana, Check-in call'],
    ['no link', one('a', at(15, 11), 30, { meeting_link_status: 'pending' }), 'Ana \u00B7 Check-in call', 'No call link yet', 'Thu 15, 11:00 AM, Ana, Check-in call, no call link yet'],
    ['moved by the coach', one('a', at(16, 13), 30, moved(at(15, 9), 'coach')), 'Ruth \u00B7 Check-in call', 'Moved by you from Thu', 'Fri 16, 1:00 PM, Ruth, Check-in call, Moved by you from Thu'],
    ['moved by the client, no link', one('a', at(16, 13), 30, { ...moved(at(20, 9), 'client'), meeting_link_status: 'pending' }), 'Ruth \u00B7 Check-in call',
      'Moved by Ruth from Tue \u00B7 no call link yet', 'Fri 16, 1:00 PM, Ruth, Check-in call, Moved by Ruth from Tue, no call link yet'],
    ['moved from more than six days away', one('a', at(16, 13), 30, moved(at(7, 9), 'client')), 'Ruth \u00B7 Check-in call', 'Moved by Ruth from Wed, Oct 7',
      'Fri 16, 1:00 PM, Ruth, Check-in call, Moved by Ruth from Wed, Oct 7'],
    ['a request to move', one('a', at(16, 15), 30, { status: 'requested', client_name: 'Elena Cruz', session_type: { name: 'Form review' } as CoachingSession['session_type'], ...{ moved_from_start_at: at(15, 14).toISOString(), moved_by_role: 'client' } }),
      'Elena asks to move a form review here', null, 'Fri 16, 3:00 PM, Elena asks to move a form review here'],
    ['done', one('a', at(13, 11), 30, { status: 'completed' }), 'Ana \u00B7 Check-in call', null, 'Tue 13, 11:00 AM, Ana, Check-in call, Done'],
  ])('%s', (_name, s, title, line, label) => expect(rest(s)).toEqual([title, line, label]));
});

describe('names', () => {
  it('the first name; the last letter comes with it when two clients share it, not for two sessions of one client; no name or an address is "Your client"', () => {
    const list = place([
      one('a', at(14, 9), 30, { client_name: 'Ana Reyes', client_id: 'c1' }), one('b', at(14, 10), 30, { client_name: 'Ana Lima', client_id: 'c2' }),
      one('c', at(14, 11), 30, { client_name: 'Omar Said', client_id: 'c3' }), one('d', at(14, 12), 30, { client_name: 'Omar Said', client_id: 'c3' }),
      one('e', at(14, 13), 30, { client_name: null, client_id: null }), one('f', at(14, 14), 30, { client_name: 'nina@example.com' }),
    ], NOW);
    expect(list.map((p) => namesOf(list)(p.s))).toEqual(['Ana R.', 'Ana L.', 'Omar', 'Omar', 'Your client', 'Your client']);
  });
  it('the kind is the name of the appointment type, else the title; a name that is no plain words stands as the coach wrote it', () => {
    expect(words(one('a', at(14, 9), 30, { session_type: null }))[0]).toBe('Ana \u00B7 Quick Q/A Call');
    expect(rest(one('a', at(15, 9), 30, { status: 'requested', session_type: null }))[0]).toBe('Ana asks for Quick Q/A Call');
    expect(rest(one('a', at(15, 9), 30, { status: 'requested', session_type: { name: 'Intro call' } as CoachingSession['session_type'] }))[0]).toBe('Ana asks for an intro call');
  });
});

describe('the waiting card', () => {
  const asks = (n: number) => Array.from({ length: n }, (_, i) => one(`r${i}`, at(20, 9 + (i % 8)), 30, {
    status: 'requested', client_id: `c${i}`, client_name: i === 1 ? 'Nina Ortiz' : `Client${i} Name`, request_expires_at: at(i === 1 ? 14 : 15, i === 1 ? 14 : 9, i === 1 ? 30 : 0).toISOString(),
  }));
  const say = (n: number, more = false) => { const list = place(asks(n), NOW); return waitingWords(list, more, namesOf(list), NOW).map(plain); };
  it('one, three, and fifty with another page', () => {
    expect(say(1)).toEqual(['1 request waiting.', 'Client0\u2019s closes Thu at 9:00 AM.']);
    expect(say(3)).toEqual(['3 requests waiting.', 'Nina\u2019s closes at 2:30 PM.']);
    expect(say(50, true)).toEqual(['50+ requests waiting.', null]);
  });
});

it('the time of a saved week has its day when that is not today', () => {
  expect([clockOn(at(14, 9, 12), NOW), clockOn(at(13, 9, 12), NOW)].map(plain)).toEqual(['9:12 AM', 'Tue, 9:12 AM']);
});
