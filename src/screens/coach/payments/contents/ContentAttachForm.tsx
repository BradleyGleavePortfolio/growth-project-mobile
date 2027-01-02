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
 * PACKAGE-DAYS-M: a "text" is a message or a check-in. It goes into the chat on a day of the client's plan or on a date,
 * at an hour of the client's own clock, with the client's first name in it. The rules of the name are messageWords.ts,
 * those of the day and the hour planWords.ts. CHECKIN-ASKS-M: what a check-in asks is picked on a page of its own
 * (CheckInAsksSheet.tsx) and goes along with every time.
 *
 * MSG-TIME-M: a text may also go out some minutes after the client joined, with the usual numbers one tap away. Only while
 * the server says that it can (`afterMinutes`).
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
  type HostInstance,
  type LayoutChangeEvent,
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
  CheckInAsks,
  ContentAssetType,
  MinutesRange,
  PackageContent,
  PatchContentBody,
} from '../../../../api/packageContentsApi';
import { useTheme } from '../../../../theme/ThemeProvider';
import { colors, typography } from '../../../../theme/tokens';
import { mediumTap, warningTap } from '../../../../utils/haptics';
import { featureFlags } from '../../../../config/featureFlags';
import ProgramAssetPicker from '../../programs/ProgramAssetPicker';
import CheckInAsksSheet, { asksInWords, LEFT_OUT } from './CheckInAsksSheet';
import MediaAssetPicker from './MediaAssetPicker';
import PickPill from './PickPill';
import { quickTaps } from './QuestionSheet';
import SheetTop, { usePickerLook, useSheetStyles } from './SheetTop';
import { useToday } from '../../../../hooks/useToday';
import { useCoachClients } from '../../../../hooks/useApi';
import { firstNameFor, type NamedPerson } from '../../../../utils/userName';
import { TextLink } from '../../../../ui/buttons/PrimaryButton';
import { bringInSight, PhonePicker } from '../../../../ui/pickers/PhonePicker';
import { MESSAGE_MAX, NAME, putName, wordsToKeep, wordsToRead, wordsToShow } from './messageWords';
import { dayName, hourOf, howLong, isText, minutesAfter, minutesOf, NINE, nineOn, quietLine, sentenceOf, TIMES, type TimeKind } from './planWords';

// ─── option tables (mirror the M1 ContentAssetType / CadenceKind unions) ──────

/** A text has no library, but the server asks every piece for an asset_id: it says which of the two it is. */
const CHECK_IN = 'check_in';
/** One name for one thing: on the choice, over its list and on its row, and as Programs itself calls it (LAST-MENDS-7). */
const KINDS: Array<{ label: string; value: ContentAssetType; id?: string }> = [
  { label: 'Program', value: 'workout_program' },
  { label: 'Saved workout', value: 'workout_plan' },
  { label: 'Meal plan', value: 'meal_plan' },
  { label: 'PDF', value: 'pdf' },
  { label: 'Video', value: 'video' },
  { label: 'Message', value: 'auto_message', id: 'message' },
  { label: 'Check-in', value: 'auto_message', id: CHECK_IN },
];
const kindOf = (type: ContentAssetType, id: string) =>
  KINDS.find((o) => o.value === type && (!o.id || (o.id === CHECK_IN) === (id === CHECK_IN)));

/** A kind without a list is not offered: programs and saved workouts come with their switch. Video waits (#203-E208). */
const isKindOffered = (kind: ContentAssetType) =>
  kind !== 'video' && (featureFlags.mwbPrograms || (kind !== 'workout_program' && kind !== 'workout_plan'));
const firstKind = () => (KINDS.find((o) => isKindOffered(o.value)) as { value: ContentAssetType }).value;

export const assetTypeLabel = ({ asset_type, asset_id }: Pick<PackageContent, 'asset_type' | 'asset_id'>): string =>
  kindOf(asset_type, asset_id)?.label ?? asset_type;

