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
 * Reuse (consistency): modal precedent is PackageSelectionSheet.tsx:343-354
 * (RN core <Modal presentationStyle="pageSheet">).
 * Colors come from useTheme() ({ semanticColors }) — no hardcoded hex, no emoji,
 * no new design dependency. COACH-PACKAGE-PARTS-C-M (Style C, drawing C_new): the
 * green top and the white fields are SheetTop.tsx, the round choices PickPill.tsx.
 *
 * This form is mode-agnostic: passing an existing `content` puts it in edit
 * mode (it seeds the fields and the parent routes submit → patch); omitting it
 * is attach mode (parent routes submit → attach). The parent owns the API
 * calls + idempotency keys; this component only collects + validates input.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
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
import { useTheme } from '../../../../theme/ThemeProvider';
import { colors } from '../../../../theme/tokens';
import { mediumTap, warningTap } from '../../../../utils/haptics';
import { featureFlags } from '../../../../config/featureFlags';
import ProgramAssetPicker from '../../programs/ProgramAssetPicker';
import MediaAssetPicker from './MediaAssetPicker';
import PickPill from './PickPill';
import SheetTop, { usePickerLook, useSheetStyles } from './SheetTop';
import { useToday } from '../../../../hooks/useToday';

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

const NOT_SENT = 'Nothing sends this yet. Pick another time.';

