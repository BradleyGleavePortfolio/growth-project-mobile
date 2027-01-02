/**
 * CoachInvitesScreen — Email Pipeline v1.
 *
 * Coach-only invite-code list with delivery surface. Mounts a list of
 * invites from `GET /coach/invite-codes`, filter chips, and per-row
 * actions:
 *   - Resend (PENDING only; gracefully hidden if backend lacks the route)
 *   - Copy invite link
 *   - Revoke (with confirm dialog)
 *
 * The legacy InviteCodesScreen is preserved unchanged so existing
 * navigate('InviteCodes') deep links continue to resolve. This screen
 * is the v1 successor — it surfaces the per-recipient email status the
 * legacy code-centric view doesn't.
 *
 * Style C (K1, COACH-INVITES-C-M): the green top with the filters, a white card per invite.
 * Until Get paid is finished no invite is sent again or copied; Revoke stays (INVITE-STRIPE-STOP-M).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { invitesApi } from '../../api/invites';
import { buildInviteUniversalLink } from '../../utils/deepLink';
import type {
  EmailStatus,
  Invite,
  InviteListFilter,
  InviteStatus,
} from '../../types/invites';
import FinishGetPaid from '../../components/coach/setup/FinishGetPaid';
import { useComeBack } from '../../hooks/useComeBack';
import { useShareStop } from '../../lib/coachSetup/shareStop';
import { useTheme } from '../../theme/ThemeProvider';
import { errorMessage } from '../../types/common';
import { mediumTap, successTap, warningTap } from '../../utils/haptics';
import { QuietError, QuietLoading, loadFailureMessage } from '../../ui/states/QuietStates';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ClientsStackParamList } from '../../navigation/CoachNavigator';
import { Screen } from '../../ui';
import { useScreenInsets } from '../../ui/layout/Screen';
import { StyleCEmpty } from '../../ui/layout/StyleCPage';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { PageTitle, PullGround } from './CoachCodesScreen';
import { Masthead, mealStyles } from './meals/mealUi';

const FILTERS: InviteListFilter[] = ['all', 'pending', 'accepted', 'expired'];
/** "All" is 40 wide at normal text and 37 at an iPhone's smallest: a thumb gets the rest of its 44 out of the gap of 8 at its right, never from the next filter. */
const FILTER_SLOP = { right: 7 };

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diffMs = Date.now() - then;
  const day = 24 * 60 * 60 * 1000;
  if (diffMs < 60_000) return 'just now';
  if (diffMs < 60 * 60_000) {
    const m = Math.round(diffMs / 60_000);
    return `${m}m ago`;
  }
  if (diffMs < day) {
    const h = Math.round(diffMs / (60 * 60_000));
    return `${h}h ago`;
  }
  const d = Math.round(diffMs / day);
  return `${d}d ago`;
}

function statusLabel(s: InviteStatus): string {
  switch (s) {
    case 'PENDING':
      return 'Pending';
    case 'ACCEPTED':
      return 'Accepted';
    case 'EXPIRED':
      return 'Expired';
    case 'REVOKED':
      return 'Revoked';
  }
}

const KNOWN_EMAIL_STATUSES: ReadonlyArray<EmailStatus> = [
  'QUEUED',
  'SENT',
  'DELIVERED',
  'BOUNCED',
  'FAILED',
];

function toEmailStatus(value: string | null | undefined): EmailStatus | null {
  if (!value) return null;
  const upper = value.toUpperCase();
  return (KNOWN_EMAIL_STATUSES as ReadonlyArray<string>).includes(upper)
    ? (upper as EmailStatus)
    : null;
}

function emailStatusLabel(s: EmailStatus): string {
  switch (s) {
    case 'QUEUED':
      return 'Queued';
    case 'SENT':
      return 'Sent';
    case 'DELIVERED':
      return 'Delivered';
    case 'BOUNCED':
      return 'Bounced';
    case 'FAILED':
      return 'Failed';
  }
}

