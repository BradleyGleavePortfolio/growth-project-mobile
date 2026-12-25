/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
 */
import { groupSlotsByDay } from '../../../../calendar/calendarTime';
import { clientWords, clockWords, dayKey, dayWords, holdOn, joined, lastDay, momentWords, wheelsAt } from '../timeChoice';

const ZONE = 'Australia/Sydney';
const every = (from: string, hours: number) => Array.from({ length: hours * 2 }, (_, i) => new Date(Date.parse(from) + i * 1800_000).toISOString());
const NIGHTS = ['2027-03-13T00:00:00Z', '2027-11-06T00:00:00Z', '2027-04-03T00:00:00Z', '2027-10-02T00:00:00Z'];
it('the zone is the phone\u2019s', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(ZONE));
it.each(NIGHTS)('three days from %s: no two times of a day have the same words, days are the phone\u2019s, words follow them', (from) => {
  const starts = every(from, 72);
  const days = groupSlotsByDay(starts.map((start_at) => ({ start_at, end_at: start_at })));
  for (const d of days) {
    const words = d.slots.map((t) => clockWords(t.start_at));
    expect(new Set(words).size).toBe(words.length);
    for (const t of d.slots) {
      const own = new Date(t.start_at);
      expect(d.key).toBe([own.getFullYear(), String(own.getMonth() + 1).padStart(2, '0'), String(own.getDate()).padStart(2, '0')].join('-'));
      const h = own.getHours();
      expect(clockWords(t.start_at)).toContain(`${h % 12 || 12}:${String(own.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`);
    }
  }
  const now = new Date(starts[0]);
  expect(days.slice(0, 2).map((d) => dayWords(d.key, now))).toEqual(['Today', 'Tomorrow']);
  for (const start of starts) {
    const picked = joined(new Date(start), new Date(start));
    expect(picked.toISOString()).toBe(start);
    expect(wheelsAt(start, Date.parse(starts[0]) - 3600_000).toISOString()).toBe(start);
  }
});
it('six days ahead has the weekday, seven the date; the last day is within the server\u2019s 365', () => {
  for (const from of NIGHTS) {
    const now = new Date(from);
    const on = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 10);
    expect([/^[A-Z][a-z]{2} 10:00 AM$/.test(momentWords(on(6), now)), /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+, 10:00 AM$/.test(momentWords(on(7), now))]).toEqual([true, true]);
    const last = lastDay(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
    expect((new Date(last.getFullYear(), last.getMonth(), last.getDate(), 23, 55).getTime() - now.getTime()) / 864e5).toBeLessThanOrEqual(365);
  }
});
it('the client\u2019s clock is said only when it differs, and with its day only when that differs', () => {
  for (const zone of ['America/New_York', 'America/Phoenix', 'Asia/Kolkata', 'Australia/Sydney']) for (const start of NIGHTS.flatMap((n) => every(n, 48))) {
    const d = new Date(start);
    const there = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', hour: 'numeric', minute: '2-digit', day: 'numeric' }).format(d).replace(/\u202F/g, ' ');
    const here = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'short', hour: 'numeric', minute: '2-digit', day: 'numeric' }).format(d).replace(/\u202F/g, ' ');
    const words = clientWords(start, zone, 'Jordan');
    if (there === here) expect(words).toBeNull();
    else {
      expect(words).toContain(there.match(/\d+:\d\d [AP]M/)![0]);
      expect(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) /.test(words!)).toBe(there.split(/,? /)[0] !== here.split(/,? /)[0] || there.match(/\d+/)![0] !== here.match(/\d+/)![0]);
    }
  }
});
it('a read keeps the open day', () => {
  const days = groupSlotsByDay(every(NIGHTS[0], 72).map((start_at) => ({ start_at, end_at: start_at })));
  const held = holdOn({ asked: 'a', day: days[1].key, value: null, listed: [] }, days, 'a', null);
  expect(held.day).toBe(dayKey(days[1].slots[0].start_at));
});
