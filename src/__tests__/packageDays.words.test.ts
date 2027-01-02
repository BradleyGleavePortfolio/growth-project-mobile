/**
 * PACKAGE-DAYS-M: the two rules of a text in a package, whole and without a page: its words (messageWords.ts, the same as the
 * server's src/packages/message-words.ts) and its day and hour (planWords.ts). Each case carries the number of its point.
 */
import type { PackageContent } from '../api/packageContentsApi';

const words = () => jest.requireActual<typeof import('../screens/coach/payments/contents/messageWords')>('../screens/coach/payments/contents/messageWords');
const plan = () => jest.requireActual<typeof import('../screens/coach/payments/contents/planWords')>('../screens/coach/payments/contents/planWords');
const read = (typed: string, name: string | null) => words().wordsToRead(typed, name)?.join('') ?? null;
const refusal = (word: string) => `${word} cannot be filled in. Write {first name} for the client's name, or take the brackets out.`;

type Piece = Pick<PackageContent, 'id' | 'asset_type' | 'cadence_kind' | 'cadence_payload'>;
const text = (id: string, cadence_kind: Piece['cadence_kind'], cadence_payload: Piece['cadence_payload'] = {}): Piece => ({ id, asset_type: 'auto_message', cadence_kind, cadence_payload });
const other = (id: string, cadence_kind: Piece['cadence_kind'], cadence_payload: Piece['cadence_payload'] = {}): Piece => ({ ...text(id, cadence_kind, cadence_payload), asset_type: 'workout_plan' });
const JAN4 = new Date(2027, 0, 4, 9).toISOString();

