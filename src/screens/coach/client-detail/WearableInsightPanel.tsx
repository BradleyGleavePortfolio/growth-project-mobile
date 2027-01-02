/**
 * WearableInsightPanel — the small, progressively-disclosed coach AI insight
 * card (PR-HK-5a). Placed below the anomaly band on the coach client-detail
 * Fitness and Recovery tabs (UX plan §4.4). NOT a full chat — a restrained
 * card that collapses to a one-line observation + a neutral confidence chip
 * and expands to the full observation → hypothesis → suggested action → draft
 * preview → "Review message" CTA (UX plan §4.5, §6.1).
 *
 * Design intelligence mapped:
 *   - Progressive disclosure (bible §4.5): collapsed by default, the whole card
 *     is the tap target; expanded reveals the four fields + CTA.
 *   - Bucket tint at low saturation (UX §4.4): reuses HK-3a/3b `toneTokens`
 *     (warm = H&F, cool = S&R). NO hex literals — design tokens only.
 *   - Confidence chip is neutral, never green-for-good (UX §6.3 / bible §4.7).
 *   - CALM error/empty handling (bible §2.2): every loading/empty/error state
 *     carries copy + (where applicable) a CTA; never a bare spinner (R0).
 *   - Reduce-motion honoured (a11y): the expand fade respects
 *     `useReduceMotion()`, mirroring HK-3b `HrvTrendCard`.
 *
 * Honesty / graceful degradation (#36/#50): the approve endpoint is LIVE as of
 * HK-6a. A successful send closes the sheet and shows the forward hook; a
 * successful dismiss closes the sheet and folds the card, with no "Sent" claim
 * (nothing was sent). A refusal surfaces sanitized, recoverable error copy in
 * the sheet with a Retry CTA — never a silent failure and never a fabricated
 * success that would hide a real outage.
 *
 * ROMAN-REFUSED-M: each approve or edit is a NEW message on the server. So a
 * send whose answer is lost has no Retry and both send buttons go off, and a
 * send in flight keeps the sheet open. An `approve` whose text is no longer
 * Roman's (400) reads the insight again inside the open sheet.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import axios from 'axios';
import { useWindowInsets } from '../../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { Ionicons } from '@expo/vector-icons';
import AiRefusalNotice from '../../../components/ai/AiRefusalNotice';
import RomanFace from '../../../components/roman/RomanFace';
import { aiRefusalOf } from '../../../lib/ai/aiRefusal';
import { sendAnswer } from '../../../lib/ai/draftAnswer';
import { ZodError } from 'zod';

import {
  colors,
  radius,
  spacing,
  typography,
  withAlpha,
} from '../../../theme/tokens';
import { SkeletonLine } from '../../../components/SkeletonLoader';
import { useReduceMotion } from '../../client/wearables/components/useReduceMotion';
import { toneForBucket, toneTokens } from '../../client/wearables/wearablesTheme';
import {
  CONFIDENCE_LABEL,
  CONFIDENCE_PCT,
  isEmptyInsight,
  type CoachInsight,
  type CoachInsightResponse,
  type ConfidenceLevel,
  type WearableMetricBucket,
} from '../../../api/wearableInsightsApi';
import { useApproveDraft, useCoachInsight } from '../../../hooks/useWearableInsight';

const DRAFT_MAX = 1000;
const DRAFT_PREVIEW_LINES = 2;
/** How long the post-send forward hook holds before the panel refetches (§5.3). */
const FORWARD_HOOK_MS = 3_000;

export interface WearableInsightPanelProps {
  /** Which surface this panel renders for. HK-5a ships the coach side. */
  side: 'coach';
  bucket: WearableMetricBucket;
  clientId: string;
  /**
   * Client's first name for the post-send closure copy ("Sent to Maria",
   * UX §4.5 step 5). Optional — the host tab does not currently thread the
   * name through, so we fall back to a warm, honest generic ("Sent to your
   * client") rather than rendering an empty name.
   */
  clientFirstName?: string;
}

