/**
 * Where the phone puts the parts of a drawn tree, for tests: jest lays nothing out, and a browser does not lay out as a
 * phone does (it shows a count whole that a phone cuts). This is react-native's own layout engine (Yoga), built from the
 * installed react-native, so it is the engine of the app that ships. Test code only; it needs a C++ compiler (`c++`), as
 * GitHub's runners and every machine that builds the app have. The build takes a few seconds: call it in a beforeAll.
 */
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { StyleSheet } from 'react-native';
import { drawnText } from './crisisCall';

/** A host part as the test renderer gives it. */
export type Part = { type?: unknown; props: Record<string, unknown>; children: readonly unknown[] };
/** In points, from the top left corner of the part asked for. `needs`: the width a Text's words take when nothing cuts them. */
export type Frame = { x: number; y: number; width: number; height: number; needs?: number };

// The room first, then one box a line: its parent's line, then "name value" pairs. One frame a line on the way out.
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
using Set = std::function<void(YGNodeRef, float)>;
static Set edge(void (*set)(YGNodeRef, YGEdge, float), YGEdge e) { return [=](YGNodeRef n, float v) { set(n, e, v); }; }
static const std::map<std::string, Set> NUMBERS = {
  {"width", YGNodeStyleSetWidth}, {"height", YGNodeStyleSetHeight},
  {"minWidth", YGNodeStyleSetMinWidth}, {"minHeight", YGNodeStyleSetMinHeight},
  {"top", edge(YGNodeStyleSetPosition, YGEdgeTop)}, {"right", edge(YGNodeStyleSetPosition, YGEdgeRight)}, {"bottom", edge(YGNodeStyleSetPosition, YGEdgeBottom)}, {"left", edge(YGNodeStyleSetPosition, YGEdgeLeft)},
  {"top%", edge(YGNodeStyleSetPositionPercent, YGEdgeTop)},
  {"width%", YGNodeStyleSetWidthPercent},
  {"maxWidth", YGNodeStyleSetMaxWidth}, {"maxHeight", YGNodeStyleSetMaxHeight},
  {"flex", YGNodeStyleSetFlex}, {"flexGrow", YGNodeStyleSetFlexGrow}, {"flexShrink", YGNodeStyleSetFlexShrink}, {"flexBasis", YGNodeStyleSetFlexBasis},
  {"gap", [](YGNodeRef n, float v) { YGNodeStyleSetGap(n, YGGutterAll, v); }},
  {"columnGap", [](YGNodeRef n, float v) { YGNodeStyleSetGap(n, YGGutterColumn, v); }}, {"rowGap", [](YGNodeRef n, float v) { YGNodeStyleSetGap(n, YGGutterRow, v); }},
  {"margin", edge(YGNodeStyleSetMargin, YGEdgeAll)}, {"marginHorizontal", edge(YGNodeStyleSetMargin, YGEdgeHorizontal)}, {"marginVertical", edge(YGNodeStyleSetMargin, YGEdgeVertical)},
  {"marginTop", edge(YGNodeStyleSetMargin, YGEdgeTop)}, {"marginBottom", edge(YGNodeStyleSetMargin, YGEdgeBottom)}, {"marginLeft", edge(YGNodeStyleSetMargin, YGEdgeLeft)}, {"marginRight", edge(YGNodeStyleSetMargin, YGEdgeRight)},
  {"padding", edge(YGNodeStyleSetPadding, YGEdgeAll)}, {"paddingHorizontal", edge(YGNodeStyleSetPadding, YGEdgeHorizontal)}, {"paddingVertical", edge(YGNodeStyleSetPadding, YGEdgeVertical)},
  {"paddingTop", edge(YGNodeStyleSetPadding, YGEdgeTop)}, {"paddingBottom", edge(YGNodeStyleSetPadding, YGEdgeBottom)}, {"paddingLeft", edge(YGNodeStyleSetPadding, YGEdgeLeft)}, {"paddingRight", edge(YGNodeStyleSetPadding, YGEdgeRight)},
  {"borderWidth", edge(YGNodeStyleSetBorder, YGEdgeAll)}, {"borderTopWidth", edge(YGNodeStyleSetBorder, YGEdgeTop)}, {"borderBottomWidth", edge(YGNodeStyleSetBorder, YGEdgeBottom)}, {"borderLeftWidth", edge(YGNodeStyleSetBorder, YGEdgeLeft)}, {"borderRightWidth", edge(YGNodeStyleSetBorder, YGEdgeRight)},
};
static const std::map<std::string, std::function<void(YGNodeRef)>> WORDS = {
  {"flexDirection:row", [](YGNodeRef n) { YGNodeStyleSetFlexDirection(n, YGFlexDirectionRow); }},
  {"flexDirection:column", [](YGNodeRef n) { YGNodeStyleSetFlexDirection(n, YGFlexDirectionColumn); }},
  {"alignItems:center", [](YGNodeRef n) { YGNodeStyleSetAlignItems(n, YGAlignCenter); }},
  {"alignItems:stretch", [](YGNodeRef n) { YGNodeStyleSetAlignItems(n, YGAlignStretch); }},
  {"alignItems:flex-start", [](YGNodeRef n) { YGNodeStyleSetAlignItems(n, YGAlignFlexStart); }},
  {"alignItems:flex-end", [](YGNodeRef n) { YGNodeStyleSetAlignItems(n, YGAlignFlexEnd); }},
  {"alignSelf:center", [](YGNodeRef n) { YGNodeStyleSetAlignSelf(n, YGAlignCenter); }},
  {"alignSelf:flex-start", [](YGNodeRef n) { YGNodeStyleSetAlignSelf(n, YGAlignFlexStart); }},
  {"alignSelf:stretch", [](YGNodeRef n) { YGNodeStyleSetAlignSelf(n, YGAlignStretch); }},
  {"justifyContent:center", [](YGNodeRef n) { YGNodeStyleSetJustifyContent(n, YGJustifyCenter); }},
  {"justifyContent:space-between", [](YGNodeRef n) { YGNodeStyleSetJustifyContent(n, YGJustifySpaceBetween); }},
  {"justifyContent:flex-end", [](YGNodeRef n) { YGNodeStyleSetJustifyContent(n, YGJustifyFlexEnd); }},
  {"alignContent:center", [](YGNodeRef n) { YGNodeStyleSetAlignContent(n, YGAlignCenter); }},
  {"flexWrap:wrap", [](YGNodeRef n) { YGNodeStyleSetFlexWrap(n, YGWrapWrap); }},
  {"overflow:hidden", [](YGNodeRef n) { YGNodeStyleSetOverflow(n, YGOverflowHidden); }},
  {"overflow:scroll", [](YGNodeRef n) { YGNodeStyleSetOverflow(n, YGOverflowScroll); }},
  {"position:absolute", [](YGNodeRef n) { YGNodeStyleSetPositionType(n, YGPositionTypeAbsolute); }},
  {"position:relative", [](YGNodeRef n) { YGNodeStyleSetPositionType(n, YGPositionTypeRelative); }},
};
struct Words { std::vector<float> wide; float space, line; int most; };
// A line takes the words that fit; the phone rounds a Text up to its next pixel (three to a point).
static YGSize wrapped(YGNodeConstRef n, float width, YGMeasureMode mode, float, YGMeasureMode) {
  const Words& t = *static_cast<Words*>(YGNodeGetContext(n));
  float widest = 0, now = 0;
  int lines = 1;
  for (size_t i = 0; i < t.wide.size(); i++) {
    const bool next = i > 0 && mode != YGMeasureModeUndefined && now + t.space + t.wide[i] > width && lines != t.most;
    if (next) lines++;
    now = i == 0 || next ? t.wide[i] : now + t.space + t.wide[i];
    widest = std::max(widest, now);
  }
  widest = std::ceil(widest * 3) / 3;
  const float all = std::ceil(lines * t.line * 3) / 3;
  if (mode == YGMeasureModeUndefined) return {widest, all};
  return {mode == YGMeasureModeExactly ? width : std::min(width, widest), all};
}
int main() {
  YGConfigRef config = YGConfigNew();
  YGConfigSetPointScaleFactor(config, 3);
  YGConfigSetErrata(config, YGErrataAll); // as YogaLayoutableShadowNode.cpp does
  std::vector<YGNodeRef> nodes;
  std::vector<int> parents;
  float roomWide, roomHigh;
  std::cin >> roomWide >> roomHigh >> std::ws;
  for (std::string line; std::getline(std::cin, line);) {
    std::istringstream in(line);
    YGNodeRef node = YGNodeNewWithConfig(config);
    int parent;
    in >> parent;
    for (std::string name, value; in >> name >> value;) {
      if (name == "words") {
        Words* t = new Words{std::vector<float>(std::stoi(value))};
        in >> t->space >> t->line >> t->most;
        for (float& w : t->wide) in >> w;
        YGNodeSetContext(node, t);
        YGNodeSetMeasureFunc(node, wrapped);
      } else if (value.back() == '%' && NUMBERS.count(name + "%")) {
        NUMBERS.at(name + "%")(node, std::stof(value));
      } else if (value.back() != '%' && NUMBERS.count(name)) {
        NUMBERS.at(name)(node, std::stof(value));
      } else if (WORDS.count(name + ":" + value)) {
        WORDS.at(name + ":" + value)(node);
      } else {
        std::cerr << "phoneLayout does not know " << name << " " << value << "; add it";
        return 1;
      }
    }
    if (parent >= 0) YGNodeInsertChild(nodes[parent], node, YGNodeGetChildCount(nodes[parent]));
    nodes.push_back(node);
    parents.push_back(parent);
  }
  YGNodeCalculateLayout(nodes[0], roomWide < 0 ? YGUndefined : roomWide, roomHigh < 0 ? YGUndefined : roomHigh, YGDirectionLTR);
  for (YGNodeRef n : nodes)
    std::cout << YGNodeLayoutGetLeft(n) << " " << YGNodeLayoutGetTop(n) << " " << YGNodeLayoutGetWidth(n) << " " << YGNodeLayoutGetHeight(n) << "\\n";
}
`;

/** Paint and type: nothing here moves a box (a transform moves only its picture). A Text's own size comes from its words. */
const PAINT = /^(color|backgroundColor|border\w*(Color|Radius|Style)|opacity|font\w+|lineHeight|letterSpacing|text(Align|Decoration\w+|Transform)|resizeMode|tintColor|transform)$/;
/** What react-native's own ScrollView stands on (ScrollView.js, baseVertical); its content is one box inside it. */
const SCROLL = { flexGrow: 1, flexShrink: 1, flexDirection: 'column', overflow: 'scroll' };

let dir = '';
export function buildPhoneLayout(): void {
  const yoga = path.join(path.dirname(require.resolve('react-native/package.json')), 'ReactCommon', 'yoga');
  dir = mkdtempSync(path.join(tmpdir(), 'phone-layout-'));
  // One unit builds in a few seconds; event.cpp has a private Node of its own, so it stands alone.
  const sources = readdirSync(path.join(yoga, 'yoga'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.cpp') && f !== path.join('event', 'event.cpp'));
  writeFileSync(path.join(dir, 'main.cpp'), `${sources.map((f) => `#include <yoga/${f}>`).join('\n')}\n${PROGRAM}`);
  execFileSync('c++', ['-std=c++20', '-O0', '-w', `-I${yoga}`, path.join(dir, 'main.cpp'), path.join(yoga, 'yoga', 'event', 'event.cpp'), '-o', path.join(dir, 'layout')]);
}
export function removePhoneLayout(): void {
  rmSync(dir, { recursive: true, force: true });
}

const fonts: Record<string, (letter: string) => number> = {};
/** A letter's width for a size of 1, from the font file the app ships: `Inter_500Medium` is inter/500Medium. */
function fromFontFile(family: string): (letter: string) => number {
  return (fonts[family] ??= (() => {
    const [name, cut] = family.split('_');
    const f = readFileSync(require.resolve(`@expo-google-fonts/${name.replace(/(?!^)[A-Z]/g, '-$&').toLowerCase()}/${cut}/${family}.ttf`));
    const table: Record<string, number> = {};
    for (let i = 0; i < f.readUInt16BE(4); i++) table[f.toString('ascii', 12 + i * 16, 16 + i * 16)] = f.readUInt32BE(20 + i * 16);
    let map = 0; // the character map of format 4: four rows (last letter, first letter, shift, place), a column a run of letters
    for (let i = 0; i < f.readUInt16BE(table.cmap + 2); i++) {
      const at = table.cmap + f.readUInt32BE(table.cmap + 8 + i * 8);
      if (f.readUInt16BE(at) === 4) map = at;
    }
    const row = f.readUInt16BE(map + 6);
    return (letter) => {
      const code = letter.charCodeAt(0);
      let last = map + 14;
      while (f.readUInt16BE(last) < code) last += 2;
      const first = f.readUInt16BE(last + row + 2), shift = f.readUInt16BE(last + 2 * row + 2), place = last + 3 * row + 2;
      const glyph = f.readUInt16BE(place) ? f.readUInt16BE(place + f.readUInt16BE(place) + 2 * (code - first)) + shift : code + shift;
      const wide = f.readUInt16BE(table.hmtx + 4 * Math.min(glyph & 0xffff, f.readUInt16BE(table.hhea + 34) - 1));
      return wide / f.readUInt16BE(table.head + 18);
    };
  })());
}

/**
 * The frame of `root` and of every part inside it. `textSize` is the phone's own text size (1 = 100 percent), which a
 * Text follows up to its maxFontSizeMultiplier; `advance` is a letter's width in the Text's font, for a size of 1 (left
 * out: read from the app's font files). `room`: the place the phone gives `root`, for a page that fills it.
 */
export function phoneLayout(root: Part, textSize: number, advance?: Record<string, number>, room?: { width: number; height: number }): Map<unknown, Frame> {
  const parts: { part: Part; parent: number; needs?: number }[] = [];
  const lines: string[] = [];
  const add = (part: Part, parent: number, more?: object): void => {
    const scrolls = part.type === 'RCTScrollView';
    const style = { ...(scrolls ? SCROLL : null), ...more, ...(StyleSheet.flatten(part.props.style as object) as object) } as Record<string, string | number | undefined>;
    const line = Object.entries(style).filter(([name, value]) => value !== undefined && !PAINT.test(name)).map(([name, value]) => `${name} ${value}`);
    const at = parts.push({ part, parent }) - 1;
    const said = part.children.some((c) => typeof c === 'string') ? drawnText(part) : ''; // a Text inside a Text (a link) is more of its words
    const words = style.textTransform === 'uppercase' ? said.toUpperCase() : said;
    if (words && style.fontSize !== undefined) {
      const grown = Math.min(textSize, (part.props.maxFontSizeMultiplier as number | undefined) ?? Infinity);
      const letterWide = (letter: string) => (advance ? advance[letter] : fromFontFile(String(style.fontFamily))(letter));
      const wide = (text: string) => [...text].reduce((sum, letter) => sum + letterWide(letter) * Number(style.fontSize) + Number(style.letterSpacing ?? 0), 0) * grown;
      parts[at].needs = wide(words);
      const each = words.split(' ').map(wide);
      line.push(['words', each.length, each.length > 1 ? wide(' ') : 0, Number(style.lineHeight) * grown, part.props.numberOfLines ?? 0, ...each].join(' '));
    }
    lines.push([parent, ...line].join(' '));
    const inner = scrolls ? (StyleSheet.flatten(part.props.contentContainerStyle as object) as object) : undefined;
    if (!words) for (const child of part.children) if (typeof child !== 'string') add(child as Part, at, inner);
  };
  add(root, -1);
  const input = `${room?.width ?? -1} ${room?.height ?? -1}\n${lines.join('\n')}\n`;
  const out = execFileSync(path.join(dir, 'layout'), { input, encoding: 'utf8' }).trim().split('\n');
  const frames: Frame[] = [];
  parts.forEach(({ parent, needs }, i) => {
    const [x, y, width, height] = out[i].split(' ').map(Number);
    frames.push({ x: x + (frames[parent]?.x ?? 0), y: y + (frames[parent]?.y ?? 0), width, height, ...(needs === undefined ? {} : { needs }) });
  });
  return new Map(parts.map(({ part }, i) => [part, frames[i]]));
}
