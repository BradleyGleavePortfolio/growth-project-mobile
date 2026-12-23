/**
 * Lays a drawn page out as the phone does, for tests. Jest lays nothing out, and a browser shares out missing room in
 * another way than a phone, so a web picture is no proof that a button is on the screen. This is the layout engine of the
 * installed React Native (ReactCommon/yoga), compiled once, with every word measured from the app's own font files.
 * Test code only. It needs a C++ compiler (`c++`), as GitHub's runners and every machine that builds the app have.
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { StyleSheet } from 'react-native';

// In: "R width height"; "N id parent" for a box, then its "S name value" lines and, for a Text, "T line space cap w w / w"
// (the widths of its words, "/" for a new line). Out: "id x y width height", from the top left corner of the phone.
const PROGRAM = `
#include <yoga/Yoga.h>
#include <algorithm>
#include <cmath>
#include <functional>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <vector>
struct Words { float line = 0, space = 0; int cap = 0; std::vector<float> widths; };
static YGSize measure(YGNodeConstRef n, float width, YGMeasureMode wm, float height, YGMeasureMode hm) {
  auto* t = static_cast<Words*>(YGNodeGetContext(n));
  const float room = wm == YGMeasureModeUndefined ? 1e9f : width;
  int lines = 1; float cur = 0, best = 0; bool first = true;
  for (float w : t->widths) {
    if (w < 0) { best = std::max(best, cur); lines++; cur = 0; first = true; continue; }
    if (!first && cur + t->space + w > room + 0.01f) { best = std::max(best, cur); lines++; cur = w; }
    else cur += first ? w : t->space + w;
    first = false;
  }
  if (t->cap > 0) lines = std::min(lines, t->cap);
  float mw = std::ceil(std::max(best, cur)), mh = lines * t->line;
  if (wm == YGMeasureModeExactly) mw = width; else if (wm == YGMeasureModeAtMost) mw = std::min(mw, width);
  if (hm == YGMeasureModeExactly) mh = height; else if (hm == YGMeasureModeAtMost) mh = std::min(mh, height);
  return {mw, mh};
}
using Set = std::function<void(YGNodeRef, const std::string&)>;
using Num = void (*)(YGNodeRef, float); using Side = void (*)(YGNodeRef, YGEdge, float); using Gap = void (*)(YGNodeRef, YGGutter, float);
static bool pct(const std::string& v) { return v.back() == '%'; }
static Set dim(Num set, Num part, void (*own)(YGNodeRef) = nullptr) { return [=](YGNodeRef n, const std::string& v) { if (v == "auto") { if (own) own(n); } else (pct(v) ? part : set)(n, std::stof(v)); }; }
static Set num(Num set) { return [=](YGNodeRef n, const std::string& v) { set(n, std::stof(v)); }; }
static Set side(Side set, Side part, YGEdge e) { return [=](YGNodeRef n, const std::string& v) { (pct(v) ? part : set)(n, e, std::stof(v)); }; }
static Set line(YGEdge e) { return [=](YGNodeRef n, const std::string& v) { YGNodeStyleSetBorder(n, e, std::stof(v)); }; }
static Set gap(YGGutter g) { return [=](YGNodeRef n, const std::string& v) { YGNodeStyleSetGap(n, g, std::stof(v)); }; }
template <class E> static Set word(void (*set)(YGNodeRef, E), std::map<std::string, E> of) { return [=](YGNodeRef n, const std::string& v) { set(n, of.at(v)); }; }
static std::map<std::string, Set> styles() {
  std::map<std::string, Set> s = {
    {"width", dim(YGNodeStyleSetWidth, YGNodeStyleSetWidthPercent, YGNodeStyleSetWidthAuto)}, {"height", dim(YGNodeStyleSetHeight, YGNodeStyleSetHeightPercent, YGNodeStyleSetHeightAuto)},
    {"flexBasis", dim(YGNodeStyleSetFlexBasis, YGNodeStyleSetFlexBasisPercent, YGNodeStyleSetFlexBasisAuto)},
    {"minWidth", dim(YGNodeStyleSetMinWidth, YGNodeStyleSetMinWidthPercent)}, {"minHeight", dim(YGNodeStyleSetMinHeight, YGNodeStyleSetMinHeightPercent)},
    {"maxWidth", dim(YGNodeStyleSetMaxWidth, YGNodeStyleSetMaxWidthPercent)}, {"maxHeight", dim(YGNodeStyleSetMaxHeight, YGNodeStyleSetMaxHeightPercent)},
    {"flex", num(YGNodeStyleSetFlex)}, {"flexGrow", num(YGNodeStyleSetFlexGrow)}, {"flexShrink", num(YGNodeStyleSetFlexShrink)}, {"aspectRatio", num(YGNodeStyleSetAspectRatio)},
    {"borderWidth", line(YGEdgeAll)}, {"borderTopWidth", line(YGEdgeTop)}, {"borderBottomWidth", line(YGEdgeBottom)},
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
  const std::map<std::string, YGEdge> edges = {{"", YGEdgeAll}, {"Horizontal", YGEdgeHorizontal}, {"Vertical", YGEdgeVertical}, {"Top", YGEdgeTop}, {"Bottom", YGEdgeBottom}, {"Left", YGEdgeLeft}, {"Right", YGEdgeRight}};
  for (const auto& [name, e] : edges) { s["padding" + name] = side(YGNodeStyleSetPadding, YGNodeStyleSetPaddingPercent, e); s["margin" + name] = side(YGNodeStyleSetMargin, YGNodeStyleSetMarginPercent, e); }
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
  float width = 0, height = 0;
  for (std::string text; std::getline(std::cin, text);) {
    std::istringstream in(text); std::string op; in >> op;
    if (op == "R") in >> width >> height;
    else if (op == "N") { int id, parent; in >> id >> parent; nodes.push_back(YGNodeNewWithConfig(config)); parents.push_back(parent); if (parent >= 0) YGNodeInsertChild(nodes[parent], nodes[id], YGNodeGetChildCount(nodes[parent])); }
    else if (op == "S") { std::string name, value; in >> name >> value; known.at(name)(nodes.back(), value); }
    else if (op == "T") { auto* t = new Words(); in >> t->line >> t->space >> t->cap; for (std::string w; in >> w;) t->widths.push_back(w == "/" ? -1 : std::stof(w)); YGNodeSetContext(nodes.back(), t); YGNodeSetMeasureFunc(nodes.back(), measure); }
  }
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

const memo: Record<string, (letter: number) => number> = {};
/** The width of a letter in one of the app's fonts, for a size of 1, read from the font file (cmap format 4, hmtx). */
function advances(name = 'Inter_400Regular'): (letter: number) => number {
  if (memo[name]) return memo[name];
  // An icon is one letter of its own font, as wide as it is high.
  if (!/^(Inter|CormorantGaramond)_/.test(name)) return () => 1;
  const [family, face] = name.split('_');
  const folder = family === 'Inter' ? 'inter' : 'cormorant-garamond';
  const f = readFileSync(require.resolve(`@expo-google-fonts/${folder}/${face}/${name}.ttf`));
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
  const known: Record<number, number> = {};
  memo[name] = (letter) => (known[letter] ??= f.readUInt16BE(at.hmtx + Math.min(glyph(letter), last) * 4) / em);
  return memo[name];
}

