/**
 * WearablesShell — the parent surface for the wearables buckets (brief §3b).
 *
 * Owns:
 *   - the `Fitness | Recovery` segmented switcher (BucketSwitcher),
 *   - the freshness chip (top-right, derived from connections — plan line 91),
 *   - the 200ms warm↔cool cross-fade between buckets (§1.4), which collapses to
 *     an instant swap when the OS reduce-motion setting is on, and
 *   - the `?bucket=` route param (defaults to `fitness`).
 *
 * Mounting:
 *   - Fitness → <HealthFitnessScreen/> (owned by HK-3a).
 *   - Recovery → <SleepRecoveryScreen/> (owned by HK-3b). The screen owns its
 *     own connect/empty/error states (its EmptyState renders the value-first
 *     "connect a sleep source" prompt — Bradley LAW §0.1 — so the connect
 *     surface lives there, not in the shell; no placeholder surface remains).
 *
 * The shell is a navigation screen mounted as `Health` in ClientNavigator with
 * an optional `{ bucket?: 'fitness' | 'recovery' }` param.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type ParamListBase,
  type RouteProp,
} from '@react-navigation/native';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import HapticPressable from '../../../components/HapticPressable';
import { Headline, Overline, Screen, quietActions, useScreenInsets } from '../../../ui';
import { configFor } from '../../../api/wearablesConnectionsApi';
import {
  connectFailureMessage,
  ctaLabelFor,
  notSyncingHereCopy,
  type OnDeviceMessage,
} from './onDeviceCopy';
import {
  openHealthConnectPermissions,
  openHealthConnectStore,
} from '../../../services/health/onDeviceConnect';
import { signOut } from '../../../services/authActions';
import type { WearableMetricBucket } from '../../../api/wearablesSamplesApi';
import {
  useInvalidateWearableConnections,
  useWearableConnections,
} from '../../../hooks/useWearableConnections';
import { featureFlags } from '../../../config/featureFlags';
import {
  deviceSourceForPlatform,
  refreshOnDevice,
} from '../../../services/health/onDeviceSync';
import { currentAuthGeneration } from '../../../services/health/sessionFence';
import { logger } from '../../../utils/logger';
import { useReduceMotion } from './components/useReduceMotion';
import {
  SHELL_CROSSFADE_MS,
  bucketForParam,
  paramForBucket,
} from './wearablesTheme';
import BucketSwitcher from './components/BucketSwitcher';
import FreshnessChip from './components/FreshnessChip';
import ClientWearableInsightPanel from './ClientWearableInsightPanel';
import HealthFitnessScreen from './HealthFitnessScreen';
import HealthFitnessTab from './HealthFitnessTab';
import SleepRecoveryScreen from './SleepRecoveryScreen';
import { MastheadBand } from '../workouts/workoutStyleC';

type HealthRouteParams = { bucket?: 'fitness' | 'recovery' };

/** Closed set logged for a failed refresh (C-317-b). */
export type RefreshErrorClass = 'aborted' | 'network' | 'http' | 'type' | 'error' | 'other';

/**
 * Classify a refresh failure without logging anything it carries. `name` is
 * only compared against fixed constants, never copied.
 */
export function refreshErrorClass(err: unknown): RefreshErrorClass {
  if (!(err instanceof Error)) return 'other';
  if (err.name === 'AbortError' || err.name === 'CanceledError') return 'aborted';
  if ((err as { isAxiosError?: unknown }).isAxiosError === true) {
    return (err as { response?: unknown }).response ? 'http' : 'network';
  }
  if (err instanceof TypeError) return 'type';
  return 'error';
}

/**
 * C-362-2: on this screen a Connect-again message's button reads Reconnect
 * (it opens Connections), so the copy names that button.
 */
function healthScreenMessage(message: OnDeviceMessage): OnDeviceMessage {
  if (message.action !== 'connect') return message;
  return { ...message, text: message.text.replace(/\b([Tt])ap Continue\b/g, '$1ap Reconnect') };
}

/**
 * Opus B-362-2: after Health Connect settings or the Play Store opened from
 * the notice (or failed to open), the next step is Try again on this screen.
 */
function returnToHealthMessage(target: 'settings' | 'store', opened: boolean, name: string) {
  if (opened) {
    return target === 'settings'
      ? `When ${name} access is allowed for TGP Fitness, tap Try again to bring in new data.`
      : 'When Health Connect is installed or updated, tap Try again to bring in new data.';
  }
  return target === 'settings'
    ? `Health Connect didn't open. Open Settings on this phone, search for Health Connect, choose ` +
        `App permissions, then TGP Fitness, and allow access. Then come back and tap Try again.`
    : `The Play Store didn't open. Open the Play Store, search for Health Connect and install or ` +
        `update it, then come back and tap Try again.`;
}

