/**
 * S-MWB — one program: header facts (all from the API), its weeks and days,
 * and every action a coach needs (assign, add to package, edit details,
 * duplicate, history, archive / restore). A filled day
 * opens the existing workout builder (autosave when EXPO_PUBLIC_FF_MWB_AUTOSAVE
 * is on); an empty day can start blank, reuse a saved workout or copy a day.
 *
 * COACH-PROGRAMS-2-C-M: K3 Style C (planning/MOCKUP3/K3/style-c, C_week and C_long): the green top with the ring, the
 * serif name and the week on show, that week as a white card of day rows with the open day's buttons right under its row,
 * and Assign to clients pinned at the foot. Look only: every read, request and guard is as before.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, usePreventRemove } from "@react-navigation/native";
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
  isOutcomeUnknown,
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
import CopyWeekSheet, { findCopy, type UnsureCopy, type WeekCopied } from "./CopyWeekSheet";
import { copiedLine, sameDays } from "./copyWeek";
import { ProgramPlain, ProgramTop, TopLine, TopName } from "./ProgramFormScreen";
import type { ProgramsScreenProps } from "./types";
import { PrimaryButton } from "../../../ui/buttons/PrimaryButton";
import { colors as palette, forestPop, gold, layout, radius, schemeCardOutline, spacing, typography, voiceFaces, voiceShades } from "../../../theme/tokens";
import { mast, sectionHead, useCoachItalic } from "../../client/workouts/workoutStyleC";
import { mealStyles } from "../meals/mealUi";
import { HapticService } from "../../../ui/haptics/haptics.service";
import { placeOnPage } from "../../../ui/layout/keepInView";
import { useReducedMotion } from "../../../hooks/useReducedMotion";
import { useAiEntryStatus } from "../../../components/coach/ai-entry/useAiEntryStatus";
import RomanFace from "../../../components/roman/RomanFace";
import RomanWeekStrip, { WeekDayDraft } from "../../../components/coach/ai-entry/RomanWeekStrip";
import { useWeekAi } from "../../../components/coach/ai-entry/useWeekAi";
import { changesIn, DRAFT_WORDS, WEEK_WISHES, WEEK_WORDS } from "../../../components/coach/ai-builder/aiBuilderCopy";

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
  const { width, height, fontScale } = useWindowDimensions();
  const stacked = (width - ROW_AROUND) / fontScale < NAME_ROOM;
  const pairRoom = width / fontScale;
  const close = pairRoom < PAIR_ROOM && pairRoom >= PAIR_APART;
  const low = height < LOW;
  const tight = low && height / fontScale < TIGHT;
  const strip = !low && fontScale <= STRIP_GROWS;
  const over = strip && daysLeft(width, fontScale) < -DAYS_TUCK;
  const italic = useCoachItalic();
  const qc = useQueryClient();
  const invalidate = useInvalidatePrograms();
  const program = useProgram(programId);
  /**
   * The week on show, 0 is the first, and the day that is open in it. It lives as long as this page, so it is there after
   * the builder, another page over this one and another tab. An answer that comes late changes it in its own week alone.
   */
  const [at, setAt] = useState<{ week: number; day: number | null }>({ week: 0, day: null });
  const now = useRef(at);
  now.current = at;
  /** The order that runs, and the day whose own button it was. */
  const [busy, setBusy] = useState<{ label: string; slot?: Slot } | null>(null);
  /**
   * `slot`: the day whose own button failed; its answer stands in that day, every other one over the page's buttons.
   * `late`: another week was on show when it came, so the coach has not seen it yet.
   */
  const [failure, setFailure] = useState<{
    f: ProgramFailure;
    retry?: () => void;
    slot?: Slot;
    late?: boolean;
  } | null>(null);
  const keyRef = useRef<string | null>(null);
  const page = useRef<ScrollView>(null);
  const openDayRef = useRef<View>(null);
  const answerRef = useRef<View>(null);
  const pageAnswerRef = useRef<View>(null);
  const shownDay = useRef<{ box: View | null; answer?: ProgramFailure }>({ box: null });
  const shownAnswer = useRef<ProgramFailure | null>(null);
  const noticeRef = useRef<View>(null);
  const justArchived = useRef(false);
  const seen = useRef({ y: 0, height: 0 }); // what the page shows of itself now
  const reduced = useReducedMotion();
  /** COPY-WEEK-M: the week whose sheet is open, and the line of the last copy under the green top. */
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [copied, setCopied] = useState<CopyLine | null>(null);
  const copiedRef = useRef<View>(null);
  const unsureCopy = useRef<UnsureCopy | null>(null); // its answer was lost, and the sheet is closed
  useEffect(() => {
    if (copied?.text !== UNDONE) return undefined;
    const gone = setTimeout(() => setCopied(null), UNDONE_FOR);
    return () => clearTimeout(gone);
  }, [copied]);
  /** Brings a part of the page into sight, its start and what is `over` it first. */
  const bring = (part: View | null, over: number, y = seen.current.y) => {
    const place = placeOnPage(page.current, part);
    if (!place) return;
    const room = seen.current.height;
    const end = place.top + place.height + spacing.xl - room; // under an open day in the card: the day's own two edges
    const to = Math.min(Math.max(y, end), place.top - over);
    if (to !== y) page.current?.scrollTo({ y: to, animated: !reduced });
  };
  /**
   * An open day comes into sight with its row: opened low on the page, or moved up because the day over it closed. An
   * answer in it comes first. Again when an answer comes or goes; whatever else changes in it leaves the page where the
   * coach is.
   */
  const showOpenDay = () => {
    const under = pinned ? stripHigh : 0;
    const answer = answerRef.current ? failure?.f : undefined;
    if (shownDay.current.box === openDayRef.current && shownDay.current.answer === answer) return;
    shownDay.current = { box: openDayRef.current, answer };
    bring(answerRef.current ?? openDayRef.current, under + (answer ? 0 : ROW_IN_SIGHT * fontScale));
  };
  /** An answer over the page's buttons comes into sight once: a longer or shorter week over it moves it too. */
  const showPageAnswer = () => {
    if (!failure || shownAnswer.current === failure.f) return;
    shownAnswer.current = failure.f;
    bring(pageAnswerRef.current, spacing.xl);
  };

  /** What Archive answers stands at the top of the page, far over its button. */
  const toTop = () => page.current?.scrollTo({ y: 0, animated: !reduced });
  /** The page may be scrolled, and with large text the green alone fills a small phone. */
  const showCopied = () => bring(copiedRef.current, spacing.xl);
  /** With large text on a small phone the green leaves no room for the notice: from the top as far down as it needs. */
  const showNotice = () => {
    if (!justArchived.current) return;
    justArchived.current = false;
    bring(noticeRef.current, spacing.xl, 0);
  };

  // Coming back from the builder (or any sub-screen) shows fresh counts.
  useFocusEffect(
    useCallback(() => {
      void program.refetch();
      return () => setCopied(null); // the builder changes a workout without a new version of the program
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [programId]),
  );

  const data = program.data;
  const dayMap = useMemo(() => indexDays(data?.days ?? []), [data?.days]);
  // AIB-6: week-level Ask Roman (hidden only when the status route is absent).
  const aiEntry = useAiEntryStatus();
  const roman = useWeekAi({
    days: data?.days ?? [],
    status: aiEntry.status,
    onApplied: (week) => {
      setCopied(null); // a workout of the copy may be another one now
      void program.refetch();
      void invalidate();
      // ROW-NOTE-M: a kept plan of that week is read again now, so the builder does not open on the old one.
      for (const d of data?.days ?? []) {
        if (d.week_index === week) void qc.invalidateQueries({ queryKey: ["workout-plans", d.plan_id], refetchType: "all" });
      }
    },
  });
  /** ROMAN-WEEK: Roman works, a draft waits for the yes, or the yes is on its way. An edit would make the draft stale, so the page's own buttons are away. */
  const romanHere = roman.week === at.week;
  const works = roman.works && romanHere;
  useEffect(() => setAt((is) => (is.day === null ? is : { ...is, day: null })), [works]);
  /** What the strip hides of the page while it stays at its top; a strip that would fill a small phone scrolls away. */
  const [stripHigh, setStripHigh] = useState(0);
  const stripRef = useRef<View>(null);
  const pinned = works && stripHigh < seen.current.height * STRIP_STAYS;
  // The choices open over the button that was tapped, and the last line comes where the head is: both are brought into
  // sight. So is a strip too tall to stay there, when Roman has something else to say.
  const stripSaid = useRef<string | null>(null);
  useEffect(() => { if (!romanHere) stripSaid.current = null; }, [romanHere]);
  const showStrip = (high: number) => {
    setStripHigh(high);
    const says = `${roman.phase} ${roman.error ?? ""}`;
    if (stripSaid.current === says) return;
    stripSaid.current = says;
    if (roman.phase === "done") bring(stripRef.current, 0, 0);
    else if (roman.phase === "choosing" || high >= seen.current.height * STRIP_STAYS) bring(stripRef.current, 0);
  };
  useEffect(() => {
    if (roman.phase === "done") page.current?.scrollTo({ y: 0, animated: !reduced });
  }, [roman.phase, reduced]);
  /** Every way off the page, and to another week, asks first, once at a time, then turns the draft down. */
  const asksLeave = useRef(false);
  const leaveRoman = (leave: () => void) => {
    if (roman.phase === "applying" || asksLeave.current) return; // the answer says what the week is now
    asksLeave.current = true;
    const stay = () => { asksLeave.current = false; };
    Alert.alert(roman.unanswered ? DRAFT_WORDS.leaveLost : DRAFT_WORDS.leave, roman.unanswered ? WEEK_WORDS.mayStand : undefined, [
      { text: DRAFT_WORDS.stay, style: "cancel", onPress: stay },
      { text: DRAFT_WORDS.go, style: "destructive", onPress: () => { stay(); void roman.discard(); leave(); } },
    ], { onDismiss: stay });
  };
  usePreventRemove(roman.works, ({ data: { action } }) => leaveRoman(() => navigation.dispatch({ ...action, target: navigation.getState().key })));

  const run = useCallback(
    async (
      label: string,
      action: string,
      fn: (key: string) => Promise<ProgramDetail | void>,
      slot?: Slot,
    ) => {
      if (busy) return;
      setBusy({ label, slot });
      setFailure((is) => (is?.late ? is : null));
      setCopied((is) => (is?.undo ? is : null));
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
        const late = !!slot && now.current.week !== slot.week;
        setFailure({
          f,
          retry: f.reference ? () => void run(label, action, fn, slot) : undefined,
          slot,
          late,
        });
        // Closed meanwhile: the answer is in the day, so the day opens again. In another week: once the coach is back in it.
        if (slot && !late) setAt(slot);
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
    setAt((is) => ({ week, day: !keep && is.week === week && is.day === day ? null : day }));
  }, []);

  if (program.isLoading)
    return (
      <ProgramPlain>
        <CardsLoading label="Loading program" />
      </ProgramPlain>
    );
  // Under the open sheet the page stays: with it would go what is known of a copy whose answer was lost. So it does while Roman's draft waits.
  if ((program.error && copyFrom === null && !roman.works) || !data) {
    seen.current.y = 0; // the page is drawn anew after this, at its top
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

  // Made shorter on another device: its last week.
  if (at.week >= data.weeks) setAt({ week: data.weeks - 1, day: null });

  /** To another week: the open day closes. A day there opens if its order still runs, or failed while the coach was away. */
  const goTo = (week: number) => {
    if (week === at.week) return;
    if (roman.works) return leaveRoman(() => moveTo(week));
    moveTo(week);
  };
  const moveTo = (week: number) => {
    if (roman.phase === "choosing") roman.close();
    void HapticService.selection();
    const missed = failure?.late && failure.slot?.week === week ? failure : null;
    const waits = missed?.slot ?? (busy?.slot?.week === week ? busy.slot : undefined);
    setAt({ week, day: waits?.day ?? null });
    if (missed) setFailure({ ...missed, late: false });
    AccessibilityInfo.announceForAccessibility(`Week ${week + 1} of ${data.weeks}`);
  };

  const archived = data.archived_at !== null;
  const editable = data.can_edit && !archived;
  const planned = data.weeks * data.days_per_week;
  const selected: Slot | null = at.day === null ? null : { week: at.week, day: at.day };
  const isOpen = (slot?: Slot) => slot !== undefined && slot.week === at.week && slot.day === at.day;
  const selectedDay = selected
    ? (dayMap.get(`${selected.week}:${selected.day}`) ?? null)
    : null;
  /** A day's line while Roman is on the week, and what came of it. */
  const romanOn = (d: ProgramDay | undefined): RomanOnDay | undefined => {
    if (!d || !romanHere) return undefined;
    if (roman.on === d.plan_id) return { state: "on", words: WEEK_WORDS.on };
    const r = roman.of(d.plan_id);
    if (!r) return undefined;
    if (!r.proposal?.changes.length) return { state: "said", words: r.error ?? r.proposal?.summary ?? WEEK_WORDS.none };
    const n = roman.accepted(r).length;
    return { state: n ? "in" : "out", count: changesIn(n), words: n ? `, ${WEEK_WISHES[roman.action].day}` : "" };
  };
  const romanDay = romanHere && roman.on ? (data.days.find((d) => d.plan_id === roman.on)?.day_index ?? null) : null;
  const draftOpen = works && romanHere ? roman.of(selectedDay?.plan_id) : undefined;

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
            name: `Week ${slot.week + 1}, ${DAY_LABELS[slot.day]}`, // as the server names a day: a copy is then called after its own week
          },
          key,
        ),
      slot,
    );
    const created = next
      ? indexDays(next.days).get(`${slot.week}:${slot.day}`)
      : undefined;
    // The coach went on to another week meanwhile: the workout stands in its day, no page comes over the other week.
    if (created && now.current.week === slot.week) openDay(created);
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
                // Only once it is cleared, for a failure stands in the open day; and that day alone.
                setAt((is) => (is.week === slot.week && is.day === slot.day ? { ...is, day: null } : is));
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
    setCopyFrom(null); // "Copy the whole program" in the sheet: it says "Copying" until now
    if (copy) navigation.push("ProgramEditor", { programId: copy.id });
  };

  const weekCopied = ({ program: next, copy, week, into, before }: WeekCopied) => {
    qc.setQueryData(programKeys.detail(programId), next);
    setCopyFrom(null);
    setFailure((is) => (is?.late ? is : null));
    setAt({ week: into[0], day: null });
    setCopied({ text: copiedLine(week, into.length, copy.kept), undo: { version: copy.version, before } });
    void invalidate();
  };

  /** After a lost answer: a copy that did arrive gets its line with Undo, before the page offers another one (`then`). */
  const lookForCopy = async (then?: () => void) => {
    if (busy) return;
    const one = unsureCopy.current;
    if (!one) return then?.();
    setBusy({ label: "look" });
    setFailure(null);
    try {
      const found = await findCopy(one);
      // Not found as the sheet closed: the press may still be on its way, so the next "Copy week" looks once more.
      if (found || then) unsureCopy.current = null;
      if (found && found.program.version === found.copy.version) weekCopied(found);
      else {
        void invalidate();
        then?.();
      }
    } catch (err) {
      setFailure({ f: describeProgramFailure(err, "look whether the week was copied"), retry: () => void lookForCopy(then) });
    } finally {
      setBusy(null);
    }
  };

  const undoCopy = async (line: CopyLine, { version, before }: NonNullable<CopyLine["undo"]>) => {
    if (busy) return;
    setBusy({ label: "undo" });
    setCopied({ ...line, failure: undefined });
    let then: CopyLine = { text: UNDONE };
    try {
      qc.setQueryData(programKeys.detail(programId), await programsApi.undoWeekCopy(programId, version));
    } catch (err) {
      const f = describeProgramFailure(err, "undo the copy");
      const gone = f.code === "copy_undo_gone";
      // Refused or lost: an Undo before this one may have arrived. The program itself tells it.
      const read = gone || isOutcomeUnknown(err) ? await programsApi.get(programId).catch(() => null) : null;
      if (read) qc.setQueryData(programKeys.detail(programId), read);
      const moved = !!read && read.version > version;
      if (gone || moved) {
        if (!(moved && sameDays(read.days, before))) then = { text: describeProgramFailure(UNDO_GONE, "undo the copy").message };
      } else then = { ...line, failure: f.status === null ? { ...f, message: UNDO_LOST, support: false } : f };
    }
    setCopied((is) => is && then); // gone when the coach left the page meanwhile
    setBusy(null);
    void invalidate();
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
            void run("archive", "archive the program", async (key) => {
              const next = await programsApi.archive(programId, key);
              justArchived.current = true;
              toTop();
              return next;
            }),
        },
      ],
    );
  };

  // The open day (C_week): its buttons right under the row that was pressed, on the page.
  const panel = works ? (draftOpen?.proposal?.changes.length ? (
    <View ref={openDayRef} onLayout={showOpenDay}>
      <WeekDayDraft key={draftOpen.day.plan_id} w={roman} day={draftOpen} />
    </View>
  ) : null) : selected ? (
    <View
      ref={openDayRef}
      onLayout={showOpenDay}
      style={[styles.panel, { backgroundColor: sc.bgPrimary, borderColor: sc.border }]}
      accessibilityLabel={`Week ${selected.week + 1}, ${DAY_LABELS[selected.day]}`}
    >
      {/* The row is a button and says its label alone: a screen reader hears the kind and the minutes here. */}
      <Text
        style={styles.panelTitle}
        accessibilityLabel={
          selectedDay && data.can_edit
            ? [`Week ${selected.week + 1}`, DAY_LABELS[selected.day], ...factsOf(selectedDay)].join(", ")
            : undefined
        }
      >
        Week {selected.week + 1}, {DAY_LABELS[selected.day]}
      </Text>
      {selectedDay ? (
        <>
          {data.can_edit ? (
            <OutlineButton wrap label="Open in workout builder" onPress={() => openDay(selectedDay)} />
          ) : (
            // Shared by another coach: no button stands here, so the workout's line does, for everybody.
            <Facts of={selectedDay} />
          )}
          {editable ? (
            <View style={styles.actions}>
              <SmallButton
                wrap
                tone="danger"
                icon="trash"
                label={busy?.label === "clear" && isOpen(busy.slot) ? "Clearing" : "Clear day"}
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
            label={busy?.label === "blank" && isOpen(busy.slot) ? "Adding" : "New workout"}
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
      {failure && isOpen(failure.slot) ? (
        <View ref={answerRef}>
          {/* One order at a time: it can be back here while one of another week still runs. */}
          <FailureBox failure={failure.f} onRetry={busy ? undefined : failure.retry} />
        </View>
      ) : null}
    </View>
  ) : null;

  // Where a new coach needs it: over the days until one day of the program has a workout, under them from then on.
  const sentence = (
    <Text style={styles.small}>
      Day 1 of week 1 lands on the start date. Tap a day to open, fill or
      clear it.
    </Text>
  );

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
        stickyHeaderIndices={pinned ? [1] : undefined}
      >
        <ProgramTop
          weeks={data.weeks}
          square={romanHere}
          under={
            <View style={[styles.weekTop, low && styles.weekTopLow, tight && styles.weekTopTight]}>
              {data.weeks > WEEKS_WITHOUT_LINE ? <WeekNumbers weeks={data.weeks} week={at.week} over={over} onWeek={goTo} /> : null}
              <WeekLine weeks={data.weeks} week={at.week} onWeek={goTo} />
              {strip ? (
                <DayStrip over={over} filled={(day) => dayMap.has(`${at.week}:${day}`)} open={at.day ?? romanDay} onDay={(day) => { if (!works || canOpen(romanOn(dayMap.get(`${at.week}:${day}`)))) pick(at.week, day); }} />
              ) : null}
            </View>
          }
        >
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
              data.package_count > 0 ? `in ${plural(data.package_count, "package", "packages")}` : null,
            ]
              .filter(Boolean)
              .join(DOT)}
          </TopLine>
        </ProgramTop>
        {/* The second child, so that it can stay at the top: React Native counts the children that are there. */}
        {romanHere ? (
          <View ref={stripRef} style={styles.strips} onLayout={(e) => showStrip(e.nativeEvent.layout.height)}>
            <RomanWeekStrip w={roman} clients={data.assigned_count} />
          </View>
        ) : null}

        {archived ? (
          <View ref={noticeRef} onLayout={showNotice}>
            <Notice text="Archived. Restore it to edit, assign or add it to a package." />
          </View>
        ) : !data.can_edit ? (
          <Notice text="Shared by another coach on your team. Duplicate it to make your own editable copy; you can still assign it." />
        ) : null}
        {data.can_edit && !featureFlags.mwbAutosave ? (
          <Notice text="Workouts save when you tap Save in the builder." />
        ) : null}

        {editable && copied && !works && !(copied.undo && data.version > copied.undo.version) ? (
          <CopiedLine line={copied} undoing={busy?.label === "undo"} box={copiedRef} onLayout={showCopied} onUndo={busy ? undefined : undoCopy} />
        ) : null}

        <View style={[styles.week, tight && styles.weekTight]}>
          {editable && !works && data.days.some((d) => d.week_index === at.week) ? (
            <View style={styles.actions}>
              <SmallButton
                wrap
                close={close}
                tone="outline"
                icon="copy-outline"
                label="Copy week"
                spoken={`Copy week ${at.week + 1}`}
                disabled={!!busy}
                onPress={() => void lookForCopy(() => setCopyFrom(at.week))}
                accessibilityHint="Copies its workouts into other weeks of this program"
              />
              {aiEntry.visible ? (
                <SmallButton
                  wrap
                  close={close}
                  tone="outline"
                  mark={<RomanFace size={20} />}
                  label="Ask Roman"
                  disabled={!!busy}
                  onPress={() => roman.open(at.week)}
                  accessibilityHint={`Progress week ${at.week + 1} or make it a deload week`}
                />
              ) : null}
            </View>
          ) : null}
          {data.days.length === 0 ? sentence : null}
          <View style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
            {DAY_LABELS.map((_label, day) => (
              <DayRow
                key={`${at.week}:${day}`}
                week={at.week}
                day={day}
                workout={dayMap.get(`${at.week}:${day}`)}
                open={at.day === day}
                canEdit={data.can_edit}
                canFill={editable}
                stacked={stacked}
                roman={romanOn(dayMap.get(`${at.week}:${day}`))}
                rests={works}
                onPick={pick}
                onOpenBuilder={openDay}
                panel={at.day === day ? panel : null}
              />
            ))}
          </View>
          {data.days.length === 0 || works ? null : sentence}
        </View>

        {data.description ? (
          <Text style={[styles.description, italic, { color: sc.textPrimary }]}>
            {data.description}
          </Text>
        ) : null}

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

        {failure && !failure.slot ? (
          <View ref={pageAnswerRef} onLayout={showPageAnswer} testID="program-failure">
            <FailureBox failure={failure.f} onRetry={failure.retry} />
          </View>
        ) : null}

        {works ? null : <View style={[styles.actions, styles.pageActions]}>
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
            label={busy?.label === "duplicate" ? "Duplicating" : "Duplicate"}
            onPress={duplicate}
            disabled={!!busy}
          />
          <SmallButton
            wrap
            icon="time"
            label="History and clients"
            onPress={() => navigation.navigate("ProgramHistory", { programId })}
          />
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
        </View>}
      </ScrollView>
      {works ? null : <PageFoot>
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
      </PageFoot>}
      {copyFrom !== null ? (
        <CopyWeekSheet
          program={data}
          week={copyFrom}
          onClose={(unsure) => {
            setCopyFrom(null);
            if (!unsure) return;
            unsureCopy.current = unsure;
            void lookForCopy();
          }}
          onCopied={weekCopied}
          onReload={() => void invalidate()}
          onCopyProgram={duplicate}
          onChangeLength={() => {
            setCopyFrom(null);
            navigation.navigate("ProgramForm", { programId });
          }}
        />
      ) : null}
    </View>
  );
}

