/**
 * S-MWB — coach Programs tab home: the master library (search, goal tag,
 * active / archived, weeks x days, filled days, assigned and package counts)
 * and the saved-workouts library (standalone workouts reused as program days).
 * Every number comes from `/v1/coach/programs`.
 * COACH-PROGRAMS-C-M: K3 Style C (planning/MOCKUP3/K3/style-c, C_library): the
 * green top the Meals halves have, white cards, and the page's one button at
 * its foot in every state.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "../../../theme/ThemeProvider";
import {
  colors as palette,
  layout,
  radius,
  schemeCard,
  spacing,
  typography,
} from "../../../theme/tokens";
import { PrimaryButton } from "../../../ui/buttons/PrimaryButton";
import { AndroidKeyboardSpace } from "../../../ui/layout/KeyboardAvoidingView";
import { useScreenInsets } from "../../../ui/layout/Screen";
import { useSearchOnTop } from "../../../ui/layout/keepInView";
import { useProgramList, useSavedWorkouts } from "../../../hooks/usePrograms";
import { useRefreshOnOpen } from "../../../hooks/useRefreshOnOpen";
import type {
  ProgramStatusFilter,
  ProgramSummary,
  SavedWorkout,
} from "../../../api/programsApi";
import { describeProgramFailure } from "../../../utils/programErrors";
import { featureFlags } from "../../../config/featureFlags";
import { useAiEntryStatus } from "../../../components/coach/ai-entry/useAiEntryStatus";
import { mast, useCoachItalic } from "../../client/workouts/workoutStyleC";
import {
  CardsLoading,
  Chip,
  FailureCard,
  OutlineButton,
  PageFoot,
  WeekRing,
  plural,
  weeksByDays,
} from "./ProgramUi";
import type { ProgramsNav } from "./types";
import MealPlansHome from "../meals/MealPlansHome";
import { Masthead, ProgramsTabs, mealStyles, type ProgramsHalf } from "../meals/mealUi";
import { CoachLessonsEntry } from "../CoachLessons";

type Tab = "programs" | "saved";

export default function ProgramsLibraryScreen() {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<ProgramsNav>();
  const [tab, setTab] = useState<Tab>("programs");
  const [query, setQuery] = useState("");
  const search = useSearchOnTop();
  const [goalTag, setGoalTag] = useState<string | null>(null);
  const [status, setStatus] = useState<ProgramStatusFilter>("active");
  const [half, setHalf] = useState<ProgramsHalf>("workouts");
  const clock = useScreenInsets().top;
  const italic = useCoachItalic();

  const programs = useProgramList(query, goalTag, status);
  // U3 (AIB-FINISH-127): shown where Ask AI exists (status route present) in builds with the builder's autosave.
  const aiEntry = useAiEntryStatus();
  const saved = useSavedWorkouts(tab === "saved" ? query : "");

  const programItems = useMemo(
    () => programs.data?.pages.flatMap((p) => p.items) ?? [],
    [programs.data],
  );
  // The goals stand in one line that slides: they keep their place while a filter is read, or the picked one is out of sight.
  const goals = useRef<string[]>([]);
  if (programs.data) goals.current = programs.data.pages[0]?.goal_tags ?? [];
  const goalTags = goals.current;
  const savedItems = useMemo(
    () => saved.data?.pages.flatMap((p) => p.items) ?? [],
    [saved.data],
  );

  // This page stays mounted under its tab, and the builder saves a workout without telling these lists: an empty list is
  // read again each time it comes to the front, and "nothing yet" is not said while that read runs.
  const shown = tab === "saved" ? saved : programs;
  const readEmptyAgain = useRef(() => {});
  readEmptyAgain.current = () => {
    if (half !== "workouts" || !shown.data) return;
    if (shown.data.pages.every((p) => p.items.length === 0)) void shown.refetch({ cancelRefetch: false });
  };
  useRefreshOnOpen(() => readEmptyAgain.current());
  useEffect(() => readEmptyAgain.current(), [tab, half]);

  const programFailure = programs.error
    ? describeProgramFailure(programs.error, "load your programs")
    : null;
  const savedFailure = saved.error
    ? describeProgramFailure(saved.error, "load your saved workouts")
    : null;
  const failure = tab === "saved" ? savedFailure : programFailure;

  if (featureFlags.mealPlansV2 && half !== "workouts") return <MealPlansHome tab={half} onTab={setHalf} />;

  const header = (
    <View style={styles.header}>
      {/* iOS overscroll above the green stays green, never a sand strip. */}
      <View
        style={styles.overscroll}
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        testID="programs-overscroll"
      />
      <Masthead
        title={
          // The Masthead's own title, held where the one word still fits a 320 pt phone.
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.9}
            style={[mealStyles.title, { color: sc.textOnAccent }]}
          >
            Programs
          </Text>
        }
      >
        {featureFlags.mealPlansV2 ? <ProgramsTabs value="workouts" onChange={setHalf} onDark /> : null}
        <View style={styles.pills} accessibilityRole="tablist">
          <Chip
            onDark
            label="Programs"
            selected={tab === "programs"}
            onPress={() => setTab("programs")}
          />
          <Chip
            onDark
            label="Saved workouts"
            selected={tab === "saved"}
            onPress={() => setTab("saved")}
          />
        </View>
        {/* The list starts under the clock's strip, so the search that goes to its top reaches up by the strip's height. */}
        <View
          ref={search.row}
          collapsable={false}
          pointerEvents="box-none"
          style={{ marginTop: spacing.xs - clock, paddingTop: clock }}
        >
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={mast.muted} />
            <TextInput
              {...search.box}
              value={query}
              onChangeText={setQuery}
              placeholder={
                tab === "programs" ? "Search programs" : "Search saved workouts"
              }
              placeholderTextColor={mast.muted}
              accessibilityLabel={
                tab === "programs"
                  ? "Search programs by name"
                  : "Search saved workouts by name"
              }
              style={styles.searchInput}
              maxFontSizeMultiplier={1.5}
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
        </View>
      </Masthead>
      <CoachLessonsEntry />
      {aiEntry.visible && featureFlags.mwbAutosave ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New workout with AI"
          accessibilityHint="Saves a new workout and opens Ask AI to build it"
          onPress={() => navigation.navigate("CoachWorkoutBuilder", { openAi: true })}
          style={({ pressed }) => [styles.aiRow, { borderBottomColor: sc.border }, pressed && styles.pressed]}
        >
          <Ionicons name="sparkles-outline" size={20} color={sc.accentText} />
          <Text style={[styles.aiLabel, { color: sc.textPrimary }]}>New workout with AI</Text>
          <Ionicons name="chevron-forward" size={18} color={sc.textPrimary} />
        </Pressable>
      ) : null}
      {tab === "programs" ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          alwaysBounceHorizontal={false}
          keyboardShouldPersistTaps="handled"
          style={styles.filters}
          contentContainerStyle={styles.filterLine}
          testID="programs-filters"
        >
          <Chip
            label="Active"
            selected={status === "active"}
            onPress={() => setStatus("active")}
          />
          <Chip
            label="Archived"
            selected={status === "archived"}
            onPress={() => setStatus("archived")}
          />
          {goalTags.length > 0 ? (
            <View style={styles.goals} accessibilityLabel="Filter by goal">
              <Chip
                label="All goals"
                selected={goalTag === null}
                onPress={() => setGoalTag(null)}
              />
              {goalTags.map((t) => (
                <Chip
                  key={t}
                  label={t}
                  selected={goalTag === t}
                  onPress={() => setGoalTag(goalTag === t ? null : t)}
                  accessibilityLabel={`Goal ${t}`}
                />
              ))}
            </View>
          ) : null}
        </ScrollView>
      ) : null}
      {failure ? (
        <FailureCard
          failure={failure}
          onRetry={() => shown.refetch()}
          retrying={shown.isRefetching}
        />
      ) : null}
    </View>
  );

  // One list object for both halves: the search box in it keeps the keyboard when the coach changes the half.
  const list = {
    ...search.list,
    keyboardShouldPersistTaps: "handled" as const,
    automaticallyAdjustKeyboardInsets: true,
    ListHeaderComponent: header,
    contentContainerStyle: styles.list,
    // Under the clock's strip and, on iPhone, over the forest block.
    refreshControl: (
      <RefreshControl
        refreshing={shown.isRefetching}
        onRefresh={() => void shown.refetch()}
        tintColor={mast.ink}
        progressViewOffset={clock}
        style={styles.spinner}
      />
    ),
    ListFooterComponent: shown.isFetchingNextPage ? (
      <CardsLoading label="Loading more" cards={1} />
    ) : null,
  };
  const reading = shown.isLoading || shown.isRefetching;
  const NewButton = failure ? OutlineButton : PrimaryButton; // one forest button a page: a failure's Try again is it

  return (
    <View style={[styles.screen, { backgroundColor: sc.bgPrimary }]}>
      <AndroidKeyboardSpace>
        {tab === "saved" ? (
          <FlatList
            {...list}
            data={savedItems}
            keyExtractor={(w) => w.id}
            onEndReached={() => {
              if (saved.hasNextPage && !saved.isFetchingNextPage)
                void saved.fetchNextPage();
            }}
            renderItem={({ item }) => (
              <SavedWorkoutRow
                item={item}
                onPress={() =>
                  navigation.navigate("CoachWorkoutBuilder", { planId: item.id })
                }
              />
            )}
            ListEmptyComponent={
              failure ? null : reading ? (
                <CardsLoading label="Loading saved workouts" />
              ) : (
                <EmptyPanel>
                  {query
                    ? `No saved workouts match "${query}".`
                    : "No saved workouts yet. Build one with New workout, then drop it into any program day."}
                </EmptyPanel>
              )
            }
          />
        ) : (
          <FlatList
            {...list}
            data={programItems}
            keyExtractor={(p) => p.id}
            onEndReached={() => {
              if (programs.hasNextPage && !programs.isFetchingNextPage)
                void programs.fetchNextPage();
            }}
            renderItem={({ item }) => (
              <ProgramCard
                item={item}
                italic={italic}
                onPress={() =>
                  navigation.navigate("ProgramEditor", { programId: item.id })
                }
              />
            )}
            ListEmptyComponent={
              failure ? null : reading ? (
                <CardsLoading label="Loading programs" />
              ) : (
                <EmptyPanel>
                  {query || goalTag
                    ? "No programs match these filters."
                    : status === "archived"
                      ? "No archived programs."
                      : "No programs yet. Create one (for example a 4-week intro), fill the days with workouts, then assign it to clients or add it to a package."}
                </EmptyPanel>
              )
            }
          />
        )}
      </AndroidKeyboardSpace>
      <PageFoot>
        {tab === "programs" ? (
          <NewButton
            label="New program"
            onPress={() => navigation.navigate("ProgramForm")}
            accessibilityHint="Create a program you can reuse for every client"
          />
        ) : (
          <NewButton
            label="New workout"
            onPress={() => navigation.navigate("CoachWorkoutBuilder")}
            accessibilityHint="Build a standalone workout you can drop into any program day"
          />
        )}
      </PageFoot>
    </View>
  );
}

