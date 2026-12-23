/**
 * LS-1163: a whole page through react-native's own layout engine (Yoga, built from the installed react-native, as
 * src/testSupport/phoneLayout.ts does), with the padding, gaps, flex and wrapped lines that helper does not know yet.
 * A line of text is broken between words by the letter widths of the app's own font files. Test code only.
 */
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { StyleSheet } from "react-native";

export type Host = { type: string; props: Record<string, unknown>; parent: Host | null; children?: (Host | string)[] };
export type Frame = { x: number; y: number; width: number; height: number };

const PROGRAM = `
#include <yoga/Yoga.h>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
struct Words { float line; int max; std::vector<std::vector<float>> parts; float space; }; // parts: paragraphs of word widths
static YGSize measure(YGNodeConstRef n, float width, YGMeasureMode mode, float, YGMeasureMode) {
  const Words& w = *static_cast<Words*>(YGNodeGetContext(n));
  float room = mode == YGMeasureModeUndefined ? INFINITY : width, widest = 0; int lines = 0;
  for (auto& p : w.parts) { float at = 0; lines++;
    for (float word : p) {
      float next = at == 0 ? word : at + w.space + word;
      if (next <= room + 0.01f) { at = next; } else { if (at > 0) lines++; widest = std::max(widest, at); at = word;
        while (at > room) { lines++; at -= room; widest = room; } } // a word longer than the line breaks by letters
    }
    widest = std::max(widest, at); }
  if (w.max > 0) lines = std::min(lines, w.max);
  auto up = [](float v) { return std::ceil(v * 3) / 3; };
  return {mode == YGMeasureModeExactly ? width : std::min(room, up(widest)), up(lines * w.line)};
}
#define N(name, call) if (k == name) { call; continue; }
int main() {
  YGConfigRef config = YGConfigNew(); YGConfigSetPointScaleFactor(config, 3); YGConfigSetErrata(config, YGErrataAll);
  std::vector<YGNodeRef> nodes;
  for (std::string line; std::getline(std::cin, line);) {
    std::istringstream in(line); YGNodeRef n = YGNodeNewWithConfig(config); int parent; in >> parent;
    for (std::string k; in >> k;) {
      if (k == "words") { auto* w = new Words; int paragraphs; in >> w->line >> w->max >> w->space >> paragraphs;
        for (int i = 0; i < paragraphs; i++) { int c; in >> c; std::vector<float> p(c); for (auto& f : p) in >> f; w->parts.push_back(p); }
        YGNodeSetContext(n, w); YGNodeSetMeasureFunc(n, measure); continue; }
      std::string v; in >> v; bool pct = !v.empty() && v.back() == '%'; float f = 0; try { f = std::stof(v); } catch (...) {}
      N("width", pct ? YGNodeStyleSetWidthPercent(n, f) : YGNodeStyleSetWidth(n, f))
      N("height", pct ? YGNodeStyleSetHeightPercent(n, f) : YGNodeStyleSetHeight(n, f))
      N("minWidth", YGNodeStyleSetMinWidth(n, f)) N("minHeight", YGNodeStyleSetMinHeight(n, f)) N("maxWidth", pct ? YGNodeStyleSetMaxWidthPercent(n, f) : YGNodeStyleSetMaxWidth(n, f)) N("maxHeight", YGNodeStyleSetMaxHeight(n, f))
      N("flex", YGNodeStyleSetFlex(n, f)) N("flexGrow", YGNodeStyleSetFlexGrow(n, f)) N("flexShrink", YGNodeStyleSetFlexShrink(n, f))
      N("flexBasis", pct ? YGNodeStyleSetFlexBasisPercent(n, f) : YGNodeStyleSetFlexBasis(n, f))
      N("gap", YGNodeStyleSetGap(n, YGGutterAll, f)) N("rowGap", YGNodeStyleSetGap(n, YGGutterRow, f)) N("columnGap", YGNodeStyleSetGap(n, YGGutterColumn, f))
#define EDGES(p, set) N(p "", set(n, YGEdgeAll, f)) N(p "Horizontal", set(n, YGEdgeHorizontal, f)) N(p "Vertical", set(n, YGEdgeVertical, f)) \\
      N(p "Top", set(n, YGEdgeTop, f)) N(p "Bottom", set(n, YGEdgeBottom, f)) N(p "Left", set(n, YGEdgeLeft, f)) N(p "Right", set(n, YGEdgeRight, f))
      EDGES("margin", YGNodeStyleSetMargin) EDGES("padding", YGNodeStyleSetPadding)
      N("borderWidth", YGNodeStyleSetBorder(n, YGEdgeAll, f)) N("borderLeftWidth", YGNodeStyleSetBorder(n, YGEdgeLeft, f)) N("borderTopWidth", YGNodeStyleSetBorder(n, YGEdgeTop, f)) N("borderBottomWidth", YGNodeStyleSetBorder(n, YGEdgeBottom, f))
      N("top", YGNodeStyleSetPosition(n, YGEdgeTop, f)) N("bottom", YGNodeStyleSetPosition(n, YGEdgeBottom, f)) N("left", YGNodeStyleSetPosition(n, YGEdgeLeft, f)) N("right", YGNodeStyleSetPosition(n, YGEdgeRight, f))
      N("position", YGNodeStyleSetPositionType(n, v == "absolute" ? YGPositionTypeAbsolute : YGPositionTypeRelative))
      N("flexDirection", YGNodeStyleSetFlexDirection(n, v == "row" ? YGFlexDirectionRow : YGFlexDirectionColumn))
      N("flexWrap", YGNodeStyleSetFlexWrap(n, v == "wrap" ? YGWrapWrap : YGWrapNoWrap))
      N("overflow", YGNodeStyleSetOverflow(n, v == "scroll" ? YGOverflowScroll : v == "hidden" ? YGOverflowHidden : YGOverflowVisible))
      auto align = v == "center" ? YGAlignCenter : v == "flex-start" ? YGAlignFlexStart : v == "flex-end" ? YGAlignFlexEnd : v == "baseline" ? YGAlignBaseline : YGAlignStretch;
      N("alignItems", YGNodeStyleSetAlignItems(n, align)) N("alignSelf", YGNodeStyleSetAlignSelf(n, align))
      N("justifyContent", YGNodeStyleSetJustifyContent(n, v == "center" ? YGJustifyCenter : v == "flex-end" ? YGJustifyFlexEnd : v == "space-between" ? YGJustifySpaceBetween : YGJustifyFlexStart))
      std::cerr << "unknown style " << k << " " << v; return 1;
    }
    if (parent >= 0) YGNodeInsertChild(nodes[parent], n, YGNodeGetChildCount(nodes[parent]));
    nodes.push_back(n);
  }
  YGNodeCalculateLayout(nodes[0], YGUndefined, YGUndefined, YGDirectionLTR);
  for (auto n : nodes) std::cout << YGNodeLayoutGetLeft(n) << " " << YGNodeLayoutGetTop(n) << " " << YGNodeLayoutGetWidth(n) << " " << YGNodeLayoutGetHeight(n) << "\\n";
}
`;

