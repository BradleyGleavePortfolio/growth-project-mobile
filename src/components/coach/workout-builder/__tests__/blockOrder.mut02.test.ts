/** BUILDER-ORDER-M: a block drawn to another place, exercises linked as a superset, a superset taken apart. */
import { blocksIn } from '../../../../screens/coach/client-plan/planDraft';
import { isWholeSuperset, linkRows, placeBlock, takeApart } from '../blockOrder.mut02';

type Row = { clientId: string; superset_group_id: string | null; sets: number };
/** "a (b c) d": brackets hold a superset; its id is its own letters. */
const list = (words: string): Row[] => {
  let group: string | null = null;
  return words.split(' ').map((word, i, all) => {
    if (word.startsWith('(')) group = all.slice(i).join(' ').split(')')[0].slice(1).replace(/ /g, '');
    const row = { clientId: word.replace(/[()]/g, ''), superset_group_id: group, sets: i + 1 };
    if (word.endsWith(')')) group = null;
    return row;
  });
};
const words = (rows: Row[]) => blocksIn(rows).map((b) => (b.length > 1 ? `(${b.map((r) => r.clientId).join(' ')})` : b[0].clientId)).join(' ');
const groups = (rows: Row[]) => rows.map((r) => r.superset_group_id);

describe('a block drawn to another place', () => {
  it.each([
    ['a b c d', 'd', 0, 'd a b c'], ['a b c d', 'a', 3, 'b c d a'], ['a b c d', 'b', 2, 'a c b d'],
    ['a (b c) d', 'b', 0, '(b c) a d'], ['a (b c) d', 'b', 2, 'a d (b c)'], ['a (b c) d', 'd', 1, 'a d (b c)'], ['(a b) (c d)', 'c', 0, '(c d) (a b)'],
  ])('%s: the block of %s at place %i is %s', (from, id, to, then) => {
    const rows = list(from);
    const next = placeBlock(rows, id, to);
    expect(words(next)).toBe(then);
    expect([...next].sort((x, y) => x.sets - y.sets)).toEqual(rows); // the very same exercises, with their numbers
  });
  it.each([['its own place', 'b', 1], ['a block that is not there', 'x', 0], ['a place that is not there', 'b', 9], ['none', 'b', -1]])('%s: the very same list', (_what, id, to) => {
    const rows = list('a (b c) d');
    expect(placeBlock(rows, id, to)).toBe(rows);
  });
  it('what an exercise that was left alone still holds of its old superset never joins it to another one', () => {
    const rows = list('a b c').map((r) => (r.clientId === 'b' ? r : { ...r, superset_group_id: 'old' }));
    expect(words(rows)).toBe('a b c');
    expect(words(placeBlock(rows, 'b', 2))).toBe('a c b');
  });
});

describe('linked as a superset', () => {
  it.each([
    ['a b c d', 'c d', 'a b (c d)'], ['a b c d', 'd a', '(a d) b c'], ['a b c d', 'b d', 'a (b d) c'], ['a b c d', 'a b c d', '(a b c d)'],
    // One that was in another superset leaves it; one that is left alone there is a normal exercise again.
    ['(a b c) d', 'c d', '(a b) (c d)'], ['(a b) c', 'b c', 'a (b c)'], ['(a b) (c d)', 'a c', '(a c) b d'], ['(a b) (c d)', 'a b c d', '(a b c d)'], ['(a b) c', 'a b c', '(a b c)'],
    // The first of them stood in the middle of a superset that stays one: nothing is put inside it.
    ['(a b c) d', 'b d', '(a c) (b d)'], ['(a b c d) e', 'b e', '(a c d) (b e)'],
  ])('%s with %s ticked is %s', (from, ticks, then) => {
    const rows = list(from);
    const next = linkRows(rows, ticks.split(' '), 'new');
    expect(words(next)).toBe(then);
    expect(next.filter((r) => r.superset_group_id === 'new').map((r) => r.clientId).sort()).toEqual(ticks.split(' ').sort());
    expect(next.every((r) => r.superset_group_id === null || next.filter((o) => o.superset_group_id === r.superset_group_id).length > 1)).toBe(true);
    expect(next.map((r) => [r.clientId, r.sets]).sort()).toEqual(rows.map((r) => [r.clientId, r.sets]).sort()); // no number changes
  });
  it('the order of the ticks does not count, a row that is gone does not either, and one alone is linked to nothing', () => {
    const rows = list('a b c');
    expect(words(linkRows(rows, ['c', 'x', 'a'], 'new'))).toBe('(a c) b');
    expect(linkRows(rows, ['a', 'x'], 'new')).toBe(rows);
    expect(linkRows(rows, [], 'new')).toBe(rows);
  });
});

describe('taken apart', () => {
  it.each([
    ['a (b c) d', 'b c', true], ['a (b c) d', 'c b', true], ['a (b c) d', 'b', false], ['a (b c) d', 'a b c', false], ['a (b c) d', 'a d', false], ['(a b) (c d)', 'a b c d', false], ['a b', 'a b', false], ['(a b)', '', false], ['(a b)', 'a b x', true],
  ])('%s: %s is one whole superset: %s', (from, ticks, is) => {
    expect(isWholeSuperset(list(from), ticks.split(' ').filter(Boolean))).toBe(is);
  });
  it('they are normal exercises, in the same order and with the numbers they had; any other superset stays', () => {
    const rows = list('(a b) (c d) e');
    const next = takeApart(rows, ['c', 'd']);
    expect([words(next), groups(next)]).toEqual(['(a b) c d e', ['ab', 'ab', null, null, null]]);
    expect(next.map((r) => [r.clientId, r.sets])).toEqual(rows.map((r) => [r.clientId, r.sets]));
    expect(takeApart(next, ['c', 'd'])).toBe(next);
  });
});
