/**
 * The helper that lays a drawn page out as the phone does (testSupport/phoneScreen.ts), against sums done by hand: the sum
 * stands beside each number. An Inter letter is so many 2048ths of the text size and a Cormorant Garamond letter so many
 * thousandths (read from the font files with another reader, fonttools), so at size 20.48 "mm " is 17.94 + 17.94 + 5.76 pt.
 */
import React from 'react';
import { ActivityIndicator, Image, Modal, RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { render, screen } from '@testing-library/react-native';
import { onPhone, type Part } from '../phoneScreen';

// The engine is built once, by the first case.
jest.setTimeout(120000);

type Phone = Parameters<typeof onPhone>[1];
const PHONE: Phone = { width: 390, height: 844, fontScale: 1 };
const v = (style: object, ...children: Part[]): Part => ({ type: 'View', props: { style }, children });
const t = (style: object, words: string, props: object = {}): Part => ({ type: 'Text', props: { ...props, style: { fontSize: 20.48, lineHeight: 20, ...style } }, children: [words] });
/** [x, y, width, height] of every part, from the outside in. */
const lay = (tree: Part, phone: Partial<Phone> = {}) => onPhone([tree], { ...PHONE, ...phone }).slice(1).map((p) => [p.x, p.y, p.width, p.height]);
/** The same for a page drawn by the test renderer, as every job hands it over. */
const drawn = async (page: React.ReactElement, phone: Partial<Phone> = {}) => {
  const shown = await render(page);
  const tree = screen.toJSON() as unknown as Part;
  await shown.unmount();
  return lay(tree, phone);
};
/** A text in a row, so that it is as wide as its words. */
const wide = (style: object, words: string, phone?: Partial<Phone>, props?: object) => lay(v({ width: 9000, flexDirection: 'row', alignItems: 'flex-start' }, t(style, words, props)), phone)[1];
const INTER = { fontFamily: 'Inter_400Regular', fontSize: 2048 };
const SERIF = { fontFamily: 'CormorantGaramond_500Medium', fontSize: 1000 };
const WORDS = 'mm mm mm mm mm mm';

describe('rows, columns and room', () => {
  const row = (flexShrink: number) => v({ width: 240, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    t({ flexGrow: 1, flexShrink, flexBasis: 170 }, WORDS), v({ width: 120, height: 44 }));

  it('(a) a text that may shrink is squeezed beside its button, though 170 + 10 + 120 is more than 240', () => {
    // 240 - 10 - 120 = 110 for the text: "mm mm" is 77.52, a third word 119.16, so 3 lines of 20.
    expect(lay(row(1))).toEqual([[0, 0, 240, 60], [0, 0, 110, 60], [120, 0, 120, 44]]);
  });

  it('(a) a text that may not shrink turns the row: the button stands under it', () => {
    // Five words are 202.44 and six 244.08, so 2 lines of 20 on 240; the button starts at 40 + 10.
    expect(lay(row(0))).toEqual([[0, 0, 240, 94], [0, 0, 240, 40], [0, 50, 120, 44]]);
  });

  it('(b) a foot that never shrinks stays on the glass, and a long answer scrolls inside its most height', async () => {
    const places = await drawn(
      <View style={{ height: 400, width: 300 }}>
        <ScrollView><View style={{ height: 500 }} /></ScrollView>
        <ScrollView style={{ maxHeight: 100, flexGrow: 0, flexShrink: 0 }}><View style={{ height: 180 }} /></ScrollView>
        <View style={{ height: 60, flexShrink: 0 }} />
      </View>,
    );
    expect(places).toEqual([
      [0, 0, 300, 400],
      [0, 0, 300, 240], [0, 0, 300, 500], [0, 0, 300, 500], // 400 - 60 - 100 = 240 for the page, 500 inside it
      [0, 240, 300, 100], [0, 240, 300, 180], [0, 240, 300, 180], // the answer: 100 in sight, 180 inside it
      [0, 340, 300, 60], // 240 + 100; it ends at 400
    ]);
  });

  it('(d) gap and rowGap: two boxes a row, 10 between them and 20 between the rows', () => {
    // 100 + 10 + 100 = 210 of 230, a third would need 320. The second row starts at 30 + 20.
    const box = v({ width: 100, height: 30 });
    expect(lay(v({ width: 230, flexDirection: 'row', flexWrap: 'wrap', gap: 10, rowGap: 20 }, box, box, box)))
      .toEqual([[0, 0, 230, 80], [0, 0, 100, 30], [110, 0, 100, 30], [0, 50, 100, 30]]);
  });

  it('(e) percent of the parent: width, basis and padding', () => {
    // Half of 300 is 150; a basis of 40 percent is 120; 10 percent of 300 is 30 on all four sides, whatever the height.
    expect(lay(v({ width: 300 }, v({ width: '50%', height: 10 }), v({ flexDirection: 'row' }, v({ flexBasis: '40%', height: 10 }), v({ width: 5, height: 5 })), v({ padding: '10%' }, v({ height: 4 })))))
      .toEqual([[0, 0, 300, 84], [0, 0, 150, 10], [0, 10, 300, 10], [0, 10, 120, 10], [120, 10, 5, 5], [0, 20, 300, 64], [30, 50, 240, 4]]);
  });

  it('(f) a part with display none takes no room', () => {
    expect(lay(v({ width: 100 }, v({ height: 40 }), v({ height: 70, display: 'none' }), v({ height: 20 }))))
      .toEqual([[0, 0, 100, 60], [0, 0, 100, 40], [0, 0, 0, 0], [0, 40, 100, 20]]);
  });
});

describe('(g) what it does not know stops with its name, and only paint passes in silence', () => {
  const styleNames = jest.requireActual<{ default: Record<string, unknown> }>('react-native/Libraries/Components/View/ReactNativeStyleAttributes').default;
  const LAID = /^(flex(Grow|Shrink|Basis|Direction|Wrap)?|justifyContent|align(Items|Self|Content)|position|left|right|top|bottom|(min|max)?(W|w)idth|(min|max)?(H|h)eight|overflow|display|aspectRatio|border(Top|Bottom)?Width|gap|rowGap|columnGap|(padding|margin)(Horizontal|Vertical|Top|Bottom|Left|Right)?)$/;
  const PAINT = /(Color|Radius|Curve|Style)$|^(shadow|outline|textShadow|textDecoration|experimental_|mixBlend|boxShadow|font|zIndex$|elevation$|transformOrigin$|filter$|isolation$|backfaceVisibility$|cursor$|opacity$|pointerEvents$|userSelect$|resizeMode$|objectFit$|color$)/;
  // What a Text is made of: its size, spacing and letters are measured below, the rest moves no box.
  const TYPE = /^(letterSpacing|lineHeight|includeFontPadding|textAlign|textAlignVertical|verticalAlign|textTransform|writingDirection)$/;

  it('every style name of the installed React Native is laid out, paint, type, or loud', () => {
    const rest = Object.keys(styleNames).filter((n) => ![LAID, PAINT, TYPE].some((r) => r.test(n)));
    expect(rest).toEqual(expect.arrayContaining(['borderLeftWidth', 'borderRightWidth', 'marginStart', 'paddingEnd', 'marginInline', 'marginBlockStart', 'paddingBlock', 'paddingInlineEnd', 'inset', 'start', 'end', 'transform']));
    const silent = rest.filter((name) => { try { lay(v({ [name]: 7 })); return true; } catch (e) { return !String(e).includes(`does not know ${name};`); } });
    expect(silent).toEqual([]);
  });

  it.each([
    ['translateY', [{ translateY: 20 }]], ['scale', [{ scale: 0.9 }]], ['a list turned over', [{ scaleY: -1 }]], ['words', 'translateY(20px)'],
  ])('a part that is moved: %s', (_name, transform) => {
    expect(() => lay(v({ height: 10, transform }))).toThrow('phoneScreen does not know transform');
  });

  it('a part that stands still, or is turned about its middle, passes', () => {
    expect(lay(v({ height: 10, transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '45deg' }], opacity: 0.5 }))).toEqual([[0, 0, 390, 10]]);
  });

  it('a share in words and a gap in percent', () => {
    expect(() => lay(v({ width: 160, aspectRatio: '16/9' }))).toThrow('phoneScreen does not know aspectRatio 16/9');
    expect(() => lay(v({ gap: '5%' }))).toThrow('phoneScreen does not know gap 5%');
    // 160 / (16 / 9) = 90
    expect(lay(v({ width: 160, aspectRatio: 16 / 9 }))).toEqual([[0, 0, 160, 90]]);
  });
});

