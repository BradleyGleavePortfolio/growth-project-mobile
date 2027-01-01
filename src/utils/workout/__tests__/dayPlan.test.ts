/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * TRAIN-DONE: what the day is, one rule for Train, Home and the plan card. The phone stands in Los Angeles; today is
 * Thursday 2026-12-31, and at 7 in the evening it is Friday already by the server's clock.
 */
import { getTodayString } from '../../date';
import { dayPlan, nextAssignment } from '../nextAssignment';

const THU = '2026-12-31';
const row = (id: string, day: string, extra: object = {}) => ({ id, scheduled_for: `${day}T00:00:00.000Z`, started_at: null as string | null, completed_at: null as string | null, skipped_at: null as string | null, ...extra });
/** Begun and finished on Thursday evening, which is Friday 02:30 and 03:00 for the server. */
const evening = { started_at: '2027-01-01T02:30:00.000Z', completed_at: '2027-01-01T03:00:00.000Z' };
const ids = (rows: ReadonlyArray<ReturnType<typeof row>>, today = THU) => {
  const { lead, next, done } = dayPlan(rows, today);
  return [lead?.id, next?.id, done.map((a) => a.id)];
};

it("today's workout leads; once it is done nothing does, and the next day's is only the next", () => {
  const [thu, fri] = [row('thu', THU), row('fri', '2027-01-01')];
  expect(ids([fri, thu])).toEqual(['thu', 'fri', []]);
  expect(ids([{ ...thu, ...evening }, fri])).toEqual([undefined, 'fri', ['thu']]);
});

it('a missed day never takes the place of a workout that is done', () => {
  expect(ids([row('last-week', '2026-12-22'), row('thu', THU, evening)])).toEqual([undefined, undefined, ['thu']]);
});

it('no workout today: nothing leads, the next one waits; only with none to come the latest missed day does', () => {
  expect(ids([row('tue', '2026-12-29'), row('sun', '2027-01-03')])).toEqual([undefined, 'sun', []]);
  expect(ids([row('tue', '2026-12-29'), row('mon', '2026-12-28')])).toEqual(['tue', undefined, []]);
});

it('two on one day: the second leads after the first', () => {
  expect(ids([row('one', THU, evening), row('two', THU), row('fri', '2027-01-01')])).toEqual(['two', 'fri', ['one']]);
});

it("the day ends at the person's own midnight: Friday's workout done on Thursday evening is done on Thursday", () => {
  jest.useFakeTimers({ now: new Date('2027-01-01T03:07:00.000Z') }); // 7:07 pm on Thursday
  const rows = [row('fri', '2027-01-01', evening), row('sun', '2027-01-03')];
  expect(getTodayString()).toBe(THU);
  expect(ids(rows, getTodayString())).toEqual([undefined, 'sun', ['fri']]);
  jest.setSystemTime(new Date('2027-01-01T08:00:00.000Z')); // midnight
  expect(getTodayString()).toBe('2027-01-01');
  expect(ids(rows, getTodayString())).toEqual([undefined, 'sun', ['fri']]); // Friday's own, and done
  jest.useRealTimers();
});

it('a workout of Wednesday that was sent on Thursday is not of Thursday', () => {
  const sentLate = { started_at: '2026-12-30T20:00:00.000Z', completed_at: '2026-12-31T18:00:00.000Z' };
  expect(ids([row('wed', '2026-12-30', sentLate), row('thu', THU)])).toEqual(['thu', undefined, []]);
});

it("the plan card's Next is the day's workout, else the next one", () => {
  expect(nextAssignment([row('thu', THU, evening), row('fri', '2027-01-01')], THU)?.id).toBe('fri');
  expect(nextAssignment([row('last-week', '2026-12-22'), row('thu', THU, evening)], THU)).toBeNull();
});
