/* eslint-disable */
import { computeCalendar, type AvailabilityOverride, type AvailabilityWindow } from './ls2server';
import { dayOf, layDay } from '../screens/coach/calendar/calendarDay';
import * as old from '../screens/coach/calendar/ls2old';
import { dayAt, place } from '../screens/coach/calendar/calendarWeek';

const MIN = 60_000;
const dates = new Map<string, Intl.DateTimeFormat>();
const calendarDateInZone = (d: Date, tz: string) => (dates.get(tz) ?? dates.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })).get(tz)!).format(d);
const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const NOTES = [null, 'Trip', 'Doctor and then the school play of my son'];
const ENDS = [480, 540, 585, 600, 690, 720, 721, 780, 780, 795, 900, 1380, 1410, 1439, 1440];
const WEEKS = [[2027, 0, 11], [2027, 2, 8], [2027, 2, 15], [2027, 2, 22], [2027, 2, 29], [2027, 3, 5], [2027, 8, 27], [2027, 9, 25], [2027, 10, 1], [2027, 10, 8]];
const HOURS: [number, number][][] = [[[540, 1020]], [[540, 720], [780, 1080]], [[360, 720]], [[540, 1440]], [[0, 1440]], [[600, 900]], [[465, 705], [765, 1005]]];

export function attack(zone: string, rounds: number, seed: number) {
  const coaches = [zone, zone, zone, 'America/New_York', 'Asia/Kolkata', 'Europe/London', 'Pacific/Auckland', 'America/Los_Angeles'];
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const count: Record<string, number> = {};
  const seen: Record<string, string[]> = {};
  const hit = (what: string, say: () => string) => { count[what] = (count[what] ?? 0) + 1; if ((seen[what] ??= []).length < 3) seen[what].push(say()); };
  const add = (what: string, n = 1) => { count[what] = (count[what] ?? 0) + n; };
  for (let round = 0; round < rounds; round += 1) {
    const [y, m, d0] = WEEKS[round % WEEKS.length];
    const from = new Date(y, m, d0);
    const to = dayAt(from, 7);
    const tz = pick(coaches);
    const windows: AvailabilityWindow[] = [0, 1, 2, 3, 4, 5, 6].flatMap((day_of_week) => (r() < 0.2 ? [] : pick(HOURS).map(([start_minute, end_minute]) => ({ day_of_week, start_minute, end_minute, session_type_id: null }))));
    const overrides: AvailabilityOverride[] = [];
    const date = (i: number) => ymd(new Date(Date.UTC(y, m, d0 + i)));
    for (let i = -1; i < 9; i += 1) {
      const x = r();
      const kind = pick(['block', 'holiday'] as const);
      if (x < 0.3) {
        // whole days off, then perhaps the next morning, perhaps the evening before; the note the same or another one
        const note = pick(NOTES);
        const n = 1 + Math.floor(r() * 2);
        for (let j = 0; j < n; j += 1) overrides.push({ date: date(i + j), start_minute: null, end_minute: null, kind, note });
        if (r() < 0.6) overrides.push({ date: date(i + n), start_minute: 0, end_minute: pick(ENDS), kind, note: r() < 0.8 ? note : pick(NOTES) });
        if (r() < 0.3) overrides.push({ date: date(i - 1), start_minute: pick([720, 721, 780, 1020]), end_minute: 1440, kind, note: r() < 0.8 ? note : pick(NOTES) });
        if (r() < 0.1) overrides.push({ date: date(i), start_minute: 1080, end_minute: 1200, kind: 'extra' });
        i += n;
      } else if (x < 0.45) {
        const a = pick([0, 0, 540, 675, 720, 721, 780]);
        const b = pick(ENDS.filter((e) => e > a));
        const note = pick(NOTES);
        overrides.push({ date: date(i), start_minute: a, end_minute: b, kind, note });
        if (b < 1440 && r() < 0.5) overrides.push({ date: date(i), start_minute: r() < 0.7 ? b : Math.max(a, b - 30), end_minute: 1440, kind, note: r() < 0.5 ? note : pick(NOTES) });
      }
    }
    const now = r() < 0.85 ? new Date(+from - 24 * 60 * MIN) : new Date(+from + Math.floor(r() * 7 * 1440) * MIN);
    const sessions: any[] = [];
    const many = Math.floor(r() * 14);
    for (let i = 0; i < many; i += 1) {
      const start = +from - 6 * 60 * MIN + Math.floor(r() * (7.4 * 24 * 12)) * 5 * MIN;
      const long = pick([5, 15, 30, 45, 45, 60, 90, 240]);
      if (sessions.some((s) => +new Date(s.start_at) < start + long * MIN && +new Date(s.end_at) > start) && r() < 0.9) continue;
      sessions.push({ id: `s${i}`, client_id: `c${i}`, client_name: pick(['Ana Reyes', 'Christopher Reed', 'Wilhelmina Hart']), status: start > +now ? pick(['scheduled', 'scheduled', 'requested', 'pending_provider']) : pick(['completed', 'no_show', 'scheduled']), title: 'Call', session_type: { name: 'Call' },
        start_at: new Date(start).toISOString(), end_at: new Date(start + long * MIN).toISOString(), request_expires_at: new Date(start).toISOString(), video_url: null });
    }
    const shown = sessions.filter((s) => new Date(s.start_at) < to && new Date(s.end_at) > from);
    const held = (list: any[]) => list.map((s) => ({ start_at: new Date(s.start_at), end_at: new Date(s.end_at) }));
    const input = { coachTimezone: tz, windows, overrides, bookings: held(sessions.filter((s) => s.status !== 'completed')), kinds: [{ id: 'a', duration_minutes: pick([15, 30, 60]) }],
      bufferBeforeMinutes: pick([0, 0, 15]), bufferAfterMinutes: pick([0, 15, 30]), dailyMax: pick([null, null, 2]) };
    const got = computeCalendar({ ...input, from, to, shown: held(shown) } as any);
    // The truth without the cut at the week and without the sessions: what is off by the coach's own entries.
    const wide = computeCalendar({ ...input, bookings: [], from: dayAt(from, -2), to: dayAt(to, 2), shown: [] } as any).stretches.filter((s) => s.kind === 'time_off').map((s) => [+new Date(s.start_at), +new Date(s.end_at), s.note] as const);
    const answer: any = { from: from.toISOString(), to: to.toISOString(), timezone: tz, sessions: shown.sort((a, b) => (a.start_at < b.start_at ? -1 : 1)), stretches: got.stretches, full_days: got.full_days };
    const rows = place(answer.sessions, now);
    const busy = shown.map((s) => [+new Date(s.start_at), +new Date(s.end_at)] as const);
    for (let i = 0; i < 7; i += 1) {
      const day = dayAt(from, i);
      const next = dayAt(day, 1);
      const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
      const d = dayOf(answer, rows, day, now);
      const was = old.dayOf(answer, rows, day, now);
      add('days'); if (tz === zone) add('days in the zone of the hours');
      const say = () => `${tz} ${day.toDateString()} facts=${d.facts.join('|')} hours=${d.hours} was=${was.facts.join('|')} ${was.hours} :: ${got.stretches.filter((s) => new Date(s.start_at) < next && new Date(s.end_at) > day).map((s) => `${s.kind}${s.note ? `(${s.note.slice(0, 6)})` : ''} ${s.start_at.slice(5, 16)}>${s.end_at.slice(5, 16)}`).join('; ')} :: ses ${busy.filter(([a, b]) => a < +next && b > +day).map(([a, b]) => `${new Date(a).toISOString().slice(5, 16)}>${new Date(b).toISOString().slice(5, 16)}`).join('; ')} :: ov ${overrides.map((o) => `${o.date.slice(5)} ${o.start_minute ?? 'all'}-${o.end_minute ?? ''} ${o.kind[0]} ${o.note?.slice(0, 3) ?? '-'}`).join(', ')}`;
      const on = got.stretches.filter((s) => new Date(s.start_at) < next && new Date(s.end_at) > day);
      const works = on.some((s) => ['open', 'break', 'not_bookable'].includes(s.kind));
      const date0 = calendarDateInZone(noon, tz);
      // The coach's own day at this noon, minute by minute in steps of 1.
      const minutes: number[] = [];
      for (let t = +noon - 26 * 60 * MIN; t < +noon + 26 * 60 * MIN; t += 5 * MIN) if (calendarDateInZone(new Date(t), tz) === date0) minutes.push(t);
      const offAt = (t: number) => wide.find(([a, b]) => a <= t && b > t);
      const booked = (t: number) => busy.some(([a, b]) => a <= t && b > t);
      const notes = new Set(minutes.map((t) => offAt(t)?.[2] ?? null));
      const whole = minutes.every((t) => offAt(t)) && notes.size === 1;
      if (d.off) add('called a day off');
      if (whole) add('whole days off by the coach');
      if (d.off && works) hit('BAD called off with something open, a break or held', say);
      if (d.off && d.facts.some((f) => f.includes('open'))) hit('BAD called off and open in one line', say);
      if (d.off) {
        const [a, z] = [minutes[0], minutes[minutes.length - 1] + 5 * MIN];
        const core = minutes.filter((t) => t >= a + 60 * MIN && t < z - 60 * MIN && t >= +from && t < +to);
        const free = core.filter((t) => !offAt(t) && !booked(t));
        if (free.length) hit('BAD called off with a part of the coach\u2019s day neither off nor booked', say);
        if (d.off.note !== (offAt(+noon)?.[2]?.trim() ?? null) && offAt(+noon)) hit('BAD note', say);
        if (!whole) hit('called off, not wholly off by the entries', say);
      }
      const over = [minutes[0], minutes[minutes.length - 1] + 5 * MIN].some((edge) => busy.some(([a, b]) => a < edge && b > edge));
      if (whole && !works && !d.off && over) hit('lost its name: a session lies over the midnight', say);
      else if (whole && !works && !d.off) hit(tz === zone ? 'BAD lost its name (same zone)' : 'BAD lost its name (another zone)', say);
      if (whole && works) hit(tz === zone ? 'whole day off with extra hours, a break or held (same zone)' : 'whole day off, open hours of the next or the last day on this page (another zone)', say);
      if (!d.off && was.off) add(works ? 'no longer off: something open' : 'no longer off: nothing open');
      if (!d.off && was.off && !works && whole) hit('BAD was off before and is whole', say);
      if (d.off && !was.off) add('now called off, not before');
      // What is seen: every open piece in the grid, a morning off that ends with the first thing.
      if (d.hours) {
        for (const p of d.pieces) if (p.kind === 'open' && (p.from < d.hours[0] || p.to > d.hours[1])) hit('BAD open out of the grid', say);
        for (const b of d.blocks) if (b.from < d.hours[0]) hit('BAD block over the grid', say);
        const least = Math.min(...[...d.blocks.map((b) => b.from), ...on.filter((s) => ['open', 'break', 'not_bookable'].includes(s.kind)).map((s) => { const t = new Date(Math.max(+new Date(s.start_at), +day)); return t.getHours() * 60 + t.getMinutes(); })]);
        const morning = !d.off && d.pieces.find((p) => p.kind === 'off' && p.to === least);
        if (morning) { add('morning off before the first thing'); if (Math.min(morning.to, d.hours[1]) - Math.max(morning.from, d.hours[0]) < Math.min(30, morning.to - morning.from)) hit('BAD morning off not seen', say); }
        const evening = !d.off && d.pieces.find((p) => p.kind === 'off' && p.from >= d.hours![1]);
        if (evening) hit('evening off not drawn (named in the body)', say);
      } else if (d.pieces.some((p) => p.kind === 'off')) hit('BAD off but no grid', say);
      if (!d.hours || !was.hours) { if (!!d.hours !== !!was.hours) hit('grid came or went', say); continue; }
      const moved = d.hours[0] !== was.hours[0];
      if (moved) add('grid begins earlier than before');
      if (d.hours[0] > was.hours[0]) add('grid begins later than before');
      if (moved && !on.some((s) => s.kind === 'time_off')) hit('BAD grid moved with no time off', say);
      for (const room of [272, 327, 342]) for (const scale of [1, 1.3, 2, 3.1]) {
        const l = layDay(d, room, scale);
        const o = old.layDay(was, room, scale);
        const shift = (was.hours[0] - d.hours[0]) * l.k;
        const at = (x: ReturnType<typeof layDay>, plus: number) => x.blocks.map((b) => [b.p.s.id, Math.round((x.y(b.from) + plus) * 100), b.tall, b.press, b.col, b.cols].join());
        if (at(l, 0).join(';') !== at(o as any, shift).join(';')) hit('BAD a block moved', say);
        for (const f of l.fields) {
          if (!f.words.length) continue;
          const boxed = f.p.kind === 'open' || f.p.kind === 'off';
          const top = f.top + f.pad + (boxed ? 1.5 : 0) + (f.p.kind === 'open' ? 1 : 0);
          const high = (!boxed ? 16 : f.p.kind === 'off' ? 20 * f.lines : f.under && f.words.length > 1 ? 38 : 20) * l.k;
          add(`words of ${f.p.kind}`);
          if (f.p.kind === 'off' && f.lines > 1) add('words of off on two lines or more');
          for (const h of l.hours) if (h.line && h.y < top + high && h.y + 1 > top) hit(`BAD line through ${f.p.kind} at ${room} ${scale}`, () => `y ${h.y} words ${top} to ${top + high} ${say()}`);
          for (const h of l.hours) if (!h.line && h.y > top && h.y < top + high) add('lines held back');
        }
        for (const f of o.fields) if (f.words.length && (f.p.kind !== 'open')) {
          const top = f.top + f.pad + (f.p.kind === 'off' ? 1.5 : 0);
          const high = (f.p.kind === 'off' ? 20 * f.lines : 16) * o.k;
          for (const h of o.hours) if (h.line && h.y < top + high && h.y + 1 > top) add('the code before: a line through words');
        }
        for (const h of l.hours) {
          if (h.line) continue;
          const near = l.fields.some((f) => f.words.length && h.y > f.top && h.y > f.top + f.pad - 6 * l.k && h.y < f.top + f.pad + (f.under && f.words.length > 1 ? 44 : 20 * f.lines + 6) * l.k);
          if (!near) hit('BAD a line is missing where no words stand', say);
        }
        // What an hour says does not change where the grid begins as before.
        if (!moved && l.hours.map((h) => h.word).join() !== o.hours.map((h) => h.word).join()) hit('BAD the words of the hours changed', say);
      }
    }
  }
  return { count, seen };
}
export const report = (zone: string, rounds: number, seed: number) => {
  const { count, seen } = attack(zone, rounds, seed);
  const lines = Object.keys(count).sort().map((k) => `LS2 ${zone} | ${k} | ${count[k]}`);
  const some = Object.keys(seen).sort().flatMap((k) => seen[k].map((s) => `LS2X ${zone} | ${k} | ${s}`));
  process.stdout.write(`${[...lines, ...some].join('\n')}\n`);
  if (process.env.LS2_LOG) console.log(lines.join('\n'));
  return Object.fromEntries(Object.entries(count).filter(([k]) => k.startsWith('BAD')));
};
