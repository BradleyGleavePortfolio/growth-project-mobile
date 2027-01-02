/**
 * THIRTY-DAYS: the coach's clients in their first 30 days, the furthest along first: what was done, logged and typed in. No verdict
 * and no color for good or bad. A client leaves the list 30 days after day 30.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { FirstDaysRow } from '../../../api/firstDaysApi';
import { FirstDaysTop, Quiet, usePull } from '../../../components/firstDays/FirstDaysParts';
import { kept, rowLines } from '../../../components/firstDays/firstDaysWords';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useBackToHome } from '../../../navigation/backToHome';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { QuietError } from '../../../ui/states/QuietStates';
import { initialsFor, nameOrNull } from '../../../utils/userName';
import { Loading } from '../meals/mealUi';
import { useFirstDaysList } from './coachFirstDays';

export default function CoachFirstDaysScreen(props: { navigation: unknown; route: { params?: object } }) {
  useBackToHome(props);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data: rows, isError, isFetching, refetch } = useFirstDaysList();
  const refresh = usePull(refetch);
  useRefreshOnOpen(() => void refetch());
  const n = rows?.length ?? 0;
  return (
    <Screen edges={['bottom']} contentStyle={s.content} refreshControl={refresh} testID="coach-first-days">
      <FirstDaysTop coach title="First 30 days" line={n ? `${n === 1 ? '1 client' : `${n} clients, the furthest along first`}` : null} onBack={() => navigation.goBack()} />
      {isError && !rows ? <QuietError message="This list did not load. Check the connection and try again." onRetry={() => void refetch()} retrying={isFetching} testID="coach-first-days-error" /> : null}
      {!rows && !isError ? <View style={s.part}><Loading label="Loading the first 30 days" /></View> : null}
      {rows && !n ? <View style={s.part}><Quiet>Nobody is in the first 30 days now. You switch them on in a package, in Money.</Quiet></View> : null}
      <Group title="30 days done" rows={rows?.filter((r) => r.done)} />
      <Group title="On their way" rows={rows?.filter((r) => !r.done)} />
    </Screen>
  );
}

function Group({ title, rows }: { title: string; rows: FirstDaysRow[] | undefined }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const sc = useTheme().semanticColors;
  const ink = { color: sc.textPrimary };
  const { width, fontScale } = useWindowDimensions();
  const tight = width / fontScale < 320; // the lines go under the name, over the whole width
  if (!rows?.length) return null;
  return (
    <View style={s.part}>
      <Text accessibilityRole="header" style={[typography.eyebrow, { color: colors.graphite }]}>{title}</Text>
      {rows.map((row, i) => {
        const name = nameOrNull(row.client.name) ?? 'A client';
        const lines = rowLines(row);
        const told = lines.map((l) => <Text key={l} style={[typography.bodySmall, ink]}>{kept(l)}</Text>);
        return (
          <Pressable key={row.client.id} onPress={() => { void HapticService.selection(); navigation.navigate('FirstDaysClient', { clientId: row.client.id, clientName: name }); }}
            accessibilityRole="button" accessibilityLabel={[name, `day ${row.day}`, ...lines].join(', ')} testID={`first-days-row-${row.client.id}`}
            style={({ pressed }) => [s.row, tight && s.wraps, i > 0 && [s.line, { borderTopColor: sc.border }], pressed && s.pressed]}>
            <View style={[s.round, { backgroundColor: sc.surface.masthead }]}><Text style={[typography.bodyMd, { color: sc.data.leaf }]} maxFontSizeMultiplier={1.3}>{initialsFor(row.client) || '·'}</Text></View>
            <View style={s.words}>
              <Text style={[typography.bodyMd, s.name, ink]}>{name}</Text>
              {tight ? null : told}
            </View>
            <Text style={[typography.h3, s.day, ink]} maxFontSizeMultiplier={1.4}>{`Day ${row.day}`}</Text>
            <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />
            {tight ? <View style={s.under}>{told}</View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  part: { paddingTop: layout.gutter },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14, minHeight: layout.rowMinHeight },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
  round: { width: 44, height: 44, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: 1 },
  wraps: { flexWrap: 'wrap' },
  under: { width: '100%', gap: 1 },
  name: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  day: { fontVariant: ['lining-nums'] },
});
