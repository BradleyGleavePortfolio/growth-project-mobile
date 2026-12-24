/** PLAN-DAY-SEND-M: which key goes with which request, what each refusal means, and the kept week after an answer. */
import { keyFor, refusalLine, withDay, type OpenKeys } from '../planSend';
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
  ])('%j ends the change, with its line', (error, named, nameless) => {
    expect([refusalLine(error, 'Jordan'), refusalLine(error, null)]).toEqual([named, nameless]);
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
