/**
 * S-MWB — assign one program to many clients from a start date. Each client
 * gets their own copy (later edits to the master never rewrite a client's
 * plan). The request runs in chunks of 50; every client gets a visible result
 * (assigned, already on it, or failed with the reason) and failed clients can
 * be retried with the same request key, so nobody is ever assigned twice.
 *
 * One request key per logical intent (program, start date, repeat choice):
 * changing the date or the repeat switch starts a new intent with a fresh key
 * and clears the old results; a run that ends with no failures retires its
 * key, so the next press is a new assignment rather than a replay of the old
 * one. Only "Retry N failed" (and a re-press while failures are showing)
 * reuses the key, which is what makes a lost response safe to retry.
 * COACH-BUILDS: whoever has it from a run of this intent is never sent again, so
 * after a clean run only Done is left, until another client or date is chosen.
 *
 * STYLE-LOGGING-M: K3 Style C, its own frame C_assign (planning/MOCKUP3/K3/style-c/C_assign_*.png): the route's bar
 * and a deep forest masthead holding the start date (pills, the typed date, its lines and the repeat switch), the
 * clients on the page as hairline rows with a round check, and Assign pinned at the foot. Look only: every request,
 * key, word and control is main's; ProgramUi's parts stay as they are for the other Programs screens.
 *
 * REFINE-987 (round 2, toward C_assign) from data the phone already reads: the program's length under the bar
 * (useProgram); "First week", "Starts {day}" and the first week's seven days from the chosen start (a day holds a
 * workout when a week_index 0 day sits on its day_index: the server places a day at start + week_index * 7 +
 * day_index), display only; "{N} selected"; each client's initial; "Already on this program" from every page of
 * useProgramAssignees (an assignee with completed < workouts: the server's already_assigned rule); the foot line with
 * the end day by the server's end_date rule. What the screen sends, its key and every control stay main's.
 *
 * SEVERAL-GIVE-M: opened with `clientIds` (the client list's picking) it shows these clients, ticked, with "Show all
 * clients" under them, and the press opens the results page that is the same for everything given to several.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StackActions } from "@react-navigation/native";
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { useTheme } from "../../../theme/ThemeProvider";
import {
  layout,
  lightTokens,
  radius,
  spacing,
  typography,
  type SemanticTokens,
} from "../../../theme/tokens";
import { MastheadBand, mast } from "../../client/workouts/workoutStyleC";
import { DayMark, type DayState } from "../../../ui/charts/StyleCMarks";
import { DAY_LABELS } from "../../client/habits/constants";
import { AndroidKeyboardSpace } from "../../../ui/layout/KeyboardAvoidingView";
import { useSearchOnTop } from "../../../ui/layout/keepInView";
import { TRAIN_COPY } from "../../client/train/TrainToday";
import {
  BulkAssignResult,
  type ProgramDay,
  chunkClientIds,
  isValidIsoDate,
  nextMonday,
  programsApi,
  toIsoDate,
} from "../../../api/programsApi";
import {
  useAssignableClients,
  useInvalidatePrograms,
  useProgram,
  useProgramAssignees,
} from "../../../hooks/usePrograms";
import {
  bulkResultCopy,
  describeProgramFailure,
  ProgramFailure,
} from "../../../utils/programErrors";
import { isoToTypedDate, typeDate, typedDateToIso } from "../../../utils/date";
import { generateIdempotencyKey } from "../../../utils/idempotency";
import { startGiving, whyRefused } from "../several/giving";
import { LEFT, clientsWord, usePickedNames } from "../several/several";
import { FailureBox, LoadingRow, SmallButton, plural } from "./ProgramUi";
import type { ProgramsScreenProps } from "./types";
import { assignmentDay } from "../../../utils/workout/workoutDay";
import { alsoOn, alsoOnLine, useProgramsOf } from "./alsoOn";

export default function ProgramAssignScreen({
  route,
  navigation,
}: ProgramsScreenProps<"ProgramAssign">) {
  const { programId, clientIds } = route.params;
  const { colors, semanticColors } = useTheme();
  // The default theme's light tokens when a theme carries none (ThemeProvider's default context is built from them).
  const sc = semanticColors ?? lightTokens;
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const invalidate = useInvalidatePrograms();
  const program = useProgram(programId);
  const clients = useAssignableClients(clientIds ? { staleTime: 0 } : undefined);
  // The coach's own clients on this program, every page (tenant-scoped on the server). Absent only in test mocks of
  // usePrograms written before this read (programsFixRound.test.tsx:39), as semanticColors above.
  const assignees = useProgramAssignees?.(programId);
  const morePages = !!assignees?.hasNextPage && !assignees.isFetchingNextPage;
  const fetchNextPage = assignees?.fetchNextPage;
  useEffect(() => {
    if (morePages) void fetchNextPage?.();
  }, [morePages, fetchNextPage]);
  const assigneePages = assignees?.data?.pages;
  const assigneesDone = !!assigneePages && !assignees?.isError && !assignees?.hasNextPage;
  // C_assign rows 1174-1199: a client with a copy still open (the server answers already_assigned for them).
  const already = useMemo(
    () =>
      new Set(
        assigneesDone
          ? (assigneePages ?? []).flatMap((p) => p.items).filter((i) => i.completed < i.workouts).map((i) => i.client_id)
          : [],
      ),
    [assigneesDone, assigneePages],
  );
  const [query, setQuery] = useState("");
  const search = useSearchOnTop();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(clientIds));
  const [everyone, setEveryone] = useState(!clientIds);
  const given = useRef(false);
  const pickedName = usePickedNames(clientIds ? Array.from(selected) : [], true);
  // Who left the list since the picking: named, not counted and not asked for.
  const left = clientIds && clients.data && clients.isFetchedAfterMount && !clients.isError
    ? clientIds.filter((id) => selected.has(id) && !clients.data.some((c) => c.id === id)) : [];
  const count = selected.size - left.length;
  // What stands in the box, "10/05/2026", and the day it names, "2026-10-05" (empty while it is no real date).
  const [typed, setTyped] = useState(() =>
    isoToTypedDate(toIsoDate(nextMonday(new Date()))),
  );
  const startDate = typedDateToIso(typed) ?? "";
  const [allowRepeat, setAllowRepeat] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [results, setResults] = useState<Map<string, BulkAssignResult>>(
    new Map(),
  );
  const [failure, setFailure] = useState<ProgramFailure | null>(null);
  const keyRef = useRef(generateIdempotencyKey());
  const intent = `${programId}|${startDate}|${allowRepeat ? "repeat" : "once"}`;
  const intentRef = useRef(intent);

  useEffect(() => {
    if (intentRef.current === intent) return;
    intentRef.current = intent;
    keyRef.current = generateIdempotencyKey();
    setResults(new Map());
    setProgress(null);
    setFailure(null);
  }, [intent]);

  useEffect(() => {
    navigation.setOptions({
      title: program.data ? `Assign ${program.data.name}` : "Assign program",
    });
  }, [navigation, program.data]);

  const all = useMemo(
    () => (clients.data ?? []).filter((c) => everyone || clientIds?.includes(c.id)),
    [clients.data, everyone, clientIds],
  );
  const nameById = useMemo(
    () => new Map(all.map((c) => [c.id, c.name])),
    [all],
  );
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q === ""
      ? all
      : all.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q),
        );
  }, [all, query]);

  const dateOk = isValidIsoDate(startDate);
  const today = new Date();
  const quickDates = [
    { label: "Today", value: toIsoDate(today) },
    {
      label: "Tomorrow",
      value: toIsoDate(
        new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1),
      ),
    },
    { label: "Next Monday", value: toIsoDate(nextMonday(today)) },
  ];
  // SUNDAY-PILLS-M: on a Sunday Tomorrow and Next Monday share a date, so one pill is chosen: the tapped one while its
  // date is the start date, else the last pill with that date (Next Monday by default). The date sent stays startDate.
  const [tappedPill, setTappedPill] = useState<string | null>(null);
  const chosenPill =
    quickDates.find((d) => d.label === tappedPill && d.value === startDate)?.label ??
    quickDates.filter((d) => d.value === startDate).pop()?.label;

  const failedIds = useMemo(
    () =>
      Array.from(results.values())
        .filter((r) => r.status === "failed")
        .map((r) => r.client_id),
    [results],
  );

  /** The ticked that Assign would send: not who has it from a run with this date. Empty once all went well. */
  const toSend = useMemo(
    () =>
      Array.from(selected).filter((id) => {
        const r = results.get(id);
        return !r || r.status === "failed";
      }),
    [selected, results],
  );

  // REAL-MENDS-1: who already trains another program in these weeks is said here, before it is given. Not of a client who
  // would get nothing, as this program is on the plan already.
  const getting = toSend.filter((id) => allowRepeat || !already.has(id));
  const plans = useProgramsOf(toSend);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    visible.length > 0 && visible.every((c) => selected.has(c.id));
  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach((c) => next.delete(c.id));
      else visible.forEach((c) => next.add(c.id));
      return next;
    });
  };

  const assign = async (ids: string[]) => {
    if (running || ids.length === 0 || !dateOk) return;
    setRunning(true);
    setFailure(null);
    const chunks = chunkClientIds(ids);
    setProgress({ done: 0, total: ids.length });
    let done = 0;
    let anyFailed = false;
    try {
      for (const chunk of chunks) {
        try {
          const res = await programsApi.assign(
            programId,
            {
              client_ids: chunk,
              start_date: startDate,
              allow_repeat: allowRepeat || undefined,
            },
            keyRef.current,
          );
          if (res.results.some((r) => r.status === "failed")) anyFailed = true;
          setResults((prev) => {
            const next = new Map(prev);
            res.results.forEach((r) => next.set(r.client_id, r));
            return next;
          });
        } catch (err) {
          anyFailed = true;
          const f = describeProgramFailure(err, "assign the program");
          // The whole chunk was refused (or never reached the server): mark
          // each client failed with the same reason so Retry failed covers it.
          setResults((prev) => {
            const next = new Map(prev);
            chunk.forEach((id) =>
              next.set(id, {
                client_id: id,
                status: "failed",
                code: f.code ?? undefined,
                message: f.message,
              }),
            );
            return next;
          });
          if (!f.reference) {
            setFailure(f);
            break; // a known whole-request refusal (archived, empty program) applies to every chunk
          }
        }
        done += chunk.length;
        setProgress({ done, total: ids.length });
      }
    } finally {
      // A clean run retires its key: the next press is a new assignment.
      // Any failed or unknown outcome keeps it so a retry replays safely.
      if (!anyFailed) keyRef.current = generateIdempotencyKey();
      setRunning(false);
      plans.again();
      await invalidate();
    }
  };

  const nameOf = (id: string) => pickedName([id])[0] ?? nameById.get(id) ?? clientsWord(1);
  /** The picked clients: the run and its results stand on a page of their own, in the place of this one. */
  const give = () => {
    if (given.current || count === 0 || !dateOk) return;
    given.current = true;
    const key = keyRef.current;
    const run = startGiving({
      name: program.data?.name ?? "Program",
      from: startDate,
      people: Array.from(selected, (id) => ({ id, name: nameOf(id) })),
      had: Object.fromEntries(left.map((id) => [id, LEFT])),
      send: (ids) => programsApi.assign(programId, { client_ids: ids, start_date: startDate, allow_repeat: allowRepeat || undefined }, key),
      refusal: (err) => whyRefused(err, "assign the program"),
      after: () => void invalidate(),
    });
    navigation.dispatch(StackActions.replace("SeveralGiven", { run }));
  };

  // LO-987R1 C1: the band is forest over the forest route bar while the screen loads, too.
  if (clients.isLoading || program.isLoading)
    return (
      <>
        <MastheadBand color={mast.ground} />
        <LoadingRow label="Loading clients" />
      </>
    );

  const summary = summarise(results);
  const open = toSend.length - left.length; // `left` only comes with picked clients, whose run has a page of its own
  const ran = !running && summary.total > 0 && Array.from(selected).every((id) => results.has(id)); // everyone ticked has an answer
  const finished = !running && summary.total > 0 && failedIds.length === 0 && open === 0;
  const assignDisabled = running || (open === 0 && !finished) || !dateOk;
  const assignLabel = running
    ? "Assigning"
    : finished
      ? "Done"
      : `Assign to ${plural(open, "client", "clients")}`;
  const onAssign = () => {
    if (finished) navigation.goBack();
    else if (clientIds) give();
    else void assign(toSend);
  };
  const selectLabel = allVisibleSelected
    ? "Clear shown"
    : `Select all shown (${visible.length})`;
  const detail = program.data;
  const week = dateOk ? firstWeek(startDate, detail?.days) : [];
  const footLine = dateOk ? copyLine(startDate, detail?.days) : null;
  const lastDay = dateOk ? lastDayOf(startDate, detail?.days) : null;
  const also = (id: string) => (dateOk && getting.includes(id) ? alsoOn(plans.programs.get(id), startDate, lastDay) : undefined);
  const alsoLine = dateOk && !running
    ? alsoOnLine(getting.map((id) => ({ name: nameOf(id), programs: plans.programs.get(id) })), startDate, lastDay) : null;

  return (
    <View style={styles.screen}>
      <MastheadBand color={mast.ground} />
      <AndroidKeyboardSpace><FlatList
        {...search.list}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={visible}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View>
            {/* C_assign rows 200-661: the start date on the masthead, under the route's forest bar. */}
            <View style={styles.masthead}>
              {/* C_assign cap rows 156-175: the program's length under the bar's title. */}
              {detail?.weeks ? (
                <Text style={styles.length}>
                  {`${plural(detail.weeks, "week", "weeks")} · ${plural(detail.days_per_week, "day", "days")} a week`}
                </Text>
              ) : null}
              {dateOk ? (
                <View style={styles.first}>
                  {/* Rows 210-290: the eyebrow over the serif start day; rows 318-415: the first week, display only. */}
                  <Text style={styles.firstHead}>First week</Text>
                  <Text style={styles.starts}>{`Starts ${dayOf(startDate, 0).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`}</Text>
                  {/* DayMark reads the theme's semantic tokens: absent only in test mocks, as semanticColors above. */}
                  {semanticColors ? (
                  <View testID="assign-strip" style={styles.strip}>
                    {week.map((d, i) => (
                      <View key={i} style={styles.stripDay}>
                        <Text style={styles.stripLetter} importantForAccessibility="no" aria-hidden>
                          {d.letter}
                        </Text>
                        <DayMark onDark state={d.state} day={d.num} label={d.label} testID={`assign-day-${i}`} />
                      </View>
                    ))}
                  </View>
                  ) : null}
                </View>
              ) : null}
              <Text accessibilityRole="header" style={styles.mastHead}>
                Start date
              </Text>
              <View style={styles.row}>
                {quickDates.map((d) => {
                  const chosen = d.label === chosenPill;
                  return (
                    <Pressable
                      key={d.label}
                      accessibilityRole="button"
                      accessibilityLabel={d.label}
                      accessibilityState={{ selected: chosen }}
                      onPress={() => {
                        if (running) return;
                        setTappedPill(d.label);
                        setTyped(isoToTypedDate(d.value));
                      }}
                      style={[styles.pill, chosen && styles.pillChosen]}
                    >
                      <Text style={[styles.pillText, chosen && styles.pillTextChosen]}>
                        {d.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                value={typed}
                onChangeText={(text) => {
                  setTappedPill(null);
                  setTyped((prev) => typeDate(text, prev));
                }}
                editable={!running}
                placeholder="MM/DD/YYYY"
                placeholderTextColor={mast.muted}
                accessibilityLabel="Start date, month, day, year"
                keyboardType="number-pad"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={10}
                style={[styles.dateInput, !dateOk && styles.dateInputInvalid]}
              />
              {!dateOk ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[styles.help, { color: mast.ink }]}
                >
                  Enter a real date as month, day, year, for example{" "}
                  {isoToTypedDate(quickDates[2].value)}.
                </Text>
              ) : null}
              <View style={styles.switchRow}>
                <Switch
                  value={allowRepeat}
                  onValueChange={setAllowRepeat}
                  disabled={running}
                  trackColor={{ false: mast.line, true: mast.chosen }}
                  thumbColor={sc.textOnAccent}
                  ios_backgroundColor={mast.line}
                  accessibilityLabel="Assign again to clients already on this program"
                />
                <Text style={[styles.help, { color: mast.ink, flex: 1 }]}>
                  Assign again to clients already on this program (a second run)
                </Text>
              </View>
            </View>

            <View style={styles.section}>
              {clients.error ? (
                <FailureBox
                  failure={describeProgramFailure(
                    clients.error,
                    "load your clients",
                  )}
                  onRetry={() => clients.refetch()}
                />
              ) : null}
              {/* C_assign rows 726-745: the section head with Select all at its right. */}
              <View style={styles.headRow}>
                <Text accessibilityRole="header" style={styles.pageHead}>
                  {ran ? summaryLine(summary) : `${count} selected`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={selectLabel}
                  accessibilityState={{ disabled: visible.length === 0 }}
                  disabled={visible.length === 0}
                  onPress={toggleAllVisible}
                  style={({ pressed }) => [styles.link, pressed && styles.pressed]}
                >
                  <Text style={[styles.linkText, visible.length === 0 && { color: sc.textMuted }]}>
                    {selectLabel}
                  </Text>
                </Pressable>
              </View>
              <View ref={search.row} style={styles.searchField}>
                <Ionicons
                  name="search"
                  size={18}
                  color={sc.textMuted}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <TextInput
                  {...search.box}
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search clients"
                  placeholderTextColor={sc.textMuted}
                  accessibilityLabel="Search clients by name or email"
                  style={styles.searchInput}
                />
              </View>
              {left.length ? (
                <View testID="assign-left">
                  {left.map((id) => (
                    <View key={id} accessible style={styles.left}>
                      <Text style={styles.clientName}>{nameOf(id)}</Text>
                      <Text style={styles.clientSub}>{LEFT}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const r = results.get(item.id);
          const isSel = selected.has(item.id);
          // A run's result for this client wins over the line.
          const on = !r && already.has(item.id);
          const other = r ? undefined : also(item.id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSel }}
              accessibilityLabel={`${item.name}${r ? `, ${resultLabel(r)}` : on ? `, ${ALREADY}` : ""}${other ? `, ${other}` : ""}`}
              onPress={() => toggle(item.id)}
              style={styles.client}
            >
              {/* C_assign cols 48-119: the sage disc with the name's initial in serif, not read aloud. */}
              <MonogramBadge personId={item.id} name={item.name} tile={styles.initial}>
                <View
                  testID="assign-initial"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={styles.initial}
                >
                  <Text style={styles.initialText}>{item.name.trim().charAt(0).toUpperCase()}</Text>
                </View>
              </MonogramBadge>
              <View style={{ flex: 1 }}>
                <Text style={styles.clientName}>
                  {nameById.get(item.id) ?? item.name}
                </Text>
                {item.email ? (
                  <Text style={styles.clientSub}>{item.email}</Text>
                ) : null}
                {on ? <Text style={styles.clientSub}>{ALREADY}</Text> : null}
                {other ? <Text style={styles.clientSub}>{other}</Text> : null}
                {r ? (
                  <Text
                    style={[
                      styles.result,
                      {
                        color:
                          r.status === "failed"
                            ? colors.error
                            : r.status === "assigned"
                              ? colors.success
                              : colors.textSecondary,
                      },
                    ]}
                  >
                    {resultLabel(r)}
                  </Text>
                ) : null}
              </View>
              {/* C_assign cols 680-731: the round check at the right, forest when chosen. */}
              <Ionicons
                name={isSel ? "checkmark-circle" : "ellipse-outline"}
                size={32}
                color={isSel ? sc.accent : sc.textMuted}
              />
            </Pressable>
          );
        }}
        ListFooterComponent={everyone || clients.error ? null : (
          <View style={styles.showAll}>
            <SmallButton label="Show all clients" onPress={() => setEveryone(true)} />
          </View>
        )}
        ListEmptyComponent={
          clients.error ? null : (
            <Text style={[styles.help, styles.empty]}>
              {query
                ? `No clients match "${query}".`
                : "No active clients yet. Invite clients from the Clients tab."}
            </Text>
          )
        }
      /></AndroidKeyboardSpace>
      {/* C_assign rows 1449-1603: the run's line, then the one forest Assign pinned at the foot. */}
      <View style={styles.foot}>
        {failure ? <FailureBox failure={failure} /> : null}
        {progress ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.help, styles.progress]}
          >
            {running
              ? `Assigning ${progress.done} of ${progress.total}`
              : summaryLine(summary)}
          </Text>
        ) : null}
        {failedIds.length > 0 && !running ? (
          <SmallButton
            label={`Retry ${failedIds.length} failed`}
            onPress={() => void assign(failedIds)}
            accessibilityHint="Retries only the clients that failed, with the same request key"
          />
        ) : null}
        {alsoLine ? <Text testID="assign-also" accessibilityLiveRegion="polite" style={[styles.help, styles.progress]}>{alsoLine}</Text> : null}
        {/* C_assign rows 1450-1469: the copy line with the end day, over Assign. */}
        {footLine ? <Text style={[styles.help, styles.progress]}>{footLine}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={assignLabel}
          accessibilityState={{ disabled: assignDisabled }}
          disabled={assignDisabled}
          onPress={onAssign}
          style={({ pressed }) => [
            styles.primary,
            assignDisabled && styles.primaryDisabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.primaryText, assignDisabled && styles.primaryTextDisabled]}>
            {assignLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const ALREADY = "Already on this program";

/** Day `n` after the start (YYYY-MM-DD, valid), on the phone's calendar. */
function dayOf(start: string, n: number): Date {
  const [y, m, d] = start.split("-").map(Number);
  return new Date(y, m - 1, d + n);
}

/** "Mon, Jan 11". */
const shortDay = (start: string, n = 0): string =>
  dayOf(start, n).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/** The first seven days from the start: a day holds a workout when a week_index 0 day sits on its day_index. */
function firstWeek(start: string, days: ProgramDay[] | undefined) {
  const held = new Set((days ?? []).filter((x) => x.week_index === 0).map((x) => x.day_index));
  return Array.from({ length: 7 }, (_, i) => {
    const d = dayOf(start, i);
    const has = held.has(i);
    // The start day holding a workout is drawn as the leaf ring (C_assign "19", rows 348-415).
    const state: DayState = has ? (i === 0 ? "today" : "planned") : "rest";
    const label = `${d.toLocaleDateString("en-US", { weekday: "long" })} ${d.getDate()}, ${has ? TRAIN_COPY.day.planned : TRAIN_COPY.day.rest}`;
    return { letter: DAY_LABELS[(d.getDay() + 6) % 7], num: d.getDate(), state, label };
  });
}

/** The last day placed (the largest week_index * 7 + day_index), the server's end_date; null while the days are not known. */
const lastDayOf = (start: string, days: ProgramDay[] | undefined): string | null =>
  days?.length ? toIsoDate(dayOf(start, Math.max(...days.map((x) => x.week_index * 7 + x.day_index)))) : null;

/** The foot line, with the end day. */
function copyLine(start: string, days: ProgramDay[] | undefined): string {
  const last = lastDayOf(start, days);
  return `Each client gets their own copy.${last ? ` Ends ${shortDay(last)}.` : ""}`;
}

function resultLabel(r: BulkAssignResult): string {
  if (r.status === "assigned") {
    const span =
      r.first_scheduled_for && r.last_scheduled_for
        ? `, ${shortDay(assignmentDay(r.first_scheduled_for))} to ${shortDay(assignmentDay(r.last_scheduled_for))}`
        : "";
    return `${r.replayed ? "Assigned (earlier attempt)" : "Assigned"}${r.workouts ? `: ${plural(r.workouts, "workout", "workouts")}` : ""}${span}`;
  }
  if (r.status === "already_assigned")
    return bulkResultCopy("program_already_assigned", r.message);
  return bulkResultCopy(r.code, r.message);
}

function summarise(results: Map<string, BulkAssignResult>) {
  let assigned = 0;
  let replayed = 0;
  let already = 0;
  let failed = 0;
  results.forEach((r) => {
    if (r.status === "assigned" && r.replayed) replayed += 1;
    else if (r.status === "assigned") assigned += 1;
    else if (r.status === "already_assigned") already += 1;
    else failed += 1;
  });
  return { total: results.size, assigned, replayed, already, failed };
}

/** Rows confirmed from an earlier attempt are counted on their own; a number of zero is not written. */
function summaryLine(s: ReturnType<typeof summarise>): string {
  const parts = [
    [s.assigned, "assigned"],
    [s.replayed, "confirmed from an earlier attempt"],
    [s.already, "already on it"],
    [s.failed, "failed"],
  ].flatMap(([n, words]) => (n ? `${n} ${words}` : []));
  return parts.join(" · ");
}

// K3 C_assign's look from the theme and the kit. The two heads keep main's case (an uppercase eyebrow would change
// the words), so they take the caption role, the nearest mixed-case role to the drawn eyebrow, in its place and colour.
function makeStyles(sc: SemanticTokens) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: sc.bgPrimary },
    list: { flex: 1 },
    listContent: { paddingBottom: spacing.xl },
    // C_assign rows 200-661: deep forest, 24 pt bottom corners (col 10 ends at row 642), the 24 pt gutter.
    masthead: {
      backgroundColor: mast.ground,
      borderBottomLeftRadius: radius.sheet,
      borderBottomRightRadius: radius.sheet,
      paddingHorizontal: layout.gutter,
      paddingTop: spacing.md,
      // rows 634-661: 14 pt under the last control.
      paddingBottom: 14,
      gap: spacing.sm,
    },
    // Main's "Start date" head over the pills: the caption role, muted ink on forest (main's case).
    mastHead: { ...typography.caption, color: mast.muted },
    // "6 weeks · 4 days a week" (cap rows 156-175): Inter 14, muted on forest.
    length: { ...typography.bodySmall, color: mast.muted },
    first: { gap: spacing.xs },
    // "FIRST WEEK" (cap rows 210-225): the eyebrow, muted on forest.
    firstHead: { ...typography.eyebrow, color: mast.muted },
    // "Starts Monday, October 19" (S cap rows 247-278): Cormorant 24 in the masthead ink.
    starts: { ...typography.h2, color: mast.ink },
    // Rows 318-415: seven columns, the letter over its 36 pt mark.
    strip: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm, marginBottom: spacing.xs },
    stripDay: { alignItems: "center", gap: 6, minWidth: 36 },
    stripLetter: { ...typography.caption, color: mast.muted },
    row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    // C_assign rows 442-529: 44 pt pills, a 1 pt frame line (drawn #627669; mast.line, data.frameOnDark, is the nearest
    // token, one shade lighter: LO-987R1 N2), 16 pt in from each end (cols 48-79).
    pill: {
      minHeight: layout.touchMin,
      minWidth: layout.touchMin,
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderRadius: radius.chip,
      borderWidth: 1,
      borderColor: mast.line,
    },
    // The chosen date is filled leaf with deep text (cols 418-655, #A3C46A).
    pillChosen: { backgroundColor: mast.chosen, borderColor: mast.chosen },
    // "Today" (T cap rows 473-493, 21 px): 14 pt.
    pillText: { ...typography.bodySmall, color: mast.ink },
    pillTextChosen: { color: mast.ground },
    // The typed date in C_picker's field on forest (rows 204-295): forest fill, frame line, 12 pt corners.
    dateInput: {
      ...typography.body,
      lineHeight: undefined, // an iPhone draws a box's text at the foot of a line height
      minHeight: layout.touchMin,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: mast.line,
      backgroundColor: mast.field,
      color: mast.ink,
    },
    // Red on forest fails contrast (2.2:1); an invalid date takes a 2 pt edge in the masthead ink.
    dateInputInvalid: { borderWidth: 2, borderColor: mast.ink },
    help: { ...typography.bodySmall },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: layout.touchMin,
    },
    // The page part: the 24 pt gutter, 18 pt under the masthead (rows 661-728).
    section: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, gap: spacing.sm },
    headRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
      minHeight: layout.touchMin,
    },
    // "10 SELECTED" (cap rows 728-743): the eyebrow, muted ink.
    pageHead: { ...typography.eyebrow, color: sc.textMuted, flexShrink: 1 },
    // "Select all 100" (rows 726-745): the forest link at the right, in a 44 pt target.
    link: { minHeight: layout.touchMin, justifyContent: "center" },
    linkText: { ...typography.bodySmall, fontFamily: typography.micro.fontFamily, fontWeight: "600", color: sc.accentText },
    pressed: { opacity: 0.8 },
    // C_assign rows 794-881: the light field, a 1 pt line, 12 pt corners, 44 pt, the search glyph at cols 79-104.
    searchField: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      minHeight: layout.touchMin,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: sc.border,
      backgroundColor: sc.bgSurface,
    },
    searchInput: { ...typography.body, lineHeight: undefined, flex: 1, minHeight: layout.touchMin, color: sc.textPrimary },
    // C_assign rows 883-1331: 56 pt hairline rows on the gutter, no box, the check at the right.
    client: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      minHeight: layout.rowMinHeight,
      marginHorizontal: layout.gutter,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: sc.border,
    },
    // C_assign cols 48-119: a 36 pt sage disc, the initial in serif.
    initial: {
      width: 36,
      height: 36,
      borderRadius: radius.chip,
      backgroundColor: sc.surface.sage,
      alignItems: "center",
      justifyContent: "center",
    },
    initialText: { ...typography.h3, color: sc.data.forest },
    // "Jordan" (J cap rows 924-947): Inter 17.
    clientName: { ...typography.h4, color: sc.textPrimary },
    // "Already on this program" (rows 1174-1199): the muted line under the name.
    clientSub: { ...typography.bodySmall, color: sc.textMuted },
    result: { ...typography.bodySmall, marginTop: 2 },
    left: { paddingVertical: spacing.sm },
    showAll: { alignItems: "flex-start", paddingHorizontal: layout.gutter, paddingTop: spacing.md },
    empty: { color: sc.textMuted, textAlign: "center", paddingVertical: spacing.xl, paddingHorizontal: layout.gutter },
    // The pinned foot: 12 pt above, the gutter at the sides and under it (Screen's foot when the tab bar owns the edge).
    foot: {
      paddingHorizontal: layout.gutter,
      paddingTop: layout.footerTopGap,
      paddingBottom: layout.gutter,
      gap: layout.footerItemGap,
      backgroundColor: sc.bgPrimary,
    },
    // The drawn line over the button (rows 1449-1475): centred.
    progress: { color: sc.textPrimary, textAlign: "center" },
    // C_assign rows 1496-1603: one forest button, 54 pt, 12 pt corners; the app's primary label.
    primary: {
      minHeight: layout.buttonHeight,
      borderRadius: radius.button,
      backgroundColor: sc.accent,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
    },
    primaryDisabled: { backgroundColor: sc.disabledBg },
    primaryText: { ...typography.bodyMd, color: sc.textOnAccent, textAlign: "center" },
    primaryTextDisabled: { color: sc.textOnDisabled },
  });
}
