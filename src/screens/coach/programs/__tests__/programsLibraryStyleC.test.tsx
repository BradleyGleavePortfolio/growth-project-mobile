/**
 * COACH-PROGRAMS-C-M: the Workouts half of the Programs tab in K3 Style C (planning/MOCKUP3/K3/style-c, C_library).
 * The real page in a real tab bar over the real hooks, against a stand-in for the two list routes: the green top and
 * the clock's strip in every state, what a coach could lose (the words, the doors, the filters, a way to start a
 * program), an empty list that is read again, and the parts other pages share, which draw as before.
 * FIX ROUND 1 (DECISION on the look): the card as drawn, the list first, and what is seen of it without a scroll.
 */
import { readFileSync } from "fs";
import React from "react";
import { DeviceEventEmitter, Dimensions, FlatList, Keyboard, PixelRatio, ScrollView, StyleSheet, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";

type Row = Record<string, unknown>;
const mockServer = {
  programs: [] as Row[],
  saved: [] as Row[],
  goals: [] as string[],
  fail: null as unknown,
  hold: null as Promise<void> | null,
  reads: [] as string[],
  asked: [] as Record<string, string>[],
};
const mockPage = 50;
async function mockGet(url: string, config?: { params?: Record<string, string> }) {
  const p = config?.params ?? {};
  if (!url.startsWith("/v1/coach/programs")) return mockServer.hold?.then(() => ({ data: [] })) ?? { data: [] };
  const list = url.endsWith("saved-workouts") ? "saved" : "programs";
  mockServer.reads.push(list);
  mockServer.asked.push({ list, ...p });
  await mockServer.hold;
  if (mockServer.fail) throw mockServer.fail;
  const from = Number(p.cursor ?? 0);
  const has = (r: Row) => String(r.name).toLowerCase().includes((p.q ?? "").toLowerCase());
  const all = url.endsWith("saved-workouts")
    ? mockServer.saved.filter(has)
    : mockServer.programs.filter((r) => has(r) && !r.archived_at === (p.status !== "archived") && (!p.goal_tag || r.goal_tag === p.goal_tag));
  return {
    data: { items: all.slice(from, from + mockPage), next_cursor: from + mockPage < all.length ? String(from + mockPage) : null, goal_tags: mockServer.goals },
  };
}
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: (u: string, c?: { params?: Record<string, string> }) => mockGet(u, c) },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
let mockAi = true;
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: mockAi }) }));
let mockMeals = true;
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  return {
    ...actual,
    featureFlags: Object.defineProperties({ ...actual.featureFlags }, {
      mealPlansV2: { get: () => mockMeals }, mwbAutosave: { get: () => true }, coachLessons: { get: () => false },
    }),
  };
});

import { STATUS_BAR_BONE, StatusBarBand } from "../../../../components/StatusBarBand";
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from "../../../../testSupport/phoneLayout";
import { colors, lightTokens, schemeCard } from "../../../../theme/tokens";
import ProgramsLibraryScreen from "../ProgramsLibraryScreen";
import { Chip, FailureBox, LoadingRow, SmallButton } from "../ProgramUi";

const GREEN = lightTokens.surface.masthead;
const CLOCK = 47;
const program = (over: Row = {}): Row => ({
  id: String(over.name ?? "p"), name: "Strength foundations", description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 20,
  assigned_count: 14, package_count: 1, is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over,
});
const workout = (over: Row = {}): Row => ({ id: String(over.name ?? "w"), name: "Lower A", type: "strength", exercise_count: 6, duration_estimate_minutes: 45, ...over });
const offline = Object.assign(new Error("Network Error"), { isAxiosError: true });
const refused = (status: number) => ({ response: { status, data: {} } });

const Stub = ({ route }: { route: { name: string; params?: object } }) => <Text>{`${route.name} ${JSON.stringify(route.params ?? {})}`}</Text>;
const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const nav = createNavigationContainerRef<Record<string, undefined>>();
const ProgramsTab = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="ProgramsLibrary" component={ProgramsLibraryScreen} />
    {["ProgramForm", "ProgramEditor", "CoachWorkoutBuilder", "SupportInbox"].map((name) => <Stack.Screen key={name} name={name} component={Stub as never} />)}
  </Stack.Navigator>
);
let client: QueryClient;
const open = async (top = CLOCK) => {
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav}>
          <Tabs.Navigator screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="Programs" component={ProgramsTab} options={{ tabBarAccessibilityLabel: "Programs tab", tabBarLabel: () => null }} />
            <Tabs.Screen name="Clients" component={Stub as never} />
          </Tabs.Navigator>
        </NavigationContainer>
        <StatusBarBand />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
};
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const go = async (to: () => void) => { await act(async () => to()); await settle(); };
const press = async (label: string | RegExp) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };

type Host = { type: string; parent: Host | null; props: Record<string, unknown>; children?: (Host | string)[] };
const host = (node: unknown) => node as Host;
const flat = (node: unknown) => (StyleSheet.flatten(host(node).props.style as never) ?? {}) as Record<string, unknown>;
const above = (node: unknown): Host[] => (host(node).parent ? [host(node).parent as Host, ...above(host(node).parent)] : []);
const ground = (node: unknown) => [host(node), ...above(node)].map((n) => flat(n).backgroundColor).find((c) => typeof c === "string" && c !== "transparent");
const hidden = (node: unknown) => [host(node), ...above(node)].some((n) => n.props.importantForAccessibility === "no-hide-descendants" && n.props.accessibilityElementsHidden === true);
const strip = () => flat(screen.getByTestId("status-bar-band")).backgroundColor;
const words = (node: Host | string): string => (typeof node === "string" ? node : (node.children ?? []).map(words).join(""));
/** The lines written on a card, one for each Text. */
const lines = (node: Host | string): string[] => (typeof node === "string" ? [] : node.type === "Text" ? [words(node).replace(/\s/g, " ")] : (node.children ?? []).flatMap(lines));
/** The card of a failed read (a live region, not one control: queried by what the phone is told). */
const failed = (node: Host | string = host(above(title()).at(-1))): Host | undefined => (typeof node === "string" ? undefined
  : node.props.accessibilityRole === "alert" ? node : (node.children ?? []).map((c) => failed(c)).find(Boolean));
const title = () => screen.getByRole("header", { name: "Programs" });
const list = () => above(title()).find((n) => /ScrollView$/.test(n.type)) as Host;
/** The labels and words of a part, in the order they are read. */
const read = (node: Host | string): string[] => (typeof node === "string" ? [node] : node.props.accessibilityLabel && node.props.accessible !== false && node.type !== "RCTScrollView"
  ? [String(node.props.accessibilityLabel)] : (node.children ?? []).flatMap((c) => read(c)));

