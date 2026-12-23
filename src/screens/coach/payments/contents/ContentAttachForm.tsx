/**
 * ContentAttachForm — the attach/edit form rendered as a page-sheet modal from
 * CoachPackageContentsScreen (PR-17 M2).
 *
 * One concept per moment (UI Bible): the coach picks WHAT (a kind, then one of
 * the coach's own things from its list + optional title/caption; a message is
 * written here instead) and WHEN (cadence). The cadence defaults to the safe
 * `immediate` and the advanced cadence options live behind a
 * progressive-disclosure toggle so the default path is a single obvious choice
 * (Hick's Law + progressive disclosure). The visible surface is kept to ≤5
 * primary elements (Miller's Law): kind, list, optional title, optional
 * caption, and the primary save action — cadence is `immediate` until the
 * coach opens the advanced disclosure.
 *
 * PACKAGE-CONTENT-M: only what arrives is offered. Every kind has a list or a
 * field of its own, and a time is offered only when something sends it.
 *
 * Reuse (consistency): the segmented-TouchableOpacity picker pattern mirrors
 * CoachPackageEditScreen.tsx:62-67/345-368; the primary-button TouchableOpacity
 * style mirrors CoachPackageEditScreen.tsx:397-411; modal precedent is
 * PackageSelectionSheet.tsx:343-354 (RN core <Modal presentationStyle="pageSheet">).
 * Colors come from useTheme() ({ colors }) — no hardcoded hex, no emoji, no new
 * design dependency.
 *
 * This form is mode-agnostic: passing an existing `content` puts it in edit
 * mode (it seeds the fields and the parent routes submit → patch); omitting it
 * is attach mode (parent routes submit → attach). The parent owns the API
 * calls + idempotency keys; this component only collects + validates input.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { KeyboardAvoidingView } from '../../../../ui/layout/KeyboardAvoidingView';
import { Ionicons } from '@expo/vector-icons';

import {
  AttachContentBody,
  CadenceKind,
  ContentAssetType,
  PackageContent,
  PatchContentBody,
} from '../../../../api/packageContentsApi';
import { useTheme, ThemeColors } from '../../../../theme/ThemeProvider';
import { radius } from '../../../../theme/tokens';
import { mediumTap, warningTap } from '../../../../utils/haptics';
import { featureFlags } from '../../../../config/featureFlags';
import ProgramAssetPicker from '../../programs/ProgramAssetPicker';
import MediaAssetPicker from './MediaAssetPicker';

// ─── option tables (mirror the M1 ContentAssetType / CadenceKind unions) ──────

const ASSET_TYPE_OPTIONS: Array<{ label: string; value: ContentAssetType }> = [
  { label: 'Workout program', value: 'workout_program' },
  { label: 'Workout plan', value: 'workout_plan' },
  { label: 'Meal plan', value: 'meal_plan' },
  { label: 'PDF', value: 'pdf' },
  { label: 'Video', value: 'video' },
  { label: 'Message', value: 'auto_message' },
];

/** A kind without a list is not offered: programs and saved workouts come with their switch. */
const isKindOffered = (kind: ContentAssetType) =>
  featureFlags.mwbPrograms || (kind !== 'workout_program' && kind !== 'workout_plan');
const firstKind = () => (ASSET_TYPE_OPTIONS.find((o) => isKindOffered(o.value)) as { value: ContentAssetType }).value;

/** The server asks every row for an asset_id. A message has none: its text goes out as display_caption. */
const MESSAGE_ASSET_ID = 'message';
const MESSAGE_MAX = 2000;

const LIST_LABEL = { workout_program: 'Program', workout_plan: 'Saved workout', meal_plan: 'Meal plan' };

// `immediate` is the safe default + the only option shown until the coach
// opens the advanced disclosure (progressive disclosure / Hick's Law).
const CADENCE_OPTIONS: Array<{ label: string; value: CadenceKind }> = [
  { label: 'Right away', value: 'immediate' },
  { label: 'After purchase', value: 'relative_to_purchase' },
  { label: 'On a date', value: 'fixed_calendar' },
  { label: 'On completion', value: 'on_completion' },
  { label: 'On milestone', value: 'on_milestone' },
];

