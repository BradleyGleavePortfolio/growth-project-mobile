/** LS round 4: What you unlocked, the band that comes and goes and one state after another, in the order an iPhone tells it. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhoneLs4';

const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined };
let mockParams: object = {};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }) }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientBillingV2: true } };
});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(() => new Promise(() => undefined)) } }));
const mockDrops = jest.fn();
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getPurchaseDrops: () => mockDrops(), getPackages: async () => ({ ok: false, reason: 'error' }), getPurchases: async () => ({ ok: false, reason: 'error' }) },
}));
import PurchaseUnpackScreen from '../PurchaseUnpackScreen';

const SIZES = [0.823, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 3.143, 3.571];
const IPHONES = [[375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [420, 912, 68, 34], [430, 932, 59, 34], [440, 956, 62, 34], [320, 568, 20, 0], [320, 693, 48, 28]] as const;
const STATES = [
  ['error', { ok: false, reason: 'error' }, 'purchase-unpack-error', /^What is included did not load$/, /^Your purchase went through/],
  ['empty', { ok: true, data: [] }, 'purchase-unpack-empty', /^Nothing released yet/, /^Items appear here/],
  ['not_configured', { ok: false, reason: 'not_configured' }, 'purchase-unpack-not-configured', /^Purchase complete$/, /^Items appear in Deliverables/],
] as const;
const glass = (width: number, height: number, fontScale: number, top: number, bottom: number, online: boolean): Phone => Object.assign(mockPhone, { width, height, fontScale, top, bottom, online });
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
let quiet: () => void;
const stands = (id: string) => (hand.v.queryByTestId('edge-seal', { includeHiddenElements: true }) ? 0 : hand.v.queryByTestId(`${id}-footer`) ? 1 : 2);
jest.setTimeout(900000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 1, 47, 34, true), 'phone'); quiet = hand.answersAtOnce(); });
afterEach(async () => { quiet(); await hand.v.unmount(); });

it.each(['Monthly coaching', 'Twelve-week strength and conditioning'])('the band comes and goes over the three notes: %s', async (plan) => {
  const further: string[] = [], bad: string[] = [], cut: string[] = [];
  for (const [w, h, top, bottom] of IPHONES) for (const text of SIZES) for (const [name, answer, id, title, words] of STATES) {
    mockParams = { purchaseId: 'b', packageName: plan }; mockDrops.mockResolvedValue(answer);
    const see = () => ({ step: stands(id), title: hand.inSight(hand.v.getByText(title), `${id}-scroll`), words: hand.inSight(hand.v.getByText(words), `${id}-scroll`), layouts: hand.layouts() });
    await hand.open(<PurchaseUnpackScreen />, glass(w, h, text, top, bottom, true)); const on = see();
    await hand.change({ online: false }); const came = see();
    await hand.change({ online: true }); const went = see();
    await hand.open(<PurchaseUnpackScreen />, glass(w, h, text, top, bottom, false)); const off = see();
    const say = `${plan} ${name} ${w}x${h}/${top} at ${text}: on ${on.step} came ${came.step} went ${went.step} | off ${off.step}`;
    if (came.step !== off.step || went.step !== on.step) further.push(say);
    if ((off.words.whole && !came.words.whole) || (on.words.whole && !went.words.whole)) bad.push(say);
    if (Math.max(came.layouts, went.layouts) > 6) bad.push(`${say} layouts ${came.layouts} ${went.layouts}`);
    if (!hand.v.queryByRole('button', { name: 'Back' })) bad.push(`${say} no Back`);
    for (const [which, s] of [['signal', on], ['no signal', off]] as const) if (!s.title.whole || !s.words.whole) cut.push(`${say} ${which}: title ${Math.round(s.title.sees)}/${Math.round(s.title.of)} words ${Math.round(s.words.sees)}/${Math.round(s.words.of)}`);
  }
  console.log(`LS4NOTE ${plan} further ${further.length} bad ${bad.length} cut ${cut.length}\n${further.map((x) => `LS4FURTHER ${x}`).join('\n')}\n${bad.map((x) => `LS4BAD ${x}`).join('\n')}\n${cut.map((x) => `LS4CUT ${x}`).join('\n')}`);
  expect(bad).toEqual([]);
});

it('one state after another in one stay: each is as when opened fresh', async () => {
  const other: string[] = [];
  const list = { ok: true, data: [{ id: '1', asset_type: 'workout_program', asset_id: 'a', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Strength base', display_caption: null, fire_at: null, fired_at: '2026-05-01T10:00:00Z', status: 'fired', materialised_ref: 'm' }] };
  const ALL = [...STATES.map(([n, a, id]) => [n, a, id] as const), ['list', list, 'purchase-unpack-list'] as const];
  mockParams = { purchaseId: 'b', packageName: 'Twelve-week strength and conditioning' };
  for (const [w, h, top, bottom] of IPHONES) for (const text of [1, 1.353, 2.143]) for (const online of [true, false]) {
    const fresh: Record<string, number> = {};
    for (const [n, a, id] of ALL) { mockDrops.mockResolvedValue(a); await hand.open(<PurchaseUnpackScreen />, glass(w, h, text, top, bottom, online)); fresh[n] = stands(id); }
    mockDrops.mockResolvedValue(ALL[0][1]); await hand.open(<PurchaseUnpackScreen />, glass(w, h, text, top, bottom, online));
    let at: string = ALL[0][2];
    for (const i of [1, 0, 2, 3, 0, 3, 1, 2, 0]) {
      const [n, a, id] = ALL[i];
      mockDrops.mockResolvedValue(a);
      const scroll = hand.v.getByTestId(`${at}-scroll`);
      await act(async () => { (scroll.props.onScrollBeginDrag as () => void)(); });
      await act(async () => { await ((scroll.props.refreshControl as React.ReactElement<{ onRefresh: () => Promise<void> }>).props.onRefresh()); });
      await waitFor(() => expect(hand.v.getByTestId(id)).toBeTruthy());
      await hand.change({});
      if (stands(id) !== fresh[n]) other.push(`${w}x${h} at ${text} ${online}: ${at} to ${n}: ${stands(id)} opened ${fresh[n]}`);
      at = id;
    }
  }
  console.log(`LS4STATES other ${other.length}\n${other.map((x) => `LS4STATEDIFF ${x}`).join('\n')}`);
  expect(other).toEqual([]);
});

it('Retry with the same answer: the page does not move and does not blink', async () => {
  mockParams = { purchaseId: 'b', packageName: 'Twelve-week strength and conditioning' }; mockDrops.mockResolvedValue(STATES[0][1]);
  await hand.open(<PurchaseUnpackScreen />, glass(375, 667, 1, 20, 0, false));
  const was = [stands('purchase-unpack-error'), hand.at('purchase-unpack-retry').y];
  const area = hand.v.getByTestId('purchase-unpack-error-scroll');
  await fireEvent.press(hand.v.getByTestId('purchase-unpack-retry'));
  await act(async () => undefined);
  await hand.change({});
  expect([stands('purchase-unpack-error'), hand.at('purchase-unpack-retry').y]).toEqual(was);
  expect(hand.v.getByTestId('purchase-unpack-error-scroll') === area).toBe(true);
});