/**
 * Map a thrown fetch error to sanitized, user-safe copy (#12 — never leak
 * stack traces / internal paths / query text to the surface). Status-aware so
 * the coach gets an actionable line, not a raw message.
 */
function sanitizeError(error: unknown): string {
  if (error instanceof ZodError) {
    return "This insight came back in an unexpected shape, so it is not shown. It has been reported.";
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    if (status === 403) return "You don't have access to this client's insights.";
    if (status === 404) return 'No insight is available for this client yet.';
    if (status >= 500) return 'The server is temporarily unavailable.';
    if (status === 0) return 'Check your connection and try again.';
  }
  return "This insight did not load.";
}

/**
 * Map an approve-send failure to sanitized, recoverable copy (#12 — never leak
 * internals). Deliberately generic + action-oriented: the coach just needs to
 * know it didn't send and that retrying is safe. A 404 here is NOT a degraded
 * fallback (HK-6a shipped the endpoint) — it is a real failure, surfaced as a
 * recoverable error, not masked as success (#36).
 */
function sanitizeSendError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    if (status === 403) return "You don't have access to message this client.";
    if (status === 0) return 'Check your connection and try again.';
  }
  return "Couldn't send right now. Try again.";
}

const NEW_VERSION = 'Roman wrote a new version since this page was opened. Read it before you send it.';
const maybeSentLine = (firstName?: string) =>
  `This may have been sent already. Look in your messages with ${firstName || 'this client'} before you send it again.`;

/** 400 WEARABLE_SUGGESTION_MISMATCH: Roman's stored text is another one by now, and nothing was sent. */
const isOldSuggestion = (error: unknown) =>
  axios.isAxiosError(error) && error.response?.status === 400 &&
  (error.response.data as { error?: unknown } | undefined)?.error === 'WEARABLE_SUGGESTION_MISMATCH';