/** The timing as it stands in the form. `open`: the card of a piece that is no text. `own`: the coach has set it. */
interface When {
  kind: TimeKind;
  minutes: string; // after the join
  typed: boolean; // the minutes are the coach's own number, in its box
  day: string;
  date: string; // ISO 8601; '' until a day is picked
  at: string;
  open: boolean;
  own: boolean;
}
/** The minutes that are one tap away. */
const USUAL = [5, 15, 30, 60, 180];
const FIRST_DAY: Record<string, string> = { message: '3', [CHECK_IN]: '7' };
/** A new text starts on a day; any other piece goes out right away until the coach opens the card (progressive disclosure). */
const startOf = (textId = ''): When => ({
  kind: textId ? 'relative_to_purchase' : 'immediate',
  minutes: '15',
  typed: false,
  day: FIRST_DAY[textId] ?? '',
  date: '',
  at: NINE,
  open: false,
  own: false,
});
function whenOf(content: PackageContent): When {
  const { offset_days: offset, release_at: date, at } = content.cadence_payload ?? {};
  const start = startOf(kindOf(content.asset_type, content.asset_id)?.id);
  const after = minutesAfter(content);
  return {
    kind: after === null ? content.cadence_kind : 'after_join',
    minutes: after === null ? start.minutes : String(after),
    typed: after !== null && !USUAL.includes(after),
    day: typeof offset === 'number' ? String(offset + 1) : start.day,
    date: typeof date === 'string' ? date : '',
    at: typeof at === 'string' ? at : NINE,
    open: content.cadence_kind !== 'immediate',
    own: true,
  };
}

/** What a saved check-in asks; undefined while its coach has picked nothing. */
const asksOf = (content?: PackageContent | null) => content?.cadence_payload?.check_in as CheckInAsks | undefined;

const READY = [
  {
    label: 'Day 1 welcome',
    id: 'message',
    day: '1',
    words: `Hi ${NAME}, good to have you here. Have a look around, and write me if anything is unclear.`,
  },
  {
    label: 'Day 3 soreness',
    id: 'message',
    day: '3',
    words: `Hey ${NAME}, today you might feel pretty sore. If so, let me know and I will adjust your next workout.`,
  },
  { label: 'Day 7 check-in', id: CHECK_IN, day: '7', words: `Hey ${NAME}, how did this week go? Take a minute to check in.` },
];

const NOT_SENT = 'Nothing sends this yet. Pick another time.';

/** How far "Add first name", 44 high, stands over the line of its label. */
const OVER_LABEL = 11;

export interface ContentAttachFormProps {
  visible: boolean;
  /** When set, the form opens in edit mode seeded from this row. */
  content?: PackageContent | null;
  /** The piece right before this one (the last one when adding), if it goes out itself: "On completion" waits for it. */
  rowBefore?: PackageContent | null;
  /** From how many minutes to how many a text can go out after the join; left out by a server that cannot do it. */
  afterMinutes?: MinutesRange;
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
  afterMinutes,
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
  const [when, setWhen] = useState<When>(() => (content ? whenOf(content) : startOf()));
  const plan = useCallback((part: Partial<When>) => setWhen((now) => ({ ...now, own: true, ...part })), []);
  const pickDate = useCallback((date: string) => plan({ date }), [plan]);
  // `own`: the coach wrote it; else it follows the thing chosen, and is no name for a file.
  const [title, setTitle] = useState({ text: content?.display_title ?? '', own: !!content?.display_title });
  const [caption, setCaption] = useState(content?.display_caption ?? '');
  const [message, setMessage] = useState(wordsToShow(content?.display_caption ?? ''));
  // One box: the caption of a piece, or the words of a text. Each keeps its own text when the kind changes.
  const isMessage = isText({ asset_type: assetType });
  const text = isMessage ? message : caption;
  // Where "Add first name" writes: at the cursor, or at the end of a box nobody has been in. The phone keeps its own cursor;
  // it is given one (`forced`) for the one draw in which the name comes.
  const cursor = useRef<{ start: number; end: number } | null>(null);
  const [forced, setForced] = useState<{ start: number; end: number }>();
  useEffect(() => {
    if (forced) setForced(undefined);
  }, [forced]);
  const writeMessage = (words: string) => {
    cursor.current = null;
    setMessage(words);
  };
  const addName = () => {
    const { start, end } = cursor.current ?? { start: message.length, end: message.length };
    const next = putName(message, start, end);
    if (!next) return;
    setMessage(next.text);
    cursor.current = { start: next.at, end: next.at };
    setForced(cursor.current);
  };
  const [asks, setAsks] = useState(() => asksOf(content));
  const [asking, setAsking] = useState(false); // the page "What it asks" is open
  const [{ changed, settled }] = useState(quickTaps);
  const leaveAsks = () => {
    changed();
    setAsking(false);
  };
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
  const kind = kindOf(assetType, assetId);
  const isCheckIn = kind?.id === CHECK_IN;
  const changeKind = (to: (typeof KINDS)[number]) => {
    if (to === kind) return;
    setOpening((n) => n + 1);
    setAssetType(to.value);
    setAssetId(to.id ?? '');
    fillTitle('');
    setError('');
    // To a text: its own first day, or what the coach has set. From a text to another kind: that one's closed default.
    if (to.id ? !when.own : isMessage) setWhen(startOf(to.id));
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
      setWhen(whenOf(content));
      writeTitle(content.display_title ?? '');
      setCaption(content.display_caption ?? '');
      writeMessage(wordsToShow(content.display_caption ?? ''));
    } else {
      // Add mode — reset to the safe defaults.
      setAssetType(firstKind());
      setAssetId('');
      setWhen(startOf());
      writeTitle('');
      setCaption('');
      writeMessage('');
    }
    setAsks(asksOf(content));
    setAsking(false);
    setError('');
    setOpening((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content?.id, content?.updated_at, visible]);

