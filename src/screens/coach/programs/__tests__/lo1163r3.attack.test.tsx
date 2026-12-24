import React from "react";
import { writeSync } from "fs";
import { Dimensions, StyleSheet } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

type Row = Record<string, unknown>;
const mockServer = { programs: [] as Row[], saved: [] as Row[], asked: [] as string[] };
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: async (url: string, config?: { params?: Row }) => {
      mockServer.asked.push(`${url} ${JSON.stringify(config?.params ?? {})}`);
      return { data: url.startsWith("/v1/coach/programs") ? { items: url.endsWith("saved-workouts") ? mockServer.saved : mockServer.programs, next_cursor: null, goal_tags: ["Strength", "Fat loss"] } : [] };
    },
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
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
import { onPhone as onHyphen } from "../../../../testSupport/loHyphenScreen";
import Head from "../ProgramsLibraryScreen";
import Old from "../LoOldPage";
import Main from "../LoMainPage";

jest.setTimeout(900_000);
const say = (s: string) => writeSync(1, `LO| ${s}\n`);
type Host = Part & { parent: Host | null };
type Lay = typeof onPhone;
const flat = (n: Part) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Row;
const words = (n: Part | string): string => (typeof n === "string" ? n : (n.children ?? []).map(words).join(""));
const texts = (n: Part | string): Part[] => (typeof n === "string" ? [] : n.type === "Text" ? [n] : (n.children ?? []).flatMap(texts));
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const WINDOW = Dimensions.get("window");
let client = new QueryClient();
beforeEach(() => { Object.assign(mockServer, { programs: [], saved: [], asked: [] }); });
afterEach(() => { client.clear(); Dimensions.set({ window: WINDOW, screen: WINDOW }); });
const Stack = createNativeStackNavigator();
const HIGH: Record<number, [number, number, number]> = { 360: [640, 24, 0], 375: [667, 20, 0], 390: [844, 47, 34], 412: [915, 24, 0] };

async function show(Page: React.ComponentType, width: number, text: number, saved = false, lay: Lay = onPhone) {
  const [height, top, bottom] = HIGH[width] ?? [800, 24, 0];
  const window = { width, height, scale: 3, fontScale: text };
  Dimensions.set({ window, screen: window });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}><NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="ProgramsLibrary" component={Page} /></Stack.Navigator>
      </NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
  if (saved) { await fireEvent.press(screen.getByLabelText("Saved workouts")); await settle(); }
  let list = screen.getAllByRole("button", { name: /, / })[0] as unknown as Host;
  while (!(/ScrollView$/.test(list.type) && !list.props.horizontal)) list = list.parent as Host;
  const plain = (n: Part): Part => ({ type: n.type, props: n.props, children: (n.children ?? []).map((c) => (typeof c === "string" ? c : plain(c))) });
  const insets = { top, bottom: 0, left: 0, right: 0 };
  const all = lay([plain(list.parent as Host)], { width, height: height - 60 - bottom, fontScale: text, insets });
  await screen.unmount();
  client.clear();
  const cards = all.filter(({ part }) => part.props.accessibilityRole === "button" && /, /.test(String(part.props.accessibilityLabel)));
  const card = (name: string) => cards.find(({ part }) => String(part.props.accessibilityLabel).startsWith(`${name}, `)) as Placed;
  const lines = (name: string) => texts(card(name).part).filter((t) => flat(t).fontFamily !== "ionicons").map((t) => all.find(({ part }) => part === t) as Placed);
  const scroll = all.find(({ part }) => /ScrollView$/.test(part.type) && !part.props.horizontal) as Placed;
  return { all, cards, card, lines, scroll, name: (name: string) => lines(name).find(({ part }) => words(part) === name) as Placed };
}
type Shown = Awaited<ReturnType<typeof show>>;
const alone = (jobs: { style: object; most?: unknown; say: string; room: number }[], text: number, lay: Lay = onPhone) =>
  lay(jobs.map(({ style, most, say: s, room }): Part => ({ type: "View", props: { style: { width: room, alignItems: "flex-start" } }, children: [{ type: "Text", props: { style: { ...style, marginTop: 0, flex: undefined }, maxFontSizeMultiplier: most }, children: [s] }] })), { width: 9000, height: 90_000, fontScale: text }).filter(({ part }) => part.type === "Text");