export default function WearablesShell() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route = useRoute<RouteProp<Record<string, HealthRouteParams>, string>>();
  const reduceMotion = useReduceMotion();
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  // HEALTH-1 (owner #HEALTH-PAGES op 1): the forest masthead; off, main's header.
  const v2 = featureFlags.healthPages;

  const initialBucket = bucketForParam(route.params?.bucket);
  const [bucket, setBucket] = useState<WearableMetricBucket>(initialBucket);

  // Cross-fade opacity (1 = settled). On reduce-motion we never animate.
  const fade = useMemo(() => new Animated.Value(1), []);

  const connectionsQuery = useWearableConnections();
  const connections = useMemo(() => connectionsQuery.data ?? [], [connectionsQuery.data]);
  const invalidateWearables = useInvalidateWearableConnections();

  // S14: refresh on open. A remote "connected" row is NOT enough to read this
  // phone's health store (A-317-1): refreshOnDevice runs only when the
  // signed-in person tapped Connect on THIS phone (local authorization keyed
  // by user + source) and the server still lists that same connection. It
  // reads what is new since that account's progress, posts it behind a
  // session fence, then the views refetch. Once per mount; failures are
  // logged and the views keep showing what is already stored.
  const deviceSource = deviceSourceForPlatform();
  const hasDeviceConnection = connections.some(
    (c) => c.provider === deviceSource && c.status === 'connected',
  );
  const [refreshRun, setRefreshRun] = useState(0);
  const [refreshStartedFor, setRefreshStartedFor] = useState(-1);
  /**
   * S14 round 3: what the refresh found, shown above the views instead of
   * being dropped silently (Opus B-317-5, Sol B-317-2):
   *   - notSyncing: connected on the server, but this phone holds no Connect
   *     for the signed-in person, so nothing is read here; Reconnect.
   *   - partial / failed: some or all new data did not come in; Try again.
   */
  const [notice, setNotice] = useState<
    | { kind: 'notSyncing' }
    | { kind: 'retry'; text: string; action: OnDeviceMessage['action']; cta?: string }
    | null
  >(null);
  const deviceName = deviceSource != null ? configFor(deviceSource).displayName : '';
  // C-317-a: a refresh that settles after this screen unmounted, after a
  // sign-out or account switch, or after a newer refresh started writes no
  // notice and refetches nothing.
  const mountedRef = useRef(true);
  const latestRunRef = useRef(-1);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (refreshStartedFor === refreshRun || deviceSource == null || !hasDeviceConnection) return;
    setRefreshStartedFor(refreshRun);
    setNotice(null);
    const run = refreshRun;
    latestRunRef.current = run;
    const generation = currentAuthGeneration();
    const current = () =>
      mountedRef.current && latestRunRef.current === run && currentAuthGeneration() === generation;
    refreshOnDevice(deviceSource, connections)
      .then((outcome) => {
        if (!current()) return;
        if (outcome.kind === 'imported') {
          invalidateWearables();
          if (!outcome.complete) {
            setNotice({
              kind: 'retry',
              text: `Some of your ${deviceName} data didn't come in this time. Tap Try again, or it continues the next time you open Health.`,
              action: 'resume',
            });
          }
        } else if (outcome.kind === 'not_authorized') {
          setNotice({ kind: 'notSyncing' });
        }
      })
      .catch((err: unknown) => {
        // A stale failure (sign-out, unmount, a newer run) writes and logs nothing.
        if (!current()) return;
        // C-317-b: a closed class only, never the message, body or the
        // (mutable) Error.name.
        logger.warn('[wearables] on-device refresh failed', { error: refreshErrorClass(err) });
        const failure = connectFailureMessage(err, deviceName);
        if (failure != null) {
          const message = healthScreenMessage(failure);
          setNotice({ kind: 'retry', text: message.text, action: message.action, cta: message.cta });
        }
      });
  }, [
    refreshRun,
    refreshStartedFor,
    deviceSource,
    deviceName,
    hasDeviceConnection,
    connections,
    invalidateWearables,
  ]);

  const retryRefresh = useCallback(() => setRefreshRun((n) => n + 1), []);

  const goToConnections = useCallback(() => {
    navigation.navigate('Connections');
  }, [navigation]);

  // B-HEALTHBACK-135 (B29): the More stack hides the native header, so the
  // pushed shell draws its own Back (iOS has no hardware back). Same arrow,
  // size and place as the coach detail screens (m#638); 44 pt target. With
  // nothing below it there is no dead Back.
  // "Back to You" only over the You menu (the You row); opened from Home (Sleep dial, Steps tile) it is the existing "Back".
  const backLabel = v2 && navigation.getState().routes.find((_, i, all) => all[i + 1]?.key === route.key)?.name === 'MoreIndex' ? 'Back to You' : 'Back';
  const back = navigation.canGoBack() ? (
    <TouchableOpacity
      onPress={() => navigation.goBack()}
      accessibilityRole="button"
      accessibilityLabel={backLabel}
      style={[styles.back, v2 && styles.backV2]}
      testID="health-back"
    >
      <Ionicons name={v2 ? 'chevron-back' : 'arrow-back'} size={24} color={v2 ? sc.textOnAccent : sc.textPrimary} />
      {v2 && <Text style={[styles.backLabel, { color: sc.textOnAccent }]}>{backLabel}</Text>}
    </TouchableOpacity>
  ) : null;

  /**
   * S-WEAR-3: the notice button does what its message says: Try again
   * re-runs the refresh, Log in again ends the expired session, Open Health
   * Connect / Get Health Connect open the place the copy names.
   */
  const runNoticeAction = useCallback(
    (action: OnDeviceMessage['action']) => {
      if (action === 'login') {
        void signOut();
        return;
      }
      if (action === 'open_settings' || action === 'open_store') {
        // Opus B-362-2: the notice then names a step that exists here (Try
        // again re-runs the refresh), or says the app did not open. Only for
        // the run that showed it, on this screen, in this session.
        const target = action === 'open_settings' ? 'settings' : 'store';
        const run = latestRunRef.current;
        const generation = currentAuthGeneration();
        const open = target === 'settings' ? openHealthConnectPermissions : openHealthConnectStore;
        void open().then((opened) => {
          if (!mountedRef.current || latestRunRef.current !== run) return;
          if (currentAuthGeneration() !== generation) return;
          const text = returnToHealthMessage(target, opened, deviceName);
          setNotice({ kind: 'retry', text, action: 'resume' });
        });
        return;
      }
      if (action === 'connect') {
        // Connect has to run again (for example, the connection is no
        // longer linked to this account): open Connections.
        goToConnections();
        return;
      }
      retryRefresh();
    },
    [retryRefresh, goToConnections, deviceName],
  );


  const handleSwitch = useCallback(
    (next: WearableMetricBucket) => {
      if (next === bucket) return;
      // Keep the route param in sync so deep-links / back-stack restore the
      // last-viewed bucket without re-mounting the shell.
      navigation.setParams({ bucket: paramForBucket(next) } as never);

      if (reduceMotion) {
        setBucket(next);
        return;
      }
      // 200ms warm↔cool cross-fade: fade current out, swap, fade new in.
      Animated.timing(fade, {
        toValue: 0,
        duration: SHELL_CROSSFADE_MS / 2,
        useNativeDriver: true,
      }).start(() => {
        setBucket(next);
        Animated.timing(fade, {
          toValue: 1,
          duration: SHELL_CROSSFADE_MS / 2,
          useNativeDriver: true,
        }).start();
      });
    },
    [bucket, fade, navigation, reduceMotion],
  );

  // External param changes (deep-link while mounted) sync into local state.
  useEffect(() => {
    const fromParam = bucketForParam(route.params?.bucket);
    setBucket((prev: WearableMetricBucket) => (prev === fromParam ? prev : fromParam));
  }, [route.params?.bucket]);

  // Each bucket screen can render the client AI insight panel in its
  // `aiPanelSlot` (the read-only HK-5b surface — no approve/dismiss; that is
  // coach-only, HK-6). S14: only behind `wearableAiInsights` (default OFF;
  // the D2 box-2 check is live on the server; the ALL-ON PR flips it).
  const aiPanelsOn = featureFlags.wearableAiInsights;
  const fitnessV2 = v2 && bucket === 'HEALTH_FITNESS';
  const content =
    fitnessV2 ? (
      <HealthFitnessTab
        renderNotice={() => noticeView}
        aiPanelSlot={aiPanelsOn ? <ClientWearableInsightPanel bucket="HEALTH_FITNESS" /> : undefined}
      />
    ) : bucket === 'HEALTH_FITNESS' ? (
      <HealthFitnessScreen
        aiPanelSlot={
          aiPanelsOn ? <ClientWearableInsightPanel bucket="HEALTH_FITNESS" /> : undefined
        }
      />
    ) : (
      <SleepRecoveryScreen
        bucketParam={paramForBucket(bucket)}
        aiPanelSlot={
          aiPanelsOn ? <ClientWearableInsightPanel bucket="SLEEP_RECOVERY" /> : undefined
        }
      />
    );

  const noticeLabel =
    notice == null
      ? ''
      : notice.kind === 'notSyncing'
        ? 'Reconnect'
        : notice.action === 'resume'
          ? 'Try again'
          : notice.action === 'connect'
            ? 'Reconnect'
            : ctaLabelFor({ action: notice.action, cta: notice.cta });
  const noticeA11y =
    notice == null
      ? ''
      : notice.kind === 'notSyncing' || (notice.kind === 'retry' && notice.action === 'connect')
        ? `Reconnect ${deviceName}`
        : notice.action === 'resume'
          ? `Try again to sync ${deviceName}`
          : noticeLabel;

  // REDO-DEVICES-133: a serif title stack over the switcher, the sync notice
  // as a hairline band (no cream box), insets from the shared Screen.
  const noticeView = notice != null && (
    <View
      style={[styles.notice, { borderColor: sc.border }]}
      accessibilityRole="alert"
      testID="health-notice"
    >
      <Text style={[styles.noticeText, { color: sc.textPrimary }]}>
        {notice.kind === 'notSyncing' ? notSyncingHereCopy(deviceName) : notice.text}
      </Text>
      {(notice.kind === 'notSyncing' || notice.action !== 'none') && (
        <HapticPressable
          intent="light"
          style={({ pressed }) => [quietActions.action, styles.noticeAction, { opacity: pressed ? 0.6 : 1 }]}
          onPress={
            notice.kind === 'notSyncing'
              ? goToConnections
              : () => runNoticeAction(notice.action)
          }
          accessibilityRole="button"
          accessibilityLabel={noticeA11y}
        >
          <Text style={[quietActions.label, { color: sc.accentText }]}>{noticeLabel}</Text>
        </HapticPressable>
      )}
    </View>
  );

  return (
    <Screen edges={v2 ? [] : ['top']} scroll={false} contentStyle={styles.column} testID="health-shell">
      <View
        style={
          v2
            ? [styles.masthead, { backgroundColor: sc.surface.masthead, paddingTop: insets.top + layout.statusBarGap }, !fitnessV2 && styles.mastheadEnd]
            : styles.titleBlock
        }
      >
        {/* HEALTH-C-M: the green runs to the very top, as on the pages one tap away. */}
        {v2 && <MastheadBand color={sc.surface.masthead} />}
        {back}
        <Overline style={v2 ? { color: sc.textOnMastheadMuted } : undefined}>Health data</Overline>
        <Headline level="h1" style={v2 ? { color: sc.textOnAccent } : undefined}>Health and sleep</Headline>
        {v2 && <BucketSwitcher active={bucket} onChange={handleSwitch} onDark />}
      </View>
      {/* HEALTH-1: on the masthead the switcher moves up; Recovery shows its own chip. */}
      {!v2 && (
        <View style={styles.header}>
          <BucketSwitcher active={bucket} onChange={handleSwitch} />
          <FreshnessChip
            connections={connections}
            bucket={bucket}
            onPress={goToConnections}
          />
        </View>
      )}

      {!fitnessV2 && noticeView}

      <Animated.View
        style={[styles.body, reduceMotion ? undefined : { opacity: fade }]}
      >
        {content}
      </Animated.View>
    </Screen>
  );
}

/** Exposed for the shell unit tests (bucket → switcher label). */
export function providerLabel(bucket: WearableMetricBucket): string {
  return bucket === 'HEALTH_FITNESS' ? 'Fitness' : 'Recovery';
}

// The bucket screens keep their own 16 pt gutter; the shell's title and
// switcher sit on the same line so the column reads as one page.
const styles = StyleSheet.create({
  column: {
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  titleBlock: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  back: {
    width: layout.touchMin,
    height: layout.touchMin,
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  // HEALTH-1 masthead (surface.masthead): Back with its label, bottom corners
  // on Recovery; on Fitness the tab's own masthead carries on under it.
  masthead: { paddingHorizontal: layout.gutter, gap: spacing.xs, paddingBottom: spacing.sm },
  mastheadEnd: { borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet, paddingBottom: spacing.lg, marginBottom: spacing.md },
  backV2: { width: 'auto', flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, marginLeft: -spacing.xs },
  backLabel: { ...typography.bodyMd },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  body: {
    flex: 1,
  },
  notice: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  noticeText: {
    ...typography.bodySmall,
  },
  noticeAction: {
    alignSelf: 'flex-start',
  },
});
