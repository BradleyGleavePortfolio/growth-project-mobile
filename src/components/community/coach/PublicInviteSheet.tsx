/**
 * PublicInviteSheet (COACH-PUBLIC-SPACE-M; C6CHAT-S-V2 p1): a public space's invite link, for its coach, over the
 * page that asks for it. It opens after Create public space, from a public space's Public tag on the Home and from
 * Invite link in that space's settings.
 *
 * "Invite to {space}", "Anyone with this link can see the space and join.", the link as the public site's /s/<token>
 * (shown without its scheme; Copy and Share hand over the whole link and nothing else), "{n} people joined from this
 * link." (the server's count for the live link), Copy link (says "Copied" in place, success haptic), Share link, and
 * Reset link with "The old link stops working." (asks once, warning haptic; the server's new link replaces the old one
 * on screen; a failure says why and keeps the old one). The link is read on each open (POST .../invite-link returns
 * the live one), is never written to the phone's disk (meta persist false) and leaves memory when the sheet closes
 * (gcTime 0). Until it is in, nothing can be copied, shared or reset; a failed read says so with Try again.
 * The scrim, Android Back and the VoiceOver escape close it (p1 draws no Close). Reads no top inset (bottom only).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import HapticPressable from '../../HapticPressable';
import { SpaceGlyph } from './SpaceFormParts';
import { QuietError, loadFailureMessage } from '../../../ui/states/QuietStates';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { describeCommunityFailure } from '../../../api/communityErrors';
import { CommunityApiError } from '../../../api/apiCall';
import { coachInviteLinksApi, publicSpaceUrl, shownLink, type PublicInvite } from '../../../api/coachInviteLinksApi';
import { colors, forestPop as fp, layout, neutral, radius, withAlpha } from '../../../theme/tokens';

const inviteKey = (cohortId: string) => ['coachCommunity', 'publicInvite', cohortId] as const;
const COPIED_MS = 2000;
/** A read that got no answer says "Check your connection" (loadFailureMessage reads the transport error, as SpaceInfoSheet). */
const asLoadError = (err: unknown) => (err instanceof CommunityApiError && err.kind === 'network' ? { isAxiosError: true } : err);
const joinedLine = (n: number) => (n === 1 ? '1 person joined from this link.' : `${n} people joined from this link.`);

export interface PublicInviteSheetProps {
  cohortId: string;
  name: string;
  onClose: () => void;
}

