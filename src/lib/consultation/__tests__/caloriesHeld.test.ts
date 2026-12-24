/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * CLIENT-DAY-M point 1: the phone says "held" when the server's calculator does. `held` below is what the server's own
 * code answered for these answers at this moment (growth-project-backend 6ebd66f4, src/macros/macro-calculator.ts:
 * maintenance_hold or no_deficit_under_18). The phone stands in Los Angeles, where 30 September lasts until 7:00 UTC.
 */
import { caloriesHeld } from '../engine';
import { macroRomanLine } from '../copy';
import { fullAnswers } from '../__fixtures__/consultFixtures';

const GOALS = ['fat_loss', 'muscle_gain', 'maintenance', 'performance'];
const NOON = '2026-09-30T19:00:00.000Z';

it.each(GOALS)('%s: held for each yes on the safety page, and not without one', (G1) => {
  expect(caloriesHeld(fullAnswers({ G1 }), new Date(NOON))).toBe(false);
  for (const page of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']) {
    expect(caloriesHeld(fullAnswers({ G1, [page]: 'yes' }), new Date(NOON))).toBe(true);
  }
});

// Born 1 October 2008: 18 from midnight UTC on, whatever day it is where the phone stands.
it.each([
  ['fat_loss', '2026-09-30T23:59:00.000Z', true],
  ['fat_loss', '2026-10-01T00:00:00.000Z', false],
  ['muscle_gain', '2026-09-30T23:59:00.000Z', false],
  ['maintenance', '2026-09-30T23:59:00.000Z', false],
  ['performance', '2026-09-30T23:59:00.000Z', false],
])('%s before 18, at %s: held %s', (G1, at, held) => {
  expect(caloriesHeld(fullAnswers({ G1, B2: '2008-10-01' }), new Date(at))).toBe(held);
});

it('a birthday that cannot be read never promises to lose fat', () => {
  expect(caloriesHeld(fullAnswers({ B2: '' }), new Date(NOON))).toBe(true);
});

it.each(GOALS)('%s: the sentence of a held client speaks of no loss and no gain, with the minimum too', (goal) => {
  expect(macroRomanLine(goal, 'Maya', false, true)).toBe(
    'Here are your daily targets, Maya. This is set to hold your weight steady. Aim for close, not perfect.');
  expect(macroRomanLine(goal, null, true, true)).toBe(
    "Here are your daily targets. This is set to hold your weight steady. I've kept this at a steady minimum so you have enough energy to train. Aim for close, not perfect.");
});
