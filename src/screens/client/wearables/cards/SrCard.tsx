/**
 * SrCard — shared chrome for every Sleep & Recovery card: a surface
 * with a title row, wrapped in `CalmSlowReveal` so it performs the 600ms
 * ease-out reveal on first mount (UX gate §5.4). Keeps the individual cards
 * focused on their content instead of repeating layout + animation wiring.
 *
 * HEALTH-C-M: the client's Recovery tab wears Style C (white cards, Inter words in ink and graphite), asked for with
 * `SrStyleC` around the cards. SLEEP-TONES-A: the coach's client file mounts the same cards and wears it too.
 */

import React, { createContext, useContext, useMemo } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import type { IoniconName } from '../../../../types/common';
import { CalmSlowReveal } from '../components/CalmSlowReveal';
import { colors as brand, lightTokens, radius, typography } from '../../../../theme/tokens';

/** True inside the Recovery tab, the client's and the coach's. */
const StyleC = createContext(false);
export const SrStyleC = ({ children }: { children: React.ReactNode }) => <StyleC.Provider value>{children}</StyleC.Provider>;

/** The Style C words of these cards, or null where they keep their own. */
export const useSrStyleC = () => {
  const { fontScale } = useWindowDimensions();
  // The longest word of a small label needs about 70 pt: with large text on a narrow phone the two numbers of a card
  // stand one under the other, so no word breaks between two letters.
  return useContext(StyleC) ? { ...srC, stat: { minWidth: 70 * fontScale } } : null;
};
const figure = { ...typography.h2, letterSpacing: 0, color: brand.ink, fontVariant: ['lining-nums' as const, 'tabular-nums' as const] };
const small = { ...typography.bodySmall, color: brand.graphite };
const srC = StyleSheet.create({
  card: { backgroundColor: lightTokens.bgSurface, borderColor: lightTokens.border, borderRadius: radius.card },
  title: { ...typography.bodyMd, lineHeight: 22, color: brand.ink, letterSpacing: 0, flexShrink: 1 },
  titleLeft: { flexShrink: 1 },
  copy: { ...typography.bodySmall, color: brand.graphite },
  headline: { ...typography.body, lineHeight: 24, color: brand.ink },
  figure,
  unit: small,
  label: { ...small, lineHeight: 20 },
  legend: { ...small, color: brand.ink },
  note: small,
  stats: { flexWrap: 'wrap' },
  empty: { backgroundColor: lightTokens.data.trackLight },
});

export interface SrCardProps {
  title: string;
  icon: IoniconName;
  colors: ThemeColors;
  /** Stagger the reveal so a column cascades gently. */
  revealDelay?: number;
  /** Optional trailing element in the title row (e.g. a value chip). */
  trailing?: React.ReactNode;
  children: React.ReactNode;
  testID?: string;
}

export function SrCard({
  title,
  icon,
  colors,
  revealDelay = 0,
  trailing,
  children,
  testID,
}: SrCardProps) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const c = useSrStyleC();
  return (
    <CalmSlowReveal delay={revealDelay} style={styles.reveal} testID={testID ? `${testID}-reveal` : undefined}>
      <View style={[styles.card, c?.card]} testID={testID}>
        <View style={styles.titleRow}>
          <View style={[styles.titleLeft, c?.titleLeft]}>
            <Ionicons name={icon} size={c ? 20 : 16} color={c ? brand.forest : colors.textSecondary} />
            <Text style={[styles.title, c?.title]}>{title}</Text>
          </View>
          {trailing}
        </View>
        {children}
      </View>
    </CalmSlowReveal>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    reveal: { width: '100%' },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontSize: 13, fontWeight: '600', color: colors.textSecondary, letterSpacing: 0.4 },
  });
}

export default SrCard;
