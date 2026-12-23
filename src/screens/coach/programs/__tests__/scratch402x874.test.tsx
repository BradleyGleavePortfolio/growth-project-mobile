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
import NewPage from "../ProgramsLibraryScreen";
import OldPage from "../ScratchOld";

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
async function show(size: Size, text: number, saved = false, Page: React.ComponentType = NewPage) {
  const [width, height, top, bottom] = PHONES[size];
  const window = { width, height, scale: 3, fontScale: text };
  Dimensions.set({ window, screen: window });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="ProgramsLibrary" component={Page} /></Stack.Navigator>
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
  return { all, card, lines, name: (name: string) => lines(name).find(({ part }) => words(part) === name) as Placed };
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


jest.setTimeout(900_000);
const VOCAB = ["Strength", "and", "Conditioning", "Phase", "1", "2", "Hypertrophy", "block", "for", "Beginners", "Full", "Body", "Transformation", "Kettlebell", "Mobility", "with", "Olympic", "Weightlifting", "12", "weeks", "Summer", "Shred", "Upper", "Lower", "Push", "Pull", "Legs", "Powerbuilding", "STRENGTH", "HYPERTROPHY", "CONDITIONING", "POWER", "the", "of", "mothers,", "Marathon", "&", "(advanced)", "Rehabilitation", "at", "home"];
let seed = 1411;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const made = (n: number) => Array.from({ length: n }, () => Array.from({ length: 1 + Math.floor(rand() * 8) }, () => VOCAB[Math.floor(rand() * VOCAB.length)]).join(" ")).map((x, i) => `${x} ${"abcdefghij"[i % 10]}`);
const SHORT = ["Kettlebells", "Strength foundations", "Lean and strong", "Hypertrophy block one", "Transformation", "Tone", "Mobility for desk workers", "Strengthening", "Spring reset plan", "Return to running"];
const DESC = [null, "Four days.", "Twelve weeks of steady lifting with short conditioning finishers for a coach who wants more."];
const TEXTS = [0.85, 1, 1.12, 1.15, 1.24, 1.3, 1.4, 1.5, 1.6, 1.7, 1.79, 2, 2.64, 3.57];
const rows = (names: string[], clients: number) => names.map((name, i) => program(name, { assigned_count: clients, description: DESC[i % 3], filled_days: i % 2 ? 24 : 20, is_regime: i % 4 === 3, can_edit: i % 5 !== 4 }));
const frames = (page: Awaited<ReturnType<typeof show>>, name: string) => { const c = page.card(name); const inside = (n: Part): Part[] => [n, ...(n.children ?? []).flatMap((k) => (typeof k === "string" ? [] : inside(k)))]; const own = new Set(inside(c.part)); return page.all.filter(({ part }) => own.has(part)).map((p) => [p.part.type, p.x, +(p.y - c.y).toFixed(2), p.width, p.height].join(" ")); };

describe.each(["402x874"] as Size[])("scratch %s", (size) => {
  it("a card whose name was whole does not change by a point", async () => {
    const bad: string[] = []; let [same_, other] = [0, 0];
    for (const text of TEXTS) for (const clients of [0, 1, 12, 1000, -1]) for (const names of [SHORT, made(10)]) {
      const saved = clients < 0;
      if (saved) mockServer.saved = names.map((name) => workout(name)); else mockServer.programs = rows(names, clients);
      const [before, now] = [await show(size, text, saved, OldPage), await show(size, text, saved)];
      for (const name of names) {
        const was = before.name(name);
        const whole = cut([was], text).length === 0 && broken([was], text).length === 0;
        if (!whole) { other += 1; continue; }
        same_ += 1;
        const [a, b] = [frames(before, name), frames(now, name)];
        const near = (x: string, y: string) => x.split(" ").every((v, k) => v === y.split(" ")[k] || Math.abs(Number(v) - Number(y.split(" ")[k])) < 0.7);
        if (a.length !== b.length || !a.every((l, k) => near(l, b[k]))) bad.push(`${text} ${clients} ${name}: ${a.filter((l, i) => l !== b[i])[0]} -> ${b.filter((l, i) => l !== a[i])[0]}`);
      }
    }
    console.log("SCRATCH same", size, same_, "were not whole", other, "changed", bad.length, "\n" + bad.slice(0, 40).join("\n"));
    expect(bad).toEqual([]);
  });
  it("names of any kind: none broken, none cut that main shows whole, nothing out of its card", async () => {
    const bad: string[] = []; let [n, over, three, dots] = [0, 0, 0, 0];
    for (const text of TEXTS) for (const clients of [0, 1, 12, 1000, -1]) for (let k = 0; k < 2; k += 1) {
      const names = made(10); const saved = clients < 0;
      if (saved) mockServer.saved = names.map((name) => workout(name)); else mockServer.programs = rows(names, clients);
      const page = await show(size, text, saved);
      const room = PHONES[size][0] - 48 - 36 - 2 * StyleSheet.hairlineWidth - 8 - 18;
      const main = alone(names.map((say) => ({ style: typography.h3, say, room })), text);
      const lost = new Set(cut(names.map(page.name), text));
      names.forEach((name, i) => {
        n += 1;
        const [card, title] = [page.card(name), page.name(name)];
        if (lost.has(name) && main[i].height <= 50 * text + 1) bad.push(`cut ${text} ${clients} ${name}`);
        if (lost.has(name)) dots += 1;
        if (title.height > 2.5 * 28 * Math.min(text, 1.7)) three += 1;
        if (title.x < card.x + 40) over += 1;
        const b = broken([title], text); if (b.length) bad.push(`broken ${text} ${clients} ${name}: ${b}`);
        for (const p of page.lines(name)) if (p.x < card.x + 15 || p.x + p.width > card.x + card.width - 15 || p.y < card.y || p.y + p.height > card.y + card.height + 0.5) bad.push(`out ${text} ${clients} ${name}: ${words(p.part)}`);
        const ls = page.lines(name); ls.slice(0, -1).forEach((p, j) => { const q = ls[j + 1]; const clash = p.x < q.x + q.width - 1.01 && q.x < p.x + p.width - 1.01 && p.y < q.y + q.height - 1.01 && q.y < p.y + p.height - 1.01; if (clash) bad.push(`over ${text} ${clients} ${name}: ${words(p.part)} / ${words(q.part)}`); });
      });
    }
    console.log("SCRATCH any", size, "cards", n, "ring over", over, "three lines", three, "cut (main too)", dots, "bad", bad.length, "\n" + bad.slice(0, 40).join("\n"));
    expect(bad).toEqual([]);
  });
});
