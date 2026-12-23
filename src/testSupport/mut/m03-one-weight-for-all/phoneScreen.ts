// @ts-nocheck
/**
 * Lays a drawn page out as the phone does, for tests. Jest lays nothing out, and a browser shares out missing room in
 * another way than a phone, so a web picture is no proof that a button is on the screen. This is the layout engine of the
 * installed React Native (ReactCommon/yoga), compiled once, with every word measured from the app's own font files.
 * Test code only. It needs a C++ compiler (`c++`), as GitHub's runners and every machine that builds the app have.
 *
 * What it does not know stops with its name. What a suite must hand in or know, because this file cannot see it:
 * - the app's real icons: one drawn as nothing takes no room and leaves no trace;
 * - useWindowDimensions with the width, height and fontScale of `phone`: jest answers 750 by 1334 and a fontScale of 2;
 * - useSafeAreaInsets with the edges of `phone.insets`: a page that reads them gets what the suite's mock says;
 * - onLayout is never called, so a page that waits for a size stands as before it;
 * - a list draws only its first rows (initialNumToRender, ten unless it is set), so it is no higher than those;
 * - jest.setup.js draws SkeletonRow, SkeletonList and SkeletonScreen as an empty View, 0 high: a loading page needs the real ones.
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { StyleSheet } from 'react-native';

// In: "R width height"; "N id parent" for a box, then its "S name value" lines and, for a text, "T line base field space cap"
// and its words: "w,w,w" the widths of a word's letters, "_" a space, "/" a new line. Out: "x y width height" of each box, from
// the top left corner of the phone, or "? name value" for the first style the engine does not know.
const PROGRAM = `
#include <yoga/Yoga.h>
#include <algorithm>
#include <cmath>
#include <functional>
#include <iostream>
#include <map>
#include <numeric>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>
struct Words { float line = 0, base = 0, space = 0; int cap = 0; bool field = false; std::vector<std::vector<float>> words; };
static YGSize measure(YGNodeConstRef n, float width, YGMeasureMode wm, float height, YGMeasureMode hm) {
  auto* t = static_cast<Words*>(YGNodeGetContext(n));
  const float room = (wm == YGMeasureModeUndefined ? 1e9f : width) + 0.01f;
  int lines = 1; float cur = 0, best = 0; bool turned = false;
  const auto next = [&](bool turns) { best = std::max(best, cur); cur = 0; lines++; turned = turned || turns; };
  const auto put = [&](float w) { if (cur > 0 && cur + w > room) next(true); cur += w; };
  for (const auto& w : t->words) {
    if (w.empty()) { cur += t->space; continue; } // the spaces at the end of a line hang over its edge: they turn nothing
    if (w[0] < 0) { next(false); continue; }
    const float all = std::accumulate(w.begin(), w.end(), 0.0f);
    if (all <= room || room < 1) { put(all); continue; }
    if (cur > 0) next(true);
    for (float letter : w) put(letter); // a word wider than its room stands on a line of its own and breaks by its letters
  }
  if (t->cap > 0) lines = std::min(lines, t->cap);
  // A text that turned takes the whole room (RCTTextLayoutManager.mm, textDidWrap; TextLayoutManager.kt, createLayout).
  float mw = turned ? width : std::ceil(std::max(best, cur) - 0.001f), mh = lines * t->line;
  if (wm == YGMeasureModeExactly) mw = width; else if (wm == YGMeasureModeAtMost) mw = std::min(mw, width);
  if (hm == YGMeasureModeExactly) mh = height; else if (hm == YGMeasureModeAtMost) mh = std::min(mh, height);
  return {mw, mh};
}
// The line the letters of the first line stand on. A field counts its own edge and padding, a Text does not (BaseTextInputShadowNode.h, ParagraphShadowNode.cpp).
static float baseline(YGNodeConstRef n, float, float) {
  auto* t = static_cast<Words*>(YGNodeGetContext(n));
  return t->base + (t->field ? YGNodeLayoutGetBorder(n, YGEdgeTop) + YGNodeLayoutGetPadding(n, YGEdgeTop) : 0);
}
using Set = std::function<void(YGNodeRef, const std::string&)>;
using Num = void (*)(YGNodeRef, float); using Side = void (*)(YGNodeRef, YGEdge, float); using Gap = void (*)(YGNodeRef, YGGutter, float);
using Own = void (*)(YGNodeRef); using OwnSide = void (*)(YGNodeRef, YGEdge);
static bool pct(const std::string& v) { return !v.empty() && v.back() == '%'; }
static float read(const std::string& v, bool part = false) { size_t end = 0; const float f = std::stof(v, &end); if (end + part != v.size()) throw std::invalid_argument(v); return f; }
static Set dim(Num set, Num part, Own own = nullptr) { return [=](YGNodeRef n, const std::string& v) { if (v == "auto") { if (own) own(n); } else (pct(v) ? part : set)(n, read(v, pct(v))); }; }
static Set num(Num set) { return [=](YGNodeRef n, const std::string& v) { set(n, read(v)); }; }
static Set side(Side set, Side part, YGEdge e, OwnSide own = nullptr) { return [=](YGNodeRef n, const std::string& v) { if (own && v == "auto") own(n, e); else (pct(v) ? part : set)(n, e, read(v, pct(v))); }; }
static Set line(YGEdge e) { return [=](YGNodeRef n, const std::string& v) { YGNodeStyleSetBorder(n, e, read(v)); }; }
static Set gap(YGGutter g) { return [=](YGNodeRef n, const std::string& v) { YGNodeStyleSetGap(n, g, read(v)); }; }
template <class E> static Set word(void (*set)(YGNodeRef, E), std::map<std::string, E> of) { return [=](YGNodeRef n, const std::string& v) { set(n, of.at(v)); }; }
static std::map<std::string, Set> styles() {
  std::map<std::string, Set> s = {
    {"width", dim(YGNodeStyleSetWidth, YGNodeStyleSetWidthPercent, YGNodeStyleSetWidthAuto)}, {"height", dim(YGNodeStyleSetHeight, YGNodeStyleSetHeightPercent, YGNodeStyleSetHeightAuto)},
    {"flexBasis", dim(YGNodeStyleSetFlexBasis, YGNodeStyleSetFlexBasisPercent, YGNodeStyleSetFlexBasisAuto)},
    {"minWidth", dim(YGNodeStyleSetMinWidth, YGNodeStyleSetMinWidthPercent)}, {"minHeight", dim(YGNodeStyleSetMinHeight, YGNodeStyleSetMinHeightPercent)},
    {"maxWidth", dim(YGNodeStyleSetMaxWidth, YGNodeStyleSetMaxWidthPercent)}, {"maxHeight", dim(YGNodeStyleSetMaxHeight, YGNodeStyleSetMaxHeightPercent)},
    {"flex", num(YGNodeStyleSetFlex)}, {"flexGrow", num(YGNodeStyleSetFlexGrow)}, {"flexShrink", num(YGNodeStyleSetFlexShrink)}, {"aspectRatio", num(YGNodeStyleSetAspectRatio)},
    {"borderWidth", line(YGEdgeAll)}, {"borderTopWidth", line(YGEdgeTop)}, {"borderBottomWidth", line(YGEdgeBottom)}, {"borderLeftWidth", line(YGEdgeLeft)}, {"borderRightWidth", line(YGEdgeRight)},
    {"gap", gap(YGGutterAll)}, {"rowGap", gap(YGGutterRow)}, {"columnGap", gap(YGGutterColumn)},
    {"flexDirection", word<YGFlexDirection>(YGNodeStyleSetFlexDirection, {{"row", YGFlexDirectionRow}, {"column", YGFlexDirectionColumn}, {"row-reverse", YGFlexDirectionRowReverse}, {"column-reverse", YGFlexDirectionColumnReverse}})},
    {"position", word<YGPositionType>(YGNodeStyleSetPositionType, {{"absolute", YGPositionTypeAbsolute}, {"relative", YGPositionTypeRelative}})},
    {"overflow", word<YGOverflow>(YGNodeStyleSetOverflow, {{"scroll", YGOverflowScroll}, {"hidden", YGOverflowHidden}, {"visible", YGOverflowVisible}})},
    {"display", word<YGDisplay>(YGNodeStyleSetDisplay, {{"none", YGDisplayNone}, {"flex", YGDisplayFlex}})},
    {"flexWrap", word<YGWrap>(YGNodeStyleSetFlexWrap, {{"wrap", YGWrapWrap}, {"nowrap", YGWrapNoWrap}})},
    {"justifyContent", word<YGJustify>(YGNodeStyleSetJustifyContent, {{"center", YGJustifyCenter}, {"flex-end", YGJustifyFlexEnd}, {"flex-start", YGJustifyFlexStart}, {"space-between", YGJustifySpaceBetween}, {"space-around", YGJustifySpaceAround}, {"space-evenly", YGJustifySpaceEvenly}})},
  };
  const std::map<std::string, YGAlign> align = {{"center", YGAlignCenter}, {"flex-end", YGAlignFlexEnd}, {"flex-start", YGAlignFlexStart}, {"baseline", YGAlignBaseline}, {"auto", YGAlignAuto}, {"stretch", YGAlignStretch}};
  s["alignItems"] = word<YGAlign>(YGNodeStyleSetAlignItems, align); s["alignSelf"] = word<YGAlign>(YGNodeStyleSetAlignSelf, align); s["alignContent"] = word<YGAlign>(YGNodeStyleSetAlignContent, align);
  const std::map<std::string, YGEdge> edges = {{"", YGEdgeAll}, {"Horizontal", YGEdgeHorizontal}, {"Vertical", YGEdgeVertical}, {"Top", YGEdgeTop}, {"Bottom", YGEdgeBottom}, {"Left", YGEdgeLeft}, {"Right", YGEdgeRight}, {"Start", YGEdgeStart}, {"End", YGEdgeEnd}};
  for (const auto& [name, e] : edges) { s["padding" + name] = side(YGNodeStyleSetPadding, YGNodeStyleSetPaddingPercent, e); s["margin" + name] = side(YGNodeStyleSetMargin, YGNodeStyleSetMarginPercent, e, YGNodeStyleSetMarginAuto); }
  s["top"] = side(YGNodeStyleSetPosition, YGNodeStyleSetPositionPercent, YGEdgeTop); s["bottom"] = side(YGNodeStyleSetPosition, YGNodeStyleSetPositionPercent, YGEdgeBottom);
  s["left"] = side(YGNodeStyleSetPosition, YGNodeStyleSetPositionPercent, YGEdgeLeft); s["right"] = side(YGNodeStyleSetPosition, YGNodeStyleSetPositionPercent, YGEdgeRight);
  return s;
}
int main() {
  const auto known = styles();
  YGConfigRef config = YGConfigNew();
  YGConfigSetErrata(config, YGErrataAll); // as YogaLayoutableShadowNode.cpp does
  YGConfigSetPointScaleFactor(config, 3);
  std::vector<YGNodeRef> nodes; std::vector<int> parents;
  float width = 0, height = 0; std::string stop;
  for (std::string text; std::getline(std::cin, text);) {
    std::istringstream in(text); std::string op; in >> op;
    if (op == "R") in >> width >> height;
    else if (op == "N") { int id, parent; in >> id >> parent; nodes.push_back(YGNodeNewWithConfig(config)); parents.push_back(parent); if (parent >= 0) YGNodeInsertChild(nodes[parent], nodes[id], YGNodeGetChildCount(nodes[parent])); }
    else if (op == "S") { std::string name, value; in >> name; std::getline(in >> std::ws, value); try { known.at(name)(nodes.back(), value); } catch (const std::exception&) { if (stop.empty()) stop = name + " " + value; } }
    else if (op == "T") {
      auto* t = new Words(); in >> t->line >> t->base >> t->field >> t->space >> t->cap;
      for (std::string w; in >> w;) {
        auto& word = t->words.emplace_back();
        if (w == "/") word.push_back(-1); else if (w != "_") { std::istringstream letters(w); for (std::string one; std::getline(letters, one, ',');) word.push_back(std::stof(one)); }
      }
      YGNodeSetContext(nodes.back(), t); YGNodeSetMeasureFunc(nodes.back(), measure); YGNodeSetBaselineFunc(nodes.back(), baseline);
    }
  }
  if (!stop.empty()) { std::cout << "? " << stop << "\\n"; return 0; }
  YGNodeCalculateLayout(nodes[0], width, height, YGDirectionLTR);
  for (size_t id = 0; id < nodes.size(); id++) {
    float x = 0, y = 0;
    for (int i = id; i >= 0; i = parents[i]) { x += YGNodeLayoutGetLeft(nodes[i]); y += YGNodeLayoutGetTop(nodes[i]); }
    std::cout << x << " " << y << " " << YGNodeLayoutGetWidth(nodes[id]) << " " << YGNodeLayoutGetHeight(nodes[id]) << "\\n";
  }
}
`;

/** The compiled engine. It is kept beside the machine's temporary files; two suites that build it at once do not meet. */
function engine(): string {
  const root = dirname(require.resolve('react-native/package.json'));
  const key = createHash('sha1').update(PROGRAM).update(readFileSync(join(root, 'package.json'))).digest('hex').slice(0, 12);
  const dir = join(tmpdir(), `phone-screen-${key}`);
  const ready = join(dir, 'engine');
  if (existsSync(ready)) return ready;
  mkdirSync(dir, { recursive: true });
  const yoga = join(root, 'ReactCommon', 'yoga');
  const mine = join(dir, `${process.pid}`);
  // One unit builds in seconds; event.cpp has a private Node of its own, so it stands alone.
  const event = join('event', 'event.cpp');
  const parts = readdirSync(join(yoga, 'yoga'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.cpp') && f !== event);
  writeFileSync(`${mine}.cpp`, `${parts.map((f) => `#include <yoga/${f}>`).join('\n')}\n${PROGRAM}`);
  execFileSync('c++', ['-std=c++20', '-O0', '-w', `-I${yoga}`, `${mine}.cpp`, join(yoga, 'yoga', event), '-o', mine]);
  renameSync(mine, ready);
  return ready;
}

const FACE = /^(Inter|CormorantGaramond)_/;
/** A font for a size of 1: the width of a letter in the forms asked for, and how far it goes over and under the line its letters stand on. */
type Face = { wide: (letter: number, forms?: string[]) => number; up: number; down: number };
// An icon is one letter of its own font, as wide as it is high; up and down are the numbers of Ionicons, the app's one icon font.
const ICON: Face = { wide: () => 1, up: 454 / 512, down: 71 / 512 };
const memo: Record<string, Face> = {};
/** One of the app's fonts, read from its file (cmap format 4, hmtx, hhea, and of GSUB the figures of one height and of one width). */
function font(name: string): Face {
  if (memo[name]) return memo[name];
  if (!FACE.test(name)) return ICON;
  const [family, ...face] = name.split('_'); // an italic one has three parts: it stands in 400Regular_Italic
  const folder = family === 'Inter' ? 'inter' : 'cormorant-garamond';
  const f = readFileSync(require.resolve(`@expo-google-fonts/${folder}/${family === 'Inter' ? `${face.join('_')}/${name}` : '500Medium/CormorantGaramond_500Medium'}.ttf`));
  const at: Record<string, number> = {};
  for (let i = 0; i < f.readUInt16BE(4); i++) at[f.toString('ascii', 12 + i * 16, 16 + i * 16)] = f.readUInt32BE(20 + i * 16);
  const tables = Array.from({ length: f.readUInt16BE(at.cmap + 2) }, (_, i) => at.cmap + f.readUInt32BE(at.cmap + 8 + i * 8));
  const map = tables.find((t) => f.readUInt16BE(t) === 4)!;
  const n = f.readUInt16BE(map + 6) / 2;
  const glyph = (letter: number): number => {
    for (let s = 0; s < n; s++) {
      if (letter > f.readUInt16BE(map + 14 + s * 2)) continue;
      const from = f.readUInt16BE(map + 16 + n * 2 + s * 2);
      const offsetAt = map + 16 + n * 6 + s * 2;
      const offset = f.readUInt16BE(offsetAt);
      if (letter < from) return 0;
      return ((offset === 0 ? letter : f.readUInt16BE(offsetAt + offset + (letter - from) * 2)) + f.readInt16BE(map + 16 + n * 4 + s * 2)) & 0xffff;
    }
    return 0;
  };
  const em = f.readUInt16BE(at.head + 18);
  const last = f.readUInt16BE(at.hhea + 34) - 1;
  // The other forms of the letters, glyph for glyph: in both fonts each feature is one lookup of one table (single substitution 2, coverage 2).
  const at16 = (place: number) => f.readUInt16BE(place);
  const other: Record<string, Record<number, number>> = { lnum: {}, tnum: {} };
  const [features, lookups] = [6, 8].map((place) => at.GSUB + at16(at.GSUB + place));
  for (let record = features + 2; record < features + 2 + at16(features) * 6; record += 6) {
    const form = other[f.toString('ascii', record, record + 4)];
    if (!form) continue;
    const lookup = lookups + at16(lookups + 2 + at16(features + at16(record + 4) + 4) * 2);
    const table = lookup + at16(lookup + 6);
    const ranges = table + at16(table + 2);
    for (let r = ranges + 4, n = 0; r < ranges + 4 + at16(ranges + 2) * 6; r += 6) {
      for (let g = at16(r); g <= at16(r + 2); g++) form[g] = at16(table + 6 + n++ * 2);
    }
  }
  const known: Record<string, number> = {};
  const wide = (letter: number, forms: string[] = []) => {
    if (!glyph(letter)) throw new Error(`phoneScreen does not know the letter ${String.fromCodePoint(letter)} in ${name}`);
    return (known[`${letter} ${forms}`] ??= f.readUInt16BE(at.hmtx + Math.min(forms.reduce((g, form) => other[form][g] ?? g, glyph(letter)), last) * 4) / em);
  };
  return (memo[name] = { wide, up: f.readInt16BE(at.hhea + 4) / em, down: -f.readInt16BE(at.hhea + 6) / em });
}

/** A host part as the test renderer gives it, and where the phone puts it. */
export type Part = { type: string; props: Record<string, unknown>; children: Array<Part | string> | null };
export type Placed = { part: Part; x: number; y: number; width: number; height: number };
type Style = Record<string, string | number | undefined>;

const EDGES = ['', 'Horizontal', 'Vertical', 'Top', 'Bottom', 'Left', 'Right', 'Start', 'End'];
const MOVES = new Set(['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignSelf', 'alignContent',
  'position', 'left', 'right', 'top', 'bottom', 'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'overflow', 'display', 'aspectRatio',
  'borderWidth', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'gap', 'rowGap', 'columnGap', ...EDGES.flatMap((e) => [`padding${e}`, `margin${e}`])]);
/** Names that move a box too and that this helper does not pass on: a test that meets one must not pass by accident. */
const UNKNOWN = /^(inset|start$|end$|(margin|padding)[BI]|border\w*Width$|boxSizing|direction)/;
/** What a fontVariant asks of the font file (RCTFontUtils.mm; ReactTypefaceUtils.kt). */
const FORMS: Record<string, string> = { 'lining-nums': 'lnum', 'tabular-nums': 'tnum' };
/** A box may be turned about its middle, or stand still; one that is moved or grown is not where the engine puts it. */
const still = (moves: unknown) => Array.isArray(moves) && moves.every((m) => Object.entries(m as object).every(([k, v]) => /^(rotate|perspective)/.test(k) || v === (/^scale/.test(k) ? 1 : 0)));
/** The parts whose style alone gives their size. Any other part has a size of its own, or is a stand-in of the suite: it stops. */
const BOX = /^(View|Image|RCTRefreshControl|RNCSafeArea(View|Provider)|RNSVG\w+|(ViewManagerAdapter_Expo)?LinearGradient)$/;
/** The style React Native's own ScrollView stands on (ScrollView.js, baseVertical). */
const SCROLLS: Style = { flexGrow: 1, flexShrink: 1, flexDirection: 'column', overflow: 'scroll' };
const flat = (part: Part): Style => (StyleSheet.flatten(part.props.style as object) ?? {}) as Style;

/** Every part of `tree` with its place on a phone of that size, with the text as large as the person set it. */
export function onPhone(tree: Part[], phone: { width: number; height: number; fontScale: number; insets?: Record<string, number> }): Placed[] {
  const lines = [`R ${phone.width} ${phone.height}`];
  const parts: Part[] = [];
  const box = (part: Part, parent: number, style: Style): number => {
    lines.push(`N ${parts.length} ${parent}`);
    for (const [name, value] of Object.entries(style)) {
      if (value == null) continue;
      if (MOVES.has(name)) lines.push(`S ${name} ${value}`);
      else if (UNKNOWN.test(name) || (name === 'transform' && !still(value))) throw new Error(`phoneScreen does not know ${name}; add it`);
    }
    return parts.push(part) - 1;
  };
  /** A SafeAreaView adds the phone's own edges to its padding (RNCSafeAreaViewShadowNode.cpp). */
  const safe = (part: Part, style: Style): Style => {
    const own = { ...style };
    for (const [edge, mode] of Object.entries(part.props.edges as Record<string, string>)) {
      if (mode === 'off') continue;
      if (!phone.insets || mode !== 'additive' || part.props.mode === 'margin') throw new Error('phoneScreen needs phone.insets for a SafeAreaView, with edges that add to its padding');
      const side = `padding${edge[0].toUpperCase()}${edge.slice(1)}`;
      const had = style[side] ?? style[/top|bottom/.test(edge) ? 'paddingVertical' : 'paddingHorizontal'] ?? style.padding ?? 0;
      if (Number.isNaN(Number(had))) throw new Error(`phoneScreen does not know ${side} ${had} of a SafeAreaView; add it`);
      own[side] = Number(had) + (phone.insets[edge] ?? 0);
    }
    return own;
  };
  const say = (part: Part, cap = Number(part.props.numberOfLines ?? 0), field = 0) => {
    const words: string[] = [];
    let word: string[] = [];
    let [line, set, over, under, space] = [0, 0, 0, 0, 0];
    // Text.js drops the allowFontScaling of a text inside a text: only the outer one keeps it.
    const fixed = part.props.allowFontScaling === false;
    const close = () => { if (word.length) words.push(word.join(',')); word = []; };
    const run = (piece: Part | string, style: Style, most?: number) => {
      if (typeof piece !== 'string') {
        if (piece !== part && piece.type !== 'Text') throw new Error(`phoneScreen does not know a ${piece.type} inside a Text; add it`);
        const own = { ...style, ...flat(piece) };
        (piece.children ?? []).forEach((c) => run(c, own, (piece.props.maxFontSizeMultiplier as number | undefined) ?? most));
        return;
      }
      if (!piece) return;
      const grown = fixed ? 1 : Math.min(phone.fontScale, most || Infinity);
      const size = Number(style.fontSize ?? 14) * grown;
      // Android lets the room between letters grow with the text, an iPhone does not: the wider of the two.
      const between = Number(style.letterSpacing ?? 0) * (Number(style.letterSpacing) < 0 ? 1 : grown);
      const family = style.fontFamily as string | undefined;
      // The phone's own font is not in the repo: Inter stands for it, a bold one for a weight of 600 and up.
      const { wide, up, down } = font(family ?? `Inter_${/^([6-9]00|\w*bold|heavy|black)$/i.test(String(style.fontWeight)) ? '700Bold' : '400Regular'}`);
      const shown = style.textTransform === 'uppercase' ? piece.toUpperCase() : style.textTransform === 'capitalize' ? piece.replace(/(^|\s)\S/g, (w) => w.toUpperCase()) : piece;
      if (family && !FACE.test(family) && [...shown].length > 1) throw new Error(`phoneScreen does not know the font ${family}`);
      const forms = ((style.fontVariant ?? []) as string[]).map((variant) => {
        if (!FORMS[variant]) throw new Error(`phoneScreen does not know fontVariant ${variant}; add it`);
        return FORMS[variant];
      });
      set = Math.max(set, Number(style.lineHeight ?? 0) * grown);
      line = Math.max(line, Number(style.lineHeight ?? 0) * grown || size * (up + down));
      over = Math.max(over, up * size);
      under = Math.max(under, down * size);
      space = Math.max(space, wide(32, forms) * size + between);
      for (const c of shown) {
        if (c === ' ' || c === '\n') { close(); words.push(c === ' ' ? '_' : '/'); } else word.push((wide(c.codePointAt(0)!, forms) * size + between).toFixed(5));
      }
    };
    run(part, {});
    close();
    // An iPhone measures an empty text as "I" and takes the width away again (TextLayoutManager.mm): "I" is not closed here.
    if (!words.length) run('I', flat(part), part.props.maxFontSizeMultiplier as number | undefined);
    // With a lineHeight an iPhone puts the letters in the middle of the line; in a line too low for them they lose the top (RCTApplyBaselineOffset).
    const base = set ? line - under - Math.max(0, line - over - under) / 2 : over;
    lines.push(`T ${line} ${base} ${field} ${space} ${cap} ${words.join(' ')}`);
  };
  const walk = (part: Part | string, parent: number) => {
    if (typeof part === 'string') return;
    const inner = part.children ?? [];
    // The test renderer hands several parts at the top of a page over in one without a type: they stand on the phone itself.
    if (!part.type) { inner.forEach((c) => walk(c, parent)); return; }
    // A View takes a width and a height as props too (BaseViewConfig): the stand-in of Skeleton in jest.setup.js has its size there.
    const { width, height } = part.props as Style;
    const style = part.type === 'View' ? { width, height, ...flat(part) } : flat(part);
    if (part.type === 'Text') { box(part, parent, style); say(part); return; }
    if (/TextInput/.test(part.type)) {
      // TextInput.js, multilineDefault: 5 points over the text of an iPhone's field of several lines that sets no padding there.
      const bare = part.props.multiline && [style.padding, style.paddingVertical, style.paddingTop].every((p) => p == null);
      box(part, parent, bare ? { ...style, paddingTop: 5 } : style);
      say({ ...part, children: [String(part.props.value || part.props.defaultValue || part.props.placeholder || 'I')] }, part.props.multiline ? undefined : 1, 1);
      return;
    }
    if (/ActivityIndicator/.test(part.type)) {
      const size = part.props.size === 'large' ? 36 : Number(part.props.size) || 20;
      box({ type: 'Spinner', props: {}, children: null }, box(part, parent, { alignItems: 'center', justifyContent: 'center', ...style }), { width: size, height: size });
      return;
    }
    // An iPhone's switch is 51 by 31, from iOS 26 on 63 by 28, and React Native makes it 2 wider.
    if (/Switch$/.test(part.type)) { box(part, parent, { width: 65, height: 31, ...style }); return; }
    // A Modal is a window of its own, as large as the phone.
    if (part.type === 'Modal' && !/Sheet/.test(String(part.props.presentationStyle))) {
      const me = box(part, 0, { position: 'absolute', left: 0, top: 0, width: phone.width, height: phone.height });
      inner.forEach((c) => walk(c, me));
      return;
    }
    const picture = (part.props.source ?? {}) as { uri?: string; width?: number; height?: number };
    const sized = 'width' in style && 'height' in style;
    const half = [picture.width, picture.height, part.props.width, part.props.height].some((n) => n != null);
    if (!(BOX.test(part.type) || /ScrollView/.test(part.type)) || (part.type === 'Image' && !sized && (!picture.uri || half))) throw new Error(`phoneScreen does not know the size of this ${part.type}; add it`);
    if (!/ScrollView/.test(part.type)) { const me = box(part, parent, part.type === 'RNCSafeAreaView' ? safe(part, style) : style); inner.forEach((c) => walk(c, me)); return; }
    const way: Style = part.props.horizontal ? { flexDirection: 'row' } : {};
    const me = box(part, parent, { ...SCROLLS, ...way, ...style });
    const drawn = inner.filter((c) => typeof c === 'string' || !/RefreshControl/.test(c.type));
    const only = drawn.length === 1 && typeof drawn[0] !== 'string' ? drawn[0] : null;
    if (only?.type !== 'View') { inner.forEach((c) => walk(c, me)); return; }
    const content = box(only, me, { ...way, ...(StyleSheet.flatten(part.props.contentContainerStyle as object) as Style | undefined), ...flat(only) });
    (only.children ?? []).forEach((c) => walk(c, content));
  };
  const root = box({ type: 'Phone', props: {}, children: null }, -1, { width: phone.width, height: phone.height });
  tree.forEach((part) => walk(part, root));
  const out = execFileSync(engine(), { input: `${lines.join('\n')}\n`, encoding: 'utf8' }).trim().split('\n');
  if (out[0].startsWith('?')) throw new Error(`phoneScreen does not know ${out[0].slice(2)}; add it`);
  return out.map((text, i) => { const [x, y, width, height] = text.split(' ').map(Number); return { part: parts[i], x, y, width, height }; });
}
