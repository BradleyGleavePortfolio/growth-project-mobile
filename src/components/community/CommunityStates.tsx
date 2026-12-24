/**
 * The wait and "did not load" of the client's community pages (Style C; C6CHAT-S-V2 S2_s01 and S2_s03), as Community home
 * draws them, and one rule for "nothing yet". Nothing moves while a page waits.
 */
import React, { useCallback, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/useTheme';
import { colors, layout, radius, spacing, typography } from '../../theme/tokens';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';

const ROWS = [['60%', '84%'], ['48%', '72%'], ['66%', '58%']] as const;

/** Three still rows on a white card. With a label they are one element that says it; without one a reader passes them by. */
export function CommunityWait({ label, words, testID }: { label?: string; words?: string; testID?: string }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const still = { backgroundColor: sc.surface.sage };
  return (
    <View style={[s.card, { backgroundColor: sc.bgSurface, borderColor: sc.surface.sageLine }]} accessibilityState={{ busy: true }} testID={testID}>
      <View style={s.rows} {...(label ? { accessible: true, accessibilityRole: 'progressbar' as const, accessibilityLabel: label }
        : { importantForAccessibility: 'no-hide-descendants' as const, accessibilityElementsHidden: true })}>
        {ROWS.map(([name, line]) => (
          <View key={name} style={s.row}>
            <View style={[s.tile, still]} />
            <View style={s.bars}><View style={[s.name, { width: name }, still]} /><View style={[s.line, { width: line }, still]} /></View>
          </View>
        ))}
      </View>
      {words ? <Text style={s.words}>{words}</Text> : null}
    </View>
  );
}

/** What did not load, and Try again. `busy`: the read is running, so the button is off. */
export function CommunityDidNotLoad({ title, words, onRetry, retryLabel, busy = false, testID, retryTestID }: {
  title?: string; words: string; onRetry: () => void; retryLabel?: string; busy?: boolean; testID?: string; retryTestID?: string;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={s.failed} testID={testID}>
      <View style={[s.sign, { backgroundColor: sc.surface.sage }]}><Ionicons name="cloud-offline-outline" size={30} color={sc.accent} /></View>
      {title ? <Text accessibilityRole="header" style={[typography.h2, s.centre, { color: sc.textPrimary }]}>{title}</Text> : null}
      <Text style={[typography.body, s.centre, { color: sc.textPrimary }]}>{words}</Text>
      <PrimaryButton label="Try again" accessibilityLabel={retryLabel} disabled={busy} onPress={onRetry} testID={retryTestID} />
    </View>
  );
}

/**
 * An empty answer goes stale under a tab: each time the page comes back to the front it is read again, once. True while an
 * empty list is being read: the page then waits, and does not say "none yet". A list with rows is left alone.
 */
export function useReadAgainWhenEmpty(read: { isFetching?: boolean; refetch: () => unknown }, empty: boolean): boolean {
  const now = useRef({ read, empty });
  now.current = { read, empty };
  const seen = useRef(false);
  // The callback never changes: a new one would run at once and read an empty list in a circle.
  useFocusEffect(useCallback(() => {
    if (seen.current && now.current.empty && !now.current.read.isFetching) void now.current.read.refetch();
    seen.current = true;
  }, []));
  return empty && !!read.isFetching;
}

const s = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg, gap: spacing.lg },
  rows: { gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: 44, height: 44, borderRadius: radius.input },
  bars: { flex: 1, gap: spacing.sm },
  name: { height: 14, borderRadius: radius.control },
  line: { height: 12, borderRadius: radius.control },
  words: { ...typography.bodySmall, color: colors.graphite },
  failed: { alignItems: 'center', paddingHorizontal: layout.gutter, paddingTop: 64, gap: spacing.lg },
  sign: { width: 64, height: 64, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  centre: { textAlign: 'center' },
});
