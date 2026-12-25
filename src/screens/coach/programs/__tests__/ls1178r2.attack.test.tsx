/** LS-1178 round 2: attack cases on the step Weeks and Days, the five small points and the join. Set-up as in programPageStyleC.test.tsx. */
import React from "react";
import { AccessibilityInfo, Alert, Dimensions, Keyboard, DeviceEventEmitter, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

type Row = Record<string, unknown>;
type Ask = { method: string; url: string; body?: Row };
const mockServer = { program: {} as Row, saved: [] as Row[], fail: null as unknown, hold: null as Promise<void> | null, asks: [] as Ask[], change: (_: Ask) => ({}) as Row };
async function mockAsk(method: string, url: string, body?: Row) {
  const ask = { method, url, body };
  if (/saved-workouts/.test(url)) return { data: { items: mockServer.saved, next_cursor: null } };
  if (!/^\/v1\/coach\/programs\/?[^/]*(\/(days|duplicate|archive|restore).*)?$/.test(url)) return { data: { items: [], next_cursor: null, goal_tags: [] } };
  mockServer.asks.push(ask);
  await mockServer.hold;
  if (mockServer.fail) throw mockServer.fail;
  if (method === "get") return { data: url === "/v1/coach/programs" ? { items: [], next_cursor: null, goal_tags: [] } : mockServer.program };
  mockServer.program = { ...mockServer.program, ...mockServer.change(ask) };
  return { data: mockServer.program };
}
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: (u: string) => mockAsk("get", u), post: (u: string, b: Row) => mockAsk("post", u, b), put: (u: string, b: Row) => mockAsk("put", u, b),
    patch: (u: string, b: Row) => mockAsk("patch", u, b), delete: (u: string) => mockAsk("delete", u),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
let mockSigns = 0; // how many signs were drawn: a row has one, or none
jest.mock("@expo/vector-icons", () => ({
  Ionicons: ({ name, size, ...rest }: { name: string; size: number }) => {
    mockSigns += 1;
    const { View: V } = jest.requireActual("react-native");
    return <V {...rest} testID={`sign-${name}`} style={{ width: size, height: size }} />;
  },
}));
let mockAi = true;
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: mockAi, status: null }) }));
jest.mock("../../../../components/coach/ai-entry/WeekAiSheet", () => ({
  __esModule: true,
  WEEK_AI_TITLES: { progress: "Progress this week with AI", deload: "Make this a deload week" },
  default: ({ onApplied, onClose }: { onApplied: (changes: number, days: number) => void; onClose: () => void }) => {
    const { Pressable } = jest.requireActual("react-native");
    return <Pressable accessibilityLabel="Apply to the week" onPress={() => { onApplied(4, 3); onClose(); }} />;
  },
}));
let mockAutosave = true;
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  return { ...actual, featureFlags: Object.defineProperties({ ...actual.featureFlags }, { mwbAutosave: { get: () => mockAutosave }, coachLessons: { get: () => false } }) };
});
jest.mock("../../CoachWorkoutBuilderScreen", () => {
  const { Text: T } = jest.requireActual("react-native");
  const Builder = ({ route }: { route: { params?: object } }) => <T>{`Builder ${JSON.stringify(route.params ?? {})}`}</T>;
  return { __esModule: true, default: Builder };
});

import { STATUS_BAR_BONE, StatusBarBand } from "../../../../components/StatusBarBand";
import { gold, lightTokens } from "../../../../theme/tokens";
import ProgramsStackNavigator from "../../../../navigation/ProgramsStackNavigator";
import { onPhone, type Part, type Placed } from "../../../../testSupport/phoneScreen";

const GREEN = lightTokens.surface.masthead;
const day = (week_index: number, day_index: number, over: Row = {}): Row => ({
  week_index, day_index, plan_id: `plan-${week_index}-${day_index}`, name: "Full body A", type: "strength", duration_estimate_minutes: 45, exercise_count: 6, updated_at: "x", ...over,
});
const weeksOf = (weeks: number) => Array.from({ length: weeks }, (_, w) => [day(w, 0), day(w, 2, { name: "Upper body" }), day(w, 4, { name: "Conditioning", type: "cardio", exercise_count: 1, duration_estimate_minutes: null })]).flat();
const program = (over: Row = {}): Row => {
  const days = (over.days ?? weeksOf(Number(over.weeks ?? 4))) as Row[];
  return {
    id: "p1", name: "Strength foundations", description: null, goal_tag: "Strength", weeks: 4, days_per_week: 3, filled_days: days.length, assigned_count: 14, package_count: 1, is_regime: false,
    regime_display_name: null, version: 3, can_edit: true, updated_at: "x", archived_at: null, packages: [{ content_id: "c", package_id: "k", package_name: "Partner intro", cadence_kind: "immediate" }], days, ...over,
  };
};
const NAME60 = "Full body strength and conditioning for busy working parents";
const offline = Object.assign(new Error("Network Error"), { isAxiosError: true });
const refused = (status: number, data: Row = {}) => ({ response: { status, data } });