  // Only a finished saved workout tells the server that a piece is done, and nothing in the app sends a milestone. A row
  // made earlier with such a time keeps it, marked, until the coach picks another.
  const isSent = (kind: TimeKind) =>
    kind !== 'on_milestone' && (kind !== 'on_completion' || rowBefore?.asset_type === 'workout_plan');
  const ownKind = content && whenOf(content).kind;
  const isOffered = (kind: TimeKind) => isSent(kind) && (kind !== 'after_join' || (isMessage && Boolean(afterMinutes)));
  const times = TIMES.filter((o) => isOffered(o.value) || o.value === when.kind || o.value === ownKind);
  const unsent = !isSent(when.kind);
  const hasHour = when.kind === 'relative_to_purchase' || when.kind === 'fixed_calendar';

  /**
   * What is saved for the timing, or the sentence that says why it cannot be (error-prevention, UI Bible). A key this form
   * does not know was set by a newer app: it stays with the kind it was saved with.
   */
  const planned = (): { payload: Record<string, unknown> | null; wrong: string } => {
    const saved = ownKind === when.kind ? (content?.cadence_payload ?? {}) : null;
    const hour = isMessage ? { at: when.at } : null;
    if (when.kind === 'after_join') {
      const { min, max } = afterMinutes ?? { min: 1, max: 1440 };
      const after = /^\d+$/.test(when.minutes.trim()) ? Number(when.minutes) : 0;
      return { payload: after >= min && after <= max ? { ...saved, after_minutes: after } : null, wrong: `Pick from ${howLong(min)} to ${howLong(max)}.` };
    }
    if (when.kind === 'relative_to_purchase') {
      const day = /^\d+$/.test(when.day.trim()) ? Number(when.day) : 0;
      return { payload: day >= 1 && day <= 366 ? { ...saved, offset_days: day - 1, ...hour } : null, wrong: 'Pick a day from 1 to 366.' };
    }
    if (when.kind === 'fixed_calendar') {
      return { payload: when.date ? { ...saved, release_at: when.date, ...hour } : null, wrong: 'Pick the day it goes out.' };
    }
    return { payload: saved ?? (unsent ? null : {}), wrong: NOT_SENT };
  };
  const { payload: timing, wrong } = planned();
  const withAsks = ({ check_in: _saved, ...rest }: Record<string, unknown>) => (isCheckIn && asks ? { ...rest, check_in: asks } : rest);
  const payload = timing && withAsks(timing);
  const cadence = when.kind === 'after_join' ? 'relative_to_purchase' : when.kind;
  const says = payload && sentenceOf({ asset_type: assetType, cadence_kind: cadence, cadence_payload: payload });

  const handleSubmit = () => {
    const words = isMessage ? wordsToKeep(message) : null;
    const missing = words
      ? words.kept
        ? words.wrong
        : 'Write the message first.'
      : !assetId && !isEdit && 'Pick what to add first.';
    if (missing || !payload) {
      setError(missing || wrong);
      warningTap();
      return;
    }
    setError('');
    mediumTap();
    const body = {
      display_title: words ? null : title.text.trim() || null,
      display_caption: words ? words.kept : caption.trim() || null,
      cadence_kind: cadence,
      cadence_payload: payload,
    };
    if (isEdit) onSubmitPatch(body);
    else onSubmitAttach({ asset_type: assetType, asset_id: assetId, ...body });
  };

