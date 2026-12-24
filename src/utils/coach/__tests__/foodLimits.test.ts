/**
 * FOOD-LIMITS-M: what a client cannot or will not eat, in one of four answers, and the words the meal plan pages say it in.
 * The numbers are the points of the order. The rows are as the server stores them after sign-up and after Edit profile.
 */
import { ALL_THREE, EATS_EVERYTHING, NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { screenById } from '../../../lib/consultation/definitions';
import { foodLimitsOf, limitsAtRow, limitsInFile, ownWords, sayLimits, type Eater, type FoodLimits } from '../foodLimits';

const saved = (dietary_restrictions: unknown, row: object = SIGNED_UP) => foodLimitsOf({ ...row, dietary_restrictions });
const named = (...names: string[]): FoodLimits => ({ kind: 'named', names });
const [NONE, NOT_SAID, UNREAD] = (['none', 'not_said', 'unread'] as const).map((kind): FoodLimits => ({ kind }));

describe('1 four answers', () => {
  it.each<[string, FoodLimits, FoodLimits]>([
    ['the words of sign-up, in the order saved', saved(['nuts', 'dairy']), named('nut allergy', 'dairy allergy')],
    ['a choice of Edit profile', saved(['Nut Allergy']), named('nut allergy')],
    ['one answer saved in two words is named once', saved(['nuts', 'Nut Allergy', 'nut_allergy']), named('nut allergy')],
    ['a word nobody knows', saved(['low_fodmap']), named('low fodmap')],
    ['a word of 140 letters', saved(['k'.repeat(140)]), named('k'.repeat(140))],
    ['twelve limits', saved(['nuts', 'peanuts', 'shellfish', 'eggs', 'dairy', 'soy', 'sesame', 'fish', 'gluten', 'pork', 'halal', 'other']),
      named('nut allergy', 'peanut allergy', 'shellfish allergy', 'egg allergy', 'dairy allergy', 'soy', 'sesame', 'fish', 'gluten-free', 'no pork', 'halal only', 'something else')],
    ['None beside another is dropped', saved(['None', 'Fish']), named('fish')],
    ['an allergy named in the middle of sign-up', saved(['nuts'], { ...NEVER_ASKED, onboardingCompleted: false }), named('nut allergy')],
    ['None picked on Edit profile', saved(['None'], NEVER_ASKED), NONE],
    ['Nothing at sign-up, saved as an empty list', foodLimitsOf({ ...SIGNED_UP, ...EATS_EVERYTHING }), NONE],
    ['the same with a home setup', foodLimitsOf({ ...SIGNED_UP, ...ALL_THREE }), NONE],
    ['an empty list nobody was asked for', foodLimitsOf(NEVER_ASKED), NOT_SAID],
    ['an empty list in the middle of sign-up', foodLimitsOf({ ...SIGNED_UP, ...EATS_EVERYTHING, onboardingCompleted: false, dietary_pattern: null }), NOT_SAID],
    ['no profile yet', foodLimitsOf(null), NOT_SAID],
    ['the profile is missing', foodLimitsOf(undefined), UNREAD],
    ['the field is missing', saved(undefined), UNREAD],
    ['the field is null', saved(null), UNREAD],
    ['a string', saved('nuts, dairy'), UNREAD],
    ['a list that is not of words', saved(['nuts', 7]), UNREAD],
    ['a list of nothing but spaces', saved([' ', '']), UNREAD],
    ['no row at all', foodLimitsOf('nuts'), UNREAD],
  ])('%s', (_, answer, expected) => expect(answer).toEqual(expected));
});

describe('1 the way of eating, sign-up’s first question about food, is a food limit too', () => {
  const eats = (dietary_pattern: unknown, dietary_restrictions: unknown = [], row: object = SIGNED_UP) => foodLimitsOf({ ...row, dietary_pattern, dietary_restrictions });
  it('every choice of sign-up is named as sign-up names it; "No particular pattern" says nothing', () => {
    const choices = screenById('N1')!.options!;
    expect(choices.map((o) => o.value)).toEqual(['none', 'vegetarian', 'vegan', 'pescatarian', 'keto', 'paleo', 'other']);
    for (const { value, label } of choices.slice(1)) expect([value, eats(value)]).toEqual([value, named(label.toLowerCase())]);
    expect(eats('none')).toEqual(NONE);
  });
  it.each<[string, FoodLimits, FoodLimits]>([
    ['it stands before the names of the second question', eats('vegan', ['nuts', 'dairy']), named('vegan', 'nut allergy', 'dairy allergy')],
    ['vegan in both is named once', eats('vegan', ['Vegan', 'nuts']), named('vegan', 'nut allergy')],
    ['something else in both is named once', eats('other', ['nuts', 'other']), named('something else', 'nut allergy')],
    ['None picked on Edit profile hides no vegan', eats('vegan', ['None']), named('vegan')],
    ['a word nobody knows is shown as it was saved', eats('low_fodmap'), named('low fodmap')],
    ['with a space and capitals', eats(' Vegan ', ['nuts']), named('vegan', 'nut allergy')],
    ['no pattern beside a limit says nothing', eats('none', ['nuts']), named('nut allergy')],
    ['an empty field says nothing', eats('', ['nuts']), named('nut allergy')],
    ['no answer says nothing', eats(null, ['nuts']), named('nut allergy')],
    ['in the middle of sign-up, with an allergy named', eats('vegan', ['nuts'], { ...NEVER_ASKED, onboardingCompleted: false }), named('vegan', 'nut allergy')],
    ['the second question still to come', eats('vegan', [], { ...SIGNED_UP, onboardingCompleted: false }), NOT_SAID],
    ['an older sign-up, which never asked it', eats('vegan', [], NEVER_ASKED), NOT_SAID],
    ['a list that cannot be read stays not read', eats('vegan', undefined), UNREAD],
    ['a list of nothing but spaces, too', eats('vegan', [' ']), UNREAD],
    ['a list of nothing but spaces beside "none" is no "none"', eats('none', [' ']), UNREAD],
    ['a way of eating that is no word is no "none"', eats(7), UNREAD],
  ])('%s', (_, answer, expected) => expect(answer).toEqual(expected));
});

const eater = (name: string, limits: FoodLimits, other?: string): Eater => ({ id: name, name, limits, other });
const maya = eater('Maya Chen', named('nut allergy', 'dairy allergy'));
const ben = eater('Ben Carter', named('fish'));
const omar = eater('Omar Reyes', NOT_SAID);
const priya = eater('Priya Nair', UNREAD);
const leo = eater('Leo Park', NONE);
const say = (eaters: Eater[], { short = false, others = [] as string[] } = {}) => {
  const said = sayLimits(eaters, [...eaters.map((e) => e.name), ...others], short);
  return [`${said.lead}|${said.text}`, ...(['names', 'unread', 'quiet'] as const).filter((k) => said[k])];
};

describe('2 one client: the sentences are different', () => {
  it.each<[string, Eater, string[]]>([
    ['named', maya, ['Maya’s food limits.|Nut allergy, dairy allergy.', 'names']],
    ['none', leo, ['|Leo named no food limits.', 'quiet']],
    ['not said', omar, ['Omar has not said yet what to avoid.|Please ask first.']],
    ['unread', priya, ['Priya’s food limits could not be read.|', 'unread']],
  ])('%s', (_, who, expected) => expect(say([who])).toEqual(expected));
});

const crowd = (n: number, limits: FoodLimits, from = 'A') => Array.from({ length: n }, (_, i) => eater(`${from}${i} Test`, limits));
describe('3 several clients', () => {
  it.each<[string, Eater[], string[]]>([
    ['three with something to say, named first', [ben, omar, maya], ['Food limits.|Ben: fish. Maya: nut allergy, dairy allergy. Omar has not said yet.', 'names']],
    ['one of many', [maya, ...crowd(11, NONE)], ['Food limits.|Maya: nut allergy, dairy allergy.', 'names']],
    ['one whose answer could not be read', [maya, priya, leo], ['Food limits.|Maya: nut allergy, dairy allergy. Priya’s could not be read.', 'names', 'unread']],
    ['four', [...crowd(3, named('fish')), omar], ['Food limits.|A0: fish. A1: fish. A2: fish. Omar has not said yet.', 'names']],
    ['five: counted', [...crowd(4, named('fish')), omar], ['4 of 5 have food limits.|1 has not said yet.', 'names']],
    ['twelve', [...crowd(7, named('fish')), ...crowd(2, NOT_SAID, 'B'), ...crowd(3, NONE, 'C')], ['7 of 12 have food limits.|2 have not said yet.', 'names']],
    ['one of twelve named, the rest unsaid or unread', [maya, ...crowd(4, NOT_SAID), ...crowd(1, UNREAD, 'B'), ...crowd(6, NONE, 'C')],
      ['1 of 12 has food limits.|4 have not said yet. 1 could not be read.', 'names', 'unread']],
    ['six who have not said yet', crowd(6, NOT_SAID), ['6 of 6 have not said yet.|']],
    ['all answered with none', crowd(3, NONE), ['|No food limits named.', 'quiet']],
    ['none of them could be read', crowd(12, UNREAD), ['The food limits could not be read.|', 'unread']],
  ])('%s', (_, who, expected) => expect(say(who)).toEqual(expected));

  it('the count is over all who follow the plan, also while only some of them can be spoken of', () => {
    const said = (eaters: Eater[], all: number) => { const { lead, text } = sayLimits(eaters, eaters.map((e) => e.name), false, all); return `${lead}|${text}`; };
    expect(said([...crowd(3, named('fish')), ...crowd(2, NOT_SAID, 'B')], 12)).toBe('3 of 12 have food limits.|2 have not said yet.');
    expect(said([maya], 2)).toBe('Food limits.|Maya: nut allergy, dairy allergy.');
  });

  it('two clients with one first name are told apart by the whole name, also when only one of them is meant', () => {
    const other = eater('Maya Okafor', named('fish'));
    expect(say([maya, other])[0]).toBe('Food limits.|Maya Chen: nut allergy, dairy allergy. Maya Okafor: fish.');
    expect(say([maya], { others: ['Maya Okafor'] })[0]).toBe('Maya Chen’s food limits.|Nut allergy, dairy allergy.');
  });
});

it('4, 6 and 10 the words at a row and in the client’s file', () => {
  const all = [maya, omar, priya, leo].map((e) => e.limits);
  expect(all.map(limitsAtRow)).toEqual(['Nut allergy, dairy allergy', 'Has not said yet what to avoid', 'Could not be read', undefined]);
  expect(all.map((limits) => limitsInFile(limits, 'Maya'))).toEqual(['Nut allergy, dairy allergy', 'Has not said yet', 'Could not be read', 'None named']);
  const other = named('something else', 'soy');
  expect([limitsInFile(other, 'Nina', 'kiwi'), limitsInFile(other, 'Nina'), limitsInFile(other, '')])
    .toEqual(['Soy, something else (“kiwi”)', 'Soy, something else, ask Nina what it is', 'Soy, something else']);
});

it('5 the one line where the meal is chosen: the names alone, the count from five on', () => {
  expect(say([maya, omar], { short: true })[0]).toBe('Maya:|nut allergy, dairy allergy. Omar has not said yet.');
  expect(say([maya], { short: true })[0]).toBe('Maya:|nut allergy, dairy allergy.');
  expect(say([omar], { short: true })[0]).toBe('|Omar has not said yet.');
  expect(say([priya], { short: true })[0]).toBe('The food limits could not be read.|');
  expect(say(crowd(6, named('fish')), { short: true })[0]).toBe('6 of 6 have food limits.|');
});

describe('7 something else says what it is', () => {
  const view = (answer_label: string, screen = 'N2') => ({ chapters: [{ answers: [{ screen: 'N1', question: 'q', answer_label: 'None. "no"' }] }, { answers: [{ screen, question: 'q', answer_label }] }] });
  it.each<[string, Parameters<typeof ownWords>[0], string | undefined]>([
    ['kiwi', view('Dairy, Something else. "kiwi"'), 'kiwi'],
    ['quotes in it', view('Something else. "the "raw" kind"'), 'the "raw" kind'],
    ['a line break and an emoji', view('Something else. "kiwi\nmango \u{1F96D}"'), 'kiwi\nmango \u{1F96D}'],
    ['no text', view('Dairy, Something else'), undefined],
    ['another question', view('Something else. "kiwi"', 'N3'), undefined],
    ['an empty text', view('Something else. " "'), undefined],
  ])('%s', (_, answers, expected) => expect(ownWords(answers)).toBe(expected));

  const ana = (other?: string) => eater('Ana Lopez', named('something else', 'gluten-free'), other);
  it('stands behind it, or the coach is told to ask', () => {
    expect(say([ana('kiwi')])[0]).toBe('Ana’s food limits.|Gluten-free, something else (“kiwi”).');
    expect(say([ana()])[0]).toBe('Ana’s food limits.|Gluten-free, something else, ask Ana what it is.');
    expect(say([ana('kiwi'), ben])[0]).toBe('Food limits.|Ana: gluten-free, something else (“kiwi”). Ben: fish.');
  });
});