const Tabs = createBottomTabNavigator();
const Clients = () => <Text>Clients</Text>;
const nav = createNavigationContainerRef<ParamListBase>();
const wasWindow = Dimensions.get("window");
const wasOs = Platform.OS;
let client: QueryClient;
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const go = async (to: () => void) => { await act(async () => to()); await settle(); };
const press = async (label: string | RegExp) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };
const open = async (name: string, params?: object) => {
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav}>
          <Tabs.Navigator screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="Programs" component={ProgramsStackNavigator} />
            <Tabs.Screen name="Clients" component={Clients} />
          </Tabs.Navigator>
        </NavigationContainer>
        <StatusBarBand />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
  await go(() => nav.dispatch(StackActions.push(name, params)));
};
const openProgram = () => open("ProgramEditor", { programId: "p1" });
const phone = (width: number, height: number, fontScale = 1) => Dimensions.set({ window: { width, height, scale: 2, fontScale } });

type Host = { type: string; parent: Host | null; props: Record<string, unknown>; children: (Host | string)[]; toJSON: () => Part };
const host = (node: unknown) => node as Host;
const flat = (node: unknown) => (StyleSheet.flatten(host(node).props.style as never) ?? {}) as Record<string, unknown>;
const above = (node: unknown): Host[] => (host(node).parent ? [host(node).parent as Host, ...above(host(node).parent)] : []);
const inside = (node: Host | string): Host[] => (typeof node === "string" ? [] : [node, ...node.children.flatMap(inside)]);
const ground = (node: unknown) => [host(node), ...above(node)].map((n) => flat(n).backgroundColor).find((c) => typeof c === "string" && c !== "transparent");
const hidden = (node: unknown) => [host(node), ...above(node)].some((n) => n.props.importantForAccessibility === "no-hide-descendants" && n.props.accessibilityElementsHidden === true);
/** Compared here and not in an expect: a failed expect would print the whole tree. */
const same = (a: unknown, b: unknown) => a === b;
const words = (node: Host | string): string => (typeof node === "string" ? node.replace(/\u00a0/g, " ") : node.children.map(words).join(""));
/** What a screen reader finds in a part, in its order: a control by its label, a text by its words. */
const read = (node: Host | string): string[] => {
  if (typeof node === "string" || node.props.accessibilityElementsHidden) return [];
  if (node.props.accessibilityRole === "button") return [String(node.props.accessibilityLabel)];
  return node.type === "Text" ? [words(node)] : node.children.flatMap(read);
};
const strip = () => flat(screen.getByTestId("status-bar-band")).backgroundColor;
/** What the native stack hands the phone for the bar of a page, the one in front unless a key is given. */
const bar = (key = nav.getCurrentRoute()?.key) => {
  const root = above(screen.getByTestId("status-bar-band")).at(-1) as Host;
  const page = inside(root).find((n) => n.props.screenId === key) as Host;
  return inside(page).find((n) => n.type === "RNSScreenStackHeaderConfig")?.props ?? {};
};
/** The word an iPhone writes beside Back: the page's own, else the title of the page under it. */
const backWord = () => {
  const stack = nav.getRootState().routes[0].state?.routes ?? [];
  return bar().backTitle ?? bar(stack.at(-2)?.key).title;
};
const top = () => screen.getByTestId("program-top", { includeHiddenElements: true });
const scroller = (node: unknown) => above(node).find((n) => /ScrollView$/.test(n.type));
const row = (week: number, n: number) => screen.getByLabelText(new RegExp(`^Week ${week}, Day ${n}: `));
const panel = () => screen.queryByLabelText(/^Week \d+, Day \d$/);
/** The open day is the next thing after this row, in the same card. */
const under = (one: unknown) => { const all = host(host(one).parent).children; return all.length === 2 && same(all[0], one) && same(all[1], panel()); };
/** The week on show, as it is written in the green ("Week 3 of 6"). */
const weekOn = () => screen.getAllByRole("header").map((n) => words(host(n))).find((w) => /^Week \d+ of \d+$/.test(w));
const arrows = () => ["Previous week", "Next week"].map((label) => screen.getByLabelText(label).props.accessibilityState.disabled);
const toWeek = async (to: number) => {
  for (let now = Number(weekOn()?.split(" ")[1]); now !== to; now += now < to ? 1 : -1) await fireEvent.press(screen.getByLabelText(now < to ? "Next week" : "Previous week"));
};
const said = () => read(host(screen.getByTestId("program-page")));
const SENTENCE = "Day 1 of week 1 lands on the start date. Tap a day to open, fill or clear it.";
const inOpenDay = (node: unknown) => above(node).some((n) => same(n, panel()));

