import React from "react";
import { Dimensions, ScrollView, StyleSheet, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

type Row = Record<string, unknown>;
const mockServer = { programs: [] as Row[], saved: [] as Row[], asked: [] as string[] };
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: async (url: string, o?: { params?: unknown }) => { mockServer.asked.push(url + JSON.stringify(o?.params ?? {})); return { data: url.startsWith("/v1/coach/programs") ? { items: url.endsWith("saved-workouts") ? mockServer.saved : mockServer.programs, next_cursor: null, goal_tags: [] } : [] }; } },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("@expo/vector-icons", () => { const { Text: Letter } = jest.requireActual("react-native"); return { Ionicons: ({ size = 24 }: { size?: number }) => <Letter allowFontScaling={false} style={{ fontFamily: "ionicons", fontSize: size }}>{"\uf100"}</Letter> }; });
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: true }) }));
jest.mock("../../../../config/featureFlags", () => { const actual = jest.requireActual("../../../../config/featureFlags"); return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, mwbAutosave: true, coachLessons: false } }; });
// every row at once, whatever the list would draw first
jest.mock("react-native/Libraries/Lists/FlatList", () => {
  const R = jest.requireActual("react"); const { ScrollView: S } = jest.requireActual("react-native");
  return { __esModule: true, default: (p: any) => R.createElement(S, { contentContainerStyle: p.contentContainerStyle }, p.ListHeaderComponent, ...p.data.map((item: any, index: number) => R.createElement(R.Fragment, { key: item.id }, p.renderItem({ item, index }))), p.data.length ? null : p.ListEmptyComponent, p.ListFooterComponent) };
});
import { onPhone, type Part, type Placed } from "../../../../testSupport/phoneScreen";
import { typography } from "../../../../theme/tokens";
import Now from "../ProgramsLibraryScreen";
import Before from "../Ls3Before";
import Main from "../Ls3Main";
jest.setTimeout(1_200_000);
const PAGES = { now: Now, before: Before, main: Main } as const;
type Page = keyof typeof PAGES;
type Host = Part & { parent: Host | null };
const flat = (n: Part) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Row;
const words = (n: Part | string): string => (typeof n === "string" ? n : (n.children ?? []).map(words).join(""));
const texts = (n: Part | string): Part[] => (typeof n === "string" ? [] : n.type === "Text" ? [n] : (n.children ?? []).flatMap(texts));
const inside = (n: Part | string): Part[] => (typeof n === "string" ? [] : [n, ...(n.type === "Text" ? [] : (n.children ?? []).flatMap(inside))]);
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const WINDOW = Dimensions.get("window");
let client = new QueryClient();
afterEach(() => { client.clear(); Dimensions.set({ window: WINDOW, screen: WINDOW }); });
const Stack = createNativeStackNavigator();
async function show(which: Page, width: number, text: number, saved = false, height = 844, room = 200_000) {
  const window = { width, height, scale: 3, fontScale: text };
  Dimensions.set({ window, screen: window });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  mockServer.asked = [];
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}><NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="ProgramsLibrary" component={PAGES[which]} /></Stack.Navigator>
      </NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
  if (saved) { await fireEvent.press(screen.getByLabelText("Saved workouts")); await settle(); }
  let list = screen.getByRole("header", { name: "Programs" }) as unknown as Host;
  while (list.parent && !/ScrollView$/.test(list.type)) list = list.parent as Host;
  const plain = (n: Part): Part => ({ type: n.type, props: n.props, children: (n.children ?? []).map((c) => (typeof c === "string" ? c : plain(c))) });
  const all = onPhone([plain(list.parent as Host)], { width, height: room, fontScale: text, insets: { top: 47, bottom: 0, left: 0, right: 0 } });
  const cards = all.filter(({ part }) => part.props.accessibilityRole === "button" && /Opens the (program|workout builder)/.test(String(part.props.accessibilityHint)));
  const asked = mockServer.asked;
  await screen.unmount();
  const byPart = new Map(all.map((p) => [p.part, p]));
  return { all, asked, cards: cards.map((card) => { const parts = inside(card.part).map((p) => byPart.get(p) as Placed).filter(Boolean); const lines = texts(card.part).filter((t) => flat(t).fontFamily !== "ionicons").map((t) => byPart.get(t) as Placed); return { card, parts, lines, label: String(card.part.props.accessibilityLabel) }; }) };
}
type Card = Awaited<ReturnType<typeof show>>["cards"][number];
const alone = (jobs: { style: object; most?: unknown; say: string; room: number }[], text: number) =>
  onPhone(jobs.map(({ style, most, say, room }): Part => ({ type: "View", props: { style: { width: room, alignItems: "flex-start" } }, children: [{ type: "Text", props: { style: { ...style, marginTop: 0 }, maxFontSizeMultiplier: most }, children: [say] }] })), { width: 9000, height: 2_000_000, fontScale: text }).filter(({ part }) => part.type === "Text");
