jest.mock('../foodRestrictions', () => jest.requireActual('../foodRestrictions.mk6'));
/**
 * PROFILE-TRUE-M: the one list of saved food answers (lib/foodRestrictions), against the sign-up question itself and
 * against the server's own rule for hiding recipes (a copy that names its source).
 */
import { SCREENS } from '../consultation/definitions';
import { allergensFromRestrictions as hidden, SAVED_ANSWER_ALLERGENS } from '../__fixtures__/serverAllergens';
import {
  FOOD_ANSWERS, RESTRICTION_CHOICES, applyRestrictionPicks, restrictionName, restrictionNames, toggleRestriction,
} from '../foodRestrictions';

const N2 = (SCREENS.find((s) => s.id === 'N2')?.options ?? []).map((o) => o.value);
/** As the server saves it: everything but "nothing". */
const asSaved = (answers: string[]) => answers.filter((a) => a !== 'nothing');
const SAVED_LISTS = [...N2.map((a) => [a]), ...N2.flatMap((a, i) => N2.slice(i + 1).map((b) => [a, b]))].map(asSaved);
const listed = (word: string) => FOOD_ANSWERS.some((line) => line.includes(word));

it('every answer of the sign-up food question has a line in the list', () => {
  expect(N2.length).toBeGreaterThan(10);
  expect(N2.filter((value) => !listed(value))).toEqual([]);
});

it('every word the server hides recipes for has a line in the list, but for "tree nuts", which nobody can pick', () => {
  expect([...SAVED_ANSWER_ALLERGENS.keys()].filter((word) => !listed(word) && !RESTRICTION_CHOICES.includes(restrictionName(word))))
    .toEqual(['tree nuts']);
  expect(restrictionName('tree_nuts')).toBe('Tree nuts');
});

it('a word stands beside a choice only when both hide the same recipes', () => {
  for (const [name, ...words] of FOOD_ANSWERS) for (const word of words) expect([word, hidden([word])]).toEqual([word, hidden([name])]);
});

it('words are compared as the server compares them', () => {
  for (const word of ['NUTS', ' nuts ', 'nut_free', 'Nut-Free', 'nut  allergy', 'NUT_ALLERGY']) expect(restrictionName(word)).toBe('Nut Allergy');
  expect(restrictionNames(['nuts', 'Nut Allergy'])).toEqual(['Nut Allergy']);
  expect(restrictionNames(['None', 'nuts'])).toEqual(['Nut Allergy']);
  expect(restrictionNames(['constructor', 'kiwi'])).toEqual(['Constructor', 'Kiwi']);
});

it('nothing touched: every list goes through word for word', () => {
  for (const saved of SAVED_LISTS) expect(applyRestrictionPicks(saved, saved, saved)).toEqual(saved);
});

it('taken out on another phone since, but still picked on this page: what the page shows as picked is what is saved', () => {
  expect(applyRestrictionPicks([], ['nuts'], ['nuts', 'Soy'])).toEqual(['nuts', 'Soy']);
  expect(applyRestrictionPicks(['dairy'], ['nuts'], ['nuts', 'Soy'])).toEqual(['dairy', 'nuts', 'Soy']);
  expect(applyRestrictionPicks(['None'], ['nuts', 'halal'], ['nuts'])).toEqual(['nuts']);
});

it('every single answer and every pair, with every choice picked and taken out: nothing else comes back into sight', () => {
  let cases = 0;
  for (const saved of SAVED_LISTS) {
    const names = restrictionNames(saved);
    for (const name of new Set([...RESTRICTION_CHOICES, ...names])) {
      const after = applyRestrictionPicks(saved, saved, toggleRestriction(saved, name, saved));
      cases += 1;
      if (name === 'None') {
        expect(after).toEqual(['None']);
      } else if (names.includes(name)) {
        // Taken out: every form of it goes, and every other word stays as it was.
        expect(after).toEqual(saved.filter((word) => restrictionName(word) !== name));
        expect(hidden(after)).toEqual(hidden(saved.filter((word) => restrictionName(word) !== name)));
      } else {
        expect(after).toEqual([...saved, name]);
        expect(hidden(after)).toEqual(expect.arrayContaining([...hidden(saved), ...hidden([name])]));
      }
      if (names.includes(name)) expect(toggleRestriction(toggleRestriction(saved, name, saved), name, saved).sort()).toEqual([...saved].sort());
    }
  }
  expect(cases).toBeGreaterThan(1500);
});
