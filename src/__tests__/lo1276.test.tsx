/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react-native';

jest.mock('../services/api', () => ({ __esModule: true, default: {}, coachApi: {}, logApi: {}, profileApi: {} }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureMessage: jest.fn(), addBreadcrumb: jest.fn() }));

import { dateText, formatDate, getTodayString, isoToTypedDate, typeDate, typedDateToIso } from '../utils/date';
import { isValidIsoDate, nextMonday, toIsoDate } from '../api/programsApi';
import { metricMeta } from '../screens/client/wearables/wearablesTheme';
import { one, toLbs, toUnit } from '../screens/client/progress/progressV2';
import { formatHeight } from '../lib/consultation/copy';
import { buildProfileRows } from '../screens/client/profileDisplay';
import { describeChange, plannedDay } from '../screens/client/copilot/pathChangeWords';
import { refusedView } from '../components/workout/RefusedWorkoutCard';
import BodyCard from '../screens/client/wearables/cards/BodyCard';
import WeightTrendChartDark from '../components/progress/WeightTrendChartDark';
import * as fs from 'fs';

const ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const say = (line: string) => fs.writeSync(2, `LO1276 [${ZONE}] ${line}\n`);
const type = (keys: string, from = '') => [...keys].reduce((box, key) => (key !== '<' && box.length >= 10 ? box : typeDate(key === '<' ? box.slice(0, -1) : box + key, box)), from);
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