// R27 — typed navigation. `CoachInvites` is mounted under the
// `ClientsStack` native-stack navigator (see `src/navigation/CoachNavigator.tsx`).
// Typing the prop against `ClientsStackParamList` makes every
// `navigation.navigate(...)` here compile-time checked against that
// stack's routes.
type CoachInvitesNavigationProp = NativeStackNavigationProp<
  ClientsStackParamList,
  'CoachInvites'
>;

export default function CoachInvitesScreen({
  navigation,
}: {
  navigation: CoachInvitesNavigationProp;
}) {
  const { colors, semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  const { state: share, again } = useShareStop(navigation);
  const waits = share === 'checking';

  const [invites, setInvites] = useState<Invite[]>([]);
  const [filter, setFilter] = useState<InviteListFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /**
   * Tri-state per backend support: `null` = unknown, `true` = endpoint
   * works, `false` = endpoint returned 404. Once we know the backend
   * doesn't implement resend we hide the affordance for every row.
   */
  const [resendSupported, setResendSupported] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await invitesApi.listInvites('all');
      // A code without an address was never mailed: it stands on the page of the codes.
      setInvites(next.filter((i) => i.clientEmail));
      setLoadError(null);
    } catch (err) {
      // QA-COACH-STATES-131: words only; the connection is named only when
      // the request got no answer, and server text is never shown.
      setLoadError(loadFailureMessage(err, 'Your invites'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Try again shows the loading skeleton while the list reloads.
  const retry = useCallback(() => {
    setLoading(true);
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    again();
    await load();
    setRefreshing(false);
  }, [again, load]);

  const filtered = useMemo(() => {
    if (filter === 'all') return invites;
    const target: InviteStatus =
      filter === 'pending'
        ? 'PENDING'
        : filter === 'accepted'
          ? 'ACCEPTED'
          : 'EXPIRED';
    return invites.filter((i) => i.status === target);
  }, [invites, filter]);

  // Back on the page (from the bulk invite or another tab): read again. Rows stay while it runs; "No invites" is not said meanwhile.
  useComeBack(navigation, filtered.length === 0 ? retry : () => void load());

  const setStatus = useCallback((id: string, status: InviteStatus) => {
    setInvites((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
  }, []);

  const handleResend = useCallback(
    async (invite: Invite) => {
      mediumTap();
      if (!invite.clientEmail) {
        Alert.alert(
          'No recipient',
          'This invite is missing an email address. Use "Copy link" to share it directly.',
        );
        return;
      }
      try {
        const result = await invitesApi.resendInvite(
          invite.id,
          invite.clientEmail,
        );
        if (!result.supported) {
          // The send route is live; a 404 means this invite is no longer on
          // the coach's account (AUDIT-17-125).
          Alert.alert(
            'Invite not found',
            'This invite is no longer on your account. Your list is refreshing.',
          );
          void load();
          return;
        }
        setResendSupported(true);
        // A 200 is not proof an email went out (AUDIT-17-125): only `sent`
        // (or the dev `logged` transport) is a resend.
        if (result.emailStatus === 'skipped') {
          Alert.alert(
            'No new email sent',
            `An invite email already went to ${invite.clientEmail}, so no new email was sent. Use "Copy link" to send the invite yourself.`,
          );
          return;
        }
        if (result.emailStatus === 'failed') {
          Alert.alert(
            'Email not sent',
            `The invite email to ${invite.clientEmail} did not send. Use "Copy link" to send the invite yourself, or try again in a few minutes.`,
          );
          return;
        }
        successTap();
        Alert.alert('Invite re-sent', `Invite re-sent to ${invite.clientEmail}.`);
      } catch (err) {
        console.error(
          'CoachInvitesScreen: resend failed',
          errorMessage(err),
        );
        const { status, data } = (err as { response?: { status?: number; data?: { message?: unknown } } })?.response ?? {};
        if (status === 400 && /revoked/i.test(String(data?.message))) {
          Alert.alert(
            'Resend did not go through',
            'This invite was revoked, so no email was sent. Your list is refreshing.',
          );
          setStatus(invite.id, 'REVOKED');
          void load();
        } else if (status !== undefined) {
          Alert.alert(
            'Email not sent',
            `The invite email to ${invite.clientEmail} did not send. Use "Copy link" to send the invite yourself, or try again in a few minutes.`,
          );
        } else {
          Alert.alert(
            'Resend did not go through',
            'The invite email was not sent. Check your connection and try again.',
          );
        }
      }
    },
    [load, setStatus],
  );

  const handleCopyLink = useCallback(async (invite: Invite) => {
    mediumTap();
    const url = buildInviteUniversalLink(invite.code);
    await Clipboard.setStringAsync(url);
    Alert.alert('Copied', 'Invite link copied to clipboard.');
  }, []);

  const handleRevoke = useCallback((invite: Invite) => {
    Alert.alert(
      'Revoke invite?',
      `Revoke invite for ${invite.clientEmail || invite.code}? They can no longer accept it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            warningTap();
            try {
              await invitesApi.revokeInvite(invite.id);
              setStatus(invite.id, 'REVOKED');
            } catch (err) {
              const status = (err as { response?: { status?: number } })
                ?.response?.status;
              if (status === 409) {
                // P0-4: 409 means the invite was already accepted by someone
                // else between our list-load and the revoke. Refresh the
                // list so the UI shows the new ACCEPTED status, not a
                // misleading "Unknown error".
                Alert.alert(
                  'Already accepted',
                  'This invite was already accepted by someone else. Refreshing your list.',
                );
                setStatus(invite.id, 'ACCEPTED');
                void load();
              } else {
                Alert.alert(
                  'Revoke failed',
                  'Could not revoke this invite. Please try again.',
                );
              }
            }
          },
        },
      ],
    );
  }, [load, setStatus]);

  const card = [styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }];
  const sign = (icon: 'refresh-outline' | 'link-outline' | 'close-circle-outline', label: string, onPress: () => void, testID: string, disabled = false) => (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.sign, disabled && styles.waits, pressed && mealStyles.pressed]} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <View style={[styles.disc, { backgroundColor: sc.surface.sage }]}>
        <Ionicons name={icon} size={18} color={icon === 'close-circle-outline' ? colors.error : sc.accentText} />
      </View>
    </Pressable>
  );

  const top = (
    <Masthead
      title={(
        <PageTitle
          title="Invites"
          onBack={() => navigation.goBack()}
          backLabel="Go back"
          trailing={(
            <Pressable onPress={() => navigation.navigate('BulkInvite')} style={({ pressed }) => [styles.add, pressed && mealStyles.pressed]} accessibilityRole="button" accessibilityLabel="Bulk invite" testID="coach-invites-bulk-cta">
              <Ionicons name="add" size={26} color={sc.textOnAccent} />
            </Pressable>
          )}
        />
      )}
    >
      {/* The look of mealUi's Chips; its roles and spoken words are others. */}
      <View style={mealStyles.chips}>
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <Pressable
              key={f}
              accessibilityRole="button"
              accessibilityLabel={`Filter ${f}`}
              accessibilityState={{ selected: active }}
              onPress={() => setFilter(f)}
              hitSlop={FILTER_SLOP}
              style={({ pressed }) => [
                mealStyles.chip,
                styles.chip,
                { borderColor: active ? sc.bgSurface : sc.data.plannedOnDark, backgroundColor: active ? sc.bgSurface : 'transparent' },
                pressed && mealStyles.pressed,
              ]}
              testID={`coach-invites-filter-${f}`}
            >
              <Text style={[active ? typography.bodyMd : typography.body, styles.chipText, { color: active ? sc.textPrimary : sc.textOnAccent }]}>
                {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Masthead>
  );

  // The Masthead pads the clock; the tab bar owns the bottom.
  return (
    <View style={styles.fill}>
      <PullGround />
      <Screen edges={[]} scroll={false} style={styles.clear} contentStyle={styles.body} testID="coach-invites">
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              // Under the clock on an iPhone and over the green top, as on Clients; Android draws the spinner on a white disc of its own.
              progressViewOffset={insets.top}
              style={styles.spinner}
              tintColor={sc.textOnAccent}
              colors={[sc.accent]}
            />
          }
          contentContainerStyle={[styles.list, { backgroundColor: sc.bgPrimary }]}
          ListHeaderComponent={<>{top}{share === 'stop' ? <FinishGetPaid navigation={navigation} style={styles.stop} /> : null}</>}
          ListHeaderComponentStyle={styles.top}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <View style={card}><QuietLoading label="Loading invites" rows={6} testID="coach-invites-loading" /></View>
            ) : loadError !== null ? (
              <View style={card}>
                <QuietError
                  message={loadError}
                  onRetry={retry}
                  retryHint="Loads your invites again"
                  testID="coach-invites-error-state"
                />
              </View>
            ) : (
              <View testID="coach-invites-empty">
                <StyleCEmpty icon="mail-outline" title="No invites" subtitle="Send your first invite from the bulk-invite screen." />
              </View>
            )
          }
          renderItem={({ item }) => {
            const isPending = item.status === 'PENDING';
            const showResend = isPending && resendSupported !== false && share !== 'stop';
            const emailStatus = toEmailStatus(item.lastEmailStatus);
            return (
              <View style={[card, styles.row]} testID={`invite-row-${item.id}`}>
                <Text style={[styles.email, { color: sc.textPrimary }]}>{item.clientEmail}</Text>
                {/* The words and the signs side by side; when both do not fit, the signs take the next line. */}
                <View style={styles.under}>
                  <View style={styles.words}>
                    <View style={[styles.pill, { borderColor: isPending || item.status === 'ACCEPTED' ? sc.accent : sc.border }]}>
                      <Text style={[styles.small, styles.status, (isPending || item.status === 'ACCEPTED') && { color: sc.accentText }]}>{statusLabel(item.status)}</Text>
                    </View>
                    {emailStatus ? (
                      <Text style={[styles.small, (emailStatus === 'BOUNCED' || emailStatus === 'FAILED') && { color: colors.error }]}>{emailStatusLabel(emailStatus)}</Text>
                    ) : null}
                    <Text style={styles.small}>{formatRelative(item.createdAt)}</Text>
                  </View>
                  <View style={styles.signs}>
                    {showResend ? sign('refresh-outline', 'Resend invite', () => void handleResend(item), `invite-resend-${item.id}`, waits) : null}
                    {share !== 'stop' ? sign('link-outline', 'Copy invite link', () => void handleCopyLink(item), `invite-copy-${item.id}`, waits) : null}
                    {isPending ? sign('close-circle-outline', 'Revoke invite', () => handleRevoke(item), `invite-revoke-${item.id}`) : null}
                  </View>
                </View>
              </View>
            );
          }}
        />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clear: { backgroundColor: 'transparent' },
  body: { paddingHorizontal: 0, paddingBottom: 0 },
  list: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  top: { marginBottom: spacing.md },
  stop: { marginTop: spacing.md },
  waits: { opacity: 0.5 },
  spinner: { zIndex: 1 },
  add: { width: layout.touchMin, height: layout.touchMin, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  // Narrower than mealUi's chips, so that the four stay on one line from 360 wide.
  chip: { paddingHorizontal: 10 },
  chipText: { fontSize: 15, lineHeight: 22 },
  card: { paddingHorizontal: spacing.lg, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card },
  // The widest words ("Delivered", "59m ago") and the three signs need 301 of the 302 points a phone 375 wide has here.
  row: { paddingTop: 8, paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  email: { ...typography.bodyMd, lineHeight: 22 },
  under: { minHeight: layout.touchMin, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }, // as high as its signs, also with none
  words: { flexGrow: 1, flexShrink: 0, maxWidth: '100%', marginVertical: 3, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5 },
  small: { fontFamily: voiceFaces.regular, fontSize: 12, lineHeight: 18, letterSpacing: -0.1, color: palette.graphite },
  status: { fontFamily: voiceFaces.semibold },
  pill: { paddingHorizontal: 6, paddingVertical: 1, borderWidth: 1, borderRadius: radius.chip },
  signs: { flexDirection: 'row', flexShrink: 0, marginLeft: 'auto', marginRight: -6 },
  sign: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 32, height: 32, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
});

// Exported for tests.
export const __test = { formatRelative, statusLabel, emailStatusLabel };
