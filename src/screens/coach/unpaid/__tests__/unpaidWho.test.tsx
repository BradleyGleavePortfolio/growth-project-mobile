/**
 * UNPAID-CHOICE-M, seat LO, B1: a coach has two clients called Nora, and one of them waits. The page opens on that client
 * at once, without the list, so the page and the question before Remove each say which Nora it is.
 */
import { pageWords, rowWords, sheetWords } from '../unpaidWords';
import type { UnpaidItem } from '../unpaidData';

const nora = (clientName: string | null): UnpaidItem => ({
  id: 'n', clientId: 'n', clientName, planName: 'Strength Coaching', amountCents: 7900, currency: 'usd',
  unpaidSince: '2026-12-18T17:00:00.000Z', closedSince: '2026-12-28T17:00:00.000Z', planEnded: false, freeNames: ['Getting started'], removing: false,
});

it.each(['Nora Bell', 'Nora Lane'])('%s: the full name stands in the list, on the page and in the question', (name) => {
  expect(rowWords(nora(name)).title).toBe(name);
  expect(pageWords(nora(name)).what).toContain(`the plan closed for ${name} by itself.`);
  expect(sheetWords(nora(name)).title).toBe(`Remove ${name}?`);
});
it('a client without a usable name is "this client" there too', () => {
  for (const name of [null, 'nora@example.com']) {
    expect([pageWords(nora(name)).what, sheetWords(nora(name)).title]).toEqual([expect.stringContaining('the plan closed for this client by itself.'), 'Remove this client?']);
  }
});
