/**
 * S-MWB — pick a program (workout_program), a saved workout (workout_plan) or
 * a day plan (meal_plan) for a package content row. Lists come from
 * `/v1/coach/programs`, `/v1/coach/programs/saved-workouts` and
 * `/coach/daily-meal-plans`.
 */
import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { colors, layout, typography } from "../../../theme/tokens";
import { mealTemplatesApi, type DailyMealPlan } from "../../../api/mealTemplatesApi";
import { programsApi } from "../../../api/programsApi";
import { describeProgramFailure } from "../../../utils/programErrors";
import PickPill from "../payments/contents/PickPill";
import { FailureBox, LoadingRow, plural } from "./ProgramUi";

type PickedType = "workout_program" | "workout_plan" | "meal_plan";
interface Option {
  id: string;
  name: string;
  detail: string;
}

const WORDS: Record<PickedType, { choose: string; load: string; none: string }> = {
  workout_program: {
    choose: "Choose a program",
    load: "load your programs",
    none: "No programs with workouts yet. Build one in the Programs tab first.",
  },
  workout_plan: {
    choose: "Choose a saved workout",
    load: "load your programs",
    none: "No saved workouts yet. Build one in Programs, Saved workouts.",
  },
  meal_plan: {
    choose: "Choose a day plan",
    load: "load your day plans",
    none: "No day plans with meals yet. Build one in Programs, Meal plans.",
  },
};

/** The server answers 50 at a time, newest first; ten pages is where the list ends. */
const MAX_PAGES = 10;
async function allPages<T>(
  read: (cursor?: string) => Promise<{ items: T[]; next_cursor: string | null }>,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const answer = await read(cursor);
    items.push(...answer.items);
    if (!answer.next_cursor) break;
    cursor = answer.next_cursor;
  }
  return items;
}

async function readOptions(assetType: PickedType): Promise<Option[] | DailyMealPlan[]> {
  if (assetType === "meal_plan") return (await mealTemplatesApi.listPlans()).data;
  if (assetType === "workout_program") {
    const programs = await allPages((cursor) => programsApi.list({ status: "active", cursor }));
    return programs
      .filter((p) => p.filled_days > 0)
      .map((p) => ({ id: p.id, name: p.name, detail: plural(p.filled_days, "workout", "workouts") }));
  }
  const workouts = await allPages((cursor) => programsApi.savedWorkouts({ cursor }));
  return workouts
    .filter((w) => w.exercise_count > 0)
    .map((w) => ({ id: w.id, name: w.name, detail: plural(w.exercise_count, "exercise", "exercises") }));
}

/** Every day plan starts without a meal, and a client would open an empty page. Left out here, because the read is shared. */
const canGoOut = (r: Option | DailyMealPlan) => !("slots" in r) || r.slots.length > 0;
const toOption = (r: Option | DailyMealPlan): Option =>
  "slots" in r ? { id: r.id, name: r.name, detail: plural(r.slots.length, "meal", "meals") } : r;

export default function ProgramAssetPicker({
  assetType,
  selectedId,
  onSelect,
}: {
  assetType: PickedType;
  selectedId: string;
  onSelect: (id: string, name: string) => void;
}) {
  const words = WORDS[assetType];
  const options = useQuery({
    // Day plans share the list the meal pages keep (useDailyMealPlans).
    queryKey: assetType === "meal_plan" ? ["daily-meal-plans"] : ["coach", "programs", "asset-picker", assetType],
    queryFn: () => readOptions(assetType),
    refetchOnMount: "always", // what was built a minute ago is there
  });
  const failure = useMemo(
    () => (options.error ? describeProgramFailure(options.error, words.load) : null),
    [options.error, words.load],
  );

  const rows = (options.data ?? []).filter(canGoOut).map(toOption);
  if (rows.length === 0) {
    if (options.isFetching) return <LoadingRow label="Loading your library" />;
    if (failure) return <FailureBox failure={failure} onRetry={() => options.refetch()} />;
    return <Text style={styles.empty}>{words.none}</Text>;
  }
  return (
    <View accessibilityLabel={words.choose}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.edges}
        contentContainerStyle={styles.row}
      >
        {rows.map((r) => (
          <PickPill
            key={r.id}
            label={r.name}
            selected={selectedId === r.id}
            onPress={() => onSelect(r.id, r.name)}
            accessibilityLabel={`${r.name}, ${r.detail}`}
          />
        ))}
      </ScrollView>
      {failure && assetType !== "meal_plan" && !options.isFetching ? <FailureBox failure={failure} onRetry={() => options.refetch()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The row runs to both edges of the form's page.
  edges: { marginHorizontal: -layout.gutter },
  row: { gap: 8, paddingHorizontal: layout.gutter },
  empty: { ...typography.bodySmall, color: colors.graphite },
});