const same = (p: Placed) => ({ style: { ...flat(p.part), flex: undefined, flexGrow: undefined, flexShrink: undefined }, most: p.part.props.maxFontSizeMultiplier, say: words(p.part), room: p.width });
const program = (name: string, over: Row = {}): Row => ({ id: `${name}|${JSON.stringify(over)}`, name, description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 24, assigned_count: 12, package_count: 2, is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over });
const workout = (name: string, over: Row = {}): Row => ({ id: `${name}|${JSON.stringify(over)}`, name, type: "strength", exercise_count: 6, duration_estimate_minutes: 45, ...over });

const ROUND2 = ["Strength and Conditioning, Phase 1", "Strength and Conditioning, Phase 2", "Strength and Conditioning, Phase 3", "Hypertrophy block one", "Mobility for desk workers", "Strengthening and conditioning for new mothers", "Twelve weeks to a first pull-up for complete beginners", "STRENGTHENING", "WEIGHTLIFTING", "HYPERTROPHY", "CONDITIONING", "BODYBUILDING"];
const OWN = ["Tone", "Couch to 5K", "Summer Shred 2027", "Beginner Strength 3x per week", "12 Week Fat Loss Challenge", "Postpartum Core and Pelvic Floor Restore", "Glutes, Hamstrings and Core, Block 2", "MASS BUILDING PHASE ONE", "OFF SEASON STRENGTH AND POWER", "Marathon Preparation Sub 3:30, Weeks 1 to 16", "2027 2028 2029 2030 2031 2032", "Cuerpo completo para principiantes, fase dos", "Pr\u00e9paration physique g\u00e9n\u00e9rale, d\u00e9butants", "Rehabilitation after a knee replacement", "Coach\u2019s \u201cno excuses\u201d plan \u2013 legs", "Push/Pull/Legs Hypertrophy", "Upper/Lower/Full Body", "A B C D E F G H I J K L M N O P Q R S T U V W X Y Z", "Strength  and  Conditioning,  Phase  1", " Edges with spaces "];
const HARD = ["iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii", "WWWWWWWWWWWWWWWW", "12345678901234567890", "Oberk\u00f6rperkr\u00e4ftigung f\u00fcr Fortgeschrittene", "Strength-Endurance-Mobility", "Olympic Weightlifting Fundamentals for Masters Athletes 40+"];
const NAMES = [...ROUND2, ...OWN, ...HARD];
const COUNTS = [0, 1, 9, 12, 100, 1000];
const say = (...a: unknown[]) => process.stdout.write(`LS3 ${a.join(" ")}\n`);
/** What is wrong with these cards, by name. */
function faults(cards: Card[], names: string[], text: number, width: number, skip: Set<string>) {
  const out: string[] = [];
  const all = cards.flatMap((c, i) => c.lines.map((l) => ({ l, i })));
  const free = alone(all.map(({ l }) => same(l)), text);
  all.forEach(({ l, i }, k) => {
    const said = words(l.part); const isName = said === names[i];
    if (free[k].height > l.height + 1 && isName && !skip.has(names[i])) out.push(`cut ${said}`);
    if (free[k].height > l.height + 1 && !isName && !l.part.props.numberOfLines) out.push(`line cut ${said}`);
  });
  const each = all.flatMap(({ l }) => words(l.part).split(/\s/).filter(Boolean).map((w) => ({ ...same(l), say: w, room: 90_000, has: l.width })));
  alone(each, text).forEach(({ width: w }, k) => { if (w > each[k].has + 0.7) out.push(`broken ${each[k].say}`); });
  for (const { card, parts, lines } of cards) {
    for (const p of parts) if (p.x < card.x - 0.4 || p.x + p.width > card.x + card.width + 0.4 || p.y < card.y - 0.4 || p.y + p.height > card.y + card.height + 0.4) out.push(`leaves its card ${p.part.type} ${words(p.part)}`);
    if (card.x + card.width > width + 0.4 || card.height < 44) out.push(`card ${card.width}x${card.height}`);
    lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => { if (a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1) out.push(`over each other ${words(a.part)} / ${words(b.part)}`); }));
  }
  return [...new Set(out)];
}
/** Names this card shows whole: nothing cut and no word broken. */
function wholeOf(cards: Card[], names: string[], text: number) {
  const titles = cards.map((c, i) => c.lines.find((l) => words(l.part) === names[i]) as Placed);
  const free = alone(titles.map(same), text);
  const per = titles.map((t) => words(t.part).split(/\s/).filter(Boolean));
  const w = alone(per.flatMap((ws, i) => ws.map((s) => ({ ...same(titles[i]), say: s, room: 90_000 }))), text); let k = 0;
  return titles.map((t, i) => { const broken = per[i].map(() => w[k++].width > t.width + 0.7).some(Boolean); return free[i].height <= t.height + 1 && !broken; });
}