describe('texts', () => {
  const on110 = (words: string, props?: object) => lay(v({ width: 110 }, t({}, words, props)))[1];

  it('(c) three lines, held to two, and a hard break', () => {
    expect(on110(WORDS)).toEqual([0, 0, 110, 60]); // two words a line (77.52 of 110): 3 lines of 20
    expect(on110(WORDS, { numberOfLines: 2 })).toEqual([0, 0, 110, 40]);
    expect(on110('mm\nmm')).toEqual([0, 0, 110, 40]);
  });

  it('(c) a text inside a text is measured in its own size', () => {
    // "mm" 35.88 + "mm" twice as large 71.76 + a space, which counts as the widest of the two (11.52) = 119.16, up to a whole
    // point. The line is as high as its highest.
    const inner = t({ fontSize: 40.96, lineHeight: 40 }, 'mm');
    const text: Part = { ...t({}, ''), children: ['mm ', inner] };
    expect(lay(v({ flexDirection: 'row' }, text))[1]).toEqual([0, 0, 120, 40]);
  });

  it('(c) a word wider than its room is broken, as the phone breaks it', () => {
    // "mmmmmmm" is 7 x 17.94 = 125.58 on 110: 2 lines; two such words 4 lines, or 1 where one line is all it may have.
    expect(on110('mmmmmmm')).toEqual([0, 0, 110, 40]);
    expect(on110('mmmmmmm mmmmmmm')).toEqual([0, 0, 110, 80]);
    expect(on110('mmmmmmm', { numberOfLines: 1 })).toEqual([0, 0, 110, 20]);
  });

  it('(h) a word is as wide as the font file says', () => {
    expect(wide(INTER, 'Hello')[2]).toBe(4936); // H 1522, e 1194, l 496, l 496, o 1228
    expect(wide(SERIF, 'Hello')[2]).toBe(2176); // H 761, e 411, l 261, l 261, o 482
    expect(wide(INTER, 'm m')[2]).toBe(4164); // 1794 + 576 + 1794
    expect(wide({ ...INTER, letterSpacing: 10 }, 'Hello')[2]).toBe(4986); // and 5 x 10
  });

  it('(i) text at 130 percent, held to 120 by its own limit, and one that never grows', () => {
    expect(wide(INTER, 'Hello', { fontScale: 1.3 })).toEqual([0, 0, 6417, 26]); // 4936 x 1.3 = 6416.8; 20 x 1.3
    expect(wide(INTER, 'Hello', { fontScale: 1.3 }, { maxFontSizeMultiplier: 1.2 })).toEqual([0, 0, 5924, 24]); // 5923.2; 20 x 1.2
    expect(wide(INTER, 'Hello', { fontScale: 1.3 }, { allowFontScaling: false })).toEqual([0, 0, 4936, 20]);
  });

  it('an iPhone does not let the room between letters grow: tight letters are not measured too narrow', () => {
    expect(wide({ ...INTER, letterSpacing: -10 }, 'Hello', { fontScale: 1.3 })[2]).toBe(6367); // 6416.8 - 5 x 10
  });

  it('capitals and figures of one width are measured as they are drawn', () => {
    expect(wide({ ...INTER, textTransform: 'uppercase' }, 'ds')[2]).toBe(2792); // D 1478 + S 1314, not d 1254 + s 1081
    expect(wide({ ...INTER, textTransform: 'capitalize' }, 'ds ds')[2]).toBe(5694); // D 1478 + s 1081, twice, and 576
    expect(wide({ ...INTER, fontVariant: ['tabular-nums'] }, '11')[2]).toBe(2655); // 2 x 0.648 x 2048 = 2654.2, not 2 x 833
    expect(wide({ ...SERIF, fontVariant: ['tabular-nums'] }, '11')[2]).toBe(982); // 2 x 491, not 2 x 332
  });

  it('a font that is not one of the two, a letter the font has not, and a box inside a text stop with their names', () => {
    expect(() => wide({ fontFamily: 'Inter-Regular' }, 'Hello')).toThrow('phoneScreen does not know the font Inter-Regular');
    expect(() => wide(INTER, 'Hi \u{1F44B}')).toThrow('phoneScreen does not know the letter \u{1F44B} in Inter_400Regular');
    expect(() => lay({ ...t({}, ''), children: ['a', v({ width: 50 })] })).toThrow('phoneScreen does not know a View inside a Text');
  });
});

