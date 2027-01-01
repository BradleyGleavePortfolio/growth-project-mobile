/**
 * CoachPackageSubscribersScreen — list of clients subscribed to a package.
 *
 * Wires GET /v1/coach/packages/:id/subscribers. Renders subscriber state
 * (active / past_due / canceled / trialing) honestly — no fake "all paid"
 * banner if the backend reports a past-due row.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase, RouteProp } from '@react-navigation/native';

import { coachPackagesApi, PackagePieces, PackageSubscribersResponse, PackageSubscriber } from '../../../api/packagesApi';
import { errorMessage, errorStatus } from '../../../types/common';
import { useTheme } from '../../../theme/ThemeProvider';
import type { SemanticTokens, Tokens } from '../../../theme/tokens';
import { formatCurrencyCents } from '../../../utils/currency';
import { Screen } from '../../../ui';
import { useScreenInsets } from '../../../ui/layout/Screen';
import GreenBack from '../../../components/coach/GreenBack';
import { colors, layout, radius, typography } from '../../../theme/tokens';
import { Masthead, mealStyles } from '../meals/mealUi';

type ParamList = {
  CoachPackageSubscribers: { packageId: string; title: string };
};

interface Props {
  navigation: NavigationProp<ParamListBase>;
  route: RouteProp<ParamList, 'CoachPackageSubscribers'>;
}

const STATUS_COPY: Record<PackageSubscriber['status'], { label: string; tone: 'ok' | 'attention' | 'muted' }> = {
  active: { label: 'Active', tone: 'ok' },
  trialing: { label: 'Trial', tone: 'ok' },
  past_due: { label: 'Past due', tone: 'attention' },
  canceled: { label: 'Canceled', tone: 'muted' },
  paid: { label: 'Paid', tone: 'ok' },
  granted: { label: 'Access granted', tone: 'ok' },
  pending: { label: 'Not paid yet', tone: 'muted' },
  payment_failed: { label: 'Payment failed', tone: 'attention' },
  expired: { label: 'Checkout not finished', tone: 'muted' },
  revoked: { label: 'Access revoked', tone: 'muted' },
  refunded: { label: 'Refunded', tone: 'muted' },
  unknown: { label: 'Status from TGP', tone: 'muted' },
};

/**
 * COACH-NET-M: without access, these never had any, so the line does not mention it, unless the
 * server says access was given before (PLANS-REREAD-M: a payment that failed after it).
 */
const NEVER_HAD_ACCESS: ReadonlySet<PackageSubscriber['status']> = new Set([
  'pending', 'expired', 'payment_failed',
]);
const neverHadAccess = (s: PackageSubscriber): boolean =>
  // A free or prepaid place that waits for the client's yes: access was never given.
  s.rawStatus === 'pending_consent' ||
  (NEVER_HAD_ACCESS.has(s.status) && !(s.status === 'payment_failed' && s.hadAccess));

/** The parts of a date hold together: a line breaks before it, and no year stands alone (#203-E194). */
function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).replace(/ /g, '\u00a0');
}

/** START-SELF: what the client was given of the package, by name; then what could not be given and what was left out. */
export function piecesLines(p: PackagePieces | undefined): { text: string; failed?: true }[] {
  if (!p) return [];
  // The same name once: "message (3)". "check-in" never breaks over two lines.
  const say = (before: string, names: string[], end = '') => names.length === 0 ? '' : `${before}: ${[...new Set(names)].map((name) => {
    const n = names.filter((other) => other === name).length;
    return n > 1 ? `${name} (${n})` : name;
  }).join(', ').replace(/-/g, '\u2011')}${end}`;
  return [
    { text: [say('Given', p.given, '.'), say('To come', p.coming, '.')].filter(Boolean).join(' ') },
    { text: say('Could not be given', p.failed), failed: true as const },
    { text: say('Left out, one was running already', p.left_out) },
  ].filter((line) => line.text);
}