beforeEach(() => {
  Object.assign(mockServer, { programs: [program({ goal_tag: "Strength" })], saved: [workout()], goals: ["Fat loss", "Strength"], fail: null, hold: null, reads: [], asked: [] });
  [mockAi, mockMeals] = [true, true];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

describe("the green top", () => {
  it("holds the title, the three halves, the two pills and the search, in this order; the rest is under it on the page", async () => {
    await open();
    expect(ground(title())).toBe(GREEN);
    const top = above(title()).find((n) => flat(n).backgroundColor === GREEN) as Host;
    expect(read(top)).toEqual(["Programs", "Workouts", "Meal plans", "Meals", "Programs", "Saved workouts", "Search programs by name"]);
    expect(["Programs", "Saved workouts"].map((label) => flat(screen.getAllByLabelText(label).find((n) => n.props.accessibilityState) as unknown as Host).backgroundColor)).toEqual([lightTokens.data.leaf, "transparent"]);
    for (const label of ["New workout with Roman", "Active", "Archived", "All goals", /^Strength foundations/]) expect(ground(above(screen.getByLabelText(label))[0])).toBe(lightTokens.bgPrimary);
    expect(flat(list()).backgroundColor).toBeUndefined();
    expect(StyleSheet.flatten(list().props.contentContainerStyle as never)).not.toHaveProperty("paddingTop");
  });

  it("the strip behind the clock is green while it loads, with a list, empty and failed, on both halves; another tab gets its own back", async () => {
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await open();
    expect(screen.getByLabelText("Loading programs")).toBeTruthy();
    expect(strip()).toBe(GREEN);
    await go(answer);
    expect(strip()).toBe(GREEN);
    await press("Saved workouts");
    expect(strip()).toBe(GREEN);
    Object.assign(mockServer, { hold: null, programs: [], fail: null });
    await go(() => void client.invalidateQueries());
    expect(strip()).toBe(GREEN);
    mockServer.fail = offline;
    await go(() => void client.invalidateQueries());
    expect([!!failed(), strip()]).toEqual([true, GREEN]);
    await go(() => nav.navigate("Clients"));
    expect(strip()).toBe(STATUS_BAR_BONE);
    await go(() => nav.navigate("Programs"));
    expect(strip()).toBe(GREEN);
  });

  it("a pull shows only green above the title, and a light spinner under the clock and over that green", async () => {
    await open();
    const block = screen.getByTestId("programs-overscroll", { includeHiddenElements: true });
    expect(flat(block)).toMatchObject({ position: "absolute", left: -24, right: -24, top: -1000, height: 1000, backgroundColor: GREEN });
    expect(hidden(block)).toBe(true);
    const spinner = (host(list()).props.refreshControl as React.ReactElement<Record<string, unknown>>).props;
    expect(spinner).toMatchObject({ tintColor: lightTokens.textOnAccent, refreshing: false, progressViewOffset: CLOCK, style: { zIndex: 1 } });
    mockServer.reads = [];
    await go(spinner.onRefresh as () => void);
    expect(mockServer.reads).toEqual(["programs"]);
  });

  it.each([["programs", "Programs"], ["saved workouts", "Saved workouts"]])("the spinner is the coach's own pull alone: the page's own read of no %s shows none, so nothing moves", async (_list, half) => {
    Object.assign(mockServer, { programs: [], saved: [] });
    await open();
    const control = () => (host(list()).props.refreshControl as React.ReactElement<{ refreshing: boolean; onRefresh: () => void }>).props;
    if (half === "Programs") await press("Saved workouts");
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await press(half); // read again, for it was empty
    expect([!!screen.getByLabelText(/^Loading/), control().refreshing]).toEqual([true, false]);
    await go(answer);
    expect(screen.getByText(/^No (programs|saved workouts) yet/)).toBeTruthy();
    mockServer.hold = new Promise((done) => { answer = done; });
    await go(() => control().onRefresh());
    expect(control().refreshing).toBe(true);
    await go(answer);
    expect(control().refreshing).toBe(false);
  });

  it("the end of one half's pull leaves the spinner of the other half's pull", async () => {
    await open();
    const control = () => (host(list()).props.refreshControl as React.ReactElement<{ refreshing: boolean; onRefresh: () => void }>).props;
    const answers: (() => void)[] = [];
    const held = () => { mockServer.hold = new Promise((done) => { answers.push(done); }); };
    held();
    await go(() => control().onRefresh());
    mockServer.hold = null;
    await press("Saved workouts");
    expect(control().refreshing).toBe(false);
    held();
    await go(() => control().onRefresh());
    expect(control().refreshing).toBe(true);
    await go(answers[0]);
    expect(control().refreshing).toBe(true);
    await go(answers[1]);
    expect(control().refreshing).toBe(false);
  });

  it("with the keyboard up the search goes to the top of the list and stops under the clock's strip, not behind it", async () => {
    await open();
    const FIELD = 214; // where the drawn field starts on the page
    // The phone's answer for a view around the field: its own top is above the field by its padding.
    jest.spyOn(View.prototype as unknown as { measureLayout: unknown } as never, "measureLayout" as never).mockImplementation((function measure(this: { props: { style?: unknown } }, _in: unknown, done: (x: number, y: number, w: number, h: number) => void) {
      done(24, FIELD - Number((StyleSheet.flatten(this.props.style as never) as { paddingTop?: number } | undefined)?.paddingTop ?? 0), 342, 48);
    }) as never);
    const to = jest.spyOn(FlatList.prototype, "scrollToOffset").mockImplementation(() => undefined);
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    await fireEvent(screen.getByLabelText("Search programs by name"), "focus");
    await act(async () => { DeviceEventEmitter.emit("keyboardDidShow", { endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 }, duration: 0, easing: "keyboard" }); });
    const at = FIELD - (to.mock.calls.at(-1)?.[0] as { offset: number }).offset; // the field's top on the screen
    expect(at).toBeGreaterThanOrEqual(CLOCK);
    expect(at).toBeLessThanOrEqual(CLOCK + 16);
  });

  it("to Meal plans, Meals and back: the strip is never cream, and the search and the filters are as the coach left them", async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText("Search programs by name"), "stren");
    await press("Goal Strength");
    const seen: unknown[] = [];
    for (const half of ["Meal plans", "Meals", "Workouts"]) {
      await fireEvent.press(screen.getByTestId(`programs-tab-${half === "Meal plans" ? "plans" : half.toLowerCase()}`));
      seen.push(strip());
      await settle();
      seen.push(strip());
    }
    expect(new Set(seen)).toEqual(new Set([GREEN]));
    expect(screen.getByLabelText("Search programs by name").props.value).toBe("stren");
    expect(screen.getByLabelText("Goal Strength").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByLabelText(/^Strength foundations, goal Strength/)).toBeTruthy();
  });

  it("the tabs stand right under the title on Workouts and on the Meals halves, which write their counts under them", async () => {
    await open();
    const tabsAt = () => {
      const top = above(screen.getByTestId("programs-tab-meals")).find((n) => flat(n).backgroundColor === GREEN) as Host;
      const parts = top.children as Host[];
      const tabs = parts.findIndex((n) => above(screen.getByTestId("programs-tab-meals")).includes(n));
      return parts.slice(0, tabs).map((n) => Number(flat(n).height ?? Number(flat(n).lineHeight) * PixelRatio.getFontScale()));
    };
    const workouts = tabsAt();
    expect(workouts).toEqual([50 * PixelRatio.getFontScale()]); // the title's one line, and no free line under it
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await fireEvent.press(screen.getByTestId("programs-tab-plans"));
    await settle();
    // The line of the counts keeps its place while they are read: nothing under it moves when they come.
    const green = () => (above(screen.getByTestId("programs-tab-meals")).find((n) => flat(n).backgroundColor === GREEN) as Host).children as Host[];
    const [before, line] = [tabsAt(), green().at(-1) as Host];
    expect([line.type, words(line).trim(), hidden(line)]).toEqual(["Text", "", true]);
    await go(answer);
    expect(words(green().at(-1) as Host)).toMatch(/^0 day plans · 0 meals/);
    expect([hidden(green().at(-1)), before, tabsAt()]).toEqual([false, workouts, workouts]);
  });

  it("the search box is the same one on both halves, so it keeps the keyboard and its words", async () => {
    await open();
    const box = screen.getByLabelText("Search programs by name");
    await fireEvent.changeText(box, "lower");
    await press("Saved workouts");
    expect(screen.getByLabelText("Search saved workouts by name")).toBe(box);
    expect(box.props.value).toBe("lower");
    expect(screen.getByLabelText(/^Lower A/)).toBeTruthy();
  });
});