const same = (p: Placed) => ({ style: flat(p.part), most: p.part.props.maxFontSizeMultiplier, say: words(p.part), room: p.width });
const cut = (placed: Placed[], text: number, lay: Lay = onPhone) => alone(placed.map(same), text, lay).flatMap(({ height }, i) => (height > placed[i].height + 1 ? [words(placed[i].part)] : []));
const broken = (placed: Placed[], text: number) => {
  const each = placed.flatMap((p) => words(p.part).split(/\s/).filter(Boolean).map((s) => ({ ...same(p), say: s, room: 9000, has: p.width })));
  return alone(each, text).flatMap(({ width }, i) => (width > each[i].has + 0.7 ? [each[i].say] : []));
};
const program = (name: string, over: Row = {}): Row => ({ id: name, name, description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 24, assigned_count: 12, package_count: 2, is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over });
const workout = (name: string, over: Row = {}): Row => ({ id: name, name, type: "strength", exercise_count: 6, duration_estimate_minutes: 45, ...over });

const TEN = Array.from({ length: 10 }, (_, i) => `Strength and Conditioning, Phase ${i + 1}`);
const LS = ["Hypertrophy block one", "Mobility for desk workers", "Strengthening and conditioning for new mothers", "STRENGTHENING", "WEIGHTLIFTING", "HYPERTROPHY BLOCK", "CONDITIONING", "BODYBUILDING"];
const MINE = [
  "Upper/Lower Split for Busy Parents, Block 2", "Marathon Preparation and Recovery, Phase 2", "Phase 2: Strength and Conditioning", "Return to Running, Weeks 1-6",
  "At-home dumbbell strength for women over 40", "Strength-Endurance Block 2", "High-Intensity Conditioning, Phase 2", "Bodybuilding Fundamentals, Phase 10",
  "Glutes & Legs, 3 days (no barbell)", "Olympic Weightlifting Foundations, Phase 2",
];
const GROUPS = [TEN, LS, MINE];
const WIDTHS = [360, 375, 390, 412];
const TEXT = [1, 1.15, 1.3];

it.each(WIDTHS)("ATTACK A names at %i wide beside main and beside round 2", async (width) => {
  const bad: string[] = [];
  for (const text of TEXT) for (const names of GROUPS) {
    mockServer.programs = names.map((n) => program(n));
    const main = await show(Main, width, text);
    const lostOnMain = cut(names.map(main.name), text);
    for (const clients of [0, 1, 12, 1000]) {
      mockServer.programs = names.map((n) => program(n, { assigned_count: clients }));
      const [old, head] = [await show(Old, width, text), await show(Head, width, text)];
      const [lostOld, lost] = [cut(names.map(old.name), text), cut(names.map(head.name), text)];
      const split = broken(names.map(head.name), text);
      if (lost.length || split.length) say(`A ${width} x${text} ${clients} clients HEAD cut [${lost}] broken [${split}]`);
      if (clients === 12) say(`A ${width} x${text} 12 clients cut: main ${lostOnMain.length} old ${lostOld.length} head ${lost.length} of ${names.length}; heights ${names.map((n) => Math.round(head.card(n).height)).join(",")}`);
      lost.filter((n) => !lostOnMain.includes(n)).forEach((n) => bad.push(`${width} x${text} ${clients}: ${n} cut, whole on main`));
      split.forEach((n) => bad.push(`${width} x${text} ${clients}: ${n} broken`));
      check(head, names, bad, `${width} x${text} ${clients}`);
      bad.push(...moved(old, head, names.filter((n) => !lostOld.includes(n) && !broken([old.name(n)], text).length)).map((m) => `${width} x${text} ${clients}: ${m}`));
    }
    mockServer.saved = names.map((n) => workout(n));
    const [mainS, head] = [await show(Main, width, text, true), await show(Head, width, text, true)];
    const lostS = cut(names.map(head.name), text);
    lostS.filter((n) => !cut(names.map(mainS.name), text).includes(n)).forEach((n) => bad.push(`${width} x${text} saved: ${n} cut, whole on main`));
    broken(names.map(head.name), text).forEach((n) => bad.push(`${width} x${text} saved: ${n} broken`));
    check(head, names, bad, `${width} x${text} saved`);
  }
  bad.forEach((b) => say(`A BAD ${b}`));
  expect(bad).toEqual([]);
});