describe('13: what is saved for the words a coach typed', () => {
  it.each(['{first name}', '{first_name}', '{firstname}', '{name}', '{client name}', '{clientname}', '{client_first_name}', '{{first_name}}', '{ First Name }', '{FIRST NAME}',
    '[name]', '[first name]', '[client name]', '[Name]'])('13: "Hey %s" keeps {first_name}', (typed) => {
    expect(words().wordsToKeep(`Hey ${typed}`)).toEqual({ kept: 'Hey {first_name}', wrong: null });
    expect(words().wordsToShow(`Hey ${typed}`)).toBe('Hey {first name}');
  });
  it.each([['Hey {cleitnname}', '{cleitnname}'], ['{plan name}', '{plan name}'], ['{{plan}}', '{plan}'], ['Hey {name}, {a} and {b}', '{a}']])('13: "%s" is refused for %s', (typed, word) => {
    expect(words().wordsToKeep(typed).wrong).toBe(refusal(word));
  });
  it.each(['[call me]', 'a { b', 'a } b', '{}', '{ }', '[]', 'no brackets at all', '$& and $1'])('13: "%s" stays as typed', (typed) => {
    expect(words().wordsToKeep(typed)).toEqual({ kept: typed, wrong: null });
  });
  it('13: spaces around go; the name has one length on both sides, and what grows past 2,000 is said', () => {
    expect(words().wordsToKeep('  Hello \n').kept).toBe('Hello');
    const ten = '{first name} '.repeat(10).padEnd(2000, 'x');
    expect(words().wordsToKeep(ten)).toMatchObject({ kept: expect.stringMatching(/^[^]{2000}$/), wrong: null });
    expect(words().wordsToKeep('{name}'.padEnd(2000, 'x')).wrong).toBe('Too long by 6 characters. Shorten the message.');
    expect(words().wordsToKeep('{first name} '.repeat(3).padEnd(2001, 'x')).wrong).toBe('Too long by 1 character. Shorten the message.');
  });
  it('13: a row of 2,000 brackets is read at once', () => {
    const start = performance.now();
    words().wordsToKeep('{'.repeat(2000));
    words().wordsToKeep('['.repeat(2000));
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('10: what a client reads', () => {
  it.each([
    ['Hey {first_name}! Today', 'Maya', 'Hey Maya! Today'],
    ['Hey {first_name}! Today', '$&', 'Hey $&! Today'],
    ['Hey {name}', '{first_name}', 'Hey {first_name}'], // put in once, not filled again
    ['Hey {name}', 'x'.repeat(200), `Hey ${'x'.repeat(60)}`],
    ['{name}, {name} and [Name]', 'Ana', 'Ana, Ana and Ana'],
    ['Hey {name}, welcome to {plan name}.', 'Maya', 'Hey Maya, welcome to {plan name}.'],
  ])('10: "%s" for %s', (typed, name, reads) => { expect(read(typed, name)).toBe(reads); });
  it.each([
    ['Hey {first_name}! Today', 'Hey there! Today'],
    ['HEY {first_name}! Today', 'HEY there! Today'],
    ['Hi {first name}, good to have you here.', 'Hi there, good to have you here.'],
    ['Good morning {first_name},', 'Good morning there,'],
    ['{first_name}, how did it go?', 'How did it go?'],
    ['How did it go, {first_name}?', 'How did it go?'],
    ['Well done {first_name}!', 'Well done!'],
    ['{first_name}', 'there'],
    ['{first_name}!', 'there!'],
    ['Good work.\n{first_name}, see you soon.', 'Good work.\nSee you soon.'],
    ['It is {first_name}\'s day today', 'It is day today'],
  ])('10: "%s" for a client without a name', (typed, reads) => { expect(read(typed, null)).toBe(reads); });
  it('10: no name in the words, nothing to show; else every second piece is the name', () => {
    expect(words().wordsToRead('Hello', 'Maya')).toBeNull();
    expect(words().wordsToRead('Hey {name}, hi', 'Maya')).toEqual(['Hey ', 'Maya', ', hi']);
  });
});

describe('3: the name of a text is its first words', () => {
  it.each([
    ['Hey {first_name}, today you might feel pretty sore. If so', 'Hey {first name}, today you might...'],
    ['Forty characters, no more and no less ok', 'Forty characters, no more and no less ok'], // 40
    ['Forty characters and one more, that is it', 'Forty characters and one more, that...'], // 41
    ['Hello there my dear old good friend, you, and me', 'Hello there my dear old good friend...'],
    ['Have a good rest today, all of you. Then see me', 'Have a good rest today, all of you...'],
    ['x'.repeat(60), `${'x'.repeat(37)}...`],
    ['  Two\n\nlines ', 'Two lines'],
    ['Have a wonderful Sunday, my {first_name}, you', 'Have a wonderful Sunday, my...'], // the name is one word
    ['', ''],
  ])('3: "%s"', (kept, name) => {
    expect(words().firstWords(kept)).toBe(name);
    expect(Array.from(words().firstWords(kept)).length).toBeLessThanOrEqual(40);
  });
  it('3: a screen reader hears it without the brackets', () => { expect(words().spoken('Hey {first name}, how did this week go')).toBe('Hey first name, how did this week go'); });
});

describe('8: the name put in at the cursor', () => {
  it.each<[string, number, number, string, string]>([
    ['', 0, 0, '{first name}|', 'an empty box'],
    ['Hey ', 4, 4, 'Hey {first name}|', 'after a space'],
    ['Hey', 3, 3, 'Hey {first name}|', 'after a letter: a space comes before it'],
    ['Hey, today', 3, 3, 'Hey {first name}|, today', 'before a comma'],
    ['Hello', 2, 2, 'He {first name}|llo', 'in the middle of a word'],
    ['Hey you there', 4, 7, 'Hey {first name}| there', 'over marked words'],
    ['Hey {first name}, hi', 8, 8, 'Hey {first name} {first name}|, hi', 'inside a name: behind it, neither breaks'],
    ['Hey [name], hi', 5, 9, 'Hey {first name}|, hi', 'the word inside brackets is marked: the whole goes'],
    ['Hey', 90, 90, 'Hey {first name}|', 'a cursor that is no longer there'],
  ])('8: "%s" at %i to %i', (typed, start, end, after) => {
    const next = words().putName(typed, start, end)!;
    expect(`${next.text.slice(0, next.at)}|${next.text.slice(next.at)}`).toBe(after);
  });
  it('8: past 2,000 nothing goes in', () => {
    expect(words().putName('x'.repeat(1990), 1990, 1990)).toBeNull();
    expect(words().putName(`${'x'.repeat(1987)} `, 1988, 1988)?.text).toHaveLength(2000);
    expect(words().putName(`${'x'.repeat(1988)} `, 1989, 1989)).toBeNull();
  });
});

describe('2: hours and the second line', () => {
  it.each([['09:00', '9 AM'], ['18:30', '6:30 PM'], ['12:00', '12 PM'], ['00:00', '12 AM'], ['00:05', '12:05 AM'], ['23:59', '11:59 PM'], ['09:02', '9:02 AM'], [undefined, '9 AM'], ['25:00', '9 AM']])('2: %s is %s', (at, hour) => {
    expect(plan().hourOf(at)).toBe(hour);
  });
  it.each<[string, Piece]>([
    ['Right away', text('a', 'immediate')],
    ['Day 1 at 9 AM', text('a', 'relative_to_purchase', { offset_days: 0 })],
    ['Day 3 at 6:30 PM', text('a', 'relative_to_purchase', { offset_days: 2, at: '18:30' })],
    ['Day 1', other('a', 'relative_to_purchase', { offset_days: 0 })],
    ['Monday, January 4, 2027 at 5 AM', text('a', 'fixed_calendar', { release_at: JAN4, at: '05:00' })],
    ['Monday, January 4, 2027', other('a', 'fixed_calendar', { release_at: JAN4 })],
    ['On a date', other('a', 'fixed_calendar')],
    ['On a day', other('a', 'relative_to_purchase')],
    ['On completion', text('a', 'on_completion')],
    ['On milestone', other('a', 'on_milestone')],
  ])('2: "%s"', (line, piece) => { expect(plan().timeOf(piece)).toBe(line); });
});

describe('17: an hour of the night', () => {
  it.each([['21:00', '9 PM'], ['23:59', '11:59 PM'], ['00:00', '12 AM'], ['05:00', '5 AM'], ['07:59', '7:59 AM']])('17: at %s the line stands', (at, hour) => {
    expect(plan().quietLine(at)).toBe(`The phone rings at ${hour} too, unless the client picked quiet hours.`);
  });
  it.each(['08:00', '09:00', '12:00', '20:55', '20:59'])('17: at %s it does not', (at) => { expect(plan().quietLine(at)).toBeNull(); });
});

describe('18: one sentence from what is saved', () => {
  it.each<[string | null, Piece]>([
    ['On Day 3 at 9 AM, each client\'s time.', text('a', 'relative_to_purchase', { offset_days: 2, at: '09:00' })],
    ['On Day 1 at 12 AM, each client\'s time.', text('a', 'relative_to_purchase', { offset_days: 0, at: '00:00' })],
    ['On Monday, January 4 at 9 AM, each client\'s time.', text('a', 'fixed_calendar', { release_at: JAN4, at: '09:00' })],
    ['As soon as the client joins.', text('a', 'immediate')],
    ['On Day 2, from the start of the day.', other('a', 'relative_to_purchase', { offset_days: 1 })],
    [null, other('a', 'fixed_calendar', { release_at: JAN4 })], // the row over it names the day
    [null, text('a', 'on_completion')], // the form names the workout
  ])('18: %s', (sentence, piece) => { expect(plan().sentenceOf(piece)).toBe(sentence); });
});

describe('1: the order of days', () => {
  const order = (pieces: Piece[]) => plan().inOrderOfDays(pieces).map(({ id }) => id).join(' ');
  it('1: Right away, the days, the dates, the rest; in a day by hour, what is no text first', () => {
    expect(order([
      other('milestone', 'on_milestone'), text('jan5', 'fixed_calendar', { release_at: new Date(2027, 0, 5, 9).toISOString(), at: '00:00' }), text('day10', 'relative_to_purchase', { offset_days: 9, at: '09:00' }),
      text('day3late', 'relative_to_purchase', { offset_days: 2, at: '18:30' }), text('day3night', 'relative_to_purchase', { offset_days: 2, at: '00:00' }), text('day3', 'relative_to_purchase', { offset_days: 2 }),
      other('day3workout', 'relative_to_purchase', { offset_days: 2 }), text('jan4', 'fixed_calendar', { release_at: JAN4, at: '05:00' }), other('jan4pdf', 'fixed_calendar', { release_at: JAN4 }),
      other('undated', 'fixed_calendar'), text('day1', 'relative_to_purchase', { offset_days: 0, at: '09:00' }), text('now2', 'immediate'), other('now1', 'immediate'),
    ])).toBe('now2 now1 day1 day3workout day3night day3 day3late day10 jan4pdf jan4 jan5 milestone undated');
  });
  it('1: what waits for a piece stays right under it, a row of them too, and moves with it', () => {
    const pieces = [other('w5', 'relative_to_purchase', { offset_days: 4 }), text('after', 'on_completion'), other('after2', 'on_completion'), other('now', 'immediate')];
    expect(order(pieces)).toBe('now w5 after after2');
    expect(pieces.map(({ id }) => id)).toEqual(['w5', 'after', 'after2', 'now']); // the server's list is not touched
    expect(order([text('first', 'on_completion'), other('now', 'immediate')])).toBe('now first');
  });
});

describe('20: sent by hand to those who have the package', () => {
  const now = new Date(2026, 11, 30, 12);
  const today = new Date(2026, 11, 30);
  const evening = text('a', 'relative_to_purchase', { offset_days: 2, at: '18:30' });
  it.each<[string, Piece, Date, string]>([
    ['another day', evening, new Date(2027, 0, 4), 'Goes out at 6:30 PM, each client\'s time.'],
    ['today, its hour still to come', evening, today, 'Goes out at 6:30 PM, each client\'s time.'],
    ['today, its hour gone by', text('a', 'relative_to_purchase', { offset_days: 2, at: '09:00' }), today, 'Goes out now.'],
    ['today, its hour just now', text('a', 'relative_to_purchase', { offset_days: 2, at: '12:00' }), today, 'Goes out now.'],
    ['a Right away text, today', text('a', 'immediate'), today, 'Goes out now.'],
    ['a Right away text, another day', text('a', 'immediate'), new Date(2027, 0, 4), 'Goes out at 9 AM, each client\'s time.'],
  ])('20: %s', (_what, piece, day, line) => { expect(plan().handLine(piece, day, now)).toBe(line); });
  it('20: a Right away text for today goes out now, before nine too', () => {
    expect(plan().handLine(text('a', 'immediate'), today, new Date(2026, 11, 30, 7))).toBe('Goes out now.');
  });
});
