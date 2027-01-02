/**
 * CoachAiSection — Coach AI v1 entry point on ClientDetailScreen.
 *
 * Renders two CTAs (workout / insight). Each CTA opens a
 * lightweight bottom-sheet modal to collect inputs, then POSTs to the
 * matching `/coach/ai/*` endpoint and hands the returned draftId off
 * to the appropriate draft screen.
 *
 * The section calls `GET /coach/ai/status` on mount. When `ready=false`
 * the CTAs render in a disabled state with a calm retry caption.
 *
 * Doctrine-clean: no emoji, no hex literals, theme tokens only.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import coachAiApi, { isAiDisabledError } from '../../api/coachAi';
import type { PendingDraftSummary } from '../../api/coachAi';
import type { ClientsStackParamList } from '../../navigation/CoachNavigator';
import type { CoachAiDraftType, CoachAiStatus } from '../../types/coachAi';
import { errorMessage } from '../../types/common';
import { useSandSheet } from '../../screens/client/active-workout/useSandSheet';
import AiRefusalNotice from '../ai/AiRefusalNotice';
import RomanFace from '../roman/RomanFace';
import { aiRefusalOf, type AiRefusal } from '../../lib/ai/aiRefusal';
import { layout, radius } from '../../theme/tokens';
import { useDraftLook, type Refusal } from './useDraftLook';

const AI_UNAVAILABLE = 'Roman is not available right now. Try again later.';
// A program or an insight asked for here is only in this page's own list, never on the page Home calls "Roman's drafts".
const LOOKING = 'Still generating. This can take up to 5 minutes. You can leave this page. The draft waits here.';
const NOTHING_CAME = 'No draft arrived. Tap View pending drafts before you generate again.';

type Mode = 'workout' | 'insight' | null;

const FOCUS_OPTIONS = ['Strength', 'Hypertrophy', 'Endurance', 'Mobility'] as const;
const DAYS_PER_WEEK_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;
const INSIGHT_WINDOWS = [7, 14, 30] as const;

interface Props {
  clientId: string;
  clientName: string;
  /** AIB-6: the Workouts tab "Build a program with AI" entry asks for the program generator; handled once AI is ready. */
  openWorkoutRequest?: boolean;
  /** `opened`: the form is open. Else the page has something to say first, at its end. */
  onWorkoutRequestHandled?: (opened: boolean) => void;
}

