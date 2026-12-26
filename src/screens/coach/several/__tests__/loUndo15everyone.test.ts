jest.mock('../../broadcasts/broadcastFormat', () => jest.requireActual('../../broadcasts/broadcastFormat.lo15everyone'));
/** SEVERAL-PICK-M: the plain rules. The number in a case's name is the point of the order it holds. */
import { narrowRoster } from '../../../../utils/coach/clientLookup';
import type { RosterClient } from '../../../../utils/coach/clientRoster';
import { describeAudience, segmentFor } from '../../broadcasts/broadcastFormat';
import { closedLine, doneLine, goneLine, namesLine, nextButton, outOfSight, shortNames } from '../several';

const c = (id: string, name: string, email = `${id}@example.com`) => {
  const [firstName, ...rest] = name.split(' ');
  return { id, firstName, lastName: rest.join(' '), email, activity: { lastActiveOn: null, checkInsToReview: 0 } } as unknown as RosterClient;
};

it('2, 3: one rule narrows the list and the picking: a chip, typed words and a filter word together', () => {
  const [ben, ana] = [c('1', 'Ben Carter'), c('2', 'Ana Lopez')];
  const both = (q: string, chip: 'messages' | null) => { const n = narrowRoster(q, chip, { 1: 2 }); return [n.narrowing, [ben, ana].filter(n.matches).map((x) => x.id)]; };
  expect(both('', null)).toEqual([false, ['1', '2']]);
  expect(both('ana', null)).toEqual([true, ['2']]);
  expect(both('', 'messages')).toEqual([true, ['1']]);
  expect(both('messages ana', null)).toEqual([true, []]);
  expect(both('new', 'messages')).toEqual([true, []]); // Ben has a message and is not new: both hold
  expect(narrowRoster('messages', 'messages', {}).filters).toEqual(['messages']);
});

it('4: who is out of sight is counted', () => {
  expect([outOfSight(1), outOfSight(2)]).toEqual(['1 more is picked but not shown.', '2 more are picked but not shown.']);
});

it('6: the foot waits for a pick and stops over 200', () => {
  expect([0, 1, 4, 200, 201].map(nextButton)).toEqual([
    { label: 'Pick clients first', ready: false }, { label: 'Next, 1 client', ready: true }, { label: 'Next, 4 clients', ready: true },
    { label: 'Next, 200 clients', ready: true }, { label: 'Pick 200 clients or fewer.', ready: false },
  ]);
});

it('7: up to four are named, from five on two and the number', () => {
  expect(namesLine(['Maya'])).toBe('Maya');
  expect(namesLine(['Maya', 'Ben', 'Ana', 'Omar'])).toBe('Maya, Ben, Ana and Omar');
  expect(namesLine(['Maya', 'Ben', 'Ana', 'Omar', 'Theo', 'a', 'b', 'c', 'd'])).toBe('Maya, Ben and 7 more');
  expect(namesLine(['Maya', 'Ben'], 3)).toBe('Maya, Ben and 1 more'); // one whose name is not known
  expect(namesLine([], 2)).toBe('2 clients');
});

it('7: two with one first name get the whole name, two with one whole name the email, and nobody is nameless', () => {
  const names = (...list: RosterClient[]) => [...shortNames(list).values()];
  expect(names(c('1', 'Sam Lee'), c('2', 'Sam Okafor'), c('3', 'Ana Lopez'))).toEqual(['Sam Lee', 'Sam Okafor', 'Ana']);
  expect(names(c('1', 'Sam Lee'), c('2', 'sam lee'))).toEqual(['Sam Lee (1@example.com)', 'sam lee (2@example.com)']);
  expect(names(c('1', ''), c('2', '', ''))).toEqual(['1@example.com', 'Unnamed client']);
});

it('8: the picked go out as one rule of ids, and the list of broadcasts says whom', () => {
  const four = segmentFor({ kind: 'client', values: ['a', 'b', 'c', 'd'] });
  expect(four).toEqual({ match: 'all', rules: [{ field: 'client', op: 'in', values: ['a', 'b', 'c', 'd'] }] });
  expect(describeAudience(four)).toBe('4 clients you picked');
  expect(describeAudience(segmentFor({ kind: 'client', values: ['a'] }))).toBe('1 client you picked');
});

it('8: a client rule without ids stays a rule, which the server refuses: never everyone', () => {
  expect(segmentFor({ kind: 'client', values: [] })).toEqual({ match: 'all', rules: [{ field: 'client', op: 'in', values: [] }] });
  expect(segmentFor({ kind: 'all', values: [] })).toEqual({ match: 'all', rules: [] });
});

it('5: a name is compared with the whole list, not with the picked alone', () => {
  const [baker, stone, cleo] = [c('1', 'Bea Baker'), c('2', 'bea Stone'), c('3', 'Cleo Ray')];
  expect([...shortNames([baker, cleo], [baker, stone, cleo]).values()]).toEqual(['Bea Baker', 'Cleo']);
  expect([...shortNames([baker], [baker, c('4', 'Bea Baker')]).values()]).toEqual(['Bea Baker (1@example.com)']);
});

it('9: who does not get it, by name up to three, then the number, and never who closed the messages', () => {
  expect(closedLine(['Ben'], 1)).toBe('Ben does not get it: messages between you are closed.');
  expect(closedLine(['Ben', 'Ana', 'Omar', 'Theo', 'Uma'], 5)).toBe('Ben, Ana, Omar and 2 more do not get it: messages between you are closed.');
  expect(goneLine(['Omar'], 1)).toBe('Omar is not on your list any more.');
  expect(goneLine(['Omar', 'Ana'], 2)).toBe('Omar and Ana are not on your list any more.');
  expect(goneLine([], 1)).toBe('1 client is not on your list any more.');
});

it('10: the quiet line says how many, or when', () => {
  const at = new Date(2027, 0, 18, 9, 0).toISOString();
  expect(doneLine({ next_run_at: at, send_at: null }, false, 3)).toBe('Sent to 3 clients.');
  expect(doneLine({ next_run_at: null, send_at: null }, false, 1)).toBe('Sent to 1 client.');
  expect(doneLine({ next_run_at: null, send_at: null }, false, undefined)).toBe('Sent.');
  expect(doneLine({ next_run_at: at, send_at: null }, true, 3)).toMatch(/^Planned for Mon, Jan 18, 9:00\sAM\.$/);
  expect(doneLine({ next_run_at: null, send_at: at }, true, 3)).toMatch(/^Planned for Mon, Jan 18, 9:00\sAM\.$/);
});
