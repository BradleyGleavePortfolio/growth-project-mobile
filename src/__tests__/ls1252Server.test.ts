/** LS-1252: the page's own rule (cut out of CalendarFirstSteps.tsx as it stands) against the server's own functions. */
import * as fs from 'fs';
import * as path from 'path';
import { computeCalendar, computeOpenSlots, isIntervalBookable, type AvailabilityWindow } from './ls1252/slotComputer';

jest.setTimeout(300_000);
type W = AvailabilityWindow & { id: string };
type T = { id: string; duration_minutes: number; archived_at: string | null };
const text = fs.readFileSync(path.join(__dirname, '../screens/coach/CalendarFirstSteps.tsx'), 'utf8');
const from = text.indexOf('function whatIsThere(');
const cut = text.slice(from, text.indexOf('\n}\n', from) + 3);
const ts = require('typescript') as typeof import('typescript');
const rule = new Function(`${ts.transpile(cut, { target: ts.ScriptTarget.ES2020 })}; return whatIsThere;`)() as (w?: W[], t?: T[]) => { hours?: boolean; type?: boolean; short?: boolean };

const DAY = 86_400_000;
/** What a client is shown: open-slots for each active type, 14 days from now (loadCalendarInputs, resolveBookableType). */
const offered = (windows: W[], types: T[], now: Date, zone: string) => types.filter((t) => !t.archived_at).some((t) => computeOpenSlots({
  from: now, to: new Date(+now + 14 * DAY), durationMinutes: t.duration_minutes, coachTimezone: zone, overrides: [], bookings: [],
  windows: windows.filter((w) => w.session_type_id === null || w.session_type_id === t.id),
}).length > 0);

let seed = 1252;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const pick = <X,>(list: readonly X[]) => list[rnd(list.length)];
const some = (): [W[], T[]] => {
  const windows = Array.from({ length: rnd(4) }, (_, i): W => {
    const long = pick([15, 30, 45, 60, 90, 120, 240, 480]);
    const start = pick([0, 1440 - long, rnd((1440 - long) / 15 + 1) * 15]);
    return { id: `w${i}`, day_of_week: rnd(7), start_minute: start, end_minute: start + long, session_type_id: pick([null, null, 'a', 'b', 'old']) };
  });
  const types = (['a', 'b', 'old'] as const).filter(() => rnd(3) > 0).map((id): T => ({ id, duration_minutes: pick([5, 15, 20, 30, 45, 60, 61, 90, 240, 480]), archived_at: id === 'old' ? '2026-01-01' : null }));
  return [windows, types];
};

it.each([['America/Los_Angeles', '2026-12-25T11:30:00Z'], ['Asia/Kolkata', '2026-12-25T18:31:00Z'], ['Pacific/Auckland', '2026-12-25T10:59:00Z'], ['Europe/London', '2026-06-10T23:59:00Z']])(
  'S1 %s: the page says bookable exactly when a client is shown a time', (zone, at) => {
    const wrong: unknown[] = [];
    let yes = 0; let short = 0;
    for (let i = 0; i < 250; i++) {
      const [windows, types] = some();
      const said = rule(windows, types);
      const page = !!said.hours && !!said.type;
      const server = offered(windows, types, new Date(at), zone);
      yes += +server; short += +!!said.short;
      if (page !== server) wrong.push({ windows, types, said, server });
      if (said.short && server) wrong.push({ short: true, windows, types });
    }
    console.log(`LS-SERVER ${zone} bookable ${yes} of 250, short line ${short}, wrong ${wrong.length}`);
    expect(wrong).toEqual([]);
  });

it('S2 the night the clocks change: how often the two differ', () => {
  const out: string[] = [];
  for (const [zone, at] of [['America/Los_Angeles', '2027-03-08T12:00:00Z'], ['America/Los_Angeles', '2027-03-13T12:00:00Z'], ['Europe/London', '2027-03-21T12:00:00Z']] as const) {
    let differ = 0; let example = '';
    for (let i = 0; i < 200; i++) {
      const [windows, types] = some();
      const said = rule(windows, types);
      if ((!!said.hours && !!said.type) !== offered(windows, types, new Date(at), zone)) { differ += 1; example = JSON.stringify({ windows, types }); }
    }
    out.push(`${zone} ${at} differ ${differ} ${example}`);
  }
  console.log(`LS-DST ${out.join(' || ')}`);
});

it('S3 two windows of an hour that touch, a type of 90: no time is shown, yet the booking check and the coach\u2019s own calendar join them', () => {
  const windows: W[] = [{ id: '1', day_of_week: 1, start_minute: 540, end_minute: 600, session_type_id: null }, { id: '2', day_of_week: 1, start_minute: 600, end_minute: 660, session_type_id: null }];
  const types: T[] = [{ id: 'a', duration_minutes: 90, archived_at: null }];
  const now = new Date('2026-12-25T00:00:00Z');
  const [start, end] = [new Date('2026-12-28T09:00:00Z'), new Date('2026-12-28T10:30:00Z')];
  const base = { coachTimezone: 'UTC', windows, overrides: [], bookings: [] };
  const week = computeCalendar({ ...base, from: new Date('2026-12-28T00:00:00Z'), to: new Date('2026-12-29T00:00:00Z'), shown: [], kinds: types });
  const seen = { page: rule(windows, types), offered: offered(windows, types, now, 'UTC'), bookable: isIntervalBookable({ ...base, from: start, to: end }, start, end), day: week.stretches.filter((s) => s.kind === 'open').map((s) => `${s.start_at} ${s.end_at}`) };
  console.log(`LS-TOUCH ${JSON.stringify(seen)}`);
  expect(seen).toMatchObject({ page: { hours: false, type: true, short: true }, offered: false, bookable: true });
});