beforeEach(() => {
  Object.assign(mockServer, { program: program(), saved: [], fail: null, hold: null, asks: [], change: () => ({}) });
  [mockAi, mockAutosave] = [true, true];
  phone(390, 844);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); Dimensions.set({ window: wasWindow }); Platform.OS = wasOs; });

jest.setTimeout(240000);
const info = (what: string) => process.stderr.write(`\nLSINFO ${what}\n`);
let mockReduced = false;
jest.mock("../../../../hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));
let mockOld = false;
jest.mock("../ProgramEditorScreen", () => {
  const R = jest.requireActual("react");
  const now = jest.requireActual("../ProgramEditorScreen").default;
  const was = jest.requireActual("../ProgramEditorScreenOld").default;
  return { __esModule: true, default: (p: object) => R.createElement(mockOld ? was : now, p) };
});
beforeEach(() => { mockReduced = false; mockOld = false; });

/** The page in front, all of it, under the bar, as the phone places it: 182 points go to the bar, the clock and the tabs. */
const page = () => {
  const root = above(screen.getByTestId("status-bar-band")).at(-1) as Host;
  const front = inside(root).find((n) => n.props.screenId === nav.getCurrentRoute()?.key) as Host;
  return inside(front).find((n) => n.type === "RNSScreenContentWrapper")?.children[0] as Host;
};
const upright = (part: Part): Part => ({
  ...part, props: { ...part.props, style: { ...flat(part), ...(/_Italic$/.test(String(flat(part).fontFamily)) ? { fontFamily: "CormorantGaramond_400Regular" } : null) } },
  children: part.children?.map((c) => (typeof c === "string" ? c : upright(c))) ?? null,
});
const rowsOf = (width: number, height: number, text: number, bars = 182) => {
  const all = onPhone([upright(page().toJSON())], { width, height: height - bars, fontScale: text });
  const word = (is: string) => all.find(({ part }) => part.type === "Text" && part.children?.[0] === is);
  const id = (is: string) => all.findIndex(({ part }) => part.props.testID === is);
  const strip = id("program-days");
  return {
    all, weeks: word("Weeks"), days: word("Days"), line: all[id("program-weeks")], row: all[strip], top: all[id("program-top")], view: all[id("program-page")],
    label: (is: string | RegExp) => all.find(({ part }) => (typeof is === "string" ? part.props.accessibilityLabel === is : is.test(String(part.props.accessibilityLabel)))) as Placed,
    places: strip < 0 ? [] : all.slice(strip).filter(({ part, width: w, height: h }) => part.type === "View" && w === 44 && h === 44).slice(0, 7),
  };
};
const end = (one: Placed) => one.x + one.width;
const WIDTHS = [320, 344, 360, 375, 384, 390, 393, 402, 414, 428, 430, 440];
const TEXTS = [0.823, 1, 1.118, 1.235, 1.3, 1.353, 1.786, 2];
const turn = (width: number, height: number, text: number) => act(async () => phone(width, height, text));

describe("A. every width from 320 to 440, every text size: the words, the numbers and the seven places", () => {
  it.each([[667], [693], [700], [812], [932]])("%i points high", async (height) => {
    phone(390, height);
    mockServer.program = program({ weeks: 12, name: NAME60 });
    await openProgram();
    const bad: unknown[] = [];
    const seen: string[] = [];
    for (const width of WIDTHS) for (const text of TEXTS) {
      await turn(width, height, text);
      const { weeks, days, line, row: holds, places, all, label } = rowsOf(width, height, text);
      const g = Math.min(text, 1.3);
      const say = (what: string, ...more: unknown[]) => bad.push([width, height, text, what, ...more]);
      if (!weeks) { say("no Weeks"); continue; }
      const strip = height >= 700 && text <= 1.3;
      if (!!days !== strip || places.length !== (strip ? 7 : 0)) say("days there", !!days, places.length);
      if (weeks.x !== 24 || weeks.width < 3.228 * 14 * g - 0.01 || weeks.height > 22 * g + 0.5) say("Weeks not whole in one line", weeks.x, weeks.width, weeks.height);
      if (days && (days.x !== 24 || days.width < 2.373 * 14 * g - 0.01 || days.height > 22 * g + 0.5)) say("Days not whole", days.x, days.width, days.height);
      const beside = line.x > 0;
      if (Math.abs(end(line) - width) > 0.05) say("line does not end at the glass", end(line));
      if (beside ? line.x < end(weeks) + 7.9 : weeks.y + weeks.height > line.y + 0.5) say("a number on the word", line.x, end(weeks), line.y);
      const one = label("Week 1"); // the first number stands at the line's start, under the word's own margin or after it
      if (Math.abs(one.x - (beside ? line.x : 24)) > 0.01 || one.width !== 44 || one.height !== 44) say("first number", one.x, one.width, one.height);
      const at = (label(/^Week 1, Day 1: /) as Placed);
      if (at.x < 24 || end(at) > width - 24 + 0.01) say("row of day 1", at.x, end(at));
      if (days) {
        const [first, last] = [places[0], places[6]];
        places.forEach((p, i) => { if (p.x < 0 || end(p) > width || (i > 0 && end(places[i - 1]) > p.x + 0.01)) say("place", i + 1, p.x); });
        if (first.x < holds.x - 0.01 || end(last) > end(holds) + 0.01) say("a place out of its row", first.x, holds.x);
        if (end(last) > width - 10) say("the last place too near the glass", end(last));
        const dBeside = first.x + 5 >= end(days);
        if (dBeside !== beside) say("the two words stand in two ways", beside, dBeside);
        if (beside && first.x + 5 - end(days) < 3.5) say("Days on its ring", end(days), first.x + 5);
        if (!beside && days.y + days.height > first.y + 5 + 0.3) say("Days on its ring, over", days.y + days.height, first.y + 5);
        if (text === 1 || text === 1.118) seen.push(`${width}@${text} ${beside ? "beside" : "over"} days ${first.x.toFixed(1)}-${end(last).toFixed(1)}`);
      }
      // Every number stays inside its ring.
      for (const { part, width: w } of all.filter(({ part: p }) => p.type === "Text" && /^\d+$/.test(String(p.children?.[0])))) if (w > 40) say("digits wider than the ring", part.children?.[0], w);
    }
    expect(bad).toEqual([]);
    if (seen.length) info(`${height} high: ${seen.join("; ")}`);
  });
});

describe("B. the sliding line", () => {
  const near = (scroll: jest.SpyInstance) => (scroll.mock.calls as unknown as [{ x?: number; animated?: boolean }][]).map(([to]) => to).filter((to) => to.x !== undefined);
  it.each([[320, 693, 1.3], [320, 844, 1], [375, 667, 1], [375, 812, 1.118], [390, 844, 1], [393, 852, 1.235], [402, 874, 1], [414, 896, 1], [430, 932, 1.353], [440, 956, 1]])("%i by %i, text at %f: whole in sight after every arrow, a number, the page drawn anew and a program that got shorter; 9, 12, 26 and 52 weeks", async (width, height, text) => {
    phone(width, height, text);
    mockServer.program = program({ weeks: 52 });
    await openProgram();
    const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    let x = 0;
    let bad: unknown[] = [];
    let spots: number[] = [];
    let from = 0;
    const measure = (weeks: number) => { const one = rowsOf(width, height, text); from = one.line.x; spots = Array.from({ length: weeks }, (_, i) => one.label(`Week ${i + 1}`).x); };
    const check = (weeks: number, week: number, how: string) => {
      for (const to of near(scroll)) x = to.x as number;
      scroll.mockClear();
      const most = Math.max(0, spots[weeks - 1] + 44 + 24 - width); // the phone goes no further than the end of the line
      const y = Math.min(x, most);
      if (x > most + 1) bad.push([weeks, week, how, "asked past the end", x, most]);
      if (spots[week - 1] - y < from - 0.01 || spots[week - 1] + 44 - y > width + 0.01) bad.push([weeks, week, how, y, spots[week - 1] - y, from]);
      if (weekOn() !== `Week ${week} of ${weeks}`) bad.push([weeks, week, how, weekOn()]);
    };
    const laidOut = () => fireEvent(screen.getByTestId("program-weeks"), "contentSizeChange", 1, 44);
    for (const weeks of [52, 26, 12, 9]) {
      if (weeks < 52) {
        // Made shorter on another device while its last week is open.
        mockServer.program = program({ weeks });
        await go(() => void client.invalidateQueries());
      }
      measure(weeks);
      if (weeks < 52) { await laidOut(); check(weeks, weeks, "got shorter"); }
      await press("Week 1");
      check(weeks, 1, "tap");
      for (let w = 2; w <= weeks; w += 1) { await fireEvent.press(screen.getByLabelText("Next week")); check(weeks, w, "arrow"); }
      for (let w = weeks - 1; w >= weeks - 8; w -= 1) { await fireEvent.press(screen.getByLabelText("Previous week")); check(weeks, w, "arrow back"); }
      await fireEvent.press(screen.getByLabelText(`Week ${Math.ceil(weeks / 2)}`));
      check(weeks, Math.ceil(weeks / 2), "tap");
      await fireEvent.press(screen.getByLabelText(`Week ${weeks}`));
      check(weeks, weeks, "tap");
      // Drawn anew after a failed read: the new line stands at its start until it is laid out.
      mockServer.fail = offline;
      await go(() => void client.invalidateQueries());
      expect(!!screen.queryByTestId("program-weeks")).toBe(false);
      mockServer.fail = null;
      await press("Try again");
      scroll.mockClear();
      x = 0;
      await laidOut();
      check(weeks, weeks, "drawn anew");
    }
    expect(bad).toEqual([]);
    mockServer.program = program({ weeks: 8 });
    await go(() => void client.invalidateQueries());
    expect([weekOn(), !!screen.queryByTestId("program-weeks"), screen.queryAllByText("Weeks", { includeHiddenElements: true }).length]).toEqual(["Week 8 of 8", false, 0]);
  });

  it("less motion: the line jumps, it does not slide", async () => {
    mockReduced = true;
    mockServer.program = program({ weeks: 12 });
    await openProgram();
    const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
    await press("Week 12");
    await press("Previous week");
    expect(near(scroll).length).toBeGreaterThan(0);
    expect(near(scroll).filter((to) => to.animated !== false)).toEqual([]);
  });
});

describe("C. against the page before the step (ca9a41bb)", () => {
  const SIZES = [[390, 844, 1], [375, 812, 1], [375, 667, 1], [393, 852, 1], [402, 874, 1], [414, 896, 1], [430, 932, 1], [440, 956, 1], [390, 844, 1.118], [390, 844, 1.3], [375, 667, 1.3], [375, 812, 1.118], [375, 812, 1.3]] as const;
  it("the green top and the first day stand where they stood, at normal text, on every iPhone", async () => {
    const all: Record<string, unknown[]> = {};
    for (const was of [true, false]) {
      mockOld = was;
      client.clear();
      phone(390, 844);
      mockServer.program = program({ weeks: 4 });
      if (was) await openProgram(); else await go(() => nav.dispatch(StackActions.replace("ProgramEditor", { programId: "p1", now: 1 })));
      for (const weeks of [4, 12]) for (const name of ["Strength foundations", NAME60]) {
        mockServer.program = program({ weeks, name });
        await go(() => void client.invalidateQueries());
        for (const [w, h, t] of SIZES) {
          await turn(w, h, t);
          const { top: green, label } = rowsOf(w, h, t);
          (all[`${w}x${h}@${t} ${weeks} ${name.length}`] ??= []).push([Math.round(green.height * 10) / 10, Math.round(label(/^Week 1, Day 1: /).y * 10) / 10]);
        }
      }
    }
    const moved = Object.entries(all).filter(([, [a, b]]) => JSON.stringify(a) !== JSON.stringify(b));
    // By the order only the sizes where the words stand over their rows are higher.
    expect(moved.map(([size]) => size.split(" ")[0]).filter((s, i, a) => a.indexOf(s) === i)).toEqual(["375x812@1.118", "375x812@1.3"]);
    info(`green and first day, before / after: ${JSON.stringify(all)}`);
  });

  it.each([["4 weeks", { weeks: 4 }], ["12 weeks", { weeks: 12 }], ["archived", { weeks: 12, archived_at: "2026-12-01T00:00:00Z" }], ["shared", { weeks: 12, can_edit: false }], ["empty", { days: [] }], ["regime", { is_regime: true }]])("a screen reader reads the page as before, the open day apart: %s", async (_name, over) => {
    const heard: string[][] = [];
    for (const [w, h, t] of [[390, 844, 1], [320, 844, 1.3], [375, 667, 1]] as const) for (const was of [true, false]) {
      mockOld = was;
      client.clear();
      phone(w, h, t);
      mockServer.program = program(over);
      if (!heard.length) await openProgram(); else await go(() => nav.dispatch(StackActions.replace("ProgramEditor", { programId: "p1", n: heard.length })));
      heard.push(said().filter((s) => s !== "Promote to regime"));
      await fireEvent.press(row(1, 1));
      heard.push(read(host(panel())));
    }
    for (let i = 0; i < heard.length; i += 4) expect(heard[i + 2]).toEqual(heard[i]);
    info(`open day, before / after: ${JSON.stringify([heard[1], heard[3]])}`);
  });
});

describe("D. after Archive the notice is whole in sight", () => {
  it.each([[320, 568, 1], [320, 693, 1], [320, 693, 1.3], [360, 640, 1.3], [375, 667, 1], [375, 667, 1.3], [375, 667, 2], [375, 812, 1.3], [390, 844, 1.353], [390, 844, 2], [430, 932, 2]])("%i by %i, text at %f, a long name, 12 weeks", async (width, height, text) => {
    phone(width, height, text);
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    mockServer.program = program({ weeks: 12, name: NAME60, description: NAME60 });
    await openProgram();
    const measure = jest.spyOn(View.prototype as unknown as { measureLayout: (w: unknown, d: (x: number, y: number, w: number, h: number) => void) => void }, "measureLayout").mockImplementation((_w, done) => done(12, 0, 10, 10));
    await fireEvent.press(row(1, 1)); // a day is open, as it can be
    await fireEvent(host(panel()) as never, "layout", { nativeEvent: { layout: { x: 12, y: 0, width: 300, height: 140 } } });
    const bars = height < 700 ? 124 : 185;
    const before = rowsOf(width, height, text, bars);
    await fireEvent(screen.getByTestId("program-page"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height: before.view.height } } });
    await fireEvent.scroll(screen.getByTestId("program-page"), { nativeEvent: { contentOffset: { x: 0, y: 900 } } });
    const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
    mockServer.change = () => ({ archived_at: "2026-12-23T00:00:00Z" });
    await press("Archive");
    const after = rowsOf(width, height, text, bars);
    const card = after.all.find(({ part }) => part.type === "View" && (part.children ?? []).some((c) => typeof c !== "string" && /^Archived\. Restore it/.test(String(c.children?.[0])))) as Placed;
    measure.mockImplementation((_w, done) => done(24, card.y - after.view.y, card.width, card.height));
    const box = above(screen.getByText(/^Archived\. Restore it/)).slice(0, 2).find((n) => typeof n.props.onLayout === "function");
    await fireEvent(box as never, "layout", { nativeEvent: { layout: { x: 24, y: 0, width: card.width, height: card.height } } });
    await fireEvent(host(panel()) as never, "layout", { nativeEvent: { layout: { x: 12, y: 0, width: 300, height: 90 } } }); // Clear day went out of the open day
    const calls = (scroll.mock.calls as unknown as [{ y?: number }][]).map(([to]) => to.y).filter((y) => y !== undefined) as number[];
    const y = calls.at(-1) as number;
    const fits = card.height <= after.view.height;
    expect([card.y - y >= after.view.y - 0.01, !fits || card.y + card.height - y <= after.view.y + after.view.height + 0.01, calls[0]]).toEqual([true, true, 0]);
    // Once: Restore and a later layout move nothing.
    scroll.mockClear();
    await fireEvent(box as never, "layout", { nativeEvent: { layout: { x: 24, y: 0, width: card.width, height: card.height + 1 } } });
    expect(scroll.mock.calls).toEqual([]);
  });
});

