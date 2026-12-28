/**
 * CoachSpaceSettingsScreen (COACH-SPACE-SETTINGS-M; the owner's picture coach_7_settings, GOAL 13, over C6CHAT-S-V2 k03):
 * a space's settings for its coach, in the shared Screen wrapper (its top bar the header, Save changes the pinned footer).
 * Space name (2 to 120 characters once trimmed, as UpdateCohortDto) and Description (to 2,000); the forest edge stands on
 * the one typed in. Then the rows: Visibility and Members (the roster's clients) both open Who has access, the one list
 * of who is in (only when that page is registered, else the row has no chevron and takes no tap: S3), Who can post opens
 * Posting, and a public space has Invite link, which opens its sheet. No "Default space" tag and no line about it
 * (#DYN-E88), and no Notifications row: the bell in the space is the one place for that.
 * Save changes sends only what changed, once per tap; a name already used says "space" (New space's words, D10C-W6);
 * any failure keeps every entry. A saved change goes back (S5). Entry (S1): the CoachCommunityCohortDetail route with
 * the S v2 Home on, so the coach chat's info button and the Home's space row (chat off) open this page.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import PublicInviteSheet from '../../components/community/coach/PublicInviteSheet';
import { CARET, SaveButton, SettingsBar, SpaceGlyph, type SpaceGlyphName } from '../../components/community/coach/SpaceFormParts';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useCoachCohortDetail } from '../../hooks/useCoachCommunity';
import { useSaveSpace } from '../../hooks/useCoachSpaceSettings';
import { describeCommunityFailure } from '../../api/communityErrors';
import { colors, forestPop as fp, neutral, radius } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';
import {
  DESCRIPTION_MAX, NAME_MAX, clientsLabel, nameOk, postingLabel, readSpaceSettings, settingsPatch, visibilityLabel,
} from './spaceSettings';

/** Who has access (k04; m#1054's A1: CoachSpaceAccess { cohortId, cohortName? }); where it is not registered the
 * Visibility and Members rows are plain rows (S3). */
export const ACCESS_ROUTE = 'CoachSpaceAccess';
/** main's name_taken sentence with this page's word, "space" (New space's D10C-W6). */
const NAME_TAKEN = 'You already used this name for a space. Choose a different name.';

/** A save that did not land: today's failure words ("Not saved" and why); a used name says "space". */
export function alertSaveFailure(err: unknown): void {
  const f = describeCommunityFailure(err, 'challenge_action');
  Alert.alert(f.title, f.code === 'community.cohort.name_taken' ? NAME_TAKEN : f.message);
  void HapticService.error();
}

function Row({ icon, title, value, onPress, testID }: { icon: SpaceGlyphName; title: string; value: string | null; onPress?: () => void; testID: string }): React.ReactElement {
  const label = value ? `${title}, ${value}` : title;
  const inner = (
    <>
      <SpaceGlyph name={icon} size={20} color={fp.forest} />
      <Text style={s.rowTitle}>{title}</Text>
      {value ? <Text style={s.rowValue}>{value}</Text> : <View style={s.rowFill} />}
      {onPress ? <View testID={`${testID}-chevron`}><SpaceGlyph name="chevR" size={18} color={fp.brand400} /></View> : null}
    </>
  );
  return onPress ? (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.row} testID={testID}>
      {inner}
    </HapticPressable>
  ) : (
    <View accessible accessibilityLabel={label} style={s.row} testID={testID}>{inner}</View>
  );
}