/** COPY-WEEK-M: what the last copy did. `undo`: while it can be taken back, the version it made and the days before it. */
interface CopyLine {
  text: string;
  undo?: { version: number; before: ProgramDay[] };
  failure?: ProgramFailure;
}

/** Sheet 43, panel 7: one quiet line under the green top. It stays; a screen reader hears it when it comes. */
function CopiedLine({ line, undoing, box, onLayout, onUndo }: {
  line: CopyLine;
  undoing: boolean;
  box: React.RefObject<View | null>;
  onLayout: () => void;
  onUndo?: (line: CopyLine, undo: NonNullable<CopyLine["undo"]>) => void;
}) {
  const { semanticColors: sc } = useTheme();
  const { text, undo, failure } = line;
  // With large text on a narrow phone Undo goes under the words: they never lose their room to it.
  const { width, fontScale } = useWindowDimensions();
  const under = width / fontScale < UNDO_BESIDE;
  useEffect(() => {
    if (Platform.OS !== "ios") return undefined; // Android reads the live region
    // An iPhone drops what is said while the sheet still goes down.
    const say = setTimeout(() => AccessibilityInfo.announceForAccessibility(text), 600);
    return () => clearTimeout(say);
  }, [text]);
  return (
    <View ref={box} onLayout={onLayout} style={[styles.copied, { backgroundColor: sc.surface.sage, borderColor: sc.surface.sageLine }]} testID="program-copied">
      <View style={under ? null : styles.copiedRow}>
        <View style={[styles.copiedRow, !under && styles.words]}>
          {undo || text === UNDONE ? <Ionicons name="checkmark-circle" size={20} color={sc.accent} accessibilityElementsHidden importantForAccessibility="no" /> : null}
          <Text accessibilityLiveRegion="polite" style={[styles.copiedWords, { color: sc.textPrimary }]}>{text}</Text>
        </View>
        {undo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={undoing ? "Undoing" : "Undo"}
            accessibilityHint="Takes this copy back"
            accessibilityState={{ disabled: !onUndo }}
            disabled={!onUndo}
            onPress={() => {
              void HapticService.softImpact();
              onUndo?.(line, undo);
            }}
            style={({ pressed }) => [styles.undo, under && styles.undoUnder, (pressed || !onUndo) && styles.pressed]}
          >
            <Text style={[styles.undoWord, { color: sc.accentText }]}>{undoing ? "Undoing" : "Undo"}</Text>
          </Pressable>
        ) : null}
      </View>
      {failure ? <FailureBox failure={failure} /> : null}
    </View>
  );
}

