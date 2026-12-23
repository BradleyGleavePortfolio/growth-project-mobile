/**
 * Where the phone puts the parts of a drawn tree, for tests: jest lays nothing out, and a browser does not lay out as a
 * phone does (it shows a count whole that a phone cuts). This is react-native's own layout engine (Yoga), built from the
 * installed react-native, so it is the engine of the app that ships. Test code only; it needs a C++ compiler (`c++`), as
 * GitHub's runners and every machine that builds the app have. The build takes a few seconds: call it in a beforeAll.
 */
import { execFileSync } from 'child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { StyleSheet } from 'react-native';

/** A host part as the test renderer gives it. */
export type Part = { props: Record<string, unknown>; children: readonly unknown[] };
/** In points, from the top left corner of the part asked for. `needs`: the width a Text's words take when nothing cuts them. */
export type Frame = { x: number; y: number; width: number; height: number; needs?: number };

// One box a line on the way in: its parent's line, then "name value" pairs. One frame a line on the way out.
const PROGRAM = `
#include <yoga/Yoga.h>
#include <algorithm>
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
  {"top", edge(YGNodeStyleSetPosition, YGEdgeTop)}, {"right", edge(YGNodeStyleSetPosition, YGEdgeRight)},
  {"marginRight", edge(YGNodeStyleSetMargin, YGEdgeRight)}, {"paddingHorizontal", edge(YGNodeStyleSetPadding, YGEdgeHorizontal)},
};
static const std::map<std::string, std::function<void(YGNodeRef)>> WORDS = {
  {"flexDirection:row", [](YGNodeRef n) { YGNodeStyleSetFlexDirection(n, YGFlexDirectionRow); }},
  {"flexDirection:column", [](YGNodeRef n) { YGNodeStyleSetFlexDirection(n, YGFlexDirectionColumn); }},
  {"alignItems:center", [](YGNodeRef n) { YGNodeStyleSetAlignItems(n, YGAlignCenter); }},
  {"justifyContent:center", [](YGNodeRef n) { YGNodeStyleSetJustifyContent(n, YGJustifyCenter); }},
  {"position:absolute", [](YGNodeRef n) { YGNodeStyleSetPositionType(n, YGPositionTypeAbsolute); }},
  {"position:relative", [](YGNodeRef n) { YGNodeStyleSetPositionType(n, YGPositionTypeRelative); }},
};
static YGSize oneLine(YGNodeConstRef n, float width, YGMeasureMode mode, float, YGMeasureMode) {
  const YGSize words = *static_cast<YGSize*>(YGNodeGetContext(n));
  if (mode == YGMeasureModeUndefined) return words;
  return {mode == YGMeasureModeExactly ? width : std::min(width, words.width), words.height};
}
int main() {
  YGConfigRef config = YGConfigNew();
  YGConfigSetPointScaleFactor(config, 3);
  YGConfigSetErrata(config, YGErrataAll); // as YogaLayoutableShadowNode.cpp does
  std::vector<YGNodeRef> nodes;
  std::vector<int> parents;
  for (std::string line; std::getline(std::cin, line);) {
    std::istringstream in(line);
    YGNodeRef node = YGNodeNewWithConfig(config);
    int parent;
    in >> parent;
    for (std::string name, value; in >> name >> value;) {
      if (name == "words") {
        float height;
        in >> height;
        YGNodeSetContext(node, new YGSize{std::stof(value), height});
        YGNodeSetMeasureFunc(node, oneLine);
      } else if (NUMBERS.count(name)) {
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
  YGNodeCalculateLayout(nodes[0], YGUndefined, YGUndefined, YGDirectionLTR);
  for (YGNodeRef n : nodes)
    std::cout << YGNodeLayoutGetLeft(n) << " " << YGNodeLayoutGetTop(n) << " " << YGNodeLayoutGetWidth(n) << " " << YGNodeLayoutGetHeight(n) << "\\n";
}
`;

/** Paint and type: nothing here moves a box. A Text's own size comes from its words. */
const PAINT = /^(color|backgroundColor|border\w*Radius|opacity|font\w+|lineHeight|letterSpacing|textAlign)$/;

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

/**
 * The frame of `root` and of every part inside it. `textSize` is the phone's own text size (1 = 100 percent), which a
 * Text follows up to its maxFontSizeMultiplier; `advance` is a letter's width in the Text's font, for a size of 1.
 */
export function phoneLayout(root: Part, textSize: number, advance: Record<string, number>): Map<unknown, Frame> {
  const parts: { part: Part; parent: number; needs?: number }[] = [];
  const lines: string[] = [];
  const add = (part: Part, parent: number): void => {
    const style = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, string | number | undefined>;
    const line = Object.entries(style).filter(([name, value]) => value !== undefined && !PAINT.test(name)).map(([name, value]) => `${name} ${value}`);
    const at = parts.push({ part, parent }) - 1;
    const words = part.children.filter((c) => typeof c === 'string').join('');
    if (words && style.fontSize !== undefined) {
      const grown = Math.min(textSize, (part.props.maxFontSizeMultiplier as number | undefined) ?? Infinity);
      const wide = [...words].reduce((sum, letter) => sum + advance[letter] * Number(style.fontSize) + Number(style.letterSpacing ?? 0), 0);
      parts[at].needs = wide * grown;
      // The phone rounds a Text's words up to its next pixel (three to a point).
      line.push(`words ${Math.ceil(wide * grown * 3) / 3} ${Math.ceil(Number(style.lineHeight) * grown * 3) / 3}`);
    }
    lines.push([parent, ...line].join(' '));
    for (const child of part.children) if (typeof child !== 'string') add(child as Part, at);
  };
  add(root, -1);
  const out = execFileSync(path.join(dir, 'layout'), { input: `${lines.join('\n')}\n`, encoding: 'utf8' }).trim().split('\n');
  const frames: Frame[] = [];
  parts.forEach(({ parent, needs }, i) => {
    const [x, y, width, height] = out[i].split(' ').map(Number);
    frames.push({ x: x + (frames[parent]?.x ?? 0), y: y + (frames[parent]?.y ?? 0), width, height, ...(needs === undefined ? {} : { needs }) });
  });
  return new Map(parts.map(({ part }, i) => [part, frames[i]]));
}
