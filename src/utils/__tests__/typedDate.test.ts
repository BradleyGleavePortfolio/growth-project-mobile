/** US-UNITS-M, points 12 to 14: a date typed as month, day, year, and the day that is sent for it. */
import { isoToTypedDate, typeDate, typedDateToIso } from '../date';

/** Types the keys one after the other from the end of the box; "<" takes one letter away, as the keyboard does. */
const type = (keys: string, from = '') =>
  [...keys].reduce((box, key) => typeDate(key === '<' ? box.slice(0, -1) : box + key, box), from);

it.each([
  ['the slashes come by themselves after the second and the fourth digit', '10052026', '10/05/2026'],
  ['after two digits', '10', '10/'],
  ['after four digits', '1005', '10/05/'],
  ['a slash after one digit puts a 0 before it, for the month', '1/', '01/'],
  ['and for the day', '1/5/2026', '01/05/2026'],
  ['a slash typed where one stands already changes nothing', '10/05/2026', '10/05/2026'],
  ['a slash alone is nothing', '/', ''],
  ['letters are left out', '1a0b', '10/'],
  ['no more than eight digits', '100520267', '10/05/2026'],
])('12: %s', (_name, keys, box) => expect(type(keys)).toBe(box));

it('12: taking digits away works from the end, down to an empty box, and typing goes on from there', () => {
  const steps: string[] = [];
  let box = '10/05/2026';
  while (box) steps.push((box = type('<', box)));
  expect(steps).toEqual(['10/05/202', '10/05/20', '10/05/2', '10/05/', '10/0', '10/', '1', '']);
  expect(type('<<<<<<7/2027', '10/05/2026')).toBe('10/07/2027');
});

it('12: a digit taken away or put in the middle moves no other', () => {
  expect(typeDate('1/05/2026', '10/05/2026')).toBe('1/05/2026');
  expect(typedDateToIso('1/05/2026')).toBeNull(); // unfinished: never another month by itself
  expect(typeDate('12/05/2026', '1/05/2026')).toBe('12/05/2026');
  expect(typeDate('10/0/2026', '10/05/2026')).toBe('10/0/2026');
  expect(typeDate('10/06/2026', '10/0/2026')).toBe('10/06/2026');
});

it('12: a date that is pasted, whole or over another, stands in the form of the box', () => {
  expect(typeDate('10/05/2026')).toBe('10/05/2026');
  expect(typeDate('7/4/2027', '10/05/2026')).toBe('07/04/2027');
  expect(typeDate('07042027')).toBe('07/04/2027');
});

it('14: typed text to the day that is sent, and back', () => {
  expect(typedDateToIso('10/05/2026')).toBe('2026-10-05');
  expect(typedDateToIso('02/29/2028')).toBe('2028-02-29');
  expect(isoToTypedDate('2026-10-05')).toBe('10/05/2026');
  expect(isoToTypedDate('1990-05-12T00:00:00.000Z')).toBe('05/12/1990');
  expect([isoToTypedDate(''), isoToTypedDate('soon')]).toEqual(['', '']);
  for (let d = new Date(Date.UTC(1926, 0, 1)); d.getUTCFullYear() < 2031; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const back = typedDateToIso(type(isoToTypedDate(iso)));
    if (back !== iso) throw new Error(`${iso} came back as ${back}`);
  }
});

it.each(['02/30/2026', '02/29/2026', '13/01/2026', '00/10/2026', '10/00/2026', '10/32/2026', '10/05/202', '10/05/', '10', '', '10/05/0026', '2026-10-05'])(
  '13: "%s" is no date', (box) => expect(typedDateToIso(box)).toBeNull());
