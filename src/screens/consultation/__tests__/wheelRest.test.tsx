/**
 * WHEEL-REST-M: where a wheel comes to rest on Android after a nudge that keeps its value. ReactScrollViewManager.kt
 * cuts snapToInterval to whole pixels, (snapToInterval * density).toInt(), and ReactScrollView.flingAndSnap rests at a
 * whole multiple of that; snapToOffsets is cut one by one. A cut row adds up: at the 102nd row it is many times the cut.
 */
import React from 'react';
import { Dimensions, StyleSheet, type ViewStyle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Wheel } from '../components';
import { lightTokens } from '../../../theme/tokens';

const mockTokens = lightTokens;
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));

const HIDDEN = { includeHiddenElements: true };
const POUNDS = Array.from({ length: 531 }, (_, i) => 70 + i);
const window = (fontScale: number, DENSITY: number) => { const size = { width: 360, height: 780, scale: DENSITY, fontScale }; Dimensions.set({ window: size, screen: size }); };
afterEach(() => window(1, 3));

it.each([3, 2.625, 2.75, 2.8125, 3.5, 3.75].flatMap((d) => [1, 1.15, 1.3, 2].map((f) => [d, f] as const)))('%f pixels a point, text of %f: after a nudge the wheel of 172 lb rests on its row, not between two', async (DENSITY, fontScale) => {
  window(fontScale, DENSITY);
  const r = await render(<Wheel label="Weight" values={POUNDS} value={172} format={(x) => `${x} lb`} onChange={jest.fn()} testID="wheel" />);
  await act(async () => { fireEvent(r.getByTestId('wheel'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 132, height: 220 } } }); });
  const { snapToInterval, snapToOffsets } = r.getByTestId('wheel-scroll', HIDDEN).props as { snapToInterval?: number; snapToOffsets?: number[] };
  const row = (StyleSheet.flatten(r.getByTestId('wheel').props.style as ViewStyle).height as number) / (fontScale > 1.3 ? 3 : 5);
  const top = 102 * row * DENSITY;
  const step = Math.trunc(Math.fround(Math.fround(snapToInterval ?? 0) * DENSITY));
  const stops = snapToOffsets ? snapToOffsets.map((y) => Math.trunc(y * DENSITY)) : POUNDS.map((_, k) => k * step);
  const rest = stops.reduce((best, y) => (Math.abs(y - top) < Math.abs(best - top) ? y : best));
  expect(Math.abs(rest - top) / (row * DENSITY)).toBeLessThan(0.05); // of a row
});
