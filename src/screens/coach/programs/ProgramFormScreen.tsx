/**
 * S-MWB — create a program, or edit its name / goal / length. Edits send the
 * program version the coach saw (`expected_version`) so a change made on
 * another device is never silently overwritten.
 *
 * Request keys (B-328-2): a key belongs to one exact request body. When the
 * outcome is unknown (no response, a timeout, a server error) the key and the
 * body are kept and the fields lock, so the next press resends the same
 * request and can never create a second program. Only a definite refusal (a
 * 4xx the server answered) releases the key for a new attempt.
 *
 * Reload after a conflict (B-328-4): when the server copy changes, untouched
 * fields take the new server values; a field the coach changed that the
 * server also changed is flagged and must be resolved (keep mine / use latest)
 * before saving, so a stale full body is never paired with a fresh version.
 *
 * COACH-PROGRAMS-2-C-M: K3 Style C (planning/MOCKUP3/K3/style-c, C_new): the green top repeats the name and the length as
 * they are typed, the two numbers share one card, and the button stands in the foot with the answer to its press over it.
 * `ProgramTop` and `ProgramPlain` are the program's own page's as well (ProgramEditorScreen).
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type TextProps,
} from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "../../../theme/ThemeProvider";
import { programsApi, PROGRAM_MAX_WEEKS } from "../../../api/programsApi";
import {
  programKeys,
  useInvalidatePrograms,
  useProgram,
} from "../../../hooks/usePrograms";
import {
  describeProgramFailure,
  isOutcomeUnknown,
  ProgramFailure,
} from "../../../utils/programErrors";
import { generateIdempotencyKey } from "../../../utils/idempotency";
import {
  colors as palette,
  gold,
  layout,
  radius,
  schemeCardOutline,
  spacing,
  typography,
  voiceFaces,
} from "../../../theme/tokens";
import {
  CardsLoading,
  Chip,
  FailureBox,
  FailureCard,
  PageFoot,
  SmallButton,
  WeekRing,
  weeksByDays,
} from "./ProgramUi";
import type { ProgramsScreenProps } from "./types";
import { mast, useCoachItalic } from "../../client/workouts/workoutStyleC";
import { Masthead } from "../meals/mealUi";
import { useReducedMotion } from "../../../hooks/useReducedMotion";
import { AndroidKeyboardSpace } from "../../../ui/layout/KeyboardAvoidingView";

const GOAL_SUGGESTIONS = [
  "Intro",
  "Fat loss",
  "Strength",
  "Hypertrophy",
  "Mobility",
  "Conditioning",
];

/** C_week and C_new: the ring is 54 pt, 16 pt from the words. */
const RING = 54;
/** With less room than this at normal text a long word of a name would break beside the ring: the ring stands over it. */
const NAME_ROOM = 150;
const NAME_GROWS = 1.6;
const SILENT = { importantForAccessibility: "no-hide-descendants", accessibilityElementsHidden: true } as const;

/**
 * The green top of a program's own pages, under the phone's bar in the same green: the ring for the weeks and, beside it,
 * what the page says. Without words it is the plain top of a page that loads or failed. `silent`: a screen reader goes
 * past it. `under`: what stands under both, as wide as the page (the week of a program).
 */