// Human cadence labels shared with the contents screen rows.
export function cadenceLabel(kind: CadenceKind): string {
  switch (kind) {
    case 'immediate':
      return 'Right away';
    case 'relative_to_purchase':
      return 'After purchase';
    case 'fixed_calendar':
      return 'On a date';
    case 'on_completion':
      return 'On completion';
    case 'on_milestone':
      return 'On milestone';
    default:
      return kind;
  }
}

export function assetTypeLabel(type: ContentAssetType): string {
  const found = ASSET_TYPE_OPTIONS.find((o) => o.value === type);
  return found ? found.label : type;
}

/** "completion" at the size of the kinds and times, a little to spare. */
const LONGEST_WORD = 66;

const NOT_SENT = 'Nothing sends this yet. Pick another time.';

/** Today or later goes out at 9 in the morning of that day, on this phone. */
const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0));
const nineOn = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9).toISOString();
const dayName = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export interface ContentAttachFormProps {
  visible: boolean;
  /** When set, the form opens in edit mode seeded from this row. */
  content?: PackageContent | null;
  /** The piece right before this one (the last one when adding), if it goes out itself: "On completion" waits for it. */
  rowBefore?: PackageContent | null;
  saving?: boolean;
  onCancel: () => void;
  /**
   * Attach mode submit (no `content` prop). The parent generates the
   * idempotency key and calls coachPackageContentsApi.attach.
   */
  onSubmitAttach: (body: AttachContentBody) => void;
  /**
   * Edit mode submit (with `content` prop). The parent routes to
   * coachPackageContentsApi.patch.
   */
  onSubmitPatch: (body: PatchContentBody) => void;
}

