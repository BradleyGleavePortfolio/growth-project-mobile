/**
 * CoachSpacePostingScreen (COACH-SPACE-SETTINGS-M; C6CHAT-S-V2 k05, S2_k05_posting): who can post in a space, from
 * Space settings' Who can post row. WHO CAN POST: All members or Only you (a radio group; under Only you, the
 * announcement line). THREADS: Replies in threads, drawn only when the server sends the space's switch
 * (COACH-SPACE-SETTINGS-BE). COMMUNITY: Members can message each other, the community's dm_enabled_default (one switch
 * for the whole community, as the drawing's section says); k05's "Off unless you turn it on." is not drawn (S4:
 * 203-D11, member messages are on by default). Save changes sends only what changed: the space's PATCH, then the
 * community's; a failure says why and keeps every entry, and the next Save sends only what is still unsaved. A save
 * that lands goes back (S5).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useCoachCohortDetail } from '../../hooks/useCoachCommunity';
import { useCommunitySettings, useSaveCommunity, useSaveSpace } from '../../hooks/useCoachSpaceSettings';
import { describeCommunityFailure } from '../../api/communityErrors';
import { forestPop as fp, neutral, typography } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import { SettingsBar, alertSaveFailure } from './CoachSpaceSettingsScreen';
import { postingLabel, postingPatch, readSpaceSettings, type PostingPolicy } from './spaceSettings';

const ONLY_YOU_LINE = 'Only you post. Members react and reply in threads.';

function Radio({ policy, on, onPress }: { policy: PostingPolicy; on: boolean; onPress: () => void }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }}
      accessibilityLabel={postingLabel(policy)} style={s.row} testID={`posting-${policy}`}>
      <Text style={s.rowTitle}>{postingLabel(policy)}</Text>
      <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>
    </HapticPressable>
  );
}

/** The whole row is the switch's target (56 pt high, the row's width), so the small native switch is never the only one. */
function Toggle({ title, value, onChange, testID }: { title: string; value: boolean; onChange: (v: boolean) => void; testID: string }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }}
      accessibilityLabel={title} style={s.row} testID={`${testID}-row`}>
      <Text style={s.rowTitle}>{title}</Text>
      <Switch value={value} onValueChange={onChange} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        trackColor={{ false: fp.sageLine, true: fp.forest }} thumbColor={neutral[0]} ios_backgroundColor={fp.sageLine} />
    </HapticPressable>
  );
}

export default function CoachSpacePostingScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const route = useRoute();
  const cohortId = (route.params as { cohortId?: string } | undefined)?.cohortId ?? '';
  const detail = useCoachCohortDetail(cohortId);
  const settings = detail.data ? readSpaceSettings(detail.data) : null;
  const community = useCommunitySettings(settings?.workspaceId ?? null);
  const saveSpace = useSaveSpace(cohortId);
  const saveCommunity = useSaveCommunity(settings?.workspaceId ?? null);
  const [entry, setEntry] = useState<{ postingPolicy: PostingPolicy; replies: boolean | null } | null>(null);
  const [dm, setDm] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    if (detail.data && !entry) {
      const r = readSpaceSettings(detail.data);
      setEntry({ postingPolicy: r.postingPolicy, replies: r.replies });
    }
  }, [detail.data, entry]);
  useEffect(() => {
    if (community.data && dm === null) setDm(community.data.dmEnabledDefault);
  }, [community.data, dm]);

  const spaceBody = settings && entry ? postingPatch(settings, entry) : null;
  const dmChanged = !!community.data && dm !== null && dm !== community.data.dmEnabledDefault;
  const canSave = (!!spaceBody || dmChanged) && !saving;
  const onSave = async () => {
    if (!canSave || sending.current) return;
    sending.current = true;
    setSaving(true);
    try {
      await saveSpace.mutateAsync(spaceBody ?? { posting_policy: entry?.postingPolicy ?? "all" });
      if (dmChanged && dm !== null) await saveCommunity.mutateAsync({ dm_enabled_default: dm });
      void HapticService.success();
      navigation.goBack();
    } catch (err) {
      alertSaveFailure(err);
    } finally {
      sending.current = false;
      setSaving(false);
    }
  };

  let body: React.ReactNode;
  if (detail.isError && !settings) {
    const f = describeCommunityFailure(detail.error, 'load_space');
    body = (
      <View style={s.failed} testID="posting-failed">
        <Text style={s.failedTitle} accessibilityRole="header">{f.title}</Text>
        <Text style={s.line}>{f.message}</Text>
        <PrimaryButton label="Try again" onPress={() => void detail.refetch()} testID="posting-retry" />
      </View>
    );
  } else if (!settings || !entry) {
    body = <ActivityIndicator style={s.loading} color={fp.forest} testID="posting-loading" />;
  } else {
    const pick = (p: PostingPolicy) => { if (p !== entry.postingPolicy) void HapticService.selection(); setEntry({ ...entry, postingPolicy: p }); };
    body = (
      <>
        <Text style={s.eyebrow} accessibilityRole="header">Who can post</Text>
        <View accessibilityRole="radiogroup">
          <Radio policy="all" on={entry.postingPolicy === 'all'} onPress={() => pick('all')} />
          <Radio policy="coach" on={entry.postingPolicy === 'coach'} onPress={() => pick('coach')} />
        </View>
        {entry.postingPolicy === 'coach' ? <Text style={s.line}>{ONLY_YOU_LINE}</Text> : null}
        {entry.replies !== null ? (
          <>
            <Text style={s.eyebrow} accessibilityRole="header">Threads</Text>
            <Toggle title="Replies in threads" value={entry.replies} onChange={(v) => setEntry({ ...entry, replies: v })} testID="posting-switch-replies" />
          </>
        ) : null}
        {dm !== null ? (
          <>
            <Text style={s.eyebrow} accessibilityRole="header">Community</Text>
            <Toggle title="Members can message each other" value={dm} onChange={setDm} testID="posting-switch-dm" />
          </>
        ) : community.isError ? (
          <>
            <Text style={s.eyebrow} accessibilityRole="header">Community</Text>
            <PrimaryButton label="Try again" onPress={() => void community.refetch()} testID="posting-community-retry" />
          </>
        ) : null}
      </>
    );
  }

  return (
    <Screen
      header={<SettingsBar title="Posting" onBack={() => navigation.goBack()} testID="posting" />}
      footer={<PrimaryButton label="Save changes" disabled={!canSave} loading={saving} onPress={() => void onSave()} testID="posting-save" />}
      contentStyle={s.content}
      testID="coach-space-posting"
    >
      {body}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8 },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, marginTop: 24, marginBottom: 4 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 22, color: fp.ink },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: fp.forest },
  radioDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: fp.forest },
  line: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginBottom: 8 },
  loading: { marginTop: 48 },
  failed: { gap: 8, marginTop: 24 },
  failedTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
});
