// @ts-nocheck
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
import { MastTile } from '../../../../screens/client/mealplan/planStyleC';
import { typography } from '../../../../theme/tokens';
import { Skeleton } from '../../../../ui/skeletons/Skeleton';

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

  it('the edges, the room round a part and the place of each: margins, borders, least sizes, columnGap, and the two alignments of a part', () => {
    const at = (parent: object, ...parts: object[]) => lay(v(parent, ...parts.map((style) => v(style)))).slice(1);
    const box = { width: 20, height: 10 };
    const row = { width: 100, height: 50, flexDirection: 'row', alignItems: 'flex-start' };
    // One margin on four sides, then a side of its own over it: 5 + 3 = 8 down and 7 in; the next box starts at 7 + 20 + 9.
    expect(at({ ...row, borderWidth: 3 }, { ...box, margin: 5, marginLeft: 4, marginRight: 9 }, box)).toEqual([[7, 8, 20, 10], [36, 3, 20, 10]]);
    expect(at({ width: 100 }, { ...box, marginTop: 1, marginBottom: 2 }, { ...box, marginVertical: 4, marginHorizontal: 6 }, box)).toEqual([[0, 1, 20, 10], [6, 17, 20, 10], [0, 31, 20, 10]]); // 1 + 10 + 2 + 4; 17 + 10 + 4
    // 100 - 2 x 20 = 60 to share out, of 100 in a row and with 8 between the two.
    expect(at({ ...row, justifyContent: 'flex-end' }, box, box)).toEqual([[60, 0, 20, 10], [80, 0, 20, 10]]);
    expect(at({ ...row, justifyContent: 'center', columnGap: 8 }, box, box)).toEqual([[26, 0, 20, 10], [54, 0, 20, 10]]); // (60 - 8) / 2
    expect(at({ ...row, justifyContent: 'space-around' }, box, box)).toEqual([[15, 0, 20, 10], [65, 0, 20, 10]]); // 60 / 4
    expect(at({ ...row, justifyContent: 'space-between' }, { ...box, alignSelf: 'flex-end' }, { ...box, alignSelf: 'center' })).toEqual([[0, 40, 20, 10], [80, 20, 20, 10]]); // 50 - 10 and (50 - 10) / 2
    // Two rows of 10 in 50: at the end from 30, in the middle from 15.
    const two = { ...row, flexWrap: 'wrap' };
    expect(at({ ...two, alignContent: 'flex-end' }, { ...box, width: 80 }, { ...box, width: 80 })).toEqual([[0, 30, 80, 10], [0, 40, 80, 10]]);
    expect(at({ ...two, alignContent: 'center' }, { ...box, width: 80 }, { ...box, width: 80 })).toEqual([[0, 15, 80, 10], [0, 25, 80, 10]]);
    // A least size holds over the size it is given; left and right count from their own edge, and so do two borders of one side.
    expect(at({ ...row, borderLeftWidth: 3, borderRightWidth: 6 }, { ...box, minWidth: 30, minHeight: 15 }, { ...box, position: 'absolute', left: 12, top: 1 }, { ...box, position: 'absolute', right: 12, bottom: 1 }))
      .toEqual([[3, 0, 30, 15], [15, 1, 20, 10], [62, 39, 20, 10]]); // 3 + 12; 100 - 6 - 12 - 20; 50 - 1 - 10
    expect(at({ width: 100, borderLeftWidth: 3, borderRightWidth: 6 }, { height: 10 })).toEqual([[3, 0, 91, 10]]); // 100 - 3 - 6
    expect(lay(v({ width: 100, paddingLeft: 3, paddingRight: 6, borderTopWidth: 1, borderBottomWidth: 2 }, v({ height: 10 })))).toEqual([[0, 0, 100, 13], [3, 1, 91, 10]]); // 1 + 10 + 2
    // The app is read from left to right, so start is left and end is right: 3 + 4; 100 - 6 - 9 - 20.
    expect(at({ ...row, justifyContent: 'space-between', paddingStart: 3, paddingEnd: 6 }, { ...box, marginStart: 4 }, { ...box, marginEnd: 9 })).toEqual([[7, 0, 20, 10], [65, 0, 20, 10]]);
  });

  it('two parts at the top of a page both stand on the phone', async () => {
    expect(await drawn(<><View style={{ flex: 1 }} /><View style={{ height: 50 }} /></>)).toEqual([[0, 0, 390, 794], [0, 794, 390, 50]]); // 844 - 50
  });

  it('a margin that is auto takes the room that is left', () => {
    const box = (style: object) => v({ width: 20, height: 10, ...style });
    // 100 - 20 - 20 = 60 before the second box; (100 - 20) / 2 = 40 on both sides of the third; 50 - 10 = 40 over the fourth.
    expect(lay(v({ width: 100, flexDirection: 'row' }, box({}), box({ marginLeft: 'auto' }))).slice(1)).toEqual([[0, 0, 20, 10], [80, 0, 20, 10]]);
    expect(lay(v({ width: 100 }, box({ marginHorizontal: 'auto' })))[1]).toEqual([40, 0, 20, 10]);
    expect(lay(v({ width: 100, height: 50 }, box({ marginTop: 'auto' })))[1]).toEqual([0, 40, 20, 10]);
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
  const LAID = /^(flex(Grow|Shrink|Basis|Direction|Wrap)?|justifyContent|align(Items|Self|Content)|position|left|right|top|bottom|(min|max)?(W|w)idth|(min|max)?(H|h)eight|overflow|display|aspectRatio|border(Top|Bottom|Left|Right)?Width|gap|rowGap|columnGap|(padding|margin)(Horizontal|Vertical|Top|Bottom|Left|Right|Start|End)?)$/;
  const PAINT = /(Color|Radius|Curve|Style)$|^(shadow|outline|textShadow|textDecoration|experimental_|mixBlend|boxShadow|font|zIndex$|elevation$|transformOrigin$|filter$|isolation$|backfaceVisibility$|cursor$|opacity$|pointerEvents$|userSelect$|resizeMode$|objectFit$|color$)/;
  // What a Text is made of: its size, spacing and letters are measured below, the rest moves no box.
  const TYPE = /^(letterSpacing|lineHeight|includeFontPadding|textAlign|textAlignVertical|verticalAlign|textTransform|writingDirection)$/;

  it('every style name of the installed React Native is laid out, paint, type, or loud', () => {
    const rest = Object.keys(styleNames).filter((n) => ![LAID, PAINT, TYPE].some((r) => r.test(n)));
    expect(rest).toEqual(expect.arrayContaining(['borderStartWidth', 'borderEndWidth', 'marginInline', 'marginBlockStart', 'paddingBlock', 'paddingInlineEnd', 'inset', 'start', 'end', 'transform']));
    const silent = rest.filter((name) => { try { lay(v({ [name]: 7 })); return true; } catch (e) { return !String(e).includes(`does not know ${name};`); } });
    expect(silent).toEqual([]);
  });

  // The names of LAID are taken at their word above, so each has a page here on which a value for it moves something. The part
  // stands in a column of 100 by 100 with two boxes of 30 by 20 in it and one of 50 by 50 under it.
  const PAGES: object[] = [{ width: 50, height: 70, flexDirection: 'row' }, { width: 50, height: 20 }, { width: 50, height: 70, flexDirection: 'row', flexWrap: 'wrap' }, { paddingTop: 90 }];
  const WORDS_FOR: Record<string, string> = {
    flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', alignContent: 'center', position: 'absolute', overflow: 'scroll', display: 'none',
  };
  const on = (style: object) => lay(v({ width: 100, height: 100 }, v(style, v({ width: 30, height: 20 }), v({ width: 30, height: 20 })), v({ width: 50, height: 50 })));

  it.each(Object.keys(styleNames).filter((n) => LAID.test(n)))('%s changes the numbers, or stops', (name) => {
    const values = WORDS_FOR[name] ? [WORDS_FOR[name]] : [1, 7, 90];
    const moved = PAGES.some((page) => values.some((value) => {
      try { return JSON.stringify(on({ ...page, [name]: value })) !== JSON.stringify(on(page)); } catch (e) { return String(e).includes(`does not know ${name}`); }
    }));
    expect(moved).toBe(true);
  });

  it.each([
    ['position', 'static'], ['display', 'contents'], ['flexWrap', 'wrap-reverse'], ['alignItems', 'start'], ['width', '10px'], ['padding', 'auto'], ['marginTop', '5 points'],
  ])('a value the engine has no number for stops with the style and the value: %s %s', (name, value) => {
    expect(() => lay(v({ [name]: value }))).toThrow(`phoneScreen does not know ${name} ${value}; add it`);
  });

  it.each(['Ionicons', 'Svg', 'RNCSlider', 'RNDateTimePicker', 'RCTSafeAreaView', 'RNCWebView'])('a part whose size it does not know stops with its type: %s', (type) => {
    expect(() => lay(v({}, { type, props: {}, children: null }))).toThrow(`phoneScreen does not know the size of this ${type}; add it`);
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

  it('(c) a word wider than its room is broken by its letters', () => {
    // Two letters of 17.94 stand on 50 and three do not, so five take 3 lines; by their width, 89.70 of 50, they would take 2.
    expect(lay(v({ width: 50 }, t({}, 'mmmmm')))[1]).toEqual([0, 0, 50, 60]);
    // What is left of the word goes on: "m" + a space + "mm" = 59.58 is too wide for 50, "m" + a space + "m" = 41.64 is not.
    expect(lay(v({ width: 50 }, t({}, 'mmm mm')))[1]).toEqual([0, 0, 50, 60]);
    expect(lay(v({ width: 50 }, t({}, 'mmm m')))[1]).toEqual([0, 0, 50, 40]);
    expect(lay(v({ width: 10 }, t({}, 'm')))[1]).toEqual([0, 0, 10, 20]); // one letter is never cut
  });

  it('a text that turns takes its whole room, one with a hard break only its longest line', () => {
    // Five words are 202.44 and six 244.08, so two lines on 240: the icon starts at 240 + 10, outside the row.
    expect(lay(v({ width: 240, flexDirection: 'row', gap: 10 }, t({}, WORDS), v({ width: 24, height: 24 }))).slice(1)).toEqual([[0, 0, 240, 40], [250, 0, 24, 24]]);
    // In a row that may turn the icon goes under the text, and the row is 40 + 10 + 24 high.
    expect(lay(v({ width: 240, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, t({}, WORDS), v({ width: 24, height: 24 })))).toEqual([[0, 0, 240, 74], [0, 0, 240, 40], [0, 50, 24, 24]]);
    // The text at the right turns on its most width, 110, so 240 - 10 - 110 = 120 are left for the name: 142.86 wide, two lines.
    expect(lay(v({ width: 240, flexDirection: 'row', gap: 10 }, t({ flex: 1 }, 'mm mm mm m'), t({ maxWidth: 110 }, WORDS))).slice(1)).toEqual([[0, 0, 120, 60], [130, 0, 110, 60]]);
    expect(lay(v({ width: 120 }, t({}, 'mm mm mm m')))[1]).toEqual([0, 0, 120, 40]);
    // "mm mm" is 77.52, "mm" 35.88; held to one line a text that would turn takes the whole room too.
    expect(lay(v({ width: 240, flexDirection: 'row' }, t({}, 'mm mm\nmm')))[1]).toEqual([0, 0, 78, 40]);
    expect(lay(v({ width: 240, flexDirection: 'row' }, t({}, WORDS, { numberOfLines: 1 })))[1]).toEqual([0, 0, 240, 20]);
  });

  it('every space is drawn: in a run, in front and behind, but none turns a line', () => {
    expect(wide(INTER, 'm  m')[2]).toBe(4740); // 1794 + 576 + 576 + 1794
    expect(wide(INTER, ' mm')[2]).toBe(4164); // 576 + 1794 + 1794
    expect(wide(INTER, 'mm ')[2]).toBe(4164);
    // As in the line of numbers of a day plan: 35.88 + 3 x 5.76 + 35.88 = 89.04, two lines on 80.
    expect(wide({}, 'mm   mm')[2]).toBe(90);
    expect(lay(v({ width: 80 }, t({}, 'mm   mm')))[1]).toEqual([0, 0, 80, 40]);
    expect(lay(v({ width: 80 }, t({}, 'mm mm   ')))[1]).toEqual([0, 0, 80, 20]); // the words are 77.52
  });

  it('a text with nothing in it is one line high and has no width', async () => {
    const words = { fontSize: 20.48, lineHeight: 20 };
    const page = <View style={{ alignItems: 'flex-start' }}><Text style={words}>{''}</Text><Text style={words} /><Text style={words}><Text style={{ fontSize: 40, lineHeight: 50 }}>{''}</Text></Text></View>;
    expect(await drawn(page)).toEqual([[0, 0, 390, 60], [0, 0, 0, 20], [0, 20, 0, 20], [0, 40, 0, 20]]);
    expect((await drawn(page, { fontScale: 1.3 }))[1]).toEqual([0, 0, 0, 26]); // 20 x 1.3
    // An empty piece has no say in it, however large (AttributedString.cpp, appendFragment).
    expect(lay(v({ flexDirection: 'row' }, { ...t({}, ''), children: ['mm', t({ fontSize: 40, lineHeight: 50 }, '')] }))[1]).toEqual([0, 0, 36, 20]);
  });

  it('(h) a word is as wide as the font file says', () => {
    expect(wide(INTER, 'Hello')[2]).toBe(4936); // H 1522, e 1194, l 496, l 496, o 1228
    expect(wide(SERIF, 'Hello')[2]).toBe(2176); // H 761, e 411, l 261, l 261, o 482
    expect(wide({ ...SERIF, fontFamily: 'CormorantGaramond_400Regular_Italic' }, 'Hello')[2]).toBe(1886); // H 671, e 343, l 237, l 237, o 398
    expect(wide(INTER, 'm m')[2]).toBe(4164); // 1794 + 576 + 1794
    expect(wide({ ...INTER, letterSpacing: 10 }, 'Hello')[2]).toBe(4986); // and 5 x 10
  });

  it('(i) text at 130 percent, held to 120 by its own limit, and one that never grows', () => {
    expect(wide(INTER, 'Hello', { fontScale: 1.3 })).toEqual([0, 0, 6417, 26]); // 4936 x 1.3 = 6416.8; 20 x 1.3
    expect(wide(INTER, 'Hello', { fontScale: 1.3 }, { maxFontSizeMultiplier: 1.2 })).toEqual([0, 0, 5924, 24]); // 5923.2; 20 x 1.2
    expect(wide(INTER, 'Hello', { fontScale: 1.3 }, { allowFontScaling: false })).toEqual([0, 0, 4936, 20]);
  });

  it('a text that never grows never shrinks, and a text inside a text goes with the outer one', () => {
    expect(wide(INTER, 'Hello', { fontScale: 0.8 })).toEqual([0, 0, 3949, 16]); // 4936 x 0.8 = 3948.8; 20 x 0.8
    expect(wide(INTER, 'Hello', { fontScale: 0.8 }, { allowFontScaling: false })).toEqual([0, 0, 4936, 20]);
    // Text.js drops the allowFontScaling of the inner one.
    const inner = { ...t(INTER, 'Hello', { allowFontScaling: false }) };
    expect(lay(v({ width: 9000, flexDirection: 'row' }, { ...t(INTER, ''), children: [inner] }), { fontScale: 1.3 })[1]).toEqual([0, 0, 6417, 26]);
    expect(lay(v({ width: 9000, flexDirection: 'row' }, { ...t(INTER, '', { allowFontScaling: false }), children: [t(INTER, 'Hello')] }), { fontScale: 1.3 })[1]).toEqual([0, 0, 4936, 20]);
  });

  it('bold text without a font family is measured in a bold font, so it is never too narrow', () => {
    const own = { fontSize: 2048 };
    expect(wide(own, 'Hello')[2]).toBe(4936);
    expect(wide({ ...own, fontWeight: '500' }, 'Hello')[2]).toBe(4936);
    for (const fontWeight of ['600', '700', '800', '900', 'bold', 'semibold', 700]) expect(wide({ ...own, fontWeight }, 'Hello')[2]).toBe(5116); // H 1530, e 1220, l 555, l 555, o 1256
    expect(wide({ ...INTER, fontWeight: '700' }, 'Hello')[2]).toBe(4936); // the app's own font is the font it names
  });

  it('an iPhone does not let the room between letters grow: tight letters are not measured too narrow', () => {
    expect(wide({ ...INTER, letterSpacing: -10 }, 'Hello', { fontScale: 1.3 })[2]).toBe(6367); // 6416.8 - 5 x 10
  });

  it('capitals and figures of one width are measured as they are drawn', () => {
    expect(wide({ ...INTER, textTransform: 'uppercase' }, 'ds')[2]).toBe(2792); // D 1478 + S 1314, not d 1254 + s 1081
    expect(wide({ ...INTER, textTransform: 'capitalize' }, 'ds ds')[2]).toBe(5694); // D 1478 + s 1081, twice, and 576
    expect(wide({ ...INTER, fontVariant: ['tabular-nums'] }, '11')[2]).toBe(2656); // 2 x 1328, not 2 x 833
    expect(wide({ ...INTER, fontVariant: ['tabular-nums'] }, '(1 1)')[2]).toBe(4806); // 800 + 1328 + 550 + 1328 + 800; the plain bracket is 747 and the plain space 576
    expect(wide({ ...SERIF, fontVariant: ['tabular-nums'] }, '11')[2]).toBe(982); // 2 x 491, not 2 x 332
  });

  it('figures of one height are the ones the font file has for that weight, and wider than the old ones', () => {
    const serif = (face: string, words: string, ...fontVariant: string[]) => wide({ fontFamily: `CormorantGaramond_${face}`, fontSize: 1000, fontVariant }, words)[2];
    expect(serif('500Medium', '11', 'lining-nums')).toBe(782); // 2 x 391, not 2 x 332
    expect(['400Regular', '500Medium', '600SemiBold'].map((face) => serif(face, '2026', 'lining-nums'))).toEqual([1887, 1885, 1884]); // 448 + 501 + 448 + 490; 446 + 501 + 446 + 492; 445 + 501 + 445 + 493
    expect(serif('500Medium', '$1,250', 'lining-nums')).toBe(2510); // $ 503, 1 391, comma 222, 2 446, 5 447, 0 501
    expect(serif('500Medium', '$12', 'lining-nums', 'tabular-nums')).toBe(1485); // 503 + 2 x 491
    expect(wide({ ...INTER, fontVariant: ['lining-nums'] }, '11')[2]).toBe(1666); // Inter has one set: 2 x 833
    expect(() => serif('500Medium', 'Hello', 'small-caps')).toThrow('phoneScreen does not know fontVariant small-caps; add it');
  });

  it('a figure of one height turns where the phone turns it: the tiles of Your daily targets, the hours of a session', async () => {
    // (342 - 2 x 8) / 3 = 108.67 for a tile, less 2 x 12 and 2 x 1 = 82.67. "150g" at 48 is 391 + 445 + 501 + 445 = 1782: 85.5.
    const tiles = <View style={{ width: 342, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><MastTile value="150g" label="Protein" /><MastTile value="210g" label="Carbs" /><MastTile value="70g" label="Fat" /></View>;
    expect((await drawn(tiles, { fontScale: 2 }))[2][3]).toBe(112); // two lines of 28 x 2
    // The coach's booking inbox: 375 less 2 x 24, 2 x 16, 40 and 12 is 243 for the hours, and they are 248; 390 less those and a line of 1 is 257, and they are 260.7.
    const hours = (width: number, words: string, fontScale: number) => lay(v({ width }, t({ ...typography.h2, fontVariant: ['lining-nums'] }, words)), { fontScale })[1][3];
    expect(hours(243, '11:30 AM\u201312:15 PM', 1.3)).toBe(78); // two lines of 30 x 1.3
    expect(hours(257, '11:30 AM\u201312:30 PM', 1.35)).toBe(81); // two lines of 30 x 1.35
    // Kerning is not read, so here the card of drafts on coach Home turns in its 284 points (285.3); a phone draws 283.1, one line.
    expect(wide({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 30, fontVariant: ['lining-nums'] }, 'Roman has 1 draft ready')[2]).toBe(286);
  });

  it('a font that is not one of the two, a letter the font has not, and a box inside a text stop with their names', () => {
    expect(() => wide({ fontFamily: 'Inter-Regular' }, 'Hello')).toThrow('phoneScreen does not know the font Inter-Regular');
    expect(() => wide(INTER, 'Hi \u{1F44B}')).toThrow('phoneScreen does not know the letter \u{1F44B} in Inter_400Regular');
    expect(() => lay({ ...t({}, ''), children: ['a', v({ width: 50 })] })).toThrow('phoneScreen does not know a View inside a Text');
  });
});

describe('alignItems baseline puts the letters of the first lines on one line', () => {
  // Inter goes 1984 over that line and 494 under it, of 2048; Cormorant Garamond 924 and 287, of 1000 (hhea in the font files).
  const line = { flexDirection: 'row', alignItems: 'baseline' };
  const free = (fontSize: number, words: string, style: object = {}) => t({ fontSize, lineHeight: undefined, ...style }, words);
  /** The y of the second part of the row, and the height of the row. */
  const second = (...parts: Part[]) => { const [row, , part] = lay(v({ width: 390, ...line }, ...parts)); return [part[1], row[3]]; };
  const near = (got: number[], want: number[]) => got.forEach((n, i) => expect(Math.abs(n - want[i])).toBeLessThan(0.34)); // a phone's pixel is a third of a point

  it('without a lineHeight: a small word beside a large figure', () => {
    // 64 x 0.96875 = 62 and 32 x 0.96875 = 31. The row is as high as the figure, 64 x 1.21.
    near(second(free(64, 'mm'), free(32, 'mm')), [31, 77.44]);
    near(second(free(64, 'mm', { fontFamily: 'CormorantGaramond_500Medium' }), free(20, 'mm')), [39.76, 77.44]); // 64 x 0.924 = 59.14, less 20 x 0.96875 = 19.38
  });

  it('a small text of two lines: the row is as high as both need, and what is under it stands lower', () => {
    // "mm" is 56.06 at size 32, so "mm mm" turns on 223 - 113 - 10 = 100. 31 + 2 x 38.72 = 108.44, not 77.44.
    const page = v({ width: 223 }, v({ ...line, gap: 10 }, free(64, 'mm'), free(32, 'mm mm', { flexShrink: 1 })), v({ height: 5 }));
    near(lay(page)[4], [0, 108.44, 223, 5]);
  });

  it('with a lineHeight: in the middle of a high line, cut at the top in a low one', () => {
    // 20 high for size 14 is 3.06 more than its 16.94: 20 - 1.53 - 3.38 = 15.09. 40 is less than the 41.14 of size 34: 40 - 8.20 = 31.80.
    const figure = free(34, '34', { lineHeight: 40 });
    const caption = free(14, 'grams of protein each day', { lineHeight: 20, flex: 1 });
    near(lay(v({ width: 160, ...line }, figure, caption)).map((p) => p[1]), [0, 0, 16.71]);
    near([lay(v({ width: 160, ...line }, figure, caption))[0][3]], [56.71]); // 16.71 + 2 x 20
  });

  it('an icon stands on that line by its own font, and a part without a text by its lower edge', async () => {
    // Ionicons goes 454 of 512 over the line: 22 x 0.8867 = 19.51 of the 62.
    const row = await drawn(<View style={line as object}><Text style={{ fontSize: 64 }}>12</Text><Ionicons name="chevron-forward" size={22} /><View style={{ width: 8, height: 8 }} /></View>);
    near([row[2][1], row[3][1]], [42.49, 54]); // 62 - 19.51 and 62 - 8
  });

  it('a field counts its edge and its padding, a text does not count its own', () => {
    const field: Part = { type: 'TextInput', props: { value: '80', style: { fontSize: 20, borderWidth: 1, paddingTop: 9 } }, children: null };
    // 1 + 9 + 20 x 0.96875 = 29.38; 32 x 0.96875 = 31.
    near(second(free(32, 'kg'), field), [1.62, 38.72]);
    near(second(free(64, 'mm'), free(32, 'mm', { paddingTop: 6 })), [31, 77.44]); // ParagraphShadowNode.cpp, baseline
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
    // Opened from a part that stands 100 lower and 30 in, it is still at the corner of the phone.
    expect((await drawn(<View style={{ paddingTop: 100, paddingLeft: 30 }}><View><Modal visible><View style={{ flex: 1 }} /></Modal>{box}</View></View>)).slice(1))
      .toEqual([[30, 100, 360, 40], [0, 0, 390, 844], [0, 0, 390, 844], [30, 100, 40, 40]]);
    await expect(drawn(<Modal visible presentationStyle="pageSheet">{box}</Modal>)).rejects.toThrow('phoneScreen does not know the size of this Modal');
  });

  it("a SafeAreaView adds the phone's own edges to its padding, and asks for them", async () => {
    const page = <SafeAreaView edges={['top', 'bottom']} style={{ height: 300, paddingVertical: 10 }}><View style={{ flex: 1 }} /></SafeAreaView>;
    // 47 + 10 over it and 34 + 10 under it: 300 - 57 - 44 = 199.
    expect(await drawn(page, { insets: { top: 47, bottom: 34 } })).toEqual([[0, 0, 390, 300], [0, 57, 390, 199]]);
    await expect(drawn(page)).rejects.toThrow('phoneScreen needs phone.insets for a SafeAreaView');
    expect(await drawn(<SafeAreaView edges={[]}>{box}</SafeAreaView>)).toEqual([[0, 0, 390, 40], [0, 0, 40, 40]]);
    await expect(drawn(<SafeAreaView edges={['top']} style={{ padding: '5%' }}>{box}</SafeAreaView>, { insets: { top: 47 } })).rejects.toThrow('phoneScreen does not know paddingTop 5% of a SafeAreaView');
  });

  it('a TextInput is as high as its text, or its placeholder', async () => {
    const field = { padding: 10, fontSize: 20.48, lineHeight: 20, width: 130 };
    expect(await drawn(<TextInput style={field} />)).toEqual([[0, 0, 130, 40]]); // 10 + 20 + 10
    expect(await drawn(<TextInput style={field} value={WORDS} />)).toEqual([[0, 0, 130, 40]]); // one line, whatever is in it
    expect(await drawn(<TextInput style={field} multiline placeholder={WORDS} />)).toEqual([[0, 0, 130, 80]]); // 3 lines on 110
  });

  it('a TextInput of several lines has 5 points over its text when no padding is set there, and no more lines than it may', async () => {
    const field = { fontSize: 20.48, lineHeight: 20, width: 110 };
    expect(await drawn(<TextInput style={field} multiline value={WORDS} />)).toEqual([[0, 0, 110, 65]]); // 5 + 3 x 20
    expect(await drawn(<TextInput style={{ ...field, paddingBottom: 4 }} multiline value={WORDS} numberOfLines={2} />)).toEqual([[0, 0, 110, 49]]); // 5 + 2 x 20 + 4
    expect(await drawn(<TextInput style={{ ...field, paddingVertical: 0 }} multiline value={WORDS} />)).toEqual([[0, 0, 110, 60]]);
    expect(await drawn(<TextInput style={field} value={WORDS} />)).toEqual([[0, 0, 110, 20]]);
  });

  it('a spinner stands in the middle of its box, 20 or 36 large; a switch and an icon have their size', async () => {
    expect(await drawn(<ActivityIndicator />)).toEqual([[0, 0, 390, 20], [185, 0, 20, 20]]); // (390 - 20) / 2
    expect(await drawn(<ActivityIndicator size="large" style={{ padding: 10 }} />)).toEqual([[0, 0, 390, 56], [177, 10, 36, 36]]);
    expect(await drawn(<Switch value />)).toEqual([[0, 0, 65, 31]]);
    // An icon does not grow with the text.
    expect((await drawn(<View style={{ flexDirection: 'row' }}><Ionicons name="close" size={24} /></View>, { fontScale: 2 }))[1][2]).toBe(24);
    // Its line is as high as its own font says, 24 x (454 + 71) / 512 = 24.61, not 24 x 1.21: a button round it is 40.61, not 45.
    expect((await drawn(<View style={{ padding: 8 }}><Ionicons name="close" size={24} /></View>))[0][3]).toBeCloseTo(40.67, 1); // up to a pixel
  });

  it('a size given to a View as a prop is its size: the grey bar of a loading page, as jest.setup.js draws it', async () => {
    expect(await drawn(<View><Skeleton width="50%" height={16} />{box}</View>)).toEqual([[0, 0, 390, 56], [0, 0, 195, 16], [0, 16, 40, 40]]);
  });

  it('a picture of the app without a size stops, one from the net takes no room until it is given some', async () => {
    await expect(drawn(<Image source={7} style={{ width: 40 }} />)).rejects.toThrow('phoneScreen does not know the size of this Image');
    expect(await drawn(<Image source={7} style={{ width: 40, height: 30 }} />)).toEqual([[0, 0, 40, 30]]);
    await expect(drawn(<Image source={{ uri: 'https://example.com/a.png' }} width={40} />)).rejects.toThrow('phoneScreen does not know the size of this Image');
    await expect(drawn(<Image source={{ uri: 'https://example.com/a.png' }} height={30} />)).rejects.toThrow('phoneScreen does not know the size of this Image');
    await expect(drawn(<Image source={{ uri: 'https://example.com/a.png', height: 30 }} style={{ width: 40 }} />)).rejects.toThrow('phoneScreen does not know the size of this Image');
    expect(await drawn(<Image source={{ uri: 'https://example.com/a.png' }} style={{ width: 40 }} />)).toEqual([[0, 0, 40, 0]]);
  });
});
