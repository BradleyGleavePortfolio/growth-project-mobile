/**
 * COACH-DAY-M: one day by the hour as plain functions, without a page: what the drawing 42b holds, where each piece
 * stands, and which words go when there is no room. The numbers are those of the order's points.
 */
import { NOW, asks, jan, lies, one, weekOf } from '../../../../testSupport/coachDay';
import type { CalendarStretch, CoachingSession } from '../../../../api/schedulingApi';
import { blockWords, dayOf, fitWords, layDay, sideBySide, wide, type DayFacts, type Piece } from '../calendarDay';
import { place } from '../calendarWeek';

const OPEN = 'outside 0:00 9:00, open 9:00 17:00, outside 17:00 24:00';
const day = (sessions: CoachingSession[], stretches: CalendarStretch[], on = '13', now = NOW, more: { timezone?: string; full_days?: { date: string; taken: number; max: number }[]; cancelled?: string; week?: string } = {}) =>
  dayOf({ sessions, stretches, timezone: more.timezone ?? 'UTC', full_days: more.full_days ?? [], ...(more.week ? { from: jan(more.week).toISOString(), to: jan(`${+more.week + 7}`).toISOString() } : {}) }, place(sessions, now), jan(on), now, more.cancelled);
const drawn = (on: string, now = NOW) => { const w = weekOf(jan(+on < 18 ? '11' : '18')); return day(w.sessions, w.stretches, on, now, { full_days: w.full_days }); };
const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const facts = (d: DayFacts) => d.facts.join(', ').replace(/\u00A0/g, ' ');
const ground = (d: DayFacts) => d.pieces.filter((p) => p.kind !== 'outside').map((p: Piece) => `${p.kind} ${hm(p.from)} ${hm(p.to)}`);
const grid = (d: DayFacts) => d.hours?.map(hm).join(' to ') ?? null;
const words = (d: DayFacts, room = 342, scale = 1) => layDay(d, room, scale).fields.map((f) => f.words.join(' | ').replace(/\u00A0/g, ' '));
const blocks = (list: string[]) => list.map((b) => { const [from, to] = b.split(' ').map(Number); return { p: null as never, from, to }; });

