/** Review sweep (LO round 4): What you unlocked, main's real page beside this one, iPhones of v1, a phone that answers at once. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhone';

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
let mockCoach: () => Promise<unknown> = () => new Promise(() => undefined);
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(() => mockCoach()) } }));
const mockDrops = jest.fn();
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getPurchaseDrops: () => mockDrops(), getPackages: async () => ({ ok: false, reason: 'error' }), getPurchases: async () => ({ ok: false, reason: 'error' }) },
}));
import Now from '../PurchaseUnpackScreen';
import Main from '../PurchaseUnpackScreenMain';

const PHONES = [[375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [414, 736, 20, 0], [420, 912, 68, 34], [430, 932, 59, 34], [440, 956, 62, 34], [320, 568, 20, 0], [320, 693, 39, 28]] as const;
const TEXT = [0.823, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
const glass = (width: number, height: number, top: number, bottom: number, fontScale: number, online: boolean): Phone => Object.assign(mockPhone, { width, height, fontScale, top, bottom, online });
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
let still: () => void;
const has = (id: string) => !!hand.v.queryByTestId(id, { includeHiddenElements: true });
const stands = (id: string) => `${has('edge-seal') ? 'mark' : 'none'}${has(`${id}-footer`) ? '+pinned' : ''}`;
const ERROR = [{ ok: false, reason: 'error' }, 'purchase-unpack-error', /^What is included did not load$/, /^Your purchase went through/] as const;
const EMPTY = [{ ok: true, data: [] }, 'purchase-unpack-empty', /^Nothing released yet/, /^Items appear here/] as const;
const NONE = [{ ok: false, reason: 'not_configured' }, 'purchase-unpack-not-configured', /^Purchase complete$/, /^Items appear in Deliverables/] as const;
const r = Math.round;
const where = (id: string) => (has(`${id}-footer`) ? 1e9 : hand.at(`${id}-scroll`).y + hand.at(`${id}-scroll`).height);
const sees = (part: string, id: string) => { const p = hand.at(part); return Math.max(0, Math.min(p.y + p.height, where(id)) - p.y) / p.height; };

jest.setTimeout(1200000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 47, 34, 1, true)); still = hand.answersAtOnce(); mockCoach = () => new Promise(() => undefined); });
afterEach(async () => { still(); await hand.v.unmount(); });

const sweep = async (what: string, [answer, id, title, words]: typeof ERROR | typeof EMPTY | typeof NONE, name: string | undefined) => {
  const less: string[] = [], moved: string[] = [], out: string[] = [], retry: string[] = [], titles: string[] = [];
  let cases = 0, mainWhole = 0, nowWhole = 0;
  mockParams = { purchaseId: 'buy1', packageName: name };
  mockDrops.mockResolvedValue(answer);
  const press = id === 'purchase-unpack-error' ? 'purchase-unpack-retry' : 'purchase-unpack-done';
  for (const [w, h, top, bottom] of PHONES) for (const online of [true, false]) {
    let row = '';
    for (const text of TEXT) {
      cases++;
      const at = `${w}x${h} ${online ? 'on' : 'off'} ${text}`;
      await hand.open(<Main />, glass(w, h, top, bottom, text, online));
      const before = hand.inSight(hand.v.getByText(words), `${id}-scroll`), titleBefore = hand.inSight(hand.v.getByText(title), `${id}-scroll`), pressBefore = sees(press, id);
      await hand.open(<Now />, glass(w, h, top, bottom, text, online));
      const after = hand.inSight(hand.v.getByText(words), `${id}-scroll`);
      const heading = name ? hand.inSight(hand.v.getByText(title), `${id}-scroll`) : null;
      if (hand.layouts() !== 1) moved.push(`${at}: ${hand.layouts()} layouts`);
      if (before.whole) mainWhole++;
      if (after.whole) nowWhole++;
      if (!after.whole && (before.whole || after.sees < before.sees - 0.5)) less.push(`${at}: ${r(after.sees)}/${r(after.of)} main ${r(before.sees)}/${r(before.of)}`);
      if (heading && !heading.whole && titleBefore.whole) titles.push(`${at}: ${r(heading.sees)}/${r(heading.of)}`);
      if (pressBefore > 0.99 && sees(press, id) < 0.99) retry.push(`${at}: ${r(sees(press, id) * 100)}%`);
      if (!has('purchase-unpack-back') && !hand.v.queryAllByRole('button', { name: 'Back' }).length) less.push(`${at}: no Back`);
      row += ` ${stands(id)}${after.whole ? '' : `(${r(after.sees)}/${r(after.of)}|${r(before.sees)}/${r(before.of)})`}`;
    }
    out.push(`${w}x${h} ${online ? 'on ' : 'off'}:${row}`);
  }
  console.log(`SEAT4 ${what}: cases ${cases}, main whole ${mainWhole}, now whole ${nowWhole}\nSEAT4 ${out.join('\nSEAT4 ')}\nSEAT4 less: ${less.join('; ')}\nSEAT4 title cut, whole on main: ${titles.join('; ')}\nSEAT4 button whole on main, not now: ${retry.join('; ')}\nSEAT4 moved: ${moved.join('; ')}`);
  expect({ moved }).toEqual({ moved: [] });
};
it('error, short name', () => sweep('error short', ERROR, 'Monthly coaching'));
it('error, two lines', () => sweep('error two lines', ERROR, 'Twelve-week strength and conditioning'));
it('error, no name', () => sweep('error no name', ERROR, undefined));
it('empty, two lines', () => sweep('empty two lines', EMPTY, 'Twelve-week strength and conditioning'));
it('not configured, two lines', () => sweep('not configured two lines', NONE, 'Twelve-week strength and conditioning'));

it('the coach name comes a moment later: nothing moves', async () => {
  const moved: string[] = [];
  mockDrops.mockResolvedValue(ERROR[0]);
  for (const name of ['Monthly coaching', 'Twelve-week strength and conditioning', undefined]) for (const [w, h, top, bottom] of PHONES) for (const text of [1, 1.235, 1.353]) {
    let come: (v: unknown) => void = () => undefined;
    mockCoach = () => new Promise((ok) => { come = ok; });
    mockParams = { purchaseId: 'buy1', packageName: name };
    await hand.open(<Now />, glass(w, h, top, bottom, text, false));
    const before = [stands(ERROR[1]), hand.at(hand.v.getByText(ERROR[3])).y];
    await act(async () => { come({ data: { name: 'Alexandrina Featherstonehaugh' } }); });
    await hand.change({});
    const after = [stands(ERROR[1]), hand.at(hand.v.getByText(ERROR[3])).y];
    if (JSON.stringify(before) !== JSON.stringify(after)) moved.push(`${name} ${w}x${h} ${text}: ${before} then ${after}`);
  }
  expect(moved).toEqual([]);
});

it('the band comes and goes: it ends as a page opened there', async () => {
  const path: string[] = [];
  mockDrops.mockResolvedValue(ERROR[0]);
  mockParams = { purchaseId: 'buy1', packageName: 'Twelve-week strength and conditioning' };
  for (const [w, h, top, bottom] of PHONES) for (const text of [1, 1.118, 1.235, 1.353, 1.786]) {
    await hand.open(<Now />, glass(w, h, top, bottom, text, false));
    const off = stands(ERROR[1]);
    await hand.open(<Now />, glass(w, h, top, bottom, text, true));
    const on = stands(ERROR[1]);
    await hand.change({ online: false });
    const one = stands(ERROR[1]);
    await hand.change({ online: true });
    if (one !== off || stands(ERROR[1]) !== on) path.push(`${w}x${h} ${text}: ${on} ${off} | ${one} ${stands(ERROR[1])}`);
  }
  expect(path).toEqual([]);
});