/** C_week: the week in the serif, and an arrow each way, dimmed where the program ends. */
function WeekLine({ weeks, week, onWeek }: { weeks: number; week: number; onWeek: (week: number) => void }) {
  const arrow = (label: string, sign: "chevron-back" | "chevron-forward", to: number) => {
    const off = to < 0 || to >= weeks;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onWeek(to)}
        style={({ pressed }) => [styles.arrow, off ? styles.arrowOff : pressed && styles.pressed]}
      >
        <Ionicons name={sign} size={24} color={mast.ink} />
      </Pressable>
    );
  };
  return (
    <View style={styles.weekLine}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={WEEK_GROWS} style={styles.weekName}>
        Week {week + 1}
        <Text maxFontSizeMultiplier={WEEK_GROWS} style={styles.weekOf}> of {weeks}</Text>
      </Text>
      {arrow("Previous week", "chevron-back", week - 1)}
      {arrow("Next week", "chevron-forward", week + 1)}
    </View>
  );
}

/** What a row of numbers counts, small beside it or over it. A screen reader goes past it: the numbers and the days say it. */
function RowWord({ word, over, style }: { word: "Weeks" | "Days"; over: boolean; style: StyleProp<TextStyle> }) {
  return (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={STRIP_GROWS}
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[styles.weekOf, over && styles.wordOver, style]}
    >
      {word}
    </Text>
  );
}

