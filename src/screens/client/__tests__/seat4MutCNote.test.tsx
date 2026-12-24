/**
 * EDGES-C-M, fix round 3: What you unlocked right after buying, with no signal. "What is included did not load" and "Your
 * purchase went through ..." are whole as the page opens, over the buttons, on a whole phone with the app's own offline
 * band, laid out by the phone's own engine. The page looks where its note ends (useInSight): first the mark over the note
 * makes way, then the buttons follow the note. With room it is as it was.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhone';

const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../../ui/layout/useInSight', () => jest.requireActual('../../../ui/layout/useInSightMC'));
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

const FAIL = { ok: false, reason: 'error' };
const TWO_LINES = 'Twelve-week strength and conditioning';
const NOTCH = { top: 47, bottom: 34 }, HOME_BUTTON = { top: 20, bottom: 0 }, BUTTONS = { top: 24, bottom: 48 }, ZOOMED = { top: 39, bottom: 28 };
const glass = (width: number, height: number, fontScale: number, edges: object, online: boolean): Phone => Object.assign(mockPhone, { width, height, fontScale, ...edges, online });
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
const opened = async (name: string | undefined, answer: object, ...size: Parameters<typeof glass>) => {
  mockParams = { purchaseId: 'buy1', packageName: name };
  mockDrops.mockResolvedValue(answer);
  await hand.open(<PurchaseUnpackScreen />, glass(...size));
};
const id = 'purchase-unpack-error';
const whole = (words: RegExp, page = id) => hand.inSight(hand.v.getByText(words), `${page}-scroll`).whole;
const stands = (page = id) => [hand.v.queryByTestId('edge-seal', { includeHiddenElements: true }) ? 'mark' : 'no mark', hand.v.queryByTestId(`${page}-footer`) ? 'pinned' : 'follows'].join(', ');

jest.setTimeout(300000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 1, NOTCH, true)); });
afterEach(async () => { await hand.v.unmount(); });

it('360 by 640 with normal text, no signal, a plan name of two lines: the note is whole, and Retry is in sight right under it', async () => {
  await opened(TWO_LINES, FAIL, 360, 640, 1, BUTTONS, false);
  expect(whole(/^What is included did not load$/)).toBe(true);
  expect(whole(/^Your purchase went through/)).toBe(true);
  expect(stands()).toBe('no mark, follows');
  expect(hand.inSight('purchase-unpack-retry', `${id}-scroll`).whole).toBe(true);
  expect(hand.layouts()).toBeLessThanOrEqual(4);
});

it('with normal text the note is whole on every phone, with and without a signal, with a short name and a long one', async () => {
  const cut: string[] = [];
  for (const [width, height, edges] of [[390, 844, NOTCH], [375, 812, NOTCH], [375, 667, HOME_BUTTON], [360, 640, BUTTONS], [360, 740, BUTTONS], [360, 800, BUTTONS], [320, 693, ZOOMED], [320, 568, HOME_BUTTON]] as const) {
    for (const online of [true, false]) {
      for (const name of ['Monthly coaching', TWO_LINES, `${TWO_LINES} coaching`]) {
        for (const [answer, page, title, words] of [
          [FAIL, id, /^What is included did not load$/, /^Your purchase went through/],
          [{ ok: true, data: [] }, 'purchase-unpack-empty', /^Nothing released yet/, /^Items appear here/],
          [{ ok: false, reason: 'not_configured' }, 'purchase-unpack-not-configured', /^Purchase complete$/, /^Items appear in Deliverables/],
        ] as const) {
          await opened(name, answer, width, height, 1, edges, online);
          if (!whole(title, page) || !whole(words, page) || hand.layouts() > 4) cut.push(`${width} by ${height}, ${online ? 'signal' : 'no signal'}, ${name}: ${page}`);
        }
      }
    }
  }
  expect(cut).toEqual([]);
});

it.each([
  [390, 844, 1, NOTCH, true, 'mark, pinned'], [390, 844, 1, NOTCH, false, 'mark, pinned'], [390, 844, 1.3, NOTCH, true, 'mark, pinned'], [390, 844, 1.6, NOTCH, true, 'mark, follows'],
  [360, 640, 1, BUTTONS, false, 'no mark, pinned'], [375, 667, 1, HOME_BUTTON, true, 'mark, pinned'], [375, 667, 1, HOME_BUTTON, false, 'no mark, pinned'],
] as const)('%s by %s at %s: the mark first makes way, then the buttons follow; with room it is as it was', async (width, height, textSize, edges, online, how) => {
  await opened('Monthly coaching', FAIL, width, height, textSize, edges, online);
  expect(stands()).toBe(how);
});

it('the signal is back and Retry brings the list: its page starts anew, with its buttons pinned', async () => {
  await opened(TWO_LINES, FAIL, 360, 640, 1, BUTTONS, false);
  expect(stands()).toBe('no mark, follows');
  await hand.change({ online: true });
  mockDrops.mockResolvedValue({ ok: true, data: [{ id: '1', asset_type: 'workout_program', asset_id: 'a', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Strength base', display_caption: null, fire_at: null, fired_at: '2026-05-01T10:00:00Z', status: 'fired', materialised_ref: 'm' }] });
  await fireEvent.press(hand.v.getByTestId('purchase-unpack-retry'));
  await waitFor(() => expect(hand.v.getByTestId('purchase-unpack-list')).toBeTruthy());
  await hand.change({});
  expect(stands('purchase-unpack-list')).toBe('no mark, pinned'); // a list has no mark
  await act(async () => undefined);
});

it('a finger on one state does not hold the next: the new note is whole too', async () => {
  await opened(TWO_LINES, FAIL, 360, 640, 1, BUTTONS, false);
  await act(async () => { (hand.v.getByTestId(`${id}-scroll`).props.onScrollBeginDrag as () => void)(); });
  mockDrops.mockResolvedValue({ ok: true, data: [] });
  await fireEvent.press(hand.v.getByTestId('purchase-unpack-retry'));
  await waitFor(() => expect(hand.v.getByTestId('purchase-unpack-empty')).toBeTruthy());
  await hand.change({});
  expect(stands('purchase-unpack-empty')).toBe('no mark, pinned');
  expect(whole(/^Items appear here/, 'purchase-unpack-empty')).toBe(true);
});