export default function ContentAttachForm({
  visible,
  content,
  rowBefore,
  saving = false,
  onCancel,
  onSubmitAttach,
  onSubmitPatch,
}: ContentAttachFormProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const isEdit = Boolean(content);

  const [assetType, setAssetType] = useState<ContentAssetType>(
    content?.asset_type ?? firstKind(),
  );
  const [assetId, setAssetId] = useState(content?.asset_id ?? '');
  const [cadenceKind, setCadenceKind] = useState<CadenceKind>(
    content?.cadence_kind ?? 'immediate',
  );
  const [title, setTitle] = useState(content?.display_title ?? '');
  const [caption, setCaption] = useState(content?.display_caption ?? '');
  const [message, setMessage] = useState(content?.display_caption ?? '');
  // One box: the caption of a piece, or the message itself. Each keeps its own text when the kind changes.
  const isMessage = assetType === 'auto_message';
  const text = isMessage ? message : caption;
  // Advanced cadence is disclosed only when the seeded row already uses a
  // non-immediate cadence, otherwise it stays collapsed on the safe default.
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(
    Boolean(content && content.cadence_kind !== 'immediate'),
  );
  const [relativeDays, setRelativeDays] = useState<string>(() => {
    const d = content?.cadence_payload?.offset_days;
    return typeof d === 'number' ? String(d) : '';
  });
  // fixed_calendar → release_at (ISO 8601); '' until a day is picked.
  const [releaseAt, setReleaseAt] = useState<string>(() => {
    const r = content?.cadence_payload?.release_at;
    return typeof r === 'string' ? r : '';
  });
  const [error, setError] = useState('');

  // The title follows the thing chosen until the coach writes one.
  const filledTitle = useRef('');
  const fillTitle = (name: string) => {
    const filled = filledTitle.current;
    filledTitle.current = name;
    setTitle((now) => (now.trim() === '' || now === filled ? name : now));
  };
  // A long upload can answer after the coach has moved on: only a list that is still on the page may choose. The same
  // kind opened again is another list, so each opening has its number.
  const [opening, setOpening] = useState(0);
  const list = `${opening}|${visible}|${content?.id ?? ''}|${assetType}`;
  const listNow = useRef(list);
  useEffect(() => {
    listNow.current = list;
  }, [list]);
  const choose = (id: string, name: string) => {
    if (listNow.current !== list) return;
    setAssetId(id);
    fillTitle(name);
    setError('');
  };
  const changeKind = (kind: ContentAssetType) => {
    if (kind === assetType) return;
    setAssetType(kind);
    setAssetId('');
    fillTitle('');
    setError('');
  };

  // P1 #1 fix — re-sync ALL form state when the editing target or visibility
  // changes. The parent keeps a SINGLE ContentAttachForm instance mounted
  // (CoachPackageContentsScreen.tsx) and merely flips `content`/`visible`, so
  // without this the useState initializers above only run once and editing an
  // existing row would submit stale/default values (wiping title/caption and
  // resetting cadence to immediate). Keyed on content?.id + visible (and
  // content?.updated_at so an edited-then-reopened row re-seeds): null content
  // → add-mode defaults; an existing row → its seeded values.
  useEffect(() => {
    if (content) {
      setAssetType(content.asset_type);
      setAssetId(content.asset_id ?? '');
      setCadenceKind(content.cadence_kind);
      setTitle(content.display_title ?? '');
      setCaption(content.display_caption ?? '');
      setMessage(content.display_caption ?? '');
      setAdvancedOpen(content.cadence_kind !== 'immediate');
      const d = content.cadence_payload?.offset_days;
      setRelativeDays(typeof d === 'number' ? String(d) : '');
      const r = content.cadence_payload?.release_at;
      setReleaseAt(typeof r === 'string' ? r : '');
    } else {
      // Add mode — reset to the safe defaults.
      setAssetType(firstKind());
      setAssetId('');
      setCadenceKind('immediate');
      setTitle('');
      setCaption('');
      setMessage('');
      setAdvancedOpen(false);
      setRelativeDays('');
      setReleaseAt('');
    }
    filledTitle.current = '';
    setError('');
    setOpening((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content?.id, content?.updated_at, visible]);

  // Only a finished saved workout tells the server that a piece is done, and nothing in the app sends a milestone. A row
  // made earlier with such a time keeps it, marked, until the coach picks another.
  const isSent = (kind: CadenceKind) =>
    kind !== 'on_milestone' && (kind !== 'on_completion' || rowBefore?.asset_type === 'workout_plan');
  const ownKind = content?.cadence_kind;
  const times = CADENCE_OPTIONS.filter((o) => isSent(o.value) || o.value === cadenceKind || o.value === ownKind);
  const unsent = !isSent(cadenceKind);

  const buildCadencePayload = useCallback((): {
    payload: Record<string, unknown> | null;
    message: string | null;
  } => {
    // Build the per-kind cadence_payload and validate the required field is
    // present BEFORE submit (error-prevention, UI Bible). Every kind exposed in
    // CADENCE_OPTIONS builds a payload the backend zod schema accepts:
    //   immediate            → {} (ImmediatePayload is strict-empty)
    //   relative_to_purchase → { offset_days } (int 0..365)
    //   fixed_calendar       → { release_at } (ISO 8601 string)
    //   on_completion        → {} (depends_on_content_id is optional)
    //   on_milestone         → only on a row that has it already
    if (cadenceKind === 'relative_to_purchase') {
      const n = Number(relativeDays.trim());
      if (!relativeDays.trim() || !Number.isInteger(n) || n < 0 || n > 365) {
        return {
          payload: null,
          message: 'Days after purchase must be a whole number between 0 and 365.',
        };
      }
      return { payload: { offset_days: n }, message: null };
    }
    if (cadenceKind === 'fixed_calendar') {
      return releaseAt
        ? { payload: { release_at: releaseAt }, message: null }
        : { payload: null, message: 'Pick the day it goes out.' };
    }
    if (content && content.cadence_kind === cadenceKind) {
      return { payload: content.cadence_payload ?? {}, message: null };
    }
    if (unsent) return { payload: null, message: NOT_SENT };
    // `immediate` and `on_completion` carry no required payload field.
    return { payload: {}, message: null };
  }, [cadenceKind, relativeDays, releaseAt, content, unsent]);

  const handleSubmit = useCallback(() => {
    const missing = isMessage
      ? !text.trim() && 'Write the message first.'
      : !assetId && !isEdit && 'Pick what to add first.';
    if (missing) {
      setError(missing);
      warningTap();
      return;
    }
    const cad = buildCadencePayload();
    if (!cad.payload) {
      setError(cad.message ?? 'Check the cadence settings.');
      warningTap();
      return;
    }
    setError('');
    mediumTap();
    const displayTitle = title.trim() || null;
    const displayCaption = text.trim() || null;

    if (isEdit) {
      const patch: PatchContentBody = {
        display_title: displayTitle,
        display_caption: displayCaption,
        cadence_kind: cadenceKind,
        cadence_payload: cad.payload,
      };
      onSubmitPatch(patch);
      return;
    }
    const body: AttachContentBody = {
      asset_type: assetType,
      asset_id: isMessage ? MESSAGE_ASSET_ID : assetId,
      cadence_kind: cadenceKind,
      cadence_payload: cad.payload,
      display_title: displayTitle,
      display_caption: displayCaption,
    };
    onSubmitAttach(body);
  }, [
    assetId,
    assetType,
    cadenceKind,
    title,
    text,
    isEdit,
    isMessage,
    buildCadencePayload,
    onSubmitAttach,
    onSubmitPatch,
  ]);

  // An iPhone page sheet starts below the top of the phone and ends at its foot. The keyboard view counts its place from
  // the sheet, so it is told how far down the sheet starts; without it the last part of the form stays behind the keys.
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const [sheetTop, setSheetTop] = useState(0);
  // With large text the kinds and the times wrap to fewer a row, so that their longest word stays whole.
  const wordRoom = { minWidth: LONGEST_WORD * fontScale };
  // The phone does not bring a box of several lines above the keyboard by itself: the box in use goes to the top.
  const scroll = useRef<ScrollView>(null);
  const textTop = useRef(0);
  const typing = useRef(false);
  const showText = () => scroll.current?.scrollTo({ y: textTop.current, animated: true });
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (typing.current) showText();
    });
    return () => shown.remove();
  }, []);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        style={styles.sheet}
        keyboardVerticalOffset={sheetTop}
        testID="content-attach-keyboard"
      >
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          onLayout={(e) => setSheetTop(Math.max(0, windowHeight - e.nativeEvent.layout.height))}
          testID="content-attach-sheet"
        />
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={onCancel}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.topTitle}>
            {isEdit ? 'Edit content' : 'Add content'}
          </Text>
          <View style={styles.iconBtn} />
        </View>

        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          testID="content-attach-form"
        >
          {/* Asset type — segmented picker (disabled in edit; asset_type is
              immutable once attached). */}
          <Label colors={colors}>What are you adding?</Label>
          <View style={styles.segment}>
            {ASSET_TYPE_OPTIONS.filter((o) => isKindOffered(o.value) || o.value === assetType).map((opt) => {
              const active = assetType === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.segmentItem,
                    wordRoom,
                    active && styles.segmentItemActive,
                    isEdit && styles.segmentItemLocked,
                  ]}
                  onPress={() => changeKind(opt.value)}
                  disabled={isEdit}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: isEdit }}
                  accessibilityLabel={opt.label}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {!isEdit ? (
            <>
              {assetType === 'workout_program' || assetType === 'workout_plan' || assetType === 'meal_plan' ? (
                <>
                  <Label colors={colors}>{LIST_LABEL[assetType]}</Label>
                  {/* A key each: a list is read when it comes on the page. */}
                  <ProgramAssetPicker key={assetType} assetType={assetType} selectedId={assetId} onSelect={choose} />
                </>
              ) : null}
              {/* B-DROPS-125: PDFs and videos are picked from (or uploaded
                  to) the coach's own media library instead of pasting an ID. */}
              {assetType === 'pdf' || assetType === 'video' ? (
                <>
                  <Label colors={colors}>
                    {assetType === 'pdf' ? 'PDF' : 'Video'}
                  </Label>
                  <MediaAssetPicker key={assetType} kind={assetType} selectedId={assetId} title={title} onSelect={choose} />
                </>
              ) : null}
            </>
          ) : null}

          <Label colors={colors}>Title (optional)</Label>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="What the buyer sees"
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            maxLength={120}
            testID="content-attach-title"
          />

          <View
            onLayout={(e) => {
              textTop.current = e.nativeEvent.layout.y;
            }}
            testID="content-attach-text"
          >
            <Label colors={colors}>{isMessage ? 'Message' : 'Caption (optional)'}</Label>
            <TextInput
              key={isMessage ? 'message' : 'caption'}
              value={text}
              onChangeText={isMessage ? setMessage : setCaption}
              onFocus={() => {
                typing.current = true;
                if (Keyboard.isVisible()) showText();
              }}
              onBlur={() => {
                typing.current = false;
              }}
              placeholder={isMessage ? 'What should your client read?' : 'A short note for the buyer'}
              style={[
                styles.input,
                styles.inputMultiline,
                // A long message scrolls inside its box (lower with large text, which makes the bar above it higher), so
                // the line being written and the button stay in reach.
                isMessage && { minHeight: 120, maxHeight: Math.max(120, windowHeight / (3 + fontScale)) },
              ]}
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={isMessage ? MESSAGE_MAX : 500}
              accessibilityLabel={isMessage ? 'Message' : undefined}
              testID={isMessage ? 'content-attach-message' : 'content-attach-caption'}
            />
          </View>

          {/* Progressive disclosure: the default cadence is `immediate`. The
              advanced cadence picker only appears once the coach opts in. */}
          <TouchableOpacity
            style={styles.disclosureRow}
            onPress={() => {
              const next = !advancedOpen;
              setAdvancedOpen(next);
              if (!next) {
                // Collapsing returns to the safe default.
                setCadenceKind('immediate');
              }
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: advancedOpen }}
            accessibilityLabel="Advanced delivery timing"
            testID="content-attach-cadence-disclosure"
          >
            <View style={styles.disclosureWords}>
              <Text style={styles.disclosureTitle}>Delivery timing</Text>
              <Text style={styles.disclosureHint}>
                {advancedOpen
                  ? 'Choose when buyers receive this'
                  : `Default — ${cadenceLabel('immediate')}`}
              </Text>
            </View>
            <Ionicons
              name={advancedOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textSecondary}
            />
          </TouchableOpacity>

          {advancedOpen ? (
            <View testID="content-attach-cadence-advanced">
              <View style={styles.segment}>
                {times.map((opt) => {
                  const active = cadenceKind === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[
                        styles.segmentItem,
                        wordRoom,
                        active && styles.segmentItemActive,
                      ]}
                      onPress={() => setCadenceKind(opt.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={opt.label}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          active && styles.segmentTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {cadenceKind === 'relative_to_purchase' ? (
                <>
                  <Label colors={colors}>Days after purchase</Label>
                  <TextInput
                    value={relativeDays}
                    onChangeText={setRelativeDays}
                    placeholder="7"
                    style={styles.input}
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={3}
                    testID="content-attach-relative-days"
                  />
                </>
              ) : null}

              {cadenceKind === 'fixed_calendar' ? (
                <>
                  <Label colors={colors}>When should this go out?</Label>
                  <DayField value={releaseAt} onPick={setReleaseAt} styles={styles} />
                </>
              ) : null}

              {unsent ? <Text style={styles.timeNote}>{NOT_SENT}</Text> : null}
              {!unsent && cadenceKind === 'on_completion' && rowBefore ? (
                <Text style={styles.timeNote}>
                  {`Goes out when the client finishes ${rowBefore.display_title?.trim() || assetTypeLabel(rowBefore.asset_type)}.`}
                </Text>
              ) : null}
            </View>
          ) : null}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, saving && styles.primaryBtnDisabled]}
            onPress={handleSubmit}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={isEdit ? 'Save content' : 'Add content'}
            testID="content-attach-submit"
          >
            {saving ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {isEdit ? 'Save content' : 'Add content'}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * The day a piece goes out, with the phone's own date picker: in line on iPhone, opened from the row on Android, today
 * or later (the few lines of PushConfirmModal, which picks a moment and not a day). The row always says what is sent. The
 * iPhone calendar marks today before anything is picked and says nothing when the marked day is tapped, so there the row
 * takes that day. A day that has passed cannot be marked: its calendar comes when the row is tapped.
 */
function DayField({
  value,
  onPick,
  styles,
}: {
  value: string;
  onPick: (iso: string) => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const [open, setOpen] = useState(false);
  const inline = Platform.OS === 'ios';
  const today = startOfToday();
  const picked = value ? new Date(value) : null;
  const marked = picked && picked >= today ? picked : null;
  const shown = open || (inline && (!picked || Boolean(marked)));
  const words = <Text style={styles.dayText}>{value ? dayName(value) : 'Pick a day'}</Text>;
  return (
    <>
      {inline && marked ? (
        <View style={styles.dayRow}>{words}</View>
      ) : (
        <TouchableOpacity
          style={styles.dayRow}
          onPress={() => (inline && shown ? onPick(nineOn(today)) : setOpen(true))}
          accessibilityRole="button"
          accessibilityLabel={value ? dayName(value) : 'Pick a day'}
          testID="content-attach-day"
        >
          {words}
        </TouchableOpacity>
      )}
      {shown ? (
        <DateTimePicker
          value={marked ?? today}
          mode="date"
          display={inline ? 'inline' : 'default'}
          minimumDate={today}
          onChange={(event: DateTimePickerEvent, day?: Date) => {
            setOpen(false);
            if (event.type !== 'dismissed' && day && day >= today) onPick(nineOn(day));
          }}
          accessibilityLabel="Pick a day"
        />
      ) : null}
    </>
  );
}

function Label({
  children,
  colors,
}: {
  children: React.ReactNode;
  colors: ThemeColors;
}) {
  return (
    <Text
      style={{
        marginTop: 16,
        marginBottom: 6,
        fontSize: 12,
        color: colors.textSecondary,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        fontWeight: '500',
      }}
    >
      {children}
    </Text>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 20,
      paddingBottom: 12,
    },
    iconBtn: {
      width: 40,
      height: 40,
      justifyContent: 'center',
      alignItems: 'center',
    },
    topTitle: { fontSize: 18, fontWeight: '500', color: colors.textPrimary },
    content: { paddingHorizontal: 24, paddingBottom: 60 },
    input: {
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: radius.input,
      fontSize: 15,
      color: colors.textPrimary,
    },
    inputMultiline: {
      minHeight: 80,
      textAlignVertical: 'top',
    },
    dayRow: {
      minHeight: 44,
      justifyContent: 'center',
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: radius.input,
    },
    dayText: { fontSize: 15, color: colors.textPrimary },
    timeNote: { marginTop: 12, fontSize: 13, lineHeight: 19, color: colors.textSecondary },
    segment: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      backgroundColor: colors.surface,
      borderRadius: radius.input,
      padding: 4,
      gap: 4,
    },
    segmentItem: {
      flexGrow: 1,
      flexBasis: '30%',
      paddingVertical: 10,
      borderRadius: radius.button,
      alignItems: 'center',
    },
    segmentItemActive: { backgroundColor: colors.primary },
    segmentItemLocked: { opacity: 0.6 },
    segmentText: { fontSize: 12, color: colors.textSecondary, fontWeight: '500' },
    segmentTextActive: { color: colors.textOnPrimary },
    disclosureRow: {
      marginTop: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    disclosureWords: { flexShrink: 1 },
    disclosureTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
    disclosureHint: { marginTop: 2, fontSize: 12, color: colors.textSecondary },
    primaryBtn: {
      marginTop: 28,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      paddingVertical: 14,
      borderRadius: radius.button,
    },
    primaryBtnDisabled: { opacity: 0.6 },
    primaryBtnText: {
      color: colors.textOnPrimary,
      fontSize: 15,
      fontWeight: '500',
    },
    errorText: {
      marginTop: 12,
      color: colors.error,
      fontSize: 13,
    },
  });
