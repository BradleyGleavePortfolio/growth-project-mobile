/**
 * HomeActivitySwitch (COACH-COMMUNITY-ACTIVITY-M; C6CHAT-S-V2 k01, c01 and c11): Home and Activity under the community's
 * name, on the masthead's forest track. The client Home's segment (CommunityHomeScreen.tsx) with a count: the leaf
 * pill slides 180 ms with a selection tick, and Reduce Motion moves it at once; the Activity count is a leaf badge
 * ("99+" from 99 up: the server caps its count at 99, FIX-CCAM-1 LO C3), drawn beside the word (on the selected pill it
 * reads as the number alone, as c11 draws it). A screen reader hears a tab list: "Home" and "Activity",
 * "Activity, {n} new" or, from 99 up, "Activity, 99 or more new". The pill is drawn from the first frame, so the
 * selected tab never shows without it.
 * CHALLENGE-DOOR: Challenges is the third while the community has one (`challenges`). Two tabs are equally wide; of three
 * none is cut, also on a small phone with large text (tabWidths, the client's own rule).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { lineWidth } from '../../ui/text/FitText';
import { tabWidths } from './CommunityTabs';
import { forestPop as fp, layout, motion } from '../../theme/tokens';

export type HomeTab = 'home' | 'activity' | 'challenges';
const TWO: HomeTab[] = ['home', 'activity'];
const THREE: HomeTab[] = [...TWO, 'challenges'];
const LABEL: Record<HomeTab, string> = { home: 'Home', activity: 'Activity', challenges: 'Challenges' };

export default function HomeActivitySwitch({ value, onChange, count, idPrefix, challenges = false }: {
  value: HomeTab; onChange: (t: HomeTab) => void; count: number | null; idPrefix: string; challenges?: boolean;
}): React.ReactElement {
  const reduce = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const [inner, setInner] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const tabs = challenges ? THREE : TWO;
  const n = count && count > 0 ? count : 0;
  const capped = n >= 99; // the server's count stops at 99, so 99 may be more
  const badge = n > 0 ? 6 + Math.max(24, 12 + lineWidth([[capped ? '99+' : String(n), s.badgeText]]) * Math.min(fontScale, 1.15)) : 0;
  const widths = challenges ? tabWidths(inner, tabs.map((t) => lineWidth([[LABEL[t], s.label]]) * Math.min(fontScale, 1.3) + (t === 'activity' ? badge : 0))) : tabs.map(() => inner / 2);
  const chosen = tabs.indexOf(value);
  const w = widths[chosen];
  const at = widths.slice(0, chosen).reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (reduce) x.setValue(at);
    else Animated.timing(x, { toValue: at, duration: 180, easing: Easing.bezier(...motion.easing.decel), useNativeDriver: true }).start();
  }, [at, reduce, x]);
  return (
    <View accessibilityRole="tablist" style={s.track} testID={`${idPrefix}-switch`} onLayout={(e) => setInner(e.nativeEvent.layout.width - 8)}>
      <Animated.View style={[s.pill, inner > 0 ? { width: w, transform: [{ translateX: x }] } : { width: '50%', left: value === 'home' ? 4 : '50%' }]}
        testID={`${idPrefix}-switch-pill`} />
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
          style={challenges && inner > 0 ? [s.seg, s.measured, { width: widths[i] }] : s.seg}
          testID={`${idPrefix}-tab-${t}`}
        >
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[s.label, { color: t === value ? fp.ink : fp.onDeepMuted }]}>
            {LABEL[t]}
          </Text>
          {t === 'activity' && n > 0 ? (
            <View style={s.badge} testID={`${idPrefix}-tab-activity-count`}>
              <Text style={s.badgeText} maxFontSizeMultiplier={1.15}>{capped ? '99+' : n}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', padding: 4, borderRadius: 12, backgroundColor: fp.forest },
  pill: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: 9, backgroundColor: fp.leaf },
  // Tight sides so "Activity" and "99+" fit whole in half of a 320 pt track at 130% text.
  seg: { flex: 1, minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4 },
  measured: { flex: 0, paddingHorizontal: 0 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19, flexShrink: 1 },
  badge: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: fp.leaf, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: fp.ink },
});
