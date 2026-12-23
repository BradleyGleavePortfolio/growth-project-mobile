// Reads node lines, lays them out with React Native's own Yoga, prints frames.
// N id parent | S key value... | T lineHeight space w w w ... ("/" is a new line)
#include <yoga/Yoga.h>
#include <iostream>
#include <sstream>
#include <map>
#include <vector>
#include <cmath>
#include <string>
struct Txt { float lh; float space; int maxLines=0; std::vector<float> w; };
static YGSize measure(YGNodeConstRef n, float width, YGMeasureMode wm, float height, YGMeasureMode hm) {
  auto* t = (Txt*)YGNodeGetContext(n);
  float avail = wm == YGMeasureModeUndefined ? 1e9f : width;
  int lines = 1; float cur = 0, best = 0; bool first = true;
  for (float w : t->w) {
    if (w < 0) { best = std::max(best, cur); lines++; cur = 0; first = true; continue; }
    float add = first ? w : t->space + w;
    if (!first && cur + add > avail + 0.01f) { best = std::max(best, cur); lines++; cur = w; }
    else cur += add;
    first = false;
  }
  best = std::max(best, cur);
  if (t->maxLines > 0 && lines > t->maxLines) lines = t->maxLines;
  float mw = std::ceil(best), mh = lines * t->lh;
  if (wm == YGMeasureModeExactly) mw = width; else if (wm == YGMeasureModeAtMost) mw = std::min(mw, width);
  if (hm == YGMeasureModeExactly) mh = height; else if (hm == YGMeasureModeAtMost) mh = std::min(mh, height);
  return {mw, mh};
}
int main(int argc, char** argv) {
  std::map<int, YGNodeRef> nodes; std::vector<int> order; std::map<int,int> parent;
  YGConfigRef cfg = YGConfigNew(); YGConfigSetErrata(cfg, YGErrataAll); YGConfigSetPointScaleFactor(cfg, argc > 1 ? atof(argv[1]) : 3);
  std::string line; YGNodeRef cur = nullptr; float W=0,H=0;
  while (std::getline(std::cin, line)) {
    std::istringstream in(line); std::string op; in >> op;
    if (op == "R") { in >> W >> H; }
    else if (op == "N") { int id, p; in >> id >> p; cur = YGNodeNewWithConfig(cfg); nodes[id] = cur; order.push_back(id); parent[id] = p;
      if (p >= 0) YGNodeInsertChild(nodes[p], cur, YGNodeGetChildCount(nodes[p])); }
    else if (op == "T") { auto* t = new Txt(); in >> t->lh >> t->space >> t->maxLines; std::string w; while (in >> w) t->w.push_back(w == "/" ? -1 : std::stof(w)); YGNodeSetContext(cur, t); YGNodeSetMeasureFunc(cur, measure); }
    else if (op == "S") { std::string k, v; in >> k >> v; bool pct = !v.empty() && v.back() == '%'; float f = 0; try { f = std::stof(v); } catch (...) {}
      #define DIM(name, Fn) if (k == name) { if (v == "auto") Fn##Auto(cur); else if (pct) Fn##Percent(cur, f); else Fn(cur, f); continue; }
      #define DP(name, Fn) if (k == name) { if (pct) Fn##Percent(cur, f); else Fn(cur, f); continue; }
      #define ED(name, Fn, E) if (k == name) { if (pct) Fn##Percent(cur, E, f); else Fn(cur, E, f); continue; }
      DIM("width", YGNodeStyleSetWidth) DIM("height", YGNodeStyleSetHeight) DIM("flexBasis", YGNodeStyleSetFlexBasis)
      DP("minWidth", YGNodeStyleSetMinWidth) DP("minHeight", YGNodeStyleSetMinHeight) DP("maxWidth", YGNodeStyleSetMaxWidth) DP("maxHeight", YGNodeStyleSetMaxHeight)
      ED("padding", YGNodeStyleSetPadding, YGEdgeAll) ED("paddingHorizontal", YGNodeStyleSetPadding, YGEdgeHorizontal) ED("paddingVertical", YGNodeStyleSetPadding, YGEdgeVertical) ED("paddingTop", YGNodeStyleSetPadding, YGEdgeTop) ED("paddingBottom", YGNodeStyleSetPadding, YGEdgeBottom) ED("paddingLeft", YGNodeStyleSetPadding, YGEdgeLeft) ED("paddingRight", YGNodeStyleSetPadding, YGEdgeRight)
      ED("margin", YGNodeStyleSetMargin, YGEdgeAll) ED("marginHorizontal", YGNodeStyleSetMargin, YGEdgeHorizontal) ED("marginVertical", YGNodeStyleSetMargin, YGEdgeVertical) ED("marginTop", YGNodeStyleSetMargin, YGEdgeTop) ED("marginBottom", YGNodeStyleSetMargin, YGEdgeBottom) ED("marginLeft", YGNodeStyleSetMargin, YGEdgeLeft) ED("marginRight", YGNodeStyleSetMargin, YGEdgeRight)
      ED("top", YGNodeStyleSetPosition, YGEdgeTop) ED("bottom", YGNodeStyleSetPosition, YGEdgeBottom) ED("left", YGNodeStyleSetPosition, YGEdgeLeft) ED("right", YGNodeStyleSetPosition, YGEdgeRight)
      if (k == "borderWidth") YGNodeStyleSetBorder(cur, YGEdgeAll, f);
      else if (k == "borderTopWidth") YGNodeStyleSetBorder(cur, YGEdgeTop, f);
      else if (k == "borderBottomWidth") YGNodeStyleSetBorder(cur, YGEdgeBottom, f);
      else if (k == "gap") YGNodeStyleSetGap(cur, YGGutterAll, f);
      else if (k == "rowGap") YGNodeStyleSetGap(cur, YGGutterRow, f);
      else if (k == "columnGap") YGNodeStyleSetGap(cur, YGGutterColumn, f);
      else if (k == "flex") YGNodeStyleSetFlex(cur, f);
      else if (k == "flexGrow") YGNodeStyleSetFlexGrow(cur, f);
      else if (k == "flexShrink") YGNodeStyleSetFlexShrink(cur, f);
      else if (k == "aspectRatio") YGNodeStyleSetAspectRatio(cur, f);
      else if (k == "flexDirection") YGNodeStyleSetFlexDirection(cur, v == "row" ? YGFlexDirectionRow : v == "row-reverse" ? YGFlexDirectionRowReverse : v == "column-reverse" ? YGFlexDirectionColumnReverse : YGFlexDirectionColumn);
      else if (k == "position") YGNodeStyleSetPositionType(cur, v == "absolute" ? YGPositionTypeAbsolute : YGPositionTypeRelative);
      else if (k == "overflow") YGNodeStyleSetOverflow(cur, v == "scroll" ? YGOverflowScroll : v == "hidden" ? YGOverflowHidden : YGOverflowVisible);
      else if (k == "display") YGNodeStyleSetDisplay(cur, v == "none" ? YGDisplayNone : YGDisplayFlex);
      else if (k == "flexWrap") YGNodeStyleSetFlexWrap(cur, v == "wrap" ? YGWrapWrap : YGWrapNoWrap);
      else if (k == "justifyContent") YGNodeStyleSetJustifyContent(cur, v == "center" ? YGJustifyCenter : v == "flex-end" ? YGJustifyFlexEnd : v == "space-between" ? YGJustifySpaceBetween : v == "space-around" ? YGJustifySpaceAround : v == "space-evenly" ? YGJustifySpaceEvenly : YGJustifyFlexStart);
      else if (k == "alignItems" || k == "alignSelf" || k == "alignContent") { YGAlign a = v == "center" ? YGAlignCenter : v == "flex-end" ? YGAlignFlexEnd : v == "flex-start" ? YGAlignFlexStart : v == "baseline" ? YGAlignBaseline : v == "auto" ? YGAlignAuto : v == "space-between" ? YGAlignSpaceBetween : YGAlignStretch;
        if (k == "alignItems") YGNodeStyleSetAlignItems(cur, a); else if (k == "alignSelf") YGNodeStyleSetAlignSelf(cur, a); else YGNodeStyleSetAlignContent(cur, a); }
      else { std::cerr << "unknown style " << k << " " << v << "\n"; return 3; }
    }
  }
  YGNodeRef root = nodes[order[0]];
  YGNodeCalculateLayout(root, W, H, YGDirectionLTR);
  for (int id : order) { float x = 0, y = 0; for (int i = id; i >= 0; i = parent[i]) { x += YGNodeLayoutGetLeft(nodes[i]); y += YGNodeLayoutGetTop(nodes[i]); }
    std::cout << id << " " << x << " " << y << " " << YGNodeLayoutGetWidth(nodes[id]) << " " << YGNodeLayoutGetHeight(nodes[id]) << "\n"; }
}