/** Today's sentence on the scheme's panel, as the Meals halves say theirs (FirstCard). */
function EmptyPanel({ children }: { children: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[styles.panel, schemeCard]}>
      <Text style={[typography.body, { color: sc.textPrimary }]}>{children}</Text>
    </View>
  );
}

/** Under this width at normal text, a long word of a name would break beside the ring: the ring stands over the words. */
const NAME_ROOM = 130;

/** K3 C_templates' card: the ring or disc, a serif name with its lines, the chevron. */
function LibraryCard({
  mark,
  name,
  label,
  hint,
  onPress,
  children,
}: {
  mark: React.ReactNode;
  name: string;
  label: string;
  hint: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const beside = 2 * (layout.gutter + spacing.lg + CARD_GAP) + MARK + CHEVRON;
  const over = (width - beside) / fontScale < NAME_ROOM;
  const chevron = <Ionicons name="chevron-forward" size={CHEVRON} color={sc.textPrimary} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        over && styles.cardOver,
        { backgroundColor: sc.bgSurface, borderColor: sc.border },
        pressed && { opacity: 0.85 },
      ]}
    >
      {over ? <View style={styles.markRow}>{mark}{chevron}</View> : mark}
      <View style={styles.words}>
        <Text
          style={[styles.name, { color: sc.textPrimary }]}
          numberOfLines={2}
          maxFontSizeMultiplier={1.8}
        >
          {name}
        </Text>
        {children}
      </View>
      {over ? null : chevron}
    </Pressable>
  );
}

