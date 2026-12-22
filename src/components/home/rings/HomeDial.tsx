/** HomeDial — one Home dial (UI-1) on Home's forest masthead (HOME-C-M; C7 Style B B_home1): a 92 pt ring (radius 40,
 *  stroke 7, quiet cream track, cream fill with round caps from 12 o'clock), the serif number and unit inside, the label
 *  and one line under it; one button to its screen. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography, withAlpha } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { clamp01, type DialView } from './homeRings';

export const DIAL_SIZE = 92;
const R = 40;
const STROKE = 7;
const C = 2 * Math.PI * R;
/** The empty track: cream at 0.42 is 3:1 or more on either forest (surface.masthead, surface.forestBand), and the full ring 3:1 on it. */
export const TRACK_ALPHA = 0.42;
/** The words under the number, as StyleCMastText's summary line. */
export const WORDS_ALPHA = 0.86;
/** The ring is a fixed 92 pt, so the number and unit inside it grow to 115% at most: at 130% text they
 *  would run into the ring. The label and the line under the dial grow with the phone's text size. */
export const RING_TEXT_MAX = 1.15;

export interface HomeDialProps {
  label: string;
  view: DialView;
  onPress: () => void;
  accessibilityLabel: string;
  testID: string;
  /** The centre is a prompt ("Connect"), not a number. */
  prompt?: boolean;
}

export default function HomeDial({ label, view, onPress, accessibilityLabel, testID, prompt }: HomeDialProps) {
  const { semanticColors: sc } = useTheme();
  const words = { color: withAlpha(sc.textOnAccent, WORDS_ALPHA) };
  const fill = clamp01(view.progress) * C;
  return (
    <Pressable
      testID={testID}
      onPress={() => { void HapticService.selection(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.dial, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={styles.ring}>
        <Svg width={DIAL_SIZE} height={DIAL_SIZE} viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}>
          <Circle testID={`${testID}-track`} cx={46} cy={46} r={R} fill="none" stroke={withAlpha(sc.textOnAccent, TRACK_ALPHA)} strokeWidth={STROKE} />
          {fill > 0 ? (
            <Circle
              testID={`${testID}-fill`}
              cx={46} cy={46} r={R} fill="none" stroke={sc.textOnAccent} strokeWidth={STROKE}
              strokeLinecap="round" strokeDasharray={`${fill} ${C}`} transform="rotate(-90 46 46)"
            />
          ) : null}
        </Svg>
        <View style={styles.centre} pointerEvents="none">
          <Text style={[prompt ? styles.prompt : styles.number, { color: sc.textOnAccent }]}
            numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={RING_TEXT_MAX}>{view.value}</Text>
          {view.unit ? (
            <Text style={[styles.unit, words]}
              numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={RING_TEXT_MAX}>{view.unit}</Text>
          ) : null}
        </View>
      </View>
      <Text style={[styles.label, words]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{label}</Text>
      <Text style={[styles.sub, words]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.6}>{view.sub || ' '}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A third of the row each, so "7 h 20 m asleep" fits on one line at 360 pt; larger text wraps, never clips.
  dial: { width: '33%', alignItems: 'center', minHeight: 44 },
  ring: { width: DIAL_SIZE, height: DIAL_SIZE },
  centre: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  number: { ...typography.h2, fontSize: 25, lineHeight: 32, letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  prompt: { ...typography.bodyMd, fontSize: 14, lineHeight: 20 },
  unit: { ...typography.eyebrow, letterSpacing: 0, textTransform: 'none' },
  label: { ...typography.eyebrow, marginTop: 10 },
  sub: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, marginTop: 4, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
