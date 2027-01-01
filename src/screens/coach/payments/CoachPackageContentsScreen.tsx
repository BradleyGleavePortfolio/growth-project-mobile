/**
 * CoachPackageContentsScreen — the coach content-authoring shell (PR-17 M2).
 *
 * One-sentence screen test: "This is where the coach authors package content."
 *
 * This screen LISTS a package's contents and lets the coach ADD / EDIT /
 * REMOVE them via the M1 `coachPackageContentsApi`. Each row carries a per-row
 * "Push to existing" affordance — but in M2 that is a PLACEHOLDER hook only
 * (`onPushPress(content)`); the push-vs-future prompt (M3), the confirm-preview
 * modal (M4), and the final wiring (M5) are out of scope here. The placeholder
 * seam is deliberately a single callback so M5 can wire it without restructuring
 * this file.
 *
 * UI Bible adherence:
 *   • Hick's Law — one primary path ("Add content"); destructive/secondary
 *     actions are de-emphasized; the safe default cadence lives in the form.
 *   • Miller's Law — each row exposes ≤5 elements (title, type, cadence, and a
 *     compact action group).
 *   • Warm copy — the empty state reads "No content yet. Add the first piece.",
 *     never "No data".
 *   • Consistency — reuses useTheme() semantic tokens (forest accent / cream
 *     background, never literal hex),
 *     the primary-button TouchableOpacity style from CoachPackageEditScreen
 *     :397-411, and HapticPressable + haptics (lightTap/mediumTap). No emoji,
 *     no hardcoded hex, no new design dependency.
 *
 * Reorder is intentionally omitted in M2 (clean seam): the M1 client exposes
 * `coachPackageContentsApi.reorder`, and rows render in `display_order`, so a
 * later unit can add drag-reorder without reshaping the list.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  type NavigationProp,
  type ParamListBase,
  type RouteProp,
} from '@react-navigation/native';

import {
  AttachContentBody,
  coachPackageContentsApi,
  MinutesRange,
  PackageContent,
  PatchContentBody,
  PushAudience,
} from '../../../api/packageContentsApi';
import { generateIdempotencyKey } from '../../../utils/idempotency';
import { errorCode, errorMessage } from '../../../types/common';
import {
  lightTap,
  mediumTap,
  successTap,
  warningTap,
} from '../../../utils/haptics';
import { useTheme } from '../../../theme/ThemeProvider';
import type { SemanticTokens } from '../../../theme/tokens';
import { colors, layout, radius, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui';
import HapticPressable from '../../../components/HapticPressable';
import { useStatusBarBand } from '../../../components/StatusBarBand';
import GreenBack from '../../../components/coach/GreenBack';
import { Masthead } from '../meals/mealUi';
import ContentAttachForm, { assetTypeLabel } from './contents/ContentAttachForm';
import { firstWords, spoken } from './contents/messageWords';
import { handLine, inOrderOfDays, isText, nineOn, timeOf } from './contents/planWords';
import PushPromptSheet from './contents/PushPromptSheet';
import PushConfirmModal from './contents/PushConfirmModal';

// Resolved audience for THIS push (decision #1, per-push). M5 defaults to
// 'active' (active clients); the confirm modal shows the resolved count/label.
// Module-scope constants so handlers don't need them in their dependency lists.
const PUSH_AUDIENCE: PushAudience = 'active';
const activeClients = (count: number) => (count === 1 ? 'active client' : 'active clients');

type ParamList = {
  CoachPackageContents: { packageId: string; title?: string };
};
interface Props {
  navigation: NavigationProp<ParamListBase>;
  route: RouteProp<ParamList, 'CoachPackageContents'>;
}

/**
 * Whether the piece at this place is ever sent: not on a milestone, and on completion only when a saved workout that is
 * sent itself stands right before it.
 */
function goesOut(rows: PackageContent[], at: number): boolean {
  const row = rows[at];
  if (!row || row.cadence_kind === 'on_milestone') return false;
  if (row.cadence_kind !== 'on_completion') return true;
  return rows[at - 1]?.asset_type === 'workout_plan' && goesOut(rows, at - 1);
}

/** The strip behind the clock lies over the page: while the veil is there it lets the dimmed green through. */
function DimmedClock() {
  useStatusBarBand('transparent');
  return null;
}

