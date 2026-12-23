/**
 * A whole page laid out by the phone's own layout engine, for tests (from the LS seat's btest/LS-1142-r2): the Yoga of the
 * installed react-native, compiled once a run, with every word measured from the app's own font files. jest lays nothing
 * out, and a browser shares out missing room in another way, so neither can say whether a button is in sight on a phone.
 * Test code only; it needs a C++ compiler (`c++`), as GitHub's runners have.
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { StyleSheet } from 'react-native';

/** Reads the parts, one line each (N id parent, S style value, T line space lines words...), and prints their frames. */
const HOST = String.raw`
#include <yoga/Yoga.h>
#include <cmath>
#include <functional>
#include <iostream>
#include <map>
#include <sstream>
#include <vector>
struct Words { float line, space; int most; std::vector<float> wide; };
static YGSize measure(YGNodeConstRef n, float width, YGMeasureMode wm, float height, YGMeasureMode hm) {
  const Words& t = *static_cast<Words*>(YGNodeGetContext(n));
  const float room = wm == YGMeasureModeUndefined ? 1e9f : width;
  int lines = 1; float now = 0, best = 0; bool first = true;
  for (float w : t.wide) {
    if (w < 0) { best = std::max(best, now); lines++; now = 0; first = true; continue; }
    const float more = first ? w : t.space + w;
    if (!first && now + more > room + 0.01f) { best = std::max(best, now); lines++; now = w; } else now += more;
    first = false;
  }
  best = std::ceil(std::max(best, now));
  if (t.most > 0) lines = std::min(lines, t.most);
  float high = lines * t.line;
  if (wm == YGMeasureModeExactly) best = width; else if (wm == YGMeasureModeAtMost) best = std::min(best, width);
  if (hm == YGMeasureModeExactly) high = height; else if (hm == YGMeasureModeAtMost) high = std::min(high, height);
  return {best, high};
}
using Num = std::function<void(YGNodeRef, float)>;
#define EDGE(fn, e) {[](YGNodeRef n, float v) { fn(n, e, v); }, [](YGNodeRef n, float v) { fn##Percent(n, e, v); }}
#define SIZE(fn) {[](YGNodeRef n, float v) { fn(n, v); }, [](YGNodeRef n, float v) { fn##Percent(n, v); }}
#define PLAIN(call) {[](YGNodeRef n, float v) { call; }, nullptr}
#define EDGES(name, fn) {name, EDGE(fn, YGEdgeAll)}, {name "Horizontal", EDGE(fn, YGEdgeHorizontal)}, {name "Vertical", EDGE(fn, YGEdgeVertical)}, \
  {name "Top", EDGE(fn, YGEdgeTop)}, {name "Bottom", EDGE(fn, YGEdgeBottom)}, {name "Left", EDGE(fn, YGEdgeLeft)}, {name "Right", EDGE(fn, YGEdgeRight)}
static const std::map<std::string, std::pair<Num, Num>> NUMBERS = {
  {"width", SIZE(YGNodeStyleSetWidth)}, {"height", SIZE(YGNodeStyleSetHeight)}, {"flexBasis", SIZE(YGNodeStyleSetFlexBasis)},
  {"minWidth", SIZE(YGNodeStyleSetMinWidth)}, {"minHeight", SIZE(YGNodeStyleSetMinHeight)}, {"maxWidth", SIZE(YGNodeStyleSetMaxWidth)}, {"maxHeight", SIZE(YGNodeStyleSetMaxHeight)},
  EDGES("padding", YGNodeStyleSetPadding), EDGES("margin", YGNodeStyleSetMargin),
  {"top", EDGE(YGNodeStyleSetPosition, YGEdgeTop)}, {"bottom", EDGE(YGNodeStyleSetPosition, YGEdgeBottom)}, {"left", EDGE(YGNodeStyleSetPosition, YGEdgeLeft)}, {"right", EDGE(YGNodeStyleSetPosition, YGEdgeRight)},
  {"borderWidth", PLAIN(YGNodeStyleSetBorder(n, YGEdgeAll, v))}, {"borderTopWidth", PLAIN(YGNodeStyleSetBorder(n, YGEdgeTop, v))}, {"borderBottomWidth", PLAIN(YGNodeStyleSetBorder(n, YGEdgeBottom, v))},
  {"borderLeftWidth", PLAIN(YGNodeStyleSetBorder(n, YGEdgeLeft, v))}, {"borderRightWidth", PLAIN(YGNodeStyleSetBorder(n, YGEdgeRight, v))},
  {"gap", PLAIN(YGNodeStyleSetGap(n, YGGutterAll, v))}, {"rowGap", PLAIN(YGNodeStyleSetGap(n, YGGutterRow, v))}, {"columnGap", PLAIN(YGNodeStyleSetGap(n, YGGutterColumn, v))},
  {"flex", PLAIN(YGNodeStyleSetFlex(n, v))}, {"flexGrow", PLAIN(YGNodeStyleSetFlexGrow(n, v))}, {"flexShrink", PLAIN(YGNodeStyleSetFlexShrink(n, v))},
};
static YGAlign align(const std::string& v) {
  return v == "center" ? YGAlignCenter : v == "flex-end" ? YGAlignFlexEnd : v == "flex-start" ? YGAlignFlexStart : v == "baseline" ? YGAlignBaseline : v == "auto" ? YGAlignAuto : YGAlignStretch;
}
static const std::map<std::string, std::function<void(YGNodeRef, const std::string&)>> WORDS = {
  {"flexDirection", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetFlexDirection(n, v == "row" ? YGFlexDirectionRow : YGFlexDirectionColumn); }},
  {"flexWrap", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetFlexWrap(n, v == "wrap" ? YGWrapWrap : YGWrapNoWrap); }},
  {"position", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetPositionType(n, v == "absolute" ? YGPositionTypeAbsolute : YGPositionTypeRelative); }},
  {"overflow", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetOverflow(n, v == "scroll" ? YGOverflowScroll : v == "hidden" ? YGOverflowHidden : YGOverflowVisible); }},
  {"justifyContent", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetJustifyContent(n, v == "center" ? YGJustifyCenter : v == "flex-end" ? YGJustifyFlexEnd : v == "space-between" ? YGJustifySpaceBetween : YGJustifyFlexStart); }},
  {"alignItems", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetAlignItems(n, align(v)); }}, {"alignSelf", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetAlignSelf(n, align(v)); }},
  {"alignContent", [](YGNodeRef n, const std::string& v) { YGNodeStyleSetAlignContent(n, align(v)); }},
};
int main() {
  YGConfigRef config = YGConfigNew();
  YGConfigSetPointScaleFactor(config, 3);
  YGConfigSetErrata(config, YGErrataAll); // as YogaLayoutableShadowNode.cpp does
  std::vector<YGNodeRef> nodes; std::vector<int> parents;
  for (std::string line; std::getline(std::cin, line);) {
    std::istringstream in(line);
    std::string what, name, value;
    in >> what;
    if (what == "N") {
      int parent; in >> parent;
      nodes.push_back(YGNodeNewWithConfig(config)); parents.push_back(parent);
      if (parent >= 0) YGNodeInsertChild(nodes[parent], nodes.back(), YGNodeGetChildCount(nodes[parent]));
    } else if (what == "T") {
      Words* t = new Words(); in >> t->line >> t->space >> t->most;
      for (float w; in >> w;) t->wide.push_back(w);
      YGNodeSetContext(nodes.back(), t); YGNodeSetMeasureFunc(nodes.back(), measure);
    } else {
      in >> name >> value;
      if (NUMBERS.count(name)) { if (value == "auto") continue; const auto& set = NUMBERS.at(name); (value.back() == '%' ? set.second : set.first)(nodes.back(), std::stof(value)); }
      else if (WORDS.count(name)) WORDS.at(name)(nodes.back(), value);
      else { std::cerr << "a style this test does not know: " << name << " " << value << "\n"; return 3; }
    }
  }
  YGNodeCalculateLayout(nodes[0], YGUndefined, YGUndefined, YGDirectionLTR);
  for (size_t i = 0; i < nodes.size(); i++) {
    float x = 0, y = 0;
    for (int at = i; at >= 0; at = parents[at]) { x += YGNodeLayoutGetLeft(nodes[at]); y += YGNodeLayoutGetTop(nodes[at]); }
    std::cout << x << " " << y << " " << YGNodeLayoutGetWidth(nodes[i]) << " " << YGNodeLayoutGetHeight(nodes[i]) << "\n";
  }
}
`;

