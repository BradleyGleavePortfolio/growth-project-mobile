/**
 * CoachSpaceSettingsScreen (COACH-SPACE-SETTINGS-M; C6CHAT-S-V2 k03, S2_k03_rename): a space's settings for its coach,
 * in the shared Screen wrapper (its top bar the header, Save changes the pinned footer), on the app's Sunlit sand page.
 * Space name (2 to 120 characters once trimmed, as UpdateCohortDto) and Description (to 2,000); a default space (the
 * two made at setup, COACH-SPACE-SETTINGS-BE's flag) carries the Default space tag and its line. Then the rows:
 * Visibility (who can join; it opens Who has access only when that page is registered, COACH-SPACE-ACCESS-M, else it
 * has no chevron and takes no tap: S3), Who can post (opens Posting) and Members (the roster's clients; opens the
 * roster page, CoachSpaceMembers). The Notifications row waits for m#1033's levels (S2).
 * Save changes sends only what changed, once per tap; a name already used says "space" (New space's words, D10C-W6);
 * any failure keeps every entry. A saved change goes back (S5). Entry (S1): the CoachCommunityCohortDetail route with
 * the S v2 Home on, so the coach chat's info button and the Home's space row (chat off) open this page.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useCoachCohortDetail } from '../../hooks/useCoachCommunity';
import { useSaveSpace } from '../../hooks/useCoachSpaceSettings';
import { describeCommunityFailure } from '../../api/communityErrors';
import { forestPop as fp, layout, neutral } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';
import {
  DESCRIPTION_MAX, NAME_MAX, clientsLabel, nameOk, postingLabel, readSpaceSettings, settingsPatch, visibilityLabel,
} from './spaceSettings';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** COACH-SPACE-ACCESS-M's page (k04; m#1054's A1: CoachSpaceAccess { cohortId, cohortName? }); until it is registered
 * the Visibility row is a plain row (S3). */
export const ACCESS_ROUTE = 'CoachSpaceAccess';
/** main's name_taken sentence with this page's word, "space" (New space's D10C-W6). */
const NAME_TAKEN = 'You already used this name for a space. Choose a different name.';

/** A save that did not land: today's failure words ("Not saved" and why); a used name says "space". */
export function alertSaveFailure(err: unknown): void {
  const f = describeCommunityFailure(err, 'challenge_action');
  Alert.alert(f.title, f.code === 'community.cohort.name_taken' ? NAME_TAKEN : f.message);
  void HapticService.error();
}

export function SettingsBar({ title, onBack, testID }: { title: string; onBack: () => void; testID: string }): React.ReactElement {
  return (
    <View style={s.bar}>
      <HapticPressable intent="light" onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.barButton} testID={`${testID}-back`}>
        <Ionicons name="chevron-back" size={26} color={fp.ink} />
      </HapticPressable>
      <Text style={s.barTitle} accessibilityRole="header" testID={`${testID}-title`}>{title}</Text>
      <View style={s.barButton} />
    </View>
  );
}

function Row({ icon, title, value, onPress, testID }: { icon: IconName; title: string; value: string | null; onPress?: () => void; testID: string }): React.ReactElement {
  const label = value ? `${title}, ${value}` : title;
  const inner = (
    <>
      <Ionicons name={icon} size={22} color={fp.forest} />
      <Text style={s.rowTitle}>{title}</Text>
      {value ? <Text style={s.rowValue}>{value}</Text> : <View style={s.rowFill} />}
      {onPress ? <Ionicons name="chevron-forward" size={20} color={fp.n700} testID={`${testID}-chevron`} /> : null}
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
          accessibilityLabel="Space name" accessibilityLabelledBy="space-settings-name-label" style={s.field} returnKeyType="done"
          testID="space-settings-name" />
        {settings.defaultSpace ? (
          <View style={s.tagRow} testID="space-settings-default">
            <View style={s.tag}><Text style={s.tagText}>Default space</Text></View>
            <Text style={s.tagLine}>Every client starts here. Rename it any time.</Text>
          </View>
        ) : null}
        <Text style={[s.label, s.labelGap]} nativeID="space-settings-description-label">Description</Text>
        <TextInput value={entry.description} onChangeText={(v) => setEntry({ ...entry, description: v.slice(0, DESCRIPTION_MAX) })}
          maxLength={DESCRIPTION_MAX} multiline accessibilityLabel="Description" accessibilityLabelledBy="space-settings-description-label"
          style={[s.field, s.area]} textAlignVertical="top" testID="space-settings-description" />
        <View style={s.rule} />
        <Row icon="people-outline" title="Visibility" value={visibilityLabel(settings.visibility)} testID="space-settings-row-visibility"
          onPress={accessOpen ? () => navigation.navigate(ACCESS_ROUTE, { cohortId, cohortName: settings.name }) : undefined} />
        <Row icon="megaphone-outline" title="Who can post" value={postingLabel(settings.postingPolicy)} testID="space-settings-row-post"
          onPress={() => navigation.navigate('CoachSpacePosting', { cohortId })} />
        <Row icon="people-outline" title="Members" value={clientsLabel(settings.clients)} testID="space-settings-row-members"
          onPress={() => navigation.navigate('CoachSpaceMembers', { cohortId, cohortName: settings.name })} />
      </>
    );
  }

  return (
    <Screen
      header={<SettingsBar title="Space settings" onBack={() => navigation.goBack()} testID="space-settings" />}
      footer={<PrimaryButton label="Save changes" disabled={!canSave} loading={save.isPending} onPress={onSave} testID="space-settings-save" />}
      contentStyle={s.content}
      testID="coach-space-settings"
    >
      {body}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8 },
  bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  barButton: { width: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 6 },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: fp.ink, marginBottom: 8 },
  labelGap: { marginTop: 16 },
  field: { minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: fp.forest, backgroundColor: neutral[0], paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 17, color: fp.ink },
  area: { minHeight: 64, paddingTop: 14, paddingBottom: 14, borderWidth: 1, borderColor: fp.sageLine },
  tagRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12 },
  tag: { borderRadius: 12, backgroundColor: fp.sage, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: fp.forest },
  tagLine: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, paddingTop: 4 },
  rule: { height: 1, backgroundColor: fp.sageLine, marginTop: 16, marginBottom: 4 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  // At 320 pt and 130% text the title and its value each wrap at a space rather than cut a word (no ellipsis).
  rowTitle: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 17, color: fp.ink },
  rowValue: { flex: 1, textAlign: 'right', fontFamily: 'Inter_400Regular', fontSize: 16, color: fp.brand400 },
  rowFill: { flex: 1 },
  loading: { marginTop: 48 },
  failed: { gap: 8, marginTop: 24 },
  failedTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
  line: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginBottom: 8 },
});
