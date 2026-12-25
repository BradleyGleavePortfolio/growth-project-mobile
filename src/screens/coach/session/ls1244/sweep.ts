/** LS 1244: every half hour around four nights in which clocks change somewhere, on a phone in one zone. */
import { groupSlotsByDay } from '../../../../calendar/calendarTime';
import { clientWords, clockWords, dayAloud, dayKey, dayWords, holdOn, joined, longWords, momentWords, tooNear, wheelsAt, type Held } from '../timeChoice';

const HALF = 30 * 60_000;
const NIGHTS: [string, number, number][] = [['Mar 14', 3, 14], ['Apr 4', 4, 4], ['Oct 3', 10, 3], ['Nov 7', 11, 7]];
const pad = (n: number) => String(n).padStart(2, '0');
const own = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const wall = (d: Date) => `${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const inZone = (d: Date, timeZone: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
  const h = Number(p.hour);
  return { day: `${p.year}-${p.month}-${p.day}`, week: p.weekday, clock: `${h % 12 || 12}:${p.minute} ${h < 12 ? 'AM' : 'PM'}` };
};

export function sweep(zone: string, offsets: [number, number], twice: string[]) {
  it('the phone stands in its zone', () => expect([new Date(2027, 0, 15).getTimezoneOffset(), new Date(2027, 6, 15).getTimezoneOffset()]).toEqual(offsets));

  describe.each(NIGHTS)(`${zone}, around %s`, (_n, month, date) => {
    const from = new Date(2027, month - 1, date - 2).getTime();
    const to = new Date(2027, month - 1, date + 3).getTime();
    const all = Array.from({ length: (to - from) / HALF }, (_, i) => new Date(from + i * HALF));

    it('a start stands on its own day of the wall, with its own clock, and no two of a day are called the same', () => {
      const days = groupSlotsByDay(all.map((d) => ({ start_at: d.toISOString(), end_at: d.toISOString() })));
      expect(days.map((d) => d.key)).toEqual([-2, -1, 0, 1, 2].map((n) => own(new Date(2027, month - 1, date + n))));
      for (const day of days) {
        const words = day.slots.map((s) => clockWords(s.start_at));
        expect(new Set(words).size).toBe(words.length);
        for (const s of day.slots) {
          const d = new Date(s.start_at);
          expect([dayKey(s.start_at), clockWords(s.start_at).split(' ').slice(0, 2).join(' ')]).toEqual([own(d), wall(d)]);
          expect(dayKey(s.start_at)).toBe(day.key);
        }
      }
      const doubled = days.flatMap((d) => d.slots.map((s) => clockWords(s.start_at))).filter((w) => w.split(' ').length > 2);
      expect([`${month}-${date}`, ...doubled]).toEqual(twice.length && twice[0] === `${month}-${date}` ? twice : [`${month}-${date}`]);
    });

    it('Today and Tomorrow, the weekday within six days, the date beyond, at every hour of now', () => {
      for (const now of all.filter((_, i) => i % 3 === 0)) {
        for (let n = -1; n <= 8; n++) {
          const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12);
          const [word, date_] = [DAYS[day.getDay()], `${DAYS[day.getDay()]}, ${MONTHS[day.getMonth()]} ${day.getDate()}, 12:00 PM`];
          expect(dayWords(own(day), now)).toBe(n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${word} ${day.getDate()}`);
          expect(dayAloud(own(day), now).startsWith(n === 0 ? 'Today, ' : n === 1 ? 'Tomorrow, ' : '')).toBe(true);
          expect(momentWords(day, now)).toBe(n >= 0 && n <= 6 ? `${word} 12:00 PM` : date_);
          expect(longWords(day)).toBe(date_);
        }
      }
    });

    it('a day from the calendar and a clock from the wheels: the day and the clock that were picked, never the one beside', () => {
      for (let n = -2; n <= 2; n++) {
        const at = new Date(2027, month - 1, date + n);
        for (const time of all) {
          for (const day of [at, new Date(+at + 9 * 3600e3)]) { // the phone can answer with midnight or with the hour that stood
            const got = joined(day, time);
            const there = new Date(at.getFullYear(), at.getMonth(), at.getDate(), time.getHours(), time.getMinutes());
            expect(own(got)).toBe(own(at));
            if (wall(there) === wall(time)) expect(wall(got)).toBe(wall(time));
          }
        }
      }
    });

    it('the wheels open at a moment that can be picked, in steps of five of the wall, and within the hour that comes', () => {
      for (let t = from; t < to; t += 7 * 60_000 + 13_000) {
        for (const start of [undefined, new Date(t - 3600e3).toISOString(), new Date(t + 2 * 60_000).toISOString()]) {
          const w = wheelsAt(start, t);
          expect([w.getMinutes() % 5, w.getSeconds(), tooNear(w, t), +w - t <= 126 * 60_000]).toEqual([0, 0, false, true]);
        }
      }
    });

    it('the client\u2019s line: nothing when both clocks agree, else the clock there, with its weekday when the day differs', () => {
      for (const other of ['America/New_York', 'America/Phoenix', 'Asia/Kolkata', 'Australia/Sydney', 'Pacific/Kiritimati']) {
        for (const d of all.filter((_, i) => i % 2 === 0)) {
          const there = inZone(d, other);
          const same = there.day === own(d) && there.clock === wall(d);
          const said = clientWords(d.toISOString(), other, 'Jordan');
          if (same) expect(said).toBeNull();
          else {
            expect(said).toMatch(/ for Jordan$/);
            expect(said!.startsWith(`${there.day === own(d) ? '' : `${there.week} `}${there.clock}`)).toBe(true);
          }
        }
      }
    });

    it('a list read again, each time with fewer starts: the open day stays, a chosen start keeps its place', () => {
      const days = groupSlotsByDay(all.map((d) => ({ start_at: d.toISOString(), end_at: d.toISOString() })));
      const value = days[2].slots[3].start_at;
      let held: Held = holdOn({ asked: '', day: '', value: null, listed: [] }, days, 'a', null);
      expect(held.day).toBe(days[0].key);
      held = holdOn(held, days, 'a', value);
      expect(held.day).toBe(days[2].key);
      for (let n = days.length; n >= 0; n--) { held = holdOn(held, days.slice(0, n), 'a', value); expect([held.day, held.listed]).toEqual([days[2].key, [value]]); }
    });
  });
}
