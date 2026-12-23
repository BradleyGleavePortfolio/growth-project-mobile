/**
 * ConnectionsScreen — the Connections Hub (Agent 1 §3.1 / §3.6).
 *
 * "Where users see and manage every health data source." One identical row
 * pattern for all 20+ providers (Agent 1 §3.6 provider-parity rule; the
 * webhook-vs-poll mechanics are absorbed server-side per Tesler's Law and never
 * surfaced here). Per the locked build decisions the bucket-segmented switcher
 * lives ONLY on the Health destination tabs (PR-HK-3a/3b); the Connections Hub
 * is a FLAT list showing ALL providers (both buckets together).
 *
 * HEALTH-C-M (Style C, MOCKUP3/C9/style-c C_devices): the Health pages' green
 * top (healthStyleC.tsx), then two white cards, "In use" (connected and
 * needs-attention sources) and "Available to connect". Each row shows, beside
 * the source's letter tile:
 *   • the provider name and, for cloud trackers, what it brings in,
 *   • its status as a word with a small mark (forest = connected, warm =
 *     sync stopped), and the real last sync ("Last synced 12m ago"; a
 *     connected source with no sync yet says "No sync yet"),
 *   • one outlined action on the right (under the words on a narrow phone or
 *     with large text) — Connect / Reconnect / Disconnect.
 *
 * Data comes from `useWearableConnections` (cache key ['wearable-connections']).
 * The list is the join of the user's existing connections with the sources
 * this phone can connect (AUDIT-11-125: Apple Health on iPhone, Health Connect
 * and Samsung Health on Android) plus the cloud trackers the server lists as
 * connectable (B-WEARLIST-125, `useConnectableCloudProviders`), so those
 * appear with a Connect button even before a first connect. Tapping Connect / Reconnect opens
 * `ConnectProviderSheet`; Disconnect asks first (DisconnectConfirmDialog, S14 round 4b) and then calls the soft-disconnect mutation.
 *
 * States: loading skeleton, error-with-retry, and a per-row pending state on
 * disconnect. Every interactive element carries an accessibilityLabel + role.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';
import {
  configFor,
  isOnDeviceProvider,
  returnTicketClaimed,
  WEARABLE_PROVIDERS,
  type WearableConnection,
  type WearableProvider,
} from '../../../api/wearablesConnectionsApi';
import {
  useDisconnectProvider,
  useLocalOnDeviceAuthorization,
  useWearableConnections,
} from '../../../hooks/useWearableConnections';
import { colors, layout, radius, semantic, spacing, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import HapticPressable from '../../../components/HapticPressable';
import { Overline, Screen } from '../../../ui';
import { QuietError, QuietLoading, loadFailureMessage } from '../../../ui/states/QuietStates';
import ConnectProviderSheet from './ConnectProviderSheetOld';
import { HealthBar, HealthCard, HealthMasthead, LetterTile, healthBody, healthContent, healthText } from './healthStyleC';
import {
  deviceSourceForPlatform,
  isConnectedButNotSyncingHere,
} from '../../../services/health/onDeviceSync';
import { notSyncingHereCopy } from './onDeviceCopy';
import DisconnectConfirmDialog from './DisconnectConfirmDialogOld';
import { disconnectFailureMessage } from './disconnectCopy';
import { isOnDeviceStop } from '../../../services/health/sessionFence';
import { useConnectableCloudProviders } from '../../../hooks/useConnectableCloudProviders';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { cloudBenefit } from './cloudCopy';

// ─── Status presentation ──────────────────────────────────────────────────────

/**
 * `notSyncing` (S14 B-317-5): the server lists this phone's on-device source
 * as connected, but this phone holds no Connect authorization for the
 * signed-in person and that connection (after a sign-out, on a second phone,
 * after a reinstall), so Health does not read it here until Reconnect.
 */
type BadgeTone = 'connected' | 'notSyncing' | 'expired' | 'error' | 'disconnected';