/** A host part as the test renderer gives it, and where the phone puts it. */
export type Part = { type: string; props: Record<string, unknown>; children: Array<Part | string> | null };
export type Placed = { part: Part; x: number; y: number; width: number; height: number };
type Style = Record<string, string | number | undefined>;

const EDGES = ['', 'Horizontal', 'Vertical', 'Top', 'Bottom', 'Left', 'Right'];
const MOVES = new Set(['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignSelf', 'alignContent',
  'position', 'left', 'right', 'top', 'bottom', 'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'overflow', 'display', 'aspectRatio',
  'borderWidth', 'borderTopWidth', 'borderBottomWidth', 'gap', 'rowGap', 'columnGap', ...EDGES.flatMap((e) => [`padding${e}`, `margin${e}`])]);
/** Names that move a box too and that this helper does not pass on: a test that meets one must not pass by accident. */
const UNKNOWN = /^(inset|start$|end$|marginS|marginE|paddingS|paddingE|border\w*Width$|boxSizing|direction)/;
/** The style React Native's own ScrollView stands on (ScrollView.js, baseVertical). */
const SCROLLS: Style = { flexGrow: 1, flexShrink: 1, flexDirection: 'column', overflow: 'scroll' };
const flat = (part: Part): Style => (StyleSheet.flatten(part.props.style as object) ?? {}) as Style;

