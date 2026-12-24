/**
 * COACH-PROGRAMS-C-M, fix round 2 (DECISION 8006261949): what stands on a card of the Programs tab, in the phone's own layout
 * engine (testSupport/phoneScreen) over the whole drawn page. A program's name is never cut where the card before this
 * change showed it whole, however many clients the program has; no line ends in a lone dot; a description is running text.
 */
import React from "react";
import { Dimensions, StyleSheet, Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

type Row = Record<string, unknown>;
const mockServer = { programs: [] as Row[], saved: [] as Row[] };
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: async (url: string) => ({
      data: url.startsWith("/v1/coach/programs")
        ? { items: url.endsWith("saved-workouts") ? mockServer.saved : mockServer.programs, next_cursor: null, goal_tags: [] }
        : [],
    }),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
// The app's icon font: one letter, as wide as it is high.
jest.mock("@expo/vector-icons", () => {
  const { Text: Letter } = jest.requireActual("react-native");
  return { Ionicons: ({ size = 24 }: { size?: number }) => <Letter allowFontScaling={false} style={{ fontFamily: "ionicons", fontSize: size }}>{"\uf100"}</Letter> };
});
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: true }) }));
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, mwbAutosave: true, coachLessons: false } };
});

import { onPhone, type Part, type Placed } from "../../../../testSupport/phoneScreen";
import { typography } from "../../../../theme/tokens";
import ProgramsLibraryScreen, { FIGURES, LETTERS, SANS, SERIF } from "../ProgramsLibraryScreen";

jest.setTimeout(120_000); // the engine is built once, by the first case

type Host = Part & { parent: Host | null };
const flat = (n: Part) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Row;
const words = (n: Part | string): string => (typeof n === "string" ? n : (n.children ?? []).map(words).join(""));
const texts = (n: Part | string): Part[] => (typeof n === "string" ? [] : n.type === "Text" ? [n] : (n.children ?? []).flatMap(texts));
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((done) => setTimeout(done, 0)); });

/** Width, height, the clock's strip and the edge under the tab bar. */
const PHONES = { "320x568": [320, 568, 20, 0], "360x640": [360, 640, 24, 0], "375x667": [375, 667, 20, 0], "390x844": [390, 844, 47, 34], "402x874": [402, 874, 59, 34], "412x915": [412, 915, 24, 0], "430x932": [430, 932, 59, 34] } as const;
type Size = keyof typeof PHONES;
const on = (sizes: Size[], sizesOfText: number[]) => sizes.flatMap((size) => sizesOfText.map((text) => [size, text] as const));

const WINDOW = Dimensions.get("window");
let client = new QueryClient();
beforeEach(() => { Object.assign(mockServer, { programs: [], saved: [] }); });
afterEach(() => { client.clear(); Dimensions.set({ window: WINDOW, screen: WINDOW }); });

const Stack = createNativeStackNavigator();
/** The page on this phone, over the coach's tab bar: every part with its place, and the card with that label. */
async function show(size: Size, text: number, saved = false) {
  const [width, height, top, bottom] = PHONES[size];
  const window = { width, height, scale: 3, fontScale: text };
  Dimensions.set({ window, screen: window });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="ProgramsLibrary" component={ProgramsLibraryScreen} /></Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
  if (saved) { await fireEvent.press(screen.getByLabelText("Saved workouts")); await settle(); }
  let list = screen.getByRole("header", { name: "Programs" }) as unknown as Host;
  while (!/ScrollView$/.test(list.type)) list = list.parent as Host;
  // A host of the test renderer keeps its props on its class, and the engine's helper copies a part with a spread.
  const plain = (n: Part): Part => ({ type: n.type, props: n.props, children: (n.children ?? []).map((c) => (typeof c === "string" ? c : plain(c))) });
  const all = onPhone([plain(list.parent as Host)], { width, height: height - 60 - bottom, fontScale: text, insets: { top, bottom: 0, left: 0, right: 0 } });
  await screen.unmount();
  const card = (name: string) => all.find(({ part }) => String(part.props.accessibilityLabel).startsWith(`${name}, `) && part.props.accessibilityRole === "button") as Placed;
  /** The texts of a card in their order; the icon of a card is one letter of its own font. */
  const lines = (name: string) => texts(card(name).part).filter((t) => flat(t).fontFamily !== "ionicons").map((t) => all.find(({ part }) => part === t) as Placed);
  return { card, lines, name: (name: string) => lines(name).find(({ part }) => words(part) === name) as Placed };
}

