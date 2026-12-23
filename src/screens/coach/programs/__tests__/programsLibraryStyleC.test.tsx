/**
 * COACH-PROGRAMS-C-M: the Workouts half of the Programs tab in K3 Style C (planning/MOCKUP3/K3/style-c, C_library).
 * The real page in a real tab bar over the real hooks, against a stand-in for the two list routes: the green top and
 * the clock's strip in every state, what a coach could lose (the words, the doors, the filters, a way to start a
 * program), an empty list that is read again, and the parts other pages share, which draw as before.
 */
import React from "react";
import { DeviceEventEmitter, FlatList, Keyboard, PixelRatio, StyleSheet, Text, View } from "react-native";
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
};
const mockPage = 50;
async function mockGet(url: string, config?: { params?: Record<string, string> }) {
  const p = config?.params ?? {};
  if (!url.startsWith("/v1/coach/programs")) return { data: [] };
  mockServer.reads.push(url.endsWith("saved-workouts") ? "saved" : "programs");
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
const open = async () => {
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: CLOCK, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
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
/** The lines written on a card, one for each Text. */
const lines = (node: Host | string): string[] => (typeof node === "string" ? [] : node.type === "Text" ? [(node.children ?? []).join("").replace(/\s/g, " ")] : (node.children ?? []).flatMap(lines));
/** The card of a failed read (a live region, not one control: queried by what the phone is told). */
const failed = (node: Host | string = host(above(title()).at(-1))): Host | undefined => (typeof node === "string" ? undefined
  : node.props.accessibilityRole === "alert" ? node : (node.children ?? []).map((c) => failed(c)).find(Boolean));
const title = () => screen.getByRole("header", { name: "Programs" });
const list = () => above(title()).find((n) => /ScrollView$/.test(n.type)) as Host;
/** The labels and words of a part, in the order they are read. */
const read = (node: Host | string): string[] => (typeof node === "string" ? [node] : node.props.accessibilityLabel && node.props.accessible !== false && node.type !== "RCTScrollView"
  ? [String(node.props.accessibilityLabel)] : (node.children ?? []).flatMap((c) => read(c)));

beforeEach(() => {
  Object.assign(mockServer, { programs: [program({ goal_tag: "Strength" })], saved: [workout()], goals: ["Fat loss", "Strength"], fail: null, hold: null, reads: [] });
  [mockAi, mockMeals] = [true, true];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

describe("the green top", () => {
  it("holds the title, the three halves, the two pills and the search, in this order; the rest is under it on the sand", async () => {
    await open();
    expect(ground(title())).toBe(GREEN);
    const top = above(title()).find((n) => flat(n).backgroundColor === GREEN) as Host;
    expect(read(top)).toEqual(["Programs", "Workouts", "Meal plans", "Meals", "Programs", "Saved workouts", "Search programs by name"]);
    expect(["Programs", "Saved workouts"].map((label) => flat(screen.getAllByLabelText(label).find((n) => n.props.accessibilityState) as unknown as Host).backgroundColor)).toEqual([lightTokens.data.leaf, "transparent"]);
    for (const label of ["New workout with AI", "Active", "Archived", "All goals", /^Strength foundations/]) expect(ground(above(screen.getByLabelText(label))[0])).toBe(lightTokens.bgPrimary);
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

  it("the tabs stand at one height on Workouts and on the Meals halves, which write their counts over them", async () => {
    await open();
    const tabsAt = () => {
      const top = above(screen.getByTestId("programs-tab-meals")).find((n) => flat(n).backgroundColor === GREEN) as Host;
      const parts = top.children as Host[];
      const tabs = parts.findIndex((n) => above(screen.getByTestId("programs-tab-meals")).includes(n));
      return parts.slice(0, tabs).map((n) => Number(flat(n).height ?? Number(flat(n).lineHeight) * PixelRatio.getFontScale()));
    };
    const workouts = tabsAt();
    await fireEvent.press(screen.getByTestId("programs-tab-plans"));
    await settle();
    expect(screen.getByText(/^0 day plans · 0 meals/)).toBeTruthy();
    expect(tabsAt()).toEqual(workouts);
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

describe("the filters", () => {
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

  it("keep today's name, tags, two sentences and spoken label, and open the program; the coach's own line comes last", async () => {
    const SPOKEN = "Lean and strong, goal Fat loss, 2 weeks x 3 days, 2 workouts, 14 clients assigned, 1 package, named regime, read only";
    const base = { name: "Lean and strong", goal_tag: "Fat loss", weeks: 2, days_per_week: 3, filled_days: 2, is_regime: true, regime_display_name: "The Lean Method", can_edit: false };
    mockServer.programs = [program({ ...base, id: "a", description: " Twelve weeks of steady lifting. " }), program({ ...base, id: "b", description: "  " }), program({ name: "Plain", id: "c" })];
    await open();
    const [first, second] = [screen.getByLabelText(`${SPOKEN}, Twelve weeks of steady lifting.`), screen.getByLabelText(SPOKEN)];
    const today = ["2", "The Lean Method", "Fat loss", "Regime", "Team, read only", "2 weeks x 3 days · 2 of 14 days filled", "14 clients assigned · in 1 package"];
    expect(lines(host(first))).toEqual([...today, "Twelve weeks of steady lifting."]);
    expect(within(first).getByText("Twelve weeks of steady lifting.").props.numberOfLines).toBe(2);
    expect(lines(host(second))).toEqual(today);
    expect(lines(host(screen.getByLabelText(/^Plain/)))).toEqual(["6", "Plain", "6 weeks x 4 days · 20 of 42 days filled", "14 clients assigned · in 1 package"]);
    expect(flat(first)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: 16 });
    await press(`${SPOKEN}, Twelve weeks of steady lifting.`);
    expect(screen.getByText('ProgramEditor {"programId":"a"}')).toBeTruthy();
  });

  it("a saved workout is the same card with its line, label and door", async () => {
    await open();
    await press("Saved workouts");
    const card = screen.getByLabelText("Lower A, strength, 6 exercises · about 45 min");
    expect(within(card).getByText("strength · 6 exercises · about 45 min")).toBeTruthy();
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
      mockServer.reads = [];
      await go(() => nav.navigate("Clients"));
      await go(() => nav.navigate("Programs"));
      expect(mockServer.reads).toEqual([]); // a list with something in it is not read for this
    },
  );

  it("a workout built from the Programs pill is on the saved half when the coach opens it: that half was read, empty, before", async () => {
    mockServer.saved = [];
    await open();
    await press("New workout with AI");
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
    // Right under the green, over everything else on the sand: on a small phone the words are seen without a scroll.
    const page = read(list());
    expect(page.slice(page.indexOf("Search programs by name") + 1)).toEqual([words.children[0], "Try again", "Contact support", "New workout with AI", "Active", "Archived"]);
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