/** Today or later goes out at 9 in the morning of that day, on this phone. */
const nineOn = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9).toISOString();
export const dayName = (iso: string) =>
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
  const { semanticColors: sc } = useTheme();
  const sheet = useSheetStyles();
  const isEdit = Boolean(content);

  const [assetType, setAssetType] = useState<ContentAssetType>(
    content?.asset_type ?? firstKind(),
  );
  const [assetId, setAssetId] = useState(content?.asset_id ?? '');
  const [cadenceKind, setCadenceKind] = useState<CadenceKind>(
    content?.cadence_kind ?? 'immediate',
  );
  // `own`: the coach wrote it; else it follows the thing chosen, and is no name for a file.
  const [title, setTitle] = useState({ text: content?.display_title ?? '', own: !!content?.display_title });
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

  const writeTitle = (words: string) => setTitle({ text: words, own: words.trim() !== '' });
  const fillTitle = (name: string) => setTitle((now) => (now.own ? now : { text: name, own: false }));
  // A long upload can answer after the coach has moved on: only a list that is still on the page may choose. The same
  // kind opened again is another list, in the same form too, so each opening of a list has its number.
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
    setOpening((n) => n + 1);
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
      writeTitle(content.display_title ?? '');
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
      writeTitle('');
      setCaption('');
      setMessage('');
      setAdvancedOpen(false);
      setRelativeDays('');
      setReleaseAt('');
    }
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
    const displayTitle = title.text.trim() || null;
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
        style={sheet.page}
        keyboardVerticalOffset={sheetTop}
        testID="content-attach-keyboard"
      >
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          onLayout={(e) => setSheetTop(Math.max(0, windowHeight - e.nativeEvent.layout.height))}
          testID="content-attach-sheet"
        />
        <SheetTop title={isEdit ? 'Edit content' : 'Add content'} onClose={onCancel} closeLabel="Cancel" />

        <ScrollView
          ref={scroll}
          contentContainerStyle={sheet.content}
          keyboardShouldPersistTaps="handled"
          // Android makes room for the keyboard only after it has said that it is there: then the box can go all the way up.
          onLayout={() => {
            if (typing.current && Keyboard.isVisible()) showText();
          }}
          testID="content-attach-form"
        >
          {/* The kinds; locked in edit, because a piece never changes its kind. */}
          <View style={sheet.group}>
            <Text style={sheet.label}>What are you adding?</Text>
            <View style={styles.pills}>
              {ASSET_TYPE_OPTIONS.filter((o) => isKindOffered(o.value) || o.value === assetType).map((opt) => (
                <PickPill key={opt.value} label={opt.label} selected={assetType === opt.value} onPress={() => changeKind(opt.value)} disabled={isEdit} />
              ))}
            </View>
          </View>

          {!isEdit && (assetType === 'workout_program' || assetType === 'workout_plan' || assetType === 'meal_plan') ? (
            <View style={sheet.group}>
              <Text style={sheet.label}>{LIST_LABEL[assetType]}</Text>
              {/* A key each: a list is read when it comes on the page. */}
              <ProgramAssetPicker key={assetType} assetType={assetType} selectedId={assetId} onSelect={choose} />
            </View>
          ) : null}
          {/* B-DROPS-125: PDFs and videos are picked from (or uploaded
              to) the coach's own media library instead of pasting an ID. */}
          {!isEdit && (assetType === 'pdf' || assetType === 'video') ? (
            <View style={sheet.group}>
              <Text style={sheet.label}>{assetType === 'pdf' ? 'PDF' : 'Video'}</Text>
              <MediaAssetPicker key={assetType} kind={assetType} selectedId={assetId} title={title.own ? title.text : ''} onSelect={choose} />
            </View>
          ) : null}

          <View style={sheet.group}>
            <Text style={sheet.label}>Title (optional)</Text>
            <TextInput
              value={title.text}
              onChangeText={writeTitle}
              placeholder="What the client sees"
              style={[sheet.field, sheet.fieldText]}
              placeholderTextColor={sc.textMuted}
              maxLength={120}
              testID="content-attach-title"
            />
          </View>

          <View
            style={sheet.group}
            onLayout={(e) => {
              textTop.current = e.nativeEvent.layout.y;
            }}
            testID="content-attach-text"
          >
            <Text style={sheet.label}>{isMessage ? 'Message' : 'Caption (optional)'}</Text>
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
              placeholder={isMessage ? 'What should your client read?' : 'A short note for the client'}
              style={[
                sheet.field,
                sheet.fieldText,
                styles.multiline,
                // A long message scrolls inside its box (lower with large text, which makes the bar above it higher), so
                // the line being written and the button stay in reach.
                isMessage && { minHeight: 120, maxHeight: Math.max(120, windowHeight / (3 + fontScale)) },
              ]}
              placeholderTextColor={sc.textMuted}
              multiline
              maxLength={isMessage ? MESSAGE_MAX : 500}
              accessibilityLabel={isMessage ? 'Message' : undefined}
              testID={isMessage ? 'content-attach-message' : 'content-attach-caption'}
            />
          </View>

          {/* Progressive disclosure: the default cadence is `immediate`. The
              advanced cadence picker only appears once the coach opts in. */}
          <View style={sheet.card}>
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
                <Text style={sheet.strong}>Delivery timing</Text>
                <Text style={sheet.small}>
                  {advancedOpen
                    ? 'Choose when clients receive this'
                    : `Default · ${cadenceLabel('immediate')}`}
                </Text>
              </View>
              <Ionicons name={advancedOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.graphite} />
            </TouchableOpacity>

            {advancedOpen ? (
              <View style={styles.times} testID="content-attach-cadence-advanced">
                <View style={sheet.line} />
                <View style={styles.pills}>
                  {times.map((opt) => (
                    <PickPill key={opt.value} label={opt.label} selected={cadenceKind === opt.value} onPress={() => setCadenceKind(opt.value)} />
                  ))}
                </View>

                {cadenceKind === 'relative_to_purchase' ? (
                  <View style={sheet.group}>
                    <Text style={sheet.label}>Days after purchase</Text>
                    <TextInput
                      value={relativeDays}
                      onChangeText={setRelativeDays}
                      placeholder="7"
                      style={[sheet.field, sheet.fieldText]}
                      placeholderTextColor={sc.textMuted}
                      keyboardType="number-pad"
                      maxLength={3}
                      testID="content-attach-relative-days"
                    />
                  </View>
                ) : null}

                {cadenceKind === 'fixed_calendar' ? (
                  <View style={sheet.group}>
                    <Text style={sheet.label}>When should this go out?</Text>
                    <DayField value={releaseAt} onPick={setReleaseAt} onOpened={() => scroll.current?.scrollToEnd({ animated: true })} />
                  </View>
                ) : null}

                {unsent ? <Text style={sheet.small}>{NOT_SENT}</Text> : null}
                {!unsent && cadenceKind === 'on_completion' && rowBefore ? (
                  <Text style={sheet.small}>
                    {`Goes out when the client finishes ${rowBefore.display_title?.trim() || assetTypeLabel(rowBefore.asset_type)}.`}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          <View style={styles.end}>
            {error ? <Text style={[sheet.small, { color: colors.error }]}>{error}</Text> : null}
            <TouchableOpacity
              style={[sheet.button, saving && styles.saving]}
              onPress={handleSubmit}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={isEdit ? 'Save content' : 'Add content'}
              testID="content-attach-submit"
            >
              {saving ? (
                <ActivityIndicator color={sc.textOnAccent} />
              ) : (
                <Text style={sheet.buttonText}>{isEdit ? 'Save content' : 'Add content'}</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * The day a piece goes out, with the phone's own date picker, today or later (the few lines of PushConfirmModal, which
 * picks a moment and not a day). The row always says what is sent; a tap on it opens the calendar, in line on iPhone. That
 * one marks today when nothing else can be marked and says nothing when the marked day is tapped, so the day it marks is
 * taken as it opens, and the new today when the day turns under it (DECISION 7992993046). Once a day is picked the iPhone
 * calendar stays; a day that has passed cannot be marked, so its calendar comes with the tap too. It opens under the row,
 * often below the edge of the phone: `onOpened` brings it into sight. Android's window asks and answers OK or Cancel.
 */
function DayField({ value, onPick, onOpened }: { value: string; onPick: (iso: string) => void; onOpened: () => void }) {
  const sheet = useSheetStyles();
  const pickerLook = usePickerLook();
  const [open, setOpen] = useState(false);
  const tapped = useRef(false);
  const inline = Platform.OS === 'ios';
  const today = useToday();
  const picked = value ? new Date(value) : null;
  const marked = picked && picked >= today ? picked : null;
  const shown = open || (inline && Boolean(marked));
  const unnamed = inline && open && !marked;
  useLayoutEffect(() => {
    if (!unnamed) return;
    const day = nineOn(today);
    onPick(day);
    AccessibilityInfo.announceForAccessibility(dayName(day));
  }, [unnamed, today, onPick]);
  // The same function on every draw: Android's open window marks its first day again when it is given a new one.
  const onChange = useCallback((event: DateTimePickerEvent, day?: Date) => {
    if (!inline) setOpen(false); // Android's window has closed itself
    if (event.type !== 'dismissed' && day && day >= today) onPick(nineOn(day));
  }, [inline, today, onPick]);
  const words = <Text style={sheet.words}>{value ? dayName(value) : 'Pick a day'}</Text>;
  return (
    <>
      {inline && marked ? (
        <View style={sheet.field}>{words}</View>
      ) : (
        <TouchableOpacity
          style={sheet.field}
          onPress={() => {
            tapped.current = true;
            setOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={value ? dayName(value) : 'Pick a day'}
          testID="content-attach-day"
        >
          {words}
        </TouchableOpacity>
      )}
      {shown ? (
        <View
          onLayout={(e) => {
            // The iPhone's calendar gets its height a moment after it comes.
            if (!tapped.current || e.nativeEvent.layout.height < 100) return;
            tapped.current = false;
            onOpened();
          }}
          style={!inline && styles.window}
          testID="content-attach-calendar"
        >
          <DateTimePicker
            value={marked ?? today}
            mode="date"
            display={inline ? 'inline' : 'default'}
            minimumDate={today}
            onChange={onChange}
            {...pickerLook}
            accessibilityLabel="Pick a day"
          />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  disclosureRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  disclosureWords: { flex: 1 },
  times: { gap: 16 },
  window: { position: 'absolute' }, // Android draws its own window: nothing on the page moves
  end: { gap: 12 },
  saving: { opacity: 0.6 },
});
