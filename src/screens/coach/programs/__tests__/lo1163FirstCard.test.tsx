/**
 * LO-1163 round 1, B1: a coach who opens Programs sees one program whole under the green top, before the first scroll,
 * with the goals and the row New workout with AI on the page (as on main, where the first card was 128 pt high).
 * The real page is laid out by react-native's own engine (Yoga, as src/testSupport/phoneLayout.ts builds it) with the
 * letter widths of the app's own font files.
 */
import React from "react";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { StyleSheet } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, render, screen } from "@testing-library/react-native";

const mockProgram = (over: Record<string, unknown>) => ({
  id: String(over.name), description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 24, assigned_count: 38, package_count: 2,
  is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over,
});
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: async (url: string) => ({
      data: url.endsWith("saved-workouts")
        ? { items: [], next_cursor: null }
        : {
            // The first cards of the pull request's own picture (single/after/programs.png).
            items: [
              mockProgram({ name: "Strength foundations", goal_tag: "Strength", description: "Four days, simple lifts, small jumps each week." }),
              mockProgram({ name: "Lean and strong", goal_tag: "Fat loss", weeks: 12, filled_days: 48, assigned_count: 21, package_count: 1 }),
            ],
            next_cursor: null,
            goal_tags: ["Endurance", "Fat loss", "Strength"],
          },
    }),
  },
  coachApi: {},
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("@expo/vector-icons", () => {
  const { View } = jest.requireActual("react-native");
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: true }) }));
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, mwbAutosave: true, coachLessons: false } };
});
let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({ __esModule: true, default: () => mockWindow }));

import ProgramsLibraryScreen from "../ProgramsLibraryScreen";

type Host = { type: string; props: Record<string, unknown>; parent: Host | null; children: (Host | string)[] };

/** Letter widths for a size of 1, from a font file's own cmap (format 4) and hmtx tables. */
const FACES: Record<string, string> = {
  Inter_400Regular: "inter/400Regular/Inter_400Regular.ttf",
  Inter_500Medium: "inter/500Medium/Inter_500Medium.ttf",
  Inter_600SemiBold: "inter/600SemiBold/Inter_600SemiBold.ttf",
  CormorantGaramond_400Regular: "cormorant-garamond/400Regular/CormorantGaramond_400Regular.ttf",
  CormorantGaramond_400Regular_Italic: "cormorant-garamond/400Regular_Italic/CormorantGaramond_400Regular_Italic.ttf",
};
const faces = new Map<string, (letter: string) => number>();
function widths(face: string): (letter: string) => number {
  const known = faces.get(face);
  if (known) return known;
  const f = readFileSync(path.join(path.dirname(require.resolve("@expo-google-fonts/inter/package.json")), "..", FACES[face]));
  const at: Record<string, number> = {};
  for (let i = 0; i < f.readUInt16BE(4); i += 1) at[f.toString("latin1", 12 + i * 16, 16 + i * 16)] = f.readUInt32BE(20 + i * 16);
  const em = f.readUInt16BE(at.head + 18);
  const metrics = f.readUInt16BE(at.hhea + 34);
  let map = 0;
  for (let i = 0; i < f.readUInt16BE(at.cmap + 2); i += 1) {
    const t = at.cmap + f.readUInt32BE(at.cmap + 8 + i * 8);
    if (f.readUInt16BE(t) === 4) map = t;
  }
  const twice = f.readUInt16BE(map + 6);
  const width = (letter: string) => {
    const code = letter.charCodeAt(0);
    for (let s = 0; s < twice; s += 2) {
      if (code > f.readUInt16BE(map + 14 + s)) continue;
      const start = f.readUInt16BE(map + 16 + twice + s);
      if (code < start) return 0;
      const delta = f.readInt16BE(map + 16 + 2 * twice + s);
      const place = map + 16 + 3 * twice + s;
      const range = f.readUInt16BE(place);
      const glyph = range === 0 ? (code + delta) & 0xffff : (f.readUInt16BE(place + range + 2 * (code - start)) + delta) & 0xffff;
      return f.readUInt16BE(at.hmtx + 4 * Math.min(glyph, metrics - 1)) / em;
    }
    return 0;
  };
  faces.set(face, width);
  return width;
}