let built = '';
/** The compiled engine; the first call of a machine takes some seconds, so call it in a beforeAll. */
export function engine(): string {
  if (built) return built;
  const home = dirname(require.resolve('react-native/package.json'));
  const yoga = join(home, 'ReactCommon', 'yoga');
  const key = createHash('sha1').update(HOST).update(readFileSync(join(home, 'package.json'))).digest('hex').slice(0, 12);
  const done = join(tmpdir(), `page-layout-${key}`);
  if (!existsSync(done)) {
    const sources = (dir: string): string[] => readdirSync(dir).map((f) => join(dir, f)).flatMap((at) => (statSync(at).isDirectory() ? sources(at) : at.endsWith('.cpp') ? [at] : []));
    const dir = mkdtempSync(join(tmpdir(), 'page-layout-build-'));
    writeFileSync(join(dir, 'host.cpp'), HOST);
    execFileSync('c++', ['-std=c++20', '-O1', '-w', `-I${yoga}`, ...sources(join(yoga, 'yoga')), join(dir, 'host.cpp'), '-o', join(dir, 'host')]);
    renameSync(join(dir, 'host'), done); // whole or not there, also when two workers build at once
  }
  return (built = done);
}

const fonts: Record<string, (code: number) => number> = {};
/** A letter's width for a size of 1, from the font file the app ships (`Inter_500Medium` is inter/500Medium). */
function advance(family: string): (code: number) => number {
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
    const memo: Record<number, number> = {};
    return (code) => (memo[code] ??= (() => {
      if (code > 0xffff) return 1.25; // an emoji, from the phone's own font
      let last = map + 14;
      while (f.readUInt16BE(last) < code) last += 2;
      const first = f.readUInt16BE(last + row + 2), shift = f.readUInt16BE(last + 2 * row + 2), place = last + 3 * row + 2;
      const glyph = code < first ? 0 : f.readUInt16BE(place) ? f.readUInt16BE(place + f.readUInt16BE(place) + 2 * (code - first)) + shift : code + shift;
      return f.readUInt16BE(table.hmtx + 4 * Math.min(glyph & 0xffff, f.readUInt16BE(table.hhea + 34) - 1)) / f.readUInt16BE(table.head + 18);
    })());
  })());
}