describe(ZONE, () => {
  it('dates typed or pasted: the day that was typed, or none, never another one', () => {
    const wrong: string[] = []; const refused: Record<string, number> = {}; let good = 0;
    for (const sep of ['/', '-', '.', ' ', ', ', '']) for (const pad of [true, false]) for (const year of ['2026', '26']) {
      for (let m = 1; m <= 13; m++) for (let d = 1; d <= 32; d++) {
        const text = [pad ? String(m).padStart(2, '0') : m, pad ? String(d).padStart(2, '0') : d, year].join(sep);
        const real = iso(2026, m, d); const valid = isValidIsoDate(real);
        for (const [how, box] of [['typed', type(text)], ['pasted', typeDate(text.slice(0, 10), '10/05/2026')], ['pasted into none', typeDate(text.slice(0, 10), '')]]) {
          const got = typedDateToIso(box);
          if (got === null) { const k = `${how} "${sep}" pad ${pad} year ${year}`; refused[k] = (refused[k] ?? 0) + (valid ? 1 : 0); } else if (!valid || got !== real) wrong.push(`${how} ${text} -> ${box}`); else good += 1;
        }
      }
    }
    say(`typed or pasted: ${good} right, ${wrong.length} wrong: ${wrong.slice(0, 12).join('; ')}`);
    say(`refused though a real date was meant: ${JSON.stringify(refused)}`);
    say(['5/10/2026', '13/01/2026', '2/29/2027', '1/5/26', '5 10 2026', '5-10-2026', '2026-10-05', '02/29/2028'].map((t) => `${t}: typed ${type(t)} = ${typedDateToIso(type(t))}`).join('; '));
    expect(wrong.filter((w) => !w.includes('" "'))).toEqual([]);
  });

  it('the keyboard runs ahead of the page: the box still ends with what was typed', () => {
    for (const keys of ['10052026', '10/05/2026', '1/5/2026']) {
      let box = ''; let raw = '';
      for (const k of keys) { raw += k; box = typeDate(raw, box); }
      say(`ahead ${keys} -> ${box}`);
      expect(typedDateToIso(box)).toBe(keys === '1/5/2026' ? '2026-01-05' : '2026-10-05');
    }
  });

  it('every day of 2026 to 2028: pill, box, what is sent and what is written name one day', () => {
    for (let n = 0; n < 1096; n++) {
      const at = new Date(2026, 0, 1 + n, 12); const day = toIsoDate(at);
      const box = isoToTypedDate(day);
      expect(typedDateToIso(type(box.replace(/\//g, '')))).toBe(day);
      expect(typedDateToIso(isoToTypedDate(toIsoDate(nextMonday(at))))).toBe(toIsoDate(nextMonday(at)));
      const words = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      expect(formatDate(day)).toBe(words);
      for (const saved of [`${day}T00:00:00.000Z`, `${day}T00:00:00Z`, day]) expect(plannedDay(saved)).toBe(dateText(at, 'shortDay'));
      expect(refusedView({ date: day, exercises: [] }).longDate).toBe(words);
    }
  });

  it('at midnight and over the change of clocks today keeps its day', () => {
    for (const [y, m, d] of [[2026, 9, 14], [2026, 10, 1], [2026, 2, 8], [2027, 0, 1], [2026, 11, 31]]) for (const [h, min] of [[0, 0], [0, 30], [2, 30], [23, 30], [23, 59]]) {
      jest.useFakeTimers({ now: new Date(y, m, d, h, min) });
      expect([getTodayString(), toIsoDate(new Date())]).toEqual([iso(y, m + 1, d), iso(y, m + 1, d)]);
      expect(formatDate(getTodayString())).toBe(dateText(new Date(), 'longDay'));
      jest.useRealTimers();
    }
  });

  it('a program day, saved as 12:00 UTC', () => {
    const c = describeChange({ kind: 'move_session', assignment_id: 'a', workout: 'Legs', from_at: '2026-11-01T12:00:00.000Z', to_at: '2026-11-02T12:00:00.000Z' } as never);
    say(`noon UTC: ${c.from} to ${c.to}`);
  });

  it('weights 40.0 to 1,500.0 lb and every 0.05 kg: one number on the card, Progress and the chart', () => {
    const f = metricMeta('BODY_WEIGHT_KG').format;
    for (let n = 400; n <= 15000; n++) { const lb = n / 10; const kg = toUnit(lb, 'kg'); expect(f(kg, 'kg')).toBe(`${lb.toFixed(1)} lb`); expect(toLbs(kg, 'kg').toFixed(1)).toBe(lb.toFixed(1)); }
    let off = 0; const first: string[] = [];
    for (let n = 1800; n <= 68000; n++) { const lb = toLbs(n / 100, 'kg'); if (one(lb) !== lb.toFixed(1)) { off++; if (first.length < 5) first.push(`${n / 100}`); } }
    say(`hundredths of a kg where the large number and the chart differ: ${off} ${first.join(' ')}`);
  });

  it('heights: every inch from 36 to 98 as the sign-up saves it, and every tenth of a cm, on Profile', () => {
    const row = (height_cm: number) => buildProfileRows(null, { height_cm }).find((r) => r.label === 'Height')?.value;
    for (let i = 36; i <= 98; i++) expect(row(Math.round(i * 2.54 * 10) / 10)).toBe(`${Math.floor(i / 12)} ft ${i % 12} in`);
    for (let n = 900; n <= 2500; n++) expect(formatHeight(n / 10, 'imperial')).toMatch(/^[2-8] ft (\d|10|11) in$/);
    expect([167.6, 182.5, 180.34].map(row)).toEqual(['5 ft 6 in', '6 ft 0 in', '5 ft 11 in']);
  });

  it('one weigh-in of 176.8 lb, saved in kilograms: the card and the chart', async () => {
    const x = Date.UTC(2026, 9, 14); const kg = toUnit(176.8, 'kg');
    const s = { metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: 'APPLE_HEALTHKIT', sample_count: 1, samples: [], buckets: [{ bucket_start: new Date(x).toISOString(), bucket_end: new Date(x + 86_400_000).toISOString(), agg: kg, count: 1 }] };
    const card = await render(<BodyCard weightSeries={s as never} bodyFatSeries={undefined} tone="warm" />);
    expect(card.getByText('176.8 lb')).toBeTruthy();
    await card.unmount();
    await render(<WeightTrendChartDark data={[{ x, y: toLbs(kg, 'kg') }]} period="30D" through={x} testID="c" />);
    expect(within(screen.getByTestId('c')).getByLabelText('First weigh-in, 176.8 lb, Oct 14. This is your starting point.')).toBeTruthy();
  });
});
