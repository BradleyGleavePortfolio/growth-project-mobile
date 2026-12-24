/** LS round 4: What you unlocked, the band that comes and goes and one state after another, in the order an iPhone tells it. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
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
import Main from '../PurchaseUnpackScreenMain';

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

it.each(['Monthly coaching', 'Twelve-week strength and conditioning'])('main beside this one: %s', async (plan) => {
  const out: string[] = []; const sum: Record<string, number> = {};
  for (const [w, h, top, bottom] of IPHONES) for (const text of [0.823, 1, 1.118, 1.235, 1.353, 1.786]) for (const online of [true, false]) for (const [name, answer, id, title, words] of STATES) {
    mockParams = { purchaseId: 'b', packageName: plan }; mockDrops.mockResolvedValue(answer);
    const see = () => [title, words].map((x) => hand.inSight(hand.v.getByText(x), `${id}-scroll`));
    await hand.open(<Main />, glass(w, h, text, top, bottom, online)); const was = see();
    await hand.open(<PurchaseUnpackScreen />, glass(w, h, text, top, bottom, online)); const now = see();
    const key = `main ${was.every((x) => x.whole) ? 'whole' : 'cut'} now ${now.every((x) => x.whole) ? 'whole' : 'cut'}`; sum[key] = (sum[key] ?? 0) + 1;
    if (was.every((x) => x.whole) && !now.every((x) => x.whole)) out.push(`${plan} ${name} ${w}x${h}/${top} at ${text} ${online ? 'signal' : 'no signal'}: main title ${Math.round(was[0].sees)}/${Math.round(was[0].of)} words ${Math.round(was[1].sees)}/${Math.round(was[1].of)}, now title ${Math.round(now[0].sees)}/${Math.round(now[0].of)} words ${Math.round(now[1].sees)}/${Math.round(now[1].of)}`);
  }
  console.log(`LS4MAIN ${plan} ${JSON.stringify(sum)}\n${out.map((x) => `LS4LESS ${x}`).join('\n')}`);
});