type Style = Record<string, unknown>;
/** A host part, as `view.toJSON()` gives it. */
export interface Part { type: string; props: Record<string, unknown>; children: (Part | string)[] | null }
/** In points, from the top left corner of the screen. A part inside a scroll view lies where it lies before any scroll. */
export interface Frame { x: number; y: number; width: number; height: number }
/** The phone: the room of the page, the strip above it (which a safe area pads its top with) and its text size (1 = 100 percent). */
export interface Phone { width: number; height: number; strip: number; text: number }

const flat = (style: unknown): Style => (StyleSheet.flatten(style as never) ?? {}) as Style;
const family = (s: Style) => { const f = String(s.fontFamily ?? ''); return /^(Inter|CormorantGaramond)_/.test(f) ? f : 'Inter_400Regular'; };
/** Paint and type: nothing here moves a box (a Text's own size comes from its words). */
const PAINT = /^(color|backgroundColor|border\w*(Color|Radius|Style)|opacity|font\w+|lineHeight|letterSpacing|text\w+|transform|zIndex|elevation|shadow\w+|pointerEvents|resizeMode|tintColor|writingDirection|includeFontPadding)$/;
/** What react-native's own ScrollView stands on (ScrollView.js, baseVertical); its content is one box inside it. */
const SCROLL: Style = { flexGrow: 1, flexShrink: 1, flexDirection: 'column', overflow: 'scroll' };