export default function CoachPackageSubscribersScreen({ navigation, route }: Props) {
  const { semanticColors, tokens } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors, tokens), [semanticColors, tokens]);
  const clock = useScreenInsets().top;
  const { packageId, title } = route.params;
  const [data, setData] = useState<PackageSubscribersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reading, setReading] = useState(true);

  const load = useCallback(async () => {
    setReading(true);
    setError('');
    setUnavailable(null);
    try {
      const res = await coachPackagesApi.subscribers(packageId);
      setData(res.data);
    } catch (err) {
      if (errorStatus(err) === 404) {
        setUnavailable(
          'This package is no longer available. Go back to Packages and open it again.',
        );
        setData(null);
      } else {
        setError(errorMessage(err, 'Could not load subscribers.'));
      }
    } finally {
      setReading(false);
      setLoading(false);
    }
  }, [packageId]);

  useEffect(() => {
    load();
  }, [load]);

  // This page stays open under another tab: "No subscribers yet" is read again when it comes back, and is not said while
  // that read runs. A page with clients on it is not read again.
  const nobodyYet = data?.subscribers.length === 0;
  useEffect(() => {
    if (!nobodyYet) return undefined;
    return navigation.addListener?.('focus', () => void load());
  }, [nobodyYet, navigation, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const moreInFlight = useRef(false); // a second tap can come before the page is drawn again
  const loadMore = async () => {
    if (data?.nextOffset == null || moreInFlight.current) return;
    moreInFlight.current = true;
    setLoadingMore(true);
    setError('');
    try {
      const res = await coachPackagesApi.subscribers(packageId, data.nextOffset);
      setData({ ...res.data, subscribers: [...data.subscribers, ...res.data.subscribers] });
    } catch (err) {
      setError(errorMessage(err, 'The next clients could not be loaded. Tap Load more to try again.'));
    } finally {
      moreInFlight.current = false;
      setLoadingMore(false);
    }
  };

  const card = [mealStyles.card, styles.ground];
  const active = data?.totalActive == null ? null : String(data.totalActive);
  const mrr = data && data.monthlyRecurringRevenueCents !== null && data.currency
    ? formatCurrencyCents(data.monthlyRecurringRevenueCents, data.currency) : null;
  // Two numbers of one size: 32, or what the longer of them can have in half the page. Half an em is the widest digit.
  const { width, fontScale } = useWindowDimensions();
  const size = Math.min(32, Math.floor((width / 2 - layout.gutter - NUMBER_GAP)
    / (Math.max(active?.length ?? 1, mrr?.length ?? 1) * 0.5 * fontScale)));
  // The green top (shared Masthead) owns the room under the status bar and is the head of the list: it is there from the
  // first moment and scrolls away with the page. A pull shows green above it, never a gap of the page.
  return (
    <Screen edges={[]} scroll={false} contentStyle={styles.body} testID="coach-package-subscribers">
      <FlatList
        ListHeaderComponentStyle={styles.head}
        ListHeaderComponent={
          <Masthead
            // 1.3: a word like "Transformation" stands whole on a 320 pt phone at the largest text.
            title={<Text accessibilityRole="header" numberOfLines={3} maxFontSizeMultiplier={1.3} style={styles.title}>{title}</Text>}
            trailing={<GreenBack onPress={() => navigation.goBack()} />}
          >
            <View style={styles.above} />
            {data ? (
              <View style={styles.numbers}>
                <Figure styles={styles} label="Clients with access" value={active} size={size} />
                <View style={styles.between} />
                <Figure styles={styles} label="MRR" value={mrr} size={size} />
              </View>
            ) : null}
          </Masthead>
        }
        data={data?.subscribers ?? []}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.content}
        ListFooterComponent={
          <View>
            {error && data?.subscribers.length ? <Text style={styles.moreError}>{error}</Text> : null}
            {data?.nextOffset != null ? (
              <TouchableOpacity onPress={() => void loadMore()} disabled={loadingMore} style={styles.more}
                accessibilityRole="button" accessibilityLabel="Load more clients">
                <Text style={styles.moreText}>{loadingMore ? 'Loading clients' : 'Load more clients'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          reading ? (
            <View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }} style={styles.still}>
              {[0, 1, 2].map((i) => <View key={i} style={[card, mealStyles.ghost]} />)}
            </View>
          ) : unavailable ? (
            <View style={[card, styles.emptyCard]}>
              <Ionicons name="construct-outline" size={28} color={semanticColors.accentText} />
              <Text accessibilityRole="header" style={styles.emptyTitle}>Not available</Text>
              <Text style={styles.emptyBody}>{unavailable}</Text>
            </View>
          ) : error ? (
            <View style={card}>
              <Ionicons name="alert-circle-outline" size={28} color={colors.error} />
              <Text style={styles.emptyBody}>{error}</Text>
              <TouchableOpacity onPress={() => void load()} style={[styles.more, styles.again]} accessibilityRole="button" accessibilityLabel="Try again">
                <Text style={styles.moreText}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[card, styles.emptyCard]}>
              <Ionicons name="people-outline" size={28} color={semanticColors.accentText} />
              <Text accessibilityRole="header" style={styles.emptyTitle}>No subscribers yet</Text>
              <Text style={styles.emptyBody}>
                Share this package's link to start enrolling clients.
              </Text>
            </View>
          )
        }
        // Android draws the pull sign around the list, so it is there from the start (off): one that came with the
        // clients would draw the green anew.
        refreshControl={
          loading && Platform.OS === 'ios' ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              enabled={!loading}
              tintColor={semanticColors.textOnAccent}
              progressViewOffset={clock} // the list starts at the top of the glass: the sign turns under the clock
            />
          )
        }
        renderItem={({ item, index }) => {
          const copy = STATUS_COPY[item.status];
          // COACH-INSETS-B3-134 (B29): a missing or unreadable date leaves its
          // part out of the line, never a dash and never "null".
          const started = formatDate(item.startedAt);
          const renews = formatDate(item.nextRenewalAt);
          const access = item.entitlementActive
            ? 'Access active'
            : neverHadAccess(item) ? null : 'Access ended';
          const meta = [
            access,
            started && `Started ${started}`,
            item.cancelAtPeriodEnd ? 'Renewal canceled' : renews && `Renews ${renews}`,
          ].filter(Boolean).join(' \u00b7 ');
          return (
            <View style={[styles.row, index === 0 && styles.firstRow]}>
              <View style={styles.rowTop}>
                <Text style={styles.rowName}>{item.name || item.email || 'Client'}</Text>
                <View
                  style={[
                    styles.pill,
                    copy.tone === 'ok' && styles.pillOk,
                    copy.tone === 'attention' && styles.pillAttention,
                    copy.tone === 'muted' && styles.pillMuted,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      copy.tone === 'ok' && { color: semanticColors.accent },
                      copy.tone === 'attention' && { color: tokens.semantic.warning.fg },
                    ]}
                  >
                    {item.status === 'unknown'
                      ? `Status: ${item.rawStatus.replace(/_/g, ' ')}`
                      : copy.label}
                  </Text>
                </View>
              </View>
              {meta ? <Text style={styles.rowMeta}>{meta}</Text> : null}
              <Text style={styles.rowMeta}>
                Package price {formatCurrencyCents(item.amountCents, item.currency)}
              </Text>
              {piecesLines(item.pieces).map(({ text, failed }) => (
                <Text key={text} style={[styles.rowMeta, failed && styles.rowFailed]}>{text}</Text>
              ))}
            </View>
          );
        }}
      />
    </Screen>
  );
}

