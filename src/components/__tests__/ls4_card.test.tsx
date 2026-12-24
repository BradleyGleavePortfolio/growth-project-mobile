/** LS round 4: something went wrong in one part of a page that rolls, edge to edge, as AIBudgetMount stands on the coach's home. */
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../testSupport/openOnPhoneLs4';

const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
import ErrorBoundary from '../ErrorBoundary';

const Boom = (): React.ReactElement => { throw new Error('the meter'); };
/** CoachHomeScreen.tsx: the scroll area's content has room over and under it and none at its sides. */
const HOME = (
  <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 60, paddingBottom: 100 }}>
    <ErrorBoundary><Boom /></ErrorBoundary>
    <View style={{ height: 600 }}><Text>the rest of the page</Text></View>
  </ScrollView>
);
const glass = (width: number, height: number, fontScale: number, top: number, bottom: number): Phone => Object.assign(mockPhone, { width, height, fontScale, top, bottom, online: true });
const IPHONES = [[375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [402, 874, 62, 34], [430, 932, 59, 34], [320, 568, 20, 0], [320, 693, 48, 28]] as const;

jest.setTimeout(300000);
beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); });

it('comes to rest on every iPhone at every text size', async () => {
  const never: string[] = [], still: string[] = [];
  for (const [w, h, top, bottom] of IPHONES) for (const text of [0.823, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571]) {
    const hand = await takePhone({ render, act }, glass(w, h, text, top, bottom), 'phone');
    try {
      await hand.open(HOME);
      const at = hand.at('error-boundary');
      still.push(`${w}x${h} at ${text}: ${Math.round(at.width)} by ${Math.round(at.height)}, 0.6 of the window ${Math.round(h * 0.6)}, layouts ${hand.layouts()}`);
    } catch (e) { never.push(`${w}x${h} at ${text}: ${(e as Error).message}`); }
    await hand.v.unmount();
  }
  process.stdout.write(`LS4CARD never ${never.length} still ${still.length}\n${never.map((x) => `LS4NEVER ${x}`).join('\n')}\n${still.map((x) => `LS4STILL ${x}`).join('\n')}\n`);
  expect(never).toEqual([]);
});
