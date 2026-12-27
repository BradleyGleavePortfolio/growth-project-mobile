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
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

import { coachPackagesApi, CoachPackage } from '../../../api/packagesApi';
import { errorCode, errorMessage, errorStatus } from '../../../types/common';
import { mediumTap } from '../../../utils/haptics';
import { track } from '../../../lib/analytics';
import { useTheme } from '../../../theme/ThemeProvider';
import type { SemanticTokens, Tokens } from '../../../theme/tokens';
import { formatCurrencyCents } from '../../../utils/currency';
import { Screen } from '../../../ui';
import { useScreenInsets } from '../../../ui/layout/Screen';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import GreenBack from '../../../components/coach/GreenBack';
import { colors, layout, radius, typography } from '../../../theme/tokens';
import { Masthead, mealStyles } from '../meals/mealUi';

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
  const clock = useScreenInsets().top;
  const [items, setItems] = useState<CoachPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [configState, setConfigState] = useState<EmptyConfig | null>(null);
  const [error, setError] = useState('');
  // This page stays open under another tab or the editor and reads again on every return: while it reads and knows no
  // package it says nothing yet, never "No packages yet" from before. Only the newest read may say it (PACKAGE-CONTENT-M).
  const [reading, setReading] = useState(true);
  const newestRead = useRef(0);
  // Two reads run at once when the page opens. A good answer is taken unless a newer read was answered: a lost one takes nothing away.
  const newestAnswer = useRef(0);

  const load = useCallback(async () => {
    const read = (newestRead.current += 1);
    setReading(true);
    setError('');
    setConfigState(null);
    try {
      const res = await coachPackagesApi.list();
      if (read < newestAnswer.current) return;
      newestAnswer.current = read;
      setItems(res.data ?? []);
    } catch (err) {
      if (read !== newestRead.current) return;
      const code = errorCode(err);
      const httpCode = errorStatus(err);
      if (httpCode === 404) {
        newestAnswer.current = read;
        const resolvedCode = code ?? 'PACKAGES_NOT_CONFIGURED';
        console.warn('[coach-packages] config blocker', resolvedCode);
        setConfigState({ code: resolvedCode, ...packagesConfigCopy(resolvedCode) });
        setItems([]);
      } else {
        setError(errorMessage(err, 'Could not load packages.'));
      }
    } finally {
      if (read === newestRead.current) setReading(false);
      setLoading(false);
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

  const card = [mealStyles.card, styles.ground];
  const renderEmpty = () => {
    if (reading) {
      return (
        <View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }} style={styles.still}>
          {[0, 1, 2].map((i) => <View key={i} style={[card, mealStyles.ghost]} />)}
        </View>
      );
    }
    if (configState) {
      return (
        <View style={[card, styles.emptyCard]}>
          <Ionicons name="construct-outline" size={32} color={semanticColors.accentText} />
          <Text accessibilityRole="header" style={styles.emptyTitle}>{configState.title}</Text>
          <Text style={styles.emptyBody}>{configState.body}</Text>
        </View>
      );
    }
    return (
      <View style={[card, styles.emptyCard]}>
        <Ionicons name="pricetags-outline" size={32} color={semanticColors.accentText} />
        <Text accessibilityRole="header" style={styles.emptyTitle}>No packages yet</Text>
        <Text style={styles.emptyBody}>
          Create an offering — a 1:1 plan, a 12-week program, a meal plan
          subscription — and share the link with prospective clients.
        </Text>
        <PrimaryButton label="Create your first package" icon="add" wrap haptic={false} onPress={handleCreate} style={styles.firstBtn} />
      </View>
    );
  };

  // The green top (shared Masthead) owns the room under the status bar and is the head of the list: it is there from the
  // first moment and scrolls away with the page. A pull shows green above it, never a gap of the page.
  return (
    <Screen edges={[]} scroll={false} contentStyle={styles.body} testID="coach-packages">
      <FlatList
        testID="coach-packages-list"
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.content}
        ListEmptyComponent={error ? null : renderEmpty()}
        ListHeaderComponentStyle={styles.head}
        ListHeaderComponent={
          <>
            <Masthead
              // 1.9: the word stands whole on a 320 pt phone at the largest text.
              title={<Text accessibilityRole="header" maxFontSizeMultiplier={1.9} style={styles.title}>Packages</Text>}
              trailing={
                <>
                  <GreenBack onPress={() => navigation.goBack()} />
                  {!configState ? (
                    <TouchableOpacity
                      onPress={handleCreate}
                      style={styles.plus}
                      accessibilityRole="button"
                      accessibilityLabel="Create package"
                    >
                      <Ionicons name="add" size={24} color={semanticColors.textOnAccent} />
                    </TouchableOpacity>
                  ) : null}
                </>
              }
            >
              <View style={styles.above} />
            </Masthead>
            {error ? (
              <View style={[card, styles.errorCard]}>
                <Text style={styles.errorText}>{error}</Text>
                {items.length === 0 ? (
                  <TouchableOpacity style={styles.again} onPress={load} accessibilityRole="button" accessibilityLabel="Try again">
                    <Text style={styles.againText}>Try again</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </>
        }
        // Android draws the pull sign around the list, so it is there from the start (off): one that came with the
        // packages would draw the green anew.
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
        renderItem={({ item }) => (
          <PackageRow
            pkg={item}
            semanticColors={semanticColors}
            styles={styles}
            onPress={() => handleOpenItem(item)}
          />
        )}
      />
    </Screen>
  );
}

function PackageRow({
  pkg,
  semanticColors,
  styles,
  onPress,
}: {
  pkg: CoachPackage;
  semanticColors: SemanticTokens;
  styles: ReturnType<typeof makeStyles>;
  onPress: () => void;
}) {
  const archived = pkg.status === 'archived';
  // Beside the widest state (Archived: 66, and 20 at its sides) the name needs room for a word like "transformation" (123):
  // without it the name has the whole line and the state stands under it.
  const { width, fontScale } = useWindowDimensions();
  const under = width - 2 * layout.gutter - 42 - CARD_GAP - 20 < (123 + 66) * fontScale;
  return (
    <TouchableOpacity
      style={[mealStyles.card, styles.ground, styles.card]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${pkg.title}`}
    >
      <View style={[styles.cardHeader, under && styles.under]}>
        <Text style={[styles.cardTitle, under && styles.whole]} numberOfLines={2}>
          {pkg.title}
        </Text>
        <View
          style={[
            styles.pill,
            archived ? styles.pillArchived : pkg.status === 'draft' ? styles.pillDraft : styles.pillActive,
          ]}
        >
          <Text
            style={[
              styles.pillText,
              archived
                ? { color: colors.graphite }
                : { color: semanticColors.accent },
            ]}
          >
            {archived ? 'Archived' : pkg.status === 'draft' ? 'Draft' : 'Active'}
          </Text>
        </View>
      </View>
      <Text maxFontSizeMultiplier={1.6} style={styles.cardPrice}>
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

const CARD_GAP = 12;

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    // The list keeps its own 24 pt sides and foot.
    body: { paddingHorizontal: 0, paddingBottom: 0 },
    content: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingBottom: 40, gap: 16 },
    head: { gap: 16 },
    above: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000, backgroundColor: semanticColors.surface.masthead },
    title: { ...mealStyles.title, color: semanticColors.textOnAccent },
    // The sign has 4 pt of its own: this puts its arm on the page's side line.
    plus: { width: layout.touchMin, height: layout.touchMin, marginRight: -4, justifyContent: 'center', alignItems: 'flex-end' },
    ground: { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.border },
    still: { gap: 16 },
    emptyCard: { alignItems: 'flex-start' },
    emptyTitle: { ...typography.h2, color: semanticColors.textPrimary },
    emptyBody: { ...typography.body, color: colors.graphite },
    firstBtn: { marginTop: 8 },
    errorCard: { borderLeftWidth: 3, borderLeftColor: colors.error },
    errorText: { ...typography.body, color: semanticColors.textPrimary },
    // Outlined, as the editor's Try again.
    again: { minHeight: layout.buttonHeight, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: semanticColors.accent, borderRadius: radius.button },
    againText: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center', color: semanticColors.accent },
    card: { gap: 4 },
    cardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: CARD_GAP,
    },
    under: { flexDirection: 'column', gap: 4 },
    whole: { flex: 0 },
    cardTitle: {
      flex: 1,
      fontFamily: typography.micro.fontFamily,
      fontSize: 17,
      lineHeight: 24,
      fontWeight: '600',
      color: semanticColors.textPrimary,
    },
    pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.chip },
    pillActive: { backgroundColor: tokens.brand[50] },
    // Not on sale yet: the edge alone, 1 pt of the pill's own room.
    pillDraft: { paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1, borderColor: semanticColors.accent },
    pillArchived: { backgroundColor: semanticColors.bgSurface, borderWidth: StyleSheet.hairlineWidth, borderColor: semanticColors.border },
    pillText: { ...typography.caption, letterSpacing: 0.5, textTransform: 'uppercase' },
    cardPrice: { ...typography.h1, fontVariant: ['lining-nums'], color: semanticColors.textPrimary },
    // The line height of the price: Android gives a line the height its last part asks for.
    cardPriceMeta: { ...typography.bodySmall, lineHeight: typography.h1.lineHeight, color: colors.graphite },
    cardMetaRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
    cardMeta: { ...typography.bodySmall, color: colors.graphite },
  });
