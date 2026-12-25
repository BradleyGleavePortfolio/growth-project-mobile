/** LS round 1 on US-UNITS-M: numbers there and back, typed dates, days in every zone. Run once per zone and phone language. */
import * as fs from 'fs';
import * as path from 'path';
import { metricMeta } from '../screens/client/wearables/wearablesTheme';
import { dayLabel } from '../screens/client/wearables/MetricDetailScreen';
import { one, toLbs, toUnit } from '../screens/client/progress/progressV2';
import { buildProfileRows } from '../screens/client/profileDisplay';
import { dateText, dateTimeText, formatDate, isoToTypedDate, typeDate, typedDateToIso } from '../utils/date';
import { plannedDay } from '../screens/client/copilot/pathChangeWords';
import { isValidIsoDate, toIsoDate } from '../api/programsApi';

jest.mock('../services/api', () => ({ __esModule: true, default: {}, coachApi: {}, logApi: {}, profileApi: {} }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureMessage: jest.fn(), addBreadcrumb: jest.fn() }));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const two = (n: number) => String(n).padStart(2, '0');

it(`names the phone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}, ${Intl.DateTimeFormat().resolvedOptions().locale}, ${Intl.DateTimeFormat().resolvedOptions().calendar}`, () => undefined);

it('A3: 40.0 to 1,500.0 lb by a tenth, kept as kilograms, read the same on Health and on Progress', () => {
  const f = metricMeta('BODY_WEIGHT_KG').format;
  const wrong: string[] = [];
  for (let n = 400; n <= 15000; n += 1) {
    const kg = toUnit(n / 10, 'kg');
    const want = `${(n / 10).toFixed(1)} lb`;
    if (f(kg, 'kg') !== want || `${one(toLbs(kg, 'kg'))} lb` !== want || f(Number(kg.toFixed(4)), 'kg') !== want) wrong.push(want);
  }
  expect(wrong).toEqual([]);
});

it('A4: each inch from 36 to 98 and saved numbers with a point: never 12 inches, never another foot', () => {
  const at = (height_cm: number) => buildProfileRows(null, { height_cm }).find((r) => r.label === 'Height')?.value;
  for (let i = 36; i <= 98; i += 1) {
    const want = `${Math.floor(i / 12)} ft ${i % 12} in`;
    expect([at(i * 2.54), at(Math.round(i * 25.4) / 10)]).toEqual([want, want]);
  }
  expect([167.6, 182.5, 180.34, 182.88].map(at)).toEqual(['5 ft 6 in', '6 ft 0 in', '5 ft 11 in', '6 ft 0 in']);
  for (let mm = 900; mm <= 2500; mm += 1) expect(at(mm / 10)).not.toMatch(/12 in$/);
});

it('A5: every way to write a day, pasted or typed key by key, is that day month first or no day at all', () => {
  const wrong: string[] = [];
  const keys = (t: string) => [...t].reduce((box, k) => (box.length >= 10 ? box : typeDate(box + k, box)), '');
  for (let t = Date.UTC(2026, 0, 1); t <= Date.UTC(2028, 1, 29); t += 86_400_000) {
    const d = new Date(t);
    const [y, m, day] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
    const iso = d.toISOString().slice(0, 10);
    for (const sep of ['/', '-', '.', ' ', ' / ', '']) {
      for (const text of [[m, day, y], [two(m), two(day), y], [m, two(day), y], [two(m), day, y], [m, day, y % 100], [two(m), two(day), y % 100]].map((p) => p.join(sep))) {
        for (const box of [typeDate(text.slice(0, 10)), typeDate(text.slice(0, 10), '10/19/2026'), keys(text)]) {
          const got = typedDateToIso(box);
          if (got !== null && got !== iso) wrong.push(`${JSON.stringify(text)} -> ${box} -> ${got}`);
        }
      }
    }
    if (typedDateToIso(isoToTypedDate(iso)) !== iso || !isValidIsoDate(iso)) wrong.push(iso);
  }
  expect(wrong.slice(0, 20)).toEqual([]);
});

it('A5: the dates of the order', () => {
  const day = (t: string) => typedDateToIso(typeDate(t));
  expect(['5/10/2026', '13/01/2026', '2/29/2027', '1/5/26', '5-10-2026', ' 5/10/2026', '2/29/2028', '2026-10-05'].map(day))
    .toEqual(['2026-05-10', null, null, null, '2026-05-10', '2026-05-10', '2028-02-29', null]);
});

it('A8: each day of three years is the same day here: food day, Health, a planned workout, a moment around midnight', () => {
  const wrong: string[] = [];
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2029, 0, 1); t += 86_400_000) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    const [mo, n, w] = [MONTHS[d.getUTCMonth()], d.getUTCDate(), DAYS[d.getUTCDay()]];
    const short = `${w.slice(0, 3)}, ${mo.slice(0, 3)} ${n}`;
    if (formatDate(iso) !== `${w}, ${mo} ${n}`) wrong.push(`food ${iso} ${formatDate(iso)}`);
    if (dayLabel(t, true) !== short || dayLabel(t + 86_399_999, true) !== short) wrong.push(`health ${iso}`);
    if (plannedDay(d.toISOString()) !== short || plannedDay(iso) !== short) wrong.push(`plan ${iso} ${plannedDay(d.toISOString())}`);
    for (const [h, m] of [[0, 30], [12, 0], [23, 30]]) {
      const at = new Date(d.getUTCFullYear(), d.getUTCMonth(), n, h, m);
      if (toIsoDate(at) === iso && dateText(at, 'shortDay') !== short) wrong.push(`moment ${iso} ${h}:${m}`);
    }
  }
  expect(wrong.slice(0, 10)).toEqual([]);
});

it('A8: the server moves a plain day to 12:00 UTC (copilot-turn.ts): both ends name their day in the United States', () => {
  if (!/^America\/(Los_Angeles|New_York)|Honolulu/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return;
  expect([plannedDay('2026-10-15T00:00:00.000Z'), plannedDay('2026-10-16T12:00:00.000Z'), plannedDay('2026-11-02T12:00:00.000Z')]).toEqual(['Thu, Oct 15', 'Fri, Oct 16', 'Mon, Nov 2']);
});

it('a clock is always 12 hours, with a plain space, whatever the phone says', () => {
  expect([[0, 5], [9, 5], [12, 0], [23, 59]].map(([h, m]) => dateTimeText(new Date(2026, 9, 14, h, m))))
    .toEqual(['October 14 at 12:05 AM', 'October 14 at 9:05 AM', 'October 14 at 12:00 PM', 'October 14 at 11:59 PM']);
});

it('the places left with a day before the month, or a bare ISO day, in words a person can reach (a list, not a verdict)', () => {
  const src = path.join(__dirname, '..');
  expect(fs.readFileSync(path.join(src, 'screens/coach/client-detail/ProgressTab.tsx'), 'utf8')).toContain('<Text style={styles.logMeal}>{log.date}</Text>');
  expect(fs.readFileSync(path.join(src, 'screens/client/ReportScreen.tsx'), 'utf8')).toContain('<Text style={styles.weightDate}>{w.date}</Text>');
  expect(fs.readFileSync(path.join(src, 'screens/coach/programs/ProgramHistoryScreen.tsx'), 'utf8')).toContain('{r.start_date.slice(0, 10)} to {r.end_date.slice(0, 10)}');
});