describe("the search while the coach types", () => {
  /** The room the list has, and where the view around the field starts on its page: what the phone tells the page. */
  const [ROOM, FIELD] = [508, 190];
  const least = () => Number((StyleSheet.flatten(list().props.contentContainerStyle as never) as { minHeight?: number }).minHeight ?? 0);
  const field = () => above(screen.getByLabelText(/^Search (programs|saved workouts) by name$/)).find((n) => typeof n.props.onLayout === "function") as Host;

  it.each([["with one program", "stren"], ["with none", "zz"]])("the field can stay at the top %s: the page is as long as that takes; without the search it is as long as what is on it", async (_found, letters) => {
    await open();
    await fireEvent(list() as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROOM } } });
    await fireEvent(field() as never, "layout", { nativeEvent: { layout: { x: 0, y: FIELD, width: 342, height: 95 } } });
    expect(least()).toBe(0);
    const box = screen.getByLabelText("Search programs by name");
    await fireEvent(box, "focus");
    for (let n = 1; n <= letters.length; n += 1) {
      await fireEvent.changeText(box, letters.slice(0, n));
      expect(least() - ROOM).toBeGreaterThanOrEqual(FIELD);
      await settle();
      expect(least() - ROOM).toBeGreaterThanOrEqual(FIELD);
    }
    await fireEvent(box, "blur");
    expect(least()).toBe(0);
  });

  it("a look at Meal plans ends the search: the phone tells no blur for a field that is gone", async () => {
    await open();
    await fireEvent(list() as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROOM } } });
    await fireEvent(screen.getByLabelText("Search programs by name"), "focus");
    expect(least()).toBeGreaterThan(0);
    for (const half of ["plans", "workouts"]) { await fireEvent.press(screen.getByTestId(`programs-tab-${half}`)); await settle(); }
    expect(least()).toBe(0);
  });
});

describe("the filters", () => {
  /** Where the phone puts the group of goals and one goal in it, told in either order. */
  const lay = async (label: string, x: number, width: number, groupFirst = true) => {
    const tell = (node: Host, at: { x: number; width: number }) => fireEvent(node as never, "layout", { nativeEvent: { layout: { y: 0, height: 44, ...at } } });
    const [chip, group] = [above(screen.getByLabelText(label))[0], host(screen.getByLabelText("Filter by goal"))];
    const parts: [Host, { x: number; width: number }][] = [[group, { x: 184, width: 1100 }], [chip, { x: x - 184, width }]];
    for (const [node, at] of groupFirst ? parts : parts.reverse()) await tell(node, at);
  };
  const WINDOW = Dimensions.get("window");
  beforeEach(() => Dimensions.set({ window: { ...WINDOW, width: 390 }, screen: { ...WINDOW, width: 390 } }));
  afterEach(() => Dimensions.set({ window: WINDOW, screen: WINDOW }));

  it.each([
    ["Saved workouts", async () => { await press("Saved workouts"); await press("Programs"); }, 508, 89, true],
    ["Meal plans", async () => { for (const half of ["plans", "workouts"]) { await fireEvent.press(screen.getByTestId(`programs-tab-${half}`)); await settle(); } }, 508, 89, false],
    ["Meals, with 12 goals", async () => { for (const half of ["meals", "workouts"]) { await fireEvent.press(screen.getByTestId(`programs-tab-${half}`)); await settle(); } }, 1128, 117, true],
  ] as const)("the picked goal is in sight after a look at %s", async (_away, look, x, width, groupFirst) => {
    await open();
    await press("Goal Strength");
    await look();
    expect(screen.getByLabelText("Goal Strength").props.accessibilityState).toEqual({ selected: true });
    const slid = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: (to: { x: number }) => void }, "scrollTo");
    slid.mockClear();
    await lay("Goal Strength", x, width, groupFirst);
    const offset = Number(slid.mock.calls.at(-1)?.[0].x ?? 0);
    expect({ left: x - offset >= 0, right: x + width - offset <= 390 }).toEqual({ left: true, right: true });
  });

  it("a picked goal that is in sight, and one that is not picked, leave the line where it is", async () => {
    await open();
    await press("Goal Fat loss");
    const slid = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: (to: { x: number }) => void }, "scrollTo");
    slid.mockClear();
    await lay("Goal Fat loss", 280, 90);
    await lay("Goal Strength", 508, 89);
    expect(slid).not.toHaveBeenCalled();
  });

  it("the line knows where the coach slid it to: a goal picked there is in sight, and the line stays", async () => {
    await open();
    await fireEvent(screen.getByTestId("programs-filters"), "scroll", { nativeEvent: { contentOffset: { x: 300, y: 0 } } });
    await press("Goal Strength");
    const slid = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: (to: { x: number }) => void }, "scrollTo");
    slid.mockClear();
    await lay("Goal Strength", 508, 89);
    expect(slid).not.toHaveBeenCalled();
    // The first goal is out of sight there, at the left.
    await press("Goal Fat loss");
    await lay("Goal Fat loss", 184, 90);
    expect(slid).toHaveBeenCalled();
  });

  it("go to the list as they are picked, and a second tap takes the goal off", async () => {
    await open();
    const last = () => mockServer.asked.filter(({ list: of }) => of === "programs").at(-1);
    await press("Goal Fat loss");
    expect(last()).toMatchObject({ goal_tag: "Fat loss", status: "active" });
    await press("Archived");
    expect(last()).toMatchObject({ goal_tag: "Fat loss", status: "archived" });
    await press("Goal Fat loss");
    expect(last()).toMatchObject({ status: "archived" });
    expect(last()?.goal_tag).toBeUndefined();
  });

  it("stand in one line that slides; a tap lands with the keyboard up; the label is on the goals alone", async () => {
    await open();
    const line = above(screen.getByLabelText("Active")).find((n) => /ScrollView$/.test(n.type)) as Host;
    expect(line.props).toMatchObject({ horizontal: true, keyboardShouldPersistTaps: "handled" });
    expect(within(screen.getByLabelText("Filter by goal")).getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(["All goals", "Goal Fat loss", "Goal Strength"]);
    await press("Saved workouts");
    expect(screen.queryByLabelText("Active")).toBeNull();
  });

  it("keep their place while the picked goal is read", async () => {
    await open();
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await press("Goal Strength");
    expect(screen.getByLabelText("Loading programs")).toBeTruthy();
    expect(screen.getByLabelText("Goal Strength").props.accessibilityState).toEqual({ selected: true });
    await go(answer);
    expect(screen.getByLabelText(/^Strength foundations/)).toBeTruthy();
  });
});

