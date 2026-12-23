/**
 * S-MWB — one program: header facts (all from the API), the week-by-day grid,
 * and every action a coach needs (assign, add to package, edit details,
 * duplicate, history, promote to regime, archive / restore). A filled day
 * opens the existing workout builder (autosave when EXPO_PUBLIC_FF_MWB_AUTOSAVE
 * is on); an empty day can start blank, reuse a saved workout or copy a day.
 *
 * COACH-PROGRAMS-2-C-M: K3 Style C (planning/MOCKUP3/K3/style-c, C_week and C_long): the green top with the ring and the
 * serif name, every week as a white card of day rows with the open day's buttons right under its row, and Assign to
 * clients pinned at the foot. Look only: every read, request, guard and word is as before.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "../../../theme/ThemeProvider";
import {
  DAY_LABELS,
  indexDays,
  programsApi,
  ProgramDay,
  ProgramDetail,
} from "../../../api/programsApi";
import {
  programKeys,
  useInvalidatePrograms,
  useProgram,
} from "../../../hooks/usePrograms";
import {
  describeProgramFailure,
  ProgramFailure,
} from "../../../utils/programErrors";
import { generateIdempotencyKey } from "../../../utils/idempotency";
import { featureFlags } from "../../../config/featureFlags";
import {
  CardsLoading,
  FailureBox,
  FailureCard,
  OutlineButton,
  PageFoot,
  SmallButton,
  plural,
  weeksByDays,
} from "./ProgramUi";
import { ProgramPlain, ProgramTop, TopLine, TopName } from "./ProgramFormScreen";
import type { ProgramsScreenProps } from "./types";
import { PrimaryButton } from "../../../ui/buttons/PrimaryButton";
import { colors as palette, gold, layout, radius, spacing, typography } from "../../../theme/tokens";
import { sectionHead, useCoachItalic } from "../../client/workouts/workoutStyleC";
import { placeOnPage } from "../../../ui/layout/keepInView";
import { useReducedMotion } from "../../../hooks/useReducedMotion";
import { useAiEntryStatus } from "../../../components/coach/ai-entry/useAiEntryStatus";
import WeekAiSheet, {
  WEEK_AI_TITLES,
  type WeekAiAction,
} from "../../../components/coach/ai-entry/WeekAiSheet";
import { fireAiHaptic } from "../../../components/coach/ai-builder/useAiBuilder";

interface Slot {
  week: number;
  day: number;
}

export default function ProgramEditorScreen({
  route,
  navigation,
}: ProgramsScreenProps<"ProgramEditor">) {
  const { programId } = route.params;
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stacked = (width - ROW_AROUND) / fontScale < NAME_ROOM;
  const italic = useCoachItalic();
  const qc = useQueryClient();
  const invalidate = useInvalidatePrograms();
  const program = useProgram(programId);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** `slot`: the day whose own button failed; its answer stands in that day, every other one over the page's buttons. */
  const [failure, setFailure] = useState<{
    f: ProgramFailure;
    retry?: () => void;
    slot?: Slot;
  } | null>(null);
  const keyRef = useRef<string | null>(null);
  const page = useRef<ScrollView>(null);
  const openDayRef = useRef<View>(null);
  const answerRef = useRef<View>(null);
  const seen = useRef({ y: 0, height: 0 }); // what the page shows of itself now
  const reduced = useReducedMotion();
  /**
   * The open day stays in sight with its row: opened low on the page, or moved up because the day over it closed. An
   * answer in it comes first.
   */
  const showOpenDay = () => {
    const at = placeOnPage(page.current, answerRef.current ?? openDayRef.current);
    if (!at) return;
    const { y, height } = seen.current;
    const end = at.top + at.height + spacing.xl - height; // what is under it in the card: the day's own two edges
    const to = Math.min(Math.max(y, end), at.top - (answerRef.current ? 0 : ROW_IN_SIGHT * fontScale));
    if (to !== y) page.current?.scrollTo({ y: to, animated: !reduced });
  };

  // Coming back from the builder (or any sub-screen) shows fresh counts.
  useFocusEffect(
    useCallback(() => {
      void program.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [programId]),
  );

  const data = program.data;
  const dayMap = useMemo(() => indexDays(data?.days ?? []), [data?.days]);
  // AIB-6: week-level Ask AI (hidden only when the status route is absent).
  const aiEntry = useAiEntryStatus();
  const [weekAi, setWeekAi] = useState<{ action: WeekAiAction; week: number } | null>(null);
  const [aiNotice, setAiNotice] = useState<{ week: number; text: string } | null>(null);
  const openWeekAi = (week: number) => {
    fireAiHaptic("light");
    const pick = (action: WeekAiAction) => () => {
      setAiNotice(null);
      setWeekAi({ action, week });
    };
    Alert.alert(`Week ${week + 1}`, "Ask AI suggests changes for each workout day. Nothing changes until you apply.", [
      { text: WEEK_AI_TITLES.progress, onPress: pick("progress") },
      { text: WEEK_AI_TITLES.deload, onPress: pick("deload") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const run = useCallback(
    async (
      label: string,
      action: string,
      fn: (key: string) => Promise<ProgramDetail | void>,
      slot?: Slot,
    ) => {
      if (busy) return;
      setBusy(label);
      setFailure(null);
      keyRef.current = keyRef.current ?? generateIdempotencyKey();
      try {
        const next = await fn(keyRef.current);
        if (next) qc.setQueryData(programKeys.detail(programId), next);
        keyRef.current = null;
        await invalidate();
        return next;
      } catch (err) {
        const f = describeProgramFailure(err, action);
        // Known (non-retryable-as-is) failures get a fresh key next time; an
        // unknown failure keeps it so Retry cannot apply the action twice.
        if (!f.reference) keyRef.current = null;
        setFailure({
          f,
          retry: f.reference ? () => void run(label, action, fn, slot) : undefined,
          slot,
        });
        if (slot) setSelected(slot); // closed meanwhile: the answer is in the day, so the day opens again
        if (f.reload) await invalidate();
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [busy, invalidate, programId, qc],
  );

  const openDay = useCallback(
    (d: ProgramDay) => navigation.navigate("CoachWorkoutBuilder", { planId: d.plan_id }),
    [navigation],
  );
  /** A press opens the day and a second one closes it; the spoken "Select" only opens (`keep`). */
  const pick = useCallback((week: number, day: number, keep = false) => {
    setSelected((now) => (!keep && now?.week === week && now.day === day ? null : { week, day }));
  }, []);

  if (program.isLoading)
    return (
      <ProgramPlain>
        <CardsLoading label="Loading program" />
      </ProgramPlain>
    );
  if (program.error || !data) {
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

  const archived = data.archived_at !== null;
  const editable = data.can_edit && !archived;
  const planned = data.weeks * data.days_per_week;
  const selectedDay = selected
    ? (dayMap.get(`${selected.week}:${selected.day}`) ?? null)
    : null;

  const startBlank = async (slot: Slot) => {
    const next = await run(
      "blank",
      "add a workout to this day",
      (key) =>
        programsApi.setDay(
          programId,
          slot.week,
          slot.day,
          {
            source: "blank",
            name: `Week ${slot.week + 1} ${DAY_LABELS[slot.day]}`,
          },
          key,
        ),
      slot,
    );
    const created = next
      ? indexDays(next.days).get(`${slot.week}:${slot.day}`)
      : undefined;
    if (created) openDay(created);
  };

  const clearDay = (slot: Slot, d: ProgramDay) => {
    Alert.alert(
      `Clear ${d.name}?`,
      "The workout is removed from this program. Clients already assigned keep their own copy.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Clear day",
          style: "destructive",
          onPress: () => {
            void run(
              "clear",
              "clear this day",
              async (key) => {
                const next = await programsApi.clearDay(programId, slot.week, slot.day, key);
                setSelected(null); // only once it is cleared: a failure stands in the open day
                return next;
              },
              slot,
            );
          },
        },
      ],
    );
  };

  const duplicate = async () => {
    const copy = await run("duplicate", "duplicate the program", (key) =>
      programsApi.duplicate(programId, undefined, key),
    );
    if (copy) navigation.push("ProgramEditor", { programId: copy.id });
  };

  const archiveOrRestore = () => {
    if (archived) {
      void run("restore", "restore the program", (key) =>
        programsApi.restore(programId, key),
      );
      return;
    }
    Alert.alert(
      `Archive ${data.name}?`,
      "It leaves the active library and cannot be assigned. Clients already on it keep their workouts. You can restore it from Archived.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: () =>
            void run("archive", "archive the program", (key) =>
              programsApi.archive(programId, key),
            ),
        },
      ],
    );
  };

  const promote = () => {
    Alert.alert(
      "Promote to a named regime?",
      "Named regimes appear in the regime list for your packages. The program itself does not change.",
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Promote",
          onPress: () =>
            void run("promote", "promote the program", async () => {
              try {
                await programsApi.promoteToRegime(programId, data.name);
              } catch (err) {
                const status = (err as { response?: { status?: number } })
                  .response?.status;
                if (status === 404) {
                  setFailure({
                    f: {
                      code: "named_regimes_unavailable",
                      status,
                      message:
                        "Named regimes are not switched on for your account yet, so this program stays a regular program. Contact support to enable regimes.",
                      reference: null,
                      support: true,
                      reload: false,
                    },
                  });
                  return;
                }
                throw err;
              }
            }),
        },
      ],
    );
  };

  // The open day (C_week): its buttons right under the row that was pressed, on the sand.
  const panel = selected ? (
    <View
      ref={openDayRef}
      onLayout={showOpenDay}
      style={[styles.panel, { backgroundColor: sc.bgPrimary }]}
      accessibilityLabel={`Week ${selected.week + 1}, ${DAY_LABELS[selected.day]}`}
    >
      <Text style={styles.panelTitle}>
        Week {selected.week + 1}, {DAY_LABELS[selected.day]}
      </Text>
      {selectedDay ? (
        <>
          {data.can_edit ? (
            <OutlineButton wrap label="Open in workout builder" onPress={() => openDay(selectedDay)} />
          ) : null}
          {editable ? (
            <View style={styles.actions}>
              <SmallButton
                wrap
                tone="danger"
                icon="trash"
                label={busy === "clear" ? "Clearing" : "Clear day"}
                disabled={!!busy}
                onPress={() => clearDay(selected, selectedDay)}
              />
            </View>
          ) : null}
        </>
      ) : editable ? (
        <>
          <OutlineButton
            wrap
            label={busy === "blank" ? "Adding" : "New workout"}
            disabled={!!busy}
            onPress={() => void startBlank(selected)}
          />
          <View style={styles.actions}>
            <SmallButton
              wrap
              icon="bookmark"
              label="Use a saved workout"
              onPress={() =>
                navigation.navigate("ProgramDayPicker", {
                  programId,
                  week: selected.week,
                  day: selected.day,
                  mode: "saved",
                })
              }
            />
            <SmallButton
              wrap
              icon="duplicate"
              label="Copy another day"
              disabled={data.filled_days === 0}
              onPress={() =>
                navigation.navigate("ProgramDayPicker", {
                  programId,
                  week: selected.week,
                  day: selected.day,
                  mode: "copy",
                })
              }
            />
          </View>
        </>
      ) : (
        <Text style={styles.small}>Rest day.</Text>
      )}
      {failure?.slot?.week === selected.week && failure.slot.day === selected.day ? (
        <View ref={answerRef}>
          <FailureBox failure={failure.f} onRetry={failure.retry} />
        </View>
      ) : null}
    </View>
  ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: sc.bgPrimary }]}>
      <ScrollView
        ref={page}
        style={styles.screen}
        contentContainerStyle={styles.body}
        onLayout={(e) => { seen.current.height = e.nativeEvent.layout.height; }}
        onScroll={(e) => { seen.current.y = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        testID="program-page"
      >
        <ProgramTop weeks={data.weeks}>
          <TopName accessibilityRole="header">{data.name}</TopName>
          <TopLine>
            {[
              data.goal_tag,
              weeksByDays(data.weeks, data.days_per_week),
              data.is_regime ? "Named regime" : null,
            ]
              .filter(Boolean)
              .join(DOT)}
          </TopLine>
          <TopLine>
            {[
              // The other days of a week are rest days; with more workouts than planned there is no "of".
              `${data.filled_days > planned ? data.filled_days : `${data.filled_days} of ${planned}`} days filled`,
              `${plural(data.assigned_count, "client", "clients")} assigned`,
              `in ${plural(data.package_count, "package", "packages")}`,
            ].join(DOT)}
          </TopLine>
        </ProgramTop>
        {data.description ? (
          <Text style={[styles.description, italic, { color: sc.textPrimary }]}>
            {data.description}
          </Text>
        ) : null}

        {archived ? (
          <Notice text="Archived. Restore it to edit, assign or add it to a package." />
        ) : !data.can_edit ? (
          <Notice text="Shared by another coach on your team. Duplicate it to make your own editable copy; you can still assign it." />
        ) : null}
        {data.can_edit && !featureFlags.mwbAutosave ? (
          <Notice text="Workouts save when you tap Save in the builder." />
        ) : null}

        {failure && !failure.slot ? (
          <FailureBox failure={failure.f} onRetry={failure.retry} />
        ) : null}

        <View style={[styles.actions, styles.pageActions]}>
          <SmallButton
            wrap
            icon="pricetag"
            label="Add to package"
            disabled={archived || data.filled_days === 0}
            onPress={() => navigation.navigate("ProgramPackages", { programId })}
            accessibilityHint="Every client who gets the package receives this program"
          />
          {editable ? (
            <SmallButton
              wrap
              icon="create"
              label="Edit details"
              onPress={() => navigation.navigate("ProgramForm", { programId })}
            />
          ) : null}
          <SmallButton
            wrap
            icon="copy"
            label={busy === "duplicate" ? "Duplicating" : "Duplicate"}
            onPress={duplicate}
            disabled={!!busy}
          />
          <SmallButton
            wrap
            icon="time"
            label="History and clients"
            onPress={() => navigation.navigate("ProgramHistory", { programId })}
          />
          {editable && !data.is_regime ? (
            <SmallButton
              wrap
              icon="ribbon"
              label="Promote to regime"
              onPress={promote}
              disabled={!!busy}
            />
          ) : null}
          {data.can_edit ? (
            <SmallButton
              wrap
              icon={archived ? "refresh" : "archive"}
              tone={archived ? "neutral" : "danger"}
              label={archived ? "Restore" : "Archive"}
              onPress={archiveOrRestore}
              disabled={!!busy}
            />
          ) : null}
        </View>

        {data.packages.length > 0 ? (
          <>
            <Text accessibilityRole="header" style={sectionHead(sc)}>In packages</Text>
            {data.packages.map((p) => (
              <Text key={p.content_id} style={[typography.body, { color: sc.textPrimary }]}>
                {p.package_name}
              </Text>
            ))}
          </>
        ) : null}

        <Text accessibilityRole="header" style={[sectionHead(sc), styles.scheduleHead]}>Schedule</Text>
        <Text style={styles.small}>
          Day 1 of week 1 lands on the start date. Tap a day to open, fill or
          clear it.
        </Text>
        {Array.from({ length: data.weeks }, (_, week) => (
          <View key={week} style={[styles.week, week > 0 && styles.nextWeek]}>
            <View style={styles.weekHead}>
              <Text accessibilityRole="header" style={[typography.h2, { color: sc.textPrimary }]}>
                Week {week + 1}
              </Text>
              {editable && aiEntry.visible && data.days.some((d) => d.week_index === week) ? (
                <SmallButton
                  wrap
                  icon="sparkles-outline"
                  label="Ask AI"
                  onPress={() => openWeekAi(week)}
                  accessibilityHint={`Progress week ${week + 1} or make it a deload week`}
                />
              ) : null}
            </View>
            {aiNotice?.week === week ? (
              <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: sc.textPrimary }]}>
                {aiNotice.text}
              </Text>
            ) : null}
            <View style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
              {DAY_LABELS.map((_label, day) => {
                const open = selected?.week === week && selected.day === day;
                return (
                  <DayRow
                    key={day}
                    week={week}
                    day={day}
                    workout={dayMap.get(`${week}:${day}`)}
                    open={open}
                    canEdit={data.can_edit}
                    canFill={editable}
                    stacked={stacked}
                    onPick={pick}
                    onOpenBuilder={openDay}
                    panel={open ? panel : null}
                  />
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <PageFoot>
        <PrimaryButton
          label="Assign to clients"
          disabled={archived || data.filled_days === 0}
          onPress={() => navigation.navigate("ProgramAssign", { programId })}
          accessibilityHint={
            data.filled_days === 0
              ? "Add a workout day first"
              : "Pick clients and a start date"
          }
        />
      </PageFoot>
      {weekAi ? (
        <WeekAiSheet
          action={weekAi.action}
          week={weekAi.week}
          days={data.days.filter((d) => d.week_index === weekAi.week)}
          status={aiEntry.status}
          onClose={() => setWeekAi(null)}
          onApplied={(changes, days) => {
            setAiNotice({
              week: weekAi.week,
              text: `Applied ${plural(changes, "change", "changes")} across ${plural(days, "day", "days")} in week ${weekAi.week + 1}. AI-suggested, coach-approved.`,
            });
            void program.refetch();
            void invalidate();
            // ROW-NOTE-M: a kept plan of that week is read again now, so the builder does not open on the old one.
            for (const d of data.days) {
              if (d.week_index === weekAi.week) void qc.invalidateQueries({ queryKey: ["workout-plans", d.plan_id], refetchType: "all" });
            }
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * One day of a week (C_week): a row that opens the day under itself. A program can hold 364 of them, so a row is drawn
 * again only when it opens, closes or changes.
 */
const DayRow = React.memo(function DayRow({
  week,
  day,
  workout,
  open,
  canEdit,
  canFill,
  stacked,
  onPick,
  onOpenBuilder,
  panel,
}: {
  week: number;
  day: number;
  workout: ProgramDay | undefined;
  open: boolean;
  canEdit: boolean;
  canFill: boolean;
  /** Large text on a narrow phone: the day and the sign stand over the name, so that no long word of it breaks. */
  stacked: boolean;
  onPick: (week: number, day: number, keep?: boolean) => void;
  onOpenBuilder: (d: ProgramDay) => void;
  panel: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  const sign = open ? "chevron-up" : workout ? "chevron-down" : canFill ? "add" : null;
  const mark = sign ? (
    <Ionicons
      name={sign}
      size={18}
      color={sign === "add" ? sc.accentText : sc.textPrimary}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  ) : null;
  const label = (
    <Text maxFontSizeMultiplier={1.3} style={[styles.dayLabel, stacked && styles.dayOver]}>
      {DAY_LABELS[day]}
    </Text>
  );
  return (
    <View style={day > 0 && [styles.line, { borderTopColor: sc.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Week ${week + 1}, ${DAY_LABELS[day]}: ${
          workout
            ? `${workout.name}, ${plural(workout.exercise_count, "exercise", "exercises")}`
            : "rest day, empty"
        }`}
        accessibilityState={{ selected: open }}
        accessibilityActions={
          // S-MWB-4: only an editable program offers the builder,
          // matching the visible button (a read-only day would
          // open a builder whose saves the server refuses).
          workout && canEdit
            ? [
                { name: "activate", label: "Select" },
                { name: "open", label: "Open in workout builder" },
              ]
            : [{ name: "activate", label: "Select" }]
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "open" && workout && canEdit) onOpenBuilder(workout);
          else onPick(week, day, true);
        }}
        onPress={() => onPick(week, day)}
        style={({ pressed }) => [styles.row, workout && styles.filled, stacked && styles.stacked, pressed && styles.pressed]}
      >
        {stacked ? (
          <View style={styles.nameLine}>
            {label}
            {mark}
          </View>
        ) : (
          label
        )}
        <View style={stacked ? null : styles.words}>
          <View style={styles.nameLine}>
            {/* Whole once the day is open: the open day said the whole name before. */}
            <Text
              numberOfLines={open ? undefined : 2}
              style={[styles.words, workout ? [styles.name, { color: sc.textPrimary }] : styles.rest]}
            >
              {workout ? workout.name : "Rest"}
            </Text>
            {stacked ? null : mark}
          </View>
          {workout ? (
            <Text style={styles.small}>
              {[
                workout.type,
                plural(workout.exercise_count, "exercise", "exercises"),
                workout.duration_estimate_minutes ? `about ${workout.duration_estimate_minutes} min` : null,
              ]
                .filter((fact) => fact !== null)
                .map(together)
                .join(DOT)}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {panel}
    </View>
  );
});

function Notice({ text }: { text: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[styles.noticeCard, { backgroundColor: sc.bgSurface }]}>
      <Text style={[styles.notice, { color: sc.textPrimary }]}>{text}</Text>
    </View>
  );
}

/** Between two facts of a line; it ends the line it is on and never starts the next one. */
const DOT = "\u00a0· ";
/** A short fact is never torn over two lines. */
const together = (fact: string) => fact.replace(/ /g, "\u00a0");
const DAY_WIDTH = 56;
const ROW_IN_SIGHT = 60;
/** The longest usual word of a workout's name at normal text ("Conditioning"). */
const NAME_ROOM = 123;
/** What stands beside the name in a row: the page's and the card's margins, the day, the sign and the gaps. */
const ROW_AROUND = 2 * (layout.gutter + spacing.md) + DAY_WIDTH + spacing.xs + spacing.sm + 18;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: layout.gutter, paddingBottom: layout.gutter },
  // The coach's own words, as on the program's card in the library.
  description: { ...typography.h3, fontFamily: typography.h2.fontFamily, fontWeight: "400", letterSpacing: 0, marginTop: spacing.md },
  noticeCard: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.card,
    borderLeftWidth: 3,
    borderLeftColor: gold[500],
  },
  notice: { ...typography.body, fontSize: 15, lineHeight: 22 },
  small: { ...typography.bodySmall, lineHeight: 20, color: palette.graphite },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pageActions: { marginTop: spacing.md },
  scheduleHead: { marginBottom: spacing.sm },
  week: { marginTop: spacing.xs, gap: spacing.sm },
  nextWeek: { marginTop: spacing.lg },
  weekHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: spacing.md,
  },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: "hidden" },
  // C_week rows 706-1318: hairlines between the days; the line under the name has the room under the sign too.
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  filled: { minHeight: 60 },
  stacked: { flexDirection: "column", alignItems: "stretch", paddingVertical: spacing.sm },
  words: { flex: 1 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dayLabel: { ...typography.eyebrow, width: DAY_WIDTH, color: palette.graphite },
  dayOver: { flex: 1, width: undefined },
  name: { ...typography.h2, fontSize: 22, lineHeight: 28 },
  rest: { ...typography.body, color: palette.graphite },
  pressed: { opacity: 0.6 },
  panel: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.button,
    gap: spacing.md,
  },
  panelTitle: { ...typography.eyebrow, color: palette.graphite },
});
