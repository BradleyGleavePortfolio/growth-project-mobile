/**
 * CoachSpacePostingScreen (COACH-SPACE-SETTINGS-M; C6CHAT-S-V2 k05, S2_k05_posting): who can post in a space, from
 * Space settings' Who can post row. WHO CAN POST: All members or Only you (a radio group; under Only you, the
 * announcement line, which follows Replies in threads: 203-D72 op 1). THREADS: Replies in threads, drawn only when the
 * server sends the space's switch (COACH-SPACE-SETTINGS-BE). k05's COMMUNITY part (Members can message each other) is
 * not drawn: members messaging each other is an app default, not the coach's (owner 203-D80, #ALM-E59), so this page
 * never reads or writes the community. Save changes sends only what changed, in one PATCH of the space; a failure says
 * why and keeps every entry. A save that lands goes back (S5).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { SaveButton, SettingsBar } from '../../components/community/coach/SpaceFormParts';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useCoachCohortDetail } from '../../hooks/useCoachCommunity';
import { useSaveSpace } from '../../hooks/useCoachSpaceSettings';
import { describeCommunityFailure } from '../../api/communityErrors';
import { brand, forestPop as fp, layout, neutral, typography } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import { alertSaveFailure } from './CoachSpaceSettingsScreen';
import { onlyYouLine, postingLabel, postingPatch, readSpaceSettings, type PostingPolicy } from './spaceSettings';

function Radio({ policy, on, onPress }: { policy: PostingPolicy; on: boolean; onPress: () => void }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }}
      accessibilityLabel={postingLabel(policy)} style={s.row} testID={`posting-${policy}`}>
      <Text style={s.rowTitle}>{postingLabel(policy)}</Text>
      <View style={[s.radio, on && s.radioOn]} testID={`posting-${policy}-radio`}>{on ? <View style={s.radioDot} testID={`posting-${policy}-dot`} /> : null}</View>
    </HapticPressable>
  );
}

/** The whole row is the switch's target (44 pt high, the row's width), so the small native switch is never the only one. */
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
  const saveSpace = useSaveSpace(cohortId);
  const [entry, setEntry] = useState<{ postingPolicy: PostingPolicy; replies: boolean | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    if (detail.data && !entry) {
      const r = readSpaceSettings(detail.data);
      setEntry({ postingPolicy: r.postingPolicy, replies: r.replies });
    }
  }, [detail.data, entry]);

  const spaceBody = settings && entry ? postingPatch(settings, entry) : null;
  const canSave = !!spaceBody && !saving;
  const onSave = async () => {
    if (!spaceBody || !canSave || sending.current) return;
    sending.current = true;
    setSaving(true);
    try {
      await saveSpace.mutateAsync(spaceBody);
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
        {entry.postingPolicy === 'coach' ? <Text style={s.under}>{onlyYouLine(entry.replies)}</Text> : null}
        {entry.replies !== null ? (
          <>
            <Text style={s.eyebrow} accessibilityRole="header">Threads</Text>
            <Toggle title="Replies in threads" value={entry.replies} onChange={(v) => setEntry({ ...entry, replies: v })} testID="posting-switch-replies" />
          </>
        ) : null}
      </>
    );
  }

  return (
    <Screen
      header={<SettingsBar title="Posting" onBack={() => navigation.goBack()} testID="posting" />}
      footer={<SaveButton disabled={!canSave} loading={saving} onPress={() => void onSave()} testID="posting-save" />}
      contentStyle={s.content}
      testID="coach-space-posting"
    >
      {body}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 0 },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, color: brand[500], paddingTop: 14, paddingBottom: 6 },
  row: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  rowTitle: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  under: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700, marginBottom: 8 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: fp.forest },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: fp.forest },
  line: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginBottom: 8 },
  loading: { marginTop: 48 },
  failed: { gap: 8, marginTop: 24 },
  failedTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
});