/** One of the two numbers in the green, with what it counts. */
function Figure({ styles, value, size, label }: { styles: ReturnType<typeof makeStyles>; value: string | null; size: number; label: string }) {
  return (
    <View style={styles.figure}>
      {value === null ? <Text maxFontSizeMultiplier={1.7} style={styles.noValue}>Not available</Text>
        : <Text style={[styles.value, { fontSize: size }]}>{value}</Text>}
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const NUMBER_GAP = 16;

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    // The list keeps its own 24 pt sides and foot.
    body: { paddingHorizontal: 0, paddingBottom: 0 },
    content: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingBottom: 40 },
    head: { marginBottom: 20 },
    above: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000, backgroundColor: semanticColors.surface.masthead },
    title: { ...typography.h1, fontVariant: ['lining-nums'], color: semanticColors.textOnAccent },
    numbers: { flexDirection: 'row', gap: NUMBER_GAP, marginTop: 10 },
    between: { alignSelf: 'stretch', width: StyleSheet.hairlineWidth, backgroundColor: semanticColors.surface.forestBandLine },
    figure: { flex: 1, gap: 4 },
    value: { ...typography.h1, letterSpacing: 0, fontVariant: ['lining-nums'], color: semanticColors.textOnAccent },
    noValue: { ...typography.bodyMd, marginVertical: 7, color: semanticColors.textOnAccent },
    label: { ...typography.eyebrow, letterSpacing: 1.2, color: semanticColors.textOnMastheadMuted },
    ground: { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.border },
    still: { gap: 12 },
    row: { paddingVertical: 14, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: semanticColors.border },
    firstRow: { borderTopWidth: StyleSheet.hairlineWidth },
    // The state stands at the right of the name, or under it when both do not fit.
    rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },
    rowName: { ...typography.bodyMd, fontFamily: typography.micro.fontFamily, fontWeight: '600', color: semanticColors.textPrimary },
    rowMeta: { ...typography.bodySmall, color: colors.graphite },
    rowFailed: { color: tokens.semantic.warning.fg },
    pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.chip },
    pillOk: { backgroundColor: tokens.brand[50] },
    // On the page these two need an edge to stand out.
    pillAttention: { backgroundColor: tokens.semantic.warning.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: tokens.semantic.warning.border },
    pillMuted: { backgroundColor: semanticColors.bgSurface, borderWidth: StyleSheet.hairlineWidth, borderColor: semanticColors.border },
    pillText: { ...typography.caption, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.graphite },
    more: {
      marginTop: 20,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: semanticColors.accent,
      borderRadius: radius.button,
    },
    again: { marginTop: 4 },
    moreText: { ...typography.bodyMd, color: semanticColors.accent },
    moreError: { ...typography.bodySmall, color: semanticColors.textPrimary, marginTop: 16 },
    emptyCard: { alignItems: 'flex-start' },
    emptyTitle: { ...typography.h2, color: semanticColors.textPrimary },
    emptyBody: { ...typography.body, color: colors.graphite },
  });
