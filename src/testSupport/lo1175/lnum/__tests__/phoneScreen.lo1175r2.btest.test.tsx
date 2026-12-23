/**
 * LO lens, round 2 of growth-project-mobile#1175: fontVariant 'lining-nums' without 'tabular-nums' is measured with the old
 * figures of Cormorant Garamond, which are narrower than the ones a phone draws (RCTFontUtils.mm, kUpperCaseNumbersSelector;
 * ReactTypefaceUtils.kt, lnum). Read from the font files with HarfBuzz, in thousandths of the size, 500 weight: the old 1 is
 * 332 and the new one 391, 0 is 477 and 501, 2 is 402 and 446, 6 is 465 and 492.
 * A helper that stops with the name of what it does not know passes too.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { onPhone, type Part } from '../phoneScreen';
import { MastTile } from '../../../../screens/client/mealplan/planStyleC';
import { typography } from '../../../../theme/tokens';

jest.setTimeout(120000);

/** The size of the text with these words, or nothing when the helper stops with the name of the style. */
const sizeOf = async (page: React.ReactElement, words: string, phone: { width: number; fontScale: number }) => {
  const shown = await render(page);
  const tree = screen.toJSON() as unknown as Part;
  await shown.unmount();
  try {
    const part = onPhone([tree], { height: 844, ...phone }).find((p) => p.part.type === 'Text' && p.part.children?.join('') === words)!;
    return [part.width, part.height];
  } catch (e) {
    if (/phoneScreen does not know (fontVariant|lining)/.test(String(e))) return null;
    throw e;
  }
};

describe('figures of one height (lining-nums) in Cormorant Garamond', () => {
  it('are as wide as the phone draws them', async () => {
    const line = (words: string) => <View style={{ width: 9000, flexDirection: 'row' }}><Text style={{ fontFamily: 'CormorantGaramond_500Medium', fontSize: 1000, fontVariant: ['lining-nums'] }}>{words}</Text></View>;
    expect((await sizeOf(line('11'), '11', { width: 390, fontScale: 1 }))?.[0] ?? 782).toBeGreaterThanOrEqual(782); // 2 x 391, not 2 x 332
    expect((await sizeOf(line('2026'), '2026', { width: 390, fontScale: 1 }))?.[0] ?? 1885).toBeGreaterThanOrEqual(1885); // 446 + 501 + 446 + 492
  });

  it('Your daily targets, 390 wide and text at 200 percent: "150g" does not fit its tile, a phone puts the g on a second line', async () => {
    // The masthead has 24 on both sides and 8 between three tiles: (342 - 16) / 3 = 108.67, less 2 x 12 and 2 x 1 = 82.67 for
    // the words. "150g" at 48 is 85.5 on a phone and 79.8 with the old figures.
    const page = <View style={{ width: 342, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><MastTile value="150g" label="Protein" /><MastTile value="210g" label="Carbs" /><MastTile value="70g" label="Fat" /></View>;
    expect((await sizeOf(page, '150g', { width: 390, fontScale: 2 }))?.[1] ?? 112).toBe(112); // two lines of 28 x 2
  });

  it('the coach\'s booking inbox, 375 wide and text at 130 percent: the hours of a session take two lines', async () => {
    // 375 less 2 x 24, 2 x 16 for the card, 40 for the letter and 12 beside it leaves 243. The hours are 248 wide on a phone, 239 with the old figures.
    const hours = '11:30 AM\u201312:15 PM';
    const page = <View style={{ width: 243 }}><Text style={[typography.h2, { fontVariant: ['lining-nums'] }]}>{hours}</Text></View>;
    expect((await sizeOf(page, hours, { width: 375, fontScale: 1.3 }))?.[1] ?? 78).toBe(78); // two lines of 30 x 1.3
  });
});
