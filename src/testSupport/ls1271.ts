/** LS lens, round 1 of growth-project-mobile#1271: month against week, day by day, for the zone a test file stands in. */
import type { CoachMonth, CoachingSession } from '../api/schedulingApi';
import { dayRow, dayWords, firstDay, gridOf, monthDays, monthLine } from '../screens/coach/calendar/calendarMonth';
import { dayAt, holds, mondayOf, numbersOf, ofWeek, place, sameDay, spoken, weekDays } from '../screens/coach/calendar/calendarWeek';

const STATUS = ['requested', 'scheduled', 'pending_provider', 'completed', 'no_show', 'canceled', 'declined', 'expired', 'a_new_one'];
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const HOUR = 3_600_000;

export function agrees(zone: string, coachZones: string[]) {
  describe(`LS30 month and week on a phone in ${zone}`, () => {
    const now = new Date(2027, 2, 14, 12, 0);
    const next = seeded(7);
    const all: CoachingSession[] = [];
    for (let d = dayAt(new Date(2026, 11, 1)); d < new Date(2028, 1, 20); d = dayAt(d, 1)) {
      const edge = [new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59), dayAt(d), new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 30)];
      for (let n = Math.floor(next() * 5); n > 0; n -= 1) {
        const start = next() < 0.3 ? edge[Math.floor(next() * 3)] : new Date(+d + Math.floor(next() * 1430) * 60_000);
        const lapses = new Date(+now + (next() < 0.5 ? -1 : 1) * HOUR);
        const status = STATUS[Math.floor(next() * STATUS.length)];
        all.push({ id: `s${all.length}`, client_id: `c${n}`, client_name: 'Jo Li', status, title: 'Call', name: 'Call', meeting_link_status: 'ready', start_at: start.toISOString(), end_at: new Date(+start + 3_600_000).toISOString(),
          ...(status === 'requested' ? { request_expires_at: lapses.toISOString() } : {}) } as unknown as CoachingSession);
      }
    }
    // As the server answers: those that overlap [from, to), closed ones and lapsed requests left out.
    const held = (from: Date, to: Date) => all.filter((s) => new Date(s.end_at) > from && new Date(s.start_at) < to && !['canceled', 'declined', 'expired'].includes(s.status)
      && !(s.request_expires_at && new Date(s.request_expires_at) <= now));
    const month = (first: Date): CoachMonth => { const g = gridOf(first); const [from, to] = [g[0], dayAt(g[g.length - 1], 1)];
      return { from: from.toISOString(), to: to.toISOString(), timezone: zone, generated_at: '', days_off: [], sessions: held(from, to).map(({ title: _t, request_expires_at: _r, ...s }) => s) as unknown as CoachMonth['sessions'] }; };
    const months = Array.from({ length: 14 }, (_, i) => new Date(2026, 11 + i, 1));

    it('stands in that zone', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone.replace('Calcutta', 'Kolkata')).toBe(zone));
    it('each day of fourteen months holds the same sessions and requests as its week, and the line at the top is their sum', () => {
      for (const first of months) {
        const days = monthDays(month(first), first, now);
        for (let i = 0; i < days.length; i += 7) {
          const monday = days[i].date;
          expect(monday).toEqual(mondayOf(monday));
          const week = ofWeek(place(held(monday, dayAt(monday, 7)), now), monday);
          expect(days.slice(i, i + 7).map((d) => `${spoken(holds(d.list)) || 'no sessions'}|${d.sessions}|${d.requests}`)).toEqual(
            weekDays(week, monday, now).map((d, n) => { const of = week.filter((p) => sameDay(p.start, d.date)); return `${d.label.split(': ')[1]}|${numbersOf(of).all}|${of.filter((p) => p.is === 'request').length}|`.slice(0, -1) + (n < 0 ? '' : ''); }));
        }
        const own = place(all.filter((s) => new Date(s.start_at).getMonth() === first.getMonth() && new Date(s.start_at).getFullYear() === first.getFullYear() && !['canceled', 'declined', 'expired'].includes(s.status)), now);
        expect(monthLine(days)).toBe(holds(own) || 'No sessions');
        expect(firstDay(days).getMonth()).toBe(first.getMonth());
        // the list at large text and the grid's words name the same numbers
        for (const d of days.filter((one) => one.own)) expect(dayRow(d).replace(/\u00A0/g, ' ').toLowerCase()).toContain(dayWords(d, now, true).split(', ').filter((w) => /session|request/.test(w))[0].toLowerCase());
      }
    });
    it('each grid is four to six whole weeks and never longer than the server allows, 42 days and an hour', () => {
      for (let i = -24; i < 60; i += 1) {
        const g = gridOf(new Date(2027, i, 1));
        const long = +dayAt(g[g.length - 1], 1) - +g[0];
        expect([[28, 35, 42].includes(g.length), long <= (42 * 24 + 1) * HOUR, new Set(g.map((d) => d.toDateString())).size === g.length]).toEqual([true, true, true]);
      }
    });
    it.each(coachZones)('LS31 a day off of a coach whose hours are in %s stands once, for each day of 2027', (timezone) => {
      const wrong: string[] = [];
      for (let n = 0; n < 363; n += 1) {
        const date = new Date(Date.UTC(2027, 0, 2 + n)).toISOString().slice(0, 10);
        const noonThere = new Date(`${date}T12:00:00Z`);
        const seen = new Set<string>();
        for (const by of [-1, 0, 1]) {
          const first = new Date(noonThere.getFullYear(), noonThere.getMonth() + by, 1);
          monthDays({ from: '', to: '', timezone, generated_at: '', sessions: [], days_off: [{ date, note: null }] }, first, now).filter((d) => d.off).forEach((d) => seen.add(d.date.toDateString()));
        }
        if (seen.size !== 1) wrong.push(`${date}: ${[...seen].join(' and ') || 'nowhere'}`);
      }
      expect(wrong).toEqual([]);
    });
  });
}
