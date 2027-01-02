/**
 * PendingAiDraftsScreen — Stream 2 inbox of pending AI drafts.
 *
 * Lists every `AiActionDraft` row in `status='pending'` for the current
 * coach. The gateway returns rows across ALL capabilities; we filter
 * with `isStream2Capability` so pre-Stream-2 rows (draft.coach_message)
 * still surface in their own surface and don't show up unhandled here.
 *
 * Each card renders a capability-specific preview, Approve, and Reject.
 *
 * Doctrine compliance:
 *   - Single forest accent on Approve. Reject is a quiet destructive (ink
 *     text, hairline border — not a red flood).
 *   - No emoji, no exclamation marks, no celebration overlays. "AI draft"
 *     caption badge after approval, not a celebratory pill.
 *
 * Defence-in-depth role guard (R1 audit fix P2-2): renders an inert
 * "Restricted" state if the authenticated user role is not coach/owner.
 * Structural gate (CoachNavigator only mounts for coaches) remains the
 * primary defence; this is the second layer.
 *
 * Polling: focus-gated 30s refetch via `usePendingAiDrafts` +
 * `useIsFocused`.
 *
 * DRAFTS-ANSWERS-M: what became of Approve and Reject stands on the card
 * (`useDraftAnswers`); "No pending drafts" is said only after a read that
 * ended since the page, or the app with it, came to the front.
 *
 * REFINE-2-3: a workout's card names the workout and its exercises and opens it; after an approval the server took, one
 * line says what was done and for whom (`useDoneLine`).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type ViewProps,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme, type ThemeColors } from '../../theme/ThemeProvider';
import { coachInboxB as B, forestPop, layout, typography, radius, spacing } from '../../theme/tokens';
import { useStatusBarBandWhile } from '../../components/StatusBarBand';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useComeBack } from '../../hooks/useComeBack';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useExerciseNames } from '../../hooks/useExerciseNames';
import { useWorkoutPlan } from '../../hooks/useWorkoutBuilder';
import { and } from '../../utils/own/ownWorkout';
import { prettifyExerciseName } from '../../utils/workout/buildActiveWorkout';
import { libraryExerciseId } from '../../utils/workout/exerciseId';
import { useCoachStore } from '../../store/coachStore';
import { firstWord } from './home-v11/homeDay';
import {
  usePendingAiDrafts,
  COACH_AI_PENDING_DRAFTS_QUERY_KEY,
} from '../../hooks/usePendingAiDrafts';
import {
  capabilityLabel,
  isStream2Capability,
  previewFor,
  type AiActionDraftRow,
  type CoachAiDraftCapability,
} from '../../api/types/coachAiExecution';
import { QuietError, QuietLoading, loadFailureMessage } from '../../ui/states/QuietStates';
import { PATH_DRAFTS_KEY, PathChangeDrafts, usePathChangeDrafts } from './copilot/PathChangeDrafts';
import { useScreenInsets } from '../../ui/layout/Screen';
import { FitText, lineWidth } from '../../ui/text/FitText';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { readStateOf, romanDraftsCount } from './romanDraftsCount';
import { checkInDraftOf, type CheckInDraft } from './checkInDrafts';
import { CheckInDraftCard } from './CheckInDraftCard';
import { CheckInDraftSheet } from './client-detail/CheckInDraftSheet';
import { RomanMark } from './home-v11/RomanMark';
import { COPILOT_COPY } from '../client/copilot/pathChangeWords';
import { useDoneLine, useDraftAnswers, type DraftAnswer, type DraftDecision } from './useDraftAnswers';

/** Roles allowed to see + decide AI drafts. Mirrors backend
 *  `@Roles('coach', 'owner')` on the gateway list/decide endpoints. */
const ALLOWED_ROLES = new Set(['coach', 'owner']);

/** Changes with every read of a list that ends, well or not. */
const endOf = (q: { dataUpdatedAt: number; errorUpdatedAt: number }) => q.dataUpdatedAt + q.errorUpdatedAt;

