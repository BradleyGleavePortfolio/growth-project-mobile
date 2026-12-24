/** Attack of a review seat, never merged: the server's own computeCalendar against dayOf and layDay, minute by minute. */
import type { CalendarStretch, CoachingSession } from '../api/schedulingApi';
import { dayOf, layDay, type DayFacts } from '../screens/coach/calendar/calendarDay';
import { dayAt, mondayOf, place } from '../screens/coach/calendar/calendarWeek';
import { computeCalendar, type AvailabilityOverride, type AvailabilityWindow } from './attackSlot';

const MIN = 60_000;
let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(list: readonly T[]) => list[int(0, list.length - 1)];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function answerOf(monday: Date, timezone: string, windows: AvailabilityWindow[], overrides: AvailabilityOverride[], sessions: CoachingSession[], more: { before?: number; max?: number | null; kinds?: number[] } = {}) {
  const from = monday; const to = dayAt(monday, 7);
  const rows = sessions.map((s) => ({ start_at: new Date(s.start_at), end_at: new Date(s.end_at) }));
  const shown = rows.filter((r) => r.start_at < to && r.end_at > from);
  const days = computeCalendar({ from, to, coachTimezone: timezone, windows, overrides, bookings: rows, bufferBeforeMinutes: more.before ?? 0, bufferAfterMinutes: 0, dailyMax: more.max ?? null, shown,
    kinds: (more.kinds ?? [30, 60]).map((duration_minutes, i) => ({ id: `k${i}`, duration_minutes })) });
  return { timezone, sessions: sessions.filter((s) => new Date(s.start_at) < to && new Date(s.end_at) > from), stretches: days.stretches as CalendarStretch[], full_days: days.full_days };
}

