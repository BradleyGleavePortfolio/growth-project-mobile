/**
 * CoachPackagesListScreen — coach's saved offerings (active + archived).
 *
 * Wires GET /v1/coach/packages and a 404 → empty-state branch. When the
 * backend module isn't deployed (PACKAGES_NOT_CONFIGURED), the screen
 * renders an actionable "coming soon" state with the upstream message,
 * never a fake list.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

import { coachPackagesApi, CoachPackage } from '../../../api/packagesApi';
import { errorCode, errorMessage, errorStatus } from '../../../types/common';
import { mediumTap } from '../../../utils/haptics';
import { track } from '../../../lib/analytics';
import { useTheme } from '../../../theme/ThemeProvider';
import type { SemanticTokens, Tokens } from '../../../theme/tokens';
import { formatCurrencyCents } from '../../../utils/currency';
import { Screen } from '../../../ui';
import { layout, radius } from '../../../theme/tokens';

interface Props {
  navigation: NavigationProp<ParamListBase>;
}

interface EmptyConfig {
  // Code stays for telemetry/logs only — never rendered.
  code: string;
  title: string;
  body: string;
}

function packagesConfigCopy(code: string): { title: string; body: string } {
  switch (code) {
    case 'PACKAGES_NOT_CONFIGURED':
      return {
        title: 'Create your first package',
        body: 'Create your first package to get started.',
      };
    default:
      return {
        title: 'Packages unavailable',
        body: 'Packages are not available in this version.',
      };
  }
}

export default function CoachPackagesListScreen({ navigation }: Props) {
  const { semanticColors, tokens } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors, tokens), [semanticColors, tokens]);
  const [items, setItems] = useState<CoachPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [configState, setConfigState] = useState<EmptyConfig | null>(null);
  const [error, setError] = useState('');

  // PACKAGE-CONTENT-M: the page says "No packages yet" only when the newest read has answered so.
  const newestRead = useRef(0);
  const load = useCallback(async () => {
    const read = (newestRead.current += 1);
    setLoading(true);
    setError('');
    setConfigState(null);
    try {
      const res = await coachPackagesApi.list();
      if (read === newestRead.current) setItems(res.data ?? []);
    } catch (err) {
      if (read !== newestRead.current) return;
      const code = errorCode(err);
      const httpCode = errorStatus(err);
      if (httpCode === 404) {
        const resolvedCode = code ?? 'PACKAGES_NOT_CONFIGURED';
        console.warn('[coach-packages] config blocker', resolvedCode);
        setConfigState({ code: resolvedCode, ...packagesConfigCopy(resolvedCode) });
        setItems([]);
      } else {
        setError(errorMessage(err, 'Could not load packages.'));
      }
    } finally {
      if (read === newestRead.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    track('coach_packages_list_opened');
    const unsub = navigation.addListener('focus', load);
    load();
    return unsub;
  }, [navigation, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleCreate = () => {
    mediumTap();
    navigation.navigate('CoachPackageEdit', { packageId: null });
  };

  const handleOpenItem = (pkg: CoachPackage) => {
    mediumTap();
    // Pass the full row through nav params: the edit screen has no
    // `GET /v1/coach/packages/:id` route to fetch from yet.
    navigation.navigate('CoachPackageEdit', { packageId: pkg.id, initialPackage: pkg });
  };

  const renderEmpty = () => {
    if (configState) {
      return (
        <View style={styles.emptyWrap}>
          <Ionicons name="construct-outline" size={32} color={semanticColors.textMuted} />
          <Text style={styles.emptyTitle}>{configState.title}</Text>
          <Text style={styles.emptyBody}>{configState.body}</Text>
        </View>
      );
    }
    return (
      <View style={styles.emptyWrap}>
        <Ionicons name="pricetags-outline" size={32} color={semanticColors.textMuted} />
        <Text style={styles.emptyTitle}>No packages yet</Text>
        <Text style={styles.emptyBody}>
          Create an offering — a 1:1 plan, a 12-week program, a meal plan
          subscription — and share the link with prospective clients.
        </Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleCreate}>
          <Ionicons name="add" size={18} color={semanticColors.textOnAccent} />
          <Text style={styles.primaryBtnText}>Create your first package</Text>
        </TouchableOpacity>
      </View>
    );
  };

  // COACH-INSETS-B-134 (B13 B28 B39): the shared Screen owns the status-bar
  // inset (Android edge-to-edge included); the tab bar owns the bottom.
  return (
    <Screen edges={['top']} scroll={false} contentStyle={styles.body} testID="coach-packages">
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={semanticColors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Packages</Text>
        {!configState ? (
          <TouchableOpacity
            onPress={handleCreate}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Create package"
          >
            <Ionicons name="add" size={24} color={semanticColors.textPrimary} />
          </TouchableOpacity>
        ) : (
          <View style={styles.backBtn} />
        )}
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={semanticColors.accent} />
        </View>
      ) : (
        <FlatList
          testID="coach-packages-list"
          data={items}
          keyExtractor={(p) => p.id}
          contentContainerStyle={
            items.length === 0 ? styles.contentEmpty : styles.content
          }
          ListEmptyComponent={error ? null : renderEmpty()}
          ListHeaderComponent={
            error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{error}</Text>
                {items.length === 0 ? (
                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={load}
                    accessibilityRole="button"
                    accessibilityLabel="Try again"
                  >
                    <Text style={styles.retryBtnText}>Try again</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={semanticColors.accent}
            />
          }
          renderItem={({ item }) => (
            <PackageRow
              pkg={item}
              semanticColors={semanticColors} tokens={tokens}
              styles={styles}
              onPress={() => handleOpenItem(item)}
            />
          )}
        />
      )}
    </Screen>
  );
}

function PackageRow({
  pkg,
  semanticColors,
  tokens,
  styles,
  onPress,
}: {
  pkg: CoachPackage;
  semanticColors: SemanticTokens;
  tokens: Tokens;
  styles: ReturnType<typeof makeStyles>;
  onPress: () => void;
}) {
  const archived = pkg.status === 'archived';
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${pkg.title}`}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {pkg.title}
        </Text>
        <View
          style={[
            styles.pill,
            archived ? styles.pillArchived : styles.pillActive,
          ]}
        >
          <Text
            style={[
              styles.pillText,
              archived
                ? { color: semanticColors.textMuted }
                : { color: semanticColors.accent },
            ]}
          >
            {archived ? 'Archived' : pkg.status === 'draft' ? 'Draft' : 'Active'}
          </Text>
        </View>
      </View>
      <Text style={styles.cardPrice}>
        {formatCurrencyCents(pkg.priceCents, pkg.currency)}
        {pkg.billingInterval !== 'one_time' ? (
          <Text style={styles.cardPriceMeta}>
            {' '}/ {pkg.intervalCount > 1 ? `${pkg.intervalCount} ` : ''}
            {pkg.billingInterval === 'weekly'
              ? 'wk'
              : pkg.billingInterval === 'monthly'
              ? 'mo'
              : pkg.billingInterval === 'quarterly'
              ? 'qtr'
              : 'yr'}
          </Text>
        ) : null}
      </Text>
      <View style={styles.cardMetaRow}>
        <Text style={styles.cardMeta}>
          {pkg.statsAvailable === false
            ? 'Client count unavailable'
            : `${pkg.subscriberCount} ${pkg.subscriberCount === 1 ? 'client' : 'clients'}`}
        </Text>
        <Text style={styles.cardMeta}>
          {pkg.statsAvailable === false
            ? 'Revenue unavailable'
            : `${formatCurrencyCents(pkg.monthlyRevenueCents, pkg.currency)} / mo`}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    // The list keeps its own 24 pt sides and foot.
    body: { paddingHorizontal: 0, paddingBottom: 0 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
    backBtn: {
      width: layout.touchMin,
      height: layout.touchMin,
      justifyContent: 'center',
      alignItems: 'center',
    },
    topTitle: { fontSize: 18, fontWeight: '500', color: semanticColors.textPrimary },
    loadingWrap: { paddingVertical: 60, alignItems: 'center' },
    content: { paddingHorizontal: 24, paddingBottom: 40, gap: 12 },
    contentEmpty: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 40 },
    emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingTop: 40 },
    emptyTitle: {
      fontSize: 18,
      fontWeight: '500',
      color: semanticColors.textPrimary,
      marginTop: 8,
    },
    emptyBody: {
      fontSize: 14,
      color: semanticColors.textMuted,
      textAlign: 'center',
      paddingHorizontal: 8,
      lineHeight: 20,
    },
    errorCode: { fontSize: 11, color: semanticColors.textMuted, marginTop: 4 },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: semanticColors.accent,
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderRadius: radius.button,
      marginTop: 12,
    },
    primaryBtnText: {
      color: semanticColors.textOnAccent,
      fontSize: 14,
      fontWeight: '500',
    },
    card: {
      backgroundColor: semanticColors.bgSurface,
      borderRadius: radius.card,
      padding: 16,
    },
    cardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 8,
      marginBottom: 6,
    },
    cardTitle: {
      flex: 1,
      fontSize: 16,
      fontWeight: '500',
      color: semanticColors.textPrimary,
    },
    pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.chip },
    pillActive: { backgroundColor: tokens.brand[50] },
    pillArchived: { backgroundColor: semanticColors.bgSurface },
    pillText: { fontSize: 11, fontWeight: '500', textTransform: 'uppercase' },
    cardPrice: {
      fontSize: 18,
      fontWeight: '500',
      color: semanticColors.textPrimary,
      marginBottom: 6,
    },
    cardPriceMeta: { fontSize: 13, fontWeight: '400', color: semanticColors.textMuted },
    cardMetaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 4,
    },
    cardMeta: { fontSize: 12, color: semanticColors.textMuted },
    errorBanner: {
      backgroundColor: tokens.semantic.warning.bg,
      padding: 10,
      borderRadius: radius.card,
      marginBottom: 12,
    },
    errorBannerText: { fontSize: 13, color: semanticColors.textPrimary },
    retryBtn: { alignSelf: 'flex-start', minHeight: layout.touchMin, justifyContent: 'center' },
    retryBtnText: { fontSize: 14, fontWeight: '500', color: semanticColors.accent },
  });