/** Every text inside its card, no text over another. */
function check(page: Shown, names: string[], bad: string[], where: string) {
  for (const n of names) {
    const c = page.card(n); const t = page.lines(n);
    for (const p of t) if (p.x < c.x || p.y < c.y || p.x + p.width > c.x + c.width + 0.4 || p.y + p.height > c.y + c.height + 0.4) bad.push(`${where}: ${n}: "${words(p.part)}" leaves the card`);
    t.forEach((p, i) => t.slice(i + 1).forEach((q) => { if (p.x < q.x + q.width - 0.7 && q.x < p.x + p.width - 0.7 && p.y < q.y + q.height - 0.7 && q.y < p.y + p.height - 0.7) bad.push(`${where}: ${n}: two lines over each other`); }));
  }
}
/** Cards whose name was whole: is every part at the same place in its card? */
function moved(old: Shown, head: Shown, names: string[]): string[] {
  return names.flatMap((n) => {
    const at = (page: Shown) => [page.card(n), ...page.lines(n)].flatMap((p, i, [c]) => (i ? [p.x - c.x, p.y - c.y, p.width, p.height] : [p.width, p.height]));
    const [a, b] = [at(old), at(head)];
    // an edge lies on a third of a point: two edges, two thirds
    return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 0.7) ? [] : [`${n} was whole and moved`];
  });
}

it.each(WIDTHS)("ATTACK B a phone that turns a line after a hyphen, %i wide", async (width) => {
  const HYPHENS = ["Strength-Endurance Block 2", "Post-Transformation Reset", "High-Intensity Conditioning", "Push-Pull-Legs, Phase 2", "At-home strength, Phase 2", "First pull-up in 12 weeks", "Pre-Competition Peaking, Week 1-3", "Hyper-Trophy", "Strength-Endurance-Hypertrophy Mix", "Low-Impact Conditioning, Phase 2"];
  const bad: string[] = [];
  for (const text of TEXT) for (const clients of [0, 12, 1000]) {
    mockServer.programs = HYPHENS.map((n) => program(n, { assigned_count: clients }));
    const [old, head] = [await show(Old, width, text, false, onHyphen), await show(Head, width, text, false, onHyphen)];
    const lostOld = cut(HYPHENS.map(old.name), text, onHyphen);
    cut(HYPHENS.map(head.name), text, onHyphen).forEach((n) => bad.push(`${width} x${text} ${clients}: ${n} cut`));
    moved(old, head, HYPHENS.filter((n) => !lostOld.includes(n))).forEach((m) => say(`B ${width} x${text} ${clients} clients: ${m}: old ${Math.round(old.card(m.replace(/ was whole.*/, "")).height)} head ${Math.round(head.card(m.replace(/ was whole.*/, "")).height)}`));
  }
  bad.forEach((b) => say(`B BAD ${b}`));
  expect(bad).toEqual([]);
});