/** Texts alone, each in the room it is given and with as many lines as it takes there. */
const alone = (jobs: { style: object; most?: unknown; say: string; room: number }[], text: number) =>
  onPhone(
    jobs.map(({ style, most, say, room }): Part => ({
      type: "View", props: { style: { width: room, alignItems: "flex-start" } },
      children: [{ type: "Text", props: { style: { ...style, marginTop: 0 }, maxFontSizeMultiplier: most }, children: [say] }],
    })),
    { width: 9000, height: 90_000, fontScale: text },
  ).filter(({ part }) => part.type === "Text");
const same = (p: Placed) => ({ style: flat(p.part), most: p.part.props.maxFontSizeMultiplier, say: words(p.part), room: p.width });
/** Texts that lose words to their numberOfLines. */
const cut = (placed: Placed[], text: number) => alone(placed.map(same), text).flatMap(({ height }, i) => (height > placed[i].height + 1 ? [words(placed[i].part)] : []));
/** Words wider than their room: a phone breaks them by letters. */
const broken = (placed: Placed[], text: number) => {
  const each = placed.flatMap((p) => words(p.part).split(/\s/).filter(Boolean).map((say) => ({ ...same(p), say, room: 9000, has: p.width })));
  return alone(each, text).flatMap(({ width }, i) => (width > each[i].has + 0.7 ? [each[i].say] : []));
};

const program = (name: string, over: Row = {}): Row => ({
  id: name, name, description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 24, assigned_count: 12, package_count: 2,
  is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over,
});
const workout = (name: string, over: Row = {}): Row => ({ id: name, name, type: "strength", exercise_count: 6, duration_estimate_minutes: 45, ...over });

const NAMES = [
  ...[1, 2, 3].map((n) => `Strength and Conditioning, Phase ${n}`),
  "Hypertrophy block one",
  "Mobility for desk workers",
  "Strengthening and conditioning for new mothers",
  "Twelve weeks to a first pull-up for complete beginners",
  "Hypertrophy Conditioning Hypertrophy Conditioning",
  "Full Body Strength and Conditioning for Beginners, Phase 2",
  "Kettlebells",
];
const CAPITALS = ["STRENGTHENING", "WEIGHTLIFTING", "HYPERTROPHY BLOCK", "CONDITIONING", "BODYBUILDING", "BODY TRANSFORMATION"];

