/**
 * Numbers testSupport/phoneScreen.ts gives without a word that a phone does not draw (growth-project-mobile#1175, LS round 1).
 * "mm " at size 20.48 is 17.94 + 17.94 + 5.76 pt, as in phoneScreen.test.tsx.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { onPhone, type Part } from '../phoneScreen';

jest.setTimeout(120000);

const lay = async (page: React.ReactElement, phone: object = {}) => {
  const shown = await render(page);
  const tree = screen.toJSON() as unknown as Part;
  await shown.unmount();
  return onPhone([tree], { width: 390, height: 844, fontScale: 1, ...phone }).slice(1).map((p) => [p.x, p.y, p.width, p.height]);
};
const SIX = 'mm mm mm mm mm mm';
const words = { fontFamily: 'Inter_400Regular', fontSize: 20.48, lineHeight: 20 };

describe('B1: a text that has to turn is as wide as its room', () => {
  // RCTTextLayoutManager.mm: `if (textDidWrap) size.width = textContainer.size.width`; TextLayoutManager.kt: layout.width.
  it('beside an icon in a row of 240: the text takes all 240 and the icon stands outside the row', async () => {
    const [, text, icon] = await lay(<View style={{ width: 240, flexDirection: 'row', gap: 10 }}><Text style={words}>{SIX}</Text><View style={{ width: 24, height: 24 }} /></View>);
    expect(text).toEqual([0, 0, 240, 40]);
    expect(icon[0]).toBe(250); // 240 + 10: past the edge of the row, not at 213 inside it
  });

  it('in a row that may turn, the icon goes under the text', async () => {
    const [row, , icon] = await lay(<View style={{ width: 240, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><Text style={words}>{SIX}</Text><View style={{ width: 24, height: 24 }} /></View>);
    expect(icon).toEqual([0, 50, 24, 24]); // 40 + 10
    expect(row[3]).toBe(74); // 40 + 10 + 24
  });
});

describe('B2: alignItems baseline lines up the first lines, not the bottoms', () => {
  // Paragraphs have a baseline of their own on the phone (ParagraphShadowNode.cpp, LineMeasurement::baseline).
  it('a figure beside a caption of two lines', async () => {
    const [row, figure, caption] = await lay(
      <View style={{ width: 160, flexDirection: 'row', alignItems: 'baseline' }}>
        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 34, lineHeight: 40 }}>34</Text>
        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, flex: 1 }}>grams of protein each day</Text>
      </View>,
    );
    // Half the line plus 0.364 of the size: 20 + 12.4 = 32.4 for the figure and 10 + 5.1 = 15.1 for the caption, so the
    // caption starts 17.3 lower and the row is 17.3 + 40 = 57.3 high.
    expect(figure[1]).toBe(0);
    expect(caption[1]).toBeGreaterThan(15);
    expect(row[3]).toBeGreaterThan(55);
  });
});

describe('B3: a Text with nothing in it', () => {
  // TextLayoutManager.mm measures an empty text as "I" with a width of 0 (ensurePlaceholderIfEmpty).
  it('is one line high', async () => {
    const [box] = await lay(<View><Text style={words}>{''}</Text></View>);
    expect(box[3]).toBe(20);
  });
});

describe('B4: every space is drawn', () => {
  const inter = { fontFamily: 'Inter_400Regular', fontSize: 2048, lineHeight: 20 };
  const width = async (text: string) => (await lay(<View style={{ width: 9000, flexDirection: 'row' }}><Text style={inter}>{text}</Text></View>))[1][2];

  it('two in a row, and one in front', async () => {
    expect(await width('m  m')).toBe(4740); // 1794 + 576 + 576 + 1794
    expect(await width(' mm')).toBe(4164); // 576 + 1794 + 1794
  });
});
