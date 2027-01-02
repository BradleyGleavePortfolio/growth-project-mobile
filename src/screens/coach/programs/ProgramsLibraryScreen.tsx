/**
 * S-MWB — coach Programs tab home: the master library (search, goal tag,
 * active / archived, weeks x days, missing days, clients) and the
 * saved-workouts library (standalone workouts reused as program days).
 * Every number comes from `/v1/coach/programs`.
 * COACH-PROGRAMS-C-M: K3 Style C (planning/MOCKUP3/K3/style-c, C_library): the
 * green top the Meals halves have, white cards, and the page's one button at
 * its foot in every state. The list comes first: a coach opens this page to
 * find a program.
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
  type LayoutChangeEvent,
  type LayoutRectangle,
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
  voiceFaces,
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
import RomanFace from "../../../components/roman/RomanFace";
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

/** One line that slides to both page edges when it is longer than the phone is wide; a tap lands with the keyboard up. */
const SLIDES = {
  horizontal: true,
  showsHorizontalScrollIndicator: false,
  alwaysBounceHorizontal: false,
  keyboardShouldPersistTaps: "handled",
} as const;

export default function ProgramsLibraryScreen() {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<ProgramsNav>();
  const [tab, setTab] = useState<Tab>("programs");
  const [query, setQuery] = useState("");
  const search = useSearchOnTop();
  // While the search is in use the page is long enough for the field to stay at the top, whatever is found: how high the
  // list is, and where the field stands on its page.
  const [searching, setSearching] = useState(false);
  const [room, setRoom] = useState(0);
  const [fieldAt, setFieldAt] = useState(0);
  // The spinner is for the coach's own pull: an iPhone moves the page down for it, also when nobody pulled.
  const [pulled, setPulled] = useState<Tab | null>(null);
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

  // This page stays mounted under its tab, and a program gets its clients elsewhere too: a list is read again each time it
  // comes to the front, and "nothing yet" is not said while that read runs. A list with something in it is read without a
  // word: when that fails, it stands as it was.
  const shown = tab === "saved" ? saved : programs;
  const quiet = useRef(false);
  const readAgain = useRef(() => {});
  readAgain.current = () => {
    if (half !== "workouts" || !shown.data) return;
    quiet.current = shown.data.pages.some((p) => p.items.length > 0);
    void shown.refetch({ cancelRefetch: false }).then((read) => {
      if (!read.isError) quiet.current = false;
    });
  };
  useRefreshOnOpen(() => readAgain.current());
  useEffect(() => readAgain.current(), [tab, half]);

  const programFailure = programs.error
    ? describeProgramFailure(programs.error, "load your programs")
    : null;
  const savedFailure = saved.error
    ? describeProgramFailure(saved.error, "load your saved workouts")
    : null;
  const failure = quiet.current && shown.isRefetchError ? null : tab === "saved" ? savedFailure : programFailure;

  if (featureFlags.mealPlansV2 && half !== "workouts") return <MealPlansHome tab={half} onTab={setHalf} />;

  // It makes a workout: first among the saved workouts, and after the programs, as C_empty draws it.
  const withAi =
    aiEntry.visible && featureFlags.mwbAutosave ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New workout with Roman"
        accessibilityHint="Saves a new workout and opens Ask Roman to build it"
        onPress={() => navigation.navigate("CoachWorkoutBuilder", { openAi: true })}
        style={({ pressed }) => [styles.aiRow, { borderBottomColor: sc.border }, pressed && styles.pressed]}
      >
        <RomanFace size={24} />
        <Text style={[styles.aiLabel, { color: sc.textPrimary }]}>New workout with Roman</Text>
        <Ionicons name="chevron-forward" size={18} color={sc.textPrimary} />
      </Pressable>
    ) : null;

  const header = (
    <View style={styles.header}>
      {/* iOS overscroll above the green stays green, never a strip of the page. */}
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
            maxFontSizeMultiplier={1.7}
            style={[mealStyles.title, { color: sc.textOnAccent }]}
          >
            Programs
          </Text>
        }
      >
        {featureFlags.mealPlansV2 ? (
          <ScrollView {...SLIDES} style={mealStyles.bleed} contentContainerStyle={mealStyles.bleedPad}>
            <ProgramsTabs
              value="workouts"
              onChange={(next) => {
                setSearching(false); // the field goes with this half, and no blur is told for it
                setHalf(next);
              }}
              onDark
            />
          </ScrollView>
        ) : null}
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
          onLayout={(e) => setFieldAt(e.nativeEvent.layout.y)}
          pointerEvents="box-none"
          style={{ marginTop: spacing.xs - clock, paddingTop: clock }}
        >
          <View style={styles.search}>
            <Ionicons name="search-outline" size={18} color={mast.muted} />
            <TextInput
              onFocus={() => {
                search.box.onFocus();
                setSearching(true);
              }}
              onBlur={() => {
                search.box.onBlur();
                setSearching(false);
              }}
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
      {/* As C_error draws it, right under the green: on a small phone its words are seen without a scroll. */}
      {failure ? (
        <FailureCard
          failure={failure}
          onRetry={() => shown.refetch()}
          retrying={shown.isRefetching}
        />
      ) : null}
      <CoachLessonsEntry />
      {tab === "saved" ? withAi : null}
      {tab === "programs" ? (
        <FilterLine status={status} onStatus={setStatus} goals={goalTags} goal={goalTag} onGoal={setGoalTag} />
      ) : null}
    </View>
  );

  // One list object for both halves: the search box in it keeps the keyboard when the coach changes the half.
  const list = {
    ...search.list,
    onLayout: (e: LayoutChangeEvent) => {
      setRoom(e.nativeEvent.layout.height);
      search.list.onLayout();
    },
    contentContainerStyle: [styles.list, searching && { minHeight: fieldAt + room }],
    // Under the clock's strip and, on iPhone, over the forest block.
    refreshControl: (
      <RefreshControl
        refreshing={pulled === tab}
        onRefresh={() => {
          setPulled(tab);
          quiet.current = false;
          void shown.refetch().finally(() => setPulled((half) => (half === tab ? null : half)));
        }}
        tintColor={mast.ink}
        progressViewOffset={clock}
        style={styles.spinner}
      />
    ),
    ListFooterComponent: (
      <>
        {shown.isFetchingNextPage ? <CardsLoading label="Loading more" cards={1} /> : null}
        {tab === "programs" ? withAi : null}
      </>
    ),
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
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            ListHeaderComponent={header}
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
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            ListHeaderComponent={header}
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

/**
 * Active, Archived and the goals in one line that slides. It is drawn anew, from its start, after a look at another half:
 * the picked goal is then brought into sight, or the short list looks like the whole one.
 */
function FilterLine({
  status,
  onStatus,
  goals,
  goal,
  onGoal,
}: {
  status: ProgramStatusFilter;
  onStatus: (status: ProgramStatusFilter) => void;
  goals: string[];
  goal: string | null;
  onGoal: (goal: string | null) => void;
}) {
  const { width } = useWindowDimensions();
  const line = useRef<ScrollView>(null);
  const slid = useRef(0);
  // Told by the phone, in any order: where the group of goals starts, and each goal in it.
  const group = useRef<number | null>(null);
  const spots = useRef<Record<string, LayoutRectangle>>({});
  const showPicked = () => {
    const spot = goal === null ? undefined : spots.current[goal];
    if (group.current === null || !spot) return;
    const left = group.current + spot.x;
    const right = left + spot.width;
    if (left >= slid.current && right <= slid.current + width) return;
    line.current?.scrollTo({ x: Math.max(0, right + layout.gutter - width), animated: false });
  };
  return (
    <ScrollView
      {...SLIDES}
      ref={line}
      onScroll={(e) => {
        slid.current = e.nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={16}
      style={mealStyles.bleed}
      contentContainerStyle={[mealStyles.bleedPad, styles.filterLine]}
      testID="programs-filters"
    >
      <Chip label="Active" selected={status === "active"} onPress={() => onStatus("active")} />
      <Chip label="Archived" selected={status === "archived"} onPress={() => onStatus("archived")} />
      {goals.length > 0 ? (
        <View
          style={styles.goals}
          accessibilityLabel="Filter by goal"
          onLayout={(e) => {
            group.current = e.nativeEvent.layout.x;
            showPicked();
          }}
        >
          <Chip label="All goals" selected={goal === null} onPress={() => onGoal(null)} />
          {goals.map((t) => (
            <View
              key={t}
              onLayout={(e) => {
                spots.current[t] = e.nativeEvent.layout;
                showPicked();
              }}
            >
              <Chip
                label={t}
                selected={goal === t}
                onPress={() => onGoal(goal === t ? null : t)}
                accessibilityLabel={`Goal ${t}`}
              />
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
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

/** The letters whose widths are known: " " to "~", and those a phone's keyboard puts in by itself. */
export const LETTERS = `${String.fromCharCode(...Array.from({ length: 95 }, (_, i) => 32 + i))}‘’“”–—…·`;
/**
 * How wide they are in the app's own font files, in thousandths of the text size: CormorantGaramond_400Regular for a name,
 * Inter_400Regular for the lines under it. A phone tells the width of a text after it is drawn; a card must know before.
 */
export const SERIF = [
  234, 247, 283, 526, 411, 574, 697, 140, 309, 309, 448, 398, 222, 323, 197, 341, 477, 332, 402, 389, 451, 409, 465,
  429, 489, 465, 197, 224, 407, 468, 407, 329, 719, 702, 558, 686, 691, 537, 509, 713, 759, 332, 322, 650, 533, 835,
  727, 766, 543, 766, 673, 491, 634, 698, 666, 931, 652, 609, 595, 274, 341, 274, 392, 398, 213, 419, 510, 411, 512,
  408, 305, 445, 499, 273, 257, 491, 258, 763, 517, 479, 511, 488, 364, 338, 338, 493, 434, 671, 439, 435, 405, 289,
  168, 283, 443, 194, 192, 340, 340, 515, 830, 665, 195,
];
export const SANS = [
  281, 288, 466, 633, 642, 982, 644, 300, 365, 365, 501, 662, 288, 460, 288, 360, 631, 407, 610, 618, 646, 593, 620,
  566, 619, 620, 288, 302, 662, 662, 662, 511, 966, 690, 654, 730, 722, 601, 590, 746, 743, 269, 571, 672, 565, 903,
  753, 765, 639, 765, 644, 642, 646, 744, 690, 985, 682, 679, 629, 365, 360, 365, 471, 456, 323, 562, 612, 571, 612,
  583, 370, 613, 591, 242, 242, 549, 242, 876, 591, 600, 612, 612, 376, 528, 327, 591, 562, 818, 546, 562, 552, 426,
  333, 426, 662, 261, 261, 440, 440, 500, 1000, 864, 288,
];
/** "0" to "9" in Inter_600SemiBold, for the number of clients. */
export const FIGURES = [660, 423, 623, 636, 666, 612, 640, 576, 640, 640];

/** The width of a text for a size of 1. An accent takes no room of its own; a letter that is not known counts as a wide one. */
const wide = (text: string, font: number[], letters = LETTERS) =>
  [...text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")].reduce(
    (sum, letter) => sum + (font[letters.indexOf(letter)] ?? 1000),
    0,
  ) / 1000;

/** How many lines a name takes in a room for a size of 1; with a word wider than the room no number of lines is enough. */
function linesOf(name: string, room: number): number {
  let [lines, line] = [0, ""];
  for (const word of name.trim().split(/\s+/)) {
    if (wide(word, SERIF) > room) return Infinity;
    const longer = `${line} ${word}`;
    if (line && wide(longer, SERIF) <= room) line = longer;
    else [lines, line] = [lines + 1, word];
  }
  return lines;
}

/** The parts of a line with a dot between two of them; where the next part does not fit, a new line stands in the dot's place. */
const dotted = (parts: string[], room: number) =>
  parts.reduce((said, part) => {
    const longer = `${said} · ${part}`;
    return wide(longer.slice(longer.lastIndexOf("\n") + 1), SANS) <= room ? longer : `${said}\n${part}`;
  });

/** The room inside a card, without its two hairlines. */
const useCardRoom = () => useWindowDimensions().width - 2 * (layout.gutter + spacing.lg);
const HAIRLINES = 2 * StyleSheet.hairlineWidth;

/** The room any name gets at normal text ("Transformation"): with large text the cards of a list turn together. */
const NAME_ROOM = 138;
const NAME_SIZE = 22;
const NAME_GROWS = 1.7;

/**
 * Whether the whole name, as it is written, stands beside the ring or disc in this many lines, no word broken, with `side`
 * more points taken beside it (`real`: as wide as that part really is). The cards ask this instead of using a row that
 * wraps: a phone squeezes the words to single letters before it turns such a row.
 */
function useNameFits(name: string) {
  const { fontScale } = useWindowDimensions();
  const beside = useCardRoom() - MARK - CARD_GAP;
  return (lines: number, side = 0, real = side) =>
    (beside - side) / fontScale >= NAME_ROOM &&
    linesOf(name, (beside - HAIRLINES - real) / (NAME_SIZE * Math.min(fontScale, NAME_GROWS))) <= lines;
}

/** K3 C_library's card: the ring or disc, a serif name with its lines, and what stands at the right. */
function LibraryCard({
  mark,
  side,
  over,
  pad = spacing.md,
  name,
  label,
  hint,
  onPress,
  children,
}: {
  mark: React.ReactNode;
  /** The clients of a program; the chevron of a saved workout (C_templates). */
  side: React.ReactNode;
  /** The ring stands over the words. */
  over: boolean;
  /** The room above and under the words. */
  pad?: number;
  name: string;
  label: string;
  hint: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  // A word wider than the whole card would be broken by letters: such a name grows with the text only as far as it fits.
  const longest = Math.max(...name.split(/\s+/).map((word) => wide(word, SERIF)));
  const grows = (useCardRoom() - HAIRLINES - 1) / (NAME_SIZE * longest);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        over && styles.cardOver,
        { paddingVertical: pad, backgroundColor: sc.bgSurface, borderColor: sc.border },
        pressed && { opacity: 0.85 },
      ]}
    >
      {over ? <View style={styles.markRow}>{mark}{side}</View> : mark}
      <View style={styles.words}>
        <Text
          style={[styles.name, { color: sc.textPrimary }]}
          numberOfLines={3}
          maxFontSizeMultiplier={Math.max(1, Math.min(NAME_GROWS, grows))}
        >
          {name}
        </Text>
        {children}
      </View>
      {over ? null : side}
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
  const { fontScale } = useWindowDimensions();
  const name = item.is_regime && item.regime_display_name ? item.regime_display_name : item.name;
  const nameFits = useNameFits(name);
  // Two lines are what a card has for it: written with an empty line in it, one of the two would be empty.
  const note = item.description?.replace(/\s+/g, " ").trim();
  const clients = item.assigned_count;
  const unit = clients === 1 ? "client" : "clients";
  const number = Math.max(12 * wide(unit, SANS), 18 * wide(String(clients), FIGURES, "0123456789"));
  const under = !nameFits(2, CARD_GAP + CLIENTS * fontScale, CARD_GAP + Math.ceil(number * fontScale));
  const tagged = item.is_regime || !item.can_edit;
  // The other days of a week are rest days (ProgramEditor): days are missing while there are fewer workouts than weeks x days.
  const planned = item.weeks * item.days_per_week;
  const missing = item.filled_days < planned;
  // At normal text a card is as high as it is drawn, 124 at most: with more lines on it there is less room around them, and
  // from the second on one line of the coach's own. Larger text takes the height it needs.
  const more = fontScale > 1 ? 0 : [tagged, missing, under && clients > 0].filter(Boolean).length;
  // The whole sentence: what the card leaves out (the goal, the packages) is still said.
  const label = [
    item.name,
    item.goal_tag ? `goal ${item.goal_tag}` : null,
    weeksByDays(item.weeks, item.days_per_week),
    `${item.filled_days} workouts`,
    plural(clients, "client assigned", "clients assigned"),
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
      over={!nameFits(3)}
      pad={note ? (more > 0 ? spacing.sm : 10) : spacing.md}
      name={name}
      label={label}
      hint="Opens the program"
      onPress={onPress}
      side={
        clients > 0 && !under ? (
          <View style={styles.clients}>
            <Text style={[styles.clientsNumber, { color: sc.textPrimary }]}>{clients}</Text>
            <Text style={styles.quiet}>{unit}</Text>
          </View>
        ) : null
      }
    >
      <Text style={styles.meta}>{weeksByDays(item.weeks, item.days_per_week)}</Text>
      {tagged ? (
        <View style={styles.tags}>
          {item.is_regime ? <Tag text="Regime" /> : null}
          {!item.can_edit ? <Tag text="Team, read only" /> : null}
        </View>
      ) : null}
      {missing ? (
        <Text style={styles.quiet}>
          {item.filled_days} of {planned} days filled
        </Text>
      ) : null}
      {note ? (
        <Text
          style={[styles.note, more === 0 && styles.noteApart, italic, { color: sc.textPrimary }]}
          numberOfLines={more > 1 ? 1 : 2}
          maxFontSizeMultiplier={1.8}
        >
          {note}
        </Text>
      ) : null}
      {clients > 0 && under ? (
        <Text style={styles.quiet}>
          <Text style={styles.clientsUnder}>{clients}</Text> {unit}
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
  const { fontScale } = useWindowDimensions();
  const over = !useNameFits(item.name)(3, CARD_GAP + CHEVRON);
  const room = useCardRoom() - HAIRLINES - (over ? 0 : MARK + 2 * CARD_GAP + CHEVRON);
  const exercises = plural(item.exercise_count, "exercise", "exercises");
  const about = item.duration_estimate_minutes
    ? `about ${item.duration_estimate_minutes} min`
    : null;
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
      over={over}
      side={<Ionicons name="chevron-forward" size={CHEVRON} color={sc.textPrimary} />}
      name={item.name}
      label={`${item.name}, ${item.type}, ${exercises}${about ? ` · ${about}` : ""}`}
      hint="Opens the workout builder"
      onPress={onPress}
    >
      <Text style={styles.meta}>
        {dotted([item.type, exercises, ...(about ? [about] : [])], room / (META_SIZE * fontScale))}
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
const CARD_GAP = spacing.md;
/** The width of "clients" at normal text. */
const CLIENTS = 37;
const META_SIZE = 13;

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
  pills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 6 },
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
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  aiLabel: { ...typography.bodyMd, flex: 1 },
  filterLine: { gap: spacing.sm },
  goals: { flexDirection: "row", gap: spacing.sm, marginLeft: spacing.sm },
  panel: { borderRadius: radius.card, padding: spacing.lg },
  // C_library rows 482-728: a white card, the ring at the left, the clients at the right.
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: CARD_GAP,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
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
  words: { flexGrow: 1, flexShrink: 1 },
  name: { ...typography.h2, fontSize: NAME_SIZE, lineHeight: 28, letterSpacing: 0 },
  // Both tags stay on one line beside the clients at 360 wide.
  tags: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.sm },
  tagText: { ...typography.eyebrow, lineHeight: 16, letterSpacing: 0.8, color: palette.graphite },
  meta: { ...typography.bodySmall, fontSize: META_SIZE, lineHeight: 18, color: palette.graphite },
  quiet: { ...typography.bodySmall, fontSize: 12, lineHeight: 16, color: palette.graphite },
  note: { fontFamily: typography.h2.fontFamily, fontSize: 17, lineHeight: 22 },
  noteApart: { marginTop: spacing.xs },
  clients: { alignItems: "flex-end" },
  clientsNumber: { fontFamily: voiceFaces.semibold, fontSize: 18, lineHeight: 22 },
  clientsUnder: { fontFamily: voiceFaces.semibold },
  pressed: { opacity: 0.6 },
});