export function WearableInsightPanel({
  bucket,
  clientId,
  clientFirstName,
}: WearableInsightPanelProps) {
  const tone = toneTokens(toneForBucket(bucket));
  // AA-safe foreground/fill (≥4.5:1 on bone & cream). Raw `tone.accent`
  // (warm camel) is only ~2.70:1 on bone, so it stays on borders/icons only.
  const toneInk = tone.accentInk;
  const reduceMotion = useReduceMotion();

  const [expanded, setExpanded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draftPreviewExpanded, setDraftPreviewExpanded] = useState(false);
  // The text of a send whose answer was lost: the sheet opened again holds it and says so. Only for the client and Roman's
  // text it was sent for, until a send went, and in this page alone, which goes when the coach signs out.
  const [maybeSent, setMaybeSent] = useState<{ clientId: string; roman: string; text: string } | null>(null);
  // Holds the forward-hook copy after a successful send (§5.3); null otherwise.
  const [sentHook, setSentHook] = useState<string | null>(null);

  const query = useCoachInsight({ clientId, bucket });
  // A read again, asked for by the open sheet, that ends in a refusal or in nothing to send takes the sheet with it: the
  // card says why. After any other failure the sheet stays with its text.
  const refusal = query.isError ? aiRefusalOf(query.error) : null;
  const nothingToSend = refusal != null || (query.data != null && isEmptyInsight(query.data));
  useEffect(() => {
    if (nothingToSend) setSheetOpen(false);
  }, [nothingToSend]);

  // ── Expand fade (reduce-motion aware), mirroring HK-3b HrvTrendCard. ──
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!expanded) {
      fade.setValue(0);
      return;
    }
    if (reduceMotion) {
      fade.setValue(1);
      return;
    }
    const anim = Animated.timing(fade, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [expanded, reduceMotion, fade]);

  // After a successful send, hold the forward hook, then refetch (§5.3).
  useEffect(() => {
    if (sentHook == null) return;
    const t = setTimeout(() => {
      setSentHook(null);
      void query.refetch();
    }, FORWARD_HOOK_MS);
    return () => clearTimeout(t);
    // `query` is stable enough here; we intentionally key only off the hook so
    // the timer is not reset by unrelated query-object identity churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentHook]);

  const onToggle = useCallback(() => setExpanded((v) => !v), []);
  const onOpenSheet = useCallback(() => setSheetOpen(true), []);
  const onCloseSheet = useCallback(() => setSheetOpen(false), []);
  const onSent = useCallback(
    (firstName?: string) => {
      setSheetOpen(false);
      setMaybeSent(null);
      setSentHook(`Sent to ${firstName && firstName.length > 0 ? firstName : 'your client'}`);
    },
    [],
  );
  // A dismiss sends nothing, so it never shows the "Sent" hook: the sheet
  // closes and the card folds back to its one-line observation.
  const onDismissed = useCallback(() => {
    setSheetOpen(false);
    setExpanded(false);
  }, []);

  const onRetry = useCallback(() => {
    void query.refetch();
  }, [query]);

  // ── Post-send forward hook (§5.3) takes over the card briefly. ──
  if (sentHook != null) {
    return (
      <View
        style={[styles.card, { borderColor: tone.track, backgroundColor: tone.tint }]}
        testID="coach-insight-sent"
      >
        <View style={styles.row}>
          <Ionicons name="checkmark-circle-outline" size={18} color={tone.accent} />
          <Text style={styles.sentText} accessibilityRole="text">
            {sentHook}
          </Text>
        </View>
        <Text style={styles.secondary}>
          Their reply is folded into the next insight.
        </Text>
      </View>
    );
  }

  // ── Loading: skeleton, never a bare spinner (R0). ──
  if (query.isLoading) {
    return (
      <View
        style={[styles.card, { borderColor: tone.track }]}
        accessibilityLabel="Loading Roman's insight"
        testID="coach-insight-loading"
      >
        <View style={styles.headerRow}>
          <SkeletonLine width="62%" height={14} />
          <SkeletonLine width={86} height={20} />
        </View>
        <SkeletonLine width="90%" height={12} style={styles.skeletonGap} />
        <SkeletonLine width="74%" height={12} style={styles.skeletonGap} />
      </View>
    );
  }

  // ── R2b refusal: this client has not allowed AI help (the coach still sees
  //    their data), or a server-side egress block with a support reference.
  //    Never "you don't have access". ──
  if (refusal) {
    return (
      <View style={[styles.card, { borderColor: tone.track }]} testID="coach-insight-refused">
        <AiRefusalNotice
          refusal={refusal}
          audience="coach"
          surface="insight"
          onRetry={onRetry}
          compact
          testID="coach-insight-ai-refusal"
        />
      </View>
    );
  }

  // ── Error: sanitized copy + secondary line + Retry (R0: copy + CTA). ──
  if (query.isError && !sheetOpen) {
    const secondary = sanitizeError(query.error);
    return (
      <View
        style={[styles.card, { borderColor: tone.track }]}
        testID="coach-insight-error"
      >
        <View style={styles.row}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.stone} />
          <Text style={styles.primary} accessibilityRole="alert">
            This insight did not load.
          </Text>
        </View>
        <Text style={styles.secondary} numberOfLines={1}>
          {secondary}
        </Text>
        <Pressable
          style={[styles.retryBtn, { borderColor: tone.accent }]}
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading the insight"
          testID="coach-insight-retry"
        >
          <Text style={[styles.retryText, { color: toneInk }]}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const insight = query.data;
  if (insight == null) {
    // Defensive: a settled, non-error query with no data. Treat as empty copy
    // rather than rendering nothing (never a blank card).
    return <EmptyPanel tone={tone} />;
  }

  // ── Empty branch (is_empty): literal copy + secondary line, NO chip. ──
  if (isEmptyInsight(insight)) {
    return <EmptyPanel tone={tone} />;
  }

  const level = insight.confidence_level;

  return (
    <>
      {/* The whole card is the tap, its head the element that is spoken: VoiceOver reaches nothing inside one (SPEAK-13). */}
      <Pressable
        accessible={false}
        onPress={onToggle}
        style={[styles.card, { borderColor: tone.track, backgroundColor: tone.tint }]}
      >
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`Roman's insight, ${CONFIDENCE_LABEL[level]}, ${insight.observation}${expanded ? '' : ', tap to expand'}`}
          style={styles.headerRow}
          testID="coach-insight-panel"
        >
          <View style={styles.titleWrap}>
            <RomanFace size={20} />
            <Text style={styles.observation} numberOfLines={expanded ? undefined : 1}>
              {insight.observation}
            </Text>
          </View>
          <ConfidenceChip level={level} accent={tone.accent} />
        </Pressable>

        {expanded && (
          <Animated.View style={{ opacity: fade }} testID="coach-insight-expanded">
            <Field label="Possible reason" value={insight.hypothesis} />
            <Field label="Suggested action" value={insight.suggested_action} />

            <Text style={styles.fieldLabel}>Draft message</Text>
            <Text
              style={styles.draftPreview}
              numberOfLines={draftPreviewExpanded ? undefined : DRAFT_PREVIEW_LINES}
            >
              {insight.suggested_message_draft}
            </Text>
            <Pressable
              onPress={() => setDraftPreviewExpanded((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={draftPreviewExpanded ? 'Show less of the draft' : 'Read more of the draft'}
              testID="coach-insight-readmore"
            >
              <Text style={[styles.readMore, { color: toneInk }]}>
                {draftPreviewExpanded ? 'Show less' : 'Read more'}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.reviewCta, { backgroundColor: toneInk }]}
              onPress={onOpenSheet}
              accessibilityRole="button"
              accessibilityLabel="Review message before sending"
              testID="coach-insight-review-cta"
            >
              <Ionicons name="create-outline" size={16} color={colors.bone} />
              <Text style={styles.reviewCtaText}>Review message</Text>
            </Pressable>
          </Animated.View>
        )}
      </Pressable>

      {sheetOpen && (
        <MessageDraftReviewSheet
          visible={sheetOpen}
          insight={insight}
          clientId={clientId}
          bucket={bucket}
          clientFirstName={clientFirstName}
          accentInk={toneInk}
          maybeSent={maybeSent?.clientId === clientId && maybeSent.roman === insight.suggested_message_draft ? maybeSent.text : null}
          onMaybeSent={(text) => setMaybeSent({ clientId, roman: insight.suggested_message_draft, text })}
          onReadAgain={query.refetch}
          onClose={onCloseSheet}
          onSent={onSent}
          onDismissed={onDismissed}
        />
      )}
    </>
  );
}

/** The "not enough data" empty surface (UX §3.4). NO confidence chip. */
function EmptyPanel({ tone }: { tone: ReturnType<typeof toneTokens> }) {
  return (
    <View
      style={[styles.card, { borderColor: tone.track }]}
      testID="coach-insight-empty"
    >
      <View style={styles.row}>
        <Ionicons name="hourglass-outline" size={18} color={colors.stone} />
        <Text style={styles.primary}>Not enough data yet</Text>
      </View>
      <Text style={styles.secondary}>
        Once there are about 3 days of data, Roman will flag patterns.
      </Text>
    </View>
  );
}

/** Neutral confidence pill — label + percentage. Never green-for-good (§6.3). */
function ConfidenceChip({
  level,
  accent,
}: {
  level: ConfidenceLevel;
  accent: string;
}) {
  return (
    <View
      style={[styles.chip, { borderColor: withAlpha(accent, 0.4) }]}
      accessibilityLabel={`Confidence: ${CONFIDENCE_LABEL[level]}, ${CONFIDENCE_PCT[level]} percent`}
      testID="coach-insight-confidence"
    >
      <Text style={styles.chipText}>
        {CONFIDENCE_LABEL[level]} ({CONFIDENCE_PCT[level]}%)
      </Text>
    </View>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

/**
 * MessageDraftReviewSheet — the review / edit / approve modal (UX §4.5).
 * Editable multiline draft, three actions (Approve & send / Edit then send /
 * Dismiss). Never auto-sends. What is sent is what the box holds: Roman's text
 * byte for byte is an `approve`; any other byte (a space included) makes it
 * the coach's `edit`, so Approve & send is off while the text differs. A
 * successful send closes via `onSent`, a successful dismiss via `onDismissed`;
 * a failure keeps the sheet open with sanitized copy + a Retry CTA (#36/#50),
 * but for a send that may have gone (ROMAN-REFUSED-M, top of the file).
 */
function MessageDraftReviewSheet({
  visible,
  insight,
  clientId,
  bucket,
  clientFirstName,
  accentInk,
  maybeSent,
  onMaybeSent,
  onReadAgain,
  onClose,
  onSent,
  onDismissed,
}: {
  visible: boolean;
  insight: CoachInsight;
  clientId: string;
  bucket: WearableMetricBucket;
  clientFirstName?: string;
  /** AA-safe foreground/fill threaded from the host (see {@link ToneTokens}). */
  accentInk: string;
  /** The text of an earlier send that got no answer; the coach was told to look first. */
  maybeSent: string | null;
  onMaybeSent: (text: string) => void;
  /** Reads the insight again; this sheet stays open and gets it as `insight`. */
  onReadAgain: () => Promise<{ data?: CoachInsightResponse }>;
  onClose: () => void;
  onSent: (firstName?: string) => void;
  onDismissed: () => void;
}) {
  const original = insight.suggested_message_draft;
  const [body, setBody] = useState(maybeSent ?? original);
  // Set when the mutation throws a real error (the only failure path now the
  // HK-6a endpoint is live). Drives the sanitized, recoverable error row.
  const [errorCopy, setErrorCopy] = useState<string | null>(null);
  const [lost, setLost] = useState(false); // a send of this sheet got no answer: nothing more is sent from it
  const [reading, setReading] = useState(false);
  const [newVersion, setNewVersion] = useState(false);
  // Roman's text changed under the open sheet: it comes into the box only while the coach has typed nothing.
  const shown = useRef(original);
  useEffect(() => {
    const before = shown.current;
    if (before === original) return;
    shown.current = original;
    if (body !== before) return;
    setBody(original);
    setNewVersion(true);
  }, [original, body]);
  // Remember the exact action + body of the last attempt so Retry replays it
  // faithfully (F4) — a failed `dismiss` must NOT become an `approve`, and a
  // failed `approve` must replay its ORIGINAL body, not a body edited since.
  const lastAttemptRef = useRef<{
    action: 'approve' | 'edit' | 'dismiss';
    draftBody: string;
  } | null>(null);

  const approve = useApproveDraft();
  // As the shared Screen: the safe-area context, or no inset outside a provider.
  // OFFLINE-BAND-ROOT-M: a Modal draws from the window's top, over the band: the window's insets, not the area's.
  const topInset = useWindowInsets().top;
  // Exact comparison, never trimmed: the server refuses an `approve` whose
  // text is not Roman's stored suggestion.
  const edited = body !== original;

  // One request at a time, also for two taps in one moment. While it runs the sheet stays: closed and opened again, it
  // would offer a second send beside the first.
  const inFlight = useRef(false);
  const run = useCallback(
    (action: 'approve' | 'edit' | 'dismiss', draftBody: string) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setNewVersion(false);
      lastAttemptRef.current = { action, draftBody };
      setErrorCopy(null);
      approve.mutate(
        { clientId, bucket, draftBody, action },
        {
          // `onSuccess` only fires for the sole success shape (`status: 'ok'`).
          // A send runs the forward hook; a dismiss sent nothing, so no hook.
          onSuccess: () => {
            inFlight.current = false;
            if (action === 'dismiss') onDismissed();
            else onSent(clientFirstName);
          },
          onError: (err) => {
            if (isOldSuggestion(err)) {
              setReading(true);
              // A new text comes into the box through `insight`. A failed read, or the same text again: today's line and Retry.
              void onReadAgain().then(({ data }) => {
                inFlight.current = false;
                setReading(false);
                if (!data || isEmptyInsight(data) || data.suggested_message_draft === draftBody) setErrorCopy(sanitizeSendError(err));
              });
              return;
            }
            inFlight.current = false;
            if (action !== 'dismiss' && sendAnswer(err) === 'unknown') {
              setLost(true);
              onMaybeSent(draftBody);
            } else setErrorCopy(sanitizeSendError(err));
          },
        },
      );
    },
    [approve, clientId, bucket, clientFirstName, onSent, onDismissed, onMaybeSent, onReadAgain],
  );

  const busy = approve.isPending || reading;
  const canApprove = !busy && !edited && !lost;
  const canEdit = !busy && edited && !lost;
  const line = errorCopy ?? (lost || maybeSent !== null ? maybeSentLine(clientFirstName) : newVersion ? NEW_VERSION : null);
  const close = () => { if (!inFlight.current || reading) onClose(); }; // while it only reads, nothing is on its way

  const onRetrySend = useCallback(() => {
    // Guard against replaying an already-in-flight request (#28 race). Retry
    // only shows after a failed `run`, which always records its attempt.
    const last = lastAttemptRef.current;
    if (busy || last == null) return;
    run(last.action, last.draftBody);
  }, [busy, run]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={close}
      accessibilityViewIsModal
    >
      {/* The sheet rises above the keyboard (as LogPlannedMealButton); the backdrop behind it still closes. */}
      <KeyboardAvoidingView style={styles.scrim} testID="coach-insight-keyboard-avoider">
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Dismiss the review sheet"
          onPress={close}
        />
        {/* Capped below the status bar: the draft scrolls, Approve / Edit / Dismiss stay pinned above the keyboard. */}
        <View style={[styles.sheet, { marginTop: topInset + spacing.md }]} testID="coach-insight-sheet">
          <View style={styles.grabber} accessibilityElementsHidden />
          <ScrollView
            style={styles.sheetBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            testID="coach-insight-sheet-body"
          >
            <Text style={styles.sheetTitle} accessibilityRole="header">
              Review message
            </Text>
            <Text style={styles.secondary}>
              Edit if you like — nothing sends until you approve.
            </Text>

            <TextInput
              style={styles.input}
              value={body}
              onChangeText={setBody}
              editable={!busy && !lost} // what is kept is what was sent
              multiline
              maxLength={DRAFT_MAX}
              accessibilityLabel="Editable message draft"
              testID="coach-insight-draft-input"
              placeholder="Message to your client"
              placeholderTextColor={colors.stone}
            />
            <Text style={styles.charCount}>
              {body.length}/{DRAFT_MAX}
            </Text>
          </ScrollView>

          {line != null && (
            <View style={styles.sheetErrorRow}>
              <Text style={styles.errorCopy} accessibilityRole="alert" testID="coach-insight-sheet-error">
                {line}
              </Text>
              {errorCopy != null && (
                <Pressable
                  onPress={onRetrySend}
                  accessibilityRole="button"
                  accessibilityLabel="Retry sending"
                  testID="coach-insight-sheet-retry"
                >
                  <Text style={[styles.readMore, { color: accentInk }]}>Retry</Text>
                </Pressable>
              )}
            </View>
          )}

          <Pressable
            style={[
              styles.primaryBtn,
              { backgroundColor: canApprove ? accentInk : colors.stone },
            ]}
            onPress={() => run('approve', original)}
            disabled={!canApprove}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canApprove, busy }}
            accessibilityLabel="Approve and send the message"
            testID="coach-insight-approve"
          >
            {busy ? (
              <ActivityIndicator color={colors.bone} />
            ) : (
              <Text style={styles.primaryBtnText}>Approve &amp; send</Text>
            )}
          </Pressable>

          <Pressable
            style={[
              styles.secondaryBtn,
              { borderColor: canEdit ? accentInk : colors.stone },
            ]}
            onPress={() => run('edit', body)}
            disabled={!canEdit}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canEdit }}
            accessibilityLabel="Send your edited message"
            testID="coach-insight-edit-send"
          >
            <Text
              style={[
                styles.secondaryBtnText,
                { color: canEdit ? accentInk : colors.stone },
              ]}
            >
              Edit then send
            </Text>
          </Pressable>

          <Pressable
            style={styles.ghostBtn}
            onPress={() => run('dismiss', '')}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Dismiss this insight"
            testID="coach-insight-dismiss"
          >
            <Text style={styles.ghostBtnText}>Dismiss</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.cream,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  observation: {
    ...typography.bodyMd,
    color: colors.ink,
    flex: 1,
  },
  primary: {
    ...typography.body,
    color: colors.ink,
    flex: 1,
  },
  secondary: {
    ...typography.bodySmall,
    color: colors.charcoal,
    marginTop: spacing.xs,
  },
  sentText: {
    ...typography.bodyMd,
    color: colors.ink,
    flex: 1,
  },
  skeletonGap: {
    marginTop: spacing.sm,
  },
  field: {
    marginTop: spacing.md,
  },
  fieldLabel: {
    ...typography.eyebrow,
    color: colors.charcoal,
    marginTop: spacing.md,
  },
  fieldValue: {
    ...typography.body,
    color: colors.ink,
    marginTop: spacing.xs,
  },
  draftPreview: {
    ...typography.body,
    color: colors.charcoal,
    marginTop: spacing.xs,
    fontStyle: 'italic',
  },
  readMore: {
    ...typography.bodySmall,
    marginTop: spacing.xs,
  },
  reviewCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
  },
  reviewCtaText: {
    ...typography.bodyMd,
    color: colors.bone,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2 + 1,
    backgroundColor: colors.bone,
  },
  chipText: {
    ...typography.micro,
    color: colors.charcoal,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
  },
  retryText: {
    ...typography.bodyMd,
  },
  // ── Sheet ──
  scrim: {
    flex: 1,
    backgroundColor: withAlpha(colors.ink, 0.45),
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bone,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing['2xl'],
    flexShrink: 1,
  },
  sheetBody: {
    flexGrow: 0,
    flexShrink: 1,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.stone,
    marginBottom: spacing.lg,
  },
  sheetTitle: {
    ...typography.h3,
    color: colors.ink,
  },
  input: {
    ...typography.body,
    color: colors.ink,
    borderWidth: 1,
    borderColor: colors.camel,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 96,
    maxHeight: 120, // a long draft scrolls inside the field instead of pushing the sheet off screen
    textAlignVertical: 'top',
    marginTop: spacing.md,
  },
  charCount: {
    ...typography.micro,
    // charcoal on bone = 8.0:1 (AA PASS); stone (#B1A89F) was ~2.05:1 and is
    // reserved for borders/dividers/disabled affordances (F6).
    color: colors.charcoal,
    alignSelf: 'flex-end',
    marginTop: spacing.xs,
  },
  sheetErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  errorCopy: {
    ...typography.bodySmall,
    color: colors.error,
    flex: 1,
  },
  primaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
    minHeight: 48,
  },
  primaryBtnText: {
    ...typography.bodyMd,
    color: colors.bone,
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  secondaryBtnText: {
    ...typography.bodyMd,
  },
  ghostBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    marginTop: spacing.xs,
  },
  ghostBtnText: {
    ...typography.bodySmall,
    color: colors.charcoal,
  },
});

export default WearableInsightPanel;