/** Map a (possibly unknown) backend status string to a UI badge tone. */
function badgeTone(status: string): BadgeTone {
  switch (status) {
    case 'connected':
      return 'connected';
    case 'expired':
      return 'expired';
    case 'error':
      return 'error';
    default:
      // disconnected + any unknown/forward-compat value → neutral grey.
      return 'disconnected';
  }
}

/**
 * REDO-DEVICES-133: status is a word with a small mark, not a tinted chip
 * (CATALOG: no status hue swaps). The labels are the same words as before.
 * `attention` rows (sync stopped) get the warm mark and ink label.
 */
const STATUS_TEXT: Record<BadgeTone, { label: string; attention: boolean }> = {
  connected: { label: 'Connected', attention: false },
  notSyncing: { label: 'Not syncing here', attention: true },
  expired: { label: 'Expired', attention: true },
  error: { label: 'Error', attention: true },
  disconnected: { label: 'Not connected', attention: false },
};

/** The primary action a row offers, derived from its status. */
type RowAction = 'connect' | 'reconnect' | 'disconnect';

function rowAction(status: BadgeTone): RowAction {
  if (status === 'connected') return 'disconnect';
  if (status === 'expired' || status === 'error' || status === 'notSyncing') return 'reconnect';
  return 'connect';
}

const SAMSUNG_NOTE =
  'Samsung Health shares its data through Health Connect, so this row shows the Health Connect connection.';

/** A twin that only keeps room: readers and touches pass it by. */
const UNSEEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' } as const;

const ACTION_LABEL: Record<RowAction, string> = {
  connect: 'Connect',
  reconnect: 'Reconnect',
  disconnect: 'Disconnect',
};

// ─── Relative time ─────────────────────────────────────────────────────────────

/**
 * Humanize an ISO timestamp into a short relative string ("12m ago", "3h ago",
 * "2d ago"). No date-fns dependency (CFG owns package.json), so this is a tiny
 * self-contained formatter. Returns null for nullish/invalid inputs so the row
 * can omit the chip rather than render "Invalid Date".
 */