export default function PublicInviteSheet({ cohortId, name, onClose }: PublicInviteSheetProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const link = useQuery({
    queryKey: inviteKey(cohortId),
    queryFn: () => coachInviteLinksApi.inviteLink(cohortId),
    staleTime: 0,
    gcTime: 0,
    meta: { persist: false },
  });
  const reset = useMutation({
    mutationFn: () => coachInviteLinksApi.resetInviteLink(cohortId),
    // A read of the link still in flight could land after the new one and put the dead link back: stop it first.
    onMutate: () => qc.cancelQueries({ queryKey: inviteKey(cohortId), exact: true }),
    onError: (err: unknown) => {
      const f = describeCommunityFailure(err, 'moderate');
      Alert.alert(f.title, f.message);
    },
  });
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current); }, []);

  const invite = link.data;
  const url = invite ? publicSpaceUrl(invite.token) : null;
  const off = !url || reset.isPending;

  const copy = async () => {
    if (off) return;
    try {
      await Clipboard.setStringAsync(url);
      void HapticService.success();
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      void HapticService.error();
    }
  };
  const share = () => {
    if (off) return;
    Share.share({ message: url }).catch(() => undefined);
  };
  // The new link goes only into the sheet's own entry (persist false, gcTime 0), from this call's own onSuccess, which
  // does not run once the sheet has closed. A reply that lands later writes nothing: a new entry would carry neither.
  const showNewLink = (next: PublicInvite) => {
    if (qc.getQueryCache().find({ queryKey: inviteKey(cohortId), exact: true })) qc.setQueryData(inviteKey(cohortId), next);
  };
  const askReset = () => {
    if (off) return;
    void HapticService.warning();
    Alert.alert('Reset link', 'The old link stops working.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset link', style: 'destructive', onPress: () => { setCopied(false); reset.mutate(undefined, { onSuccess: showNewLink }); } },
    ]);
  };

  return (
    <Modal transparent visible animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" testID="public-invite-scrim" />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]} accessibilityViewIsModal onAccessibilityEscape={onClose} testID="public-invite-sheet">
          <View style={s.grab} />
          <Text style={s.title} accessibilityRole="header">{`Invite to ${name}`}</Text>
          <Text style={s.sub}>Anyone with this link can see the space and join.</Text>
          {invite && url ? (
            <>
              <View style={s.link} testID="public-invite-box">
                <SpaceGlyph name="link" size={20} color={fp.forest} />
                <Text style={s.linkText} selectable testID="public-invite-link">{shownLink(url)}</Text>
              </View>
              <Text style={s.count} testID="public-invite-count">{joinedLine(invite.joined_count)}</Text>
            </>
          ) : link.isError ? (
            <QuietError message={loadFailureMessage(asLoadError(link.error), 'The link')} onRetry={() => void link.refetch()} retrying={link.isFetching}
              layout="inline" testID="public-invite-error" />
          ) : (
            <View accessible accessibilityLabel="Loading your invite link" accessibilityState={{ busy: true }} style={[s.link, s.skeleton]} testID="public-invite-loading">
              <View style={s.skBar} />
            </View>
          )}
          <HapticPressable intent="light" onPress={() => void copy()} disabled={off} accessibilityRole="button"
            accessibilityLabel={copied ? 'Copied' : 'Copy link'} accessibilityState={{ disabled: off }}
            style={[s.button, s.filled, off && s.off]} testID="public-invite-copy">
            <SpaceGlyph name={copied ? 'check' : 'copy'} size={20} color={fp.onDeep} />
            <Text style={[s.buttonText, { color: fp.onDeep }]}>{copied ? 'Copied' : 'Copy link'}</Text>
          </HapticPressable>
          <HapticPressable intent="light" onPress={share} disabled={off} accessibilityRole="button" accessibilityLabel="Share link"
            accessibilityState={{ disabled: off }} style={[s.button, s.outlined, off && s.off]} testID="public-invite-share">
            <SpaceGlyph name="share" size={20} color={fp.forest} />
            <Text style={[s.buttonText, { color: fp.forest }]}>Share link</Text>
          </HapticPressable>
          <View style={s.rule} />
          <HapticPressable intent="light" onPress={askReset} disabled={off} accessibilityRole="button"
            accessibilityLabel="Reset link, The old link stops working." accessibilityState={{ disabled: off }}
            style={[s.reset, off && s.off]} testID="public-invite-reset">
            <SpaceGlyph name="refresh" size={20} color={fp.error} />
            <Text style={s.resetText}>Reset link</Text>
            <Text style={s.resetLine}>The old link stops working.</Text>
          </HapticPressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 16, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', backgroundColor: fp.sageLine, marginBottom: 10 },
  // p1: the words stand 20 from the side, the link and the buttons 16.
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 22, color: fp.ink, paddingTop: 4, paddingHorizontal: 4, paddingBottom: 2 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 17, color: fp.n700, paddingHorizontal: 4, paddingBottom: 7 },
  link: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.button, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  // The whole link, wrapped wherever it must (the phone breaks a long word itself; the web preview needs telling).
  linkText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14.5, lineHeight: 21, color: fp.ink, ...(Platform.OS === 'web' ? ({ wordBreak: 'break-all' } as object) : null) },
  skeleton: { justifyContent: 'center' },
  skBar: { height: 14, width: '70%', borderRadius: 7, backgroundColor: fp.sage },
  count: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700, paddingHorizontal: 4, paddingBottom: 10 },
  button: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: radius.button },
  filled: { backgroundColor: fp.forest },
  outlined: { borderWidth: 1.5, borderColor: fp.forest, marginTop: 8 },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21 },
  off: { opacity: 0.5 },
  rule: { height: 1, backgroundColor: fp.sageLine, marginTop: 22, marginBottom: 6 },
  reset: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', alignContent: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  resetText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.error, marginRight: 12 },
  resetLine: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700 },
});