/** C_long: the weeks of a long program in one line that slides; the week on show is ringed and always in sight. */
function WeekNumbers({ weeks, week, over, onWeek }: { weeks: number; week: number; over: boolean; onWeek: (week: number) => void }) {
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const line = useRef<ScrollView>(null);
  // Over the line: it goes from edge to edge. Beside it: it starts after the word, and that much less of it is in sight.
  const before = over ? layout.gutter : 0;
  const room = over ? width : width - layout.gutter - WEEKS_WIDE * Math.min(fontScale, STRIP_GROWS) - spacing.sm;
  const end = before + weeks * NUMBER_STEP - NUMBER_GAP + layout.gutter - room;
  const whole = Math.floor(end / NUMBER_STEP) * NUMBER_STEP;
  // Beside the word the line ends on whole numbers: a little before its end, or with that much more room at its end.
  const more = !over && end - whole > layout.gutter ? whole + NUMBER_STEP - end : 0;
  const last = over ? end : more > 0 ? whole + NUMBER_STEP : whole;
  /** As near to the middle as the line goes, in whole numbers, so that none is cut at the page's edge. */
  const show = (animated: boolean) => {
    const middle = before + week * NUMBER_STEP + layout.touchMin / 2 - room / 2;
    line.current?.scrollTo({ x: Math.max(0, Math.min(last, Math.round(middle / NUMBER_STEP) * NUMBER_STEP)), animated });
  };
  useEffect(() => {
    show(!reduced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, weeks, room]);
  return (
    <View style={over ? null : styles.beside}>
      <RowWord word="Weeks" over={over} style={over ? null : styles.weeksBeside} />
      <ScrollView
        ref={line}
        horizontal
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={() => show(false)}
        style={over ? mealStyles.bleed : styles.lineBeside}
        contentContainerStyle={[mealStyles.bleedPad, { paddingLeft: before, paddingRight: layout.gutter + more }, styles.numbers]}
        testID="program-weeks"
      >
        {Array.from({ length: weeks }, (_, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={`Week ${i + 1}`}
            accessibilityState={{ selected: i === week }}
            onPress={() => onWeek(i)}
            style={({ pressed }) => [styles.number, i === week && styles.chosen, pressed && styles.pressed]}
          >
            <Text maxFontSizeMultiplier={STRIP_GROWS} style={styles.mark}>{i + 1}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * C_week's strip, with the number of the day in place of a weekday, which a program has not: a ring is a day with a
 * workout, the bright ring is the open day. The rows under it say and do the same, so a screen reader goes past it.
 */
function DayStrip({ over, filled, open, onDay }: { over: boolean; filled: (day: number) => boolean; open: number | null; onDay: (day: number) => void }) {
  const { width, fontScale } = useWindowDimensions();
  const left = daysLeft(width, fontScale);
  const gap = Math.min(DAYS_GAP, left);
  // On a narrow phone the row takes from the margins: under its word from both, beside it from the right one.
  const out = Math.min(0, over ? (width - 2 * layout.gutter - DAYS_PLACES) / 2 : left - gap - DAYS_OUT);
  return (
    <View style={over ? null : styles.beside}>
      <RowWord word="Days" over={over} style={over ? styles.daysOver : { marginRight: gap }} />
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.strip, over ? { marginHorizontal: out } : { flex: 1, marginRight: out }]}
        testID="program-days"
      >
        {DAY_LABELS.map((label, day) => (
          <Pressable key={label} onPress={() => onDay(day)} style={styles.stripDay}>
            {/* collapsable off: on Android a rest day has no box until it is chosen, and then a square one (WeekStrip). */}
            <View collapsable={false} style={[styles.disc, filled(day) && styles.ring, open === day && styles.chosen]}>
              <Text maxFontSizeMultiplier={STRIP_GROWS} style={[styles.mark, !filled(day) && open !== day && styles.markRest]}>{day + 1}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** ROMAN-WEEK: Roman is `on` the day; its changes are `in`, or all taken `out`; or a line says why there are none. */
interface RomanOnDay { state: "on" | "in" | "out" | "said"; count?: string; words: string }
const canOpen = (roman?: RomanOnDay) => roman?.state === "in" || roman?.state === "out";

/** One day of a week (C_week): a row that opens the day under itself. It is drawn again only when it opens, closes or changes. */
const DayRow = React.memo(function DayRow({
  week,
  day,
  workout,
  open,
  canEdit,
  canFill,
  stacked,
  roman,
  rests,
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
  /** What Roman does with this day now, or did. */
  roman?: RomanOnDay;
  /** While Roman is on the week only a day with a draft opens: its changes. */
  rests: boolean;
  onPick: (week: number, day: number, keep?: boolean) => void;
  onOpenBuilder: (d: ProgramDay) => void;
  panel: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  const off = rests && !canOpen(roman);
  const sign = open ? "chevron-up" : workout ? (roman?.state === "said" && rests ? null : "chevron-down") : canFill ? "add" : null;
  const wash = roman?.state === "on" || roman?.state === "in";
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
    <View style={[day > 0 && [styles.line, { borderTopColor: sc.border }], wash && styles.wash, roman?.state === "on" && styles.pale]}>
      {wash ? <View style={styles.moss} /> : null}
      <Pressable
        disabled={off || undefined}
        accessibilityRole="button"
        accessibilityLabel={`Week ${week + 1}, ${DAY_LABELS[day]}: ${
          workout
            ? `${workout.name}, ${roman ? `${roman.count ?? ""}${roman.words}` : plural(workout.exercise_count, "exercise", "exercises")}`
            : "rest day, empty"
        }`}
        accessibilityState={off ? { selected: open, disabled: true } : { selected: open }}
        accessibilityActions={
          // S-MWB-4: only an editable program offers the builder,
          // matching the visible button (a read-only day would
          // open a builder whose saves the server refuses).
          workout && canEdit && !rests
            ? [
                { name: "activate", label: "Select" },
                { name: "open", label: "Open in workout builder" },
              ]
            : [{ name: "activate", label: "Select" }]
        }
        onAccessibilityAction={(e) => {
          if (off) return;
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
          {roman ? (
            <Text style={styles.small}>
              {roman.count ? <Text style={styles.count}>{roman.count}</Text> : null}
              {roman.words}
            </Text>
          ) : workout ? <Facts of={workout} /> : null}
        </View>
      </Pressable>
      {panel}
    </View>
  );
});

/** What a day's workout is: its kind, its exercises and how long it takes. */
const factsOf = (workout: ProgramDay) =>
  [
    workout.type,
    plural(workout.exercise_count, "exercise", "exercises"),
    workout.duration_estimate_minutes ? `about ${workout.duration_estimate_minutes} min` : null,
  ].filter((fact) => fact !== null);
const Facts = ({ of }: { of: ProgramDay }) => <Text style={styles.small}>{factsOf(of).map(together).join(DOT)}</Text>;

function Notice({ text }: { text: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[styles.noticeCard, { backgroundColor: sc.bgSurface }]}>
      <Text style={[styles.notice, { color: sc.textPrimary }]}>{text}</Text>
    </View>
  );
}

const UNDONE = "Undone. The program is as it was.";
const UNDONE_FOR = 6000;
/** Less width than this at normal text, and Copy week and Ask Roman take less room at their sides, to stay on one line. */
const PAIR_ROOM = 340;
/** Less than this, and one stands under the other in any case: they keep the whole room at their sides. */
const PAIR_APART = 250;
/** Less width than this at normal text, and Undo stands under the words. */
const UNDO_BESIDE = 230;
const UNDO_LOST = "The connection dropped. Tap Undo again.";
const UNDO_GONE = { response: { status: 409, data: { code: "copy_undo_gone" } } };
/** Between two facts of a line; it ends the line it is on and never starts the next one. */
const DOT = "\u00a0· ";
/** A short fact is never torn over two lines. */
const together = (fact: string) => fact.replace(/ /g, "\u00a0");
/** On a phone less high than this the strip makes way first, and with text larger than this as well. */
const LOW = 700;
/** On the smallest phones, and with larger text on a low one, the parts over the days stand closer: more days in sight. */
const TIGHT = 660;
const STRIP_GROWS = 1.3;
const WEEK_GROWS = 1.6; // as the name over it
/** C_long: from the next week on the numbers of the weeks stand over the week. */
const WEEKS_WITHOUT_LINE = 8;
const NUMBER_GAP = 6;
const NUMBER_STEP = layout.touchMin + NUMBER_GAP;
/** "Weeks" and "Days" at normal text, from the letters of the font. */
const WEEKS_WIDE = 45.2;
const DAYS_WIDE = 33.3;
/** The seven days keep their 44 points each; beside their word they may go this far into the right margin. */
const DAYS_PLACES = DAY_LABELS.length * layout.touchMin;
const DAYS_OUT = 14;
/** With the 5 empty points around a day's ring "Days" stands as far from it as "Weeks" from its numbers. */
const DAYS_GAP = 3;
/** With no room for that, the last point of "Days" may stand on those empty 5. */
const DAYS_TUCK = 1;
/** What is left between "Days" and its row when the row goes as far as it may. Less than the tuck: both words stand over. */
const daysLeft = (width: number, fontScale: number) =>
  width - 2 * layout.gutter - Math.ceil(DAYS_WIDE * fontScale) - DAYS_PLACES + DAYS_OUT;
/** Roman's strip stays at the top of the page while it takes less of it than this. */
const STRIP_STAYS = 0.6;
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
    borderWidth: StyleSheet.hairlineWidth,
    ...schemeCardOutline,
    borderLeftWidth: 3,
    borderLeftColor: gold[500],
  },
  copied: { marginTop: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, borderRadius: radius.button, borderWidth: 1 },
  copiedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: layout.touchMin },
  copiedWords: { ...typography.bodySmall, fontFamily: voiceFaces.medium, lineHeight: 20, flex: 1, paddingVertical: spacing.xs },
  undoUnder: { alignSelf: "flex-end" },
  undo: { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: "flex-end", justifyContent: "center" },
  undoWord: { fontFamily: voiceFaces.semibold, fontSize: 14, lineHeight: 20 },
  notice: { ...typography.body, fontSize: 15, lineHeight: 22 },
  small: { ...typography.bodySmall, lineHeight: 20, color: palette.graphite },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pageActions: { marginTop: spacing.lg },
  // C_week rows 338-582 and C_long rows 350-690. The green ends 12 under the strip, 8 less than under a name.
  weekTop: { gap: 2, marginBottom: -spacing.sm },
  weekTopLow: { marginBottom: -14 },
  weekTopTight: { gap: 0, marginTop: -spacing.xs, marginBottom: -18 },
  weekLine: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: layout.touchMin },
  weekName: { ...typography.h2, flex: 1, color: mast.ink },
  weekOf: { ...typography.bodySmall, color: mast.muted },
  // The sign stands at the right of its 44 points, so that the two end where the page's text ends.
  arrow: { width: layout.touchMin, height: layout.touchMin, alignItems: "flex-end", justifyContent: "center" },
  arrowOff: { opacity: 0.4 },
  numbers: { gap: NUMBER_GAP },
  number: {
    width: layout.touchMin,
    height: layout.touchMin,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: mast.field,
    backgroundColor: mast.field,
    alignItems: "center",
    justifyContent: "center",
  },
  chosen: { borderWidth: 2, borderColor: mast.chosen, backgroundColor: mast.field },
  mark: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, fontWeight: "600", lineHeight: 20, color: mast.ink },
  markRest: { fontFamily: typography.bodySmall.fontFamily, fontWeight: "400", color: mast.muted },
  beside: { flexDirection: "row", alignItems: "center" },
  weeksBeside: { marginRight: spacing.sm },
  lineBeside: { flex: 1, marginRight: -layout.gutter },
  // No more air than the letters need: a ring of a week fills its place, one of a day leaves 5 points over it.
  wordOver: { lineHeight: 17 },
  daysOver: { marginBottom: -spacing.xs },
  strip: { flexDirection: "row", justifyContent: "space-between" },
  stripDay: { width: layout.touchMin, height: layout.touchMin, alignItems: "center", justifyContent: "center" },
  disc: { width: 34, height: 34, borderRadius: radius.chip, alignItems: "center", justifyContent: "center" },
  ring: { borderWidth: 1, borderColor: mast.line },
  week: { marginTop: spacing.md, gap: spacing.sm },
  weekTight: { marginTop: 6, gap: spacing.xs },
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
  // C9: a day with Roman's changes.
  strips: { marginHorizontal: -layout.gutter },
  wash: { backgroundColor: voiceShades.leafWash },
  moss: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: forestPop.moss, zIndex: 1 },
  pale: { opacity: 0.5 },
  count: { fontFamily: voiceFaces.semibold, fontWeight: "600" },
  pressed: { opacity: 0.6 },
  panel: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.button,
    gap: spacing.md,
  },
  panelTitle: { ...typography.eyebrow, color: palette.graphite },
});
