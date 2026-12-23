// The host of privacyPages.phone.ts: boxes in, their places out, laid out by React Native's own Yoga.
// "N <parent>" a box, "S <name> <value>" its style, "T <line height> <space> <widths>" its words; "+" before a width: a
// line may turn there without a space.
#include <yoga/Yoga.h>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <vector>
struct Words { float line, space; std::vector<std::pair<bool, float>> list; };
static YGSize measure(YGNodeConstRef n, float width, YGMeasureMode wm, float height, YGMeasureMode hm) {
  const auto* t = static_cast<Words*>(YGNodeGetContext(n));
  const float room = wm == YGMeasureModeUndefined ? 1e9f : width;
  int lines = 1; float cur = 0, best = 0; bool first = true;
  for (auto [joins, w] : t->list) {
    const float add = (first || joins ? 0 : t->space) + w;
    if (first || cur + add <= room + 0.01f) cur += add; else { best = std::max(best, cur); ++lines; cur = w; }
    for (; cur > room + 0.01f && room > 1; cur -= room) { best = room; ++lines; } // wider than its line: it breaks by letters
    first = false;
  }
  YGSize s{std::ceil(std::max(best, cur)), lines * t->line};
  if (wm == YGMeasureModeExactly) s.width = width; else if (wm == YGMeasureModeAtMost) s.width = std::min(s.width, width);
  if (hm == YGMeasureModeExactly) s.height = height; else if (hm == YGMeasureModeAtMost) s.height = std::min(s.height, height);
  return s;
}
static const std::map<std::string, YGEdge> EDGES = {{"", YGEdgeAll}, {"Horizontal", YGEdgeHorizontal}, {"Vertical", YGEdgeVertical},
  {"Top", YGEdgeTop}, {"Bottom", YGEdgeBottom}, {"Left", YGEdgeLeft}, {"Right", YGEdgeRight}};
static const std::map<std::string, YGAlign> ALIGN = {{"center", YGAlignCenter}, {"flex-start", YGAlignFlexStart}, {"flex-end", YGAlignFlexEnd}, {"stretch", YGAlignStretch}};
static const std::map<std::string, YGJustify> JUSTIFY = {{"center", YGJustifyCenter}, {"flex-start", YGJustifyFlexStart}, {"flex-end", YGJustifyFlexEnd}, {"space-between", YGJustifySpaceBetween}};
static void style(YGNodeRef n, const std::string& k, const std::string& v) {
  const bool pct = v.back() == '%';
  const float f = std::atof(v.c_str());
#define SIZE(name, Fn) if (k == name) return pct ? Fn##Percent(n, f) : Fn(n, f);
  SIZE("width", YGNodeStyleSetWidth) SIZE("height", YGNodeStyleSetHeight) SIZE("flexBasis", YGNodeStyleSetFlexBasis)
  SIZE("minWidth", YGNodeStyleSetMinWidth) SIZE("minHeight", YGNodeStyleSetMinHeight) SIZE("maxWidth", YGNodeStyleSetMaxWidth) SIZE("maxHeight", YGNodeStyleSetMaxHeight)
#define PLACE(name, E) if (k == name) return pct ? YGNodeStyleSetPositionPercent(n, E, f) : YGNodeStyleSetPosition(n, E, f);
  PLACE("top", YGEdgeTop) PLACE("bottom", YGEdgeBottom) PLACE("left", YGEdgeLeft) PLACE("right", YGEdgeRight)
  if (k.rfind("padding", 0) == 0) return YGNodeStyleSetPadding(n, EDGES.at(k.substr(7)), f);
  if (k.rfind("margin", 0) == 0) return YGNodeStyleSetMargin(n, EDGES.at(k.substr(6)), f);
  if (k.rfind("border", 0) == 0) return YGNodeStyleSetBorder(n, EDGES.at(k.substr(6, k.size() - 11)), f);
  if (k == "gap") return YGNodeStyleSetGap(n, YGGutterAll, f);
  if (k == "columnGap") return YGNodeStyleSetGap(n, YGGutterColumn, f);
  if (k == "flex") return YGNodeStyleSetFlex(n, f);
  if (k == "flexGrow") return YGNodeStyleSetFlexGrow(n, f);
  if (k == "flexShrink") return YGNodeStyleSetFlexShrink(n, f);
  if (k == "flexDirection") return YGNodeStyleSetFlexDirection(n, v == "row" ? YGFlexDirectionRow : YGFlexDirectionColumn);
  if (k == "flexWrap") return YGNodeStyleSetFlexWrap(n, v == "wrap" ? YGWrapWrap : YGWrapNoWrap);
  if (k == "position") return YGNodeStyleSetPositionType(n, v == "absolute" ? YGPositionTypeAbsolute : YGPositionTypeRelative);
  if (k == "overflow") return YGNodeStyleSetOverflow(n, v == "scroll" ? YGOverflowScroll : v == "hidden" ? YGOverflowHidden : YGOverflowVisible);
  if (k == "alignItems") return YGNodeStyleSetAlignItems(n, ALIGN.at(v));
  if (k == "alignSelf") return YGNodeStyleSetAlignSelf(n, ALIGN.at(v));
  if (k == "justifyContent") return YGNodeStyleSetJustifyContent(n, JUSTIFY.at(v));
  throw std::runtime_error("unknown style " + k + " " + v);
}
int main() {
  YGConfigRef config = YGConfigNew();
  YGConfigSetErrata(config, YGErrataAll); // as YogaLayoutableShadowNode.cpp does
  YGConfigSetPointScaleFactor(config, 3);
  std::vector<YGNodeRef> nodes; std::vector<int> up;
  for (std::string line, op; std::getline(std::cin, line);) {
    std::istringstream in(line); in >> op;
    if (op == "N") {
      int parent; in >> parent;
      nodes.push_back(YGNodeNewWithConfig(config)); up.push_back(parent);
      if (parent >= 0) YGNodeInsertChild(nodes[parent], nodes.back(), YGNodeGetChildCount(nodes[parent]));
    } else if (op == "S") { std::string k, v; in >> k >> v; style(nodes.back(), k, v);
    } else {
      auto* t = new Words(); in >> t->line >> t->space;
      for (std::string w; in >> w;) t->list.push_back({w[0] == '+', std::stof(w[0] == '+' ? w.substr(1) : w)});
      YGNodeSetContext(nodes.back(), t); YGNodeSetMeasureFunc(nodes.back(), measure);
    }
  }
  YGNodeCalculateLayout(nodes[0], YGUndefined, YGUndefined, YGDirectionLTR);
  for (int id = 0; id < static_cast<int>(nodes.size()); ++id) {
    float x = 0, y = 0;
    for (int i = id; i >= 0; i = up[i]) { x += YGNodeLayoutGetLeft(nodes[i]); y += YGNodeLayoutGetTop(nodes[i]); }
    std::cout << x << " " << y << " " << YGNodeLayoutGetWidth(nodes[id]) << " " << YGNodeLayoutGetHeight(nodes[id]) << "\n";
  }
}
