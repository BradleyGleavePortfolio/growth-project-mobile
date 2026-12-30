/**
 * FIRST-WEEK-M, row 7: at the phone's large letters a wheel's rows grow with them, and what is chosen stays on one line in
 * its own row. The letters are as large as the phone asks, up to 1.6, or as large as the longest value lets them be. Over 130
 * percent the wheel has three rows in place of five, so that what is chosen stands over the foot (wheelPages.test.tsx).
 */
import React from 'react';
import { Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { turnWheel } from '../../../testSupport/turnWheel';
import { lineWidth } from '../../../ui/text/FitText';
import { Wheel, Wheels } from '../components';
import { lightTokens } from '../../../theme/tokens';

const mockTokens = lightTokens;
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));

const HIDDEN = { includeHiddenElements: true };
const INCHES = Array.from({ length: 43 }, (_, i) => 48 + i);
const ftIn = (x: number) => `${Math.floor(x / 12)} ft ${x % 12} in`;
const window = (fontScale: number) => { const size = { width: 360, height: 780, scale: 3, fontScale }; Dimensions.set({ window: size, screen: size }); };
afterEach(() => window(1));

async function wheel(fontScale: number, width: number) {
  window(fontScale);
  const change = jest.fn();
  const r = await render(<Wheel label="Height" values={INCHES} value={65} format={ftIn} onChange={change} testID="wheel" />);
  await act(async () => { fireEvent(r.getByTestId('wheel'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: 220 } } }); });
  const text = (words: string) => r.getByText(words, HIDDEN);
  const style = (words: string) => StyleSheet.flatten(text(words).props.style as TextStyle) as { fontSize: number; lineHeight: number };
  const scroll = r.getByTestId('wheel-scroll', HIDDEN);
  const { height } = StyleSheet.flatten(r.getByTestId('wheel').props.style) as { height: number };
  return { r, change, text, style, scroll, row: height / (fontScale > 1.3 ? 3 : 5), height };
}

it('at 100 percent it is as drawn: rows of 44, 28 for the chosen value, 20 for its neighbours', async () => {
  const w = await wheel(1, 140);
  expect([w.row, w.height, w.style('5 ft 5 in').fontSize, w.style('5 ft 6 in').fontSize]).toEqual([44, 220, 28, 20]);
});

it.each([[1.3, 140], [1.3, 118], [2, 140], [2, 118], [2, 300]])('text of %f in %i pt: one line in its own row, and never over its neighbour', async (fontScale, width) => {
  const w = await wheel(fontScale, width);
  const chosen = w.style('5 ft 5 in');
  expect(w.text('5 ft 5 in').props.numberOfLines).toBe(1);
  expect(w.text('5 ft 5 in').props.allowFontScaling).toBe(false);
  expect(chosen.lineHeight).toBeLessThanOrEqual(w.row);
  expect(w.style('5 ft 6 in').lineHeight).toBeLessThanOrEqual(w.row);
  expect(w.scroll.props.snapToOffsets).toEqual(INCHES.map((_, i) => i * w.row));
  expect(w.row).toBeLessThanOrEqual(59);
  // The longest value fits as the chosen one, and the letters are as large as that allows.
  const longest = lineWidth([['7 ft 10 in', chosen]]);
  expect(longest).toBeLessThanOrEqual(width);
  expect(chosen.fontSize === 28 * Math.min(1.6, fontScale) || longest > width * 0.9).toBe(true);
});

it('wheels side by side have one size of letters and one height: that of the one with the least room', async () => {
  window(2);
  const r = await render(
    <Wheels>
      <Wheel label="Height" values={INCHES} value={65} format={ftIn} onChange={jest.fn()} testID="height" />
      <Wheel label="Weight" values={[170, 171, 172]} value={172} format={(x) => `${x} lb`} onChange={jest.fn()} testID="weight" />
    </Wheels>);
  for (const id of ['height', 'weight']) {
    await act(async () => { fireEvent(r.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 132, height: 220 } } }); });
  }
  const size = (words: string) => (StyleSheet.flatten(r.getByText(words, HIDDEN).props.style as TextStyle) as { fontSize: number }).fontSize;
  const height = (id: string) => (StyleSheet.flatten(r.getByTestId(id).props.style) as { height: number }).height;
  expect(size('172 lb')).toBeGreaterThan(28);
  expect(size('172 lb')).toBe(size('5 ft 5 in'));
  expect(height('weight')).toBe(height('height'));
});

it('a turn of the larger wheel picks the row that stands in the band', async () => {
  const w = await wheel(2, 300);
  expect(w.row).toBeGreaterThan(44);
  await turnWheel(fireEvent, w.scroll, 20 * w.row);
  expect(w.change.mock.calls).toEqual([[68]]);
});
