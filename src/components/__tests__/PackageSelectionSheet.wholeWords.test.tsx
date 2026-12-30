/**
 * REFUND-WORDS-M: what a coach writes about a plan (what is in it, and the refund rule if the plan has one) stands whole on
 * "Choose your plan" once the plan is picked, over the terms and the button, and a screen reader hears it once. The words
 * are the coach's; the app adds none. A plan that is not picked keeps its two lines.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { onPhone, type Part } from '../../testSupport/phoneScreen';
import { reached, type Drawn } from '../../testSupport/voiceOver';

jest.mock('../../theme/ThemeProvider', () => {
  const t = jest.requireActual('../../theme/tokens');
  return { useTheme: () => ({ tokens: t.default, semanticColors: t.lightTokens, colorScheme: 'light' }) };
});
jest.mock('../../storage/mmkv', () => ({ prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'synthetic-client', role: 'student' }) }));
const LONG = `Workouts, meals and check-ins in one plan, changed with you every week.\n\n${'The coach says here what the plan holds and what happens when it does not fit. '.repeat(12).trim()}\n\nThe last words.`;
const pkg = (id: string, name: string, description: string | null) => ({
  id, name, description, amount_cents: 13700, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1,
  quote: { due_today_cents: 13700, currency: 'usd', first_charge_at: '2026-11-14T12:00:00.000Z', trial_end: null },
});
let mockPackages: unknown[] = [];
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => (url === '/v1/clients/me/coach' ? { data: { id: 'coach-1', name: 'Avery Stone' } } : { data: { packages: mockPackages } })) },
}));
jest.mock('../../hooks/usePackagePurchase', () => ({
  usePackagePurchase: () => ({ busy: false, state: { phase: 'idle' }, clearNotice: jest.fn(), start: jest.fn() }),
}));
const Sheet: typeof import('../PackageSelectionSheet').default = require('../PackageSelectionSheet').default;

const open = async (packages: unknown[]) => {
  mockPackages = packages;
  const r = await render(<Sheet visible onDismiss={jest.fn()} onPaymentSuccess={jest.fn()} />);
  await r.findByTestId('package-card-p-1');
  return r;
};
const heard = (r: Awaited<ReturnType<typeof open>>, words: string) => reached(r.container as unknown as Drawn).filter((stop) => stop.says.includes(words)).length;

it('the picked plan says all its words, once, between its price and its terms; the other plan keeps two lines', async () => {
  const r = await open([pkg('p-1', 'Coaching', LONG), pkg('p-2', 'Coaching and calls', `${LONG} Two.`)]);
  for (const [picked, other] of [['p-1', 'p-2'], ['p-2', 'p-1']]) {
    await fireEvent.press(r.getByTestId(`package-card-${picked}`));
    const words = r.getByTestId(`package-card-words-${picked}`);
    expect(words).toHaveTextContent(picked === 'p-1' ? LONG : `${LONG} Two.`, { normalizeWhitespace: false } as never);
    expect(words.props.numberOfLines).toBeUndefined();
    expect(r.getByTestId(`package-card-words-${other}`).props.numberOfLines).toBe(2);
    expect(heard(r, 'The last words.')).toBe(1);
    const says = reached(r.container as unknown as Drawn).map((stop) => stop.says);
    expect(says.findIndex((s) => s.includes('The last words.'))).toBeLessThan(says.findIndex((s) => /^You pay /.test(s)));
  }
});

it('a plan with no words, or with blanks, draws no empty line', async () => {
  const r = await open([pkg('p-1', 'Coaching', null), pkg('p-2', 'Coaching and calls', '   ')]);
  for (const id of ['p-1', 'p-2']) {
    await fireEvent.press(r.getByTestId(`package-card-${id}`));
    expect(r.queryByTestId(`package-card-words-${id}`)).toBeNull();
    expect(r.getByTestId(`package-card-terms-${id}`)).toBeTruthy();
  }
});

it.each([[320, 1], [320, 2], [360, 1.3], [390, 1]])('laid out %d wide, text times %f: every line of the words stands on the glass, over the terms', async (width, fontScale) => {
  const r = await open([pkg('p-1', 'Coaching', LONG)]);
  await fireEvent.press(r.getByTestId('package-card-p-1'));
  const modal = [r.toJSON() as unknown as Part].flat().find((part) => part.type === 'Modal')!; // the sheet's own window: the whole glass
  const all = onPhone([{ type: 'View', props: { style: { flex: 1 } }, children: modal.children }], { width, height: 844, fontScale });
  const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
  const [words, terms, plan] = [at('package-card-words-p-1'), at('plan-terms'), at('package-card-p-1')];
  expect([words.x >= 0, words.x + words.width <= width, words.y >= plan.y + plan.height - 0.5, words.y + words.height <= terms.y + 0.5]).toEqual([true, true, true, true]);
  expect(words.height).toBeGreaterThan(19 * fontScale * 10); // far more than two lines
});
