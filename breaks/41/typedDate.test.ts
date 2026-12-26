/** US-UNITS-M, points 12 to 14: a date typed as month, day, year, and the day that is sent for it. */
jest.mock('../../src/utils/date', () => jest.requireActual('./date'));
import { phoneBox } from '../../src/testSupport/phoneBox';
import { isoToTypedDate, typeDate, typedDateToIso } from '../../src/utils/date';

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
  expect(typedDateToIso('1/05/2026')).toBe('2026-01-05'); // as it is read (DECISION after round 1, 2)
  expect(typeDate('12/05/2026', '1/05/2026')).toBe('12/05/2026');
  expect(typeDate('10/0/2026', '10/05/2026')).toBe('10/0/2026');
  expect(typeDate('10/06/2026', '10/0/2026')).toBe('10/06/2026');
});

it('12: a date that is pasted, whole or over another, stands in the form of the box', () => {
  expect(typeDate('10/05/2026')).toBe('10/05/2026');
  expect(typeDate('7/4/2027', '10/05/2026')).toBe('07/04/2027');
  expect(typeDate('07042027')).toBe('07/04/2027');
});

/** What a person reads in a box: a full real date, with or without zeros. */
const read = (text: string) => {
  const [m, d, y] = text.split('/');
  return /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text) ? typedDateToIso(`${m.padStart(2, '0')}/${d.padStart(2, '0')}/${y}`) : null;
};

it.each(['end', 'kept'] as const)('12: a part that is taken away and typed anew is the date a plain box of ten letters holds, or none (cursor after an answer: %s)', (after) => {
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
  const both = (list: string[]) => [...list.map((n) => n.padStart(2, '0')), ...list.filter((n) => n.length < 2)];
  const parts = [[0, 2, both(upTo(12))], [3, 5, both(upTo(31))], [6, 10, ['1999', '2025', '2026', '2027', '2028', '2030']]] as const;
  const wrong: string[] = [];
  let held = 0;
  for (const date of ['10/05/2026', '01/11/2026', '11/11/2026', '10/10/2026', '12/31/2026', '02/28/2027', '03/01/2026']) {
    parts.forEach(([from, to, news], part) => news.forEach((anew) => {
      const ways: [number, number, string][] = [[from, to, anew], [from, to, `<${anew}`]];
      for (let at: number = from; at <= to; at += 1) ways.push([at, at, `<${anew}`], [at, at, `<<${anew}`]);
      const meant = read(date.split('/').map((old, i) => (i === part ? anew : old)).join('/'));
      for (const [a, b, keys] of ways) {
        const plain = read(phoneBox(date, 10).at(a, b).put(...keys).text());
        const box = phoneBox(date, 10, typeDate, after).at(a, b).put(...keys).text();
        const sent = typedDateToIso(box);
        if (plain) held += 1;
        if (plain ? sent !== plain : sent && sent !== meant) wrong.push(`${date}, ${a} to ${b}, keys ${keys}: the box holds ${box}, sent ${sent}`);
      }
    }));
  }
  expect(held).toBeGreaterThan(2000);
  expect([wrong.length, wrong.slice(0, 5)]).toEqual([0, []]);
});

it('12: a key that changes a date where it stands leaves the text as the keyboard put it', () => {
  // [what stood in the box, what the keyboard made of it]
  for (const [prev, next] of [
    ['10//2026', '10/1/2026'], // the first digit of a new day
    ['7/05/2026', '7/16/2026'], // two digits pasted over the day, beside a month of one digit
    ['10/05/2026', '1005/2026'], // a slash taken away
    ['1005/2026', '10052026'], // and the other one
    ['10/05/', '1005/'], // a slash taken away while the year is empty
    ['105/2026', '1015/2026'], // a digit where the slash is missing
    ['1052026', '10152026'], // and where both are
    ['1/', '1'], // a slash that did not come by itself goes alone
    ['1/05/202', '1/05/2026'], // the last digit of the year, beside a month of one digit
  ]) expect(typeDate(next, prev)).toBe(next);
});