describe("E. the form: a choice that comes", () => {
  it.each([[320, 693, 1.3, 124], [375, 667, 1, 124], [375, 667, 1.3, 124], [360, 640, 1.3, 188], [390, 844, 1.353, 185]])("%i by %i, text at %f: name and description changed on both sides: the first choice whole over the foot, the button waits, then saves what was chosen", async (width, height, text, bars) => {
    phone(width, height, text);
    mockServer.program = program({ description: "Old words" });
    await open("ProgramForm", { programId: "p1" });
    await fireEvent.changeText(screen.getByLabelText("Program name"), "Mine");
    await fireEvent.changeText(screen.getByLabelText("Program description"), "My words");
    mockServer.change = () => { mockServer.program = { ...mockServer.program, name: "Theirs", description: "Their words", version: 4 }; throw refused(409, { code: "program_version_conflict" }); };
    await press("Save details");
    expect(screen.getAllByLabelText("Keep mine")).toHaveLength(2);
    const all = onPhone([upright(page().toJSON())], { width, height: height - bars, fontScale: text });
    const form = all.find(({ part }) => part.props.testID === "program-form") as Placed;
    const one = all.find(({ part }) => part.props.accessibilityLabel === "Keep mine") as Placed;
    const two = all.find(({ part }) => part.props.accessibilityLabel === "Use latest") as Placed;
    const save = all.find(({ part }) => part.props.accessibilityLabel === "Save details") as Placed;
    expect([one.y >= form.y, one.y + one.height <= form.y + form.height + 0.01, two.y + two.height <= form.y + form.height + 0.01, save.y >= form.y + form.height, save.y + save.height <= height - bars]).toEqual([true, true, true, true, true]);
    expect(screen.getByLabelText("Save details").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getAllByLabelText("Keep mine")[0]);
    await fireEvent.press(screen.getAllByLabelText("Use latest")[0]);
    mockServer.change = ({ body }) => ({ ...body, version: 5 });
    await press("Save details");
    const sent = mockServer.asks.filter((a) => a.method === "patch").at(-1)?.body;
    expect([sent?.name, sent?.description, sent?.expected_version]).toEqual(["Mine", "Their words", 4]);
  });

  it("not confirmed, then refused because of another device: the choice stands, no old sentence is left, one save goes out", async () => {
    await open("ProgramForm", { programId: "p1" });
    await fireEvent.changeText(screen.getByLabelText("Program name"), "Mine");
    mockServer.fail = offline;
    await press("Save details");
    expect(screen.getByText(/^The app could not confirm/)).toBeTruthy();
    mockServer.fail = null;
    mockServer.change = () => { mockServer.program = { ...mockServer.program, name: "Theirs", version: 4 }; throw refused(409, { code: "program_version_conflict" }); };
    await press("Save details");
    expect([screen.queryByText(/^The app could not confirm/), screen.queryByText("Try again")]).toEqual([null, null]);
    expect(screen.getByLabelText("Keep mine")).toBeTruthy();
    await press("Use latest");
    expect([screen.getByLabelText("Program name").props.value, screen.getByLabelText("Save details").props.accessibilityState.disabled]).toEqual(["Theirs", false]);
  });
});

