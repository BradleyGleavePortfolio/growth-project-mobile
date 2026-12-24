/**
 * LO lens, round 2 of growth-project-mobile#1204: every way of eating with every kind of answer to the second question, stored the way
 * the server stores it (its src/onboarding/consultation-answers.ts and src/profile/profile.service.ts, main 3f0a73fa), and what is said.
 */
import { NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { screenById } from '../../../lib/consultation/definitions';
import { foodLimitsOf, limitsAtRow, limitsInFile, limitsSpoken, sayLimits } from '../foodLimits';

const values = (id: string) => screenById(id)!.options!.map((o) => String(o.value));
const EDIT = ['omnivore', 'vegetarian', 'vegan', 'pescatarian', 'keto', 'paleo', 'mediterranean', 'other'];
const edited = (diet: string) => (diet === 'omnivore' ? 'none' : diet === 'mediterranean' ? 'other' : diet);
/** What sign-up stores: the last page answered decides how much of it. */
const signUp = (way: string | null, second: string[] | null, done: boolean) => ({ ...SIGNED_UP, onboardingCompleted: done, dietary_pattern: way,
  dietary_restrictions: second ? second.filter((x) => x !== 'nothing') : [], equipment_access: ['full_gym'] });
const says = (row: object) => {
  const limits = foodLimitsOf(row);
  const { lead, text } = sayLimits([{ id: 'a', name: 'Nina Shah', limits }], ['Nina Shah']);
  return { kind: limits.kind, all: [limitsAtRow(limits), limitsSpoken(limits), limitsInFile(limits, 'Nina'), `${lead} ${text}`, `${Object.values(sayLimits([{ id: 'a', name: 'Nina Shah', limits }], ['Nina Shah'], true)).join(' ')}`] };
};
const names = (word: string) => new RegExp(word === 'other' ? 'something else' : word, 'i');

it('LO2-4 sign-up finished: a way of eating is named on every page with every second answer, and none is said only by who said it twice', () => {
  let n = 0;
  for (const way of values('N1')) for (const second of [['nothing'], ...values('N2').filter((v) => v !== 'nothing').map((v) => [v]), ['nuts', 'other'], ['dairy', 'fish', 'pork']]) {
    const { kind, all } = says(signUp(way, second, true)); n += 1;
    const nothing = way === 'none' && second[0] === 'nothing';
    expect([way, second, kind]).toEqual([way, second, nothing ? 'none' : 'named']);
    if (way !== 'none') for (const words of all) expect([way, second, words]).toEqual([way, second, expect.stringMatching(names(way))]);
    for (const words of all) if (!nothing) expect(words).not.toMatch(/\bnone\b|no food limits|undefined|_/i);
  }
  expect(n).toBe(7 * 15);
});

it('LO2-5 sign-up left before, between and after the two questions: never none', () => {
  for (const way of [null, ...values('N1')]) {
    expect(says(signUp(way, null, false)).kind).toBe('not_said');
    expect(says(signUp(way, ['nothing'], false)).kind).toBe('not_said'); // the server cannot tell it from not asked
    expect(says(signUp(way, ['nuts'], false)).kind).toBe('named');
  }
  expect(says({ ...NEVER_ASKED, dietary_pattern: 'vegan', onboardingCompleted: null }).kind).toBe('not_said');
  expect(foodLimitsOf(null).kind).toBe('not_said');
});

it('LO2-6 Edit profile changes one of the two: the other stays, and none is said only when both say so', () => {
  for (const diet of EDIT) for (const list of [undefined, ['None'], ['Vegan'], ['Vegetarian', 'Nut Allergy'], ['No Fish'], []]) {
    for (const from of [SIGNED_UP, { ...SIGNED_UP, dietary_restrictions: [] }, NEVER_ASKED]) {
      const row = { ...from, dietary_pattern: edited(diet), ...(list ? { dietary_restrictions: list } : {}) };
      const { kind, all } = says(row);
      const words = row.dietary_restrictions.filter((w) => w !== 'None');
      const expected = row.dietary_restrictions.length === 0 && !row.equipment_access.length ? 'not_said' : words.length || row.dietary_pattern !== 'none' ? 'named' : 'none';
      expect([diet, list, kind]).toEqual([diet, list, expected]);
      if (kind === 'named' && row.dietary_pattern !== 'none') for (const said of all) expect(said).toMatch(names(row.dietary_pattern));
      for (const said of all) expect((said ?? '').match(/vegan/gi)?.length ?? 0).toBeLessThanOrEqual(1);
    }
  }
});

it('LO2-7 whatever stands in the two columns: "none" never beside a word that is one', () => {
  const odd: unknown[] = [undefined, null, '', ' ', 'none', 'None', 'NONE', 'nothing', 'Vegan', 'halal', 'low_fodmap', 'no-lactose', 0, 7, {}, [], true];
  const kinds: Record<string, number> = {};
  for (const way of odd) for (const list of [undefined, null, '', 'nuts', {}, [], ['nuts'], ['None'], ['None', 'nuts'], ['nothing', 'NUTS '], [' '], ['', 'nuts'], [null], [3], ['x'.repeat(140)]]) for (const done of [true, false, null]) {
    const row = { ...SIGNED_UP, dietary_pattern: way, dietary_restrictions: list, onboardingCompleted: done };
    const { kind } = foodLimitsOf(row); kinds[kind] = (kinds[kind] ?? 0) + 1;
    const real = (word: unknown) => typeof word === 'string' && word.trim() !== '' && !['none', 'nothing'].includes(word.trim().toLowerCase());
    if (kind === 'none') expect([way, list, real(way) || (Array.isArray(list) ? list.some(real) : !Array.isArray(list))]).toEqual([way, list, false]);
  }
  expect(Object.keys(kinds).sort()).toEqual(['named', 'none', 'not_said', 'unread']);
});