/** Every part of `tree` with its place on a phone of that size, with the text as large as the person set it. */
export function onPhone(tree: Part[], phone: { width: number; height: number; fontScale: number }): Placed[] {
  const lines = [`R ${phone.width} ${phone.height}`];
  const parts: Part[] = [];
  const box = (part: Part, parent: number, style: Style): number => {
    lines.push(`N ${parts.length} ${parent}`);
    for (const [name, value] of Object.entries(style)) {
      if (value == null) continue;
      if (MOVES.has(name)) lines.push(`S ${name} ${value}`);
      else if (UNKNOWN.test(name)) throw new Error(`phoneScreen does not know ${name}; add it`);
    }
    return parts.push(part) - 1;
  };
  const say = (part: Part) => {
    const widths: string[] = [];
    let line = 0;
    let space = 0;
    let open = 0;
    let has = false;
    const close = () => { if (has) widths.push(open.toFixed(3)); open = 0; has = false; };
    const run = (piece: Part | string, style: Style, most?: number) => {
      if (typeof piece !== 'string') {
        const own = { ...style, ...flat(piece) };
        (piece.children ?? []).forEach((c) => run(c, own, (piece.props.maxFontSizeMultiplier as number | undefined) ?? most));
        return;
      }
      const grown = Math.min(phone.fontScale, most || Infinity);
      const size = Number(style.fontSize ?? 14) * grown;
      const between = Number(style.letterSpacing ?? 0) * grown;
      const wide = advances(style.fontFamily as string | undefined);
      line = Math.max(line, Number(style.lineHeight ?? Number(style.fontSize ?? 14) * 1.21) * grown);
      space = Math.max(space, wide(32) * size + between);
      for (const c of piece) {
        if (c === ' ' || c === '\n') { close(); if (c === '\n') widths.push('/'); } else { open += wide(c.codePointAt(0)!) * size + between; has = true; }
      }
    };
    run(part, {});
    close();
    lines.push(`T ${line} ${space} ${part.props.numberOfLines ?? 0} ${widths.join(' ')}`);
  };
  const walk = (part: Part | string, parent: number) => {
    if (typeof part === 'string') return;
    const style = flat(part);
    const inner = part.children ?? [];
    if (part.type === 'Text') { box(part, parent, style); say(part); return; }
    if (/ActivityIndicator/.test(part.type)) { box(part, parent, { width: 20, height: 20, ...style }); return; }
    if (!/ScrollView/.test(part.type)) { const me = box(part, parent, style); inner.forEach((c) => walk(c, me)); return; }
    const me = box(part, parent, { ...SCROLLS, ...style });
    const only = inner.length === 1 && typeof inner[0] !== 'string' ? inner[0] : null;
    if (only?.type !== 'View') { inner.forEach((c) => walk(c, me)); return; }
    const content = box(only, me, { ...(StyleSheet.flatten(part.props.contentContainerStyle as object) as Style | undefined), ...flat(only) });
    (only.children ?? []).forEach((c) => walk(c, content));
  };
  const root = box({ type: 'Phone', props: {}, children: null }, -1, { width: phone.width, height: phone.height });
  tree.forEach((part) => walk(part, root));
  const out = execFileSync(engine(), { input: `${lines.join('\n')}\n`, encoding: 'utf8' }).trim().split('\n');
  return out.map((text, i) => { const [x, y, width, height] = text.split(' ').map(Number); return { part: parts[i], x, y, width, height }; });
}
