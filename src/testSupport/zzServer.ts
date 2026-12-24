/* seat LO attack: the page's day held against the server's own function, minute by minute */
import { computeCalendar } from './zzSlot';
import { dayOf, layDay } from '../screens/coach/calendar/calendarDay';
import { dayAt, mondayOf, place } from '../screens/coach/calendar/calendarWeek';
import type { CoachingSession } from '../api/schedulingApi';

const MIN = 60_000;
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const localDate = (t: Date, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

export function against(phone: string) {
  const zones = [phone, 'America/New_York', 'Europe/London', 'Pacific/Kiritimati', 'Pacific/Honolulu'];
  const weeks = [new Date(2027, 0, 11), new Date(2027, 2, 8), new Date(2027, 10, 1), new Date(2027, 2, 15)];
  describe.each(zones)(`phone in ${phone}, hours in %s`, (tz) => {
    it.each(weeks.map((w) => [w.toDateString(), w] as const))('week of %s: open, off, full, breaks and the sum are the server\u2019s', (_n, monday) => {
      const wrong: string[] = []; const missedOff: string[] = [];
      for (let seed = 1; seed <= 12; seed += 1) {
        const r = rng(seed * 7919); const pick = (n: number) => Math.floor(r() * n);
        const windows = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => (r() < 0.2 ? [] : r() < 0.4 ? [{ day_of_week: d, start_minute: 420 + 15 * pick(8), end_minute: 720 }, { day_of_week: d, start_minute: 840, end_minute: 1080 + 15 * pick(12) }] : [{ day_of_week: d, start_minute: 540, end_minute: 1020 }]));
        const from = monday; const to = dayAt(monday, 7);
        const overrides: { date: string; start_minute: number | null; end_minute: number | null; kind: 'block' | 'holiday' | 'extra'; note: string | null }[] = [];
        for (let i = -1; i <= 7; i += 1) { const date = localDate(new Date(+dayAt(monday, i) + 12 * 60 * MIN), tz); const x = r();
          if (x < 0.2) overrides.push({ date, start_minute: null, end_minute: null, kind: 'holiday', note: pick(2) ? 'Family' : null }); else if (x < 0.35) overrides.push({ date, start_minute: 600, end_minute: 600 + 30 * (1 + pick(8)), kind: 'block', note: 'Dentist' }); }
        const sessions: CoachingSession[] = [];
        let at = +monday - 60 * MIN + 15 * MIN * pick(20);
        while (at < +to) { const long = [15, 30, 45, 60, 90][pick(5)]; sessions.push({ id: `s${sessions.length}`, status: ['scheduled', 'completed', 'no_show', 'requested'][pick(4)], start_at: new Date(at).toISOString(), end_at: new Date(at + long * MIN).toISOString(), title: 'Call', client_name: 'Ana', client_id: 'a', request_expires_at: new Date(+to).toISOString() } as CoachingSession); at += long * MIN + 15 * MIN * pick(60); }
        const ranges = sessions.map((s) => ({ start_at: new Date(s.start_at), end_at: new Date(s.end_at) }));
        const answer = { ...computeCalendar({ from, to, coachTimezone: tz, windows, overrides, bookings: ranges, shown: ranges.filter((s) => +s.end_at > +from), kinds: [{ id: 'k', duration_minutes: [15, 30, 60][pick(3)] }],
          bufferBeforeMinutes: 15 * pick(2), bufferAfterMinutes: 15 * pick(2), dailyMax: pick(2) ? null : 2 + pick(3) }), timezone: tz };
        const shown = sessions.filter((s) => +new Date(s.end_at) > +from);
        const now = new Date(+monday + (pick(7) * 1440 + 400 + pick(700)) * MIN + 17_000);
        for (let i = 0; i < 7; i += 1) {
          const day = dayAt(monday, i); const next = dayAt(monday, i + 1);
          const d = dayOf({ ...answer, sessions: shown }, place(shown, now), day, now);
          const say = (what: string) => wrong.push(`${tz} seed ${seed} ${day.toDateString()}: ${what}`);
          let open = 0;
          for (let t = +day; t < +next; t += MIN) {
            const s = answer.stretches.find((x) => +new Date(x.start_at) <= t && +new Date(x.end_at) > t);
            const p = d.pieces.filter((x) => +x.start <= t && +x.end > t);
            const live = t >= Math.floor(+now / MIN) * MIN;
            if (p.length > 1) say(`two pieces at ${t}`);
            if (s?.kind === 'open' && live) open += 1;
            if ((s?.kind === 'open' && live) !== (p[0]?.kind === 'open')) say(`open differs at ${new Date(t).toString()} ${s?.kind} ${p[0]?.kind}`);
            if (p[0] && { open: 'open', break: 'break', off: 'time_off', outside: 'outside_hours', held: '-' }[p[0].kind] !== s?.kind) say(`kind ${p[0].kind} on ${s?.kind}`);
            if (wrong.length > 60) break;
          }
          const words = d.facts.join('|').replace(/\u00A0/g, ' ');
          const m = /(?:(\d+) h)? ?(?:(\d+) min)? open/.exec(words);
          if ((m ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : 0) !== open) say(`sum ${words} but ${open}`);
          const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
          const isOff = overrides.some((o) => o.start_minute === null && o.date === localDate(noon, tz));
          if (d.off && !isOff) say('called off and is not');
          if (isOff && !d.off) {
            const s = answer.stretches.find((x) => x.kind === 'time_off' && +new Date(x.start_at) <= +noon && +new Date(x.end_at) > +noon);
            const cut = answer.stretches.some((x) => x.kind === 'time_off' && (+new Date(x.start_at) === +from || +new Date(x.end_at) === +to) && Math.abs(+new Date(x.start_at) - +noon) < 26 * 60 * MIN);
            const edge = shown.some((x) => { const [a, b] = [new Date(x.start_at), new Date(x.end_at)]; const o = localDate(noon, tz); return (localDate(a, tz) !== o && localDate(new Date(+b - 1), tz) === o) || (localDate(a, tz) === o && localDate(new Date(+b - 1), tz) !== o); });
            missedOff.push(`${cut ? 'cut at the week edge' : edge ? 'a session over its midnight' : s ? `${(+new Date(s.end_at) - +new Date(s.start_at)) / 3600000} h` : 'a session at noon'} ${day.toDateString().slice(0, 3)}`);
            if (!cut && !edge) wrong.push(`TRACE seed ${seed} noon ${noon.toISOString()} ST ${answer.stretches.filter((x) => Math.abs(+new Date(x.start_at) - +noon) < 30 * 60 * MIN).map((x) => `${x.kind} ${new Date(x.start_at).toISOString().slice(5, 16)}>${new Date(x.end_at).toISOString().slice(5, 16)} ${x.note ?? ''}`).join('; ')} SE ${sessions.filter((x) => Math.abs(+new Date(x.start_at) - +noon) < 30 * 60 * MIN).map((x) => `${x.start_at.slice(5, 16)}>${x.end_at.slice(5, 16)}`).join('; ')}`);
          }
          const isFull = +next > +now && answer.full_days.some((f) => f.date === localDate(noon, tz));
          if (d.full !== isFull) say(`full ${d.full} ${isFull}`);
          // places
          for (const scale of [1, 1.3, 2]) { const l = layDay(d, 342, scale); const k = l.k;
            for (const b of l.blocks) if (b.p.start >= day && b.from !== b.p.start.getHours() * 60 + b.p.start.getMinutes()) say(`block at ${b.from}`);
            for (const b of l.blocks) if (l.blocks.some((o) => o !== b && o.col === b.col && o.from < b.from + b.press - 1e-9 && b.from < o.from + o.press - 1e-9)) say(`press areas lie on each other x${scale}`);
            for (const b of l.blocks) if (b.press * k < 43.99) say(`press area ${b.press * k} high x${scale}`);
            for (const f of l.fields) { if (f.top + f.height > l.height + 0.01 || f.top < -0.01) say(`field out of the grid`); if (f.words.length && f.pad + (f.under && f.words.length > 1 ? 38 : f.lines * 20) * k > f.height + 0.01 && f.p.kind !== 'outside' && f.p.kind !== 'break') say(`words of ${f.p.kind} ${f.words.join()} out of the field ${f.pad} ${f.height}`); }
          }
        }
      }
      expect(wrong.slice(0, 40)).toEqual([]);
      expect([...new Set(missedOff)].filter((m) => !/^cut/.test(m))).toEqual([]);
    });
  });
}