describe("the cards", () => {
  it.each([[1, 1], [4, 4], [12, 12], [24, 24], [25, 1], [52, 1]])("a program of %i weeks has a ring of %i and the number in it, not read out", async (weeks, segments) => {
    mockServer.programs = [program({ weeks })];
    await open();
    const number = screen.getByText(String(weeks), { includeHiddenElements: true });
    const ring = host(number).parent as Host;
    const count = (n: Host | string): number => (typeof n === "string" ? 0 : (n.type === "RNSVGPath" ? 1 : 0) + (n.children ?? []).reduce<number>((sum, c) => sum + count(c), 0));
    expect(count(ring)).toBe(segments);
    expect(flat(ring)).toMatchObject({ width: 48, height: 48 });
    expect(hidden(number)).toBe(true);
  });

  const base = { name: "Lean and strong", goal_tag: "Fat loss", weeks: 2, days_per_week: 3, filled_days: 2, is_regime: true, regime_display_name: "The Lean Method", can_edit: false };
  const SPOKEN = "Lean and strong, goal Fat loss, 2 weeks x 3 days, 2 workouts, 14 clients assigned, 1 package, named regime, read only";

  it("say the name, the weeks, the coach's own line and the clients at the right; the spoken label is today's whole sentence, and a tap opens the program", async () => {
    mockServer.programs = [program({ ...base, id: "a", description: " Twelve weeks of steady lifting. " }), program({ ...base, id: "b", description: "  " }), program({ name: "Plain", id: "c", filled_days: 24, description: "Four days a week." })];
    await open();
    const [first, second] = [screen.getByLabelText(`${SPOKEN}, Twelve weeks of steady lifting.`), screen.getByLabelText(SPOKEN)];
    const said = ["2", "The Lean Method", "2 weeks x 3 days", "Regime", "Team, read only", "2 of 6 days filled"];
    expect(lines(host(first))).toEqual([...said, "Twelve weeks of steady lifting.", "14", "clients"]);
    expect(lines(host(second))).toEqual([...said, "14", "clients"]);
    expect(lines(host(screen.getByLabelText(/^Plain/)))).toEqual(["6", "Plain", "6 weeks x 4 days", "Four days a week.", "14", "clients"]);
    expect(within(screen.getByLabelText(/^Plain/)).getByText("Four days a week.").props.numberOfLines).toBe(2);
    expect(flat(first)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: 16 });
    await press(`${SPOKEN}, Twelve weeks of steady lifting.`);
    expect(screen.getByText('ProgramEditor {"programId":"a"}')).toBeTruthy();
  });

  it.each([[0, []], [1, ["1", "client"]], [2, ["2", "clients"]], [100, ["100", "clients"]]])("%i clients: the number in bold at the right with its word under it, nothing for none, and no arrow", async (assigned_count, said) => {
    mockServer.programs = [program({ filled_days: 24, assigned_count })];
    await open();
    const card = host(screen.getByLabelText(new RegExp(`${assigned_count} clients? assigned, 1 package$`)));
    expect(lines(card)).toEqual(["6", "Strength foundations", "6 weeks x 4 days", ...said]);
    const right = (card.children ?? []).slice(2) as Host[]; // after the ring and the words
    expect(right.map((n) => lines(n))).toEqual(said.length ? [said] : []);
    if (said.length) expect((right[0].children as Host[]).map((n) => flat(n).fontFamily)).toEqual(["Inter_600SemiBold", "Inter_400Regular"]);
  });

  // An empty day of the week is a rest day in the app's words: a day is missing while the program has fewer workouts than its weeks x days,
  // and the line counts against that same number.
  it.each([[6, 4, 24, null], [6, 4, 23, "23 of 24 days filled"], [6, 4, 0, "0 of 24 days filled"], [6, 4, 30, null], [4, 3, 14, null], [12, 3, 35, "35 of 36 days filled"], [2, 7, 13, "13 of 14 days filled"]])("%i weeks x %i days with %i workouts: %s", async (weeks, days_per_week, filled_days, line) => {
    mockServer.programs = [program({ weeks, days_per_week, filled_days })];
    await open();
    expect(lines(host(screen.getByLabelText(/^Strength foundations/))).filter((l) => l.includes("filled"))).toEqual(line ? [line] : []);
  });

  it("a saved workout is the same card with its line, label and door", async () => {
    await open();
    await press("Saved workouts");
    const card = screen.getByLabelText("Lower A, strength, 6 exercises · about 45 min");
    expect(within(card).getByText("strength · 6 exercises · about 45 min")).toBeTruthy();
    expect(lines(host(card))).toEqual(["Lower A", "strength · 6 exercises · about 45 min"]);
    expect(flat(card)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: 16 });
    const disc = host(card).children?.[0] as Host;
    expect(flat(disc)).toMatchObject({ width: 48, height: 48, backgroundColor: lightTokens.surface.sage });
    expect(hidden(disc)).toBe(true);
    await press("Lower A, strength, 6 exercises · about 45 min");
    expect(screen.getByText('CoachWorkoutBuilder {"planId":"w"}')).toBeTruthy();
  });

  it("100 programs: every page is read, and one still card says that more are coming", async () => {
    mockServer.programs = Array.from({ length: 100 }, (_, i) => program({ name: `Program ${i + 1}`, id: `p${i}` }));
    await open();
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await go(host(list()).props.onEndReached as () => void ?? (() => fireEvent(list() as never, "endReached")));
    expect(host(screen.getByLabelText("Loading more")).children).toHaveLength(1);
    await go(answer);
    expect(screen.queryByLabelText("Loading more")).toBeNull();
    expect((client.getQueryData(["coach", "programs", "list", "", "", "active"]) as { pages: unknown[] }).pages).toHaveLength(2);
  });
});