function ProgramCard({
  item,
  italic,
  onPress,
}: {
  item: ProgramSummary;
  /** The coach's own words are in Cormorant italic once its face has loaded (useCoachItalic). */
  italic: StyleProp<TextStyle>;
  onPress: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const slots = item.weeks * 7;
  const note = item.description?.trim();
  const label = [
    item.name,
    item.goal_tag ? `goal ${item.goal_tag}` : null,
    weeksByDays(item.weeks, item.days_per_week),
    `${item.filled_days} workouts`,
    plural(item.assigned_count, "client assigned", "clients assigned"),
    plural(item.package_count, "package", "packages"),
    item.is_regime ? "named regime" : null,
    item.can_edit ? null : "read only",
    note,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <LibraryCard
      mark={<WeekRing weeks={item.weeks} />}
      name={
        item.is_regime && item.regime_display_name
          ? item.regime_display_name
          : item.name
      }
      label={label}
      hint="Opens the program"
      onPress={onPress}
    >
      {item.goal_tag || item.is_regime || !item.can_edit ? (
        <View style={styles.tags}>
          {item.goal_tag ? <Tag text={item.goal_tag} /> : null}
          {item.is_regime ? <Tag text="Regime" /> : null}
          {!item.can_edit ? <Tag text="Team, read only" /> : null}
        </View>
      ) : null}
      <Text style={styles.meta}>
        {weeksByDays(item.weeks, item.days_per_week)} · {item.filled_days} of{" "}
        {slots} days filled
      </Text>
      <Text style={styles.meta}>
        {plural(item.assigned_count, "client", "clients")} assigned · in{" "}
        {plural(item.package_count, "package", "packages")}
      </Text>
      {note ? (
        <Text
          style={[styles.note, italic, { color: sc.textPrimary }]}
          numberOfLines={2}
          maxFontSizeMultiplier={1.8}
        >
          {note}
        </Text>
      ) : null}
    </LibraryCard>
  );
}

function SavedWorkoutRow({
  item,
  onPress,
}: {
  item: SavedWorkout;
  onPress: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const minutes = item.duration_estimate_minutes
    ? ` · about ${item.duration_estimate_minutes} min`
    : "";
  return (
    <LibraryCard
      mark={
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.disc, { backgroundColor: sc.surface.sage }]}
        >
          <Ionicons name="barbell-outline" size={22} color={sc.accentText} />
        </View>
      }
      name={item.name}
      label={`${item.name}, ${item.type}, ${plural(item.exercise_count, "exercise", "exercises")}${minutes}`}
      hint="Opens the workout builder"
      onPress={onPress}
    >
      <Text style={styles.meta}>
        {item.type} · {plural(item.exercise_count, "exercise", "exercises")}
        {minutes}
      </Text>
    </LibraryCard>
  );
}

