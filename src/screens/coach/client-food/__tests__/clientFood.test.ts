/** FAST-FOOD-M, style B: how many days are asked for, and the widths of the strip. */
import { dateEdge, usableZone, weeksBack, windowFor, WEEKS } from '../clientFood';

it('a week is seven days that end with today', () => {
  expect(['2027-01-02', '2026-12-27', '2026-12-26', '2026-12-20', '2026-12-19'].map((d) => weeksBack(d, '2027-01-02'))).toEqual([0, 0, 1, 1, 2]);
});

it('the days asked for hold the whole strip, also for a client whose day is one behind the server\'s', () => {
  for (let week = 0; week < WEEKS; week += 1) expect(windowFor(week)).toBeGreaterThanOrEqual(7 * week + 7);
  expect([0, 1, 2, 3, 4, 11].map(windowFor)).toEqual([7, 14, 30, 30, 90, 90]);
});

it.each([320, 360, 390, 430])('at %s points wide each of the seven dates is at least 44 wide', (width) => {
  expect((width - 2 * dateEdge(width)) / 7).toBeGreaterThanOrEqual(44);
});

it('a zone the phone cannot use is none', () => {
  expect([usableZone('America/Los_Angeles'), usableZone('Mars/Olympus'), usableZone(''), usableZone(null), usableZone(undefined)]).toEqual(['America/Los_Angeles', null, null, null, null]);
});