describe('what a day holds', () => {
  it('2, 6: the three days of the drawing: the facts, the first and the last hour, what is open from now on', () => {
    const [p1, p2, p3] = [drawn('13'), drawn('14'), drawn('20')];
    expect([p1, p2, p3].map(facts)).toEqual(['3 sessions, 1 request, 2 h 45 min open', 'Full, 6 sessions', '4 sessions, 1 request, 1 h 45 min open']);
    expect([p1, p2, p3].map(grid)).toEqual(['9:00 to 17:00', '8:00 to 17:00', '9:00 to 17:00']);
    expect(ground(p1)).toEqual(['break 9:30 10:00', 'break 10:45 11:00', 'open 11:00 12:00', 'break 14:00 14:15', 'open 14:15 15:15', 'break 15:15 15:30', 'break 16:00 16:15', 'open 16:15 17:00']);
    expect(ground(p3)).toContain('off 11:15 12:00');
    // 7: a break of a quarter has no room for its word, half an hour has; now stands in the first break.
    expect(words(p1)).toEqual(['Open | 11:00 AM to 12:00 PM', 'Outside your hours', 'Open | 2:15 PM to 3:15 PM', 'Open | 4:15 PM to 5:00 PM']);
    expect(words(p2)).toEqual(['Break', 'Outside your hours', 'Break']);
    expect(words(p3)).toEqual(['Break', 'Time off \u00B7 Dentist', 'Outside your hours', 'Open | 3:15 PM to 5:00 PM']);
  });

  it.each([
    ['7:15', '7 h 30 min open', null, null, '9:00 AM'], ['9:00', '7 h 30 min open', 540, 540, '9:00 AM'], ['11:15', '5 h 15 min open', 675, 675, '11:15 AM'],
    ['12:20', '4 h 30 min open', 740, 740, '12:30 PM'], ['16:15', '45 min open', 975, 975, '4:15 PM'], ['16:59', '1 min open', 1019, 1019, null], ['17:40', 'No sessions', null, 1020, null],
  ])('2, 7, 9, 10: at %s: %s, the line of now, where the page opens, the start of the first open piece', (at, open, line, opens, first) => {
    const d = day([], lies(13, 'outside 0:00 9:00, open 9:00 12:00, break 12:00 12:30, open 12:30 17:00, outside 17:00 24:00'), '13', jan(`13 ${at}`));
    expect(facts(d)).toContain(open);
    expect([grid(d), d.now, d.opens]).toEqual(['9:00 to 17:00', line, opens]);
    expect(words(d)[0]?.split(' | ')[1]?.split(' to ')[0] ?? null).toBe(first);
  });

  it('2: only what is not zero; a request is no session; the one that was just cancelled is not counted', () => {
    const [ana, nina] = [one('Ana', 'Call', '14 9:00', '14 10:00'), one('Nina', 'Call', '14 10:00', '14 11:00', asks('14 8:00'))];
    expect(facts(day([], lies(14, OPEN), '14'))).toBe('No sessions, 8 h open');
    expect(facts(day([nina], lies(14, 'outside 0:00 24:00'), '14'))).toBe('1 request');
    expect(facts(day([ana, nina], [], '14', NOW, { cancelled: 'ana' }))).toBe('1 request');
    expect(facts(day([], lies(17, 'outside 0:00 24:00'), '17'))).toBe('No sessions');
    expect(facts(day([], [], '12', NOW, { full_days: [{ date: '2027-01-12', taken: 1, max: 1 }] }))).toBe('No sessions'); // over: full for nobody
  });

  it('6: hours in two parts are one grid; short time off counts, long time off and what is outside do not; it begins and ends at whole hours', () => {
    expect(grid(day([], lies(14, 'outside 0:00 7:30, open 7:30 11:00, outside 11:00 15:00, open 15:00 19:15, outside 19:15 24:00'), '14'))).toBe('7:00 to 20:00');
    expect(grid(day([], lies(14, 'outside 0:00 9:00, open 9:00 15:00, off 15:00 22:00=Trip, outside 22:00 24:00'), '14'))).toBe('9:00 to 22:00');
    const late = day([], lies(14, 'outside 0:00 9:00, open 9:00 13:00, off 13:00 23:00=Trip, outside 23:00 24:00'), '14');
    expect([grid(late), words(late, 342)]).toEqual(['9:00 to 13:00', ['Open | 9:00 AM to 1:00 PM']]);
    // A day whose hours lie in it whole still says so.
    expect(grid(day([], lies(14, 'outside 0:00 8:00, off 8:00 18:00=Course, outside 18:00 24:00'), '14'))).toBe('8:00 to 18:00');
  });

  it('6: a session over midnight stands on the day it began, up to midnight, and first on today while it is under way', () => {
    const night = one('Ana', 'Call', '13 23:30', '14 0:30');
    const at = (on: string, now: string) => day([night], [], on, jan(now)).blocks.map((b) => [hm(b.from), hm(b.to)]);
    expect([at('13', '13 9:00'), at('14', '13 9:00'), at('14', '14 0:10'), at('14', '14 0:31')]).toEqual([[['23:30', '24:00']], [], [['0:00', '0:30']], []]);
  });

  it.each([['Family', 'Family'], [null, null], [' ', null]])('12: a whole day off (note %p) is no field and no hours; with a session in it the hours are the session\u2019s', (note, said) => {
    const off = (line: string, on: number) => lies(on, line).map((s) => ({ ...s, note }));
    const free = day([], off('off 0:00 24:00', 14), '14');
    expect([facts(free), free.off?.note, grid(free), free.pieces]).toEqual(['Day off', said, null, []]);
    const held = day([one('Ana', 'Call', '14 10:00', '14 11:00')], off('off 0:00 10:00, off 11:00 24:00', 14), '14');
    expect([facts(held), held.off?.note, grid(held), held.pieces]).toEqual(['Day off, 1 session', said, '10:00 to 11:00', []]);
    const three = [{ ...lies(14, 'off 0:00 1:00')[0], end_at: jan('17').toISOString(), note }];
    expect(['13', '14', '15', '16', '17'].map((on) => !!day([], three, on).off)).toEqual([false, true, true, true, false]);
    // 22 hours are not the day, and two halves with two notes are not one.
    expect(day([], off('off 1:00 23:00', 14), '14').off).toBeNull();
    expect(day([], lies(14, 'off 0:00 12:00=Trip, off 12:00 24:00=Course'), '14').off).toBeNull();
  });

  // The server joins time off that touches: all of Thursday and Friday until `to` are one stretch.
  const since = (to: string, rest: string) => [{ kind: 'time_off', start_at: jan('14').toISOString(), end_at: jan(`15 ${to}`).toISOString(), note: 'Trip' }, ...lies(15, rest)];
  it('12: a morning off after a whole day off is seen: the grid begins an hour before the open hours, with the note; at 9 AM of that day too', () => {
    const rest = 'open 13:00 17:00, outside 17:00 24:00';
    const said = (d: DayFacts) => [facts(d), d.off, grid(d), words(d), d.now, d.opens];
    const friday = ['No sessions, 4 h open', null, '12:00 to 17:00', ['Time off \u00B7 Trip', 'Open | 1:00 PM to 5:00 PM'], null, null];
    expect(said(day([], since('13:00', rest), '15'))).toEqual(friday);
    expect(said(day([], since('13:00', rest), '15', jan('15 9:00')))).toEqual(friday);
    expect(said(day([], [...lies(15, 'off 0:00 13:00=Trip'), ...lies(15, rest)], '15'))).toEqual(friday); // the same without the day before
    // At least half an hour of it, so that its words have room; never from before midnight.
    expect(grid(day([], since('13:30', 'open 13:30 17:00'), '15'))).toBe('13:00 to 17:00');
    expect(grid(day([], since('13:15', 'open 13:15 17:00'), '15'))).toBe('12:00 to 17:00');
    expect(grid(day([], since('0:15', 'open 0:15 9:00'), '15'))).toBe('0:00 to 9:00');
    // Where hours that are not kept lie between, the day begins with its hours, as before.
    expect(grid(day([], since('8:00', 'outside 8:00 9:00, open 9:00 17:00'), '15'))).toBe('9:00 to 17:00');
  });

  it('12: a day off that runs on until 1 PM of the next day does not take its booked afternoon with it', () => {
    const d = day([one('Ana', 'Course', '15 13:00', '15 17:00')], since('13:00', 'outside 17:00 24:00'), '15');
    expect([facts(d), d.off, words(d)[0]]).toEqual(['1 session', null, 'Time off \u00B7 Trip']);
  });

  it.each([['open', false], ['break', false], ['held', false], ['outside', true]])('12: a day of the phone with a piece "%s" beside the coach\u2019s whole day off: off is %p', (kind, off) => {
    // The hours are kept in Los Angeles, eight hours behind: the 14th there begins at 8 AM here.
    const list = [...lies(14, `${kind} 0:00 1:00, outside 1:00 8:00`), { ...lies(14, 'off 8:00 24:00')[0], end_at: jan('15 8:00').toISOString() }];
    expect(!!day([], list, '14', NOW, { timezone: 'America/Los_Angeles' }).off).toBe(off);
    expect(!!day([one('Ana', 'Call', '14 10:00', '14 11:00')], list, '14', NOW, { timezone: 'America/Los_Angeles' }).off).toBe(off);
  });

  it('12: at the first and the last moment of the week\u2019s answer a whole day off goes on past it; half a day off there does not', () => {
    const at = (on: string, line: string, timezone: string, week?: string, booked: CoachingSession[] = []) => !!day(booked, lies(+on, line), on, jan('10 9:00'), { timezone, week }).off;
    // Monday in Tokyo ends at 3 PM here, Sunday in Los Angeles begins at 8 AM: the answer holds the rest of each alone.
    expect([at('11', 'off 0:00 15:00', 'Asia/Tokyo', '11'), at('17', 'off 8:00 24:00', 'America/Los_Angeles', '11')]).toEqual([true, true]);
    expect([at('14', 'off 0:00 15:00', 'Asia/Tokyo', '11'), at('11', 'off 0:00 15:00', 'Asia/Tokyo')]).toEqual([false, false]);
    expect(at('17', 'off 8:00 24:00, open 0:00 1:00', 'America/Los_Angeles', '11')).toBe(false);
    // In one zone: off on Monday until 1 PM and on Sunday from 11 AM, with every other hour booked.
    expect(at('11', 'off 0:00 13:00, outside 17:00 24:00', 'UTC', '11', [one('Ana', 'Course', '11 13:00', '11 17:00')])).toBe(false);
    expect(at('17', 'outside 0:00 8:00, off 11:00 24:00', 'UTC', '11', [one('Ana', 'Course', '17 8:00', '17 11:00')])).toBe(false);
  });

  it('12: full by the coach\u2019s own date at this day\u2019s noon, also a day ahead, and over the maximum; never a day that is over', () => {
    const full_days = [{ date: '2027-01-15', taken: 9, max: 6 }];
    const at = (timezone: string) => ['13', '14', '15', '16'].map((on) => day([], lies(+on, OPEN), on, NOW, { timezone, full_days }).full);
    expect(at('UTC')).toEqual([false, false, true, false]);
    expect(at('Pacific/Kiritimati')).toEqual([false, true, false, false]); // 14 hours ahead: noon of the 14th is the 15th there
    expect(day([], [], '15', jan('16 8:00'), { full_days }).full).toBe(false);
  });

  it('7, 12: a kind that is not known draws nothing; a day that is over has no word; one without a session has no hours', () => {
    const odd = day([], lies(14, 'open 9:00 10:00, dreaming 10:00 20:00'), '14');
    expect([grid(odd), ground(odd)]).toEqual(['9:00 to 10:00', ['open 9:00 10:00']]);
    expect([drawn('11').pieces, grid(drawn('11')), drawn('11').opens]).toEqual([[], '9:00 to 17:00', 540]);
    expect(grid(day([], lies(12, OPEN), '12'))).toBeNull();
    expect(dayOf({ sessions: [], timezone: 'UTC' }, [], jan('14'), NOW)).toMatchObject({ facts: ['No sessions'], hours: null, full: false }); // an answer without the lists
  });
});

