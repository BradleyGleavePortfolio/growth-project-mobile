/**
 * FIX-1087-1 (m#1087 round 1: LO C2 = LS C2, the package sheet in the same change): VoiceOver and TalkBack
 * read a labelled radio by its label only ("name, price"), so the picked plan's terms (PlanTermsBlock: the
 * first charge and the renewal) must sit outside the card's radio element: right after it, in the card's
 * place, so a screen reader reaches them. They look the same, render once and move with a new pick.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../theme/ThemeProvider', () => {
  const t = jest.requireActual('../../theme/tokens');
  return { useTheme: () => ({ tokens: t.default, semanticColors: t.lightTokens, colorScheme: 'light' }) };
});
jest.mock('../../storage/mmkv', () => ({
  prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'synthetic-client', role: 'student' }) }));
const NEXT = '2026-11-14T12:00:00.000Z';
const PACKAGES = [
  {
    id: 'p-1', name: 'Monthly coaching', amount_cents: 4900, currency: 'usd', billing_type: 'recurring', interval: 'month',
    quote: { due_today_cents: 4900, currency: 'usd', first_charge_at: NEXT, trial_end: null },
  },
  {
    id: 'p-2', name: 'Strength monthly', amount_cents: 14900, currency: 'usd', billing_type: 'recurring', interval: 'month',
    quote: { due_today_cents: 14900, currency: 'usd', first_charge_at: NEXT, trial_end: null },
  },
];
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async (url: string) =>
      url === '/v1/clients/me/coach' ? { data: { id: 'coach-1', name: 'Avery Stone' } } : { data: { packages: PACKAGES } },
    ),
  },
}));
jest.mock('../../hooks/usePackagePurchase', () => ({
  usePackagePurchase: () => ({ busy: false, state: { phase: 'idle' }, clearNotice: jest.fn(), start: jest.fn() }),
}));

const Sheet: typeof import('../PackageSelectionSheet').default = require('../PackageSelectionSheet').default;

type Node = { props?: Record<string, unknown>; children?: unknown[] | null };
const kidsOf = (n: unknown): Node[] =>
  ((n && typeof n === 'object' ? (n as Node).children : null) ?? []).filter((k): k is Node => !!k && typeof k === 'object');
// The nodes on the path from the root to the node with this testID (that node excluded).
const ancestorsOf = (node: unknown, id: string): Node[] | null => {
  for (const k of kidsOf(node)) {
    if (k.props?.testID === id) return [node as Node];
    const p = ancestorsOf(k, id);
    if (p) return [node as Node, ...p];
  }
  return null;
};
// The node right after the node with this testID, among its parent's children.
const nextSiblingOf = (node: unknown, id: string): Node | null | undefined => {
  const kids = kidsOf(node);
  const i = kids.findIndex((k) => k.props?.testID === id);
  if (i >= 0) return kids[i + 1] ?? null;
  for (const k of kids) {
    const r = nextSiblingOf(k, id);
    if (r !== undefined) return r;
  }
  return undefined;
};
const holds = (node: unknown, id: string): boolean =>
  (node as Node | null)?.props?.testID === id || ancestorsOf(node, id) !== null;

it('C2 sheet: the picked card radio holds only its name and price; the terms are its next sibling and move with a new pick', async () => {
  const r = await render(<Sheet visible onDismiss={jest.fn()} onPaymentSuccess={jest.fn()} />);
  await waitFor(() => expect(r.getByTestId('package-card-p-1')).toBeTruthy());
  for (const [picked, other] of [[PACKAGES[0], PACKAGES[1]], [PACKAGES[1], PACKAGES[0]]] as const) {
    await fireEvent.press(r.getByTestId(`package-card-${picked.id}`));
    const card = r.getByTestId(`package-card-${picked.id}`);
    expect(card.props.accessibilityState).toMatchObject({ selected: true });
    const tree = r.toJSON();
    // No accessible element (the radio or any other) wraps the terms.
    const above = ancestorsOf(tree, 'plan-terms');
    expect(above).not.toBeNull();
    expect((above ?? []).filter((n) => n.props?.accessible === true || n.props?.accessibilityRole === 'radio')).toEqual([]);
    const price = `$${(picked.amount_cents / 100).toFixed(2)} a month`;
    expect(card).toHaveTextContent(`${picked.name}${price}`);
    expect(card.props.accessibilityLabel).toBe(`${picked.name}, ${price}`);
    expect(holds(nextSiblingOf(tree, `package-card-${picked.id}`), 'plan-terms')).toBe(true);
    expect(holds(nextSiblingOf(tree, `package-card-${other.id}`), 'plan-terms')).toBe(false);
    expect(r.getAllByTestId('plan-terms')).toHaveLength(1);
    // The picked card keeps its look: the 2 pt accent line on top, a 44 pt target.
    expect(StyleSheet.flatten(card.props.style).borderTopWidth).toBe(2);
    expect(StyleSheet.flatten(card.props.style).minHeight).toBeGreaterThanOrEqual(44);
  }
});
