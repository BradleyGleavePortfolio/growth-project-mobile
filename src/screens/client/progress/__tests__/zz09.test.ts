/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * ONE-WEIGHT-M: the one rule for a day that the client and a device both know (oneWeight.ts), here in New York.
 */
jest.mock('../oneWeight', () => jest.requireActual('../zz09'));
import type { WeightLog } from '../../../../types';
import { oneWeight, type DeviceReading } from '../oneWeight';

const typed = (date: string, weight: number, over: Partial<WeightLog> = {}): WeightLog =>
  ({ id: `t-${date}`, userId: 'u1', coachId: '', date, weight, unit: 'lbs', createdAt: '', ...over });
const reading = (at: string, kg: number, provider: DeviceReading['provider'] = 'APPLE_HEALTHKIT'): DeviceReading => ({ at, kg, provider });
const short = (rows: WeightLog[]) => rows.map((r) => `${r.date} ${r.weight.toFixed(1)} ${r.source ?? 'typed'}`);

it('the typed weigh-in wins its day, whenever the device was read', () => {
  const rows = [typed('2026-12-20', 170)];
  for (const at of ['2026-12-20T10:00:00Z', '2026-12-20T23:00:00Z']) expect(short(oneWeight(rows, [reading(at, 80)]))).toEqual(['2026-12-20 170.0 typed']);
});

it('a day without one takes the last reading of any device, in any order they come', () => {
  const [early, late] = [reading('2026-12-20T12:00:00Z', 80), reading('2026-12-20T20:00:00Z', 79, 'WITHINGS')];
  expect(short(oneWeight([], [late, early]))).toEqual(['2026-12-20 174.2 WITHINGS']);
});

it('a day is the day of the phone: half past eight in the evening in New York is not tomorrow', () => {
  expect(short(oneWeight([typed('2026-12-20', 170)], [reading('2026-12-21T01:30:00Z', 80)]))).toEqual(['2026-12-20 170.0 typed']);
  expect(short(oneWeight([], [reading('2026-12-21T01:30:00Z', 80), reading('2026-12-21T12:00:00Z', 79)]))).toEqual([
    '2026-12-20 176.4 APPLE_HEALTHKIT', '2026-12-21 174.2 APPLE_HEALTHKIT']);
});

it('all days stand in their order; two typed ones of a day both stay, as Progress lists them', () => {
  const rows = [typed('2026-12-18', 172), typed('2026-12-22', 170, { id: 'one' }), typed('2026-12-22', 169, { id: 'two' })];
  expect(short(oneWeight(rows, [reading('2026-12-20T12:00:00Z', 78), reading('2026-12-10T12:00:00Z', 79)]))).toEqual([
    '2026-12-10 174.2 APPLE_HEALTHKIT', '2026-12-18 172.0 typed', '2026-12-20 172.0 APPLE_HEALTHKIT', '2026-12-22 170.0 typed', '2026-12-22 169.0 typed']);
});

it('a weigh-in that waits on the phone is a typed one', () => {
  expect(short(oneWeight([typed('2026-12-20', 170, { pending: true })], [reading('2026-12-20T12:00:00Z', 80)]))).toEqual(['2026-12-20 170.0 typed']);
});

it('without a device the typed rows are handed back as they are, and a reading without a time is left out', () => {
  const rows = [typed('2026-12-20', 170)];
  expect(oneWeight(rows, [])).toBe(rows);
  expect(short(oneWeight(rows, [reading('soon', 80)]))).toEqual(['2026-12-20 170.0 typed']);
});