describe('where it stands', () => {
  const cols = (list: string[], points = 1) => sideBySide(blocks(list), points).map((b) => `${b.col + 1}/${b.cols} ${b.press}`);
  it('8: blocks stand side by side only where their press areas of 44 would lie on each other', () => {
    expect(cols(['0 15', '15 30'])).toEqual(['1/2 44', '2/2 44']);
    expect(cols(['0 30', '30 60'])).toEqual(['1/2 44', '2/2 44']);
    expect(cols(['0 30', '30 60'], 2)).toEqual(['1/1 30', '1/1 30']); // the grid is twice as high
    expect(cols(['0 45', '45 90', '100 160'])).toEqual(['1/1 45', '1/1 45', '1/1 60']);
    expect(cols(['0 60', '20 60', '62 90'])).toEqual(['1/2 60', '2/2 44', '1/2 44']); // done before its end, another one in the rest of it
    expect(cols(['0 15', '15 30', '30 45', '40 55'])).toEqual(['1/3 40', '2/3 44', '3/3 44', '1/3 44']); // the fourth ends the first one's area
    expect(cols(['0 15', '15 30', '30 45', '45 60'])).toEqual(['1/3 44', '2/3 44', '3/3 44', '1/3 44']);
  });

  it('6, 9: a point a minute times the text up to twice; the hour under the line of now is left out', () => {
    const at = (scale: number, now = NOW) => { const l = layDay(drawn('13', now), 342, scale); return [l.col, l.y(600), l.height, l.hours.filter((h) => !h.word).map((h) => h.y)]; };
    expect(at(1)).toEqual([46, 60, 492, []]);
    expect(at(1, jan('13 9:50'))).toEqual([46, 60, 492, [60]]);
    expect(at(1.3)).toEqual([58, 78, 636, []]);
    expect([at(2), at(3)]).toEqual([[58, 120, 972, []], [58, 120, 972, []]]);
    expect(layDay(drawn('13'), 342, 0.8).k).toBe(1);
    expect(layDay(drawn('13'), 342, 1).hours.map((h) => h.word?.replace('\u00A0', ' '))).toEqual(['9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM', '5 PM']);
  });

  it('6, 7: a line goes on through an open field, not through its words; what follows a short block begins under it', () => {
    const lines = (list: CoachingSession[]) => layDay(day(list, lies(14, 'open 9:45 13:00'), '14'), 342, 1);
    expect(lines([]).hours.map((h) => h.line)).toEqual(['plain', null, 'soft', 'soft', 'plain']);
    const l = lines([one('Ana', 'Call', '14 9:30', '14 9:45')]);
    expect(l.hours.map((h) => h.line)).toEqual(['plain', 'plain', 'soft', 'soft', 'plain']);
    expect([l.fields[0].top, l.fields[0].height]).toEqual([60, 180]);
    // After a cancel the same time is open: the quiet block lies on it, and no word stands where the block is.
    const lying = day([one('Ana', 'Call', '14 9:10', '14 10:10')], lies(14, 'open 9:00 13:00'), '14');
    expect(words(lying)).toEqual(['']);
  });

  it.each([1, 1.3, 2])('6, 7: no line of an hour runs through words, whatever the field is; it goes on where the words end (text at %d)', (scale) => {
    // A call that ends at 10:45 with half an hour kept free, "Outside your hours" from 12:45, time off from 2:45 PM.
    const d = day([one('Maya', 'Form review', '14 10:00', '14 10:45')], lies(14, 'open 9:00 10:00, break 10:45 11:15, open 11:15 12:45, outside 12:45 14:45, off 14:45 17:00=Dentist'), '14');
    const l = layDay(d, 342, scale);
    expect(l.fields.filter((f) => f.p.kind !== 'open').map((f) => f.words[0].replace(/\u00A0/g, ' '))).toEqual(['Break', 'Outside your hours', 'Time off \u00B7 Dentist']);
    expect(l.hours.map((h) => [h.word?.replace('\u00A0', ' '), h.line])).toEqual([
      ['9 AM', 'plain'], ['10 AM', 'plain'], ['11 AM', null], ['12 PM', 'soft'], ['1 PM', null], ['2 PM', 'plain'], ['3 PM', null], ['4 PM', 'plain'], ['5 PM', 'plain']]);
    // Under the line of now the words of time off begin later: the hour above them keeps its line.
    const late = layDay(day([], lies(13, 'open 9:00 9:45, off 9:45 13:00=Dentist, open 13:00 17:00'), '13', jan('13 10:50')), 342, scale);
    expect(late.hours.slice(0, 4).map((h) => h.line)).toEqual(['plain', 'plain', null, 'plain']);
  });

  it('7: the range goes under "Open", then away; a long note goes and "Time off" stays', () => {
    const d = day([], lies(14, 'open 9:00 10:00, off 10:00 10:30=Doctor and then the school play of my son, open 10:30 11:00'), '14');
    expect(words(d, 342)).toEqual(['Open | 9:00 AM to 10:00 AM', 'Time off', 'Open | 10:30 AM to 11:00 AM']);
    expect(words(d, 272, 1.3)).toEqual(['Open | 9:00 AM to 10:00 AM', 'Time off', 'Open']);
    expect(words(d, 272, 2)).toEqual(['Open', 'Time off', 'Open']);
    expect(layDay(d, 272, 1.3).fields[0].under).toBe(true);
  });
});