  // An iPhone page sheet starts below the top of the phone and ends at its foot. The keyboard view counts its place from
  // the sheet, so it is told how far down the sheet starts; without it the last part of the form stays behind the keys.
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const [sheetTop, setSheetTop] = useState(0);
  // The phone does not bring a box of several lines above the keyboard by itself: the box in use goes to the top.
  const scroll = useRef<ScrollView>(null);
  const textTop = useRef(0);
  const typing = useRef(false);
  const showText = () => scroll.current?.scrollTo({ y: Math.max(0, textTop.current - OVER_LABEL), animated: true });
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (typing.current) showText();
    });
    return () => shown.remove();
  }, []);
  // A list that fails late says so above the box in use and pushes it down: with the keyboard up, the page moves with it.
  const scrolled = useRef(0);
  const listRoom = useRef({ list: '', height: 0 });
  const onListLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { height } = nativeEvent.layout;
    const more = listRoom.current.list === list ? height - listRoom.current.height : 0;
    listRoom.current = { list, height };
    if (more && Keyboard.isVisible()) scroll.current?.scrollTo({ y: Math.max(0, scrolled.current + more), animated: false });
  };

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
        <SheetTop title={isEdit ? 'Edit content' : 'Add content'} onClose={settled(onCancel)} closeLabel="Cancel" />

        <ScrollView
          ref={scroll}
          contentContainerStyle={sheet.content}
          keyboardShouldPersistTaps="handled"
          // Android makes room for the keyboard only after it has said that it is there: then the box can go all the way up.
          onLayout={() => {
            if (typing.current && Keyboard.isVisible()) showText();
          }}
          onScroll={(e) => {
            scrolled.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          testID="content-attach-form"
        >
          {/* The kinds; locked in edit, because a piece never changes its kind. */}
          <View style={sheet.group}>
            <Text style={sheet.label}>What are you adding?</Text>
            <View style={styles.pills}>
              {KINDS.filter((o) => isKindOffered(o.value) || o === kind).map((opt) => (
                <PickPill key={opt.label} label={opt.label} selected={opt === kind} onPress={() => changeKind(opt)} disabled={isEdit} />
              ))}
            </View>
          </View>

          {!isEdit && (assetType === 'workout_program' || assetType === 'workout_plan' || assetType === 'meal_plan') ? (
            <View style={sheet.group} onLayout={onListLayout} testID="content-attach-list">
              <Text style={sheet.label}>{kind?.label}</Text>
              {/* A key each: a list is read when it comes on the page. */}
              <ProgramAssetPicker key={assetType} assetType={assetType} selectedId={assetId} onSelect={choose} />
            </View>
          ) : null}
          {/* B-DROPS-125: PDFs and videos are picked from (or uploaded
              to) the coach's own media library instead of pasting an ID. */}
          {!isEdit && (assetType === 'pdf' || assetType === 'video') ? (
            <View style={sheet.group} onLayout={onListLayout} testID="content-attach-list">
              <Text style={sheet.label}>{assetType === 'pdf' ? 'PDF' : 'Video'}</Text>
              <MediaAssetPicker key={assetType} kind={assetType} selectedId={assetId} title={title.own ? title.text : ''} onSelect={choose} />
            </View>
          ) : null}

          {isMessage ? null : (
            <View style={sheet.group}>
              <Text style={sheet.label}>Title (optional)</Text>
              <TextInput
                value={title.text}
                onChangeText={writeTitle}
                placeholder="What the client sees"
                style={[sheet.field, sheet.fieldText]}
                placeholderTextColor={sc.textMuted}
                maxLength={120}
                accessibilityLabel="Title (optional)"
                testID="content-attach-title"
              />
            </View>
          )}

          <View
            style={sheet.group}
            onLayout={(e) => {
              textTop.current = e.nativeEvent.layout.y;
            }}
            testID="content-attach-text"
          >
            {isMessage ? (
              <View style={styles.messageLabel}>
                <Text style={sheet.label}>Message</Text>
                <TextLink label="Add first name" tone="accent" underline={false} size="small" labelStyle={styles.link} onPress={addName} testID="content-attach-name" />
              </View>
            ) : (
              <Text style={sheet.label}>Caption (optional)</Text>
            )}
            <TextInput
              key={isMessage ? 'message' : 'caption'}
              value={text}
              onChangeText={isMessage ? setMessage : setCaption}
              selection={isMessage ? forced : undefined}
              onSelectionChange={(e) => {
                if (isMessage) cursor.current = e.nativeEvent.selection;
              }}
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
            {isMessage ? <Reads words={message} /> : null}
            {isMessage && !isEdit && !message ? (
              <>
                <Text style={sheet.small}>Start from a ready text</Text>
                <View style={styles.pills}>
                  {READY.map(({ label, id, day, words }) => (
                    <PickPill
                      key={label}
                      label={label}
                      selected={false}
                      onPress={() => {
                        setAssetId(id);
                        plan({ kind: 'relative_to_purchase', day });
                        writeMessage(words);
                        setError('');
                      }}
                    />
                  ))}
                </View>
              </>
            ) : null}
            {isCheckIn ? (
              <Text style={sheet.small}>{`Your client gets these words with a Check in button.${asks?.when_done === 'send' ? '' : ` ${LEFT_OUT}`}`}</Text>
            ) : null}
          </View>

          {/* Progressive disclosure: a piece goes out right away until the coach opens the card. A text has its day at once. */}
          <View style={sheet.card}>
            {isMessage ? (
              <Text style={sheet.label} testID="content-attach-cadence-disclosure">Delivery timing</Text>
            ) : (
              <TouchableOpacity
                style={styles.disclosureRow}
                // Closing it goes back to the safe default.
                onPress={() => setWhen((now) => (now.open ? { ...now, open: false, own: false, kind: 'immediate' } : { ...now, open: true }))}
                accessibilityRole="button"
                accessibilityState={{ expanded: when.open }}
                accessibilityLabel="Advanced delivery timing"
                testID="content-attach-cadence-disclosure"
              >
                <View style={styles.disclosureWords}>
                  <Text style={sheet.strong}>Delivery timing</Text>
                  <Text style={sheet.small}>
                    {when.open ? 'Choose when clients receive this' : `Default · ${TIMES[0].label}`}
                  </Text>
                </View>
                <Ionicons name={when.open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.graphite} />
              </TouchableOpacity>
            )}

            {isMessage || when.open ? (
              <View style={isMessage ? styles.textTimes : styles.times} testID="content-attach-cadence-advanced">
                {isMessage ? null : <View style={sheet.line} />}
                <View style={[styles.pills, styles.timePills]}>
                  {times.map((opt) => (
                    <PickPill key={opt.value} label={opt.label} selected={when.kind === opt.value} onPress={() => plan({ kind: opt.value })} />
                  ))}
                </View>

                {when.kind === 'after_join' ? (
                  <View style={sheet.group}>
                    <Text style={sheet.label}>How long after?</Text>
                    <View style={styles.pills}>
                      {USUAL.map((n) => (
                        <PickPill
                          key={n}
                          label={howLong(n)}
                          selected={!when.typed && when.minutes === String(n)}
                          onPress={() => plan({ minutes: String(n), typed: false })}
                        />
                      ))}
                      <PickPill label="Own number" selected={when.typed} onPress={() => plan({ typed: true })} />
                    </View>
                    {when.typed ? (
                      <View style={[styles.day, styles.minutes]}>
                        <TextInput
                          value={when.minutes}
                          onChangeText={(minutes) => plan({ minutes })}
                          style={[sheet.field, sheet.fieldText, { width: 34 + 44 * fontScale }]}
                          keyboardType="number-pad"
                          maxLength={4}
                          selectTextOnFocus
                          accessibilityLabel="Minutes"
                          testID="content-attach-minutes"
                        />
                        <Text style={sheet.strong}>minutes</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {when.kind === 'relative_to_purchase' ? (
                  <View style={styles.day}>
                    <Text style={sheet.strong}>Day</Text>
                    <TextInput
                      value={when.day}
                      onChangeText={(day) => plan({ day })}
                      placeholder="7"
                      // Room for three figures at every text size.
                      style={[sheet.field, sheet.fieldText, { width: 34 + 34 * fontScale }]}
                      placeholderTextColor={sc.textMuted}
                      keyboardType="number-pad"
                      maxLength={3}
                      accessibilityLabel="Day"
                      testID="content-attach-relative-days"
                    />
                  </View>
                ) : null}

                {when.kind === 'fixed_calendar' ? (
                  <View style={sheet.group}>
                    <Text style={sheet.label}>When should this go out?</Text>
                    <DayField
                      value={when.date}
                      onPick={pickDate}
                      // Under the day of a text stands its hour: at the end of the page the calendar would lose its top.
                      onOpened={(calendar) => (isMessage ? bringInSight(calendar) : scroll.current?.scrollToEnd({ animated: true }))}
                    />
                  </View>
                ) : null}

                {isMessage && (hasHour || isCheckIn) ? (
                  <View>
                    {hasHour ? <HourField at={when.at} onPick={(at) => plan({ at })} last={!says && !isCheckIn} /> : <View style={sheet.line} />}
                    {isCheckIn ? <AsksRow value={asksInWords(asks)} disabled={saving} onPress={() => { Keyboard.dismiss(); setAsking(true); }} /> : null}
                    {isCheckIn && says ? <View style={sheet.line} /> : null}
                  </View>
                ) : null}
                {unsent ? <Text style={sheet.small}>{NOT_SENT}</Text> : null}
                {!unsent && when.kind === 'on_completion' && rowBefore ? (
                  <Text style={sheet.small}>
                    {`Goes out when the client finishes ${rowBefore.display_title?.trim() || assetTypeLabel(rowBefore)}.`}
                  </Text>
                ) : null}
                {says ? (
                  <View>
                    <Text style={sheet.strong}>{says}</Text>
                    {isMessage && when.kind === 'relative_to_purchase' ? <Text style={sheet.small}>Day 1 is the day the client joins.</Text> : null}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {isEdit && isMessage ? (
            <Text style={sheet.small}>{`New words${isCheckIn ? ' and questions' : ''} go to everyone who has not had this yet. A new day or time counts for new clients.`}</Text>
          ) : null}

          <View style={styles.end}>
            {error ? (
              // It takes the place of the button, which moves down: the page goes to its end, so that both are seen whole.
              <View onLayout={() => scroll.current?.scrollToEnd({ animated: true })} testID="content-attach-error">
                <Text style={[sheet.small, { color: colors.error }]}>{error}</Text>
              </View>
            ) : null}
            <TouchableOpacity
              style={[sheet.button, saving && styles.saving]}
              onPress={settled(handleSubmit)}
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
        <CheckInAsksSheet
          visible={asking}
          asks={asks}
          onDone={(picked) => {
            setAsks(picked);
            leaveAsks();
          }}
          onClose={leaveAsks}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * What the first client with a name will read, letter by letter, or one without a name: while the coach has no such client,
 * and while the list of clients is not there or could not be read. Nothing waits for it.
 */
function Reads({ words }: { words: string }) {
  const { semanticColors: sc } = useTheme();
  const sheet = useSheetStyles();
  const clients: unknown = useCoachClients().data;
  const name = Array.isArray(clients) ? clients.map((client) => firstNameFor(client as NamedPerson)).find(Boolean) : null;
  const pieces = wordsToRead(words, name ?? null);
  if (!pieces) return null;
  return (
    <Text style={sheet.small} numberOfLines={4} testID="content-attach-reads">
      <Text style={sheet.label}>{`${pieces[1] ?? 'A client without a name'} reads: `}</Text>
      {pieces.map((piece, i) => (i % 2 ? <Text key={i} style={{ color: sc.accentText }}>{piece}</Text> : piece))}
    </Text>
  );
}

/** The hour of a text on the client's clock. A tap opens the phone's own wheels under the row, the next one closes them. */
function HourField({ at, onPick, last }: { at: string; onPick: (at: string) => void; last: boolean }) {
  const sheet = useSheetStyles();
  const [open, setOpen] = useState(false);
  const quiet = quietLine(at);
  return (
    <View>
      <View style={sheet.line} />
      <TouchableOpacity
        style={styles.hourRow}
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Time, ${hourOf(at)}`}
        testID="content-attach-time"
      >
        <Text style={sheet.strong}>Time</Text>
        <Text style={[sheet.words, styles.hour]}>{hourOf(at)}</Text>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.graphite} />
      </TouchableOpacity>
      {open ? (
        <PhonePicker
          mode="time"
          // A day on which no clock changes: only its hour and minute are read, and as this phone shows them.
          value={new Date(2001, 0, 1, 0, minutesOf(at))}
          onPicked={(time) => onPick([time.getHours(), time.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'))}
          onClose={() => setOpen(false)}
          testID="content-attach-wheel"
        />
      ) : null}
      {quiet ? <Text style={[sheet.small, styles.quiet]}>{quiet}</Text> : null}
      {last ? null : <View style={sheet.line} />}
    </View>
  );
}

/**
 * What a check-in asks, in one value: beside its words while both have room, else under them. A tap opens the page of its
 * own; not while a save is on its way: the answer closes the form, and an iPhone then keeps a page that nobody can close.
 */
function AsksRow({ value, disabled, onPress }: { value: string; disabled: boolean; onPress: () => void }) {
  const sheet = useSheetStyles();
  const { fontScale } = useWindowDimensions();
  return (
    <TouchableOpacity style={styles.asksRow} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`What it asks, ${value}`} testID="content-attach-asks">
      <Text style={sheet.strong}>What it asks</Text>
      <View style={[styles.asksValue, { flexBasis: 120 * fontScale }]}>
        {/* 'a line' and '2 own' stay on one line. */}
        <Text style={[sheet.words, styles.hour]}>{value.replace(/(\ba|\d) (?=line|own)/gi, '$1\u00a0')}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.graphite} />
      </View>
    </TouchableOpacity>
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
function DayField({ value, onPick, onOpened }: { value: string; onPick: (iso: string) => void; onOpened: (calendar: HostInstance | null) => void }) {
  const sheet = useSheetStyles();
  const pickerLook = usePickerLook();
  const [open, setOpen] = useState(false);
  const tapped = useRef(false);
  const calendar = useRef<View>(null);
  const inline = Platform.OS === 'ios';
  const today = useToday();
  const picked = value ? new Date(value) : null;
  const marked = picked && picked >= today ? picked : null;
  const shown = open || (inline && Boolean(marked));
  const unnamed = inline && open && !marked;
  useLayoutEffect(() => {
    if (!unnamed) return;
    const day = nineOn(today).toISOString();
    onPick(day);
    AccessibilityInfo.announceForAccessibility(dayName(day, 'numeric'));
  }, [unnamed, today, onPick]);
  // The same function on every draw: Android's open window marks its first day again when it is given a new one.
  const onChange = useCallback((event: DateTimePickerEvent, day?: Date) => {
    if (!inline) setOpen(false); // Android's window has closed itself
    if (event.type !== 'dismissed' && day && day >= today) onPick(nineOn(day).toISOString());
  }, [inline, today, onPick]);
  const words = <Text style={sheet.words}>{value ? dayName(value, 'numeric') : 'Pick a day'}</Text>;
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
          accessibilityLabel={value ? dayName(value, 'numeric') : 'Pick a day'}
          testID="content-attach-day"
        >
          {words}
        </TouchableOpacity>
      )}
      {shown ? (
        <View
          ref={calendar}
          onLayout={(e) => {
            // The iPhone's calendar gets its height a moment after it comes.
            if (!tapped.current || e.nativeEvent.layout.height < 100) return;
            tapped.current = false;
            onOpened(calendar.current);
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
  timePills: { marginRight: -8 }, // 390 wide: Right away, On a day and On a date need 4 more than the card has, and stand on one line
  textTimes: { gap: 16, marginTop: -8 }, // the pills stand as near to their label as the kinds do
  // The link is 44 high and its words 22: what is over goes into the room around the row, and the box stays near its label.
  messageLabel: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginTop: -OVER_LABEL, marginBottom: -8 },
  link: { fontFamily: typography.micro.fontFamily, fontWeight: '600' },
  day: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  minutes: { marginTop: 4 },
  hourRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  hour: { flex: 1, textAlign: 'right' },
  asksRow: { minHeight: 52, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, paddingVertical: 8 },
  asksValue: { flexGrow: 1, flexShrink: 0, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  quiet: { paddingBottom: 14 },
  window: { position: 'absolute' }, // Android draws its own window: nothing on the page moves
  end: { gap: 12 },
  saving: { opacity: 0.6 },
});
