/**
 * FAST-FOOD-M (#DYN-E125): "Fasted 13.8 hr" over the first meal after the fast. The hours are the client's own timer,
 * never the time between two meals; the day is the server's, so no zone of the coach's phone moves a line.
 */
import { fastWords, placeFasts } from '../fastBesideMeals';
import type { ClientFast, RecordedFoodEntry } from '../../../api/coachFoodReviewApi';

const fast = (id: string, start_time: string, end_time: string | null, day = '2027-01-02'): ClientFast => ({ id, start_time, end_time, day });
const meal = (type: string, ...saved: (string | undefined)[]) => ({
  type,
  foods: saved.map((logged_at, i): RecordedFoodEntry => ({
    id: `${type}-${i}`, date: '2027-01-02', meal_type: type, quantity_multiplier: 1, logged_at,
    food_item: { name: 'Food', calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1 },
  })),
});
/** Where each fast stands, by id. */
const places = (fasts: ClientFast[], meals: ReturnType<typeof meal>[]) => {
  const { now, over, after } = placeFasts(fasts, meals);
  const ids = (list: ClientFast[]) => list.map((f) => f.id);
  return { now: ids(now), over: Object.fromEntries([...over].map(([type, list]) => [type, ids(list)])), after: ids(after) };
};

describe('the words', () => {
  const now = Date.parse('2027-01-02T17:00:00.000Z');
  it.each([
    ['end minus start, one decimal', '2027-01-02T03:10:00.000Z', '2027-01-02T16:58:00.000Z', 'Fasted 13.8\u00A0hr'],
    ['a whole number keeps its decimal', '2027-01-01T20:00:00.000Z', '2027-01-02T12:00:00.000Z', 'Fasted 16.0\u00A0hr'],
    ['one that runs is counted to now', '2027-01-02T03:12:00.000Z', null, 'Fasting now, 13.8\u00A0hr'],
    ['started by mistake: no line', '2027-01-02T16:00:00.000Z', '2027-01-02T16:02:00.000Z', null],
    ['a phone whose clock is behind: no line, never a minus', '2027-01-02T17:30:00.000Z', null, null],
    ['what cannot be read: no line', 'soon', null, null],
  ])('%s', (_name, start, end, words) => expect(fastWords(fast('f', start, end), now)).toBe(words));
});

describe('the place', () => {
  const ended = fast('night', '2027-01-02T03:10:00.000Z', '2027-01-02T16:58:00.000Z');

  it('stands over the first meal after the end, by when its first food was saved', () => {
    expect(places([ended], [meal('breakfast', '2027-01-02T17:12:30.000Z', '2027-01-02T17:12:00.000Z'), meal('lunch', '2027-01-02T21:05:00.000Z')]))
      .toEqual({ now: [], over: { breakfast: ['night'] }, after: [] });
    // A snack before it, in the night: the line is over breakfast, not over the day's first row.
    expect(places([ended], [meal('breakfast', '2027-01-02T17:12:00.000Z'), meal('snack', '2027-01-02T08:30:00.000Z')]).over).toEqual({ breakfast: ['night'] });
  });

  it('a meal saved just before the timer was stopped is still the meal that broke the fast', () => {
    const meals = (saved: string) => [meal('breakfast', saved), meal('lunch', '2027-01-02T21:05:00.000Z')];
    expect(places([ended], meals('2027-01-02T16:50:00.000Z')).over).toEqual({ breakfast: ['night'] });
    expect(places([ended], meals('2027-01-02T15:50:00.000Z')).over).toEqual({ lunch: ['night'] });
  });

  it('a meal from before the fast began is never the one after it', () => {
    const short = fast('short', '2027-01-03T03:00:00.000Z', '2027-01-03T03:30:00.000Z');
    expect(places([short], [meal('dinner', '2027-01-03T02:45:00.000Z')])).toEqual({ now: [], over: {}, after: ['short'] });
  });

  it('no meal after it, or meals whose time is not known: after the last meal', () => {
    expect(places([ended], [meal('breakfast', '2027-01-02T13:00:00.000Z')])).toEqual({ now: [], over: {}, after: ['night'] });
    expect(places([ended], [meal('breakfast', undefined)])).toEqual({ now: [], over: {}, after: ['night'] });
  });

  it('more than one a day: each at its place, two over one meal the older first, the one that runs on top', () => {
    const meals = [meal('breakfast', '2027-01-02T17:12:00.000Z'), meal('dinner', '2027-01-03T02:10:00.000Z')];
    const noon = fast('noon', '2027-01-02T17:40:00.000Z', '2027-01-03T02:00:00.000Z');
    const runs = fast('runs', '2027-01-03T03:00:00.000Z', null);
    expect(places([runs, noon, ended], meals)).toEqual({ now: ['runs'], over: { breakfast: ['night'], dinner: ['noon'] }, after: [] });
    const early = fast('early', '2027-01-01T20:00:00.000Z', '2027-01-02T03:00:00.000Z');
    expect(places([ended, early], meals).over).toEqual({ breakfast: ['early', 'night'] });
  });

  it('the change of the clock moves no hour: the spring night of March 14 is 12 hours on the timer, 13 on the wall', () => {
    const spring = fast('spring', '2027-03-14T04:00:00.000Z', '2027-03-14T16:00:00.000Z', '2027-03-14'); // 8 PM to 9 AM, Pacific
    expect(fastWords(spring, 0)).toBe('Fasted 12.0\u00A0hr');
  });
});
