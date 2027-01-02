/** FIRST-WEEK-HOME: which day of the first week it is, and the one thing of that day. */
import { weekDay, weekStep, type WeekKept, type WeekNow } from '../firstWeek';

const MON = '2027-01-04';
const at = (n: number) => `2027-01-${String(3 + n).padStart(2, '0')}`;
const kept = (over: Partial<WeekKept> = {}): WeekKept => ({ from: MON, asked: {}, ...over });
const NOTHING = { weight: true, checkin: true, connect: true, habits: true };
const now = (over: Partial<WeekNow> = {}): WeekNow => ({ meal: 'next', missing: NOTHING, sure: false, ...over });

describe('weekDay', () => {
  it('counts the seven days by the calendar, over the end of a month and the turn of the clocks, and ends', () => {
    expect([1, 2, 7, 8].map((n) => weekDay(MON, at(n)))).toEqual([1, 2, 7, null]);
    expect(weekDay('2027-02-27', '2027-03-02')).toBe(4);
    expect(weekDay('2027-03-12', '2027-03-15')).toBe(4); // the night of March 14 has 23 hours
    expect(weekDay(MON, '2027-01-03')).toBeNull(); // a phone whose date is behind
  });
});

describe('weekStep', () => {
  it('a workout left today is the one thing, whatever else is missing; once it is done the day is done', () => {
    expect(weekStep(kept(), at(2), now({ workout: 'left' }))).toBe('workout');
    expect(weekStep(kept(), at(2), now({ workout: 'done' }))).toBe('done');
  });

  it('without a workout: one new thing a day, in this order, each on one day only', () => {
    const asked: WeekKept['asked'] = {};
    const days = [1, 2, 3, 4, 5, 6].map((n) => {
      const step = weekStep(kept({ asked: { ...asked } }), at(n), now());
      if (step && step !== 'reading' && step !== 'workout' && step !== 'done') asked[step] = at(n);
      return step;
    });
    expect(days).toEqual(['meal', 'weight', 'checkin', 'connect', 'habits', null]);
  });

  it('what is there already is never asked', () => {
    expect(weekStep(kept({ asked: { meal: at(1) } }), at(2), now({ missing: { ...NOTHING, weight: false } }))).toBe('checkin');
    expect(weekStep(kept({ asked: { meal: at(1) } }), at(2), now({ missing: { weight: false, checkin: false, connect: false, habits: false } }))).toBeNull();
  });

  it('the thing of the day stays the whole day, is done when it is there, and stays done', () => {
    const asked = { meal: at(1), weight: at(2) };
    expect(weekStep(kept({ asked }), at(2), now())).toBe('weight');
    expect(weekStep(kept({ asked }), at(2), now({ missing: {} }))).toBe('weight');
    expect(weekStep(kept({ asked }), at(2), now({ missing: { ...NOTHING, weight: false } }))).toBe('done');
    expect(weekStep(kept({ asked, done: at(2) }), at(2), now({ missing: {} }))).toBe('done');
  });

  it('"Not now" ends the asking for that day, and the next day brings the next thing', () => {
    const put = kept({ asked: { meal: at(1), weight: at(2) }, off: at(2) });
    expect(weekStep(put, at(2), now())).toBeNull();
    expect(weekStep(put, at(3), now())).toBe('checkin');
  });

  it('waits for a read that may still say that it is there; once it has waited long enough it takes what it knows', () => {
    const second = kept({ asked: { meal: at(1) } });
    expect(weekStep(second, at(2), now({ missing: { checkin: true } }))).toBe('reading');
    expect(weekStep(second, at(2), now({ missing: { checkin: true }, sure: true }))).toBe('checkin');
    expect(weekStep(second, at(2), now({ missing: {}, sure: true }))).toBeNull();
  });

  it('names a meal only while the button does, and a meal eaten is the meal', () => {
    expect(weekStep(kept(), at(1), now({ meal: undefined }))).toBe('weight');
    expect(weekStep(kept({ asked: { meal: at(1) } }), at(1), now({ meal: 'eaten' }))).toBe('done');
    expect(weekStep(kept({ asked: { meal: at(1) } }), at(1), now({ meal: undefined }))).toBeNull();
    expect(weekStep(kept(), at(1), now({ meal: 'eaten' }))).toBe('meal'); // asked and done with the same look: the day is done
  });
});