describe("the saved half of the list", () => {
  it("reads its own second page and its own pull, and is never asked with the words of the other search", async () => {
    mockServer.saved = Array.from({ length: 60 }, (_, i) => workout({ name: `Workout ${i + 1}`, id: `w${i}` }));
    await open();
    await fireEvent.changeText(screen.getByLabelText("Search programs by name"), "stren");
    await settle();
    expect(mockServer.asked.filter(({ list: of, q }) => of === "saved" && q)).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText("Search programs by name"), "");
    await press("Saved workouts");
    Object.assign(mockServer, { reads: [], asked: [] });
    await go(host(list()).props.onEndReached as () => void ?? (() => fireEvent(list() as never, "endReached")));
    expect(mockServer.asked).toEqual([expect.objectContaining({ list: "saved", cursor: "50" })]);
    expect((client.getQueryData(["coach", "programs", "saved-workouts", ""]) as { pages: unknown[] }).pages).toHaveLength(2);
    Object.assign(mockServer, { reads: [], asked: [] });
    await go(() => (host(list()).props.refreshControl as React.ReactElement<{ onRefresh: () => void }>).props.onRefresh());
    expect([...new Set(mockServer.reads)]).toEqual(["saved"]);
  });

  it("Try again reads the saved workouts", async () => {
    mockServer.fail = offline;
    await open();
    await press("Saved workouts");
    Object.assign(mockServer, { reads: [], fail: null });
    await press("Try again");
    expect(mockServer.reads).toEqual(["saved"]);
    expect(screen.getByLabelText(/^Lower A/)).toBeTruthy();
  });
});

describe("New workout with Roman", () => {
  const after = (label: string | RegExp) => read(list()).slice(read(list()).findIndex((w) => (typeof label === "string" ? w === label : label.test(w))) + 1);

  it("stands after the last program, and first on the page in Saved workouts", async () => {
    mockServer.programs = [program({ name: "One" }), program({ name: "Two" })];
    await open();
    expect(after("Search programs by name")).toEqual(["Active", "Archived", "Filter by goal", expect.stringMatching(/^One, /), expect.stringMatching(/^Two, /), "New workout with Roman"]);
    await press("Saved workouts");
    expect(after("Search saved workouts by name")).toEqual(["New workout with Roman", expect.stringMatching(/^Lower A, /)]);
  });

  it("stands after the words when there is no program, after the still cards while they load, and after the last of 100", async () => {
    mockServer.programs = [];
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await open();
    expect(after("Loading programs")).toEqual(["New workout with Roman"]);
    await go(answer);
    expect(after(/^No programs yet/)).toEqual(["New workout with Roman"]);
    Object.assign(mockServer, { hold: null, programs: Array.from({ length: 60 }, (_, i) => program({ name: `Program ${i + 1}`, id: `p${i}` })) });
    await go(() => void client.invalidateQueries());
    mockServer.hold = new Promise((done) => { answer = done; });
    await go(host(list()).props.onEndReached as () => void ?? (() => fireEvent(list() as never, "endReached")));
    expect(after("Loading more")).toEqual(["New workout with Roman"]);
    await go(answer);
    const row = screen.getByLabelText("New workout with Roman");
    expect(within(row).getByTestId("roman-face", { includeHiddenElements: true })).toBeTruthy();
    expect(row.props.accessibilityHint).toBe("Saves a new workout and opens Ask Roman to build it");
    await press("New workout with Roman");
    expect(screen.getByText('CoachWorkoutBuilder {"openAi":true}')).toBeTruthy();
  });
});

describe("the page's one button", () => {
  const foot = (label: string) => above(screen.getByLabelText(label)).find((n) => flat(n).paddingTop === 12 && flat(n).paddingBottom === 24) as Host;
  const filled = (label: string) => flat(screen.getByLabelText(label)).backgroundColor === colors.forest;

  it("is under the list, not in it, while programs load, with programs, with none and with a failure; then it is outlined", async () => {
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await open();
    expect(list()).toBeTruthy();
    expect([!!foot("New program"), filled("New program")]).toEqual([true, true]);
    expect(above(screen.getByLabelText("New program")).some((n) => /ScrollView$/.test(n.type))).toBe(false);
    await go(answer);
    expect(filled("New program")).toBe(true);
    Object.assign(mockServer, { hold: null, programs: [] });
    await go(() => void client.invalidateQueries());
    expect(screen.getByText(/^No programs yet/)).toBeTruthy();
    expect(filled("New program")).toBe(true);
    mockServer.fail = offline;
    await go(() => void client.invalidateQueries());
    expect([!!foot("New program"), filled("New program"), filled("Try again")]).toEqual([true, false, true]);
    expect(flat(screen.getByLabelText("New program"))).toMatchObject({ minHeight: 54, borderRadius: 12, borderWidth: 1, borderColor: colors.forest });
    expect(screen.getByLabelText("New program").props.accessibilityHint).toBe("Create a program you can reuse for every client");
    await press("New program");
    expect(screen.getByText("ProgramForm {}")).toBeTruthy();
  });

  it("is New workout on the saved half and opens the builder", async () => {
    await open();
    await press("Saved workouts");
    expect(screen.queryByLabelText("New program")).toBeNull();
    expect([!!foot("New workout"), screen.getByLabelText("New workout").props.accessibilityHint]).toEqual([true, "Build a standalone workout you can drop into any program day"]);
    await press("New workout");
    expect(screen.getByText("CoachWorkoutBuilder {}")).toBeTruthy();
  });

  /**
   * The phone's layout engine (ReactCommon/yoga CalculateLayout.cpp, distributeFreeSpace): what is missing in a column is
   * taken from the children that shrink, each held at its least height. The list is the only one here, so the foot keeps
   * its whole height over the tab bar, however long the list is. A foot that shrank, or a list held at a least height,
   * would push the button under the edge; no web picture shows that.
   */
  it.each([[360, 640], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((text) => [w, h, text])))("on a phone of %i by %i with text at %f the button ends above the tab bar", async (_width, height, text) => {
    await open();
    const down = foot("New program");
    expect(down).toBeTruthy();
    const page = down.parent as Host;
    expect(flat(page)).toMatchObject({ flex: 1 });
    const button = flat(screen.getByLabelText("New program"));
    const buttonHeight = Math.max(Number(button.minHeight), 22 * Math.min(text, 1.6));
    const parts = (page.children as Host[]).map((n) => {
      const s = flat(n);
      // A scroll view shrinks by its own base style (ScrollView.js, baseVertical), which this stand-in of it leaves out.
      const shrink = Number(s.flexShrink ?? s.flex ?? (/ScrollView$/.test(n.type) ? 1 : 0));
      return { least: Number(s.minHeight ?? 0), high: n === down ? 12 + buttonHeight + 24 : 4000, shrink };
    });
    expect(parts).toHaveLength(2);
    const room = height - 50 - 34; // the tab bar and the edge under it
    const missing = parts[0].high + parts[1].high - room;
    const weight = parts.reduce((sum, p) => sum + p.shrink * p.high, 0);
    const [listHigh, footHigh] = parts.map((p) => Math.max(p.least, p.high - (missing * p.shrink * p.high) / weight));
    expect(footHigh).toBe(parts[1].high);
    expect(listHigh + 12 + buttonHeight).toBeLessThanOrEqual(room - 24);
  });
});

