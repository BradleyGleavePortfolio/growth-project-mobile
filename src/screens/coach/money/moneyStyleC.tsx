/**
 * COACH-MONEY-C-M: the green top of the three Money pages (K4V3 Style A over the coach's shared Masthead) and their first
 * load. MoneyTop stands first in a column with the page's 24 pt sides; Masthead owns the clock's room and the light clock.
 */
import React from "react";
import { StyleSheet, Text, useWindowDimensions, View, type DimensionValue } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "../../../theme/ThemeProvider";
import { layout, radius, withAlpha } from "../../../theme/tokens";
import { Masthead, mealStyles } from "../meals/mealUi";
import MoneyBack, { moneyBackHidden } from "./MoneyBack";

/** The size at which these serif words stand on one line of `room`, `max` at most: a sign is 0.28 of its size wide, any other letter 0.5. */
export function serifFit(words: string, room: number, max: number, textScale: number): number {
  const wide = [...words].reduce((sum, c) => sum + (/[.,\s]/.test(c) ? 0.28 : 0.5), 0);
  return Math.min(max, Math.floor((room - words.length * 0.6) / (wide * textScale)));
}

/** Over this text size a row puts its amount under the name: beside it one of the two would break inside a word. */
export const LARGE_TEXT = 1.35;

/** The largest text the title grows with: "Charges" and "$1,234.56" stand whole on a 320 pt phone. */
const TITLE_CAP = 1.9;

export function MoneyTop({ title, toHome, children }: { title?: string; toHome?: boolean; children?: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const hidden = moneyBackHidden(useNavigation());
  const longest = (title ?? "").split(" ").reduce((a, b) => (b.length > a.length ? b : a), "");
  const fontSize = serifFit(longest, width - 2 * layout.gutter, mealStyles.title.fontSize, Math.min(fontScale, TITLE_CAP));
  return (
    <Masthead
      trailing={hidden ? undefined : <MoneyBack onGreen toHome={toHome} />}
      title={title ? (
        <Text accessibilityRole="header" maxFontSizeMultiplier={TITLE_CAP}
          style={[mealStyles.title, styles.title, { color: sc.textOnAccent, fontSize, lineHeight: fontSize * 1.25 }]}>
          {title}
        </Text>
      ) : undefined}
    >
      {/* A pull or a bounce shows green above the top, never the sand. */}
      <View style={[styles.above, { backgroundColor: sc.surface.masthead }]} />
      {children}
    </Masthead>
  );
}

/** A still bar in the green (or on white): what it stands for has not been read yet. */
export function StillBar({ width, height, onWhite = false }: { width: DimensionValue; height: number; onWhite?: boolean }) {
  const { semanticColors: sc } = useTheme();
  return <View style={{ width, height, borderRadius: Math.min(height / 2, radius.button), backgroundColor: onWhite ? sc.data.trackLight : withAlpha(sc.textOnAccent, 0.16) }} />;
}

/** The first load (K4V3 A-18): nothing moves, and a screen reader hears one line. */
export function MoneyLoading({ title, toHome, label, testID, bars = PAGE_BARS }: {
  title?: string; toHome?: boolean; label: string; testID: string; bars?: [DimensionValue, number][] }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View ph-no-capture style={[styles.page, { backgroundColor: sc.bgPrimary }]} testID={testID}>
      <MoneyTop title={title} toHome={toHome}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={styles.bars}>
          {bars.map(([width, height]) => <StillBar key={height} width={width} height={height} />)}
        </View>
      </MoneyTop>
      {[130, 148, 62].map((height) => <View key={height} style={{ height, borderRadius: radius.card, backgroundColor: sc.data.trackLight }} />)}
    </View>
  );
}
const PAGE_BARS: [DimensionValue, number][] = [["40%", 14], ["70%", 54], ["90%", 16], ["100%", 92]];

const styles = StyleSheet.create({
  above: { position: "absolute", left: 0, right: 0, top: -1000, height: 1000 },
  title: { fontVariant: ["lining-nums"] },
  page: { flex: 1, overflow: "hidden", paddingHorizontal: layout.gutter, gap: 16 },
  bars: { gap: 14, marginTop: 4 },
});
