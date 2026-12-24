/** LO round 2 attack, never merged: random weeks through the server's own function, read by the phone's page of a day. */
import type { CoachCalendar, CoachingSession } from '../api/schedulingApi';
import { dayOf, layDay, wide } from '../screens/coach/calendar/calendarDay';
import * as old from '../screens/coach/calendar/zzOldDay';
import { place } from '../screens/coach/calendar/calendarWeek';
import { calendarDateInZone } from '../calendar/calendarTime';
import { computeCalendar, intervalBookability, type AvailabilityOverride, type AvailabilityWindow } from './zzSlots';

const MIN = 60_000;
export function random(seed: number) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const plus = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface Made { answer: CoachCalendar; input: Parameters<typeof computeCalendar>[0]; whole: Set<string>; blocked: Map<string, number>; monday: Date; story: string }
/** One week of a coach in `zone`; overrides of whole days, mornings, afternoons and pieces; sessions booked on hours of any day. */
export function make(seed: number, zone: string, mondayAt: [number, number, number]): Made {
  const r = random(seed); const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)];
  const monday = new Date(...mondayAt); const to = new Date(mondayAt[0], mondayAt[1], mondayAt[2] + 7);
  const lunch = r() < 0.4;
  const [begin, end] = pick([[540, 1020], [540, 1020], [480, 960], [360, 720], [600, 1200]] as const);
  const windows: AvailabilityWindow[] = [1, 2, 3, 4, 5, ...(r() < 0.3 ? [6] : [])].flatMap((day_of_week) => (lunch
    ? [{ day_of_week, start_minute: begin, end_minute: 720 }, { day_of_week, start_minute: 780, end_minute: Math.max(end, 840) }] : [{ day_of_week, start_minute: begin, end_minute: end }]));
  const base = calendarDateInZone(monday, zone);
  const overrides: AvailabilityOverride[] = []; const whole = new Set<string>(); const blocked = new Map<string, number>();
  const note = pick([null, 'Trip']);
  for (let i = -1; i <= 8; i += 1) {
    const date = plus(base, i); const what = r();
    const mine = r() < 0.85 ? note : 'Dentist';
    if (what < 0.25) { overrides.push({ date, kind: pick(['block', 'holiday'] as const), start_minute: null, end_minute: null, note: mine }); if (r() < 0.12) overrides.push({ date, kind: 'extra', start_minute: 600, end_minute: 720 }); else whole.add(date); }
    else if (what < 0.45) { const until = pick([480, 540, 600, 720, 780, 810, 795, 900]); overrides.push({ date, kind: 'block', start_minute: 0, end_minute: until, note: mine }); blocked.set(date, until); }
    else if (what < 0.55) { const from = pick([540, 720, 780, 900]); overrides.push({ date, kind: 'block', start_minute: from, end_minute: 1440, note: mine }); blocked.set(date, 1440 - from); }
    else if (what < 0.65) { const from = pick([540, 660, 765, 885]); overrides.push({ date, kind: 'block', start_minute: from, end_minute: from + pick([30, 60, 120]), note: mine }); }
  }
  const bookings: { start_at: Date; end_at: Date }[] = [];
  const n = Math.floor(r() * 9);
  for (let i = 0; i < n; i += 1) {
    const at = +monday + Math.floor(r() * 7) * 86_400_000 + pick([8, 9, 10, 11, 13, 14, 16]) * 60 * MIN + pick([0, 0, 15, 30]) * MIN;
    const one = { start_at: new Date(at), end_at: new Date(at + pick([15, 30, 45, 45, 60]) * MIN) };
    if (!bookings.some((b) => b.start_at < one.end_at && b.end_at > one.start_at)) bookings.push(one);
  }
  const buffer = pick([0, 0, 15, 30]);
  const input = { from: monday, to, coachTimezone: zone, windows, overrides, bookings, bufferBeforeMinutes: 0, bufferAfterMinutes: buffer, dailyMax: r() < 0.2 ? 2 : null, shown: bookings, kinds: [{ id: 'k', duration_minutes: pick([15, 30, 45]) }] };
  const names = ['Ana', 'Maya', 'Christopher', 'Jordan', 'Wilhelmina', 'Gus', 'Ivy', 'Leo', 'Kim'];
  const sessions = bookings.map((b, i) => ({ id: `s${i}`, client_id: `c${i}`, coach_id: 'coach-1', status: 'scheduled', title: 'Check-in call', session_type: { name: 'Check-in call' }, client_name: names[i],
    start_at: b.start_at.toISOString(), end_at: b.end_at.toISOString(), video_url: null, meeting_link_status: 'pending' }) as unknown as CoachingSession).sort((a, b) => (a.start_at < b.start_at ? -1 : 1));
  const answer = { from: monday.toISOString(), to: to.toISOString(), timezone: zone, generated_at: monday.toISOString(), min_notice_minutes: 5, booking_window_days: 120, sessions, ...computeCalendar(input) } as CoachCalendar;
  return { answer, input, whole, blocked, monday, story: `seed ${seed} coach ${zone} week ${mondayAt.join('-')}` };
}