describe("LS3", () => {
  it("names beside main at the sizes of the order", async () => {
    const wrong: string[] = []; let cards = 0;
    for (const width of [360, 375, 390, 412]) for (const text of [1, 1.15, 1.3]) {
      const row: string[] = [];
      mockServer.programs = NAMES.map((n) => program(n));
      const main = await show("main", width, text); const wholeMain = wholeOf(main.cards, NAMES, text);
      for (const count of COUNTS) {
        mockServer.programs = NAMES.map((n) => program(n, { assigned_count: count }));
        const now = await show("now", width, text); const whole = wholeOf(now.cards, NAMES, text); cards += now.cards.length;
        NAMES.forEach((n, i) => { if (wholeMain[i] && !whole[i]) wrong.push(`${width}/${text}/${count} ${n}`); });
        row.push(`${count}:${whole.filter(Boolean).length}`);
      }
      mockServer.saved = NAMES.map((n) => workout(n));
      const mainSaved = wholeOf((await show("main", width, text, true)).cards, NAMES, text);
      const saved = wholeOf((await show("now", width, text, true)).cards, NAMES, text); cards += NAMES.length;
      NAMES.forEach((n, i) => { if (mainSaved[i] && !saved[i]) wrong.push(`${width}/${text}/saved ${n}`); });
      say(`whole of ${NAMES.length} at ${width}/${text}: main ${wholeMain.filter(Boolean).length}, now ${row.join(" ")}, saved main ${mainSaved.filter(Boolean).length} now ${saved.filter(Boolean).length}`);
    }
    say("cards", cards); expect(wrong).toEqual([]);
  });

  it("nothing breaks, leaves its card or lies over another, 320 to 430 wide, 85 to 310 percent", async () => {
    const wrong: Record<string, string[]> = {}; let cards = 0;
    for (const width of [320, 335, 345, 360, 375, 384, 393, 402, 412, 430]) for (const text of [0.85, 0.94, 1, 1.1, 1.2, 1.35, 1.5, 1.7, 2, 2.35, 2.75, 3.1]) {
      mockServer.programs = NAMES.map((n) => program(n));
      const wholeMain = wholeOf((await show("main", width, text)).cards, NAMES, text);
      const skip = new Set(NAMES.filter((_, i) => !wholeMain[i]));
      const list = NAMES.map((n, i) => ({ n, o: { assigned_count: COUNTS[(i + width) % 6], filled_days: i % 3 ? 24 : 20, description: i % 2 ? "Four days, simple lifts.\n\nAdd a little each week, and rest when a joint asks for it." : null, is_regime: i % 5 === 0, can_edit: i % 4 !== 0, weeks: [6, 52, 1, 24, 12][i % 5] } }));
      mockServer.programs = list.map(({ n, o }) => program(n, o));
      const now = await show("now", width, text); cards += now.cards.length;
      for (const f of faults(now.cards, NAMES, text, width, skip)) (wrong[f] ??= []).push(`${width}/${text}`);
      mockServer.saved = NAMES.map((n, i) => workout(n, { type: ["strength", "cardio", "mobility"][i % 3], exercise_count: 1 + i, duration_estimate_minutes: [45, 145, null, 5][i % 4] }));
      const saved = await show("now", width, text, true); cards += saved.cards.length;
      for (const f of faults(saved.cards, NAMES, text, width, skip)) (wrong[`saved ${f}`] ??= []).push(`${width}/${text}`);
    }
    say("cards", cards); for (const [f, at] of Object.entries(wrong)) say("FAULT", f, at.length, at.slice(0, 12).join(" "));
    expect(Object.keys(wrong).filter((f) => !/WWWW|Strength-Endurance/.test(f))).toEqual([]);
  });

  it("a card whose name was whole does not move", async () => {
    const moved: string[] = []; let [stood, was] = [0, 0];
    for (const width of [320, 360, 375, 390, 402, 412, 430]) for (const text of [0.85, 1, 1.15, 1.3, 1.6, 2, 2.6, 3.1]) for (const saved of [false, true]) {
      const list = NAMES.map((n, i) => program(n, { assigned_count: COUNTS[(i + width) % 6], filled_days: i % 3 ? 24 : 20, description: i % 2 ? "Four days, simple lifts. Add a little each week, and rest when a joint asks for it." : null, is_regime: i % 5 === 0, can_edit: i % 4 !== 0 }));
      mockServer.programs = list; mockServer.saved = NAMES.map((n) => workout(n, { duration_estimate_minutes: null }));
      const before = await show("before", width, text, saved); const now = await show("now", width, text, saved);
      const whole = wholeOf(before.cards, NAMES, text);
      const shape = (c: Card) => c.parts.map((p) => [p.x - c.card.x, p.y - c.card.y, p.width, p.height]);
      NAMES.forEach((n, i) => { if (!whole[i]) return; was += 1; const [a, b] = [shape(before.cards[i]), shape(now.cards[i])]; const far = a.length !== b.length ? 999 : Math.max(...a.flatMap((r, k) => r.map((v, q) => Math.abs(v - b[k][q])))); if (far <= 0.7) stood += 1; else moved.push(`${width}/${text}/${saved ? "saved" : list[i].assigned_count} ${n} by ${far.toFixed(1)}`); });
    }
    say("was whole", was, "stood", stood); moved.slice(0, 40).forEach((m) => say("MOVED", m));
    expect(moved).toEqual([]);
  });

  it("the regime's own name is what the card asks for", async () => {
    const LONG = "Strength and Conditioning, Phase 2 for beginners";
    const out: string[] = [];
    for (const [name, regime] of [["Tone", LONG], [LONG, "Tone"]]) {
      mockServer.programs = [program(name, { is_regime: true, regime_display_name: regime })];
      const [card] = (await show("now", 375, 1)).cards;
      const title = card.lines.find((l) => words(l.part) === regime) as Placed;
      const last = card.lines.at(-1) as Placed;
      out.push(`${regime}: ${wholeOf([card], [regime], 1)[0] ? "whole" : "cut"}, last line ${words(last.part)}, ${last.x > title.x + title.width ? "beside" : "under"}`);
    }
    say(out.join(" | "));
    expect(out).toEqual([`${LONG}: whole, last line 12 clients, under`, "Tone: whole, last line clients, beside"]);
  });

  it("the spoken label is main's sentence, then the description; the same reads", async () => {
    const list = NAMES.map((n, i) => program(n, { goal_tag: i % 2 ? "Strength" : null, assigned_count: COUNTS[i % 6], package_count: i % 3, is_regime: i % 5 === 0, regime_display_name: i % 10 ? null : "House plan", can_edit: i % 4 !== 0, filled_days: i }));
    mockServer.programs = list; mockServer.saved = NAMES.map((n, i) => workout(n, { exercise_count: i, duration_estimate_minutes: i % 2 ? 45 : null }));
    const main = await show("main", 390, 1);
    const bare = await show("now", 390, 1);
    expect(bare.cards.map((c) => c.label)).toEqual(main.cards.map((c) => c.label));
    expect(bare.asked).toEqual(main.asked);
    const long = `First part.\n\n\n${"A little more each week. ".repeat(80)}\n\tEnd.`;
    mockServer.programs = list.map((p) => ({ ...p, description: long }));
    const now = await show("now", 390, 1);
    expect(now.cards.map((c) => c.label)).toEqual(main.cards.map((c) => `${c.label}, ${long.replace(/\s+/g, " ").trim()}`));
    say("2,000 letters: card heights", [...new Set(now.cards.map((c) => c.card.height.toFixed(0)))].join(" "));
    const [a, b] = [await show("main", 390, 1, true), await show("now", 390, 1, true)];
    expect(b.cards.map((c) => c.label)).toEqual(a.cards.map((c) => c.label));
    expect(b.asked).toEqual(a.asked);
    say("reads", JSON.stringify(b.asked));
  });

  it("what a coach sees without a scroll", async () => {
    const note = "Four days, simple lifts. Add a little each week, and rest when a joint asks for it.";
    for (const [width, height, edge] of [[390, 844, 34], [375, 667, 0], [360, 640, 0]]) for (const [what, names, filled] of [["drawn", ["Strength foundations", "Lean and strong", "Spring reset", "Return to running"], 24], ["drawn, days missing", ["Strength foundations", "Lean and strong", "Spring reset", "Return to running"], 20], ["phases", ROUND2.slice(0, 3), 24]] as const) for (const page of ["before", "now"] as const) {
      mockServer.programs = names.map((n) => program(n, { description: note, filled_days: filled }));
      const { all, cards } = await show(page, width, 1, false, height, height - 60 - edge);
      const list = all.find(({ part }) => /ScrollView$/.test(part.type) && part.props.horizontal !== true) as Placed; const end = list.y + list.height;
      say("SEEN", `${width}x${height}`, what, page, `list ends ${end.toFixed(0)}:`, cards.map(({ card }) => (card.y + card.height <= end ? "whole" : card.y < end ? `${(end - card.y).toFixed(0)} of ${card.height.toFixed(0)}` : "-")).join(", "));
    }
  });

  it("empty and odd names do not stop the page", async () => {
    mockServer.programs = [program("", { description: "   \n " }), program("   "), program("x", { assigned_count: 1234567 }), program("y", { weeks: 1, days_per_week: 1, filled_days: 0, assigned_count: 1 })];
    for (const width of [320, 390]) for (const text of [0.85, 1, 3.1]) { const now = await show("now", width, text); expect(now.cards).toHaveLength(4); say(width, text, now.cards.map((c) => `${c.card.height.toFixed(0)}[${c.lines.map((l) => words(l.part)).join("|")}]`).join(" ")); }
  });

  it("what a card's height does when the number of clients grows", async () => {
    for (const name of ["Hypertrophy block one", "Strength and Conditioning, Phase 1", "Glutes, Hamstrings and Core, Block 2", "Kettlebells"]) for (const width of [360, 375, 390, 412]) {
      const out: string[] = [];
      for (const assigned_count of [0, 1, 2, 9, 10, 99, 100, 999, 1000]) { mockServer.programs = [program(name, { assigned_count, description: "Four days, simple lifts. Add a little each week, and rest when a joint asks for it." })]; const [c] = (await show("now", width, 1)).cards; const [b] = (await show("before", width, 1)).cards; out.push(`${assigned_count}:${b.card.height.toFixed(0)}>${c.card.height.toFixed(0)}`); }
      say(name, width, out.join(" "));
    }
  });
});