/** A text is named by its first words, any other piece by its title. */
const contentTitleOf = (content: PackageContent) =>
  (isText(content) ? firstWords(content.display_caption ?? '') : content.display_title?.trim()) || assetTypeLabel(content);

export default function CoachPackageContentsScreen({ navigation, route }: Props) {
  const { semanticColors } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors), [semanticColors]);
  const { fontScale } = useWindowDimensions();
  const { packageId, title } = route.params;

  const [contents, setContents] = useState<PackageContent[]>([]);
  const [afterMinutes, setAfterMinutes] = useState<MinutesRange>(); // what this server can do (MSG-TIME-M)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<PackageContent | null>(null);
  const [saving, setSaving] = useState(false);

  // ── Per-card push flow state (PR-17 M5, decision #12) ──────────────────────
  // The push flow is a small state machine confined to this screen:
  //   pushTarget set  → PushPromptSheet visible (the M3 push-vs-future choice)
  //   confirmVisible  → PushConfirmModal visible (the M4 preview + date + notify)
  // `pushTarget` is the content row the coach tapped; it stays set across the
  // prompt → confirm hops so the confirm step knows which content to push.
  const [pushTarget, setPushTarget] = useState<PackageContent | null>(null);
  const [promptVisible, setPromptVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [audienceCount, setAudienceCount] = useState(0);
  const [buyerNotify, setBuyerNotify] = useState(true); // default ON (decision #9)
  const [fireAt, setFireAt] = useState<Date | null>(null); // coach picks (decision #2)
  const [pushSubmitting, setPushSubmitting] = useState(false);
  // Calm loading affordance during the pushPreview round-trip (P2): the prompt
  // sheet has closed, but the confirm modal cannot open until preview resolves.
  // Without this the screen shows a "dead" moment. We render a calm overlay
  // (warm, no "Loading…" text, no spinner-flash jank if preview is instant).
  const [previewLoading, setPreviewLoading] = useState(false);

  // ── Synchronous push guards (PR-17 M5 P0 fix, decision #8 / #19 / R19) ─────
  // React state (`pushSubmitting`) updates are async/batched, so a fast
  // DOUBLE-TAP on Confirm in the SAME tick both see `pushSubmitting === false`
  // and fire push twice — and worse, each tap minted a NEW idempotency key, so
  // the backend saw two DIFFERENT keys and could NOT dedupe → double delivery.
  //
  // The fix is two refs (refs are written synchronously; state is not):
  //   • submitInFlightRef — set true at the TOP of the confirm handler BEFORE
  //     any await; a synchronous second tap bails immediately. Reset in finally.
  //   • pushIdemKeyRef — ONE stable idempotency key per push INTENT, minted
  //     once when the intent begins (preview resolves / confirm modal opens)
  //     and reused for the push call AND any retry of the SAME intent. A
  //     brand-new intent (new modal open) gets a fresh key.
  const submitInFlightRef = useRef(false);
  const pushIdemKeyRef = useRef<string | null>(null);

  // ── Synchronous preview/intent guards (PR-17 M5 R2 P0 fix) ────────────────
  // A fast DOUBLE-TAP on the prompt's "Send to existing buyers" can start TWO
  // pushPreview round-trips. Because `onPushExisting` awaits before opening the
  // confirm modal, a LATE/second preview resolution would otherwise re-mint the
  // idempotency key and reset `submitInFlightRef` to false — WHILE a first push
  // (from preview A) is already in flight — letting a second confirm fire push
  // again with a DIFFERENT key → duplicate delivery. Two synchronous refs fix
  // this (refs are written synchronously; state is batched/async):
  //   • previewInFlightRef — claimed at the TOP of onPushExisting BEFORE any
  //     await; a synchronous second tap bails immediately, so only ONE preview
  //     ever drives the confirm. Cleared on resolve/failure/reset.
  //   • intentTokenRef — a monotonically increasing token stamped per preview
  //     call. When a preview resolves, it only acts if its token is STILL the
  //     current one; a stale/late preview is ignored entirely (no key mint, no
  //     submit-lock reset, no confirm open). This makes resolutions stale-safe
  //     even if a second preview slipped through.
  const previewInFlightRef = useRef(false);
  const intentTokenRef = useRef(0);

  // ── One sheet at a time (PACKAGE-SEND-SURE-M) ─────────────────────────────
  // An iPhone shows no sheet while the one before it still slides away, and nobody asks it again. There the last sheet
  // waits for two things, in either order: the answer, and the phone's word that the question is gone (Modal's onDismiss,
  // which Android never calls). `questions` is the key of the question, so each opening is a Modal of its own: the late
  // word of an earlier one reaches nobody, and one that the iPhone did not show comes with the next tap.
  const [questions, setQuestions] = useState(0);
  const questionGone = useRef<() => void>(() => undefined);
  const questionClosedAt = useRef(0);
  const questionAskedAt = useRef(0);

  // Rows on the page, null until the first read has answered; only the newest read may speak.
  const known = useRef<number | null>(null);
  const newestRead = useRef(0);
  const load = useCallback(async (behind = false, quiet = behind) => {
    const read = (newestRead.current += 1);
    if (!behind) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await coachPackageContentsApi.list(packageId);
      if (read !== newestRead.current) return;
      const rows = res.data.contents ?? [];
      known.current = rows.length;
      setContents(rows);
      setAfterMinutes(res.data.after_minutes);
      setError('');
    } catch (err) {
      if (read !== newestRead.current) return;
      known.current ??= 0;
      if (!quiet) setError(errorMessage(err, 'Could not load content. Try again.'));
    } finally {
      if (read === newestRead.current) setLoading(false);
    }
  }, [packageId]);

  useEffect(() => {
    load();
  }, [load]);

  // The page stays mounted under its tab: it is read again when it comes back to the front, behind the rows it shows.
  // With none it shows the spinner, so "No content yet" is never said while a read runs.
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (known.current !== null) load(known.current > 0);
      }),
    [navigation, load],
  );

  // Counts the openings of the form: an answer closes only the one it was sent from, never one opened since.
  const formOpening = useRef(0);
  const openAdd = useCallback(() => {
    formOpening.current += 1;
    mediumTap();
    setEditing(null);
    setFormVisible(true);
  }, []);

  const openEdit = useCallback((content: PackageContent) => {
    formOpening.current += 1;
    lightTap();
    setEditing(content);
    setFormVisible(true);
  }, []);

  const closeForm = useCallback(() => {
    setFormVisible(false);
    setEditing(null);
  }, []);

  // Set in the same tap, before the button is drawn disabled: two fast taps add one piece.
  const attaching = useRef(false);
  const handleAttach = useCallback(
    async (body: AttachContentBody) => {
      if (attaching.current) return;
      attaching.current = true;
      const opening = formOpening.current;
      setSaving(true);
      try {
        // Idempotency key per the shared util (decision #8) — guards against a
        // double-submit creating two rows. The M1 client also defaults a key
        // when omitted; we pass an explicit one for clarity + testability.
        await coachPackageContentsApi.attach(
          packageId,
          body,
          generateIdempotencyKey(),
        );
        const own = opening === formOpening.current;
        if (own) closeForm();
        await load(!own && !!known.current, false); // under a form opened since, the rows stand while they are read
      } catch (err) {
        warningTap();
        Alert.alert(
          'Could not add content',
          errorCode(err) === 'ASSET_NOT_FOUND'
            ? 'This is no longer in your library. Pick another one.'
            : errorMessage(err, 'Please try again.'),
        );
      } finally {
        attaching.current = false;
        setSaving(false);
      }
    },
    [packageId, closeForm, load],
  );

  const handlePatch = useCallback(
    async (body: PatchContentBody) => {
      if (!editing) return;
      const opening = formOpening.current;
      setSaving(true);
      try {
        await coachPackageContentsApi.patch(
          packageId,
          editing.id,
          body,
          generateIdempotencyKey(),
        );
        const own = opening === formOpening.current;
        if (own) closeForm();
        await load(!own && !!known.current, false); // under a form opened since, the rows stand while they are read
      } catch (err) {
        warningTap();
        Alert.alert(
          'Could not save content',
          errorMessage(err, 'Please try again.'),
        );
      } finally {
        setSaving(false);
      }
    },
    [packageId, editing, closeForm, load],
  );

  const handleRemove = useCallback(
    (content: PackageContent) => {
      warningTap();
      const text = isText(content);
      Alert.alert(
        `Remove this ${text ? assetTypeLabel(content).toLowerCase() : 'content'}?`,
        text
          ? 'Nobody gets it from now on. Messages already sent stay in the chat.'
          : 'Clients who already received it keep it. New clients will no longer get it.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: async () => {
              const opening = formOpening.current;
              try {
                await coachPackageContentsApi.remove(
                  packageId,
                  content.id,
                  generateIdempotencyKey(),
                );
                await load(opening !== formOpening.current && !!known.current, false); // the same as after an add
              } catch (err) {
                Alert.alert(
                  'Could not remove',
                  errorMessage(err, 'Please try again.'),
                );
              }
            },
          },
        ],
      );
    },
    [packageId, load],
  );

  // ── Per-card push flow (PR-17 M5, decision #12) ──────────────────────────

  // Reset the transient push state — used when the flow closes (dismiss / cancel
  // / future-only / success) so a later tap starts clean. What the two sheets show
  // stays until the next opening sets it (onPushPress, onPushExisting): an iPhone
  // draws a sheet until it is gone, and it leaves as it was.
  const resetPushState = useCallback(() => {
    setPreviewLoading(false);
    // Clear the synchronous push guards: this push intent is over, so a later
    // tap starts a brand-new intent (and will mint a fresh idempotency key).
    submitInFlightRef.current = false;
    pushIdemKeyRef.current = null;
    // Release the preview guard and BUMP the intent token so any preview still
    // in flight resolves STALE (ignored) and a legitimate NEXT push can start.
    previewInFlightRef.current = false;
    intentTokenRef.current += 1;
  }, []);

  // Step 1 — tap the row's push icon: open the M3 prompt for that content.
  // mode='new_content' is the per-card "push this existing content" entry
  // (cadence_edit/full_edit belong to the edit-save flow, out of M5 scope).
  const onPushPress = useCallback((content: PackageContent) => {
    // The second of two fast taps: an iPhone still brings the question up, and would refuse a new one.
    if (promptVisible && performance.now() - questionAskedAt.current < 500) return;
    questionAskedAt.current = performance.now();
    lightTap();
    setPushTarget(content);
    setConfirmVisible(false);
    setAudienceCount(0);
    setBuyerNotify(true);
    setFireAt(null);
    setPushSubmitting(false);
    setPreviewLoading(false);
    // Fresh push intent: clear the synchronous guards so the next confirmed
    // push mints exactly one new stable idempotency key.
    submitInFlightRef.current = false;
    pushIdemKeyRef.current = null;
    // Release any prior preview claim and bump the token so a stray late
    // preview from a previous intent can never act on this fresh one.
    previewInFlightRef.current = false;
    intentTokenRef.current += 1;
    setQuestions((n) => n + 1);
    setPromptVisible(true);
  }, [promptVisible]);

  // Step 2 — future-only / dismiss: close the sheet, NO push (decision #5).
  const closePrompt = useCallback(() => {
    if (!promptVisible) return; // an iPhone draws the question until it is gone: it has its answer
    setPromptVisible(false);
    resetPushState();
  }, [promptVisible, resetPushState]);

  // Step 3 — "push to existing": close the prompt, preview the audience, then
  // open the M4 confirm modal with the resolved count. A preview FAILURE shows
  // a warm Alert and does NOT open the confirm modal (error-prevention: never
  // surface a real error as a benign empty state).
  const onPushExisting = useCallback(async () => {
    const target = pushTarget;
    if (!target || !promptVisible) return;
    // SYNCHRONOUS preview/intent guard FIRST — before any await. A fast second
    // tap on "Send to existing buyers" in the SAME tick sees the ref already
    // claimed and bails, so only ONE preview ever starts for this intent. Refs
    // are written synchronously; the `previewLoading` state has not re-rendered
    // yet, so state alone cannot block the same-tick double-tap.
    if (previewInFlightRef.current) return;
    previewInFlightRef.current = true;
    // Stamp THIS preview with a fresh monotonic token. Only the resolution that
    // still matches `intentTokenRef.current` is allowed to act; any other (a
    // stale/late one that slipped through) is ignored entirely.
    const myToken = (intentTokenRef.current += 1);
    setPromptVisible(false);
    const gone = new Promise<void>((done) => {
      questionGone.current = done;
      if (Platform.OS !== 'ios') done();
    });
    questionClosedAt.current = performance.now();
    // P2: show a calm loading affordance for the duration of the preview
    // round-trip so there is no dead moment between the sheet closing and the
    // confirm modal opening.
    setPreviewLoading(true);
    try {
      const res = await coachPackageContentsApi.pushPreview(packageId, target.id, {
        audience: PUSH_AUDIENCE,
        mode: 'push_existing',
      });
      await gone;
      // STALE-SAFE resolution: if this is no longer the current intent (a newer
      // tap bumped the token, or the flow was reset/closed), IGNORE this result
      // completely — do NOT mint a key, do NOT touch submitInFlightRef, do NOT
      // open confirm. This guarantees a late preview can never reset the submit
      // lock or replace the idempotency key while a push is already in flight.
      if (myToken !== intentTokenRef.current) return;
      // This preview won the intent: release the preview claim so a legitimate
      // NEXT push intent can proceed once this one finishes.
      previewInFlightRef.current = false;
      setAudienceCount(res.data.count);
      setBuyerNotify(true);
      setFireAt(null);
      setPushSubmitting(false);
      // The push INTENT begins here: mint ONE stable idempotency key now and
      // reuse it for the push call and any retry of this same intent. Both the
      // ref (synchronous source of truth) and state (debug/inspection) carry it.
      const intentKey = generateIdempotencyKey();
      pushIdemKeyRef.current = intentKey;
      submitInFlightRef.current = false;
      setPreviewLoading(false);
      setConfirmVisible(true);
    } catch (err) {
      // Only the CURRENT intent surfaces an error / resets state. A stale
      // failed preview is ignored so it cannot disturb an in-flight push.
      if (myToken !== intentTokenRef.current) return;
      previewInFlightRef.current = false;
      warningTap();
      Alert.alert(
        'Could not check clients',
        errorMessage(err, 'Please try again.'),
      );
      resetPushState();
    }
  }, [pushTarget, promptVisible, packageId, resetPushState]);

  // Step 4 — confirm modal field changes.
  const onChangeBuyerNotify = useCallback((next: boolean) => {
    setBuyerNotify(next);
  }, []);
  const onChangeFireAt = useCallback((next: Date) => {
    setFireAt(next);
  }, []);

  // Step 6 — cancel: close the confirm modal, reset transient push state.
  const onPushCancel = useCallback(() => {
    setConfirmVisible(false);
    resetPushState();
  }, [resetPushState]);

  // Step 5 — confirm: call the push API with ONE stable idempotency key per
  // push intent. Double-submit (P0) is blocked SYNCHRONOUSLY by
  // `submitInFlightRef`: a fast second tap in the same tick — before the
  // `pushSubmitting` state re-render lands — sees the ref already true and
  // bails, so push fires EXACTLY ONCE. The `pushSubmitting` STATE still drives
  // the spinner/disabled UI. The idempotency key was minted ONCE when the
  // intent began (`onPushExisting`), so a retry after a FAILED push reuses the
  // SAME key (same intent → backend can dedupe). On success: warm Alert +
  // success haptic + refresh. On error: warningTap + warm Alert, keep the
  // modal OPEN so the coach can retry, submitting + the ref back to false.
  const onPushConfirm = useCallback(async () => {
    // SYNCHRONOUS re-entrancy guard FIRST — before any await. Refs are written
    // synchronously, so a same-tick double-tap is blocked here even though the
    // `pushSubmitting` state has not re-rendered yet.
    if (submitInFlightRef.current) return;
    const target = pushTarget;
    // Guard a missing date/target (the modal also enforces these).
    if (!target || fireAt == null) return;
    // Reuse the ONE key minted when this push intent began. A retry of a failed
    // push keeps the same key; a fresh modal open mints a new one in preview.
    const key = pushIdemKeyRef.current ?? generateIdempotencyKey();
    pushIdemKeyRef.current = key;
    // Claim the lock synchronously, then reflect it in state for the UI.
    submitInFlightRef.current = true;
    setPushSubmitting(true);
    try {
      const res = await coachPackageContentsApi.push(
        packageId,
        target.id,
        {
          audience: PUSH_AUDIENCE,
          // Today goes out now. Its start has passed, and the server, whose day is UTC's, can take it for yesterday.
          // Of a text the server takes only the day, where each client is: nine in the morning is the same day in every state.
          fire_at: new Date(Math.max((isText(target) ? nineOn(fireAt) : fireAt).getTime(), Date.now())).toISOString(),
          mode: 'push_existing',
          notify: buyerNotify,
        },
        key,
      );
      successTap();
      setConfirmVisible(false);
      resetPushState();
      // Warm success copy in the decision #10 preview language.
      Alert.alert(
        'Scheduled',
        `This delivers to ${res.data.scheduled} ${activeClients(res.data.scheduled)}.`,
      );
      await load();
    } catch (err) {
      warningTap();
      // Keep the modal OPEN so the coach can retry; reuse the SAME key. Release
      // the synchronous lock so a deliberate retry tap can proceed.
      submitInFlightRef.current = false;
      setPushSubmitting(false);
      Alert.alert('Could not send', errorMessage(err, 'Please try again.'));
    }
  }, [
    pushTarget,
    fireAt,
    packageId,
    buyerNotify,
    resetPushState,
    load,
  ]);

  const renderRow = useCallback(
    ({ item, index }: { item: PackageContent; index: number }) => {
      const rowTitle = contentTitleOf(item);
      const name = isText(item) ? spoken(rowTitle) : rowTitle;
      const dot = 11.97 * fontScale; // a space, the dot and 4 pt
      return (
        <View style={[styles.row, index === 0 && styles.firstRow]} testID={`content-row-${item.id}`}>
          {/* With large text the name has the whole line, and the signs stand under it at the right. */}
          <View style={[styles.rowMain, fontScale >= 1.3 && styles.rowMainWhole]}>
            {/* 1.7: a word like "transformation" stands whole on a 320 pt phone at the largest text. */}
            <Text style={styles.rowTitle} numberOfLines={2} maxFontSizeMultiplier={1.7} accessibilityLabel={isText(item) ? name : undefined}>
              {rowTitle}
            </Text>
            {/* A picked day stays whole: it takes the next line when it does not fit beside the kind. The dot goes with
                it, and at the start of a line it stands outside the edge, where it is cut off. */}
            <View style={styles.rowMetaEdge}>
              <View style={[styles.rowMetaLine, { marginLeft: -dot }]}>
                <Text style={[styles.rowMeta, { marginLeft: dot }]}>{assetTypeLabel(item)}</Text>
                <View style={styles.rowTime}>
                  <Text style={[styles.rowMeta, { width: dot }]} accessibilityElementsHidden importantForAccessibility="no">{' ·'}</Text>
                  <Text style={styles.rowMeta}>{timeOf(item)}</Text>
                </View>
              </View>
            </View>
          </View>
          <View style={styles.rowActions}>
            <HapticPressable
              intent="light"
              onPress={() => onPushPress(item)}
              style={styles.rowActionBtn}
              accessibilityRole="button"
              accessibilityLabel={`Send ${name} to existing clients`}
              testID={`content-row-push-${item.id}`}
            >
              <Ionicons name="paper-plane-outline" size={20} color={semanticColors.accent} />
            </HapticPressable>
            <HapticPressable
              intent="light"
              onPress={() => openEdit(item)}
              style={styles.rowActionBtn}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${name}`}
              testID={`content-row-edit-${item.id}`}
            >
              <Ionicons name="create-outline" size={20} color={colors.graphite} />
            </HapticPressable>
            <HapticPressable
              intent="warning"
              onPress={() => handleRemove(item)}
              style={styles.rowActionBtn}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name}`}
              testID={`content-row-remove-${item.id}`}
            >
              <Ionicons name="trash-outline" size={20} color={colors.graphite} />
            </HapticPressable>
          </View>
        </View>
      );
    },
    [styles, semanticColors, fontScale, onPushPress, openEdit, handleRemove],
  );

  // What the coach sees; everything else (who waits for whom, what stands before a piece) reads the server's `contents`.
  const shown = useMemo(() => inOrderOfDays(contents), [contents]);

  const renderBody = () => {
    if (!loading && !error && contents.length > 0) {
      return (
        <FlatList
          data={shown}
          keyExtractor={(c) => c.id}
          renderItem={renderRow}
          contentContainerStyle={styles.listContent}
          testID="content-list"
        />
      );
    }
    // The other states stand at the top, and scroll when the text is too large for the room between the green and the foot.
    return (
      <ScrollView contentContainerStyle={styles.listContent}>
        {loading ? (
          <View testID="content-loading" accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={[styles.row, styles.still, i === 0 && styles.firstRow]}>
                <View style={[styles.stillLine, styles.stillName]} />
                <View style={[styles.stillLine, styles.stillMeta]} />
              </View>
            ))}
          </View>
        ) : error ? (
          <View style={styles.card} testID="content-error">
            <Text style={styles.cardText}>{error}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => load()}
              accessibilityRole="button"
              accessibilityLabel="Try again"
            >
              <Text style={styles.retryBtnText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card} testID="content-empty">
            <Text style={styles.cardTitle}>No content yet. Add the first piece.</Text>
            <Text style={styles.cardText}>
              Attach a workout, plan, PDF, message or check-in and choose when clients
              receive it.
            </Text>
          </View>
        )}
      </ScrollView>
    );
  };

  // The piece right before the one in the form (the last one when adding); null while the order is not known, and when
  // that piece never goes out: nobody can finish it.
  const at = editing ? contents.findIndex((c) => c.id === editing.id) : contents.length;
  const rowBefore = !loading && !error && goesOut(contents, at - 1) ? contents[at - 1] : null;

  // The green top (shared Masthead) owns the room under the status bar and stands still over the list; the tab bar owns
  // the bottom.
  const name = title?.trim() || 'Package content';
  const longName = name.length > 40;
  return (
    <Screen edges={[]} scroll={false} contentStyle={styles.page} testID="coach-package-contents">
      <View style={styles.top}>
        <Masthead
          // The name stands whole. The green does not scroll, so a long name is smaller and grows less: the list keeps its room.
          title={
            <Text accessibilityRole="header" maxFontSizeMultiplier={longName ? 1.1 : 1.3} style={[styles.title, longName && styles.longTitle]}>
              {name}
            </Text>
          }
          trailing={<GreenBack onPress={() => navigation.goBack()} />}
        />
      </View>

      <View style={styles.body}>{renderBody()}</View>

      {/* Hick's Law — one primary path. */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={openAdd}
          accessibilityRole="button"
          accessibilityLabel="Add content"
          testID="content-add-button"
        >
          <Ionicons name="add" size={20} color={semanticColors.textOnAccent} />
          <Text style={styles.primaryBtnText}>Add content</Text>
        </TouchableOpacity>
      </View>

      <ContentAttachForm
        visible={formVisible}
        content={editing}
        rowBefore={rowBefore}
        afterMinutes={afterMinutes}
        saving={saving}
        onCancel={closeForm}
        onSubmitAttach={handleAttach}
        onSubmitPatch={handlePatch}
      />

      {/* PR-17 M5 — per-card push: prompt (M3) → confirm (M4) → push API. */}
      <PushPromptSheet
        key={questions}
        visible={promptVisible}
        contentTitle={pushTarget ? contentTitleOf(pushTarget) : ''}
        mode="new_content"
        onPushExisting={onPushExisting}
        onFutureOnly={closePrompt}
        onDismiss={closePrompt}
        onGone={() => questionGone.current()}
      />

      <PushConfirmModal
        visible={confirmVisible}
        contentTitle={pushTarget ? contentTitleOf(pushTarget) : ''}
        audienceCount={audienceCount}
        audienceLabel={activeClients(audienceCount)}
        buyerNotify={buyerNotify}
        onChangeBuyerNotify={onChangeBuyerNotify}
        fireAt={fireAt}
        onChangeFireAt={onChangeFireAt}
        textLine={pushTarget && isText(pushTarget) ? (day) => handLine(pushTarget, day) : undefined}
        onConfirm={onPushConfirm}
        onCancel={onPushCancel}
        submitting={pushSubmitting}
      />

      {/* P2 — calm preview affordance: after the prompt sheet closes and before
          the confirm modal opens, the pushPreview round-trip would otherwise be
          a dead moment. Show a calm, warm overlay (no "Loading…" text). If
          preview is instant this unmounts immediately — no spinner-flash jank. */}
      {previewLoading ? (
        <View
          style={styles.previewOverlay}
          // If the phone's word never comes, a touch says it: none reaches the page while the question lies over it. One in
          // the first second does not count, it can be the second of two fast taps on the question.
          onTouchEnd={() => {
            if (performance.now() - questionClosedAt.current >= 1000) questionGone.current();
          }}
          testID="push-preview-loading"
          accessibilityRole="progressbar"
          accessibilityLabel="Checking your clients"
        >
          <DimmedClock />
          <View style={styles.previewCard}>
            <ActivityIndicator color={semanticColors.accent} />
            <Text style={styles.previewText}>Checking your clients…</Text>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const makeStyles = (semanticColors: SemanticTokens) => {
  const white = {
    backgroundColor: semanticColors.bgSurface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: semanticColors.border,
    borderRadius: radius.card,
  };
  const still = { borderRadius: radius.control, backgroundColor: semanticColors.data.trackLight };
  return StyleSheet.create({
    // The green, the list and the foot keep their own sides.
    page: { paddingHorizontal: 0, paddingBottom: 0 },
    top: { paddingHorizontal: layout.gutter },
    title: { ...typography.h1, fontVariant: ['lining-nums'], color: semanticColors.textOnAccent },
    longTitle: typography.h2,
    body: { flex: 1 },
    listContent: { paddingHorizontal: layout.gutter, paddingVertical: 16 },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-end',
      columnGap: 4, // the first sign has 12 pt of its own beside it
      minHeight: 72,
      paddingVertical: 10,
      borderColor: semanticColors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    firstRow: { borderTopWidth: StyleSheet.hairlineWidth },
    // It may grow and never shrink: a phone gives the only part that does both a width of 0, and the signs never turn.
    rowMain: { flexGrow: 1, flexShrink: 0, flexBasis: 160, gap: 2 },
    rowMainWhole: { flexBasis: '100%' },
    rowTitle: { ...typography.h2, fontVariant: ['lining-nums'], color: semanticColors.textPrimary },
    rowMetaEdge: { overflow: 'hidden' },
    rowMetaLine: { flexDirection: 'row', flexWrap: 'wrap' },
    rowTime: { flexDirection: 'row', maxWidth: '100%' }, // a long day at large text turns inside the row
    rowMeta: { ...typography.bodySmall, color: colors.graphite },
    // The last sign has 12 pt of its own at its side: this puts it on the page's side line.
    rowActions: { flexDirection: 'row', marginRight: -12 },
    rowActionBtn: {
      width: layout.touchMin,
      height: layout.touchMin,
      justifyContent: 'center',
      alignItems: 'center',
    },
    still: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start', justifyContent: 'center', gap: 10 },
    stillLine: still,
    stillName: { width: '60%', height: 20 },
    stillMeta: { width: '40%', height: 12 },
    card: { ...white, padding: 20, gap: 12 },
    cardTitle: { ...typography.h2, color: semanticColors.textPrimary },
    cardText: { ...typography.body, color: semanticColors.textPrimary },
    retryBtn: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: semanticColors.accent,
    },
    retryBtnText: { ...typography.bodyMd, color: semanticColors.accent },
    footer: { paddingHorizontal: layout.gutter, paddingTop: 12, paddingBottom: 24 },
    primaryBtn: {
      minHeight: layout.buttonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: semanticColors.accent,
      paddingVertical: 12,
      borderRadius: radius.button,
    },
    primaryBtnText: { ...typography.bodyMd, color: semanticColors.textOnAccent },
    // It covers the whole page, so that no second tap gets through; the light clock stays readable over the green.
    previewOverlay: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: layout.gutter,
      backgroundColor: semanticColors.overlay,
    },
    previewCard: { ...white, alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 32 },
    previewText: { ...typography.body, color: semanticColors.textPrimary, textAlign: 'center' },
  });
};