const EDGES = ["Left", "Top", "Right", "Bottom", "Start", "End", "Horizontal", "Vertical"];
const setters = ["Width", "Height", "MinWidth", "MinHeight", "FlexGrow", "FlexShrink", "FlexBasis", "Flex"]
  .map((n) => `{"${n[0].toLowerCase()}${n.slice(1)}", [](YGNodeRef n, float v) { YGNodeStyleSet${n}(n, v); }},`)
  .concat(EDGES.flatMap((e) => ["Margin", "Padding"].map((k) => `{"${k.toLowerCase()}${e}", [](YGNodeRef n, float v) { YGNodeStyleSet${k}(n, YGEdge${e}, v); }},`)))
  .concat(EDGES.slice(0, 4).flatMap((e) => [`{"${e.toLowerCase()}", [](YGNodeRef n, float v) { YGNodeStyleSetPosition(n, YGEdge${e}, v); }},`, `{"border${e}Width", [](YGNodeRef n, float v) { YGNodeStyleSetBorder(n, YGEdge${e}, v); }},`]))
  .concat([["margin", "Margin(n, YGEdgeAll, v)"], ["padding", "Padding(n, YGEdgeAll, v)"], ["borderWidth", "Border(n, YGEdgeAll, v)"], ["gap", "Gap(n, YGGutterAll, v)"], ["rowGap", "Gap(n, YGGutterRow, v)"], ["columnGap", "Gap(n, YGGutterColumn, v)"]]
    .map(([n, call]) => `{"${n}", [](YGNodeRef n, float v) { YGNodeStyleSet${call}; }},`)).join("\n");