describe("a program's name", () => {
  /** The names that the card of today, on main, shows whole: its serif of 20 beside the arrow, two lines at most. */
  const wholeToday = (size: Size, text: number) => {
    const room = PHONES[size][0] - 48 - 36 - 2 * StyleSheet.hairlineWidth - 8 - 18;
    const placed = alone(NAMES.map((say) => ({ style: typography.h3, say, room })), text);
    return NAMES.filter((_, i) => placed[i].height <= 2 * typography.h3.lineHeight * text + 1);
  };

  it.each(on(["360x640", "375x667", "390x844", "412x915"], [1, 1.15, 1.3]))("on a phone of %s with text at %f is not cut where main shows it whole, with 0, 1, 12 and 1,000 clients and on Saved workouts", async (size, text) => {
    const whole = wholeToday(size, text);
    expect(whole).toEqual(expect.arrayContaining(NAMES.slice(0, 5)));
    const lost: string[] = [];
    for (const assigned_count of [0, 1, 12, 1000]) {
      mockServer.programs = NAMES.map((name) => program(name, { assigned_count }));
      const page = await show(size, text);
      lost.push(...cut(whole.map(page.name), text).map((name) => `${name}: ${assigned_count} clients`));
    }
    mockServer.saved = NAMES.map((name) => workout(name));
    const page = await show(size, text, true);
    lost.push(...cut(whole.map(page.name), text).map((name) => `${name}: saved`));
    expect(lost).toEqual([]);
  });

  it.each(on(["320x568", "360x640", "375x667", "390x844", "412x915"], [1, 1.15, 1.3, 2]))("on a phone of %s with text at %f has no word broken by letters, in capitals too", async (size, text) => {
    const split: string[] = [];
    for (const assigned_count of [0, 1, 12, 1000]) {
      mockServer.programs = CAPITALS.map((name) => program(name, { assigned_count }));
      const page = await show(size, text);
      split.push(...broken(CAPITALS.map(page.name), text).map((word) => `${word}: ${assigned_count} clients`));
    }
    for (const names of [CAPITALS, NAMES]) {
      mockServer.saved = names.map((name) => workout(name));
      const page = await show(size, text, true);
      split.push(...broken(names.map(page.name), text).map((word) => `${word}: saved`));
    }
    expect(split).toEqual([]);
  });

  it("is asked for with the widths of the app's own font files, letter by letter", () => {
    for (const [fontFamily, widths, letters] of [["CormorantGaramond_400Regular", SERIF, LETTERS], ["Inter_400Regular", SANS, LETTERS], ["Inter_600SemiBold", FIGURES, "0123456789"]] as const) {
      // Between two letters, so that a space counts too.
      const [bare, ...each] = alone(["", ...letters].map((letter) => ({ style: { fontFamily, fontSize: 1000 }, say: `n${letter}n`, room: 9000 })), 1);
      expect(widths).toHaveLength(letters.length);
      expect([...letters].filter((_, i) => Math.abs(each[i].width - bare.width - widths[i]) > 1)).toEqual([]);
    }
  });

  // What the owner approved stays: the number at the right wherever the phone has room for the whole name beside it.
  it.each(["360x640", "375x667", "390x844", "402x874", "412x915", "430x932"] as const)("on a phone of %s keeps the number at its right exactly where it fits beside it in two lines, no word broken; else the number stands under the words", async (size) => {
    const MORE = ["Push & pull: 4-week block", "Coach\u2019s pick \u2013 legs", "\u00c9lan vital, s\u00e9rie 2", "Kr\u00e4ftigung f\u00fcr Anf\u00e4nger, \u00dcbung 3", "Quick (20 min) x 3, no kit"];
    const [right, under, wrong]: string[][] = [[], [], []];
    for (const names of [NAMES, CAPITALS, MORE]) for (const clients of [1, 12, 1000]) {
      const unit = clients === 1 ? "client" : "clients";
      // What a name has beside the ring (48, and 12 after it) and the number: itself or the word under it, and 12 before it.
      const room = PHONES[size][0] - 48 - 32 - 2 * StyleSheet.hairlineWidth - 60 - 12 - Math.max(...alone([["Inter_600SemiBold", 18, String(clients)], ["Inter_400Regular", 12, unit]].map(([fontFamily, fontSize, say]) => ({ style: { fontFamily, fontSize }, say: String(say), room: 9000 })), 1).map(({ width }) => width));
      mockServer.programs = names.map((name) => program(name, { assigned_count: clients }));
      const page = await show(size, 1);
      for (const name of names) {
        const [title, last] = [page.name(name), page.lines(name).at(-1) as Placed];
        const beside = words(last.part) === unit;
        if (!beside) expect(words(last.part)).toBe(`${clients} ${unit}`);
        // Pixels: an edge lies up to a third of a point beside its place.
        if (beside) expect(last.x).toBeGreaterThanOrEqual(title.x + title.width + 11.5);
        else expect(last.y).toBeGreaterThanOrEqual(title.y + title.height);
        if (beside) expect(title.width).toBeCloseTo(room, 0);
        const [free, ...each] = alone([name, ...name.split(" ")].map((say, i) => ({ ...same(title), say, room: i ? 9000 : room })), 1);
        const fits = free.height <= 2 * 28 + 1 && each.every(({ width }) => width <= room);
        (beside ? right : under).push(name);
        if (fits !== beside) wrong.push(`${name}, ${clients}: ${fits ? "fits, and the number is under it" : "does not fit beside the number"}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(Math.min(right.length, under.length)).toBeGreaterThan(5);
  });

  it.each(on(["402x874"], [1.8]).concat(on(["412x915"], [1.9]), on(["430x932"], [2])))("on a phone of %s with text at %f keeps the ring beside it exactly where the whole name fits there in three lines; else the ring stands over the words", async (size, text) => {
    const room = PHONES[size][0] - 48 - 32 - 2 * StyleSheet.hairlineWidth - 60;
    mockServer.programs = NAMES.map((name) => program(name, { assigned_count: 0 }));
    const page = await show(size, text);
    const places = NAMES.map((name) => {
      const title = page.name(name);
      // A name stops growing at 170 percent.
      const [free, ...each] = alone([name, ...name.split(" ")].map((say, i) => ({ ...same(title), most: 1.7, say, room: i ? 9000 : room })), text);
      return { name, beside: title.x - page.card(name).x > 48 + 12, fits: free.height <= 3 * 28 * 1.7 + 1 && each.every(({ width }) => width <= room) };
    });
    expect(places.filter(({ beside, fits }) => beside !== fits)).toEqual([]);
    expect(new Set(places.map(({ beside }) => beside)).size).toBe(2);
  });
});

describe("the lines under a name", () => {
  it.each(on(["360x640", "390x844"], [1, 1.3]))("on a phone of %s with text at %f a description with an empty line in it is running text, two lines at most", async (size, text) => {
    const [first, second] = ["Four days, simple lifts.", "Add a little each week, and rest when a joint asks for it."];
    mockServer.programs = [program("Written", { description: `\n${first}\n\n${second}\n` }), program("Short", { description: "Four days.\r\n\r\nRest." })];
    const page = await show(size, text);
    const note = (name: string, start: string) => page.lines(name).find(({ part }) => words(part).trim().startsWith(start)) as Placed;
    expect([words(note("Written", first).part), words(note("Short", "Four").part)]).toEqual([`${first} ${second}`, "Four days. Rest."]);
    expect(String(page.card("Written").part.props.accessibilityLabel)).toMatch(new RegExp(`, ${first} ${second}$`));
    expect(note("Written", first).height).toBeCloseTo(2 * 22 * text, 0);
    expect(note("Short", "Four").height).toBeCloseTo(22 * text, 0);
  });

  const WORK = [["strength", 6, 45], ["strength", 12, 145], ["strength", 1, 5], ["cardio", 6, 45], ["cardio", 1, 30], ["cardio", 12, 120], ["mobility", 6, 45], ["mobility", 10, 20], ["mobility", 1, null]] as const;
  it.each(on(["320x568", "360x640", "375x667", "390x844", "402x874", "412x915", "430x932"], [1, 1.15, 1.3, 2]))("on a phone of %s with text at %f no line of a saved workout ends in a lone dot, and one that fits is one line", async (size, text) => {
    mockServer.saved = WORK.map(([type, exercise_count, duration_estimate_minutes], i) => workout(`Day ${i + 1}`, { type, exercise_count, duration_estimate_minutes }));
    const page = await show(size, text, true);
    WORK.forEach(([type, exercises, minutes], i) => {
      const line = page.lines(`Day ${i + 1}`)[1];
      const parts = [type, `${exercises} ${exercises === 1 ? "exercise" : "exercises"}`, ...(minutes ? [`about ${minutes} min`] : [])];
      const said = words(line.part).replace(/\u00a0/g, " ");
      expect(said.split(/ \u00b7 |\n/)).toEqual(parts);
      const high = (say: string) => alone([{ ...same(line), say }], text)[0].height;
      if (high(parts.join(" \u00b7 ")) === high("x")) expect(said).toBe(parts.join(" \u00b7 "));
      const ends = [...words(line.part).matchAll(/\u00b7/g)].filter(({ index }) => {
        const [next] = words(line.part).slice(index + 2).split(/[ \n]/);
        const till = words(line.part).slice(0, index + 1);
        return high(`${till} ${next}`) > high(till);
      });
      expect([said, ends.length]).toEqual([said, 0]);
      expect(cut([line], text)).toEqual([]);
      expect(line.height).toBeCloseTo(high(words(line.part)), 0);
    });
  });
});
