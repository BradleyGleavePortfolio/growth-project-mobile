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
import R3 from '../PurchaseUnpackScreenR3';
import T1 from '../PurchaseUnpackScreenT1';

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


it('Retry in sight as the page opens: main, round 3, now, and with the mark gone where the buttons roll', async () => {
  mockDrops.mockResolvedValue(ERROR[0]);
  const out: string[] = [];
  for (const [title, name] of [['short', 'Monthly coaching'], ['two lines', 'Twelve-week strength and conditioning']] as const) for (const [w, h, top, bottom] of PHONES) for (const online of [true, false]) for (const text of [0.823, 0.941, 1, 1.118, 1.235, 1.353]) {
    mockParams = { purchaseId: 'buy1', packageName: name };
    const got: string[] = [];
    for (const Page of [Main, R3, Now, T1]) {
      await hand.open(<Page />, glass(w, h, top, bottom, text, online));
      const words = hand.inSight(hand.v.getByText(ERROR[3]), `${ERROR[1]}-scroll`);
      got.push(`${r(sees('purchase-unpack-retry', ERROR[1]) * 100)}${words.whole ? '' : `(words ${r(words.sees)}/${r(words.of)})`}`);
    }
    if (got.some((g) => g !== '100')) out.push(`${title} ${w}x${h} ${online ? 'on' : 'off'} ${text}: main ${got[0]} r3 ${got[1]} now ${got[2]} trial ${got[3]} ${stands(ERROR[1])}`);
  }
  console.log(`SEAT4 retry\nSEAT4 ${out.join('\nSEAT4 ')}`);
});