export interface Report { [what: string]: { times: number; first: string } }
export function fuzz(phone: string, zones: string[], mondays: Date[], rounds: number, step: number): { seen: number; report: Report } {
  const report: Report = {};
  const say = (what: string, first: () => string) => { const r = report[what] ?? (report[what] = { times: 0, first: first() }); r.times += 1; };
  let seen = 0;
  for (let round = 0; round < rounds; round += 1) {
    seed = round * 7919 + 17;
    const monday = pick(mondays);
    const timezone = pick(zones);
    const windows: AvailabilityWindow[] = [1, 2, 3, 4, 5, 6, 0].flatMap((d) => (rnd() < 0.8 ? (rnd() < 0.5 ? [[int(12, 40) * 15, int(44, 88) * 15]] : [[int(24, 40) * 15, int(44, 52) * 15], [int(54, 60) * 15, int(64, 88) * 15]])
      .map(([start_minute, end_minute]) => ({ day_of_week: d, start_minute, end_minute })) : []));
    const overrides: AvailabilityOverride[] = [];
    for (let i = -1; i < 8; i += 1) {
      const date = ymd(dayAt(monday, i)); const note = pick([null, null, 'Family', 'Trip']);
      const r = rnd();
      if (r < 0.12) overrides.push({ date, kind: 'holiday', start_minute: null, end_minute: null, note });
      else if (r < 0.24) { const a = int(0, 40) * 30; overrides.push({ date, kind: 'block', start_minute: a, end_minute: Math.min(1439, a + int(1, 24) * 30), note }); }
      else if (r < 0.3) { const a = int(12, 40) * 30; overrides.push({ date, kind: 'extra', start_minute: a, end_minute: a + 120, note: null }); }
    }
    const now = new Date(+dayAt(monday, int(0, 6)) + int(0, 1439) * MIN + int(0, 59) * 1000);
    const sessions: CoachingSession[] = [];
    let at = +monday - int(0, 24) * 5 * MIN; let n = 0;
    while (at < +dayAt(monday, 7)) {
      at += (rnd() < 0.35 ? 0 : int(1, 60) * step) * MIN;
      const long = pick([5, 10, 15, 15, 25, 30, 30, 45, 45, 60, 60, 90]);
      const [start, end] = [new Date(at), new Date(at + long * MIN)];
      const status = rnd() < 0.15 ? 'requested' : end < now ? pick(['scheduled', 'completed', 'no_show'] as const) : 'scheduled';
      n += 1;
      sessions.push({ id: `s${n}`, client_id: `c${n}`, client_name: `Kim${n} W`, status, title: 'Call', start_at: start.toISOString(), end_at: end.toISOString(), session_type: { name: 'Call' }, video_url: null, meeting_link_status: 'pending',
        request_expires_at: status === 'requested' ? new Date(at + 600 * MIN).toISOString() : null } as unknown as CoachingSession);
      at += long * MIN;
      if (rnd() < 0.2) at += int(4, 20) * 60 * MIN;
    }
    const answer = answerOf(monday, timezone, windows, overrides, sessions, { before: pick([0, 0, 15, 30]), max: pick([null, null, 3, 6]), kinds: pick([[30, 60], [15], [60], []]) });
    const rows = place(answer.sessions, now);
    const map = new Map<number, string>();
    for (const x of answer.stretches) for (let t = +new Date(x.start_at), e = +new Date(x.end_at); t < e; t += 5 * MIN) map.set(Math.ceil(t / (5 * MIN)), x.kind);
    const kindAt = (t: number) => map.get(Math.ceil(t / (5 * MIN))) ?? 'session';
    for (let i = 0; i < 7; i += 1) {
      const day = dayAt(monday, i); const next = dayAt(monday, i + 1);
      const d: DayFacts = dayOf(answer, rows, day, now);
      seen += 1;
      const tell = (more = '') => `${phone}/${timezone} round ${round} ${day.toDateString()} now ${now.toString().slice(0, 24)} facts ${d.facts.join(', ')} hours ${d.hours} ${more}`.replace(/\u00A0/g, ' ');
      const floor = Math.floor(+now / MIN) * MIN;
      let open = 0; let all = 0; let hoursOf = 0; let off = 0;
      for (let t = +day; t < +next; t += 5 * MIN) { // 5 minutes: every edge above is a multiple of 5 but now
        const kind = kindAt(t);
        if (kind === 'open') all += 5;
        if (['open', 'break', 'not_bookable'].includes(kind)) hoursOf += 5;
        if (kind === 'time_off') off += 5;
        if (kind === 'open') open += Math.max(0, Math.min(5, (t + 5 * MIN - floor) / MIN));
      }
      const said = d.facts.find((f) => /open$/.test(f))?.replace(/\u00A0/g, ' ') ?? '';
      const sum = 60 * Number(/(\d+) h/.exec(said)?.[1] ?? 0) + Number(/(\d+) min/.exec(said)?.[1] ?? 0);
      if (sum !== Math.round(open)) say('open sum', () => tell(`oracle ${open} said ${sum}`));
      if (d.off && all) say('Day off with open time', () => tell(`open ${all} min; off ${off} min; stretches ${JSON.stringify(answer.stretches.filter((s) => new Date(s.start_at) < next && new Date(s.end_at) > day && s.kind !== 'outside_hours').map((s) => [s.kind, new Date(s.start_at).toString().slice(0, 21), new Date(s.end_at).toString().slice(0, 21), s.note]))}`));
      if (d.off && !all && hoursOf) say('Day off with hours', () => tell(`in hours ${hoursOf}`));
      if (!d.off && off >= (+next - +day) / MIN - 1) say('a day all off that is not called off', () => tell(`off ${off}`));
      if (d.full && open > 0) say('Full with open time', () => tell(`open ${open}`));
      for (const p of d.pieces) for (let t = Math.ceil(+p.start / (5 * MIN)) * 5 * MIN; t < +p.end; t += 5 * MIN) {
        const k = { open: 'open', break: 'break', time_off: 'off', outside_hours: 'outside', not_bookable: 'held', session: 'session' }[kindAt(t)];
        if (k !== p.kind) { say(`piece ${p.kind} over ${k}`, () => tell()); break; }
      }
      if (!d.hours) { if (d.blocks.length || (+next > +now && all)) say('no hours though there is something', () => tell()); continue; }
      for (const b of d.blocks) {
        const clockOf = b.p.start < day ? 0 : b.p.start.getHours() * 60 + b.p.start.getMinutes();
        const longOf = (Math.min(+b.p.end, +next) - Math.max(+b.p.start, +day)) / MIN;
        if (b.from !== clockOf || Math.min(1440, b.from + longOf) !== b.to) say('block place', () => tell());
        if (b.from < d.hours[0] || b.to > d.hours[1]) say('block out of the grid', () => tell(`${b.from} ${b.to}`));
      }
      for (const p of d.pieces) if (p.kind === 'open' && (p.from < d.hours[0] || p.to > d.hours[1])) say('open out of the grid', () => tell());
      for (const [room, scale] of [[342, 1], [272, 1.3], [327, 2]] as const) {
        const l = layDay(d, room, scale); const { k } = l;
        const box = l.blocks.map((b) => ({ b, top: l.y(b.from), end: l.y(b.from + b.tall), press: l.y(b.from + b.press) }));
        box.forEach((a, j) => box.slice(j + 1).forEach((c) => {
          if (a.b.col !== c.b.col && a.b.cols === c.b.cols) return;
          if (a.press > c.top + 0.01 && c.press > a.top + 0.01) say('two press areas', () => tell(`${a.b.from} ${c.b.from} scale ${scale}`));
          const over = a.end - c.top;
          if (over > 2 && c.end > a.top) say(`a block over another, ${over > 18 * k ? 'its words too' : 'its foot'}`, () => tell(`${a.b.from}-${a.b.to} under ${c.b.from}-${c.b.to}, ${over} pt of ${a.end - a.top}, press ${a.press - a.top}, scale ${scale}`));
        }));
        for (const f of l.fields) {
          const what = f.p.kind;
          if (what === 'open' && f.height < 2) { if (scale === 1) say('open counted, no field to see', () => tell(`${f.p.from}-${f.p.to}`)); }
          if (!f.words.length) continue;
          const [a, z] = [f.top + f.pad, f.top + f.pad + (what === 'break' || what === 'outside' ? 16 * k : f.under && f.words.length > 1 ? 38 * k : 20 * k * f.lines)];
          if (z > l.y(Math.min(f.p.to, d.hours[1])) + 1) say(`${what}: words out of the field`, () => tell(`scale ${scale}`));
          for (const c of box) if (c.top < z - 1 && c.end > a + 1) say(`${what}: words under a block`, () => tell(`field ${f.p.from}-${f.p.to} block ${c.b.from}-${c.b.to} scale ${scale}`));
          for (const h of l.hours) if (h.line && h.y > a + 3 * k && h.y < z - 3 * k) say(`${what}: the line of an hour through its words, scale ${scale}`, () => tell(`field ${f.p.from}-${f.p.to} words ${a - f.top} to ${z - f.top} line ${h.y - f.top}`));
          if (d.now !== null && l.y(d.now) > a + 2 && l.y(d.now) < z - 2) say(`${what}: the line of now through its words`, () => tell(`field ${f.p.from}-${f.p.to} now ${d.now} scale ${scale}`));
        }
      }
    }
  }
  return { seen, report };
}