/** The widths of a font's letters, from the font file the app ships (cmap format 4, hmtx), for a size of 1. */
const FACES: Record<string, string> = {
  CormorantGaramond_400Regular: "cormorant-garamond/400Regular", CormorantGaramond_400Regular_Italic: "cormorant-garamond/400Regular_Italic",
  Inter_400Regular: "inter/400Regular", Inter_500Medium: "inter/500Medium", Inter_600SemiBold: "inter/600SemiBold",
};
const letters: Record<string, (letter: string) => number> = {};
const lettersOf = (face: string) => (letters[face] ??= (() => {
  const font = readFileSync(require.resolve(`@expo-google-fonts/${FACES[face]}/${face}.ttf`));
  const at: Record<string, number> = {};
  for (let i = 0; i < font.readUInt16BE(4); i += 1) at[font.toString("ascii", 12 + i * 16, 16 + i * 16)] = font.readUInt32BE(20 + i * 16);
  const maps = Array.from({ length: font.readUInt16BE(at.cmap + 2) }, (_, i) => at.cmap + font.readUInt32BE(at.cmap + 8 + i * 8));
  const map = maps.find((m) => font.readUInt16BE(m) === 4) as number;
  const n = font.readUInt16BE(map + 6);
  return (letter) => {
    const code = letter.charCodeAt(0);
    let s = 0;
    while (font.readUInt16BE(map + 14 + s) < code) s += 2;
    const [start, delta, offset] = [16 + n, 16 + 2 * n, 16 + 3 * n].map((o) => font.readUInt16BE(map + o + s));
    const glyph = offset ? font.readUInt16BE(map + 16 + 3 * n + s + offset + (code - start) * 2) + delta : code + delta;
    return font.readUInt16BE(at.hmtx + Math.min(glyph & 0xffff, font.readUInt16BE(at.hhea + 34) - 1) * 4) / font.readUInt16BE(at.head + 18);
  };
})());

/**
 * The drawn page for the phone's own layout engine (testSupport/phoneLayout). That helper knows no gap, no padding above
 * or under a part, no room that is left over, and one line a Text, so each of these is handed to it as a box of its own,
 * and each line of a Text as a Text. `parts` finds a drawn part again; `broken` holds the words that did not fit a line.
 */
const forPhone = (root: Host, width: number, text: number) => {
  const parts = new Map<Host, Part>();
  const broken: string[] = [];
  const box = (style: object, children: Part[] = []): Part => ({ props: { style }, children });
  const fit = (node: Host, room: number): { part: Part; wide: number } | null => {
    // This stand-in of a scroll view leaves its content's own style on itself.
    const s = { ...(StyleSheet.flatten(node.parent?.props.contentContainerStyle as never) as object), ...flat(node) } as Record<string, number> & { flexDirection?: string; flexWrap?: string; alignItems?: string; justifyContent?: string; fontFamily: string; position?: string };
    if (s.position === "absolute" || /TextInput|RefreshControl/.test(node.type)) return null;
    let made: { part: Part; wide: number };
    if (node.type === "Text") {
      const size = s.fontSize * Math.min(text, Number(node.props.maxFontSizeMultiplier ?? Infinity));
      const wide = (w: string) => [...w].reduce((sum, c) => sum + lettersOf(s.fontFamily)(c) * size + (s.letterSpacing ?? 0) * (size / s.fontSize), 0);
      const said: string[] = [];
      for (const word of (String(flat(node).textTransform) === "uppercase" ? words(node).toUpperCase() : words(node)).split(/[ \n]/)) {
        if (wide(word) > room) broken.push(word);
        if (said.length && wide(`${said.at(-1)} ${word}`) <= room) said.push(`${said.pop()} ${word}`);
        else said.push(word);
      }
      const shown = said.slice(0, Number(node.props.numberOfLines ?? said.length));
      const line = ((s.lineHeight ?? 1.21 * s.fontSize) * size) / s.fontSize;
      made = { part: box({}, shown.map((w) => box({ width: Math.min(wide(w), room), height: line }))), wide: Math.min(room, Math.max(...shown.map(wide))) };
    } else {
      const [edge, row] = [s.borderWidth ?? 0, s.flexDirection === "row" || node.parent?.props.horizontal === true]; // a line that slides
      const side = (s.paddingHorizontal ?? s.padding ?? 0) + edge;
      const [top, bottom] = [s.paddingTop, s.paddingBottom].map((pad) => (pad ?? s.paddingVertical ?? s.padding ?? 0) + edge);
      const [inner, gap] = [(s.width ?? room) - 2 * side, (row ? s.columnGap : s.rowGap) ?? s.gap ?? 0];
      const kids = s.width && s.height ? [] : (node.children ?? []).filter((c): c is Host => typeof c !== "string");
      const stiff = kids.map((k) => (row && (flat(k).flexGrow ?? flat(k).flex) ? undefined : fit(k, inner)));
      const taken = stiff.reduce((sum, k) => sum + (k?.wide ?? 0), 0) + gap * (stiff.filter((k) => k !== null).length - 1);
      if (row && s.flexWrap === "wrap" && taken > inner) return fit({ type: node.type, parent: null, children: kids, props: { style: { ...s, flexDirection: "column", gap: s.rowGap ?? s.gap } } }, room); // it turns: one part a line
      const all = kids.map((k, i) => {
        if (stiff[i] !== undefined) return stiff[i];
        const rest = fit(k, inner - taken);
        return rest && { wide: inner - taken, part: box({ width: inner - taken }, [rest.part]) };
      }).filter((k) => k !== null) as { part: Part; wide: number }[];
      const between = all.flatMap(({ part }, i) => (i ? [box(row ? { width: gap } : { height: gap }), part] : [part]));
      const middle = { ...(s.alignItems === "center" ? { alignItems: "center" } : {}), ...(s.justifyContent === "center" ? { justifyContent: "center" } : {}) };
      const body = box({ ...middle, flexDirection: row ? "row" : "column", paddingHorizontal: side, minHeight: Math.max(0, (s.minHeight ?? 0) - top - bottom), ...(s.width ? { width: s.width } : {}), ...(s.height ? { height: s.height } : {}) }, between);
      const wides = all.map((k) => k.wide);
      made = { wide: s.width ?? 2 * side + (row ? wides.reduce((a, b) => a + b, gap * Math.max(0, wides.length - 1)) : Math.max(0, ...wides)), part: box({}, [box({ height: top + (s.marginTop ?? 0) }), body, box({ height: bottom + (s.marginBottom ?? 0) })]) };
    }
    parts.set(node, made.part);
    return made;
  };
  const page = box({ width }, [(fit(root, width) as { part: Part }).part]);
  const frames = phoneLayout(page, 1, {});
  return { at: (node: unknown) => frames.get(parts.get(host(node))) as Frame, broken };
};