let dir = "";
export function buildPhonePage(): void {
  const yoga = path.join(path.dirname(require.resolve("react-native/package.json")), "ReactCommon", "yoga");
  dir = mkdtempSync(path.join(tmpdir(), "ls1163-"));
  const sources = readdirSync(path.join(yoga, "yoga"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".cpp") && f !== path.join("event", "event.cpp"));
  writeFileSync(path.join(dir, "main.cpp"), `${sources.map((f) => `#include <yoga/${f}>`).join("\n")}\n${PROGRAM}`);
  execFileSync("c++", ["-std=c++20", "-O0", "-w", `-I${yoga}`, path.join(dir, "main.cpp"), path.join(yoga, "yoga", "event", "event.cpp"), "-o", path.join(dir, "page")]);
}
export function removePhonePage(): void { rmSync(dir, { recursive: true, force: true }); }

/** Letter widths of a font file, for a size of 1 (cmap format 4, hmtx). */
type Font = (letter: string) => number;
const fonts = new Map<string, Font>();
function font(family: string): Font {
  const known = fonts.get(family);
  if (known) return known;
  const [, face, style] = /^(\w+?)_(\w+)$/.exec(family) as RegExpExecArray;
  const pkg = face === "Inter" ? "inter" : "cormorant-garamond";
  const b = readFileSync(path.join(path.dirname(require.resolve(`@expo-google-fonts/${pkg}/package.json`)), style, `${family}.ttf`));
  const table: Record<string, number> = {};
  for (let i = 0; i < b.readUInt16BE(4); i += 1) table[b.toString("latin1", 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(table.head + 18);
  const metrics = b.readUInt16BE(table.hhea + 34);
  let map = 0;
  for (let i = 0; i < b.readUInt16BE(table.cmap + 2); i += 1) { const at = table.cmap + b.readUInt32BE(table.cmap + 8 + i * 8); if (b.readUInt16BE(at) === 4) map = at; }
  const segments = b.readUInt16BE(map + 6);
  const width: Font = (letter) => {
    const code = letter.codePointAt(0) as number;
    for (let s = 0; s < segments; s += 2) {
      if (b.readUInt16BE(map + 14 + s) < code) continue;
      const from = b.readUInt16BE(map + 16 + segments + s);
      if (from > code) break;
      const offset = b.readUInt16BE(map + 16 + 3 * segments + s);
      const delta = b.readUInt16BE(map + 16 + 2 * segments + s);
      const glyph = offset ? b.readUInt16BE(map + 16 + 3 * segments + s + offset + 2 * (code - from)) : (code + delta) & 0xffff;
      return b.readUInt16BE(table.hmtx + 4 * Math.min(glyph, metrics - 1)) / em;
    }
    return 0.5;
  };
  fonts.set(family, width);
  return width;
}

const LAYS = /^(width|height|min|max|flex|gap|rowGap|columnGap|margin|padding|border\w*Width|top|bottom|left|right|position|overflow|align(Items|Self)|justifyContent)/;
const written = (n: Host | string): string => (typeof n === "string" ? n : (n.children ?? []).map(written).join(""));

/** Where every host part of `root` stands on a page of this size, from the page's top left corner. */
export function phonePage(root: Host, size: { width: number; height: number }, textSize: number): Map<Host, Frame> {
  const parts: { part: Host | null; parent: number }[] = [];
  const lines: string[] = [];
  const put = (part: Host | null, parent: number, style: Record<string, unknown>, extra = "") => {
    const text = Object.entries(style).filter(([k, v]) => v !== undefined && LAYS.test(k)).map(([k, v]) => `${k} ${v}`).join(" ");
    lines.push(`${parent} ${text} ${extra}`);
    return parts.push({ part, parent }) - 1;
  };
  const add = (part: Host, parent: number): void => {
    const style = (StyleSheet.flatten(part.props.style as never) ?? {}) as Record<string, unknown>;
    if (/RefreshControl/.test(part.type)) return;
    if (part.type === "Text") {
      const by = Math.min(textSize, (part.props.maxFontSizeMultiplier as number | undefined) || Infinity);
      const pt = Number(style.fontSize ?? 14) * by;
      const wide = font(String(style.fontFamily ?? "Inter_400Regular"));
      const upper = style.textTransform === "uppercase";
      const measure = (s: string) => [...(upper ? s.toUpperCase() : s)].reduce((sum, c) => sum + wide(c) * pt + Number(style.letterSpacing ?? 0) * by, 0);
      const paragraphs = written(part).split("\n").map((p) => p.split(" ").map(measure));
      put(part, parent, style, `words ${Number(style.lineHeight ?? pt / by * 1.21) * by} ${part.props.numberOfLines ?? 0} ${measure(" ")} ${paragraphs.length} ${paragraphs.map((p) => `${p.length} ${p.join(" ")}`).join(" ")}`);
      return;
    }
    if (part.type === "TextInput") { put(part, parent, { minHeight: 20 + 19 * Math.min(textSize, Number(part.props.maxFontSizeMultiplier ?? 9)), ...style, paddingVertical: 0 }); return; }
    if (/ScrollView$/.test(part.type)) {
      const across = part.props.horizontal === true;
      const at = put(part, parent, { flexGrow: 1, flexShrink: 1, flexDirection: across ? "row" : "column", ...style, overflow: "scroll" });
      const inner = (part.children ?? []).find((c): c is Host => typeof c !== "string" && !/RefreshControl/.test(c.type)) as Host;
      const content = put(inner, at, { ...(across ? { flexDirection: "row" } : {}), ...((StyleSheet.flatten(part.props.contentContainerStyle as never) as unknown as Record<string, unknown> | undefined) ?? {}) });
      for (const c of inner.children ?? []) if (typeof c !== "string") add(c, content);
      return;
    }
    const at = put(part, parent, style);
    if (/^RNSVG/.test(part.type)) return;
    for (const c of part.children ?? []) if (typeof c !== "string") add(c, at);
  };
  put(null, -1, { width: size.width, height: size.height });
  add(root, 0);
  const out = execFileSync(path.join(dir, "page"), { input: `${lines.join("\n")}\n`, encoding: "utf8" }).trim().split("\n");
  const frames: Frame[] = [];
  out.forEach((line, i) => {
    const [x, y, width, height] = line.split(" ").map(Number);
    const over = frames[parts[i].parent];
    frames.push({ x: x + (over?.x ?? 0), y: y + (over?.y ?? 0), width, height });
  });
  return new Map(parts.flatMap(({ part }, i) => (part ? [[part, frames[i]] as const] : [])));
}
