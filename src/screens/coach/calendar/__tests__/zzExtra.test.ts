import { cutThisWeek, offLine, spokenDay, type Week } from '../hoursWeek';

it('a part of every window is never all day', () => {
  const day = [{ start: 540, end: 720 }, { start: 780, end: 1020 }];
  const week: Week = [day, day, day, day, day, [], []];
  const list = [{ id: 'o', coach_id: 'c', date: '2026-12-24', start_minute: 660, end_minute: 840, kind: 'block' as const, note: null }];
  const cut = cutThisWeek(week, list as never, '2026-12-23');
  expect(offLine(week, cut)).toBe('Off this week: Thu 11 AM to 12 PM and 1 PM to 2 PM');
  expect(spokenDay(3, day, cut[3])).toBe('Thursday: 9 AM to 12 PM and 1 PM to 5 PM. Off this week 11 AM to 12 PM and 1 PM to 2 PM.');
});