export default function CoachAiSection({
  clientId,
  clientName,
  openWorkoutRequest,
  onWorkoutRequestHandled,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation =
    useNavigation<NativeStackNavigationProp<ClientsStackParamList>>();

  const [statusLoading, setStatusLoading] = useState(true);
  const [status, setStatus] = useState<CoachAiStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // R2b: 403 ai_consent_required (this client has not allowed AI help) or 503
  // ai_egress_blocked, shown as a specific notice instead of the raw message.
  const [submitRefusal, setSubmitRefusal] = useState<AiRefusal | null>(null);

  // An error that comes while no form is open, or after this section is gone, is said by the page instead.
  const formOpen = useRef(false);
  useEffect(() => {
    formOpen.current = mode !== null;
    return () => { formOpen.current = false; };
  }, [mode]);

  // Android: a dark clock first and room under it, these pages are light and the client's file is green.
  const inboxSheet = useSandSheet(inboxOpen);
  const workoutSheet = useSandSheet(mode === 'workout');
  const insightSheet = useSandSheet(mode === 'insight');

  const ready = !!status?.ready;
  const look = useDraftLook(clientId, true);
  const { found: readyDraft, refusal: refused } = look;
  // Asked before the line is drawn: the look ended while no page could say so, or ends before the AI is known to be on, and the
  // coach is to read that before a form opens.
  const [endUnread] = useState(look.step === 'waiting' || (look.step === 'over' && !look.told));
  // Until the phone's own wait is over the form says so; the section waits without it after that, or after another tab.
  const looking = look.step === 'waiting' && !submitting;
  // With the AI off its caption above says these very words already.
  const refusedLine = ready || refused?.error !== AI_UNAVAILABLE ? refused?.error : null;
  const lookLine = looking ? LOOKING : look.step === 'over' ? NOTHING_CAME : refusedLine;

  // Pending AI drafts inbox — shown when coach explicitly checks or after timeout.
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxDrafts, setInboxDrafts] = useState<PendingDraftSummary[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  // Workout form state
  const [weeks, setWeeks] = useState<number>(4);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(4);
  const [focus, setFocus] = useState<string | undefined>(undefined);
  const [workoutNotes, setWorkoutNotes] = useState<string>('');

  // Insight form state
  const [windowDays, setWindowDays] = useState<number>(7);

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await coachAiApi.status();
      setStatus(res.data);
    } catch (err) {
      // Treat any non-2xx as "AI offline" so the section degrades
      // gracefully even if /status itself returns 5xx.
      console.warn('CoachAiSection: status fetch failed', err);
      setStatus({ ready: false, reason: 'status_unreachable' });
      setStatusError(errorMessage(err, 'AI status check failed.'));
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // ─── Pending drafts inbox ─────────────────────────────────────────────────────
  const openInbox = async () => {
    setInboxOpen(true);
    setInboxLoading(true);
    setInboxError(null);
    try {
      const res = await coachAiApi.listDrafts({ clientId, limit: 20 });
      setInboxDrafts(res.data.filter(canOpenDraft));
      look.saw(res.data);
    } catch (err) {
      setInboxError(errorMessage(err, 'Could not load pending drafts.'));
    } finally {
      setInboxLoading(false);
    }
  };

  // Navigate to the correct draft screen based on draft type. Both
  // candidate routes (AIWorkoutDraft, ClientInsight) accept
  // the same `{ draftId, clientId, clientName }` param shape per
  // ClientsStackParamList, so we can dispatch via a typed switch instead of
  // an `as any` cast — satisfies @typescript-eslint/no-explicit-any.
  const navigateToDraft = (draft: PendingDraftSummary) => {
    setInboxOpen(false);
    look.opened(draft.id);
    const screen = draftTypeToScreen(draft.type);
    if (!screen) return;
    const params = { draftId: draft.id, clientId, clientName };
    switch (screen) {
      case 'AIWorkoutDraft':
        navigation.navigate('AIWorkoutDraft', params);
        return;
      case 'ClientInsight':
        navigation.navigate('ClientInsight', params);
        return;
    }
  };

  const closeModal = () => {
    setMode(null);
    setSubmitError(null);
    setSubmitRefusal(null);
  };

  /** Why nothing was written: said in the form while it is open, else given back for the page to say. */
  const sayWhy = (kind: CoachAiDraftType, err: unknown, fallback: string): Refusal | null => {
    const notice = aiRefusalOf(err);
    const error = notice ? null : isAiDisabledError(err) ? AI_UNAVAILABLE : errorMessage(err, fallback);
    if (!formOpen.current) return { kind, error, notice };
    setSubmitRefusal(notice);
    setSubmitError(error);
    return null;
  };

  const handleSubmitWorkout = async () => {
    setSubmitError(null);
    setSubmitRefusal(null);
    setSubmitting(true);
    try {
      const res = await look.ask('WORKOUT_PROGRAM', () => coachAiApi.generateWorkout({
        clientId,
        weeks,
        daysPerWeek,
        focus: focus || undefined,
        notes: workoutNotes.trim() || undefined,
      }), (err) => sayWhy('WORKOUT_PROGRAM', err, 'Could not generate program.'));
      if (!res) return closeModal();
      const draftId = res.data.draftId;
      closeModal();
      navigation.navigate('AIWorkoutDraft', { draftId, clientId, clientName });
    } catch (err) {
      if (isAiDisabledError(err)) await fetchStatus();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitInsight = async () => {
    setSubmitError(null);
    setSubmitRefusal(null);
    setSubmitting(true);
    try {
      const res = await look.ask('INSIGHT', () => coachAiApi.generateInsight({ clientId, windowDays }),
        (err) => sayWhy('INSIGHT', err, 'Could not generate insight.'));
      if (!res) return closeModal();
      const draftId = res.data.draftId;
      closeModal();
      navigation.navigate('ClientInsight', { draftId, clientId, clientName });
    } catch (err) {
      if (isAiDisabledError(err)) await fetchStatus();
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!openWorkoutRequest || !ready) return;
    setSubmitError(null);
    const opens = !looking && !readyDraft && !endUnread;
    if (opens) setMode('workout');
    onWorkoutRequestHandled?.(opens);
  }, [openWorkoutRequest, ready, looking, readyDraft, endUnread, onWorkoutRequestHandled]);

  return (
    <View style={styles.section}>
      <View style={styles.sectionTitleRow}>
        <View style={styles.sectionHead} testID="coach-ai-head">
          <RomanFace size={40} />
          <View style={styles.sectionNames}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Roman</Text>
            <Text style={styles.sectionSub}>AI assistant</Text>
          </View>
        </View>
        {statusLoading ? (
          <ActivityIndicator size="small" color={colors.textMuted} />
        ) : !ready ? (
          <View style={styles.offlinePill}>
            <Ionicons name="cloud-offline-outline" size={12} color={colors.textMuted} />
            <Text style={styles.offlinePillText}>Offline</Text>
          </View>
        ) : null}
      </View>

      {!ready && !statusLoading ? (
        <Text style={styles.offlineCaption} testID="coach-ai-offline-caption">
          {AI_UNAVAILABLE}
        </Text>
      ) : null}
      {statusError ? (
        <Text style={styles.statusError}>{statusError}</Text>
      ) : null}

      <View style={styles.ctaRow}>
        <CoachAiCta
          icon="barbell-outline"
          label="Generate workout program"
          disabled={!ready || looking}
          onPress={() => {
            setSubmitError(null);
            setMode('workout');
          }}
          testID="coach-ai-cta-workout"
        />
        <CoachAiCta
          label="Generate weekly insight"
          disabled={!ready || looking}
          onPress={() => {
            setSubmitError(null);
            setMode('insight');
          }}
          testID="coach-ai-cta-insight"
        />
      </View>

      {/* Post-timeout banners */}
      {lookLine ? (
        <View style={styles.timeoutBanner} testID="coach-ai-timeout-banner">
          <Ionicons name="time-outline" size={14} color={colors.textMuted} />
          <Text style={styles.timeoutBannerText}>{lookLine}</Text>
          <TouchableOpacity
            onPress={openInbox}
            accessibilityRole="button"
            accessibilityLabel="View pending drafts"
            style={styles.timeoutInboxBtn}
          >
            <Text style={styles.timeoutInboxBtnText}>View pending drafts</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {refused?.notice ? (
        <AiRefusalNotice
          refusal={refused.notice}
          audience="coach"
          surface="draft"
          // The form again, never a second ask unseen. After the coach's own consent sheet no form: iOS opens no sheet while one closes.
          onRetry={() => {
            look.done();
            if (refused.notice?.kind === 'consent_required') setMode(refused.kind === 'INSIGHT' ? 'insight' : 'workout');
          }}
          compact
          testID="coach-ai-refusal"
        />
      ) : null}

      {readyDraft ? (
        <TouchableOpacity
          style={styles.draftReadyBanner}
          onPress={() => navigateToDraft(readyDraft)}
          accessibilityRole="button"
          accessibilityLabel="Your draft is ready — tap to review"
          testID="coach-ai-draft-ready-banner"
        >
          <Ionicons name="checkmark-circle-outline" size={14} color={colors.success ?? colors.primary} />
          <Text style={styles.draftReadyText}>Your draft is ready — tap to review.</Text>
        </TouchableOpacity>
      ) : null}

      {/* Roman's drafts inbox button */}
      {ready && !lookLine && !readyDraft ? (
        <TouchableOpacity
          style={styles.inboxBtn}
          onPress={openInbox}
          accessibilityRole="button"
          testID="coach-ai-inbox-btn"
        >
          <Ionicons name="albums-outline" size={14} color={colors.textMuted} />
          <Text style={styles.inboxBtnText}>{"Roman's drafts"}</Text>
        </TouchableOpacity>
      ) : null}

      {/* Pending drafts inbox modal */}
      {inboxSheet.clock}
      <Modal
        visible={inboxSheet.visible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInboxOpen(false)}
      >
        <View style={[styles.modalContainer, inboxSheet.room]}>
          <ModalHeader
            title="Roman's drafts"
            onClose={() => setInboxOpen(false)}
          />
          <ScrollView contentContainerStyle={styles.modalContent}>
            {inboxLoading ? (
              <ActivityIndicator
                size="small"
                color={colors.textMuted}
                style={{ marginTop: 32 }}
              />
            ) : inboxError ? (
              <Text style={styles.formError}>{inboxError}</Text>
            ) : inboxDrafts.length === 0 ? (
              <Text style={styles.inboxEmpty}>
                No pending drafts for this client.
              </Text>
            ) : (
              inboxDrafts.map((draft) => (
                <TouchableOpacity
                  key={draft.id}
                  style={styles.inboxRow}
                  onPress={() => navigateToDraft(draft)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${draftTypeLabel(draft.type)} draft`}
                >
                  <View style={styles.inboxRowContent}>
                    <Text style={styles.inboxRowType}>{draftTypeLabel(draft.type)}</Text>
                    <Text style={styles.inboxRowMeta}>
                      {new Date(draft.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Workout modal */}
      {workoutSheet.clock}
      <Modal
        visible={workoutSheet.visible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeModal}
      >
        <View style={[styles.modalContainer, workoutSheet.room]}>
          <ModalHeader title="Generate workout program" onClose={closeModal} />
          {/* Notes and Generate sit low: the sheet scrolls them above the keyboard. */}
          <AndroidKeyboardSpace><ScrollView contentContainerStyle={styles.modalContent} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
            <Text style={styles.fieldLabel}>Weeks ({weeks})</Text>
            <NumberStepper
              value={weeks}
              min={1}
              max={12}
              onChange={setWeeks}
              testID="coach-ai-workout-weeks"
            />

            <Text style={styles.fieldLabel}>Days per week</Text>
            <View style={styles.optionRow} testID="coach-ai-workout-days-row">
              {DAYS_PER_WEEK_OPTIONS.map((d) => (
                <Chip
                  key={d}
                  expand
                  active={daysPerWeek === d}
                  label={String(d)}
                  onPress={() => setDaysPerWeek(d)}
                  testID={`coach-ai-workout-dpw-${d}`}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>Focus (optional)</Text>
            <View style={styles.chipRow}>
              {FOCUS_OPTIONS.map((f) => (
                <Chip
                  key={f}
                  active={focus === f}
                  label={f}
                  onPress={() => setFocus((cur) => (cur === f ? undefined : f))}
                />
              ))}
            </View>

            <Text style={styles.fieldLabel}>Notes (optional)</Text>
            <TextInput
              style={[styles.textInput, styles.multiline]}
              placeholder="Injuries, equipment available, preferences…"
              placeholderTextColor={colors.textMuted}
              value={workoutNotes}
              onChangeText={setWorkoutNotes}
              multiline
              maxLength={500}
            />

            {submitError ? <Text style={styles.formError}>{submitError}</Text> : null}
            {submitRefusal ? (
              <AiRefusalNotice
                refusal={submitRefusal}
                audience="coach"
                surface="draft"
                onRetry={() => void handleSubmitWorkout()}
                compact
                testID="coach-ai-refusal"
              />
            ) : null}

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
              onPress={handleSubmitWorkout}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel="Generate workout program"
            >
              <Text style={styles.submitBtnText}>
                {submitting ? 'Generating…' : 'Generate'}
              </Text>
            </TouchableOpacity>
          </ScrollView></AndroidKeyboardSpace>
        </View>
      </Modal>

      {/* Insight modal */}
      {insightSheet.clock}
      <Modal
        visible={insightSheet.visible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeModal}
      >
        <View style={[styles.modalContainer, insightSheet.room]}>
          <ModalHeader title="Generate weekly insight" onClose={closeModal} />
          <ScrollView contentContainerStyle={styles.modalContent}>
            <Text style={styles.fieldLabel}>Window</Text>
            <View style={styles.optionRow} testID="coach-ai-insight-window-row">
              {INSIGHT_WINDOWS.map((w) => (
                <Chip
                  key={w}
                  expand
                  active={windowDays === w}
                  label={`${w} days`}
                  onPress={() => setWindowDays(w)}
                  testID={`coach-ai-insight-window-${w}`}
                />
              ))}
            </View>

            {submitError ? <Text style={styles.formError}>{submitError}</Text> : null}
            {submitRefusal ? (
              <AiRefusalNotice
                refusal={submitRefusal}
                audience="coach"
                surface="draft"
                onRetry={() => void handleSubmitInsight()}
                compact
                testID="coach-ai-refusal"
              />
            ) : null}

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
              onPress={handleSubmitInsight}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel="Generate weekly insight"
            >
              <Text style={styles.submitBtnText}>
                {submitting ? 'Generating…' : 'Generate'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

// ─── Subcomponents ───────────────────────────────────────────────────────────


// ─── Pure helpers (no React) ──────────────────────────────────────────────────

function draftTypeLabel(type: CoachAiDraftType): string {
  switch (type) {
    case 'WORKOUT_PROGRAM': return 'Workout program';
    case 'INSIGHT':         return 'Weekly insight';
    default:                return type;
  }
}

/** Old free-form MEAL_PLAN drafts have no screen (MEALPLAN-RETIRE), so they are not listed. */
function canOpenDraft(draft: PendingDraftSummary): boolean {
  return draftTypeToScreen(draft.type) !== null;
}

function draftTypeToScreen(
  type: CoachAiDraftType,
): 'AIWorkoutDraft' | 'ClientInsight' | null {
  switch (type) {
    case 'WORKOUT_PROGRAM': return 'AIWorkoutDraft';
    case 'INSIGHT':         return 'ClientInsight';
    default:                return null;
  }
}

function CoachAiCta({
  icon,
  label,
  disabled,
  onPress,
  testID,
}: {
  /** Without one: Roman's face. */
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={[styles.cta, disabled && styles.ctaDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      testID={testID}
    >
      {icon ? <Ionicons name={icon} size={20} color={disabled ? colors.textMuted : colors.primary} /> : <RomanFace size={20} />}
      <Text style={[styles.ctaText, disabled && styles.ctaTextDisabled]} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function ModalHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.modalHeader}>
      <Text style={styles.modalTitle}>{title}</Text>
      <TouchableOpacity
        onPress={onClose}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Ionicons name="close" size={24} color={colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
}

function Chip({
  active,
  label,
  onPress,
  testID,
  expand = false,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  testID?: string;
  expand?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={[styles.chip, expand && styles.optionChip, active && styles.chipActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      testID={testID}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function NumberStepper({
  value,
  min,
  max,
  onChange,
  testID,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const dec = () => onChange(Math.max(min, value - 1));
  const inc = () => onChange(Math.min(max, value + 1));
  return (
    <View style={styles.stepper} testID={testID}>
      <TouchableOpacity
        style={styles.stepperBtn}
        onPress={dec}
        accessibilityRole="button"
        accessibilityLabel="Decrease"
      >
        <Ionicons name="remove" size={18} color={colors.primary} />
      </TouchableOpacity>
      <Text style={styles.stepperValue}>{value}</Text>
      <TouchableOpacity
        style={styles.stepperBtn}
        onPress={inc}
        accessibilityRole="button"
        accessibilityLabel="Increase"
      >
        <Ionicons name="add" size={18} color={colors.primary} />
      </TouchableOpacity>
      <Text style={styles.stepperRange}>
        ({min}–{max})
      </Text>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    section: {
      marginTop: 8,
      marginBottom: 8,
    },
    // In very large text on a narrow phone the badge goes under the names; it never takes their room.
    sectionTitleRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
      marginTop: 4,
    },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
    sectionNames: { flexShrink: 1 },
    sectionSub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: colors.textMuted },
    sectionTitle: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 20,
      lineHeight: 24,
      letterSpacing: 0.4,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    offlinePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      backgroundColor: colors.surfaceElevated,
      borderRadius: radius.chip,
    },
    offlinePillText: {
      fontFamily: 'Inter_500Medium',
      fontSize: 10,
      fontWeight: '500',
      letterSpacing: 1.5,
      color: colors.textMuted,
      textTransform: 'uppercase',
    },
    offlineCaption: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.textMuted,
      marginBottom: 10,
    },
    statusError: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.error,
      marginBottom: 10,
    },
    ctaRow: {
      gap: 8,
      marginBottom: 8,
    },
    cta: {
      minHeight: layout.touchMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 8,
      // As the actions above it on Summary (client-detail/styles actionPill).
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    ctaDisabled: {
      borderColor: colors.border,
      opacity: 0.6,
    },
    ctaText: {
      flexShrink: 1,
      textAlign: 'center',
      fontFamily: 'Inter_500Medium',
      fontSize: 14,
      fontWeight: '500',
      color: colors.primary,
    },
    ctaTextDisabled: {
      color: colors.textMuted,
    },
    // ── Modal ────────────────────────────────────────────────────────────
    modalContainer: { flex: 1, backgroundColor: colors.background },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    modalTitle: {
      fontFamily: 'CormorantGaramond_400Regular',
      fontSize: 22,
      lineHeight: 26,
      letterSpacing: 0.5,
      fontWeight: '400',
      color: colors.textPrimary,
    },
    modalContent: { padding: 20, paddingBottom: 60 },
    fieldLabel: {
      fontFamily: 'Inter_500Medium',
      fontSize: 11,
      fontWeight: '500',
      color: colors.textMuted,
      marginTop: 12,
      marginBottom: 6,
      textTransform: 'uppercase',
      letterSpacing: 1.98,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 4,
    },
    optionRow: {
      flexDirection: 'row',
      flexWrap: 'nowrap',
      gap: 2,
      marginBottom: 4,
    },
    optionChip: { flex: 1 },
    chip: {
      minHeight: layout.touchMin,
      minWidth: layout.touchMin,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 6,
      paddingHorizontal: 12,
      backgroundColor: colors.surface,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      fontFamily: 'Inter_500Medium',
      fontSize: 12,
      fontWeight: '500',
      color: colors.textSecondary,
      letterSpacing: 0.4,
    },
    chipTextActive: {
      color: colors.textOnPrimary,
    },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginVertical: 4,
    },
    stepperBtn: {
      width: layout.touchMin,
      height: layout.touchMin,
      borderRadius: radius.button,
      backgroundColor: colors.primaryPale,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stepperValue: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 22,
      fontWeight: '500',
      color: colors.textPrimary,
      minWidth: 32,
      textAlign: 'center',
    },
    stepperRange: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.textMuted,
    },
    textInput: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.input,
      padding: 12,
      fontSize: 14,
      color: colors.textPrimary,
      marginTop: 4,
    },
    multiline: {
      minHeight: 80,
      textAlignVertical: 'top',
    },
    formError: {
      color: colors.error,
      fontSize: 13,
      marginTop: 12,
    },
    submitBtn: {
      minHeight: layout.touchMin,
      backgroundColor: colors.primary,
      borderRadius: radius.button,
      paddingVertical: 14,
      alignItems: 'center',
      marginTop: 20,
    },
    submitBtnText: {
      fontFamily: 'Inter_500Medium',
      fontSize: 13,
      fontWeight: '500',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
      color: colors.textOnPrimary,
    },
    // ── Post-timeout & inbox ────────────────────────────────────────────────────
    timeoutBanner: {
      flexDirection: 'column' as const,
      gap: 6,
      paddingVertical: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.surfaceElevated,
      borderRadius: radius.card,
      marginBottom: 8,
    },
    timeoutBannerText: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.textMuted,
      flex: 1,
    },
    timeoutInboxBtn: {
      minHeight: layout.touchMin,
      minWidth: layout.touchMin,
      justifyContent: 'center',
      alignSelf: 'flex-start' as const,
      marginTop: 4,
    },
    timeoutInboxBtnText: {
      fontFamily: 'Inter_500Medium',
      fontSize: 12,
      fontWeight: '500',
      color: colors.primary,
      letterSpacing: 0.4,
    },
    draftReadyBanner: {
      minHeight: layout.touchMin,
      flexDirection: 'row' as const,
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.primaryPale,
      borderRadius: radius.button,
      marginBottom: 8,
    },
    draftReadyText: {
      fontFamily: 'Inter_500Medium',
      fontSize: 13,
      fontWeight: '500',
      color: colors.primary,
      flex: 1,
    },
    inboxBtn: {
      minHeight: layout.touchMin,
      flexDirection: 'row' as const,
      alignItems: 'center',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 2,
      marginBottom: 4,
    },
    inboxBtnText: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.textMuted,
    },
    inboxEmpty: {
      fontFamily: 'Inter_400Regular',
      fontSize: 14,
      color: colors.textMuted,
      textAlign: 'center' as const,
      marginTop: 32,
    },
    inboxRow: {
      flexDirection: 'row' as const,
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 0,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    inboxRowContent: {
      flex: 1,
      gap: 2,
    },
    inboxRowType: {
      fontFamily: 'Inter_500Medium',
      fontSize: 14,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    inboxRowMeta: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.textMuted,
    },
  });
