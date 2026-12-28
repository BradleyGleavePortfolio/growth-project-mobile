/**
 * CommunityTabs (CLIENT-COMMUNITY-HOME-M; goal picture client_1_home and client_2_activity; owner 10-17: "Home, Activity,
 * then Challenges as a third tab"): the client's two or three tabs under the community's name, on the masthead's forest
 * track. Built like the coach's HomeActivitySwitch, whose pill, "99+" and spoken "Activity, 3 new" it keeps: the leaf pill
 * slides 180 ms with a selection tick, at once with Reduce Motion, and stands there from the first frame.
 *
 * The tabs are equally wide while every word fits. At 360 wide with large text they are not: then the room that is left
 * after the words is shared out evenly, so none is cut (tabWidths, from the letters' own widths, as FitText reads them).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { HapticService } from '../../ui/haptics/haptics.service';
import { lineWidth } from '../../ui/text/FitText';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { forestPop as fp, layout, motion } from '../../theme/tokens';

export type CommunityTab = 'home' | 'activity' | 'challenges';
const LABEL: Record<CommunityTab, string> = { home: 'Home', activity: 'Activity', challenges: 'Challenges' };
/** The masthead's sides, the track's inner space, the gap before the number, the badge's sides and the least room around words. */
const SIDE = 20, INNER = 4, GAP = 6, BADGE_SIDE = 6, AIR = 6;
/** How far the words and the badge's number grow with the phone's text size. */
const WORDS_MAX = 1.3, BADGE_MAX = 1.15;

/** Equal widths while each tab's words have their air; else each its words and an even share of what is left. */
export function tabWidths(inner: number, words: readonly number[]): number[] {
  const even = inner / words.length;
  if (words.every((w) => w + 2 * AIR <= even)) return words.map(() => even);
  const spare = (inner - words.reduce((a, b) => a + b, 0)) / words.length;
  return words.map((w) => w + spare);
}

export default function CommunityTabs({ tabs, value, onChange, count }: {
  tabs: readonly CommunityTab[]; value: CommunityTab; onChange: (t: CommunityTab) => void; count: number | null;
}): React.ReactElement {
  const reduce = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const n = count && count > 0 ? count : 0;
  const capped = n >= 99; // the server's count stops at 99, so 99 may be more
  const number = capped ? '99+' : String(n);
  const badge = n > 0 ? GAP + Math.max(24, 2 * BADGE_SIDE + lineWidth([[number, s.badgeText]]) * Math.min(fontScale, BADGE_MAX)) : 0;
  const widths = tabWidths(width - 2 * (SIDE + INNER), tabs.map((t) => lineWidth([[LABEL[t], s.label]]) * Math.min(fontScale, WORDS_MAX) + (t === 'activity' ? badge : 0)));
  const chosen = Math.max(0, tabs.indexOf(value));
  const at = widths.slice(0, chosen).reduce((a, b) => a + b, 0);
  const x = useRef(new Animated.Value(at)).current;
  const from = useRef(chosen);
  useEffect(() => {
    // Only a change of tab slides; a tab that joins, or a longer number, moves the pill with its words.
    const slide = !reduce && from.current !== chosen;
    from.current = chosen;
    if (slide) Animated.timing(x, { toValue: at, duration: 180, easing: Easing.bezier(...motion.easing.decel), useNativeDriver: true }).start();
    else x.setValue(at);
  }, [at, chosen, reduce, x]);
  return (
    <View accessibilityRole="tablist" style={s.track} testID="community-home-tabs">
      <Animated.View style={[s.pill, { width: widths[chosen], transform: [{ translateX: x }] }]} testID="community-home-tabs-pill" />
      {tabs.map((t, i) => (
        <Pressable
          key={t}
          accessibilityRole="tab"
          accessibilityState={{ selected: t === value }}
          accessibilityLabel={t === 'activity' && n > 0 ? (capped ? 'Activity, 99 or more new' : `Activity, ${n} new`) : LABEL[t]}
          onPress={() => {
            if (t === value) return;
            void HapticService.selection();
            onChange(t);
          }}
          style={[s.tab, { width: widths[i] }]}
          testID={`community-home-tab-${t}`}
        >
          <Text numberOfLines={1} maxFontSizeMultiplier={WORDS_MAX} style={[s.label, { color: t === value ? fp.ink : fp.onDeepMuted }]}>{LABEL[t]}</Text>
          {t === 'activity' && n > 0 ? (
            <View style={s.badge} testID="community-home-tab-activity-count">
              <Text style={s.badgeText} maxFontSizeMultiplier={BADGE_MAX}>{number}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', padding: INNER, borderRadius: 12, backgroundColor: fp.forest },
  pill: { position: 'absolute', top: INNER, bottom: INNER, left: INNER, borderRadius: 9, backgroundColor: fp.leaf },
  tab: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: GAP },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19 },
  badge: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: BADGE_SIDE, backgroundColor: fp.leaf, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: fp.ink },
});
