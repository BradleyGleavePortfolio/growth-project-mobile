/** PLAN-DAY-SEND-M: which key goes with which request, what each refusal means, and the kept week after an answer. */
import { firstSavedWords, keyFor, laterWords, refusalLine, sentWords, unanswered, withDay, type OpenKeys } from '../planSend';
import type { PlanDay, PlanWeek } from '../planTypes';

const refusal = (status: number, code?: unknown) => ({ response: { status, data: { code, message: 'words of the server' } } });

describe('one key for one request', () => {
  const body = { version: 'v1', note: 'Slow' };
  it('the same request keeps its key while it has no answer, whatever was sent in between', () => {
    const open: OpenKeys = {};
    const first = keyFor(open, 'tue', body);
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const other = keyFor(open, 'tue', { ...body, note: 'Slower' });
    expect([keyFor(open, 'tue', { ...body }), other === first]).toEqual([first, false]);
  });
  it('another day, another version or another change is another request', () => {
    const open: OpenKeys = {};
    const keys = [keyFor(open, 'tue', body), keyFor(open, 'thu', body), keyFor(open, 'tue', { ...body, version: 'v2' }), keyFor(open, 'tue', { version: 'v1', exercises: [{ from: 1 }] })];
    expect(new Set(keys).size).toBe(4);
  });
  it('the later days are part of the request: other days, another key', () => {
    const open: OpenKeys = {};
    const keys = [body, { ...body, also: ['a'] }, { ...body, also: ['a', 'b'] }].map((b) => keyFor(open, 'tue', b));
    expect([new Set(keys).size, keyFor(open, 'tue', { ...body, also: ['a'] })]).toEqual([3, keys[1]]);
  });
  it('a lost request with later days can be asked for: its own key and days, and a version that no day has', () => {
    const open: OpenKeys = {};
    const [lost, own] = [{ ...body, also: ['a'] }, { ...body, also: ['b'] }].map((b) => keyFor(open, 'tue', b));
    keyFor(open, 'tue', body); // this day alone
    keyFor(open, 'thu', { ...body, also: ['a'] });
    expect(unanswered(open, 'tue', own)).toEqual([{ key: lost, body: { ...body, also: ['a'], version: 'asked' } }]);
  });
  it('with nothing open the same words get a new key', () => {
    expect(keyFor({}, 'tue', body)).not.toBe(keyFor({}, 'tue', body));
  });
});

describe('what a refusal means', () => {
  it.each([
    [refusal(409, 'day_changed'), 'This day was changed somewhere else a moment ago. Here it is now. Make your change again.', 'This day was changed somewhere else a moment ago. Here it is now. Make your change again.'],
    [refusal(409, 'day_done'), 'Jordan has finished this workout, so it stays as it was.', 'Your client has finished this workout, so it stays as it was.'],
    [refusal(409, 'day_left_out'), 'Jordan left this day out.', 'Your client left this day out.'],
    [refusal(404, 'not_found'), "This workout is no longer on Jordan's plan.", "This workout is no longer on your client's plan."],
    [refusal(404), "This workout is no longer on Jordan's plan.", "This workout is no longer on your client's plan."],
    // Only adding a saved workout can hear this one: the workout is gone from the library, and the plan is as it was.
    [refusal(404, 'saved_workout_not_found'), 'That saved workout is no longer in your library.', 'That saved workout is no longer in your library.'],
  ])('%j ends the change, with its line', (error, named, nameless) => {
    expect([refusalLine(error, 'Jordan'), refusalLine(error, null)]).toEqual([named, nameless]);
  });
  it('a workout that is gone is named: another one may stand on that day (DECISION 8020845719 on #1176, point 3)', () => {
    expect([refusalLine(refusal(404), 'Jordan', 'Full body A'), refusalLine(refusal(404), null, 'Full body A'), refusalLine(refusal(404), 'Jordan', '')])
      .toEqual(["Full body A is no longer on Jordan's plan.", "Full body A is no longer on your client's plan.", "This workout is no longer on Jordan's plan."]);
  });
  it.each([
    ['no signal', new Error('Network Error')], ['no words', undefined], ['a page of a gateway', { response: { status: 409, data: '<html>' } }],
    ['no body', { response: { status: 409 } }], ['a code nobody knows', refusal(409, 'in_progress')], ['a code that is no text', refusal(409, { code: 'day_done' })],
    ['400', refusal(400, 'day_done')], ['403', refusal(403, 'day_changed')], ['429', refusal(429)], ['500', refusal(500, 'day_done')],
  ])('%s: the change stays', (_, error) => {
    expect(refusalLine(error, 'Jordan')).toBeNull();
  });
});