const words = Object.entries({
  FlexDirection: { row: "Row", column: "Column" }, FlexWrap: { wrap: "Wrap", nowrap: "NoWrap" }, PositionType: { absolute: "Absolute", relative: "Relative" },
  AlignItems: { center: "Center", stretch: "Stretch", "flex-start": "FlexStart", "flex-end": "FlexEnd" }, AlignSelf: { center: "Center", stretch: "Stretch", "flex-start": "FlexStart", "flex-end": "FlexEnd" },
  JustifyContent: { center: "Center", "space-between": "SpaceBetween", "flex-end": "FlexEnd", "flex-start": "FlexStart" }, Overflow: { scroll: "Scroll", hidden: "Hidden" },
}).flatMap(([set, values]) => Object.entries(values).map(([css, yg]) => {
  const name = set === "PositionType" ? "position" : `${set[0].toLowerCase()}${set.slice(1)}`;
  const type = set.startsWith("Align") ? "Align" : set === "FlexWrap" ? "Wrap" : set === "JustifyContent" ? "Justify" : set;
  return `{"${name}:${css}", [](YGNodeRef n) { YGNodeStyleSet${set}(n, YG${type}${yg}); }},`;
})).join("\n");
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
static const std::map<std::string, std::function<void(YGNodeRef, float)>> NUMBERS = {${setters}};
static const std::map<std::string, std::function<void(YGNodeRef)>> WORDS = {${words}};
struct Words { float line, space; int most; std::vector<float> parts; };
static YGSize text(YGNodeConstRef n, float width, YGMeasureMode mode, float, YGMeasureMode) {
  const Words& t = *static_cast<Words*>(YGNodeGetContext(n));
  float room = mode == YGMeasureModeUndefined ? 1e9f : width, x = 0, widest = 0; int lines = 1;
  for (float w : t.parts) {
    if (x > 0 && x + t.space + w > room + 0.01f) { lines++; x = w; } else x += (x > 0 ? t.space : 0) + w;
    widest = std::max(widest, x);
  }
  if (t.most > 0) lines = std::min(lines, t.most);
  widest = std::ceil(widest * 3) / 3;
  return {mode == YGMeasureModeExactly ? width : std::min(widest, room), lines * t.line};
}
int main() {
  YGConfigRef config = YGConfigNew();
  YGConfigSetPointScaleFactor(config, 3);
  YGConfigSetErrata(config, YGErrataAll);
  std::vector<YGNodeRef> nodes; std::vector<int> parents;
  for (std::string line; std::getline(std::cin, line);) {
    std::istringstream in(line); YGNodeRef node = YGNodeNewWithConfig(config); int parent; in >> parent;
    for (std::string name, value; in >> name >> value;) {
      if (name == "text") {
        auto* t = new Words{std::stof(value), 0, 0, {}}; int count; in >> t->space >> t->most >> count;
        for (float w; count-- > 0 && in >> w;) t->parts.push_back(w);
        YGNodeSetContext(node, t); YGNodeSetMeasureFunc(node, text);
      } else if (NUMBERS.count(name)) NUMBERS.at(name)(node, std::stof(value));
      else if (WORDS.count(name + ":" + value)) WORDS.at(name + ":" + value)(node);
      else { std::cerr << "not known: " << name << " " << value; return 1; }
    }
    if (parent >= 0) YGNodeInsertChild(nodes[parent], node, YGNodeGetChildCount(nodes[parent]));
    nodes.push_back(node); parents.push_back(parent);
  }
  YGNodeCalculateLayout(nodes[0], YGUndefined, YGUndefined, YGDirectionLTR);
  for (YGNodeRef n : nodes) std::cout << YGNodeLayoutGetLeft(n) << " " << YGNodeLayoutGetTop(n) << " " << YGNodeLayoutGetWidth(n) << " " << YGNodeLayoutGetHeight(n) << "\\n";
}
`;
let dir = "";
beforeAll(() => {
  const yoga = path.join(path.dirname(require.resolve("react-native/package.json")), "ReactCommon", "yoga");
  dir = mkdtempSync(path.join(tmpdir(), "first-card-"));
  const sources = readdirSync(path.join(yoga, "yoga"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".cpp") && f !== path.join("event", "event.cpp"));
  writeFileSync(path.join(dir, "main.cpp"), `${sources.map((f) => `#include <yoga/${f}>`).join("\n")}\n${PROGRAM}`);
  execFileSync("c++", ["-std=c++20", "-O0", "-w", `-I${yoga}`, path.join(dir, "main.cpp"), path.join(yoga, "yoga", "event", "event.cpp"), "-o", path.join(dir, "layout")]);
}, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const PAINT = /^(color|backgroundColor|border\w*(Radius|Color)|opacity|font\w+|lineHeight|letterSpacing|text\w+|zIndex|tintColor|elevation|pointerEvents)$/;
/** Where every part of the page's content stands on a phone, from the top of the list. */
function layout(root: Host, width: number): Map<Host, { y: number; height: number }> {
  const parts: { part: Host; parent: number }[] = [];
  const lines: string[] = [];
  const add = (part: Host, parent: number) => {
    if (/^RNSVG/.test(part.type)) return;
    const style = { ...(StyleSheet.flatten(part.props.style as object) ?? {}) } as Record<string, string | number | undefined>;
    const scroll = part.parent && /ScrollView$/.test(part.parent.type) ? part.parent : null;
    if (scroll) Object.assign(style, scroll.props.horizontal ? { flexDirection: "row" } : {}, StyleSheet.flatten(scroll.props.contentContainerStyle as object)); // the test's ScrollView leaves the content's style out
    if (parent < 0) style.width = width;
    if (part.props.horizontal) Object.assign(style, { flexDirection: "row", overflow: "scroll" });
    const line = Object.entries(style).filter(([n, v]) => v !== undefined && !PAINT.test(n)).map(([n, v]) => `${n} ${v}`);
    const at = parts.push({ part, parent }) - 1;
    if (part.type === "Text") {
      const letters = widths(String(style.fontFamily));
      const big = style.textTransform === "uppercase";
      const wide = (s: string) => [...(big ? s.toUpperCase() : s)].reduce((sum, c) => sum + letters(c) * Number(style.fontSize) + Number(style.letterSpacing ?? 0), 0);
      const said = part.children.map(String).join("").split(" ").filter(Boolean).map(wide);
      line.push(`text ${style.lineHeight ?? Number(style.fontSize) * 1.21} ${wide(" ")} ${Number(part.props.numberOfLines ?? 0)} ${said.length} ${said.join(" ")}`);
    }
    lines.push([parent, ...line].join(" "));
    if (part.type !== "Text") for (const c of part.children) if (typeof c !== "string") add(c, at);
  };
  add(root, -1);
  const out = execFileSync(path.join(dir, "layout"), { input: `${lines.join("\n")}\n`, encoding: "utf8" }).trim().split("\n");
  const tops: number[] = [];
  return new Map(parts.map(({ part, parent }, i) => {
    const [, y, , height] = out[i].split(" ").map(Number);
    tops.push(y + (tops[parent] ?? 0));
    return [part, { y: tops[i], height }];
  }));
}

it.each([[390, 844, 47], [393, 852, 59], [402, 874, 62]])("the first program is whole over the button on a phone of %i by %i, clock %i", async (width, height, clock) => {
  mockWindow = { width, height, scale: 3, fontScale: 1 };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: clock, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}><NavigationContainer><ProgramsLibraryScreen /></NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
  const card = screen.getByLabelText(/^Strength foundations/) as unknown as Host;
  let page = card;
  while (page.parent && !/ScrollView$/.test(page.parent.type)) page = page.parent;
  const at = layout(page, width).get(card) as { y: number; height: number };
  const button = 12 + 54 + 24; // PageFoot around the button
  const tabs = 60 + 34; // CoachNavigator's tab bar
  client.clear();
  expect(at.height).toBeGreaterThan(100); // the page was drawn and laid out
  expect(at.y + at.height).toBeLessThanOrEqual(height - tabs - button);
});
