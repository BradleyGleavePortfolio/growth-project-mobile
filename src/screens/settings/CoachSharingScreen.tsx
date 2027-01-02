/**
 * Settings > Privacy > Coach sharing: what the current coach sees. Owner
 * #SHARE-SIMPLE / #SHARE-JOIN: workouts, food logs, fasts, weigh-ins, check-ins and
 * habits always reach the current coach, so there are no switches here (the
 * one sharing switch is Roman and AI). GET /consent/me says whether there is
 * a coach (400 = none). Where connected devices exist, one line says how new
 * device data stops, with the Connected devices row.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { featureFlags } from '../../config/featureFlags';
import { isAndroidHealthConnectEnabled } from '../../config/healthConnect';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { useTheme } from '../../theme/ThemeProvider';
import { StyleCGroup, styleCRow } from '../../ui/layout/StyleCYouPage';
import { StyleCButton, StyleCEdgeCard, StyleCYouScreen, styleCWords as words } from '../../ui/layout/StyleCYouParts';
import { readCoachSharing } from '../../api/coachSharingApi';
import type { CoachSharingRead } from '../../api/coachSharingApi';
import { coachSharingCopy as copy } from '../../components/coachSharing/coachSharingCopy';

type Load = { kind: 'loading' } | CoachSharingRead;

/** Same rule as the More screen's "Connected devices" row (MoreScreen.tsx showsWearableRows). */
function showsConnectedDevices(): boolean {
  return featureFlags.clientTutorial || Platform.OS === 'ios' || isAndroidHealthConnectEnabled();
}

export default function CoachSharingScreen() {
  const sc = useTheme().semanticColors;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  // Only the newest read answers, and none after the page is closed.
  const newest = useRef(0);
  useEffect(() => () => {
    newest.current = -1;
  }, []);

  /** `quiet`: what the coach sees stays on the page while it reads, and when that read fails. */
  const read = useCallback(async (quiet = false) => {
    if (!quiet) setLoad({ kind: 'loading' });
    const mine = ++newest.current;
    const out = await readCoachSharing();
    if (mine === newest.current && !(quiet && out.kind === 'error')) setLoad(out);
  }, []);
  useEffect(() => {
    void read();
  }, [read]);
  // The page stays under its tab: a coach joined in the meantime is not "no coach" when it comes back to the front.
  useRefreshOnOpen(() => void read(load.kind === 'ok'));

  return (
    <StyleCYouScreen navigation={navigation} title={copy.settingsRow} testID="coach-sharing-screen">
      {load.kind === 'loading' ? (
        <ActivityIndicator color={sc.accent} accessibilityLabel={copy.loading} testID="coach-sharing-loading" />
      ) : load.kind === 'no_coach' ? (
        <StyleCEdgeCard><Text style={words.body} testID="coach-sharing-no-coach">{copy.noCoach}</Text></StyleCEdgeCard>
      ) : load.kind === 'error' ? (
        <StyleCEdgeCard edge="gold" testID="coach-sharing-load-error">
          <Text style={words.body}>{copy.loadFailed}</Text>
          <StyleCButton look="outline" label={copy.retry} onPress={() => void read()} />
        </StyleCEdgeCard>
      ) : (
        <>
          <StyleCEdgeCard icon="eye-outline"><Text style={words.body} testID="coach-sharing-intro">{copy.intro}</Text></StyleCEdgeCard>
          {showsConnectedDevices() ? (
            <StyleCGroup testID="coach-sharing-devices">
              <Text style={[words.small, styles.note]}>{copy.devicesNote()}</Text>
              <HapticPressable
                intent="light"
                style={styleCRow.row}
                onPress={() => navigation.navigate('Connections')}
                accessibilityRole="button"
                accessibilityLabel={copy.devicesLink}
                accessibilityHint={copy.devicesLinkHint}
                testID="coach-sharing-devices-link"
              >
                <Text style={[styleCRow.label, styles.fill, { color: sc.textPrimary }]}>{copy.devicesLink}</Text>
                <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />
              </HapticPressable>
            </StyleCGroup>
          ) : null}
        </>
      )}
    </StyleCYouScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  note: { padding: 16 },
});
