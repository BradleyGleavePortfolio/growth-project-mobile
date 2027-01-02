import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  Platform,
} from 'react-native';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MoreStackParamList } from '../../navigation/ClientNavigator';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { SkeletonCard } from '../../components/SkeletonLoader';
import SafetyMenu from '../../components/community/SafetyMenu';
import { SafetyHold, useSafetyHolds } from '../../components/community/SafetyHold';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import type { IoniconName } from '../../types/common';
import { communityWinsApi, type CommunityWin } from '../../api/communityWinsApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { communitySafetyApi, communitySafetyKeys } from '../../api/communitySafetyApi';
import { crisisFlagInError, holdCrisisLine } from '../../lib/communityCrisisLine';
import { crisisWords } from '../../lib/crisisDial';
import { layout } from '../../theme/tokens';
import { ScreenTopBar, useScreenInsets } from '../../ui';
import { calendarDaysBetween } from '../../utils/date';

/**
 * CommunityScreen (More > Community) — member wins.
 *
 * A win is user-generated content, so it carries the same App Review 1.2
 * controls as every community surface: the server filters objectionable text
 * before it is stored (422, the draft is kept here), every other member's win
 * has Report and Block, the author can delete their own win, and reports go
 * to the coach's moderation queue (reviewed within 24 hours). Wins are shared
 * only with teammates in the coach's community; there is no public feed.
 * Other members appear by first name only.
 *
 * Wins are live whether or not the Community tab is on, so Community safety
 * (guidelines, safety contact, block list, moderation notices) opens from
 * here too (B-314-4), with a banner while a moderator notice is unread.
 */

/** Query key under ['community'] so a block refetches it with every community surface. */
export const WINS_QUERY_KEY = ['community', 'wins'] as const;