const ZONES = ['America/Los_Angeles', 'UTC', 'Asia/Kolkata', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Australia/Sydney', 'America/New_York'];
const WEEKS: [number, number, number][] = [[2027, 0, 11], [2027, 2, 8], [2027, 10, 1], [2027, 2, 29]];
const show = (list: string[]) => [list.length, list.slice(0, 6)];

export function attack(zone: string, weeks = 25) {
  describe(`the server's function, a phone in ${zone}`, () => {
    const bad: Record<string, string[]> = { bookable: [], openPiece: [], lostName: [], lostNameElsewhere: [], calledFalse: [], morningUnseen: [], placeMoved: [], wordLine: [], lineMissing: [] };
    const seen = { days: 0, off: 0, wholeSame: 0, wholeElse: 0, mornings: 0, hiddenOffNow: 0, hiddenOffOld: 0, lines: 0, words: 0, asked: 0, renamed: 0 };
    const hidden: string[] = [];
    beforeAll(() => {
      for (const coach of [zone, ...ZONES.filter((z) => z !== zone)]) for (const week of WEEKS) for (let n = 0; n < (coach === zone ? 4 : 1) * weeks; n += 1) {
        const w = make(n * 7919 + week[1] * 31 + coach.length, coach, week);
        for (let i = 0; i < 7; i += 1) {
          const day = new Date(week[0], week[1], week[2] + i); const next = new Date(week[0], week[1], week[2] + i + 1);
          const now = n % 3 ? new Date(+w.monday - 86_400_000) : new Date(+day + (6 + ((n * 7 + i * 5) % 14)) * 60 * MIN + ((n * 13) % 60) * MIN);
          const rows = place(w.answer.sessions, now);
          const d = dayOf(w.answer, rows, day, now); const was = old.dayOf(w.answer, rows, day, now);
          const story = `${w.story} day ${day.toDateString()} off ${JSON.stringify(d.off)} facts ${d.facts.join(', ')} hours ${d.hours}`;
          seen.days += 1; if (d.off) seen.off += 1;
          // 1. What a client could book, asked of the server's booking check itself.
          let bookable = false;
          if (d.off || d.facts.includes('Day off')) for (let t = +day; t < +next && !bookable; t += 30 * MIN) { const [a, b] = [new Date(t), new Date(t + w.input.kinds[0].duration_minutes * MIN)]; bookable = intervalBookability({ ...w.input, from: a, to: b }, a, b) === 'open'; seen.asked += 1; }
          const openPiece = w.answer.stretches.some((s) => s.kind === 'open' && new Date(s.start_at) < next && new Date(s.end_at) > day);
          if (bookable) bad.bookable.push(story);
          if (openPiece && d.off) bad.openPiece.push(story);
          // 2. A whole day off keeps its name.
          const noon = new Date(week[0], week[1], week[2] + i, 12); const date = calendarDateInZone(noon, coach);
          const other = w.answer.stretches.some((s) => ['open', 'break', 'not_bookable'].includes(s.kind) && new Date(s.start_at) < next && new Date(s.end_at) > day);
          if (w.whole.has(date)) {
            if (coach === zone) { seen.wholeSame += 1; if (!d.off) bad.lostName.push(`${story} other ${other} ${JSON.stringify(w.answer.stretches.filter((s) => new Date(s.start_at) < next && new Date(s.end_at) > day))}`); }
            else { seen.wholeElse += 1; if (!d.off && !other) bad.lostNameElsewhere.push(`${story} ${JSON.stringify(w.answer.stretches.filter((s) => new Date(s.start_at) < next && new Date(s.end_at) > day))}`); }
          }
          if (d.off && !w.whole.has(date)) bad.calledFalse.push(story);
          // Whole days off of the coach of which this page shows nothing at all.
          const tells = (x: typeof d) => x.over || !!x.off || !!x.hours && x.pieces.some((p) => p.kind === 'off' && p.to > x.hours![0] && p.from < x.hours![1]);
          if (w.whole.has(date) && !tells(d)) { seen.hiddenOffNow += 1; hidden.push(story); }
          if (w.whole.has(date) && !tells(was)) seen.hiddenOffOld += 1;
          // 3. A morning off that lasts until the day's first thing is seen.
          const first = Math.min(...[...d.blocks, ...d.pieces.filter((p) => p.kind === 'open' || p.kind === 'break')].map((p) => p.from));
          const morning = !d.off && d.pieces.find((p) => p.kind === 'off' && p.to === first && p.to - p.from >= 30);
          if (morning) { seen.mornings += 1; if (!d.hours || morning.to - d.hours[0] < 30) bad.morningUnseen.push(story); }
          // 4. Nothing has moved: the same page as before, but for an hour more at its top.
          for (const [width, scale] of [[320, 1], [375, 1.3], [390, 2]] as const) {
            const [a, b] = [layDay(d, width - 48, scale), layDay(was, width - 48, scale)];
            const shift = was.hours && d.hours ? (was.hours[0] - d.hours[0]) * a.k : 0;
            if (!!d.off !== !!was.off) seen.renamed += 1; else if (!!d.hours !== !!was.hours) bad.placeMoved.push(`grid ${story}`);
            if (d.hours && was.hours && !!d.off === !!was.off) {
              if (shift < 0 || shift > 60 * a.k || d.hours[1] !== was.hours[1]) bad.placeMoved.push(`hours ${story} was ${was.hours}`);
              const spot = (l: typeof a, up: number) => l.blocks.map((x) => [x.p.s.id, Math.round((l.y(x.from) + up) * 100), x.tall, x.press, x.col, x.cols].join(' ')).join('|');
              if (spot(a, 0) !== spot(b, shift)) bad.placeMoved.push(`block ${story} at ${width} ${scale}: ${spot(a, 0)} was ${spot(b, shift)}`);
            }
            // 5. No line through words, measured as the page draws them; and none is missing where no words are near.
            const words = a.fields.flatMap((f) => {
              const plain = f.p.kind === 'break' || f.p.kind === 'outside';
              const from = f.top + f.pad + (plain ? 0 : f.p.kind === 'open' ? 2.5 : 1.5);
              return f.words.length ? [[from, from + (plain ? 16 * a.k : f.under && f.words.length > 1 ? 38 * a.k : 20 * a.k * f.lines), f] as const] : [];
            });
            seen.words += words.length;
            for (const h of a.hours) {
              seen.lines += 1;
              const hit = words.find(([from, to]) => h.y + 1 > from && h.y < to);
              if (h.line && hit) bad.wordLine.push(`${story} at ${width} ${scale}: ${hit[2].words} ${hit[0]} to ${hit[1]} line ${h.y}`);
              if (!h.line && !words.some(([from, to]) => h.y + 1 > from - 7 * a.k && h.y < to + 11 * a.k)) bad.lineMissing.push(`${story} at ${width} ${scale}: ${h.y}`);
            }
          }
        }
      }
      // eslint-disable-next-line no-console
      console.log(`ZZSEEN ${zone} ${JSON.stringify(seen)} HIDDEN ${JSON.stringify(hidden.slice(0, 4))}`);
      expect(wide('Open', 14)).toBeGreaterThan(20);
    }, 900_000);
    it('enough was tried', () => expect([seen.days > 5000, seen.off > 300, seen.wholeSame > 200, seen.wholeElse > 100, seen.mornings > 60, seen.words > 5000]).toEqual([true, true, true, true, true, true]));
    it.each(Object.keys(bad))('nothing under %s', (what) => expect(show(bad[what])).toEqual([0, []]));
  });
}