/** The frame of every part of `tree`, by part. */
export function pageLayout(tree: Part, phone: Phone): Map<Part, Frame> {
  const lines: string[] = [`N -1`, `S width ${phone.width}`, `S height ${phone.height}`];
  const parts: (Part | null)[] = [null];
  const box = (part: Part | null, parent: number, style: Style): number => {
    lines.push(`N ${parent}`);
    for (const [name, value] of Object.entries(style)) if (value !== undefined && value !== null && !PAINT.test(name)) lines.push(`S ${name} ${String(value)}`);
    return parts.push(part) - 1;
  };
  const words = (runs: [string, Style, number | undefined][], most: number) => {
    const wide: number[] = [];
    let line = 0, space = 0, open = 0, some = false;
    const end = () => { if (some) wide.push(open); open = 0; some = false; };
    for (const [text, s, cap] of runs) {
      const grown = Math.min(phone.text, cap ?? Infinity), size = Number(s.fontSize ?? 14) * grown, gap = Number(s.letterSpacing ?? 0) * grown;
      const width = advance(family(s));
      line = Math.max(line, s.lineHeight === undefined ? size * 1.21 : Number(s.lineHeight) * grown);
      space = Math.max(space, width(32) * size + gap);
      for (const c of text) {
        if (c === '\n') { end(); wide.push(-1); } else if (c === ' ') end();
        else { open += width(c.codePointAt(0) ?? 32) * size + gap; some = true; }
      }
    }
    end();
    lines.push(`T ${line} ${space} ${most} ${wide.map((w) => w.toFixed(3)).join(' ')}`);
  };
  const runsOf = (part: Part, over: Style, cap: number | undefined): [string, Style, number | undefined][] => {
    const own = { ...over, ...flat(part.props.style) }, grows = (part.props.maxFontSizeMultiplier as number | undefined) ?? cap;
    return (part.children ?? []).flatMap((c) => (typeof c === 'string' ? [[c, own, grows] as [string, Style, number | undefined]] : runsOf(c, own, grows)));
  };
  const walk = (part: Part, parent: number, more: Style = {}): void => {
    const style = { ...more, ...flat(part.props.style) };
    const kids = (part.children ?? []).filter((c): c is Part => typeof c !== 'string');
    if (part.type === 'Text') { box(part, parent, style); words(runsOf(part, {}, undefined), Number(part.props.numberOfLines ?? 0)); return; }
    if (part.type === 'TextInput') { // the words stand in the field's own padding
      const field = box(part, parent, style);
      box(null, field, {}); words([[String(part.props.value || part.props.placeholder || ' '), style, undefined]], part.props.multiline ? 0 : 1);
      return;
    }
    if (/ActivityIndicator/.test(part.type)) { box(part, parent, { width: 20, height: 20, ...style }); return; }
    if (/ScrollView$/.test(part.type)) {
      const frame = box(part, parent, { ...SCROLL, ...style });
      kids.filter((k) => !/RefreshControl/.test(k.type)).forEach((k) => walk(k, frame, flat(part.props.contentContainerStyle)));
      return;
    }
    const edges = part.props.edges as { top?: string } | readonly string[] | undefined;
    const top = part.type === 'RNCSafeAreaView' && (Array.isArray(edges) ? edges.includes('top') : !!edges && 'top' in edges && edges.top !== 'off');
    const at = box(part, parent, top ? { ...style, paddingTop: phone.strip } : style);
    kids.forEach((k) => walk(k, at));
  };
  walk(tree, 0);
  const out = execFileSync(engine(), { input: `${lines.join('\n')}\n`, encoding: 'utf8' }).trim().split('\n');
  const frames = new Map<Part, Frame>();
  parts.forEach((part, i) => {
    const [x, y, width, height] = out[i].split(' ').map(Number);
    if (part) frames.set(part, { x, y, width, height });
  });
  return frames;
}

/** Every part under `tree` that answers `match`, in reading order, with the parts it stands in (nearest first). */
export function findParts(tree: Part, match: (part: Part) => boolean): { part: Part; inside: Part[] }[] {
  const found: { part: Part; inside: Part[] }[] = [];
  const walk = (part: Part, inside: Part[]) => {
    if (match(part)) found.push({ part, inside });
    for (const c of part.children ?? []) if (typeof c !== 'string') walk(c, [part, ...inside]);
  };
  walk(tree, []);
  return found;
}