export function ProgramTop({
  weeks = null,
  silent = false,
  square = false,
  under,
  children,
}: {
  weeks?: number | null;
  silent?: boolean;
  /** Roman's strip stands right under it (ROMAN-WEEK). */
  square?: boolean;
  under?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const over = (width - 2 * layout.gutter - RING - spacing.lg) / Math.min(fontScale, NAME_GROWS) < NAME_ROOM;
  return (
    <View {...(silent ? SILENT : null)} testID="program-top">
      {/* A pull shows green above the top, never the page. */}
      <View {...SILENT} style={styles.pull} pointerEvents="none" testID="program-pull" />
      <Masthead
        underBar
        square={square}
        title={
          children ? (
            <View style={[styles.top, over && styles.topOver]}>
              <WeekRing weeks={weeks} onDark size={RING} />
              <View style={over ? null : styles.topWords}>{children}</View>
            </View>
          ) : null
        }
      >
        {under}
      </Masthead>
    </View>
  );
}

/** The program's name in the green top, and a small line under it. */
export const TopName = (props: TextProps) => (
  <Text maxFontSizeMultiplier={NAME_GROWS} {...props} style={styles.topName} />
);
export const TopLine = (props: TextProps) => <Text {...props} style={styles.topLine} />;

/** A program's own page while it loads or when it did not: the plain green top, then the cards or the failure. */
export function ProgramPlain({ children }: { children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return (
    <ScrollView style={[styles.screen, { backgroundColor: sc.bgPrimary }]} contentContainerStyle={styles.body}>
      <ProgramTop />
      {children}
    </ScrollView>
  );
}

export default function ProgramFormScreen({
  route,
  navigation,
}: ProgramsScreenProps<"ProgramForm">) {
  const programId = route.params?.programId;
  useEffect(() => {
    navigation.setOptions({ title: programId ? "Edit program" : "New program" });
  }, [navigation, programId]);
  return programId ? (
    <EditLoader programId={programId} navigation={navigation} />
  ) : (
    <ProgramForm navigation={navigation} />
  );
}

function EditLoader({
  programId,
  navigation,
}: {
  programId: string;
  navigation: ProgramsScreenProps<"ProgramForm">["navigation"];
}) {
  const program = useProgram(programId);
  if (program.isLoading)
    return (
      <ProgramPlain>
        <CardsLoading label="Loading program" />
      </ProgramPlain>
    );
  if (program.error || !program.data) {
    return (
      <ProgramPlain>
        <FailureCard
          failure={describeProgramFailure(program.error, "load this program")}
          onRetry={() => program.refetch()}
          retrying={program.isRefetching}
        />
      </ProgramPlain>
    );
  }
  return (
    <ProgramForm
      navigation={navigation}
      existing={{
        id: program.data.id,
        version: program.data.version,
        name: program.data.name,
        description: program.data.description ?? "",
        goal: program.data.goal_tag ?? "",
        weeks: program.data.weeks,
        daysPerWeek: program.data.days_per_week,
      }}
    />
  );
}

interface Existing {
  id: string;
  version: number;
  name: string;
  description: string;
  goal: string;
  weeks: number;
  daysPerWeek: number;
}

function ProgramForm({
  navigation,
  existing,
}: {
  navigation: ProgramsScreenProps<"ProgramForm">["navigation"];
  existing?: Existing;
}) {
  const { colors, semanticColors: sc } = useTheme();
  const { height } = useWindowDimensions();
  const italic = useCoachItalic();
  const reduced = useReducedMotion();
  const typing = useTyping();
  const page = useRef<ScrollView>(null);
  const footHeight = useRef(0);
  const room = useRef(height - 200); // the page's own height; until it is laid out, the window less its bars
  const qc = useQueryClient();
  const invalidate = useInvalidatePrograms();
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [goal, setGoal] = useState(existing?.goal ?? "");
  const [weeks, setWeeks] = useState(String(existing?.weeks ?? 4));
  const [daysPerWeek, setDaysPerWeek] = useState(
    String(existing?.daysPerWeek ?? 3),
  );
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<ProgramFailure | null>(null);
  const keyRef = useRef(generateIdempotencyKey());
  // The exact body sent under keyRef while its outcome is unknown.
  const [pending, setPending] = useState<FormValues | null>(null);
  const pendingVersionRef = useRef<number | null>(null);
  const [conflicts, setConflicts] = useState<FieldConflict[]>([]);
  const baseRef = useRef<FormValues | null>(
    existing ? valuesOf(existing) : null,
  );

  const current: FormValues = { name, description, goal, weeks, daysPerWeek };
  const setters: Record<FieldKey, (v: string) => void> = {
    name: setName,
    description: setDescription,
    goal: setGoal,
    weeks: setWeeks,
    daysPerWeek: setDaysPerWeek,
  };
  const currentRef = useRef(current);
  currentRef.current = current;

  // Rebase on a new server snapshot (version bump after a conflict reload).
  const serverVersion = existing?.version;
  const lockedForRebase = pending !== null;
  useEffect(() => {
    // While an attempt is unresolved the sent body stays frozen; rebase after.
    if (lockedForRebase || !existing || !baseRef.current) return;
    const next = valuesOf(existing);
    const base = baseRef.current;
    if (FIELD_KEYS.every((k) => base[k] === next[k])) return;
    const mine = currentRef.current;
    const found: FieldConflict[] = [];
    FIELD_KEYS.forEach((k) => {
      if (base[k] === next[k]) return; // the server did not change it
      if (mine[k] === base[k])
        setters[k](next[k]); // untouched: take theirs
      else if (mine[k] !== next[k]) found.push({ field: k, theirs: next[k] });
    });
    baseRef.current = next;
    setConflicts(found);
    // The choice says what happened and the button waits for it: the old answer and its Try again make room for it.
    if (found.length > 0) setFailure(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverVersion, lockedForRebase]);

  const resolveConflict = (field: FieldKey, choice: "mine" | "theirs") => {
    const c = conflicts.find((x) => x.field === field);
    if (!c) return;
    if (choice === "theirs") setters[field](c.theirs);
    setConflicts((prev) => prev.filter((x) => x.field !== field));
  };

  // The choices stand at the top of the page and the button waits for them: the page goes there when they come.
  const choosing = conflicts.length > 0;
  useEffect(() => {
    if (choosing) page.current?.scrollTo({ y: 0, animated: !reduced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choosing]);

  const weeksNum = Number(weeks);
  const daysNum = Number(daysPerWeek);
  const nameError =
    name.trim() === ""
      ? "Give the program a name."
      : name.trim().length > 120
        ? "Keep the name under 120 characters."
        : null;
  const weeksError =
    !Number.isInteger(weeksNum) || weeksNum < 1 || weeksNum > PROGRAM_MAX_WEEKS
      ? `Weeks must be a whole number from 1 to ${PROGRAM_MAX_WEEKS}.`
      : null;
  const daysError =
    !Number.isInteger(daysNum) || daysNum < 1 || daysNum > 7
      ? "Training days per week must be 1 to 7."
      : null;
  const invalid = !!(nameError || weeksError || daysError);
  const locked = pending !== null;
  const submitLabel = saving ? "Saving" : existing ? "Save details" : "Create program";
  const submitDisabled = (!locked && invalid) || saving || conflicts.length > 0;

  const submit = async () => {
    if (saving || conflicts.length > 0) return;
    if (!locked && invalid) return;
    setSaving(true);
    setFailure(null);
    // An unresolved attempt resends exactly what it sent before.
    const sent = pending ?? current;
    const sentVersion = pending
      ? (pendingVersionRef.current ?? existing?.version ?? 0)
      : (existing?.version ?? 0);
    try {
      const body = toBody(sent);
      if (existing) {
        const updated = await programsApi.update(
          existing.id,
          { ...body, expected_version: sentVersion },
          keyRef.current,
        );
        qc.setQueryData(programKeys.detail(existing.id), updated);
        await invalidate();
        navigation.goBack();
      } else {
        const created = await programsApi.create(body, keyRef.current);
        qc.setQueryData(programKeys.detail(created.id), created);
        await invalidate();
        navigation.replace("ProgramEditor", { programId: created.id });
      }
    } catch (err) {
      const f = describeProgramFailure(
        err,
        existing ? "save the program details" : "create the program",
      );
      setFailure(f);
      if (isOutcomeUnknown(err)) {
        // It may have saved. Keep the key and the body until a retry tells us.
        pendingVersionRef.current = sentVersion;
        setPending(sent);
      } else {
        setPending(null);
        keyRef.current = generateIdempotencyKey();
      }
      if (f.reload && existing) await invalidate();
    } finally {
      setSaving(false);
    }
  };

  const field = [styles.input, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }];

  // iPhone: the page lifts itself over the keyboard and the foot stays behind it, so while the coach types the button is
  // at the end of the page. The foot's place is kept: React Native works the lift out once, from where the page ends when
  // the keyboard is announced. Android: the foot rises with the keyboard, but an answer over the button would leave no
  // room for the box, so then it goes to the end of the page too.
  const atEnd = typing && (Platform.OS === "ios" || !!failure);
  const Answer = atEnd ? View : ScrollView;
  const foot = (
    <>
      {failure || locked ? (
        <Answer
          style={atEnd ? null : [styles.answer, { maxHeight: (room.current - UNDER_ANSWER) * (locked ? 1 : 0.8) }]}
          testID="program-form-answer"
        >
          {failure ? <FailureBox failure={failure} onRetry={submit} /> : null}
          {locked ? (
            <Text accessibilityLiveRegion="polite" style={styles.help}>
              The app could not confirm whether this saved, so your entries are
              kept exactly as sent. Retry to check; it cannot make a second copy.
            </Text>
          ) : null}
        </Answer>
      ) : null}
      {/* Item 12 (NP_A): PrimaryButton's look, from this page's colors. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={submitLabel}
        accessibilityState={{ disabled: submitDisabled }}
        disabled={submitDisabled}
        onPress={() => {
          Keyboard.dismiss();
          void submit();
        }}
        accessibilityHint={
          conflicts.length > 0
            ? "Choose which change to keep first"
            : !locked && invalid
              ? "Fix the highlighted fields first"
              : undefined
        }
        style={({ pressed }) => [
          styles.primary,
          { backgroundColor: colors.primary },
          (pressed || submitDisabled) && {
            opacity: submitDisabled ? 0.5 : 0.8,
          },
        ]}
      >
        <Text style={[styles.primaryLabel, { color: colors.textOnPrimary }]}>
          {submitLabel}
        </Text>
      </Pressable>
    </>
  );

  return (
    <View
      style={[styles.screen, { backgroundColor: sc.bgPrimary }]}
      onLayout={(e) => { room.current = e.nativeEvent.layout.height; }}
    >
      <AndroidKeyboardSpace>
        <ScrollView
          ref={page}
          style={styles.screen}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          testID="program-form"
        >
          {/* It only repeats the fields under it, so a screen reader goes past it. */}
          <ProgramTop silent weeks={weeksError ? null : weeksNum}>
            <>
              {name.trim() ? (
                <TopName numberOfLines={2}>{name.trim()}</TopName>
              ) : null}
              {weeksError || daysError ? null : (
                <TopLine>{weeksByDays(weeksNum, daysNum)}</TopLine>
              )}
            </>
          </ProgramTop>
          {conflicts.map((c) => (
            <View
              key={c.field}
              accessibilityRole="alert"
              style={[styles.conflict, { backgroundColor: sc.bgSurface }]}
            >
              <Text style={[styles.conflictText, { color: sc.textPrimary }]}>
                {`${FIELD_LABELS[c.field]} also changed on another device to "${c.theirs || "(empty)"}". Choose which to keep before saving.`}
              </Text>
              <View style={styles.suggestions}>
                <SmallButton
                  label="Keep mine"
                  onPress={() => resolveConflict(c.field, "mine")}
                  accessibilityHint={`Keeps your ${FIELD_LABELS[c.field].toLowerCase()}`}
                />
                <SmallButton
                  label="Use latest"
                  onPress={() => resolveConflict(c.field, "theirs")}
                  accessibilityHint={`Uses the ${FIELD_LABELS[c.field].toLowerCase()} from the other device`}
                />
              </View>
            </View>
          ))}
          <Field label="Name" error={nameError && name !== "" ? nameError : null}>
            <TextInput
              value={name}
              onChangeText={setName}
              editable={!locked}
              placeholder="For example: Men's intro, 4 weeks"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Program name"
              maxLength={120}
              style={field}
            />
          </Field>
          <Field label="Goal tag (optional)">
            <TextInput
              value={goal}
              onChangeText={setGoal}
              editable={!locked}
              placeholder="Intro, Strength, Fat loss"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Goal tag"
              maxLength={40}
              style={field}
            />
            <View style={styles.suggestions}>
              {/* Item 3 (NP_A): goal chips; the goal typed is the one filled. */}
              {GOAL_SUGGESTIONS.map((g) => (
                <Chip
                  key={g}
                  label={g}
                  selected={goal.trim() === g}
                  onPress={() => {
                    if (!locked) setGoal(g);
                  }}
                  accessibilityHint={`Sets the goal tag to ${g}`}
                />
              ))}
            </View>
          </Field>
          <View>
            <View style={[styles.numbers, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
              <NumberRow
                label="Weeks"
                error={weeksError}
                value={weeks}
                onChangeText={(v) => setWeeks(v.replace(/[^0-9]/g, ""))}
                editable={!locked}
                accessibilityLabel={`Number of weeks, 1 to ${PROGRAM_MAX_WEEKS}`}
                maxLength={2}
              />
              <View style={[styles.rule, { backgroundColor: sc.border }]} />
              <NumberRow
                label="Days a week"
                error={daysError}
                value={daysPerWeek}
                onChangeText={(v) => setDaysPerWeek(v.replace(/[^0-9]/g, ""))}
                editable={!locked}
                accessibilityLabel="Training days per week, 1 to 7"
                maxLength={1}
              />
            </View>
            <Text style={[styles.help, styles.helpUnder]}>
              Every week has 7 days. Put workouts on the days clients should train.
              Day 1 is the start date you choose when you give this program to a
              client.
            </Text>
          </View>
          <Field label="Description (optional)">
            <TextInput
              value={description}
              onChangeText={setDescription}
              editable={!locked}
              multiline
              maxLength={2000}
              accessibilityLabel="Program description"
              style={[...field, styles.multiline, italic]}
            />
          </Field>
          {atEnd ? <View style={styles.footAtEnd}>{foot}</View> : null}
        </ScrollView>
        {atEnd ? (
          Platform.OS === "ios" && <View style={{ height: footHeight.current }} />
        ) : (
          <View onLayout={(e) => { footHeight.current = e.nativeEvent.layout.height; }}>
            <PageFoot>{foot}</PageFoot>
          </View>
        )}
      </AndroidKeyboardSpace>
    </View>
  );
}

/**
 * The answer over the button takes at most the room the button leaves, then it scrolls in itself: the button never leaves
 * the page. While the fields can still be changed a part of the page stays for them.
 */
const UNDER_ANSWER = layout.footerTopGap + layout.footerItemGap + layout.buttonHeight + layout.gutter + spacing.lg;

/** From when the keyboard is announced until it goes. */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const at = Platform.OS === "ios" ? "Will" : "Did";
    const shown = Keyboard.addListener(`keyboard${at}Show`, () => setTyping(true));
    const hidden = Keyboard.addListener(`keyboard${at}Hide`, () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return typing;
}

type FieldKey = "name" | "description" | "goal" | "weeks" | "daysPerWeek";
type FormValues = Record<FieldKey, string>;
interface FieldConflict {
  field: FieldKey;
  theirs: string;
}
const FIELD_KEYS: FieldKey[] = [
  "name",
  "description",
  "goal",
  "weeks",
  "daysPerWeek",
];
const FIELD_LABELS: Record<FieldKey, string> = {
  name: "Name",
  description: "Description",
  goal: "Goal tag",
  weeks: "Weeks",
  daysPerWeek: "Training days per week",
};

function valuesOf(e: Existing): FormValues {
  return {
    name: e.name,
    description: e.description,
    goal: e.goal,
    weeks: String(e.weeks),
    daysPerWeek: String(e.daysPerWeek),
  };
}

function toBody(v: FormValues) {
  return {
    name: v.name.trim(),
    description: v.description.trim() === "" ? null : v.description.trim(),
    goal_tag: v.goal.trim() === "" ? null : v.goal.trim(),
    weeks: Number(v.weeks),
    days_per_week: Number(v.daysPerWeek),
  };
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
      {children}
      <FieldError text={error} />
    </View>
  );
}

/** One line of the card with the two numbers (C_new): the label, then its field; what is wrong with it stands under it. */
function NumberRow({ label, error, ...input }: { label: string; error: string | null } & TextInputProps) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.numberRow}>
      <View style={styles.numberLine}>
        <Text style={[styles.label, styles.numberLabel, { color: sc.textPrimary }]}>{label}</Text>
        <TextInput
          {...input}
          keyboardType="number-pad"
          style={[styles.number, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgPrimary }]}
        />
      </View>
      <FieldError text={error} />
    </View>
  );
}

function FieldError({ text }: { text?: string | null }) {
  const { colors } = useTheme();
  if (!text) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={[styles.error, { color: colors.error }]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: layout.gutter, paddingBottom: layout.gutter, gap: spacing.lg },
  pull: {
    position: "absolute",
    left: -layout.gutter,
    right: -layout.gutter,
    top: -1000,
    height: 1000,
    backgroundColor: mast.ground,
  },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  topOver: { flexDirection: "column", alignItems: "flex-start", gap: spacing.sm },
  topWords: { flex: 1 },
  topName: { ...typography.h2, fontSize: 28, lineHeight: 35, color: mast.ink },
  topLine: { ...typography.bodySmall, lineHeight: 20, color: mast.muted },
  field: { gap: spacing.sm },
  // Item 8 (NP_A): Inter on every label, field and line of help.
  label: { fontSize: 14, fontFamily: voiceFaces.semibold },
  input: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    minHeight: 50,
    fontSize: 16,
    fontFamily: voiceFaces.regular,
  },
  // The coach's own words, as the program's page shows them: the serif until its italic has loaded (useCoachItalic).
  multiline: {
    minHeight: 96,
    paddingVertical: spacing.md,
    textAlignVertical: "top",
    fontSize: 20,
    fontFamily: typography.h2.fontFamily,
  },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  numbers: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, paddingHorizontal: spacing.lg },
  numberRow: { paddingVertical: 6 },
  numberLine: { minHeight: layout.touchMin, flexDirection: "row", alignItems: "center", gap: spacing.md },
  numberLabel: { flex: 1 },
  number: {
    width: 72,
    minHeight: layout.touchMin,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: spacing.xs,
    paddingVertical: 0,
    textAlign: "center",
    fontSize: 16,
    fontFamily: voiceFaces.regular,
  },
  rule: { height: StyleSheet.hairlineWidth },
  help: { fontSize: 13, lineHeight: 19, fontFamily: voiceFaces.regular, color: palette.graphite },
  helpUnder: { marginTop: spacing.sm },
  error: { fontSize: 13, lineHeight: 19, fontFamily: voiceFaces.regular, paddingBottom: spacing.xs },
  conflict: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    ...schemeCardOutline,
    borderLeftWidth: 3,
    borderLeftColor: gold[500],
    padding: spacing.lg,
    gap: spacing.md,
  },
  conflictText: { fontSize: 15, lineHeight: 22, fontFamily: voiceFaces.regular },
  footAtEnd: { gap: layout.footerItemGap },
  answer: { flexGrow: 0, flexShrink: 0 },
  primary: {
    alignSelf: "stretch",
    minHeight: layout.buttonHeight,
    borderRadius: radius.button,
    paddingHorizontal: layout.gutter,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryLabel: { fontFamily: voiceFaces.medium, fontSize: 16, lineHeight: 22 },
});