describe('parts with a size or a place of their own', () => {
  const box = <View style={{ width: 40, height: 40 }} />;

  it('a sideways ScrollView lays its content in a row', async () => {
    // 16 + 40 + 40 + 16 = 112 wide, 16 + 40 + 16 = 72 high.
    expect(await drawn(<ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16 }}>{box}{box}</ScrollView>))
      .toEqual([[0, 0, 390, 72], [0, 0, 112, 72], [16, 16, 40, 40], [56, 16, 40, 40]]);
  });

  it('a page that can be pulled to refresh keeps the padding of its content', async () => {
    expect(await drawn(<ScrollView refreshControl={<RefreshControl refreshing={false} />} style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16 }}>{box}</ScrollView>))
      .toEqual([[0, 0, 390, 72], [0, 0, 390, 72], [16, 16, 40, 40]]);
  });

  it('a Modal is as large as the phone, wherever it stands, and moves nothing', async () => {
    expect(await drawn(<View style={{ padding: 20 }}><Modal visible><View style={{ flex: 1 }} /></Modal>{box}</View>))
      .toEqual([[0, 0, 390, 80], [0, 0, 390, 844], [0, 0, 390, 844], [20, 20, 40, 40]]);
    await expect(drawn(<Modal visible presentationStyle="pageSheet">{box}</Modal>)).rejects.toThrow('phoneScreen does not know the size of this Modal');
  });

  it("a SafeAreaView adds the phone's own edges to its padding, and asks for them", async () => {
    const page = <SafeAreaView edges={['top', 'bottom']} style={{ height: 300, paddingVertical: 10 }}><View style={{ flex: 1 }} /></SafeAreaView>;
    // 47 + 10 over it and 34 + 10 under it: 300 - 57 - 44 = 199.
    expect(await drawn(page, { insets: { top: 47, bottom: 34 } })).toEqual([[0, 0, 390, 300], [0, 57, 390, 199]]);
    await expect(drawn(page)).rejects.toThrow('phoneScreen needs phone.insets for a SafeAreaView');
    expect(await drawn(<SafeAreaView edges={[]}>{box}</SafeAreaView>)).toEqual([[0, 0, 390, 40], [0, 0, 40, 40]]);
  });

  it('a TextInput is as high as its text, or its placeholder', async () => {
    const field = { padding: 10, fontSize: 20.48, lineHeight: 20, width: 130 };
    expect(await drawn(<TextInput style={field} />)).toEqual([[0, 0, 130, 40]]); // 10 + 20 + 10
    expect(await drawn(<TextInput style={field} value={WORDS} />)).toEqual([[0, 0, 130, 40]]); // one line, whatever is in it
    expect(await drawn(<TextInput style={field} multiline placeholder={WORDS} />)).toEqual([[0, 0, 130, 80]]); // 3 lines on 110
  });

  it('a spinner stands in the middle of its box, 20 or 36 large; a switch and an icon have their size', async () => {
    expect(await drawn(<ActivityIndicator />)).toEqual([[0, 0, 390, 20], [185, 0, 20, 20]]); // (390 - 20) / 2
    expect(await drawn(<ActivityIndicator size="large" style={{ padding: 10 }} />)).toEqual([[0, 0, 390, 56], [177, 10, 36, 36]]);
    expect(await drawn(<Switch value />)).toEqual([[0, 0, 65, 31]]);
    // An icon does not grow with the text.
    expect((await drawn(<View style={{ flexDirection: 'row' }}><Ionicons name="close" size={24} /></View>, { fontScale: 2 }))[1][2]).toBe(24);
  });

  it('a picture of the app without a size stops, one from the net takes no room until it is given some', async () => {
    await expect(drawn(<Image source={7} style={{ width: 40 }} />)).rejects.toThrow('phoneScreen does not know the size of this Image');
    expect(await drawn(<Image source={7} style={{ width: 40, height: 30 }} />)).toEqual([[0, 0, 40, 30]]);
    await expect(drawn(<Image source={{ uri: 'https://example.com/a.png' }} width={40} />)).rejects.toThrow('phoneScreen does not know the size of this Image');
    expect(await drawn(<Image source={{ uri: 'https://example.com/a.png' }} style={{ width: 40 }} />)).toEqual([[0, 0, 40, 0]]);
  });
});
