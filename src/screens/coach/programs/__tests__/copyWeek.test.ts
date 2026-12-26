/** COPY-WEEK-M, the plain functions; the number in a name is the point of the order. */
import type { ProgramDay } from "../../../../api/programsApi";
import { copiedLine, copyBody, copyStands, sameDays, suggestedWeeks, weekLine, weeksWritten, workoutsByWeek, workoutsInTheWay } from "../copyWeek";

const day = (week_index: number, day_index: number, name = "Full body A"): ProgramDay => ({
  week_index, day_index, plan_id: `plan-${week_index}-${day_index}`, name, type: "strength", duration_estimate_minutes: 45, exercise_count: 5, updated_at: "x",
});
const named = (...names: string[]) => names.map((name, i) => day(0, i, name));

it.each<[string, number, number[], number, number[]]>([
  ["1 week", 1, [0], 0, []],
  ["2 weeks, the other empty", 2, [0], 0, [1]],
  ["2 weeks, the last one shown: an empty one before it is not suggested", 2, [1], 1, []],
  ["4 weeks with a gap", 4, [0, 2], 0, [1, 3]],
  ["12 weeks, none empty", 12, Array.from({ length: 12 }, (_, w) => w), 0, []],
  ["12 weeks from week 3", 12, [0, 2, 5], 2, [3, 4, 6, 7, 8, 9, 10, 11]],
  ["52 weeks, one filled", 52, [0], 0, Array.from({ length: 51 }, (_, w) => w + 1)],
])("3: suggested are the empty weeks after this one: %s", (_what, weeks, filled, week, want) => {
  expect(suggestedWeeks(workoutsByWeek(weeks, filled.map((w) => day(w, 0))), week)).toEqual(want);
});

it.each([
  [["Upper body", "Full body A", "Full body B", "Full body C"], "4 workouts: Upper body, Full body A, B and C"],
  [["Upper body"], "1 workout: Upper body"],
  [["Full body A", "Full body B"], "2 workouts: Full body A and B"],
  [["Run 1", "Run 2", "Legs"], "3 workouts: Run 1, 2 and Legs"],
  [["Leg day", "Leg press"], "2 workouts: Leg day and Leg press"],
  [["Full body A", "Full body A"], "2 workouts: Full body A and Full body A"],
  [["Upper body", "Full body A", "Full body B", "Full body C", "Run"], "5 workouts: Upper body, Full body A and 3 more"],
  [["", "Legs"], "2 workouts: Day 1 and Legs"],
])("2: the names of the week %j", (names, want) => expect(weekLine(named(...names), 0)).toBe(want));

it("2: the days in their order, of this week alone", () => {
  expect(weekLine([day(0, 4, "Run"), day(1, 0, "Swim"), day(0, 1, "Legs")], 0)).toBe("2 workouts: Legs and Run");
});

it("3: only a workout on a day this week fills, in a picked week, stands in the way", () => {
  const days = [day(0, 0), day(0, 2), day(1, 0), day(1, 1), day(2, 5), day(3, 2)];
  expect([[1], [2], [3], [1, 3], []].map((into) => workoutsInTheWay(days, 0, into))).toEqual([1, 0, 1, 2, 0]);
});

it("7: the body counts from 0, in order; without the question a workout that came meanwhile is kept", () => {
  const days = [day(0, 0), day(1, 0)];
  expect(copyBody(days, 0, new Set([3, 1]), "replace")).toEqual({ into: [1, 3], if_filled: "replace" });
  expect(copyBody(days, 0, new Set([3, 1]), "keep")).toEqual({ into: [1, 3], if_filled: "keep" });
  expect(copyBody(days, 0, new Set([2, 3]), "replace")).toEqual({ into: [2, 3], if_filled: "keep" });
});

it("7: a week that is filled on all these days gets nothing with \"keep\"", () => {
  const days = [day(0, 0), day(0, 1), day(1, 0), day(1, 1), day(2, 0)];
  expect(weeksWritten(days, 0, { into: [1, 2, 3], if_filled: "keep" })).toEqual([2, 3]);
  expect(weeksWritten(days, 0, { into: [1, 2, 3], if_filled: "replace" })).toEqual([1, 2, 3]);
  expect(weeksWritten(days, 0, { into: [1], if_filled: "keep" })).toEqual([1]);
});

it("7: a copy stands when all its places have a new workout; a day that was kept, or one that another phone filled, is not it", () => {
  const before = [day(0, 0), day(0, 1), day(1, 0)];
  const made = (week: number, d: number) => ({ ...day(week, d), plan_id: `made-${week}-${d}` });
  const replace = { into: [1], if_filled: "replace" as const };
  const keep = { into: [1], if_filled: "keep" as const };
  const stands = (now: ProgramDay[], body: typeof replace | typeof keep) => copyStands(before, now, 0, body);
  expect([stands(before, replace), stands([...before, made(1, 1)], replace), stands([day(0, 0), day(0, 1), made(1, 0), made(1, 1)], replace)]).toEqual([false, false, true]);
  expect([stands(before, keep), stands([...before, made(1, 1)], keep), stands([...before, made(1, 4)], keep)]).toEqual([false, true, false]);
});

it("7: it goes on only when every place has a workout, the kept ones too, and this week has no day it did not have at the press", () => {
  const before = [day(0, 0), day(0, 1), day(1, 0)];
  const own = { ...day(1, 1), plan_id: "own" };
  const stands = (now: ProgramDay[]) => copyStands(before, now, 0, { into: [1], if_filled: "keep" });
  expect([stands([...before, own]), stands([day(0, 1), day(1, 0), own])]).toEqual([true, true]);
  expect([stands([day(0, 0), day(0, 1), own]), stands([...before, own, day(0, 4)]), stands([day(0, 0), day(0, 4), day(1, 0), own])]).toEqual([false, false, false]);
});

it("8: the line, and what tells that an Undo did arrive", () => {
  expect([copiedLine(2, 2, 0), copiedLine(0, 1, 1), copiedLine(2, 2, 3)]).toEqual([
    "Week 3 copied into 2 weeks.", "Week 1 copied into 1 week. 1 filled day was kept.", "Week 3 copied into 2 weeks. 3 filled days were kept.",
  ]);
  expect([sameDays([day(0, 0), day(1, 1)], [day(1, 1), day(0, 0)]), sameDays([day(0, 0)], [{ ...day(0, 0), plan_id: "new" }])]).toEqual([true, false]);
});