describe('the kept week', () => {
  const day = (id: string, date: string, name = id) => ({ id, day: date, name }) as unknown as PlanDay;
  const week = { week_start: '2026-10-12', today: '2026-10-13', can: ['save'], days: [day('mon', '2026-10-12'), day('tue', '2026-10-13'), day('push', '2026-10-13'), day('thu', '2026-10-15')] } as PlanWeek;
  const after = (d: PlanDay) => withDay(week, d).days.map((x) => `${x.id} ${x.day.slice(8)} ${x.name}`);
  it('has the day of the answer in its place, and everything else as it was', () => {
    expect(after(day('tue', '2026-10-13', 'new'))).toEqual(['mon 12 mon', 'tue 13 new', 'push 13 push', 'thu 15 thu']);
    expect(withDay(week, day('tue', '2026-10-13', 'new'))).toMatchObject({ week_start: '2026-10-12', today: '2026-10-13', can: ['save'] });
    expect(week.days[1].name).toBe('tue');
  });
  it('follows a day the client has moved: to another day of the week, or out of it', () => {
    expect(after(day('tue', '2026-10-16', 'new'))).toEqual(['mon 12 mon', 'push 13 push', 'thu 15 thu', 'tue 16 new']);
    expect(after(day('tue', '2026-10-20', 'new'))).toEqual(['mon 12 mon', 'push 13 push', 'thu 15 thu']);
  });
  it('a day of another week changes nothing', () => {
    expect(withDay(week, day('other', '2026-10-14'))).toEqual(week);
  });
});

describe('the words about later days (PLAN-DAY-LATER-M)', () => {
  const sees = 'Jordan sees the change the next time this workout opens. Done days and a workout in progress stay as they were.';
  it.each([
    [3, 0, ['This day and 3 later ones are changed.']], [1, 0, ['This day and 1 later one are changed.']], [0, 0, []],
    [3, 1, ['This day and 3 later ones are changed. 1 stays as it was.']], [1, 2, ['This day and 1 later one are changed. 2 stay as they were.']],
    [0, 1, ['1 stays as it was.']], [0, 2, ['2 stay as they were.']],
  ])('%i changed and %i as they were', (later, stayed, lines) => {
    expect(sentWords('Jordan', { later, stayed })).toEqual(['Changed for Jordan', ...lines, sees]);
  });
  it('a change of this day alone says what it said before', () => {
    expect(sentWords('Jordan')).toEqual(['Changed for Jordan', sees]);
  });
  it.each([
    [3, 0, 'Your first change was saved on this day and 3 later ones. Now make the new change again.'],
    [1, 0, 'Your first change was saved on this day and 1 later one. Now make the new change again.'],
    [0, 0, 'Your first change was saved on this day. Now make the new change again.'],
    [2, 1, 'Your first change was saved on this day and 2 later ones. 1 stays as it was. Now make the new change again.'],
    [0, 3, 'Your first change was saved on this day. 3 stay as they were. Now make the new change again.'],
  ])('a lost first tap that was saved, on %i later days with %i as they were, and more in the second', (later, stayed, line) => {
    expect(firstSavedWords({ later, stayed })).toBe(line);
  });
  it('each choice has its name and its count', () => {
    const [name, some] = [(id: string) => `<${id}>`, { ids: ['a', 'b', 'c'], until: '2026-11-03' }];
    const under = '3 later workouts, until Nov 3';
    expect(laterWords({ kind: 'program', weekday: 'Tuesday', ...some }, name)).toEqual({ title: 'Every Tuesday from now on', under });
    expect(laterWords({ kind: 'program', weekday: null, ...some }, name)).toEqual({ title: 'This workout in later weeks', under });
    expect(laterWords({ kind: 'exercise', exercise: 'squat', ...some }, name)).toEqual({ title: 'Every workout with <squat>', under });
    expect(laterWords({ kind: 'exercise', exercise: null, ids: ['a'], until: '2026-11-03' }, name)).toEqual({ title: 'Every workout with these exercises', under: '1 later workout, until Nov 3' });
  });
});
