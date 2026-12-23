/** The reasons in "Your goal" on your answers: "for" stands before a thing, never before "to feel stronger". */
import { buildSummary } from '../copy';
import { fullAnswers, NOW } from '../__fixtures__/consultFixtures';
import type { Answers } from '../types';

const SAID: Record<string, string> = {
  energy: 'for more energy',
  strength: 'to feel stronger',
  confidence: 'to feel confident in your body',
  family: 'to keep up with family',
  event: 'for an event coming up',
  longevity: 'to stay active for the long run',
  other: 'for my two boys',
};
const IDS = Object.keys(SAID);
const line = (G2: string[], more: Answers = {}) => buildSummary(fullAnswers({ G1: 'muscle_gain', G2, G2_other: 'my two boys', ...more }), NOW)[0].body;
/** After a thing, the "for" before it still holds: "for more energy and an event coming up". */
const next = (id: string, before: string) => (SAID[id].startsWith('for ') && SAID[before].startsWith('for ') ? SAID[id].slice(4) : SAID[id]);

it.each(IDS)('%s alone', (id) => {
  expect(line([id])).toBe(`Build muscle and strength, ${SAID[id]}.`);
});

it.each(IDS.flatMap((a) => IDS.filter((b) => b !== a).map((b) => [a, b])))('%s, then %s', (a, b) => {
  expect(line([a, b])).toBe(`Build muscle and strength, ${SAID[a]} and ${next(b, a)}.`);
});

it('every three, in every order: "for" never meets "to", and stands only before a thing', () => {
  for (const a of IDS) for (const b of IDS) for (const c of IDS) {
    if (new Set([a, b, c]).size < 3) continue;
    const said = line([a, b, c]);
    expect(said).toBe(`Build muscle and strength, ${SAID[a]}, ${next(b, a)} and ${next(c, b)}.`);
    expect(said).not.toMatch(/\bfor (to|for)\b/);
  }
});

it("the client's own words: a thing takes \"for\"; words that begin with it, or with \"to\", stand as typed", () => {
  const own = (G2_other: string) => line(['other'], { G2_other });
  expect(own('my two boys')).toBe('Build muscle and strength, for my two boys.');
  expect(own('To keep up with my two boys')).toBe('Build muscle and strength, To keep up with my two boys.');
  expect(own('for my two boys')).toBe('Build muscle and strength, for my two boys.');
  expect(own('tomorrow')).toBe('Build muscle and strength, for tomorrow.');
  expect(own('  ')).toBe('Build muscle and strength, for your own reasons.');
});