it.each([[390, 2], [375, 1]])("ATTACK C thirty programs at %i wide: %i whole cards and the start of the next", async (width, least) => {
  const D = "Four days, simple lifts, small jumps each week, and rest when a joint asks for it.";
  const lists: Record<string, Row[]> = {
    "short names": Array.from({ length: 30 }, (_, i) => program(`Block ${i + 1}`, { description: D, assigned_count: 38 - i })),
    "short names, days missing": Array.from({ length: 30 }, (_, i) => program(`Block ${i + 1}`, { description: D, filled_days: 20 })),
    "ten phases first": [...TEN.map((n) => program(n, { description: D })), ...Array.from({ length: 20 }, (_, i) => program(`Block ${i + 1}`, { description: D }))],
    "ten phases first, no description": [...TEN.map((n) => program(n)), ...Array.from({ length: 20 }, (_, i) => program(`Block ${i + 1}`))],
  };
  for (const [what, rows] of Object.entries(lists)) for (const text of [1, 1.15, 1.3]) {
    mockServer.programs = rows;
    for (const [which, Page] of [["head", Head], ["old", Old], ["main", Main]] as const) {
      const page = await show(Page, width, text);
      const end = page.scroll.y + page.scroll.height;
      const seen = page.cards.map((c) => ({ whole: c.y + c.height <= end + 0.5, part: Math.max(0, Math.min(end, c.y + c.height) - c.y), h: c.height }));
      const whole = seen.filter((s) => s.whole).length;
      say(`C ${width} x${text} ${what}: ${which} ${whole} whole, next shows ${Math.round(seen[whole]?.part ?? 0)} of ${Math.round(seen[whole]?.h ?? 0)}; first card ${Math.round(seen[0].h)}; first at ${Math.round(page.cards[0].y)}; list ends ${Math.round(end)}`);
      if (which === "head" && text === 1 && what === "short names") { expect(whole).toBe(least); expect(seen[whole].part).toBeGreaterThan(0); }
    }
  }
});

it("ATTACK D the spoken label is main's sentence, then the description; the requests are the same", async () => {
  mockServer.programs = [
    program("Phase 2", { description: " One.\n\nTwo. ", goal_tag: "Strength", assigned_count: 1, package_count: 1 }),
    program("Regime one", { is_regime: true, regime_display_name: "Shown name", can_edit: false, filled_days: 2, assigned_count: 0 }),
    program("Bare"),
  ];
  mockServer.saved = [workout("Lower body A"), workout("Bare", { duration_estimate_minutes: null, exercise_count: 1 })];
  const labels: Record<string, string[]> = {}; const asked: Record<string, string[]> = {};
  for (const [which, Page] of [["head", Head], ["main", Main]] as const) for (const saved of [false, true]) {
    mockServer.asked = [];
    const page = await show(Page, 390, 1, saved);
    labels[`${which} ${saved}`] = page.cards.map(({ part }) => String(part.props.accessibilityLabel));
    asked[`${which} ${saved}`] = mockServer.asked;
  }
  Object.entries(labels).forEach(([k, v]) => say(`D ${k}: ${v.join(" || ")}`));
  Object.entries(asked).forEach(([k, v]) => say(`D asked ${k}: ${v.join(" || ")}`));
  expect(labels["head true"]).toEqual(labels["main true"]);
  expect(labels["head false"]).toEqual(labels["main false"].map((l, i) => (i ? l : `${l}, One. Two.`)));
  expect(asked["head false"]).toEqual(asked["main false"]);
  expect(asked["head true"]).toEqual(asked["main true"]);
});

