/**
 * COACH-SETTINGS-C-M: the green top of coach Settings: the title, then who is signed in, as the You page draws it. With
 * no saved name its line and the round are left out; the address never takes their place (NAME-FALLBACK-M).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { StyleCMastText } from '../../../ui/layout/StyleCPage';
import { StyleCYouMasthead, useRowRoom } from '../../../ui/layout/StyleCYouPage';
import { OwnMark, OwnPictureWords } from '../../../components/profile/OwnPicture';
import { fullNameFor, initialsFor, type NamedPerson } from '../../../utils/userName';

export function CoachMasthead({ user }: { user: (NamedPerson & { id?: string }) | null }) {
  const sc = useTheme().semanticColors;
  const room = useRowRoom();
  const [name, initials, email] = [fullNameFor(user), initialsFor(user), user?.email];
  return (
    <StyleCYouMasthead title="Settings">
      <View testID="settings-header" style={s.who}>
        <OwnMark id={user?.id} name={name ?? ''} tile={[s.round, { backgroundColor: sc.surface.forestBand }]}>
          {initials ? (
            <View style={[s.round, { backgroundColor: sc.surface.forestBand }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text maxFontSizeMultiplier={1.3} style={[typography.h3, { color: sc.textOnAccent }]}>{initials}</Text>
            </View>
          ) : null}
        </OwnMark>
        <View style={s.words} accessible accessibilityLabel={['Coach', name, email].filter(Boolean).join(', ')}>
          <StyleCMastText kind="eyebrow" style={s.label}>Coach</StyleCMastText>
          {name ? <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={[typography.h2, { color: sc.textOnAccent }]}>{name}</Text> : null}
          {email ? <StyleCMastText kind="muted" style={s.address}>{room.address(email, 7.5)}</StyleCMastText> : null}
        </View>
      </View>
      <OwnPictureWords who="coach" />
    </StyleCYouMasthead>
  );
}

const s = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', marginTop: 20, gap: 16 },
  round: { width: 56, height: 56, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0 },
  label: { marginTop: 0, marginBottom: 4 },
  address: { marginTop: 2 },
});