export function formatTimeAgo(iso: string | null, now: number = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.floor((now - t) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = calendarDaysBetween(new Date(t), new Date(now));
  if (days <= 1) return 'Yesterday';
  return `${days}d ago`;
}

export default function CommunityScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const currentUser = useCurrentUser();
  const viewerId = currentUser?.id ?? null;
  const qc = useQueryClient();
  const [postWinOpen, setPostWinOpen] = useState(false);
  const [winTitle, setWinTitle] = useState('');
  const [winDesc, setWinDesc] = useState('');
  const [postError, setPostError] = useState<string | null>(null);

  const navigation = useNavigation<NativeStackNavigationProp<MoreStackParamList, 'Community'>>();
  const notices = useQuery({
    queryKey: communitySafetyKeys.notices,
    queryFn: () => communitySafetyApi.listNotices(),
  });
  const unreadNotices = notices.data?.unread_count ?? 0;
  const openSafety = useCallback(() => navigation.navigate('CommunitySafety'), [navigation]);

  const wins = useQuery<CommunityWin[]>({
    queryKey: [...WINS_QUERY_KEY, viewerId],
    queryFn: () => communityWinsApi.getFeed(viewerId),
  });

  const refreshWins = useCallback(() => qc.invalidateQueries({ queryKey: WINS_QUERY_KEY }), [qc]);

  const postWin = useMutation({
    mutationFn: (input: { title: string; description: string }) => communityWinsApi.postWin(input),
    onSuccess: () => refreshWins(),
  });

  const onRefresh = useCallback(async () => {
    await wins.refetch();
  }, [wins]);

  // CRISIS-TEXT-M: the 911 / 988 line for a flagged win waits until this sheet is gone (iOS can drop an Alert raised
  // while a Modal closes; SafetyMenu afterClose): held from open to the Modal's onDismiss, and let go on unmount.
  const lineHold = useRef<(() => void) | null>(null);
  const sheetGone = useCallback(() => {
    lineHold.current?.();
    lineHold.current = null;
  }, []);
  useEffect(() => sheetGone, [sheetGone]);

  const openComposer = useCallback(() => {
    setPostError(null);
    if (!lineHold.current) lineHold.current = holdCrisisLine();
    setPostWinOpen(true);
  }, []);

  const handleSubmitWin = useCallback(async () => {
    const title = winTitle.trim();
    const description = winDesc.trim();
    if (!title || !description) {
      setPostError('Add a title and a few words about what happened, then post.');
      return;
    }
    setPostError(null);
    try {
      await postWin.mutateAsync({ title, description });
      setWinTitle('');
      setWinDesc('');
      setPostWinOpen(false);
    } catch (err) {
      // The draft stays in the fields so the member can rephrase or retry.
      const message = describeCommunityFailure(err, 'send_win').message;
      setPostError(message);
      // CRISIS-TEXT-M: a flagged refusal leads with the line; VoiceOver hears it whole (Android: the live region below).
      if (crisisFlagInError(err) && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    }
  }, [winTitle, winDesc, postWin]);

  const loadFailure = wins.isError ? describeCommunityFailure(wins.error, 'load_wins') : null;
  const holds = useSafetyHolds(); // REPORT-ANY-M: a hold on a win opens its ••• menu
  const insets = useScreenInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + layout.statusBarGap }]}>
      <ScreenTopBar onBack={() => navigation.goBack()} />
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Community</Text>
          <Text style={styles.subtitle}>Wins from your team</Text>
        </View>
        <TouchableOpacity
          style={styles.shareWinBtn}
          onPress={openComposer}
          accessibilityRole="button"
          accessibilityLabel="Share a win"
          testID="wins-share"
        >
          <Ionicons name="add" size={18} color={colors.textOnPrimary} />
          <Text style={styles.shareWinText}>Share a win</Text>
        </TouchableOpacity>
      </View>

      {unreadNotices > 0 ? (
        <TouchableOpacity
          style={styles.noticeBanner}
          onPress={openSafety}
          accessibilityRole="button"
          accessibilityLabel="You have a notice from a moderator. Open Community safety to read it."
          testID="wins-notice-banner"
        >
          <Ionicons name="alert-circle-outline" size={18} color={colors.textPrimary} />
          <Text style={styles.noticeBannerText}>
            You have a notice from a moderator. Open Community safety to read it.
          </Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        style={styles.safetyRow}
        onPress={openSafety}
        accessibilityRole="button"
        accessibilityLabel="Community safety: guidelines, safety contact and blocked members"
        testID="wins-open-safety"
      >
        <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
        <Text style={styles.safetyRowText}>Community safety</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </TouchableOpacity>

      <FlatList
        data={wins.data || []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={wins.isFetching && !wins.isLoading}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          wins.isLoading ? (
            <View>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : loadFailure ? (
            <View style={styles.emptyContainer} testID="wins-error">
              <Ionicons name="cloud-offline-outline" size={48} color={colors.error} />
              <Text style={[styles.emptyTitle, { color: colors.error }]}>{loadFailure.title}</Text>
              <Text style={styles.emptyText}>{loadFailure.message}</Text>
              <TouchableOpacity
                style={styles.shareWinBtn}
                onPress={onRefresh}
                accessibilityRole="button"
                accessibilityLabel="Try again"
                testID="wins-retry"
              >
                <Text style={styles.shareWinText}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <EmptyState
              icon="star-outline"
              title="No wins yet"
              text="Share something you are proud of, like a new personal best or a week you stayed consistent."
            />
          )
        }
        renderItem={({ item }: { item: CommunityWin }) => {
          const isMe = item.isMine || (!!viewerId && item.userId === viewerId);
          return (
            <View style={styles.winCard} testID={`win-${item.id}`}>
              <View style={styles.winIcon}>
                <Ionicons name="star" size={22} color={colors.warning} />
              </View>
              <SafetyHold hold={holds.hold(item.id)} style={styles.winInfo}>
                <Text style={styles.winUserName}>{isMe ? 'You' : item.displayName}</Text>
                <Text style={styles.winTitle}>{item.title}</Text>
                {item.description ? <Text style={styles.winDesc}>{item.description}</Text> : null}
              </SafetyHold>
              <View style={styles.winMeta}>
                <Text style={styles.winTime}>{formatTimeAgo(item.createdAt)}</Text>
                <SafetyMenu
                  ref={holds.menu(item.id)}
                  targetType="win"
                  targetId={item.id}
                  authorUserId={isMe ? viewerId : item.userId}
                  authorName={item.displayName}
                  viewerUserId={viewerId}
                  viewerCoachId={currentUser?.coach_id}
                  contentNoun="win"
                  onDelete={
                    isMe
                      ? async () => {
                          await communityWinsApi.deleteWin(item.id);
                          await refreshWins();
                        }
                      : undefined
                  }
                  onBlocked={() => {
                    void refreshWins();
                  }}
                  testID={`win-menu-${item.id}`}
                />
              </View>
            </View>
          );
        }}
      />

      {/* POST-A-WIN MODAL ─────────────────────────────────────────────── */}
      <Modal
        visible={postWinOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPostWinOpen(false)}
        onDismiss={sheetGone}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Share a win</Text>
              <TouchableOpacity
                onPress={() => setPostWinOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>
              Teammates in your coach&apos;s community will see this, and can report it if something
              is wrong. If your coach has not opened a community yet, only you will see it.
            </Text>
            <TextInput
              placeholder="Title, for example: Hit a new best on squats"
              placeholderTextColor={colors.textMuted}
              value={winTitle}
              onChangeText={setWinTitle}
              maxLength={80}
              style={styles.modalInput}
              testID="wins-title"
            />
            <TextInput
              placeholder="A few words about what happened"
              placeholderTextColor={colors.textMuted}
              value={winDesc}
              onChangeText={setWinDesc}
              multiline
              maxLength={500}
              style={[styles.modalInput, styles.modalInputMultiline]}
              testID="wins-description"
            />
            {postError ? (
              <Text
                style={styles.modalError}
                accessibilityLiveRegion="polite"
                testID="wins-post-error"
                {...crisisWords(postError)}
              />
            ) : null}
            <TouchableOpacity
              style={[styles.modalSubmit, postWin.isPending && styles.modalSubmitDisabled]}
              disabled={postWin.isPending}
              onPress={handleSubmitWin}
              accessibilityRole="button"
              testID="wins-submit"
            >
              <Text style={styles.modalSubmitText}>
                {postWin.isPending ? 'Posting…' : 'Post win'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ─── Small subcomponents kept local for cohesion ─────────────────────────

function EmptyState({ icon, title, text }: { icon: string; title: string; text: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.emptyContainer}>
      <Ionicons name={icon as IoniconName} size={48} color={colors.textMuted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      flexWrap: 'wrap', // on a narrow phone with larger text Share a win stands under the title, whole
      rowGap: 8,
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      paddingHorizontal: 24,
      paddingTop: 8,
      marginBottom: 12,
    },
    title: {
      fontFamily: 'CormorantGaramond_400Regular',
      fontSize: 32,
      lineHeight: 35,
      letterSpacing: 0.6,
      fontWeight: '400',
      color: colors.textPrimary,
    },
    subtitle: {
      fontFamily: 'Inter_500Medium',
      fontSize: 11,
      lineHeight: 13,
      letterSpacing: 1.98,
      fontWeight: '500',
      textTransform: 'uppercase',
      color: colors.textMuted,
      marginTop: 8,
    },
    noticeBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 24,
      marginBottom: 8,
      padding: 12,
      minHeight: 44,
      borderRadius: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.warning,
      backgroundColor: colors.surface,
    },
    noticeBannerText: {
      flex: 1,
      fontFamily: 'Inter_500Medium',
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    safetyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 24,
      marginBottom: 8,
      minHeight: 44,
    },
    safetyRowText: {
      flex: 1,
      fontFamily: 'Inter_500Medium',
      fontSize: 14,
      fontWeight: '500',
      color: colors.primary,
    },
    shareWinBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.primary,
      borderRadius: 4, // radius.lg
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    shareWinText: {
      fontFamily: 'Inter_500Medium',
      color: colors.textOnPrimary,
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
    },

    listContent: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 100 },
    emptyContainer: { alignItems: 'center', paddingTop: 60, gap: 10 },
    emptyTitle: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 20,
      lineHeight: 24,
      letterSpacing: 0.4,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    emptyText: {
      fontFamily: 'Inter_400Regular',
      fontSize: 14,
      color: colors.textSecondary,
      textAlign: 'center',
      paddingHorizontal: 40,
      lineHeight: 22,
    },

    // Wins
    winCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: colors.surface,
      borderRadius: 4, // radius.lg
      padding: 14,
      marginBottom: 10,
      gap: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    winIcon: {
      width: 44,
      height: 44,
      borderRadius: 2, // radius.md
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'rgba(233, 196, 106, 0.15)',
    },
    winInfo: { flex: 1, gap: 2 },
    winUserName: {
      fontFamily: 'Inter_500Medium',
      fontSize: 11,
      fontWeight: '500',
      letterSpacing: 1.5,
      textTransform: 'uppercase',
      color: colors.primary,
    },
    winTitle: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 18,
      lineHeight: 22,
      letterSpacing: 0.4,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    winDesc: {
      fontFamily: 'Inter_400Regular',
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 20,
    },
    winTime: {
      fontFamily: 'Inter_400Regular',
      fontSize: 11,
      color: colors.textMuted,
    },
    winMeta: { alignItems: 'flex-end', justifyContent: 'space-between' },
    modalError: {
      fontFamily: 'Inter_400Regular',
      fontSize: 13,
      color: colors.error,
      lineHeight: 19,
    },

    // Modal
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(26,26,24,0.5)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 4,
      borderTopRightRadius: 4,
      padding: 20,
      paddingBottom: 40,
      gap: 12,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalTitle: {
      fontFamily: 'CormorantGaramond_400Regular',
      fontSize: 24,
      lineHeight: 29,
      letterSpacing: 0.5,
      fontWeight: '400',
      color: colors.textPrimary,
    },
    modalSubtitle: {
      fontFamily: 'Inter_400Regular',
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: -4,
    },
    modalInput: {
      backgroundColor: colors.background,
      borderRadius: 2, // radius.md
      padding: 14,
      fontSize: 15,
      color: colors.textPrimary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modalInputMultiline: { minHeight: 100, maxHeight: 120, textAlignVertical: 'top' }, // long text scrolls inside the field
    modalSubmit: {
      backgroundColor: colors.primary,
      borderRadius: 2, // radius.md
      paddingVertical: 14,
      alignItems: 'center',
      marginTop: 6,
    },
    modalSubmitDisabled: { opacity: 0.6 },
    modalSubmitText: {
      fontFamily: 'Inter_500Medium',
      color: colors.textOnPrimary,
      fontSize: 13,
      fontWeight: '500',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
    },
  });