describe("F. the join with main", () => {
  it("every page of the stack: the strip behind the clock has the bar's own ground, there and back", async () => {
    await openProgram();
    const seen: unknown[] = [];
    for (const name of ["ProgramForm", "ProgramDayPicker", "ProgramAssign", "ProgramPackages", "ProgramHistory"]) {
      await go(() => nav.dispatch(StackActions.push(name, { programId: "p1", week: 0, day: 0, mode: "saved" })));
      seen.push([name, bar().backgroundColor === strip(), bar().backTitle, bar().hideShadow]);
      await go(() => nav.goBack());
      seen.push([bar().title, bar().backgroundColor === strip(), strip() === GREEN]);
    }
    expect(seen).toEqual(["ProgramForm", "ProgramDayPicker", "ProgramAssign", "ProgramPackages", "ProgramHistory"].flatMap((name) => [[name, true, "Back", true], ["Program", true, true]]));
  });

  it("each workout has its own page: two days of the program, one after the other, and a new one from Settings under it", async () => {
    await openProgram();
    const kept = host(screen.getByTestId("program-page"));
    for (const n of [1, 3, 1]) {
      if (!panel() || !same(host(host(row(1, n)).parent).children[1], panel())) await fireEvent.press(row(1, n));
      await press("Open in workout builder");
      expect(nav.getCurrentRoute()).toMatchObject({ name: "CoachWorkoutBuilder", params: { planId: `plan-0-${n - 1}` } });
      await go(() => nav.goBack());
      expect([nav.getCurrentRoute()?.name, same(screen.getByTestId("program-page"), kept), weekOn()]).toEqual(["ProgramEditor", true, "Week 1 of 4"]);
    }
    await go(() => nav.dispatch(StackActions.push("CoachWorkoutBuilder")));
    expect(screen.getByText("Builder {}")).toBeTruthy();
    await go(() => nav.goBack());
    expect(nav.getCurrentRoute()?.name).toBe("ProgramEditor");
  });

  it("no Promote to regime in any state, and nothing asks the server for it; the tag stays in the green", async () => {
    for (const over of [{}, { is_regime: true }, { can_edit: false }, { archived_at: "2026-12-01T00:00:00Z" }, { days: [] }]) {
      client.clear();
      mockServer.program = program(over);
      if (Object.keys(over).length) await go(() => nav.dispatch(StackActions.replace("ProgramEditor", { programId: "p1" }))); else await openProgram();
      expect(screen.queryAllByLabelText(/Promote/)).toHaveLength(0);
      expect(/Named regime$/.test(said()[1])).toBe("is_regime" in over);
    }
    expect(mockServer.asks.filter((a) => a.method !== "get")).toEqual([]);
  });
});