// REDO-COACH-133: tags read as quiet small-caps text, not tinted chips
// (no category-coded fills).
function Tag({ text }: { text: string }) {
  return <Text style={styles.tagText}>{text}</Text>;
}

const MARK = 48;
const CHEVRON = 18;
const CARD_GAP = 14;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The space between cards is under each card, not a gap of the list: the list's own spacers would count a gap twice.
  list: { paddingHorizontal: layout.gutter, paddingBottom: spacing.md },
  header: { gap: spacing.md, paddingBottom: spacing.md },
  overscroll: {
    position: "absolute",
    left: -layout.gutter,
    right: -layout.gutter,
    top: -1000,
    height: 1000,
    backgroundColor: mast.ground,
  },
  spinner: { zIndex: 1 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 10 },
  // C_library rows 331-425: the field on the green.
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: radius.input,
    borderColor: mast.line,
    backgroundColor: mast.field,
  },
  searchInput: {
    flex: 1,
    fontFamily: typography.body.fontFamily,
    fontSize: 16,
    paddingVertical: 10,
    color: mast.ink,
  },
  // C_empty rows 1110-1220.
  aiRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: layout.rowMinHeight,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  aiLabel: { ...typography.bodyMd, flex: 1 },
  filters: { marginHorizontal: -layout.gutter, flexGrow: 0 },
  filterLine: { paddingHorizontal: layout.gutter, gap: spacing.sm },
  goals: { flexDirection: "row", gap: spacing.sm, marginLeft: spacing.sm },
  panel: { borderRadius: radius.card, padding: spacing.lg },
  // C_library rows 482-728: a white card, the ring at the left, 14 pt to the words.
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: CARD_GAP,
    marginBottom: spacing.md,
    padding: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
  },
  cardOver: { flexDirection: "column", alignItems: "stretch", gap: spacing.sm },
  markRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  disc: {
    width: MARK,
    height: MARK,
    borderRadius: radius.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  words: { flexGrow: 1, flexShrink: 1, gap: spacing.xs },
  name: { ...typography.h2 },
  tags: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.md, rowGap: spacing.xs },
  tagText: { ...typography.eyebrow, color: palette.graphite },
  meta: { ...typography.bodySmall, lineHeight: 20, color: palette.graphite },
  note: { fontFamily: typography.h2.fontFamily, fontSize: 18, lineHeight: 23 },
  pressed: { opacity: 0.6 },
});
