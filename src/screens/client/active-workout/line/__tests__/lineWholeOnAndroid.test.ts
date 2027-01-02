/**
 * DEVICE-MENDS-M: on an Android phone the tails of the p and the y in "Upper body" were cut off (2.625 dots to a point), while
 * the same page was whole at 3. Nothing here draws: this is what the phone does with the style, rule by rule.
 */
import { Dimensions, Platform } from 'react-native';
import { lineTextStyle } from '../LinePage';
import { serifLine, type LineRow } from '../lineRules';

const float = Math.fround;
/** Dots to a point: the sizes of phones, and the steps of Android's own "Display size" on them. */
const DOTS = [1, 1.5, 1.75, 2, 2.125, 2.25, 2.35, 2.55, 2.625, 2.75, 2.8125, 2.875, 3, 3.125, 3.375, 3.5, 3.75, 4];
const row = (kind: 'title' | 'name', size: number): LineRow => ({ key: 'a', group: 0, y: 0, height: 0, min: 0, max: 0, grow: 0, piece: { kind }, size, line: serifLine(size, kind === 'title' ? 1.05 : 1.13) });
const style = (kind: 'title' | 'name', size: number, dots: number) => {
  Dimensions.set({ window: { width: 411, height: 914, scale: dots, fontScale: 1 }, screen: { width: 411, height: 914, scale: dots, fontScale: 1 } });
  return lineTextStyle(row(kind, size), '#000') as { paddingVertical: number; marginTop: number; marginBottom: number };
};
/** How many dots Android draws under the foot of the last line. */
function under(padding: number, line: number, lines: number, dots: number): number {
  const inside = Math.floor(float(float(padding) * float(dots))); // FabricMountingManager.cpp, updatePadding
  const text = Math.ceil(float(line * dots)) * lines; // CustomLineHeightSpan.kt
  const high = (text / dots + 2 * padding) * dots;
  const box = Math.abs(high - Math.round(high)) < 1e-4 ? Math.round(high) : Math.ceil(high); // PixelGrid.cpp, a text is never rounded down
  return box - 2 * inside === text ? inside : 0; // TextView.onDraw leaves the lower padding out when the text does not fill the room
}
const wait = Dimensions.get('window');
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: wait, screen: wait }); });

describe.each(DOTS)('at %d dots to a point', (dots) => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'android'));
  it.each([['title', 1.05], ['name', 1.13]] as const)('a %s is drawn down to the last dot of its tails', (kind, ratio) => {
    for (const size of [36, 40, 44, 52, 57, 64, 66, 70, 74, 88]) for (const lines of [1, 2, 3]) {
      const line = serifLine(size, ratio);
      const needs = ((1.211 * size - line) / 2) * dots;
      expect([size, lines, under(style(kind, size, dots).paddingVertical, line, lines, dots) >= Math.floor(needs)]).toEqual([size, lines, true]);
    }
  });
});

it('the words stand where they stood: what the padding takes, the margins give back', () => {
  for (const os of ['ios', 'android'] as const) {
    jest.replaceProperty(Platform, 'OS', os);
    const { paddingVertical, marginTop, marginBottom } = style('title', 70, 2.625);
    expect(2 * paddingVertical + marginTop + marginBottom).toBeCloseTo(0, 6);
    expect(paddingVertical + marginTop).toBeCloseTo(os === 'ios' ? (1.211 * 70 - 74) / 2 : 0, 6);
  }
});

it('an iPhone keeps its whole points', () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  for (const dots of [2, 3]) expect([style('title', 70, dots).paddingVertical, style('title', 64, dots).paddingVertical, style('name', 40, dots).paddingVertical]).toEqual([6, 5, 2]);
});