describe('8: the words of a block', () => {
  const said = (s: CoachingSession, next = false, now = NOW, cancelled = false) => blockWords(place([s], now)[0], s.client_name!, next, now, cancelled);
  const shown = (s: CoachingSession, room: number, tall: number, k = 1, next = false, side = false, action = 0) => {
    const w = said(s, next);
    const f = fitWords(w, room, tall, k, side, action);
    return [f.title, f.right ? (action ? 'Mark done' : w.right) : null, f.line].map((t) => t?.replace(/\u00A0/g, ' ') ?? null);
  };
  const jordan = one('Jordan', 'Strength session', '13 13:00', '13 14:00');
  const maya = one('Maya', 'Form review', '13 10:00', '13 10:45', { video_url: 'https://meet.example.com/a', meeting_link_status: 'ready' });
  const tara = one('Tara', 'Strength session', '20 14:00', '20 15:00', asks('14 16:00'));
  it('two lines: the start and the link, the minutes only for the next one within the hour, a request until when', () => {
    expect(shown(jordan, 293, 60)).toEqual(['Jordan \u00B7 Strength session', null, '1:00 PM \u00B7 no call link yet']);
    expect(shown(jordan, 293, 60, 1, true)[2]).toBe('1:00 PM \u00B7 no call link yet'); // next, but in three hours
    expect(shown(maya, 293, 45, 1, true)).toEqual(['Maya \u00B7 Form review', null, 'In 19 min \u00B7 call link ready']);
    expect(shown(tara, 293, 60)).toEqual(['Tara asks for a strength session', null, 'Answer by Thu, 4:00 PM']);
    expect(said(jordan, false, jan('13 13:20')).line).toEqual(['Until 2:00', 'no call link yet']);
    expect(said(jordan).label).toBe('1:00 PM, Jordan, Strength session, 60 min, no call link yet'); // a screen reader hears everything
  });

  it('one line: the name, the kind and the one thing to do or to know', () => {
    const ana = (over = {}) => one('Ana', 'Check-in call', '13 9:00', '13 9:30', over);
    expect(shown(ana(), 293, 30, 1, false, false, 73)).toEqual(['Ana \u00B7 Check-in call', 'Mark done', null]);
    expect(shown(ana({ status: 'completed' }), 293, 30)).toEqual(['Ana \u00B7 Check-in call', 'Done', null]);
    expect(shown(ana({ status: 'no_show' }), 293, 45)[2]).toBe('Missed');
    expect(shown(one('Nina', 'Check-in call', '13 15:30', '13 16:00', asks('13 14:30')), 293, 30)).toEqual(['Nina asks', 'Answer by 2:30 PM', null]);
    expect(shown({ ...jordan, title: 'Call', session_type: null }, 293, 30)).toEqual(['Jordan \u00B7 Call', 'No call link yet', null]);
    expect(shown(maya, 293, 30)).toEqual(['Maya \u00B7 Form review', '10:00 AM', null]);
    expect(shown(maya, 293, 30, 1, true)[1]).toBe('In 19 min');
    expect(said(jordan, false, NOW, true)).toMatchObject({ line: ['1:00\u00A0PM'], label: '1:00 PM, Jordan \u00B7 Strength session'.replace(' \u00B7 ', ', ') });
  });

  it('a moved one says so between its start and its link, on as many lines as the block has room for; the link goes first, then the start, at whose hour it stands', () => {
    const from = (at: string, by: 'coach' | 'client' = 'coach') => ({ moved_from_start_at: jan(at).toISOString(), moved_by_role: by });
    const moved = { ...jordan, ...from('15 13:00') };
    expect(shown(moved, 293, 60)).toEqual(['Jordan \u00B7 Strength session', null, '1:00 PM \u00B7 moved by you from Fri\nno call link yet']);
    expect(shown(moved, 293, 45)[2]).toBe('1:00 PM \u00B7 moved by you from Fri');
    expect(shown(moved, 266, 78, 1.3)[2]).toBe('1:00 PM\nmoved by you from Fri'); // 375 wide, text at 130 percent
    expect(shown(moved, 266, 58.5, 1.3)[2]).toBe('Moved by you from Fri');
    expect(shown(moved, 144, 60, 1, false, true)).toEqual(['Jordan \u00B7 1:00', null, 'Moved by you from Fri']);
    expect(shown({ ...maya, ...from('15 9:00', 'client') }, 293, 45, 1, true)[2]).toBe('In 19 min \u00B7 moved by Maya from Fri');
    for (const room of [211, 266]) expect(shown({ ...maya, ...from('15 9:00') }, room, 58.5, 1.3, true)[2]).toBe('In 19 min'); // of the next one the minutes stay, though the move alone has room at 266
    // On one line: at the right, where it has room; else what stands there otherwise.
    const right = (s: CoachingSession, room: number, k = 1, next = false) => fitWords(said(s, next), room, 30 * k, k, false).word?.replace(/\u00A0/g, ' ');
    expect([right(moved, 293), right(moved, 266, 1.3), right(jordan, 293), right({ ...maya, ...from('15 9:00') }, 293, 1, true)]).toEqual(['Moved by you from Fri', 'No call link yet', 'No call link yet', 'In 19 min']);
    expect(said(moved).label).toBe('1:00 PM, Jordan, Strength session, Moved by you from Fri, 60 min, no call link yet');
    expect(said(moved, false, NOW, true)).toMatchObject({ line: ['1:00\u00A0PM'], moved: null, label: '1:00 PM, Jordan, Strength session' }); // it has gone
  });

  it('what has no room goes in its order: after the dot, the kind, the word at the right; beside another one the name and the start', () => {
    expect(shown(maya, 211, 58.5, 1.3, true)).toEqual(['Maya \u00B7 Form review', null, 'In 19 min']); // the drawing at 320 and 130 percent
    expect(shown(jordan, 211, 78, 1.3)).toEqual(['Jordan', null, '1:00 PM']);
    expect(shown(one('Ana', 'Check-in call', '13 9:00', '13 9:30'), 211, 39, 1.3, false, false, 95)).toEqual(['Ana', 'Mark done', null]);
    expect(shown({ ...jordan, client_name: 'Maximiliana-Alexandrina-Wilhelmina-Konst' }, 293, 30)).toEqual(['Maximiliana-Alexandrina-Wilhelmina-Konst', null, null]);
    expect(shown(tara, 211, 120, 2)).toEqual(['Tara asks', null, 'Answer by Thu, 4:00 PM']); // the line turns: there is room under it
    // Where "asks" has no room the name stands alone, on two lines and on one; the outline and the screen reader still say that it is a request.
    const chris = { ...tara, client_name: 'Christopher' };
    expect([shown(chris, 293, 120, 2), shown(chris, 266, 120, 2), shown(chris, 211, 120, 2)].map(([title]) => title)).toEqual(['Christopher asks', 'Christopher', 'Christopher']);
    expect([shown(chris, 281, 60, 2)[0], shown(chris, 211, 60, 2)[0], said(chris).label]).toEqual(['Christopher asks', 'Christopher', '2:00 PM, Christopher asks for a strength session, Answer by Thu, 4:00 PM']);
    const kim = one('Kim', 'Check-in call', '20 10:30', '20 10:45');
    expect([shown(kim, 144, 30, 1, false, true)[0], shown(kim, 67, 30, 1.3, false, true)[0]]).toEqual(['Kim \u00B7 10:30', 'Kim']);
    expect(shown(jordan, 144, 60, 1, false, true)).toEqual(['Jordan \u00B7 1:00', null, 'No call link yet']);
    expect(wide('Zo\u00EB', 10)).toBeGreaterThan(20); // a letter it does not know takes more room, never less
  });
});