describe("what a coach sees first", () => {
  beforeAll(buildPhoneLayout, 120_000);
  afterAll(removePhoneLayout);
  const window = Dimensions.get("window");
  const on = (width: number, height: number, fontScale: number) => Dimensions.set({ window: { width, height, scale: 3, fontScale }, screen: { width, height, scale: 3, fontScale } });
  afterEach(() => Dimensions.set({ window, screen: window }));
  const NOTE = "Twelve weeks of steady lifting with short conditioning finishers for a coach who wants more.";
  const full = (name: string, over: Row = {}) => program({ name, goal_tag: "Strength", filled_days: 20, assigned_count: 38, package_count: 2, description: NOTE, ...over });
  const card = (name: string) => screen.getByLabelText(new RegExp(`^${name}, `));

  it.each([[390, 844, 47, 34, 2], [375, 667, 20, 0, 1]])("on a phone of %i by %i, normal text, every program with a description and days missing: the first cards are whole and the next one starts", async (width, height, clock, edge, whole) => {
    on(width, height, 1);
    const names = ["Strength foundations", "Lean and strong", "Spring reset", "Return to running"];
    mockServer.programs = names.map((name) => full(name));
    await open(clock);
    const { at } = forPhone(list(), width, 1);
    const ends = height - (60 + edge) - (12 + 54 + 24); // the tab bar, and the foot over it
    const cards = names.map((name) => at(card(name)));
    for (const { height: high } of cards) expect(high - 12).toBeLessThanOrEqual(124); // 12: the room under a card
    expect(cards[whole - 1].y + cards[whole - 1].height - 12).toBeLessThanOrEqual(ends);
    expect(ends - cards[whole].y).toBeGreaterThanOrEqual(16);
  });

  it.each([360, 375, 390])("%i wide: a card is 124 high at most at normal text with everything on it, and lower without a description", async (width) => {
    on(width, 844, 1);
    mockServer.programs = [full("Everything", { is_regime: true, regime_display_name: "Everything", can_edit: false }), full("Complete", { filled_days: 24 }), full("Bare", { description: null, filled_days: 24 }), full("Missing", { description: null })];
    await open();
    const { at } = forPhone(list(), width, 1);
    const [everything, complete, bare, missing] = ["Everything", "Complete", "Bare", "Missing"].map((name) => at(card(name)).height - 12);
    expect(Math.max(everything, complete)).toBeLessThanOrEqual(124);
    expect(Math.min(everything, complete)).toBeGreaterThan(100);
    expect(Math.max(bare, missing)).toBeLessThanOrEqual(90);
  });

  it.each([[320, 1], [320, 1.3], [320, 2], [320, 3.57], [360, 1.3], [375, 1.3], [375, 3.57], [412, 1.5]])("%i wide with text at %f no word is broken by letters: the title, the longest word of a name, the end of a saved workout's line", async (width, text) => {
    on(width, 844, text);
    mockServer.programs = [full("Body Transformation")];
    mockServer.saved = [workout({ name: "Transformation", duration_estimate_minutes: 145 })];
    await open();
    expect(forPhone(host(title()), width - 48, text).broken).toEqual([]);
    expect(forPhone(host(card("Body Transformation")), width - 48, text).broken).toEqual([]);
    await press("Saved workouts");
    expect(forPhone(host(card("Transformation")), width - 48, text).broken).toEqual([]);
  });

  const LONG = "Strengthening and conditioning for the whole Transformation of a coach who runs";
  it.each([320, 360, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text, (width > 320 && text === 1) || (width === 390 && text < 2)] as const)))(
    "%i wide with text at %f: no word of a long or a short name breaks beside the number (the short one's at the right: %s; else, and for the long one, under the words)", async (width, text, right) => {
      on(width, 844, text);
      mockServer.programs = [full(LONG), full("Tone", { assigned_count: 100 })];
      await open();
      for (const [name, clients, beside] of [[LONG, 38, false], ["Tone", 100, right]] as const) {
        const { at, broken } = forPhone(host(card(name)), width - 48, text);
        expect(broken).toEqual([]);
        const said = lines(host(card(name)));
        expect(said.slice(-2)).toEqual(beside ? [String(clients), "clients"] : [NOTE, `${clients} clients`]);
        // Larger text takes the height it needs: both lines of the coach's own stay.
        if (text > 1) expect(within(card(name)).getByText(NOTE).props.numberOfLines).toBe(2);
        const number = at(within(card(name)).getByText(beside ? String(clients) : `${clients} clients`));
        const title = at(within(card(name)).getByText(name));
        if (beside) expect(title.x + title.width).toBeLessThanOrEqual(number.x);
        else expect(number.y).toBeGreaterThanOrEqual(title.y + title.height);
      }
    },
  );
});

describe("nothing to show", () => {
  it("the first read shows four still cards, said once", async () => {
    mockServer.hold = new Promise(() => {});
    await open();
    const loading = screen.getByLabelText("Loading programs");
    expect([loading.props.accessible, host(loading).children?.length]).toEqual([true, 4]);
    expect(screen.queryByText("Loading programs")).toBeNull();
    await press("Saved workouts");
    expect(host(screen.getByLabelText("Loading saved workouts")).children).toHaveLength(4);
  });

  const NONE = "No programs yet. Create one (for example a 4-week intro), fill the days with workouts, then assign it to clients or add it to a package.";
  const NO_SAVED = "No saved workouts yet. Build one with New workout, then drop it into any program day.";
  it.each<[string, () => Promise<void>, string]>([
    ["no program", async () => {}, NONE],
    ["no match for a goal", () => press("Goal Strength"), "No programs match these filters."],
    ["nothing archived", () => press("Archived"), "No archived programs."],
    ["no saved workout", () => press("Saved workouts"), NO_SAVED],
    ["no saved workout for a search", async () => { await press("Saved workouts"); await fireEvent.changeText(screen.getByLabelText("Search saved workouts by name"), "zz"); await settle(); }, 'No saved workouts match "zz".'],
  ])("%s: today's sentence, whole, on the scheme's cream panel", async (_state, reach, words) => {
    Object.assign(mockServer, { programs: [], saved: [] });
    await open();
    await reach();
    expect(flat(host(screen.getByText(words)).parent)).toMatchObject({ ...schemeCard, borderRadius: 16, padding: 16 });
  });

  it.each([["programs", NONE, "Loading programs", /^Strength foundations/], ["saved workouts", NO_SAVED, "Loading saved workouts", /^Lower A/]] as const)(
    "%s: the empty page is read again when the coach comes back to the tab, and does not say it is empty while that read runs", async (half, words, loading, card) => {
      const [programs, saved] = [mockServer.programs, mockServer.saved];
      Object.assign(mockServer, { programs: [], saved: [] });
      await open();
      if (half !== "programs") await press("Saved workouts");
      expect(screen.getByText(words)).toBeTruthy();
      await go(() => nav.navigate("Clients"));
      Object.assign(mockServer, { programs, saved });
      let answer = () => {};
      mockServer.hold = new Promise((done) => { answer = done; });
      await go(() => nav.navigate("Programs"));
      expect(screen.queryByText(words)).toBeNull();
      expect(screen.getByLabelText(loading)).toBeTruthy();
      await go(answer);
      expect(screen.getByLabelText(card)).toBeTruthy();
    },
  );

  it("a list that holds something is read again too: the clients of a program are counted as they are now, with no still cards, no spinner and no card when that read fails", async () => {
    await open();
    expect(lines(host(screen.getByLabelText(/^Strength foundations/)))).toContain("14");
    await go(() => nav.navigate("Clients"));
    let answer = () => {};
    Object.assign(mockServer, { programs: [program({ goal_tag: "Strength", assigned_count: 15 })], reads: [], hold: new Promise<void>((done) => { answer = done; }) });
    await go(() => nav.navigate("Programs"));
    expect(mockServer.reads).toEqual(["programs"]);
    expect(screen.getByLabelText(/^Strength foundations/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Loading/)).toBeNull();
    expect((host(list()).props.refreshControl as React.ReactElement<{ refreshing: boolean }>).props.refreshing).toBe(false);
    await go(answer);
    expect(lines(host(screen.getByLabelText(/^Strength foundations/)))).toContain("15");
    // No signal when the coach comes back: the list stands as it was. The coach's own pull is told that it failed.
    await go(() => nav.navigate("Clients"));
    Object.assign(mockServer, { fail: offline, hold: null, reads: [] });
    await go(() => nav.navigate("Programs"));
    expect(mockServer.reads).toEqual(["programs"]);
    expect(lines(host(screen.getByLabelText(/^Strength foundations/)))).toContain("15");
    expect(failed()).toBeUndefined();
    await go((host(list()).props.refreshControl as React.ReactElement<{ onRefresh: () => void }>).props.onRefresh);
    expect(failed()).toBeTruthy();
  });

  it("a workout built from the Programs pill is on the saved half when the coach opens it: that half was read, empty, before", async () => {
    mockServer.saved = [];
    await open();
    await press("New workout with Roman");
    expect(screen.getByText('CoachWorkoutBuilder {"openAi":true}')).toBeTruthy();
    mockServer.saved = [workout()];
    await go(() => nav.goBack());
    await press("Saved workouts");
    expect(screen.queryByText(NO_SAVED)).toBeNull();
    expect(screen.getByLabelText(/^Lower A/)).toBeTruthy();
  });
});