export function relativeTime(iso: string | null, now: number = Date.now()): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const diffMs = now - t;
  if (diffMs < 0) return 'just now';
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  const wk = Math.floor(day / 7);
  if (wk < 5) return `${wk}w ago`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}mo ago`;
  const yr = Math.floor(day / 365);
  return `${yr}y ago`;
}

// ─── Row view-model ────────────────────────────────────────────────────────────

interface ProviderRow {
  provider: WearableProvider;
  status: BadgeTone;
  lastSyncedAt: string | null;
}

/**
 * AUDIT-11-125: true when this phone can connect the provider itself: Apple
 * Health on an iPhone, Health Connect (and Samsung Health, which shares
 * through it) on Android. The cloud services in the catalog (Garmin, Oura,
 * WHOOP, ...) are not switched on for launch, so offering Connect for them, or
 * for the other platform's store, only ever ended in "isn't switched on yet".
 */
function connectableHere(
  provider: WearableProvider,
  here: WearableProvider | null,
  cloud: ReadonlySet<WearableProvider>,
): boolean {
  // B-WEARLIST-125: a cloud tracker is offered once the server lists it as
  // connectable (switch on, keys set); an older server lists none.
  if (cloud.has(provider)) return true;
  if (here == null) return false;
  if (provider === here) return true;
  return here === 'HEALTH_CONNECT' && provider === 'SAMSUNG_HEALTH';
}

const NO_CLOUD: ReadonlySet<WearableProvider> = new Set<WearableProvider>();

/**
 * Build the flat row list: the sources this phone can connect, plus any other
 * provider the person already has a connection for (so it can still be
 * reconnected or disconnected), enriched with the connection status.
 * Connected/expired/error rows sort first (they need attention or are
 * active); not-connected rows follow. Within a tier, alphabetical by display
 * name for stable ordering.
 */
export function buildRows(
  connections: WearableConnection[],
  local?: { provider: WearableProvider; connectionId: string | null } | null,
  here: WearableProvider | null = deviceSourceForPlatform(),
  cloud: ReadonlySet<WearableProvider> = NO_CLOUD,
): ProviderRow[] {
  const byProvider = new Map<WearableProvider, WearableConnection>();
  for (const c of connections) {
    // If multiple rows exist for a provider (re-links), keep the most recent.
    const existing = byProvider.get(c.provider);
    if (!existing || Date.parse(c.updated_at) > Date.parse(existing.updated_at)) {
      byProvider.set(c.provider, c);
    }
  }

  const rowFor = (provider: WearableProvider): ProviderRow => {
    const conn = byProvider.get(provider);
    let status: BadgeTone = conn ? badgeTone(conn.status) : 'disconnected';
    if (
      status === 'connected' &&
      local != null &&
      local.provider === provider &&
      (provider === 'APPLE_HEALTHKIT' || provider === 'HEALTH_CONNECT') &&
      isConnectedButNotSyncingHere(provider, connections, local.connectionId)
    ) {
      status = 'notSyncing';
    }
    return {
      provider,
      status,
      lastSyncedAt: conn?.last_synced_at ?? null,
    };
  };
  // B-364-1: Samsung Health has no connection of its own (it shares through
  // Health Connect), so its row mirrors the Health Connect row: the same
  // status, sync time and action. A stored SAMSUNG_HEALTH row is never shown
  // as an active source.
  const rows: ProviderRow[] = WEARABLE_PROVIDERS.map((provider) =>
    provider === 'SAMSUNG_HEALTH' ? { ...rowFor('HEALTH_CONNECT'), provider } : rowFor(provider),
  ).filter((row) => row.status !== 'disconnected' || connectableHere(row.provider, here, cloud));

  const tier = (s: BadgeTone): number =>
    s === 'connected' ? 0 : s === 'error' || s === 'expired' || s === 'notSyncing' ? 1 : 2;

  return rows.sort((a, b) => {
    const ta = tier(a.status);
    const tb = tier(b.status);
    if (ta !== tb) return ta - tb;
    return configFor(a.provider).displayName.localeCompare(
      configFor(b.provider).displayName,
    );
  });
}

// ─── Row component ─────────────────────────────────────────────────────────────

interface ConnectionRowProps {
  row: ProviderRow;
  first: boolean;
  disconnecting: boolean;
  onConnect: (provider: WearableProvider) => void;
  onDisconnect: (provider: WearableProvider) => void;
}

/**
 * One row of the card: the source name with its one action, an outlined button
 * and never a filled box; under them, over the full width, what it brings in,
 * its status as a word and when it last synced. On a narrow phone or with
 * large text the button goes under the words.
 *
 * To a screen reader the words are one stop (the name, the state, the rest) and
 * the button is the next. Readers go by the place on the glass, so the button
 * beside the name is not inside that stop: its line lies over the name's line,
 * and each of the two keeps the other's room with an unseen twin.
 */
function ConnectionRow({
  row,
  first,
  disconnecting,
  onConnect,
  onDisconnect,
}: ConnectionRowProps) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.15;
  const config = configFor(row.provider);
  const status = STATUS_TEXT[row.status];
  const action = rowAction(row.status);
  const synced = relativeTime(row.lastSyncedAt);
  const benefit = cloudBenefit(row.provider);
  // A connected source that has not synced yet says so (it has no time to show).
  const syncLine =
    synced != null ? `Last synced ${synced}` : row.status === 'connected' ? 'No sync yet' : null;
  const statusColor = status.attention
    ? semantic.warning.fg
    : row.status === 'connected'
      ? sc.textPrimary
      : colors.graphite;

  const notes = [
    ...(row.status === 'notSyncing' ? [notSyncingHereCopy(config.displayName)] : []),
    ...(row.provider === 'SAMSUNG_HEALTH' ? [SAMSUNG_NOTE] : []),
  ];
  const spoken = [[config.displayName, status.label, syncLine].filter(Boolean).join(', '), benefit, ...notes]
    .filter((line): line is string => !!line)
    .map((line) => line.replace(/\.?$/, '.'))
    .join(' ');

  const handlePress = useCallback(() => {
    if (action === 'disconnect') onDisconnect(row.provider);
    else onConnect(row.provider);
  }, [action, row.provider, onConnect, onDisconnect]);

  const face = disconnecting ? (
    <ActivityIndicator size="small" color={sc.accentText} />
  ) : (
    <Text style={[styles.actionText, { color: sc.accentText }]}>
      {ACTION_LABEL[action]}
    </Text>
  );
  const button = (
    <HapticPressable
      intent="light"
      onPress={handlePress}
      disabled={disconnecting}
      accessibilityRole="button"
      accessibilityState={{ disabled: disconnecting, busy: disconnecting }}
      accessibilityLabel={`${ACTION_LABEL[action]} ${config.displayName}`}
      style={({ pressed }) => [styles.action, stacked && styles.actionStacked, { borderColor: sc.accent, opacity: pressed ? 0.6 : 1 }]}
    >
      {face}
    </HapticPressable>
  );

  return (
    <View
      style={[styles.row, !first && { borderTopColor: sc.border, borderTopWidth: StyleSheet.hairlineWidth }]}
      testID={`connection-row-${row.provider}`}
    >
      <LetterTile name={config.displayName} />
      <View style={styles.rowMain}>
        <View style={styles.rowWords} accessible accessibilityLabel={spoken}>
          <View style={styles.rowHead}>
            <Text style={[styles.rowName, { color: sc.textPrimary }]}>{config.displayName}</Text>
            {stacked ? null : <View {...UNSEEN} style={[styles.action, styles.unseen]}>{face}</View>}
          </View>
          {benefit != null && <Text style={healthText.small}>{benefit}</Text>}
          <View style={styles.rowMeta}>
            {row.status !== 'disconnected' && (
              <View
                importantForAccessibility="no"
                style={[
                  styles.mark,
                  { backgroundColor: status.attention ? semantic.warning.fg : sc.accent },
                ]}
              />
            )}
            <Text style={[styles.status, { color: statusColor }]}>{status.label}</Text>
            {syncLine != null && (
              <Text style={[healthText.small, styles.synced]}>{syncLine}</Text>
            )}
          </View>
          {notes.map((line) => (
            <Text key={line} style={healthText.small}>{line}</Text>
          ))}
        </View>
        {stacked ? button : (
          <View style={[styles.rowHead, styles.over]} pointerEvents="box-none">
            <Text {...UNSEEN} style={[styles.rowName, styles.unseen]}>{config.displayName}</Text>
            {button}
          </View>
        )}
      </View>
    </View>
  );
}

// ─── Screen ────────────────────────────────────────────────────────────────────

export default function ConnectionsScreen() {
  const { data, isLoading, isError, error, refetch, isRefetching } =
    useWearableConnections();
  const disconnect = useDisconnectProvider();
  const { semanticColors: sc } = useTheme();
  // The More stack hides the native header: a back chevron like the references
  // (operator 18:33). Context, not useNavigation, so it renders outside a navigator.
  const navigation = React.useContext(NavigationContext);
  const topBar = (
    <HealthBar onBack={navigation?.canGoBack() ? () => navigation.goBack() : undefined} testID="connections-top-back" />
  );

  const [sheetProvider, setSheetProvider] = useState<WearableProvider | null>(
    null,
  );
  const [sheetVisible, setSheetVisible] = useState(false);
  const [returnTicket, setReturnTicket] = useState<string | null>(null);

  // A6 (AUTHB-05): a cloud tracker's return link opened the app here (Android
  // can hand it to the app instead of the sign-in window, also after a
  // restart): open that tracker's sheet, which finishes the link.
  const route = React.useContext(NavigationRouteContext);
  const returned = route?.params as { ticket?: string; provider?: string } | undefined;
  useEffect(() => {
    const ticket = returned?.ticket;
    const provider = WEARABLE_PROVIDERS.find((p) => p === returned?.provider);
    if (!ticket) return;
    navigation?.setParams({ ticket: undefined, provider: undefined, status: undefined });
    if (provider == null || isOnDeviceProvider(provider) || returnTicketClaimed(ticket)) return;
    setSheetProvider(provider);
    setSheetVisible(true);
    setReturnTicket(ticket);
  }, [returned?.ticket, returned?.provider, navigation]);

  // S14 B-317-5: app storage only (no health store read) — does THIS phone
  // sync the platform source for the signed-in person?
  const deviceSource = deviceSourceForPlatform();
  const localAuth = useLocalOnDeviceAuthorization(deviceSource);
  const local = useMemo(
    () =>
      deviceSource != null && localAuth.data != null
        ? { provider: deviceSource, connectionId: localAuth.data.connectionId }
        : null,
    [deviceSource, localAuth.data],
  );
  const cloud = useConnectableCloudProviders();
  // FW-BODY U10: the Connect and Disconnect lines name a coach only when there is one.
  const coachless = useCoachlessClient();
  const rows = useMemo(
    () => buildRows(data ?? [], local, deviceSource, cloud),
    [data, local, deviceSource, cloud],
  );
  // REDO-DEVICES-133: sources in use first, then the ones this phone can add.
  const inUse = useMemo(() => rows.filter((r) => r.status !== 'disconnected'), [rows]);
  const available = useMemo(() => rows.filter((r) => r.status === 'disconnected'), [rows]);

  const openConnect = useCallback((provider: WearableProvider) => {
    setSheetProvider(provider);
    setSheetVisible(true);
  }, []);

  const closeSheet = useCallback(() => {
    setSheetVisible(false);
    setSheetProvider(null);
    setReturnTicket(null);
  }, []);

  // S14 round 4b (C-317-4): Disconnect asks first. Cancel is the default;
  // a failure keeps the dialog open with coded copy.
  const [confirmProvider, setConfirmProvider] = useState<WearableProvider | null>(null);
  const [disconnectError, setDisconnectError] = useState<{
    text: string;
    canRetry: boolean;
  } | null>(null);

  const handleDisconnect = useCallback((provider: WearableProvider) => {
    setDisconnectError(null);
    setConfirmProvider(provider);
  }, []);

  const cancelDisconnect = useCallback(() => {
    setConfirmProvider(null);
    setDisconnectError(null);
  }, []);

  const confirmDisconnect = useCallback(() => {
    if (confirmProvider == null) return;
    const provider = confirmProvider;
    const name = configFor(provider).displayName;
    setDisconnectError(null);
    // For the Samsung Health row the hook disconnects Health Connect (B-364-1).
    disconnect.mutate(provider, {
      onSuccess: () => {
        setConfirmProvider(null);
      },
      onError: (err: unknown) => {
        // Sol B-362-6: the account changed first and nothing was sent; nothing to report.
        if (isOnDeviceStop(err)) {
          setConfirmProvider(null);
          return;
        }
        const failure = disconnectFailureMessage(err, name);
        if (failure.kind === 'already') {
          setConfirmProvider(null);
          void refetch();
          return;
        }
        setDisconnectError({ text: failure.text, canRetry: failure.kind === 'retry' });
      },
    });
  }, [confirmProvider, disconnect, refetch]);

  if (isLoading) {
    return (
      <Screen edges={['top']} testID="connections-loading" header={topBar} contentStyle={healthContent}>
        <Header />
        <View style={healthBody}>
          <HealthCard>
            <QuietLoading label="Loading your connections" rows={3} />
          </HealthCard>
        </View>
      </Screen>
    );
  }

  if (isError) {
    return (
      <Screen edges={['top']} testID="connections-error" header={topBar} contentStyle={healthContent}>
        <Header />
        <View style={healthBody}>
          <HealthCard>
            <QuietError
              layout="inline"
              message={loadFailureLine(error)}
              onRetry={() => void refetch()}
              retryHint="Loads your connections again"
              testID="connections-error-state"
            />
          </HealthCard>
        </View>
      </Screen>
    );
  }

  const renderRows = (list: ProviderRow[]) =>
    list.map((item, index) => (
      <ConnectionRow
        key={item.provider}
        row={item}
        first={index === 0}
        disconnecting={disconnect.isPending && disconnect.variables === item.provider}
        onConnect={openConnect}
        onDisconnect={handleDisconnect}
      />
    ));

  return (
    <Screen
      edges={['top']}
      testID="connections"
      header={topBar}
      contentStyle={healthContent}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          tintColor={sc.textOnAccent}
        />
      }
    >
      <Header />
      <View style={healthBody}>
        {inUse.length > 0 && (
          <View testID="connections-in-use">
            <Overline accessibilityRole="header" style={styles.section}>In use</Overline>
            <HealthCard style={styles.card}>{renderRows(inUse)}</HealthCard>
          </View>
        )}
        {available.length > 0 && (
          <View testID="connections-available">
            <Overline accessibilityRole="header" style={styles.section}>Available to connect</Overline>
            <HealthCard style={styles.card}>{renderRows(available)}</HealthCard>
          </View>
        )}
        {rows.length === 0 && (
          <HealthCard>
            <Text style={healthText.small}>
              No health source can connect on this device.
            </Text>
          </HealthCard>
        )}
      </View>
      <ConnectProviderSheet
        provider={sheetProvider}
        visible={sheetVisible}
        onClose={closeSheet}
        onConnected={closeSheet}
        coachless={coachless}
        returnTicket={returnTicket}
      />
      <DisconnectConfirmDialog
        provider={confirmProvider}
        name={confirmProvider != null ? configFor(confirmProvider).displayName : ''}
        visible={confirmProvider != null}
        pending={disconnect.isPending}
        errorText={disconnectError?.text ?? null}
        canRetry={disconnectError?.canRetry ?? true}
        onCancel={cancelDisconnect}
        onConfirm={confirmDisconnect}
        coachless={coachless}
      />
    </Screen>
  );
}

/** The failed-load line: says what failed; "check your connection" only when nothing answered. */
function loadFailureLine(err: unknown): string {
  return loadFailureMessage(err, 'Your connections');
}

/** Title stack: the same words as the More row that opens this screen. */
function Header() {
  return (
    <HealthMasthead
      eyebrow="Health data"
      title="Connected devices"
      line="Manage the apps and devices that feed your health data."
      testID="connections-masthead"
    />
  );
}

const styles = StyleSheet.create({
  section: {
    color: colors.graphite,
    marginLeft: spacing.xs,
    marginBottom: 10,
  },
  card: {
    paddingVertical: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    minHeight: layout.rowMinHeight,
    paddingVertical: spacing.lg,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowWords: {
    gap: 2,
  },
  over: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  unseen: {
    opacity: 0,
  },
  rowName: {
    flex: 1,
    ...typography.bodyMd,
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 2,
    marginTop: 2,
  },
  mark: {
    width: 6,
    height: 6,
    borderRadius: radius.chip,
  },
  status: {
    ...typography.bodySmall,
    fontFamily: 'Inter_500Medium',
  },
  synced: {
    fontVariant: ['tabular-nums'],
  },
  action: {
    minHeight: layout.touchMin,
    minWidth: layout.touchMin,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionStacked: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
  },
  actionText: {
    ...typography.bodyMd,
    fontSize: 14,
    lineHeight: 20,
  },
});
