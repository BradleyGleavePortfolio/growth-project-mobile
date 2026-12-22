/**
 * EDGES-C-M: What you unlocked and What your plan includes wear the owner's picked look (MOCK-C5 style C C_unlocks,
 * C_empty). Look only: the reads, the doors and every word are pinned by purchaseUnpackScreen and deliverablesScreen.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockBand = jest.fn();
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: (c: string) => mockBand(c), useStatusBarBandWhile: jest.fn() }));
const mockHaptic = jest.fn(async () => undefined);
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { softImpact: () => mockHaptic(), selection: jest.fn(async () => undefined), error: jest.fn(async () => undefined), success: jest.fn(async () => undefined) },
}));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined };
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext({ isFocused: () => true }),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: { purchaseId: 'buy1', packageName: 'Monthly coaching' } }),
  useFocusEffect: jest.fn(),
}));
const mockFlags = { clientBillingV2: true };
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: new Proxy(real.featureFlags, { get: (t, k) => (k === 'clientBillingV2' ? mockFlags.clientBillingV2 : t[k]) }) };
});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Carter' } })) } }));
let mockDrops: Promise<unknown> = Promise.resolve(null);
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getPurchaseDrops: () => mockDrops,
    getPackages: async () => ({ ok: true, data: [{ id: 'p1', name: 'Monthly coaching', type: 'recurring' }] }),
    getPurchases: async () => ({ ok: true, data: [{ id: 'buy1', package_id: 'p1', status: 'active', entitlement_active: true, first_charge_cents: 14900, currency: 'usd' }] }),
  },
}));

import PurchaseUnpackScreen from '../PurchaseUnpackScreen';
import DeliverablesScreen from '../DeliverablesScreen';
import { colors, layout, lightTokens, radius } from '../../../theme/tokens';

type Node = { type?: string; props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
type View = Awaited<ReturnType<typeof render>>;
const GREEN = lightTokens.surface.masthead;
const css = (n: unknown) => {
  const st = (n as Node).props.style;
  return (StyleSheet.flatten((typeof st === 'function' ? st({ pressed: false }) : st) as object) ?? {}) as Record<string, unknown>;
};
const ground = (n: unknown): unknown => {
  for (let p = (n as Node).parent; p; p = p.parent) if (css(p).backgroundColor) return css(p).backgroundColor;
  return null;
};
const inside = (n: unknown, testID: string) => {
  for (let p = n as Node | null; p; p = p.parent) if (p.props.testID === testID) return true;
  return false;
};
const hidden = { includeHiddenElements: true };
const SOON = new Date(Date.now() + 40 * 86400000);
const soon = `Unlocks ${SOON.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
const drop = (id: string, over: object = {}) => ({
  id, asset_type: 'workout_program', asset_id: 'a', asset_revision_id: null, cadence_kind: 'immediate', display_title: `Item ${id}`,
  display_caption: null, fire_at: null, fired_at: '2026-05-01T10:00:00Z', status: 'fired', materialised_ref: 'm', ...over,
});
const later = (id: string, over: object = {}) => drop(id, { status: 'pending', fired_at: null, fire_at: SOON.toISOString(), materialised_ref: null, ...over });
const TWO = { ok: true, data: [drop('1'), later('2')] };

function expectMasthead(title: unknown, scroll: string) {
  expect((title as Node).props.accessibilityRole).toBe('header');
  expect(css(title)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400', color: lightTokens.textOnAccent });
  expect(ground(title)).toBe(GREEN);
  expect(inside(title, scroll)).toBe(false);
  expect(mockBand).toHaveBeenLastCalledWith(GREEN);
}
const expectButton = (button: unknown) => expect(css(button)).toMatchObject({ minHeight: layout.buttonHeight, borderRadius: radius.button, backgroundColor: lightTokens.accent });

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.clientBillingV2 = true;
  mockDrops = Promise.resolve(TWO);
});
const unpack = async (id: string) => {
  const v = await render(<PurchaseUnpackScreen />);
  await waitFor(() => expect(v.getByTestId(id)).toBeTruthy());
  return v;
};
const included = async (id: string) => {
  const v = await render(<DeliverablesScreen />);
  await waitFor(() => expect(v.getByTestId(id)).toBeTruthy());
  return v;
};

describe('What you unlocked', () => {
  it('stands on the green: the plan, what was paid, the coach\'s letter and Back; the two buttons stay pinned', async () => {
    const v = await unpack('purchase-unpack-list');
    expectMasthead(v.getByText('Monthly coaching'), 'purchase-unpack-list-scroll');
    expect(ground(v.getByText('$149.00 paid'))).toBe(GREEN);
    await waitFor(() => expect(v.getByTestId('coach-mark', hidden)).toBeTruthy());
    await fireEvent.press(v.getByRole('button', { name: 'Back' }));
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    expectButton(v.getByTestId('purchase-unpack-done'));
    expect(inside(v.getByTestId('purchase-unpack-done'), 'purchase-unpack-list-footer')).toBe(true);
    expect(inside(v.getByTestId('purchase-unpack-go-to-deliverables'), 'purchase-unpack-list-footer')).toBe(true);
    expect(css(v.getByText('Ready to use. Tap to open.')).color).toBe(colors.graphite);
  });

  it.each([
    ['nothing released', { ok: true, data: [] }, 'purchase-unpack-empty', 'Nothing released yet.', 'purchase-unpack-done'],
    ['no list here', { ok: false, reason: 'not_configured' }, 'purchase-unpack-not-configured', 'Purchase complete', 'purchase-unpack-done'],
    ['not loaded', { ok: false, reason: 'error' }, 'purchase-unpack-error', 'What is included did not load', 'purchase-unpack-retry'],
  ])('%s: the same green, a gold ring, a serif title and one forest button', async (_n, answer, id, title, button) => {
    mockDrops = Promise.resolve(answer);
    const v = await unpack(id);
    expectMasthead(v.getByText('Monthly coaching'), `${id}-scroll`);
    expect(css(v.getByTestId('edge-seal', hidden)).borderColor).toBe(colors.romanAccent);
    expect(css(v.getByText(title))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', textAlign: 'center' });
    expectButton(v.getByTestId(button));
  });

  it('while it loads the green and the plan\'s name are already there', async () => {
    mockDrops = new Promise(() => undefined);
    const v = await render(<PurchaseUnpackScreen />);
    expect(v.getByTestId('purchase-unpack-skeleton')).toBeTruthy();
    expectMasthead(v.getByText('Monthly coaching'), 'purchase-unpack-skeleton');
  });

  it('with the switch off the page is the one of before', async () => {
    mockFlags.clientBillingV2 = false;
    const v = await unpack('purchase-unpack-list');
    expect(v.getByText("You're in")).toBeTruthy();
    expect(ground(v.getByText('Monthly coaching'))).not.toBe(GREEN);
  });
});

describe('What your plan includes', () => {
  it('stands on the green with Back, which keeps its light touch', async () => {
    const v = await included('deliverables-list');
    expectMasthead(v.getByText('Monthly coaching • Deliverables'), 'deliverables-list');
    await fireEvent.press(v.getByTestId('deliverables-back'));
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    expect(mockHaptic).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['nothing listed', { ok: true, data: [] }, 'deliverables-empty', 'No content listed'],
    ['no list here', { ok: false, reason: 'not_configured' }, 'deliverables-empty', 'Content list unavailable'],
    ['not loaded', { ok: false, reason: 'error' }, 'deliverables-error', 'Deliverables did not load'],
  ])('%s: a gold ring and a serif title under the same green', async (_n, answer, id, title) => {
    mockDrops = Promise.resolve(answer);
    const v = await included(id);
    expectMasthead(v.getByText('Monthly coaching • Deliverables'), id);
    expect(css(v.getByTestId('edge-seal', hidden)).borderColor).toBe(colors.romanAccent);
    expect(css(v.getByText(title)).fontFamily).toBe('CormorantGaramond_400Regular');
    if (id === 'deliverables-error') expectButton(v.getByTestId('deliverables-retry'));
  });
});

describe('the rows of both pages', () => {
  const icons = (v: View, id: string) => {
    const walk = (n: unknown): Node[] => (n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(walk)] : []);
    return walk(v.getByTestId(id)).filter((n) => n.props.selectable === false || String(css(n).fontFamily) === 'ionicons').map((n) => css(n).color);
  };
  it('ready: a forest mark, the title in ink, the small lines in graphite; waiting: the day on the right in the serif', async () => {
    const v = await unpack('purchase-unpack-list');
    expect(icons(v, 'drop-row-1')[0]).toBe(lightTokens.accentText);
    expect(css(v.getByText('Item 1')).color).toBe(lightTokens.textPrimary);
    expect(css(v.getByText(/^Delivered/)).color).toBe(colors.graphite);
    expect(icons(v, 'drop-row-2')[0]).toBe(lightTokens.accentText);
    expect(String(css(v.getByText(soon)).fontFamily)).toMatch(/^Cormorant/);
    expect(css(v.getByText(soon)).textAlign).toBe('right');
  });

  it('a name that ends in a lone figure keeps it with the word before', async () => {
    mockDrops = Promise.resolve({ ok: true, data: [{ ...TWO.data[0], display_title: 'Strength base, weeks 1 to 4' }] });
    const v = await included('deliverables-list');
    expect(v.getByText('Strength base, weeks 1 to 4').props.children).toBe('Strength base, weeks 1 to\u00a04');
  });

  it('a waiting row that names a step, not a day, keeps its sentence under the title', async () => {
    mockDrops = Promise.resolve({ ok: true, data: [later('3', { fire_at: null, cadence_kind: 'on_completion', display_caption: 'Week 1' })] });
    const v = await unpack('purchase-unpack-list');
    expect(css(v.getByText('Unlocks when you complete Week 1')).textAlign).not.toBe('right');
  });
});