export default function CoachSpaceSettingsScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const route = useRoute<CoachCommunityRoute<'CoachCommunityCohortDetail'>>();
  const cohortId = route.params?.cohortId ?? '';
  const detail = useCoachCohortDetail(cohortId);
  const save = useSaveSpace(cohortId);
  const settings = detail.data ? readSpaceSettings(detail.data) : null;
  const [entry, setEntry] = useState<{ name: string; description: string } | null>(null);
  const [typing, setTyping] = useState<'name' | 'description' | null>(null);
  const [inviting, setInviting] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    if (settings && !entry) setEntry({ name: settings.name, description: settings.description });
  }, [settings, entry]);

  const patch = settings && entry ? settingsPatch(settings, entry) : null;
  const canSave = !!patch && !!entry && nameOk(entry.name.trim()) && !save.isPending;
  const onSave = () => {
    if (!patch || !canSave || sending.current) return;
    sending.current = true;
    save.mutate(patch, {
      onSuccess: () => { void HapticService.success(); navigation.goBack(); },
      onError: alertSaveFailure,
      onSettled: () => { sending.current = false; },
    });
  };
  const accessOpen = !!navigation.getState?.()?.routeNames?.includes(ACCESS_ROUTE);
  const openAccess = settings && accessOpen ? () => navigation.navigate(ACCESS_ROUTE, { cohortId, cohortName: settings.name }) : undefined;
  const leaves = (field: typeof typing) => () => setTyping((now) => (now === field ? null : now));

  let body: React.ReactNode;
  if (detail.isError && !settings) {
    const f = describeCommunityFailure(detail.error, 'load_space');
    body = (
      <View style={s.failed} testID="space-settings-failed">
        <Text style={s.failedTitle} accessibilityRole="header">{f.title}</Text>
        <Text style={s.line}>{f.message}</Text>
        <PrimaryButton label="Try again" onPress={() => void detail.refetch()} testID="space-settings-retry" />
      </View>
    );
  } else if (!settings || !entry) {
    body = <ActivityIndicator style={s.loading} color={fp.forest} testID="space-settings-loading" />;
  } else {
    body = (
      <>
        <Text style={s.label} nativeID="space-settings-name-label">Space name</Text>
        <TextInput value={entry.name} onChangeText={(v) => setEntry({ ...entry, name: v.slice(0, NAME_MAX) })} maxLength={NAME_MAX}
          accessibilityLabel="Space name" accessibilityLabelledBy="space-settings-name-label" returnKeyType="done" {...CARET}
          onFocus={() => setTyping('name')} onBlur={leaves('name')} style={[s.field, typing === 'name' && s.typing]} testID="space-settings-name" />
        <Text style={[s.label, s.labelGap]} nativeID="space-settings-description-label">Description</Text>
        <TextInput value={entry.description} onChangeText={(v) => setEntry({ ...entry, description: v.slice(0, DESCRIPTION_MAX) })}
          maxLength={DESCRIPTION_MAX} multiline accessibilityLabel="Description" accessibilityLabelledBy="space-settings-description-label"
          {...CARET} onFocus={() => setTyping('description')} onBlur={leaves('description')} style={[s.field, s.area, typing === 'description' && s.typing, typing === 'description' && s.areaTyping]}
          textAlignVertical="top" testID="space-settings-description" />
        <View style={s.rule} />
        <Row icon="eye" title="Visibility" value={visibilityLabel(settings.visibility)} testID="space-settings-row-visibility" onPress={openAccess} />
        <Row icon="mega" title="Who can post" value={postingLabel(settings.postingPolicy)} testID="space-settings-row-post"
          onPress={() => navigation.navigate('CoachSpacePosting', { cohortId })} />
        <Row icon="people" title="Members" value={clientsLabel(settings.clients)} testID="space-settings-row-members" onPress={openAccess} />
        {settings.visibility === 'public' ? <Row icon="link" title="Invite link" value={null} testID="space-settings-row-invite" onPress={() => setInviting(true)} /> : null}
      </>
    );
  }

  return (
    <Screen
      header={<SettingsBar title="Space settings" onBack={() => navigation.goBack()} testID="space-settings" />}
      footer={<SaveButton disabled={!canSave} loading={save.isPending} onPress={onSave} testID="space-settings-save" />}
      contentStyle={s.content}
      testID="coach-space-settings"
    >
      {body}
      {inviting && settings ? <PublicInviteSheet cohortId={cohortId} name={settings.name} onClose={() => setInviting(false)} /> : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 16 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: colors.charcoal, marginBottom: 6 },
  labelGap: { marginTop: 12 },
  // The words stand 14 from the outside of the edge, so they do not move when it grows from 1 to 1.5.
  field: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0], paddingHorizontal: 13, fontFamily: 'Inter_400Regular', fontSize: 16, color: fp.ink },
  typing: { borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 12.5 },
  area: { minHeight: 76, paddingTop: 13, paddingBottom: 13, lineHeight: 22 },
  areaTyping: { paddingTop: 12.5, paddingBottom: 12.5 },
  rule: { height: 1, backgroundColor: fp.sageLine, marginTop: 16, marginBottom: 6 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  // At 320 pt and 130% text the title and its value each wrap at a space rather than cut a word (no ellipsis).
  rowTitle: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  rowValue: { flex: 1, textAlign: 'right', fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, fontVariant: ['tabular-nums'], color: fp.n700 },
  rowFill: { flex: 1 },
  loading: { marginTop: 48 },
  failed: { gap: 8, marginTop: 24 },
  failedTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
  line: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginBottom: 8 },
});
