/** LS round 4: the band comes and goes, and the text size changes, while the page is open, in the order an iPhone tells it. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { rolled, takePhone, type Phone } from '../../../testSupport/openOnPhoneLs4';

jest.mock('../../../ui/layout/useInSight', () => jest.requireActual('../../../ui/layout/ls4mut2'));
const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
import JoinCoachState, { COMMUNITY_LOCK_BODY, COMMUNITY_LOCK_TITLE, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachState';
import { FormerCoachCard } from '../../community/FormerCoach';

const press = jest.fn();
const ROMAN = <JoinCoachState roman title={ROMAN_LOCK_TITLE} body={ROMAN_LOCK_BODY} onBack={press} testID="lock" />;
const CARD = (name: string) => <JoinCoachState title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} edges={['top']} extra={<FormerCoachCard name={name} onPress={press} testID="lock-card" />} testID="lock" />;
const SIZES = [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
const IPHONES = [[375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [420, 912, 68, 34], [430, 932, 59, 34], [440, 956, 62, 34], [320, 568, 20, 0], [320, 693, 39, 28], [320, 693, 48, 28], [375, 812, 41, 30]] as const;
const glass = (width: number, height: number, fontScale: number, top: number, bottom: number, online: boolean): Phone => Object.assign(mockPhone, { width, height, fontScale, top, bottom, online });
type Hand = Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
let hand: Hand;
let quiet: () => void;
const stands = () => {
  if (hand.v.queryByTestId('edge-seal', { includeHiddenElements: true })) return 0;
  if (hand.v.queryByTestId('lock-footer')) return 1;
  const line = hand.v.queryByTestId('lock-crisis');
  return line && hand.at('lock-crisis').y < hand.at(hand.v.getByText(ROMAN_LOCK_BODY)).y ? 3 : 2;
};
jest.setTimeout(900000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 1, 47, 34, true), 'phone'); quiet = hand.answersAtOnce(); });
afterEach(async () => { quiet(); await hand.v.unmount(); });

it.each([[390, 844, 1.3, 47, 34], [375, 812, 1.235, 50, 34], [320, 693, 1, 48, 28], [393, 852, 1.353, 59, 34]] as const)('%s by %s at %s: the page is rolled by 60 as the band comes: the line still has its room when it is rolled back', async (w, h, text, top, bottom) => {
  await hand.open(ROMAN, glass(w, h, text, top, bottom, true));
  rolled.by = 60;
  try { await hand.change({ online: false }); } finally { rolled.by = 0; }
  expect(hand.inSight('lock-crisis', 'lock-scroll').whole).toBe(true);
});