it("ATTACK E every width from 320 to 440 at normal text, and every text size from 85 to 200 percent at 375", async () => {
  const bad: string[] = []; const odd = [...TEN.slice(0, 3), ...MINE.slice(0, 7)];
  const places: [number, number][] = [...Array.from({ length: 41 }, (_, i) => [320 + i * 3, 1] as [number, number]), ...Array.from({ length: 24 }, (_, i) => [375, 0.85 + i * 0.05] as [number, number])];
  for (const [width, text] of places) {
    mockServer.programs = odd.map((n) => program(n));
    const main = await show(Main, width, text);
    const whole = odd.filter((n) => !cut([main.name(n)], text).length);
    const head = await show(Head, width, text);
    cut(whole.map(head.name), text).forEach((n) => bad.push(`${width} x${text}: ${n} cut, whole on main`));
    broken(odd.map(head.name), text).forEach((n) => bad.push(`${width} x${text}: ${n} broken`));
    check(head, odd, bad, `${width} x${text}`);
    if (text === 1 || text > 1.4) say(`E ${width} x${text.toFixed(2)}: whole on main ${whole.length}, cut at the head ${cut(odd.map(head.name), text).length}, number at the right on ${odd.filter((n) => words(head.lines(n).at(-1)!.part) === "clients").length} of ${odd.length}`);
  }
  bad.forEach((b) => say(`E BAD ${b}`));
  expect(bad).toEqual([]);
});

it.each([320, ...WIDTHS])("ATTACK F cards with everything on them, %i wide", async (width) => {
  const bad: string[] = []; const D = "Four days, simple lifts,\n\nsmall jumps each week, and rest when a joint asks for it.";
  const names = [TEN[1], TEN[9], "Kettlebells", MINE[4], MINE[9], "STRENGTHENING AND CONDITIONING", "Tone", "Pre-season"];
  for (const text of [1, 1.3, 2, 3.1]) for (const clients of [0, 1, 38, 1000]) {
    mockServer.programs = names.map((n, i) => program(n, { description: i % 3 === 2 ? null : D, assigned_count: clients, filled_days: i % 2 ? 2 : 24, can_edit: i % 4 !== 1, is_regime: i % 4 === 3, regime_display_name: i % 4 === 3 ? `${n} as shown` : null, weeks: i % 2 ? 52 : 6, days_per_week: 7 }));
    const page = await show(Head, width, text);
    check(page, names, bad, `${width} x${text} ${clients}`);
    const shown = names.map((n, i) => page.lines(n).find(({ part }) => words(part) === (i % 4 === 3 ? `${n} as shown` : n)) as Placed);
    broken(shown, text).forEach((n) => bad.push(`${width} x${text} ${clients}: ${n} broken`));
    const lost = cut(shown, text);
    if (lost.length || text === 1) say(`F ${width} x${text} ${clients} clients: cut [${lost}]; heights ${names.map((n) => Math.round(page.card(n).height)).join(",")}`);
  }
  bad.forEach((b) => say(`F BAD ${b}`));
  expect(bad).toEqual([]);
});

it.each([[375, 0], [375, 1], [390, 0], [360, 0]])("ATTACK G a picture of the places, %i wide (%i)", async (width, plainNames) => {
  const { gzipSync } = jest.requireActual("zlib");
  const D = "Four days, simple lifts, small jumps each week.";
  const rows = [program("Kettlebells", { assigned_count: 38, description: D }), ...TEN.map((n, i) => program(n, { assigned_count: 12 - i, description: i % 3 === 1 ? D : null, filled_days: i === 2 ? 20 : 24 })), program("Lean and strong", { assigned_count: 21, weeks: 12 })];
  mockServer.programs = plainNames ? rows.slice(1) : rows;
  const page = await show(Head, width, 1);
  const out = page.all.map(({ part, x, y, width: w, height: h }) => ({ t: part.type, x, y, w, h, s: flat(part), n: part.props.numberOfLines, say: part.type === "Text" ? words(part) : /TextInput/.test(part.type) ? part.props.placeholder : undefined }));
  const packed = gzipSync(JSON.stringify(out)).toString("base64") as string;
  for (let i = 0; i * 3000 < packed.length; i += 1) writeSync(1, `PIC|${width}_${plainNames}|${i}|${packed.slice(i * 3000, i * 3000 + 3000)}\n`);
});
