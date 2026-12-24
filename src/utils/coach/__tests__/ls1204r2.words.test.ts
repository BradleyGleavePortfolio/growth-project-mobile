/**
 * LS lens, growth-project-mobile#1204 round 2: every way of eating with every answer to the second question, sign-up left
 * before, between and after the two, and Edit profile over it, through the server's own mapping, in each place a coach reads it.
 */
import { screenById } from '../../../lib/consultation/definitions';
import { restrictionName } from '../../../lib/foodRestrictions';
import { NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { foodLimitsOf, limitsAtRow, limitsInFile, limitsSpoken, sayLimits, type FoodLimits } from '../foodLimits';

const N1 = screenById('N1')!.options!.map((o) => o.value);
const N2 = screenById('N2')!.options!.map((o) => o.value);
/** Server main, src/onboarding/consultation-answers.ts:539-540. */
const stored = (way?: string, foods?: string[]) => ({ ...(way === undefined ? {} : { dietary_pattern: way }),
  ...(foods === undefined ? {} : { dietary_restrictions: foods.filter((x) => x !== 'nothing') }) });
const FRESH = { ...SIGNED_UP, dietary_pattern: null, dietary_restrictions: [] as string[], equipment_access: [] as string[], onboardingCompleted: false };
/** Everywhere a coach reads it of one client, and beside a second one. */
const places = (limits: FoodLimits) => {
  const eater = { id: 'a', name: 'Vera Lind', limits };
  const other = { id: 'b', name: 'Omar Reyes', limits: { kind: 'none' as const } };
  const full = (s: { lead: string; text: string }) => `${s.lead} ${s.text}`.trim();
  return { row: limitsAtRow(limits), spoken: limitsSpoken(limits), file: limitsInFile(limits, 'Vera'), one: full(sayLimits([eater], [eater.name])),
    line: full(sayLimits([eater], [eater.name], true)), two: full(sayLimits([eater, other], [eater.name, other.name])),
    held: full(sayLimits([eater], [eater.name, other.name], false, 2)) };
};
const NONE = /\bnone\b|no food limits/i;
const called = (way: string) => restrictionName(way).toLowerCase();

describe('sign-up finished', () => {
  it.each(N1.flatMap((way) => N2.map((food) => [way, food] as const)))('%s, then %s', (way, food) => {
    const limits = foodLimitsOf({ ...SIGNED_UP, ...stored(way, [food]) });
    const said = places(limits);
    if (way === 'none' && food === 'nothing') { expect(limits).toEqual({ kind: 'none' }); return; }
    const words = [...new Set([way, food].filter((w) => w !== 'none' && w !== 'nothing').map(called))];
    expect(limits).toEqual({ kind: 'named', names: words });
    for (const [where, text] of Object.entries(said)) for (const word of words) expect([where, text!.toLowerCase()]).toEqual([where, expect.stringContaining(word)]);
    for (const text of Object.values(said)) expect(text).not.toMatch(NONE);
  });
  it('all twelve foods and a way of eating: the way first, each once', () => {
    const limits = foodLimitsOf({ ...SIGNED_UP, ...stored('pescatarian', N2.filter((x) => x !== 'nothing')) });
    expect(limits.kind === 'named' && limits.names.length).toBe(13);
    expect(limits.kind === 'named' && limits.names[0]).toBe('pescatarian');
  });
});

describe('sign-up left', () => {
  it('before the two questions: has not said yet', () => expect(foodLimitsOf(FRESH)).toEqual({ kind: 'not_said' }));
  it.each(N1)('between the two, after %s: has not said yet, nowhere none', (way) => {
    const limits = foodLimitsOf({ ...FRESH, ...stored(way) });
    expect(limits).toEqual({ kind: 'not_said' });
    for (const text of Object.values(places(limits))) expect(text).not.toMatch(NONE);
  });
  it.each(N1.flatMap((way) => N2.map((food) => [way, food] as const)))('after the two, %s and %s, before the end: never none', (way, food) => {
    const limits = foodLimitsOf({ ...FRESH, ...stored(way, [food]) });
    expect(limits.kind).toBe(food === 'nothing' ? 'not_said' : 'named');
    if (food !== 'nothing' && way !== 'none') expect(limitsAtRow(limits)!.toLowerCase()).toContain(called(way));
    for (const text of Object.values(places(limits))) expect(text).not.toMatch(NONE);
  });
});

describe('Edit profile over it (server main, profile.service.ts: omnivore is none, mediterranean is other)', () => {
  it.each([
    ['Omnivore after vegan, no foods', { ...SIGNED_UP, ...stored('none', []) }, 'None named'],
    ['Mediterranean, no foods', { ...SIGNED_UP, ...stored('other', []) }, 'Something else, ask Vera what it is'],
    ['Vegan and None picked', { ...SIGNED_UP, dietary_pattern: 'vegan', dietary_restrictions: ['None'] }, 'Vegan'],
    ['None picked, no way of eating', { ...SIGNED_UP, dietary_pattern: 'none', dietary_restrictions: ['None'] }, 'None named'],
    ['None picked by a client who was never asked, a vegan', { ...NEVER_ASKED, dietary_pattern: 'vegan', dietary_restrictions: ['None'] }, 'Vegan'],
    ['None picked by a client with no way of eating at all', { ...NEVER_ASKED, dietary_pattern: null, dietary_restrictions: ['None'] }, 'None named'],
    ['Vegan twice, in two spellings', { ...SIGNED_UP, dietary_pattern: 'vegan', dietary_restrictions: ['Vegan', ' VEGAN '] }, 'Vegan'],
    ['Vegan, never asked the foods', { ...NEVER_ASKED, dietary_pattern: 'vegan' }, 'Has not said yet'],
    ['a word nobody knows', { ...SIGNED_UP, dietary_pattern: 'low_fodmap', dietary_restrictions: ['kiwi'] }, 'Low fodmap, kiwi'],
    ['spaces alone', { ...SIGNED_UP, dietary_pattern: '  ', dietary_restrictions: ['nuts'] }, 'Nut allergy'],
    ['halal as a way of eating, and halal', { ...SIGNED_UP, dietary_pattern: 'halal', dietary_restrictions: ['halal'] }, 'Halal only'],
    ['a list with an empty word, a vegan', { ...SIGNED_UP, dietary_pattern: 'vegan', dietary_restrictions: [''] }, 'Could not be read'],
    ['a missing list, a vegan', { ...SIGNED_UP, dietary_pattern: 'vegan', dietary_restrictions: undefined }, 'Could not be read'],
    ['no way of eating in the answer, foods there', { ...SIGNED_UP, dietary_pattern: undefined, dietary_restrictions: ['nuts'] }, 'Nut allergy'],
    ['no way of eating in the answer, no foods', { ...SIGNED_UP, dietary_pattern: undefined, dietary_restrictions: [] }, 'Has not said yet'],
    ['a way of eating that is no word', { ...SIGNED_UP, dietary_pattern: { a: 1 }, dietary_restrictions: [] }, 'Could not be read'],
  ])('%s', (_, profile, file) => { expect(limitsInFile(foodLimitsOf(profile), 'Vera')).toBe(file); });
});

describe('the count, of all who follow the plan', () => {
  const named = { kind: 'named' as const, names: ['vegan'] };
  const many = (n: number, limits: FoodLimits) => Array.from({ length: n }, (_, i) => ({ id: `${limits.kind}${i}`, name: `${limits.kind}${i} Test`, limits }));
  const full = (s: { lead: string; text: string }) => `${s.lead} ${s.text}`.trim();
  it.each([
    [many(5, named), 12, '5 of 12 have food limits.'],
    [[...many(3, named), ...many(2, { kind: 'not_said' })], 12, '3 of 12 have food limits. 2 have not said yet.'],
    [many(5, { kind: 'not_said' }), 12, '5 of 12 have not said yet.'],
    [many(5, { kind: 'unread' }), 12, '5 of 12 could not be read.'],
    [many(12, { kind: 'unread' }), 12, 'The food limits could not be read.'],
    [many(1, named), 2, 'Food limits. named0: vegan.'],
    [many(1, { kind: 'unread' }), 2, 'Food limits. unread0’s could not be read.'],
  ])('%#', (eaters, all, text) => { expect(full(sayLimits(eaters, eaters.map((e) => e.name), false, all))).toBe(text); });
});
