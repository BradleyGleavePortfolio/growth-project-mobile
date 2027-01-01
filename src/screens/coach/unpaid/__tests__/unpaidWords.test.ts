/** UNPAID-CHOICE-M, points 6 and 7, attack d: names, amounts and days go into the sentences as the app writes them everywhere. */
import type { UnpaidItem } from '../unpaidData';

/* eslint-disable @typescript-eslint/no-var-requires */
const words = () => require('../unpaidWords') as typeof import('../unpaidWords');
const format = () => require('../../../../entitlements/dunning/dunningApi') as typeof import('../../../../entitlements/dunning/dunningApi');
/* eslint-enable @typescript-eslint/no-var-requires */
const RILEY: UnpaidItem = {
  id: 'riley', clientId: 'client-riley', clientName: 'Riley Hart', planName: 'Strength Coaching', amountCents: 7900, currency: 'usd',
  unpaidSince: '2026-12-18T17:00:00.000Z', closedSince: '2026-12-28T17:00:00.000Z', planEnded: false, freeNames: ['Getting started'], removing: false,
};

describe('point 6: two free packages', () => {
  const two = { ...RILEY, freeNames: ['Getting started', 'Food basics'] };
  it('both names, joined with "and", and all plans, not both', () => {
    const { what, remove, keep } = words().pageWords(two);
    expect([what, remove.line, keep.title]).toEqual([
      'Unpaid since December 18. On December 28 the plan closed for Riley Hart by itself. Getting started and Food basics are still open.',
      'Ends all plans. No card is charged later.', 'Keep them on the Getting started and Food basics plan?',
    ]);
    expect(words().sheetWords(two).lines[1]).toBe('Getting started and Food basics end today and cannot be given to Riley again.');
    expect(words().answerWords({ kind: 'kept', item: two, left: 0 }, false).title).toBe('Riley stays on Getting started and Food basics');
    expect(words().answerWords({ kind: 'removed', item: two, left: 0 }, false).strong).toBe('All plans have ended');
  });
  it('and with a plan that has ended', () => {
    expect(words().pageWords({ ...two, planEnded: true }).remove.line).toBe('Ends Getting started and Food basics too. No card is charged later.');
  });
  it('three: commas, then "and"', () => {
    expect(words().pageWords({ ...RILEY, freeNames: ['A', 'B', 'C'] }).keep.title).toBe('Keep them on the A, B and C plan?');
  });
});

it.each([
  [['Starter plan'], 'Starter plan'], [['Meal Plan'], 'Meal Plan'], [['Food basics', 'Starter plan'], 'Food basics and Starter plan'], [['Starter plan', 'Food basics'], 'Starter plan and Food basics plan'],
])('LAST-MENDS 3: %s is never "plan plan"', (freeNames, says) => {
  expect(words().pageWords({ ...RILEY, freeNames }).keep.title).toBe(`Keep them on the ${says}?`);
});

describe('point 7: amounts and days', () => {
  it.each([
    [7900, 'usd', '$79'], [7950, 'usd', '$79.50'], [125000, 'usd', '$1,250'], [125005, 'USD', '$1,250.05'], [100, 'usd', '$1'], [0, 'usd', '$0'], [null, 'usd', null],
  ])('%s %s is %s', (cents, currency, says) => { expect(format().formatPlainAmount(cents, currency)).toBe(says); });
  it('another currency keeps its own sign and its own number of digits', () => {
    const { formatPlainAmount } = format();
    expect([formatPlainAmount(8000, 'eur'), formatPlainAmount(8050, 'eur')]).toEqual([expect.stringMatching(/80(?![.,]0)/), expect.stringMatching(/80[.,]50/)]);
    expect(formatPlainAmount(5000, 'jpy')).toMatch(/5,000/);
  });
  it('a plan without a known amount stands without one', () => {
    expect(words().pageWords({ ...RILEY, amountCents: null }).plan).toBe('Strength Coaching');
  });
  it('a day is the day it was where the phone is', () => {
    const late = '2026-12-19T03:30:00.000Z';
    const local = new Date(late);
    expect(format().formatPlainDay(late)).toBe(`December ${local.getDate()}`);
    expect(format().formatPlainDay('soon')).toBeNull();
  });
});

describe('attack d: names', () => {
  it.each([['R', "R's plan is unpaid"], ['Maximiliana-Alexandrina Featherstonehaugh', "Maximiliana-Alexandrina's plan is unpaid"], [null, "This client's plan is unpaid"], ['$& $1', "$&'s plan is unpaid"]])('%s', (clientName, title) => {
    expect(words().pageWords({ ...RILEY, clientName }).title).toBe(title);
    expect(words().cardWords([{ ...RILEY, clientName }]).title).toBe(title);
  });
  it('a package name of 60 letters stands whole in every sentence', () => {
    const planName = 'Strength Coaching for Busy Parents, Twelve Weeks, Winter 2026';
    const page = words().pageWords({ ...RILEY, planName });
    expect([page.plan, page.keep.line]).toEqual([`${planName}, $79`, `Ends this alert. If Riley pays later, ${planName} opens again.`]);
  });
});
