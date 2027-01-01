/**
 * PROFILE-PICTURE-M: a person's own round mark as the door to their picture, in the green top of Profile, Edit profile and
 * the coach's Settings: OwnMark, under it OwnPictureWords (Add a picture, or Change and Remove, who sees it, and what went
 * wrong), and for a client OwnPictureSwitch, a white card. While the server knows no pictures, or this account's own was
 * not read yet, OwnMark draws the initials as they were and the other two draw nothing.
 */
import React from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addOwnPicture, removeOwnPicture, showOwnPicture, useOwnPicture } from '../../services/ownPicture';
import { usePicturesOpen } from '../../services/profilePictures';
import { crisisWords } from '../../lib/crisisDial';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, typography, withAlpha } from '../../theme/tokens';
import { StyleCMastText } from '../../ui/layout/StyleCPage';
import { StyleCGroup, StyleCSwitchRow } from '../../ui/layout/StyleCYouPage';
import { HapticService } from '../../ui/haptics/haptics.service';
import MonogramBadge from '../community/coach/MonogramBadge';

export const OWN_PICTURE_COPY = {
  add: 'Add a picture',
  change: 'Change',
  changeSpoken: 'Change your picture',
  remove: 'Remove',
  removeSpoken: 'Remove your picture',
  checking: 'Checking your picture',
  removing: 'Removing your picture',
  askRemove: 'Remove your picture?',
  askRemoveBody: 'Your initials take its place.',
  show: 'Show it in the community',
  seenByCoach: 'Only your coaches see it.',
  seenByAll: 'Your coaches and your community see it.',
  seenOfCoach: 'Your clients see it, and so does anyone who opens your invite link.',
};

type Who = 'client' | 'coach';
const useOwn = () => {
  const open = usePicturesOpen();
  const now = useOwnPicture(open);
  return { ...now, ready: open && !!now.own };
};
/** For a page that had no mark before: it gets one with the pictures. */
export const useOwnPictureReady = (): boolean => useOwn().ready;
const tap = (run: () => Promise<void>) => () => { void HapticService.selection(); void run(); };

/** The mark. `children`: the initials as the page draws them, null without a name; `tile` is their style. */
export function OwnMark({ id, name, tile, children }: { id?: string | null; name: string; tile: StyleProp<ViewStyle>; children: React.ReactNode }): React.ReactElement | null {
  const sc = useTheme().semanticColors;
  const { ready, own, busy, coming } = useOwn();
  if (!ready) return children ? <MonogramBadge personId={id} name={name} tile={tile}>{children}</MonogramBadge> : null;
  const face = coming
    ? <Image source={{ uri: coming }} style={tile as StyleProp<ImageStyle>} accessibilityIgnoresInvertColors />
    : (
      <MonogramBadge personId={id} name={name} tile={tile}>
        {children ?? <View style={tile}><Ionicons name="person-outline" size={26} color={sc.textOnAccent} /></View>}
      </MonogramBadge>
    );
  const { width, height } = StyleSheet.flatten(tile); // over the mark alone, not its margin
  const off = !!busy || !own?.can_add;
  return (
    <Pressable
      onPress={tap(addOwnPicture)} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: off, busy: busy === 'checking' }}
      accessibilityLabel={own?.picture ? OWN_PICTURE_COPY.changeSpoken : OWN_PICTURE_COPY.add} testID="own-picture-mark"
      style={({ pressed }) => [s.mark, pressed && s.pressed]}
    >
      {face}
      {busy === 'checking' || busy === 'removing' ? (
        <View style={[s.over, { width, height }]} pointerEvents="none">
          <View style={[s.disc, { backgroundColor: withAlpha(sc.surface.masthead, 0.8) }]}><ActivityIndicator size="small" color={sc.textOnAccent} /></View>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Under the mark, on the green. */
export function OwnPictureWords({ who }: { who: Who }): React.ReactElement | null {
  const sc = useTheme().semanticColors;
  const { ready, own, busy, trouble } = useOwn();
  if (!ready || !own) return null;
  const act = (label: string, spoken: string, run: () => void, testID: string) => (
    <Pressable onPress={run} accessibilityRole="button" accessibilityLabel={spoken} testID={testID} style={({ pressed }) => [s.act, pressed && s.pressed]}>
      <Text maxFontSizeMultiplier={1.6} style={[s.actText, { color: sc.textOnAccent }]}>{label}</Text>
    </Pressable>
  );
  const remove = () => {
    void HapticService.selection();
    Alert.alert(OWN_PICTURE_COPY.askRemove, OWN_PICTURE_COPY.askRemoveBody, [
      { text: 'Cancel', style: 'cancel' },
      { text: OWN_PICTURE_COPY.remove, style: 'destructive', onPress: () => { void removeOwnPicture(); } },
    ]);
  };
  const seen = who === 'coach' ? OWN_PICTURE_COPY.seenOfCoach : own.show_in_community ? OWN_PICTURE_COPY.seenByAll : OWN_PICTURE_COPY.seenByCoach;
  return (
    <View style={s.words}>
      {busy === 'checking' || busy === 'removing' ? (
        <View style={s.acts} accessible accessibilityLiveRegion="polite">
          <StyleCMastText style={s.wait}>{busy === 'checking' ? OWN_PICTURE_COPY.checking : OWN_PICTURE_COPY.removing}</StyleCMastText>
        </View>
      ) : (
        <View style={s.acts}>
          {own.picture ? (
            <>
              {own.can_add ? act(OWN_PICTURE_COPY.change, OWN_PICTURE_COPY.changeSpoken, tap(addOwnPicture), 'own-picture-change') : null}
              {act(OWN_PICTURE_COPY.remove, OWN_PICTURE_COPY.removeSpoken, remove, 'own-picture-remove')}
            </>
          ) : own.can_add ? act(OWN_PICTURE_COPY.add, OWN_PICTURE_COPY.add, tap(addOwnPicture), 'own-picture-add') : null}
        </View>
      )}
      {trouble && !busy ? (
        <View style={[s.trouble, { backgroundColor: sc.surface.forestBand, borderLeftColor: sc.surface.forestBandLine }]}>
          <Text testID="own-picture-trouble" accessibilityLiveRegion="polite" style={[typography.bodySmall, s.troubleText, { color: sc.textOnAccent }]} {...crisisWords(trouble)} />
        </View>
      ) : null}
      <StyleCMastText kind="muted">{seen}</StyleCMastText>
    </View>
  );
}

/** A client with a picture chooses whether other members of a community see it. */
export function OwnPictureSwitch(): React.ReactElement | null {
  const { ready, own } = useOwn();
  if (!ready || !own?.picture) return null;
  return (
    <StyleCGroup testID="own-picture-switch" style={s.card}>
      <StyleCSwitchRow label={OWN_PICTURE_COPY.show} on={own.show_in_community} onChange={(on) => { void HapticService.selection(); void showOwnPicture(on); }} />
    </StyleCGroup>
  );
}

const s = StyleSheet.create({
  pressed: { opacity: 0.7 },
  mark: { alignSelf: 'flex-start' },
  over: { position: 'absolute', top: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  words: { marginTop: 4 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 24, minHeight: layout.touchMin },
  act: { minHeight: layout.touchMin, justifyContent: 'center' },
  actText: { ...typography.bodyMd, textDecorationLine: 'underline' },
  wait: { marginTop: 0 },
  trouble: { borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
  troubleText: { lineHeight: 20 },
  card: { marginBottom: 12 },
});
