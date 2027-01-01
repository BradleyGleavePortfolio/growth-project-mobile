/** SEVERAL-GIVE-M: the picked as a plain list: before a meal plan is given, and with what became of each after a press. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { mealStyles as ms } from '../meals/mealUi';
import { useQuietInk } from './several';

export const PeopleCard = ({ children }: { children: React.ReactNode }) => {
  const { semanticColors: sc } = useTheme();
  // ph-no-capture: a touch here never carries a client's name into the app's statistics.
  return <View ph-no-capture style={[ms.card, s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>{children}</View>;
};

/** `heavy`: a weightier line right under the name. `spoken`: the row as one sentence. `end`: a mark, or a button of its own. */
export function PersonRow({ id, name, heavy, line, spoken, first, end }: { id: string; name: string; heavy?: React.ReactNode; line?: string; spoken: string; first: boolean; end?: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  // Without the email that tells two of one name apart.
  const initials = name.replace(/ \(.*\)$/, '').split(/\s+/).filter(Boolean).map((w) => w[0]);
  return (
    <View style={[s.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }]} testID={`person-${id}`}>
      <View accessible accessibilityLabel={spoken} style={s.who}>
        <MonogramBadge personId={id} name={name} tile={[s.disc, { borderColor: sc.surface.sageLine }]}>
          <View style={[s.disc, { borderColor: sc.surface.sageLine }]}>
            <Text style={[s.initials, { color: sc.accentText }]} maxFontSizeMultiplier={1.3}>{[initials[0], initials.length > 1 ? initials[initials.length - 1] : ''].join('').toUpperCase()}</Text>
          </View>
        </MonogramBadge>
        <View style={ms.fill}>
          <Text style={[s.name, { color: sc.textPrimary }]}>{name}</Text>
          {heavy}
          {line ? <Text style={[typography.bodySmall, { color: quiet }]}>{line}</Text> : null}
        </View>
      </View>
      {end}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 0, gap: 0, overflow: 'hidden' },
  // Where the words would get less than their 190 the button at the end takes a line of its own. A part that may shrink never
  // makes a phone's row wrap (a browser's does).
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 9 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1, flexShrink: 0, flexBasis: 190 },
  disc: { width: 38, height: 38, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  name: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontSize: 16 },
});