describe("G. the page under a tab, and the points where a day changes under the coach", () => {
  it("opened empty; a workout comes from another device; another tab and back: read again, the sentence moves, Assign is on", async () => {
    mockServer.program = program({ days: [], filled_days: 0 });
    await openProgram();
    const at = () => [said().indexOf(SENTENCE) < said().findIndex((w) => /, Day 1: /.test(w)), screen.getByLabelText("Assign to clients").props.accessibilityState.disabled];
    expect(at()).toEqual([true, true]);
    mockServer.program = program({ days: [day(0, 0)] });
    await go(() => nav.navigate("Clients"));
    let answer = () => {};
    mockServer.hold = new Promise<void>((done) => { answer = done; });
    await go(() => nav.navigate("Programs"));
    expect(mockServer.asks.filter((a) => a.method === "get" && /\/p1$/.test(a.url)).length).toBeGreaterThan(1);
    mockServer.hold = null;
    await go(answer);
    expect(at()).toEqual([false, false]);
  });

  it("the open day of a workout that is cleared elsewhere, filled elsewhere, shared and archived says what it is now", async () => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    const now = async (over: Row) => { mockServer.program = program(over); await go(() => void client.invalidateQueries()); const title = within(panel() as never).getByText(/^Week 1, Day 1$/); return [title.props.accessibilityLabel, read(host(panel()))]; };
    const later = weeksOf(4).slice(1);
    expect(await now({ days: later })).toEqual([undefined, ["Week 1, Day 1", "New workout", "Use a saved workout", "Copy another day"]]);
    expect(await now({ days: [day(0, 0, { type: "mobility", exercise_count: 0, duration_estimate_minutes: 0 }), ...later] })).toEqual(["Week 1, Day 1, mobility, 0 exercises", ["Week 1, Day 1", "Open in workout builder", "Clear day"]]);
    expect(await now({ days: later, can_edit: false })).toEqual([undefined, ["Week 1, Day 1", "Rest day."]]);
    expect(await now({ archived_at: "x", can_edit: false })).toEqual([undefined, ["Week 1, Day 1", "strength · 6 exercises · about 45 min"]]);
  });

  it("the first and the last place of the days open the first and the last day at 375 by 812, where the row goes into the margin", async () => {
    phone(375, 812);
    mockServer.program = program({ weeks: 12 });
    await openProgram();
    const place = (n: number) => host(screen.getByTestId("program-days", { includeHiddenElements: true })).children[n] as never;
    await fireEvent.press(place(6));
    expect(under(row(1, 7))).toBe(true);
    await fireEvent.press(place(0));
    expect(under(row(1, 1))).toBe(true);
  });

  it("the words are 4.5 to 1 or better on the green", () => {
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const [a, b] = [lum(lightTokens.textOnMastheadMuted), lum(GREEN)];
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("H. first sight", () => {
  it("whole day rows between the bar and the foot, normal text", async () => {
    const out: string[] = [];
    phone(390, 844);
    await openProgram();
    for (const [w, h, bars] of [[390, 844, 185], [375, 667, 124], [375, 812, 185], [393, 852, 197], [402, 874, 197], [430, 932, 197]]) for (const weeks of [4, 6, 12]) {
      mockServer.program = program({ weeks });
      await go(() => void client.invalidateQueries());
      await turn(w, h, 1);
      const { all, view } = rowsOf(w, h, 1, bars);
      const days = all.filter(({ part }) => /^Week \d+, Day \d: /.test(String(part.props.accessibilityLabel)));
      const foot = view.y + view.height;
      out.push(`${w}x${h} ${weeks}w: ${days.filter((d) => d.y + d.height <= foot + 0.01).length} whole, next begins ${days.some((d) => d.y < foot && d.y + d.height > foot + 0.01)}`);
    }
    info(`first sight: ${JSON.stringify(out)}`);
    expect(out).toHaveLength(18);
  });
});