describe("a failed read", () => {
  it("says today's words on a card with Try again and Contact support, and Try again reads the list", async () => {
    mockServer.fail = offline;
    await open();
    const words = screen.getByText(/^Could not load your programs: the app could not reach the server\. Check your connection and retry\. Reference [0-9A-Z]{8}\.$/);
    expect(host(words).parent).toBe(failed());
    expect(flat(failed())).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: 16 });
    expect(screen.queryByText(/^No programs/)).toBeNull();
    // Right under the green, over everything else on the page: on a small phone the words are seen without a scroll.
    const page = read(list());
    expect(page.slice(page.indexOf("Search programs by name") + 1)).toEqual([words.children[0], "Try again", "Contact support", "Active", "Archived", "New workout with Roman"]);
    expect(screen.getByLabelText("Try again").props.accessibilityHint).toBe("Runs the action again");
    mockServer.fail = null;
    await press("Try again");
    expect(screen.getByLabelText(/^Strength foundations/)).toBeTruthy();
    expect(failed()).toBeUndefined();
  });

  it("programs already on the page stay under the card; Contact support opens the support page", async () => {
    await open();
    mockServer.fail = refused(500);
    await go(() => void client.invalidateQueries());
    expect(read(host(above(title()).at(-1)))).toEqual(expect.arrayContaining(["Try again", "Contact support"]));
    expect(screen.getByLabelText(/^Strength foundations/)).toBeTruthy();
    expect(screen.getByLabelText("Contact support").props.accessibilityHint).toMatch(/^Opens support chat\. Quote reference [0-9A-Z]{8}$/);
    await press("Contact support");
    expect(screen.getByText("SupportInbox {}")).toBeTruthy();
  });

  it("Try again over programs that are on the page shows that it works, and takes no second press while it does", async () => {
    await open();
    mockServer.fail = refused(500);
    await go(() => void client.invalidateQueries());
    const again = () => screen.getByLabelText("Try again").props.accessibilityState;
    expect(again()).toEqual({ disabled: false, busy: false });
    let answer = () => {};
    Object.assign(mockServer, { fail: null, reads: [], hold: new Promise<void>((done) => { answer = done; }) });
    await press("Try again");
    expect(again()).toEqual({ disabled: true, busy: true });
    expect(screen.getByLabelText(/^Strength foundations/)).toBeTruthy();
    await press("Try again");
    expect(mockServer.reads).toEqual(["programs"]);
    await go(answer);
    expect(failed()).toBeUndefined();
  });

  it("an ended session offers Sign in again in the place of Try again, and no support", async () => {
    mockServer.fail = refused(401);
    await open();
    expect(flat(screen.getByLabelText("Sign in again")).backgroundColor).toBe(colors.forest);
    expect([screen.queryByLabelText("Try again"), screen.queryByLabelText("Contact support")]).toEqual([null, null]);
  });

  it("the saved half has its own failure", async () => {
    mockServer.fail = offline;
    await open();
    await press("Saved workouts");
    expect(screen.getByText(/^Could not load your saved workouts: /)).toBeTruthy();
    expect(flat(screen.getByLabelText("New workout")).backgroundColor).not.toBe(colors.forest);
  });
});

describe("the parts other pages draw too (Assign, Fill day, package contents)", () => {
  const FAILURE = { code: null, status: 500, message: "Could not load your files.", reference: "AB12CD34", support: true, reload: false };
  type Drawn = { type: string; props: Record<string, unknown>; children: (Drawn | string)[] | null };
  /** What is drawn and said: each part with its flat style. The snapshot was written on main, before this change. */
  const drawn = (node: Drawn | string): unknown => (typeof node === "string" ? node : {
    ...Object.fromEntries(Object.entries(node.props).filter(([k, v]) => /^(accessib|numberOfLines|importantFor)/.test(k) && v !== undefined)),
    style: StyleSheet.flatten(node.props.style as never), children: (node.children ?? []).map(drawn),
  });

  it("Chip, SmallButton, FailureBox and LoadingRow are the same as before", async () => {
    const press = () => undefined;
    const Parts = () => (
      <View testID="parts">
        <Chip label="Videos" selected onPress={press} />
        <Chip label="PDFs" selected={false} onPress={press} accessibilityLabel="Show PDFs" accessibilityHint="Filters the list" />
        <SmallButton label="Remove" tone="danger" onPress={press} disabled />
        <FailureBox failure={FAILURE} onRetry={press} />
        <FailureBox failure={{ ...FAILURE, support: false, recovery: "wait" }} onRetry={press} retryLabel="Send again" />
        <FailureBox failure={{ ...FAILURE, recovery: "sign_in" }} onRetry={press} />
        <FailureBox failure={FAILURE} />
        <LoadingRow label="Loading your files" />
      </View>
    );
    await render(<NavigationContainer><Stack.Navigator><Stack.Screen name="Parts" component={Parts} /></Stack.Navigator></NavigationContainer>);
    expect(drawn((screen.getByTestId("parts") as unknown as { toJSON: () => Drawn }).toJSON())).toMatchSnapshot();
  });
});