export default function PendingAiDraftsScreen(): React.ReactElement {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(), []);
  const isFocused = useIsFocused();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  // The stack draws no header here: the title clears the status bar itself.
  const insets = useScreenInsets();

  // Defence-in-depth role guard. CoachNavigator is the primary gate; this
  // layer keeps an inert surface even if the screen is reached through a
  // deep link refactor that bypasses the navigator-level role split.
  const allowed = user?.role !== undefined && ALLOWED_ROLES.has(user.role);

  // Polling is also gated on `allowed` so a non-coach session never even
  // hits the gateway list endpoint (which would 403 anyway, but no point
  // burning a roundtrip).
  const query = usePendingAiDrafts({ enabled: allowed && isFocused });
  // COPILOT-M1: the client_path_change rows (flag off: never fetched). "No pending drafts" only once both reads say so.
  const path = usePathChangeDrafts(allowed && isFocused);
  const hasPath = (path.data?.length ?? 0) > 0;
  const pathFailed = path.isError && !path.data;
  // ROUND-989: the status band behind the clock is the head's deep with light icons while the list is focused (the
  // client file's band, StatusBarBand.tsx); the restricted state keeps the app's bone band.
  useStatusBarBandWhile(forestPop.deep, allowed && isFocused);

  // Render Stream 2 capabilities and (CHECKIN-DRAFT-M) Roman's replies to check-ins; every other draft.coach_message
  // row lives in its own surface.
  const renderable = useMemo(
    () => (query.data?.drafts ?? []).filter((r) => isStream2Capability(r.capability) || checkInDraftOf(r) !== null),
    [query.data],
  );
  const { answers, answer } = useDraftAnswers(query.data?.drafts);
  // REFINE-2-3: the line stands under "drafts to review"; once the list is scrolled past its top, in a strip at the top.
  const done = useDoneLine(allowed && isFocused);
  const at = useRef({ scrolled: 0, block: 0, line: Infinity });
  const [past, setPast] = useState(false);
  const look = (now: Partial<typeof at.current>) => {
    Object.assign(at.current, now);
    setPast(at.current.scrolled > at.current.block + at.current.line);
  };

  // DRAFTS-ANSWERS-M: with nothing to show, the page reads at once when it comes to the front, and looks (the quiet
  // loading state) until each list has answered since then, or the drafts' own read failed. The reads after that change
  // nothing until they differ.
  const front = allowed && isFocused;
  const [came, setCame] = useState<{ drafts: number; path: number } | null>(null);
  const ends = { drafts: endOf(query), path: endOf(path) };
  if (front !== (came !== null)) setCame(front ? ends : null);
  const looked = came !== null && endOf(query) !== came.drafts && (query.isError || !path.isEnabled || endOf(path) !== came.path);
  const looking = renderable.length === 0 && !hasPath && !pathFailed && !looked;
  const readBoth = useCallback(() => {
    for (const queryKey of [COACH_AI_PENDING_DRAFTS_QUERY_KEY, PATH_DRAFTS_KEY]) {
      void queryClient.refetchQueries({ queryKey, type: 'active' }, { cancelRefetch: false });
    }
  }, [queryClient]);
  useEffect(() => { if (front && looking) readBoth(); }, [front, looking, readBoth]);
  // The app itself comes back with this page open: the look begins anew.
  useComeBack(navigation, () => { setCame(ends); readBoth(); }, { foreground: true });
  const [pulled, setPulled] = useState(false);
  // CHECKIN-DRAFT-M: the check-in draft whose sheet is open (layout B), and the coach's roster names for the cards.
  const [reviewing, setReviewing] = useState<CheckInDraft | null>(null);
  const { clients: stored, loadClients } = useCoachStore();
  const roster = Array.isArray(stored) ? stored : NO_CLIENTS;
  const clientNames = useMemo(
    () => new Map(roster.flatMap((c) => {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
      return name ? [[c.id, name] as const] : [];
    })),
    [roster],
  );
  // COACH-DRAFTS-NAMES-M: every card names its client from that roster, and none shows an id. While a draft's client is
  // not on it (not read yet, a failed read, a filtered list), each answer of the drafts read has the roster read again,
  // archived clients too, as the client's file reads it (useClientDetailData). DRAFTS-ANSWERS-M: a client the whole
  // roster was read for and who is not on it is not asked for again until a draft of another unknown client comes.
  const nameFor = (id: string | null) => clientNames.get(id ?? '') ?? unnamedClient(roster.find((c) => c.id === id)?.email);
  const coachId = allowed && isFocused ? user?.id : undefined;
  const missing = [...new Set(renderable.flatMap((d) => d.subject_user_id ?? []))]
    .filter((id) => !roster.some((c) => c.id === id)).sort().join('\n');
  const asked = useRef<string[]>([]);
  useEffect(() => {
    const ids = missing ? missing.split('\n') : [];
    asked.current = asked.current.filter((id) => ids.includes(id));
    if (!coachId || ids.every((id) => asked.current.includes(id))) return;
    asked.current = ids;
    void loadClients(coachId, 'all', { silent: true }).then(() => {
      if (useCoachStore.getState().loadError) asked.current = [];
    });
  }, [coachId, missing, query.dataUpdatedAt, loadClients]);

  if (!allowed) {
    return (
      <ErrorBoundary>
        <View style={styles.root} testID="pending-ai-drafts-screen-restricted">
          <View style={styles.emptyState}>
            <Ionicons
              name="lock-closed-outline"
              size={48}
              color={colors.textMuted}
              style={styles.emptyIcon}
            />
            <Text style={styles.emptyTitle}>Restricted</Text>
            <Text style={styles.emptyBody}>
              This view is only available to coach accounts.
            </Text>
          </View>
        </View>
      </ErrorBoundary>
    );
  }

  // LO-952 C1: the headline counts every card the list shows, the plan changes too.
  // DRAFTS-COUNT-M: from the one count, as coach Home and the Messages card count it (the read is off with the switch off).
  const ready = romanDraftsCount(query.data?.drafts, readStateOf(query), { n: path.data?.length, state: readStateOf(path) }).waiting;
  const bare = renderable.length === 0 && !looking && !query.isLoading && !path.isLoading && !hasPath && !pathFailed;
  // ROUND-989 (owner #203-E74; ctx#503 B-list frame, CD-68, CD-69, CD-72): the deep head (Back, Roman's mark, "Roman"
  // and its line), then on the page the queue line from the one count (REFINE-2-3: no tiles under it) and the done line. LS-952 B1,
  // LO-952 B1: all of it scrolls with the cards (a 320 pt screen at 130% text keeps room for them). The status band is
  // the head's deep while the list is focused (useStatusBarBandWhile above), and the screen keeps insets.top, so
  // a scrolled card stops below the clock. The frame's Chat and Drafts labels are not drawn (v1.1, #203-E81).
  const header = (
    <>
      <View style={[styles.head, !bare && styles.headBleed]} testID="pending-ai-drafts-head">
        <View style={styles.bar}>
          {navigation.canGoBack() ? (
            <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={styles.back} testID="pending-ai-drafts-back">
              <Ionicons name="chevron-back" size={26} color={forestPop.onDeep} />
            </Pressable>
          ) : null}
          <View style={styles.grow} />
          <RomanMark size={24} r={14} testID="pending-ai-drafts-mark" />
        </View>
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Roman</Text>
        <Text style={styles.line}>Your drafts, ready when you are.</Text>
      </View>
      <View style={[styles.queueBlock, bare && styles.headerSides]} testID="pending-ai-drafts-top"
        onLayout={({ nativeEvent }) => look({ block: nativeEvent.layout.y })}>
        {ready > 0 ? (
          <Text style={styles.queue} testID="pending-ai-drafts-queue">{`${ready} ${ready === 1 ? 'draft' : 'drafts'} to review`}</Text>
        ) : null}
        {done ? <DoneLine line={done} styles={styles} onLayout={({ nativeEvent }) => look({ line: nativeEvent.layout.y })} testID="pending-ai-drafts-done" /> : null}
      </View>
    </>
  );

  return (
    <ErrorBoundary>
      <View style={[styles.root, { paddingTop: insets.top }]} testID="pending-ai-drafts-screen">
        <AndroidKeyboardSpace><FlatList
          data={renderable}
          // The Copilot editors' number pad has no Done key: lift content over it, first tap lands, drag dismisses.
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          keyExtractor={(d) => d.id}
          onScroll={({ nativeEvent }) => look({ scrolled: nativeEvent.contentOffset.y })}
          scrollEventThrottle={32}
          renderItem={({ item }) => {
            const reply = checkInDraftOf(item);
            return reply ? (
              <CheckInDraftCard
                draft={reply}
                name={nameFor(reply.clientId)}
                onReview={() => setReviewing(reply)}
                onBack={() => navigation.navigate('ClientDetail', { clientId: reply.clientId, clientName: clientNames.get(reply.clientId) ?? '', initialTab: 'timeline' })}
              />
            ) : (
              <DraftCard
                draft={item}
                name={nameFor(item.subject_user_id)}
                first={firstWord(clientNames.get(item.subject_user_id ?? '') ?? '') || COPILOT_COPY.yourClient.toLowerCase()}
                capability={item.capability as CoachAiDraftCapability}
                styles={styles}
                onAnswer={answer}
                front={isFocused}
                {...answers.get(item.id)}
              />
            );
          }}
          contentContainerStyle={bare ? styles.emptyContainer : styles.listContainer}
          refreshControl={
            <RefreshControl
              refreshing={pulled}
              onRefresh={() => {
                setPulled(true);
                void Promise.all([query.refetch(), queryClient.invalidateQueries({ queryKey: PATH_DRAFTS_KEY })])
                  .finally(() => setPulled(false));
              }}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={<>{header}<PathChangeDrafts query={path} showError={!query.isError} /></>}
          ListEmptyComponent={<View style={styles.emptyFill}>{
            // QA-COACH-STATES-131: the shared skeleton and the calm error.
            !looking && (query.isError || (path.isError && !pathFailed)) ? (
              <QuietError
                message={loadFailureMessage(query.error ?? path.error, "Roman's drafts")}
                onRetry={() => void Promise.all([query.refetch(), path.isError && path.refetch()])}
                retrying={query.isError ? query.isFetching : path.isFetching}
                testID="pending-ai-drafts-error"
              />
            ) : looking || query.isLoading || path.isLoading ? (
              <QuietLoading label="Loading pending drafts" testID="pending-ai-drafts-loading" />
            ) : hasPath || pathFailed ? null : (
              <EmptyState
                styles={styles}
                colors={colors}
                title="No pending drafts"
                body="Ask Roman to draft something on a client's page."
              />
            )
          }</View>}
          testID="pending-ai-drafts-list"
        /></AndroidKeyboardSpace>
        {/* The strip takes the taps on it: under it stands a card the coach does not see, with its Approve. */}
        {done && past ? (
          <View style={[styles.strip, { top: insets.top }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="pending-ai-drafts-done-strip">
            <DoneLine line={done} styles={styles} />
          </View>
        ) : null}
        {reviewing ? (
          <CheckInDraftSheet
            clientId={reviewing.clientId}
            clientName={nameFor(reviewing.clientId)}
            first={firstWord(nameFor(reviewing.clientId))}
            checkInId={reviewing.checkInId}
            day={reviewing.day}
            draft={{ draftId: reviewing.draftId, body: reviewing.body }}
            onClose={() => setReviewing(null)}
          />
        ) : null}
      </View>
    </ErrorBoundary>
  );
}

// ─── Card ─────────────────────────────────────────────────────────────────

interface DraftCardProps extends DraftAnswer {
  draft: AiActionDraftRow;
  name: string;
  /** The client's first name, for the line after an approval. */
  first: string;
  capability: CoachAiDraftCapability;
  styles: ReturnType<typeof makeStyles>;
  onAnswer: (draftId: string, decision: DraftDecision, to: string) => void;
  /** The page is in front. */
  front: boolean;
}

const NO_CLIENTS: never[] = [];

/** A client with no name on the roster: "Client (their email)" where the roster holds it (DECISION 7947519213), else "Client". */
const unnamedClient = (email?: string) => (email ? `Client (${email})` : 'Client');

function DoneLine({ line, styles, onLayout, testID }: { line: string; styles: ReturnType<typeof makeStyles>; onLayout?: ViewProps['onLayout']; testID?: string }) {
  return (
    <View style={styles.done} onLayout={onLayout} testID={testID}>
      <Ionicons name="checkmark-circle-outline" size={20} color={B.deep} />
      <Text style={styles.doneText} testID={testID && `${testID}-text`}>{line}</Text>
    </View>
  );
}

/** How many exercises the card names; the others are counted. */
const NAMED = 3;

/**
 * Which workout the draft gives: its name, its exercises in short, and a tap opens it. Nothing while it is not read, when
 * it could not be read, and when it was taken out: the card then says what it always said.
 */
function DraftWorkout({ draftId, planId, styles }: { draftId: string; planId: string; styles: ReturnType<typeof makeStyles> }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data, isError } = useWorkoutPlan(planId);
  const plan = isError || data?.archived_at ? undefined : data;
  const ids = (plan?.exercises ?? []).map((e) => e.exercise_external_id);
  const { names } = useExerciseNames(ids.slice(0, NAMED));
  const title = plan?.name?.trim();
  if (!title) return null;
  // An exercise known by its id alone is counted, never shown as an id.
  const named = ids.slice(0, NAMED).flatMap((id) => {
    const words = libraryExerciseId(id) || /^exr_/i.test(id) ? '' : prettifyExerciseName(id);
    return names[id] ?? (words && words !== 'Exercise' ? words : []);
  });
  const more = ids.length - named.length;
  const line = named.length ? and([...named, ...(more ? [`${more}\u00a0more`] : [])]) : ids.length ? `${ids.length} ${ids.length === 1 ? 'exercise' : 'exercises'}` : '';
  return (
    <Pressable
      onPress={() => navigation.navigate('CoachWorkoutBuilder', { planId })} accessibilityRole="button"
      accessibilityLabel={line ? `${title}, ${line}` : title} accessibilityHint="Opens the workout builder"
      style={styles.workout} testID={`ai-draft-workout-${draftId}`}
    >
      <View style={styles.grow}>
        <Text style={styles.workoutName}>{title}</Text>
        {line ? <Text style={styles.workoutLine}>{line}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={B.ink} />
    </Pressable>
  );
}

const DraftCard = React.memo(function DraftCard({
  draft,
  name,
  first,
  capability,
  styles,
  onAnswer,
  front,
  busy,
  failed,
}: DraftCardProps): React.ReactElement {
  // An iPhone has no live region: each failure is spoken here once, with the page in front. Android reads the line itself.
  const said = useRef(false);
  useEffect(() => {
    if (!failed) said.current = false;
    if (!failed || !front || said.current) return;
    said.current = true;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(failed);
  }, [failed, front]);
  const planId = capability === 'draft.assign_workout' ? draft.payload?.workoutPlanId : undefined;
  const a11yBase = `${capabilityLabel(capability)} for ${name}`;
  // FIX-952R1: with larger text the badge goes under the title, so a narrow phone never splits "suggestion" mid-word.
  const badgeBelow = useWindowDimensions().fontScale > 1;
  const badge = (
    <View style={[styles.aiBadge, badgeBelow && styles.aiBadgeBelow]}>
      <Text style={styles.aiBadgeText}>AI draft</Text>
    </View>
  );
  return (
    <View style={styles.card} testID={`ai-draft-card-${capability}`}>
      {/* The header alone is one spoken element: on an iPhone `accessible` on the card would hide Approve and Reject. */}
      <View style={styles.cardHeaderRow} accessible accessibilityLabel={a11yBase}>
        <View style={styles.cardHeaderIconWrap}>
          <Ionicons
            name={iconForCapability(capability)}
            size={18}
            color={B.onDeep}
          />
        </View>
        <View style={styles.cardHeaderTextWrap}>
          <Text style={styles.cardTitle}>{capabilityLabel(capability)}</Text>
          <Text style={styles.cardSubtitle}>For {name}</Text>
          {badgeBelow ? badge : null}
        </View>
        {badgeBelow ? null : badge}
      </View>

      {typeof planId === 'string' && planId ? <DraftWorkout draftId={draft.id} planId={planId} styles={styles} /> : null}
      <View style={styles.cardPreviewWrap}>
        <Text style={styles.previewBody} numberOfLines={4}>
          {previewFor(draft)}
        </Text>
      </View>

      {failed ? (
        <Text style={styles.failed} accessibilityLiveRegion="polite" accessibilityRole="alert" testID={`ai-draft-failed-${draft.id}`}>
          {failed}
        </Text>
      ) : null}

      <View style={styles.cardActionRow}>
        {ANSWER_BUTTONS.map(({ decision, word, busyWord }) => {
          const text = decision === 'approve' ? styles.btnApproveText : styles.btnRejectText;
          const tapped = busy === decision;
          return (
            <Pressable
              key={decision}
              style={[styles.btn, decision === 'approve' ? styles.btnApprove : styles.btnReject, busy && !tapped && styles.btnDisabled]}
              onPress={() => onAnswer(draft.id, decision, first)}
              disabled={!!busy}
              accessibilityRole="button"
              accessibilityLabel={`${word} ${a11yBase}`}
              accessibilityState={{ busy: tapped }}
              testID={`ai-draft-${decision}-${draft.id}`}
            >
              {/* The first word keeps its room while the longer one stands over it: no button grows, no row breaks. */}
              <Text style={[text, tapped && styles.btnWordKept]}>{word}</Text>
              {tapped ? (
                <View style={[StyleSheet.absoluteFill, styles.btnBusy]}>
                  <FitText style={[text, styles.btnBusyText]} room={(_, scale) => Math.max(BTN_MIN, lineWidth([[word, text]]) * scale + 2 * BTN_SIDE) - 8}>
                    {busyWord}
                  </FitText>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

/** A button's least width and the room beside its word. */
const BTN_MIN = 96;
const BTN_SIDE = 18;
const ANSWER_BUTTONS = [
  { decision: 'reject', word: 'Reject', busyWord: 'Rejecting' },
  { decision: 'approve', word: 'Approve', busyWord: 'Approving' },
] as const;

function iconForCapability(c: CoachAiDraftCapability): keyof typeof Ionicons.glyphMap {
  switch (c) {
    case 'draft.assign_workout':
      return 'barbell-outline';
    case 'draft.assign_meal_plan':
      return 'nutrition-outline';
    case 'draft.send_notification':
      return 'notifications-outline';
  }
}

// ─── Empty state ──────────────────────────────────────────────────────────

interface EmptyStateProps {
  styles: ReturnType<typeof makeStyles>;
  colors: ThemeColors;
  title: string;
  body: string;
}

function EmptyState({ styles, colors, title, body }: EmptyStateProps): React.ReactElement {
  return (
    <View style={styles.emptyState}>
      <Ionicons
        name="document-text-outline"
        size={48}
        color={colors.textMuted}
        style={styles.emptyIcon}
      />
      <Text style={styles.emptyTitle}>{title}</Text>
      {body !== '' && <Text style={styles.emptyBody}>{body}</Text>}
    </View>
  );
}

// Re-export helpers so tests can target them without re-rendering the screen.
export { previewFor };
export type { AiActionDraftRow };

// ─── styles ───────────────────────────────────────────────────────────────

function makeStyles() {
  return StyleSheet.create({
    // K2 Style B (owner #196-D10): the drawn tiles and cards on the app page (owner #197-E6), colours from coachInboxB.
    root: { flex: 1, backgroundColor: B.page },
    // ROUND-989: the B-list frame's head, NeedsYouList's deep masthead (forestPop.deep, radius.sheet bottom corners),
    // edge to edge over the list's gutter; the frame's queue line in the page's small muted type.
    head: { backgroundColor: forestPop.deep, paddingHorizontal: layout.gutter, paddingBottom: spacing.xl, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
    headBleed: { marginHorizontal: -layout.gutter },
    bar: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin },
    grow: { flex: 1 },
    title: { ...typography.h1, color: forestPop.onDeep, marginTop: spacing.sm },
    line: { ...typography.bodySmall, color: forestPop.onDeepMuted, marginTop: spacing.md },
    queueBlock: { paddingTop: spacing.lg, paddingBottom: spacing.md },
    queue: { ...typography.bodySmall, color: B.muted },
    headerSides: { paddingHorizontal: 24 },
    back: { width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center' },
    // The check-in reply's own "Sent to" line (CheckInDraftSheet sentRow).
    done: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
    doneText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, fontWeight: '600', color: B.ink },
    strip: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 24, backgroundColor: B.page, borderBottomWidth: 1, borderBottomColor: B.line },

    listContainer: { paddingHorizontal: 24, paddingBottom: 32 },
    emptyContainer: { flexGrow: 1 },
    // The empty and error states stay in the middle of the room under the header.
    emptyFill: { flexGrow: 1, justifyContent: 'center' },

    card: { backgroundColor: B.tile, borderRadius: radius.card, padding: spacing.md, marginBottom: 12 },
    cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    cardHeaderIconWrap: { width: 36, height: 36, borderRadius: radius.chip, backgroundColor: B.deep, alignItems: 'center', justifyContent: 'center' },
    cardHeaderTextWrap: { flex: 1 },
    cardTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 22, fontWeight: '600', color: B.ink },
    cardSubtitle: { ...typography.bodySmall, color: B.muted, marginTop: 2 },
    aiBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: B.chip },
    aiBadgeBelow: { alignSelf: 'flex-start', marginTop: 6 },
    aiBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18, fontWeight: '600', color: B.deep },

    workout: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: layout.touchMin, marginTop: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.button, backgroundColor: B.chip },
    workoutName: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, fontWeight: '600', color: B.ink },
    workoutLine: { ...typography.bodySmall, color: B.muted, marginTop: 2 },
    cardPreviewWrap: { marginTop: 10 },
    previewBody: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: B.body },

    cardActionRow: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: spacing.sm, marginTop: 14 },
    btn: { minHeight: 44, paddingVertical: 10, paddingHorizontal: BTN_SIDE, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', minWidth: BTN_MIN },
    btnReject: { borderWidth: 1, borderColor: B.line, backgroundColor: B.chip },
    btnRejectText: { ...typography.bodyMd, color: B.ink },
    btnApprove: { backgroundColor: B.deep },
    btnApproveText: { ...typography.bodyMd, color: B.onDeep },
    btnDisabled: { opacity: 0.5 },
    btnWordKept: { opacity: 0 },
    btnBusy: { justifyContent: 'center', paddingHorizontal: 4 },
    btnBusyText: { textAlign: 'center' },
    failed: { ...typography.bodySmall, color: B.ink, marginTop: 14 },

    emptyState: { alignItems: 'center', paddingHorizontal: 32 },
    emptyIcon: { marginBottom: 12 },
    emptyTitle: { ...typography.h3, color: B.ink, textAlign: 'center' },
    emptyBody: { ...typography.body, color: B.body, textAlign: 'center', marginTop: 8 },
  });
}