it('12: after a slash was taken away and the rest from the end, the slashes come by themselves again', () => {
  for (const [away, keys] of [['<<<<<', '2026'], ['<<<<<<', '52026'], ['<<<<<<<', '052026'], ['<<<<<<<<<', '10052026']]) {
    expect(phoneBox('10/05/2026', 10, typeDate).at(3).put('<').at(9).put(...away, ...keys).text()).toBe('10/05/2026');
  }
  expect(phoneBox('10/05/2026', 10, typeDate).at(6).put('<').at(9).put(...'<<<<2026').text()).toBe('10/05/2026');
  expect(typeDate('10/05/', '10/05')).toBe('10/05/'); // the slash typed by hand
  // The 0 of the month taken away, then the day and the year typed anew from the end.
  expect(phoneBox('10/05/2026', 10, typeDate).at(2).put('<').at(9).put(...'<<<<<<072027').text()).toBe('1/07/2027');
});

it('12: a sign typed where a slash was taken away is a slash again', () => {
  for (const sign of '/-.') expect(phoneBox('10/05/2026', 10, typeDate).at(3).put('<', sign).text()).toBe('10/05/2026');
  // C1 of the LO audit of growth-project-mobile#1276: only the sign becomes a slash; the digits beside it stay as they stand.
  expect(typeDate('1-5/2026', '15/2026')).toBe('1/5/2026');
  for (const sign of '/-.') expect(phoneBox('1/5/2026', 10, typeDate).at(2).put('<', sign).text()).toBe('1/5/2026');
  // The 0 and the slash before the 5 taken away, then a slash and 15 typed: the box is not full after the slash.
  expect(phoneBox('10/05/2026', 10, typeDate).at(4).put('<', '<', '/', '1', '5').text()).toBe('10/15/2026');
});

it('12: digits typed faster than the box answers get their slashes', () => {
  // The phone still shows its own text, without the slashes, when the next key comes.
  const boxes: string[] = [];
  for (const text of ['1', '10', '100', '1005', '10052', '100520', '1005202', '10052026']) boxes.push(typeDate(text, boxes[boxes.length - 1]));
  expect(boxes).toEqual(['1', '10/', '10/0', '10/05/', '10/05/2', '10/05/20', '10/05/202', '10/05/2026']);
  expect(typeDate('10/052', '10/05/')).toBe('10/05/2');
  expect(typeDate('10/', '10/')).toBe('10/'); // a slash typed while the box puts its own
});

it.each([
  ['10/05/2026', '10/05/2026'], ['7/4/2027', '07/04/2027'], [' 7/4/2027', '07/04/2027'], ['7-4-2027', '07/04/2027'], ['07.04.2027', '07/04/2027'],
  ['07042027', '07/04/2027'], ['10052026', '10/05/2026'], ['10-5-2026', '10/05/2026'], // the last two share digits with the date they replace
  ['7/4/2027 9:00', '07/04/2027'], ['10/05/2026 14:00', '10/05/2026'], ['07042027 9:00', '07/04/2027'],
])('12: "%s" pasted, into an empty box or over a date, is %s, without the time', (paste, box) => {
  expect(phoneBox('', 10, typeDate).put(paste).text()).toBe(box);
  expect(phoneBox('10/05/2026', 10, typeDate).at(0, 10).put(paste).text()).toBe(box);
});

it.each(['5/1/26 10:00', '5/1/26', '070427 1000', '2026-10-05T14:00', 'Oct 5, 2026', '10152026123', '10 5 2026'])(
  '12: "%s" pasted stays as it is and is no date: the time never becomes a year', (paste) => {
    for (const box of [phoneBox('', 10, typeDate).put(paste), phoneBox('10/05/2026', 10, typeDate).at(0, 10).put(paste)]) {
      expect(box.text()).toBe(paste.slice(0, 10));
      expect(typedDateToIso(box.text())).toBeNull();
    }
  });

it('13: one digit or two never makes the difference', () => {
  expect(['10/5/2026', '10/05/2026', '1/5/2026', '01/5/2026', '1/05/2026'].map(typedDateToIso)).toEqual(['2026-10-05', '2026-10-05', '2026-01-05', '2026-01-05', '2026-01-05']);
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

it.each(['02/30/2026', '02/29/2026', '13/01/2026', '00/10/2026', '10/00/2026', '10/32/2026', '10/05/202', '10/05/', '10', '', '10/05/0026', '2026-10-05', '2/30/2026', '1/5/26', '10/5/20261', '/5/2026', '10//2026', '1005/2026', '110/5/2026'])(
  '13: "%s" is no date', (box) => expect(typedDateToIso(box)).toBeNull());
