/**
 * COACH-PROGRAMS-2-C-M: one program's own page and New program / Edit program in K3 Style C (planning/MOCKUP3/K3/style-c,
 * C_week, C_long, C_new). The real Programs stack in a real tab over the real hooks, against a stand-in for the routes:
 * the green bar and top and the clock's strip in every state, Back, what a coach could lose (the words, the doors, an
 * answer, what was typed), and where the phone's own layout engine puts the parts (testSupport/phoneScreen.ts).
 */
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

import { aiBuilderApi, type AiBuilderProposal } from "../../../../api/aiBuilderApi";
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

/** The page is scrolled by 100 and shows 500; the open day is `high` from `at` on, and so is the answer in it unless it has a place of its own. */
const placed = async (at: number, high: number, answer = { at, high }) => {
  const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
  // The mock's host views answer where they are at once, as the phone does.
  jest.spyOn(View.prototype as unknown as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void }, "measureLayout").mockImplementation(function (this: { props: Record<string, unknown> }, _within, done) {
    if (this.props.accessibilityLabel) done(12, at, 318, high); // the open day says which day it is
    else done(24, answer.at, 294, answer.high);
  });
  await fireEvent(screen.getByTestId("program-page"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 500 } } });
  await fireEvent.scroll(screen.getByTestId("program-page"), { nativeEvent: { contentOffset: { x: 0, y: 100 } } });
  return scroll;
};

beforeEach(() => {
  Object.assign(mockServer, { program: program(), saved: [], fail: null, hold: null, asks: [], change: () => ({}) });
  [mockAi, mockAutosave] = [true, true];
  phone(390, 844);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); Dimensions.set({ window: wasWindow }); Platform.OS = wasOs; });

describe("the bar and the green top", () => {
  it.each([
    ["Program", "ProgramEditor", { programId: "p1" }], ["Edit program", "ProgramForm", { programId: "p1" }], ["New program", "ProgramForm", undefined],
  ])("%s: a forest bar over a forest top while it loads, with the page and after a failure; Back gives the clock's strip back", async (title, name, params) => {
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await open(name, params);
    const green = () => {
      expect(bar()).toMatchObject({ backgroundColor: GREEN, color: lightTokens.textOnAccent, titleColor: lightTokens.textOnAccent, hideShadow: true, hidden: false });
      expect([bar().title, strip(), ground(inside(host(top())).at(-1))]).toEqual([title, GREEN, GREEN]);
      // The first thing in the scroll area, with green above it for a pull that no reader hears of.
      expect(same(host(scroller(top())?.children.at(-1)).children[0], top())).toBe(true);
      const pull = screen.getByTestId("program-pull", { includeHiddenElements: true });
      expect(flat(pull)).toMatchObject({ position: "absolute", left: -24, right: -24, top: -1000, height: 1000, backgroundColor: GREEN });
      expect(hidden(pull)).toBe(true);
    };
    if (params) {
      expect(host(screen.getByLabelText("Loading program")).children).toHaveLength(4);
      expect(read(host(top()))).toEqual([]);
    }
    green();
    await go(answer);
    green();
    if (params) {
      Object.assign(mockServer, { hold: null, fail: offline });
      client.clear();
      await go(() => nav.dispatch(StackActions.replace(name, params)));
      expect(screen.getByText(/^Could not load this program: the app could not reach the server\./)).toBeTruthy();
      green();
      mockServer.fail = null;
      await press("Try again");
      expect(screen.queryByText(/^Could not load this program/)).toBeNull();
    }
    Object.assign(mockServer, { hold: null });
    await go(() => nav.navigate("Clients"));
    expect(strip()).toBe(STATUS_BAR_BONE);
  });

  it("no word beside Back in this stack is a code name", async () => {
    await open("ProgramEditor", { programId: "p1" });
    const names = (nav.getRootState().routes[0].state?.routeNames ?? []) as string[];
    expect(names.length).toBeGreaterThan(8);
    const seen: Record<string, unknown> = {};
    const push = (name: string) => go(() => nav.dispatch(StackActions.push(name, { programId: "p1", week: 0, day: 0, mode: "saved" })));
    for (const below of ["ProgramsLibrary", "ProgramEditor"]) {
      for (const name of ["ProgramEditor", "ProgramForm", "ProgramDayPicker", "ProgramAssign", "ProgramPackages", "ProgramHistory"]) {
        await go(() => nav.dispatch(StackActions.popToTop()));
        if (below !== "ProgramsLibrary") await push(below);
        await push(name);
        expect(nav.getCurrentRoute()?.name).toBe(name);
        seen[`${name} over ${below}`] = backWord();
      }
    }
    expect(Object.values(seen).filter((word) => names.includes(String(word)))).toEqual([]);
    expect([seen["ProgramForm over ProgramsLibrary"], seen["ProgramForm over ProgramEditor"]]).toEqual(["Back", "Back"]);
  });
});

describe("one program", () => {
  it("says its words in this order: the green, the notices, Copy week and Ask AI, the seven days, and under them the sentence, the description, the packages and the buttons", async () => {
    mockServer.program = program({ weeks: 1, name: `${NAME60} at home`, description: "Four days, simple lifts.", is_regime: true });
    mockAutosave = false;
    await openProgram();
    expect(said()).toEqual([
      `${NAME60} at home`, "Strength · 1 week x 3 days · Named regime", "3 of 3 days filled · 14 clients assigned · in 1 package",
      "Week 1 of 1", "Previous week", "Next week", "Workouts save when you tap Save in the builder.",
      "Copy week 1", "Ask Roman", "Week 1, Day 1: Full body A, 6 exercises", "Week 1, Day 2: rest day, empty", "Week 1, Day 3: Upper body, 6 exercises", "Week 1, Day 4: rest day, empty",
      "Week 1, Day 5: Conditioning, 1 exercise", "Week 1, Day 6: rest day, empty", "Week 1, Day 7: rest day, empty",
      SENTENCE, "Four days, simple lifts.", "In packages", "Partner intro",
      "Add to package", "Edit details", "Duplicate", "History and clients", "Archive",
    ]);
    expect(screen.getAllByRole("header").map((n) => words(host(n)))).toEqual([`${NAME60} at home`, "Week 1 of 1", "In packages"]);
    expect(arrows()).toEqual([true, true]);
    const name = screen.getByText(`${NAME60} at home`);
    expect([ground(name), name.props.numberOfLines, flat(name).fontSize]).toEqual([GREEN, undefined, 28]);
    expect(hidden(within(top()).getAllByText("1", { includeHiddenElements: true })[0])).toBe(true); // the ring's number
    expect(flat(host(screen.getByText(/^Workouts save when/)).parent)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderLeftWidth: 3, borderLeftColor: gold[500] });
  });

  it("no day of the whole program filled yet: the sentence stands over the days, and only there; with one workout in any week it stands under them", async () => {
    mockServer.program = program({ days: [] });
    await openProgram();
    const at = () => [said().indexOf(SENTENCE), said().filter((w) => w === SENTENCE).length, said().findIndex((w) => /, Day 1: /.test(w)), said().findIndex((w) => /, Day 7: /.test(w))];
    expect(at()).toEqual([6, 1, 7, 13]);
    mockServer.program = program({ days: [day(3, 0)] });
    await go(() => void client.invalidateQueries());
    expect(at()).toEqual([13, 1, 6, 12]);
  });

  it.each([
    [3, 1, 4, "3 of 4 days filled"], [0, 6, 4, "0 of 24 days filled"], [24, 6, 4, "24 of 24 days filled"], [26, 6, 4, "26 days filled"],
  ])("%i workouts in %i weeks x %i days: \"%s\"", async (filled_days, weeks, days_per_week, said) => {
    mockServer.program = program({ weeks, days_per_week, filled_days, assigned_count: 1 });
    await openProgram();
    expect(read(host(top()))[2]).toBe(`${said} · 1 client assigned · in 1 package`);
  });

  it.each([[0, ""], [2, " · in 2 packages"]])("LEFT-OVERS: in %i packages, the line ends with \"%s\"", async (package_count, end) => {
    mockServer.program = program({ package_count });
    await openProgram();
    expect(read(host(top()))[2]).toMatch(new RegExp(`14 clients assigned${end}$`));
  });

  it.each([
    ["with workouts", {}, false, "Pick clients and a start date"], ["shared by a team coach", { can_edit: false }, false, "Pick clients and a start date"],
    ["without a workout", { days: [], filled_days: 0 }, true, "Add a workout day first"], ["archived", { archived_at: "2026-12-01T00:00:00Z" }, true, "Pick clients and a start date"],
  ])("Assign to clients stands under the page, not in it: %s", async (_state, over, off, hint) => {
    mockServer.program = program(over);
    await openProgram();
    const assign = screen.getByLabelText("Assign to clients");
    expect(same(scroller(assign), undefined)).toBe(true);
    expect([assign.props.accessibilityState.disabled, assign.props.accessibilityHint]).toEqual([off, hint]);
    if (!off) {
      await press("Assign to clients");
      expect(nav.getCurrentRoute()).toMatchObject({ name: "ProgramAssign", params: { programId: "p1" } });
    }
  });

  it("the other buttons keep their doors, and who gets them", async () => {
    await openProgram();
    for (const [label, name] of [["Add to package", "ProgramPackages"], ["Edit details", "ProgramForm"], ["History and clients", "ProgramHistory"]]) {
      await press(label);
      expect(nav.getCurrentRoute()).toMatchObject({ name, params: { programId: "p1" } });
      await go(() => nav.goBack());
    }
    const buttons = () => ["Add to package", "Edit details", "Duplicate", "History and clients", "Promote to regime", "Archive", "Restore", "Ask Roman"].filter((label) => screen.queryAllByLabelText(label).length > 0);
    expect(buttons()).toEqual(["Add to package", "Edit details", "Duplicate", "History and clients", "Archive", "Ask Roman"]);
    mockServer.program = program({ can_edit: false });
    await go(() => void client.invalidateQueries());
    expect(buttons()).toEqual(["Add to package", "Duplicate", "History and clients"]);
    expect(screen.getByText(/^Shared by another coach on your team\./)).toBeTruthy();
    mockServer.program = program({ archived_at: "2026-12-01T00:00:00Z" });
    await go(() => void client.invalidateQueries());
    expect(buttons()).toEqual(["Add to package", "Duplicate", "History and clients", "Restore"]);
    expect(screen.getByText("Archived. Restore it to edit, assign or add it to a package.")).toBeTruthy();
  });

  it("a day is a row: its name in two lines, its line, and a sign no reader hears; whole once it is open", async () => {
    mockServer.program = program({ days: [day(0, 0, { name: NAME60 })] });
    await openProgram();
    expect([words(host(row(1, 1))), words(host(row(1, 2)))]).toEqual([`Day 1${NAME60}strength · 6 exercises · about 45 min`, "Day 2Rest"]);
    const sign = (n: number) => within(row(1, n)).queryAllByTestId(/^sign-/, { includeHiddenElements: true });
    expect([1, 2].map((n) => sign(n).map((s) => [s.props.testID, s.props.accessibilityElementsHidden, s.props.importantForAccessibility]))).toEqual([[["sign-chevron-down", true, "no"]], [["sign-add", true, "no"]]]);
    expect(within(row(1, 1)).getByText(NAME60).props.numberOfLines).toBe(2);
    await fireEvent.press(row(1, 1));
    expect(within(row(1, 1)).getByText(NAME60).props.numberOfLines).toBeUndefined();
    expect(sign(1)[0].props.testID).toBe("sign-chevron-up");
    mockServer.program = program({ days: [], can_edit: false });
    await go(() => void client.invalidateQueries());
    expect(sign(2)).toHaveLength(0); // nothing to add in a program of another coach
  });

  it("the open day stands right under its row, one at a time; a second press closes it, the spoken Select does not", async () => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    expect(under(row(1, 1))).toBe(true);
    expect(read(host(panel()))).toEqual(["Week 1, Day 1", "Open in workout builder", "Clear day"]);
    expect(row(1, 1).props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(row(1, 7));
    expect(under(row(1, 7))).toBe(true);
    expect(read(host(panel()))).toEqual(["Week 1, Day 7", "New workout", "Use a saved workout", "Copy another day"]);
    expect(row(1, 1).props.accessibilityState).toEqual({ selected: false });
    await fireEvent(row(1, 7), "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    expect(!!panel()).toBe(true);
    await fireEvent.press(row(1, 7));
    expect(!!panel()).toBe(false);
    await toWeek(2);
    await fireEvent(row(2, 1), "accessibilityAction", { nativeEvent: { actionName: "open" } });
    await settle();
    expect(screen.getByText('Builder {"planId":"plan-1-0"}')).toBeTruthy();
  });

  it("an open day says the kind, the exercises and the minutes of its workout: to a screen reader in its small head, and in a program of another coach on the page", async () => {
    await openProgram();
    const box = () => within(screen.getByLabelText(/^Week 1, Day \d$/));
    const head = () => { const one = box().getByText(/^Week 1, Day \d$/); return [words(host(one)), one.props.accessibilityLabel]; };
    await fireEvent.press(row(1, 1));
    expect(head()).toEqual(["Week 1, Day 1", "Week 1, Day 1, strength, 6 exercises, about 45 min"]);
    await fireEvent.press(row(1, 5));
    expect(head()).toEqual(["Week 1, Day 5", "Week 1, Day 5, cardio, 1 exercise"]);
    await fireEvent.press(row(1, 2));
    expect(head()).toEqual(["Week 1, Day 2", undefined]);
    // Archived: its own coach still opens the builder.
    mockServer.program = program({ archived_at: "2026-12-01T00:00:00Z" });
    await go(() => void client.invalidateQueries());
    await fireEvent.press(row(1, 1));
    expect([head()[1], read(host(panel()))]).toEqual(["Week 1, Day 1, strength, 6 exercises, about 45 min", ["Week 1, Day 1", "Open in workout builder"]]);
    // Shared: no button is in the box, so the line of the workout is, once for everybody.
    mockServer.program = program({ can_edit: false });
    await go(() => void client.invalidateQueries());
    expect([head(), read(host(panel()))]).toEqual([["Week 1, Day 1", undefined], ["Week 1, Day 1", "strength \u00b7 6 exercises \u00b7 about 45 min"]]);
    expect(within(row(1, 1)).getByText(/about/).props.children).toBe(box().getByText(/about/).props.children);
    await fireEvent.press(row(1, 2));
    expect(read(host(panel()))).toEqual(["Week 1, Day 2", "Rest day."]);
  });

  const laidOut = (high: number) => fireEvent(host(panel()) as never, "layout", { nativeEvent: { layout: { x: 12, y: 0, width: 318, height: high } } });
  it.each([
    ["low on the page: its end comes up over the foot", 900, 200, 624], ["taller than the room: its row stays in sight", 900, 700, 840],
    ["moved up as the day over it closed: its row is back", 120, 200, 60], ["whole in sight: the page stays", 300, 200, null],
  ])("an open day %s", async (_where, at, high, to) => {
    await openProgram();
    const scroll = await placed(at, high);
    await fireEvent.press(row(1, 7));
    await laidOut(high);
    expect(scroll.mock.calls).toEqual(to === null ? [] : [[{ y: to, animated: true }]]);
    // Archive and Restore at the end of the page change what is in it: that takes nobody away from the buttons.
    scroll.mockClear();
    await laidOut(high - 60);
    expect(scroll.mock.calls).toEqual([]);
    await fireEvent.press(row(1, 7));
    await fireEvent.press(row(1, 7));
    await laidOut(high);
    expect(scroll.mock.calls).toHaveLength(to === null ? 0 : 1); // opened again: in sight again
  });

  it("a page drawn anew after a failed read stands at its top: from there the open day comes into sight again", async () => {
    await openProgram();
    const scroll = await placed(350, 200);
    await fireEvent.press(row(1, 7));
    await laidOut(200);
    expect(scroll.mock.calls).toEqual([]); // in sight, 100 down
    mockServer.fail = offline;
    await go(() => void client.invalidateQueries());
    expect(!!screen.queryByTestId("program-page")).toBe(false);
    mockServer.fail = null;
    await press("Try again");
    await fireEvent(screen.getByTestId("program-page"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 500 } } });
    await laidOut(200);
    expect(scroll.mock.calls).toEqual([[{ y: 74, animated: true }]]);
  });

  it("an archived program that is opened stands at its top: only a press on Archive takes the page to the notice", async () => {
    mockServer.program = program({ weeks: 12, archived_at: "2026-12-01T00:00:00Z" });
    await openProgram();
    const scroll = await placed(400, 120);
    const note = above(screen.getByText(/^Archived\. Restore it/)).slice(0, 2).find((n) => typeof n.props.onLayout === "function");
    await fireEvent(note as never, "layout", { nativeEvent: { layout: { x: 24, y: 0, width: 312, height: 120 } } });
    expect(scroll.mock.calls).toEqual([]);
  });

  it("New workout that fails says so in the open day, and Try again there adds it", async () => {
    await openProgram();
    await toWeek(4);
    await fireEvent.press(row(4, 7));
    await laidOut(200);
    mockServer.fail = offline;
    await press("New workout");
    const answer = screen.getByText(/^Could not add a workout to this day: the app could not reach the server\./);
    expect(inOpenDay(answer)).toBe(true);
    expect(read(host(panel())).slice(0, 4)).toEqual(["Week 4, Day 7", "New workout", "Use a saved workout", "Copy another day"]);
    // It comes into sight, before the row does: on a small phone both do not fit.
    const scroll = await placed(700, 700, { at: 900, high: 470 });
    await laidOut(700);
    expect(scroll.mock.calls).toEqual([[{ y: 894, animated: true }]]);
    // Another day says nothing of it.
    await fireEvent.press(row(4, 6));
    expect(screen.queryByText(/^Could not add/)).toBeNull();
    await fireEvent.press(row(4, 7));
    Object.assign(mockServer, { fail: null, change: () => ({ days: [...weeksOf(4), day(3, 6)], filled_days: 13 }) });
    await press("Try again");
    expect(screen.queryByText(/^Could not add/)).toBeNull();
    expect(read(host(panel()))).toEqual(["Week 4, Day 7", "Open in workout builder", "Clear day"]);
  });

  it("Clear day that fails leaves the day open with the answer in it, opened again if it was closed; once cleared it closes", async () => {
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
    await openProgram();
    await toWeek(2);
    await fireEvent.press(row(2, 1));
    let answer = () => {};
    Object.assign(mockServer, { fail: offline, hold: new Promise<void>((done) => { answer = done; }) });
    await laidOut(160);
    await press("Clear day");
    expect(screen.getByLabelText("Clearing").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(row(2, 1));
    expect(!!panel()).toBe(false);
    await go(answer);
    expect(inOpenDay(screen.getByText(/^Could not clear this day: /))).toBe(true);
    await laidOut(400);
    // Try again takes the answer away: the day comes back into sight with its row, which then says how it went.
    let again = () => {};
    Object.assign(mockServer, { fail: offline, hold: new Promise<void>((done) => { again = done; }) });
    const scroll = await placed(60, 160);
    await press("Try again");
    await laidOut(160);
    expect(scroll.mock.calls).toEqual([[{ y: 0, animated: true }]]);
    await go(again);
    Object.assign(mockServer, { fail: null, hold: null, change: () => ({ days: weeksOf(4).filter((d) => d.plan_id !== "plan-1-0"), filled_days: 11 }) });
    await press("Try again");
    expect([!!panel(), !!screen.queryByText(/^Could not clear/)]).toEqual([false, false]);
    expect(row(2, 1).props.accessibilityLabel).toBe("Week 2, Day 1: rest day, empty");
  });

  it.each([["under the foot", 900, 554], ["over the bar", 60, 36], ["in sight already", 300, null]])("every other failure stands right over the five buttons, under the days, and comes into sight once: %s", async (_where, at, to) => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    mockServer.fail = refused(500);
    await press("Duplicate");
    const is = said().findIndex((w) => /^Could not duplicate the program/.test(w));
    expect([is, said().slice(is + 1, is + 4)]).toEqual([said().indexOf("Partner intro") + 1, ["Try again", "Contact support", "Add to package"]]);
    expect(read(host(panel()))).toEqual(["Week 1, Day 1", "Open in workout builder", "Clear day"]);
    const box = () => fireEvent(screen.getByTestId("program-failure"), "layout", { nativeEvent: { layout: { x: 24, y: 0, width: 342, height: 130 } } });
    const scroll = await placed(0, 0, { at, high: 130 });
    await box();
    expect(scroll.mock.calls).toEqual(to === null ? [] : [[{ y: to, animated: true }]]);
    // Another week over it is longer or shorter and moves it: the page stays where the coach steps.
    const after = await placed(0, 0, { at: 1200, high: 130 });
    await press("Next week");
    await box();
    expect(after.mock.calls).toEqual([]);
  });
});

describe("the buttons at the end of the page", () => {
  const top0 = [{ y: 0, animated: true }];
  it.each([
    ["Archive", { archived_at: "2026-12-23T00:00:00Z" }, top0], ["Restore", { archived_at: null }, null],
  ])("%s, answered with %j: the page goes to its top when the answer stands there", async (label, change, to) => {
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
    if (label === "Restore") mockServer.program = program({ archived_at: "2026-12-01T00:00:00Z" });
    await openProgram();
    const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
    mockServer.change = () => change;
    await press(label);
    expect(scroll.mock.calls).toEqual(to === null ? [] : [to]);
    if (label === "Archive") expect(said()[6]).toBe("Archived. Restore it to edit, assign or add it to a package.");
    // The button and its neighbours are the answer here, where the coach pressed.
    if (label === "Restore") expect(said().slice(-5)).toEqual(["Add to package", "Edit details", "Duplicate", "History and clients", "Archive"]);
  });
});

describe("one week at a time (DECISION 7989170425)", () => {
  const rows = () => screen.getAllByLabelText(/^Week \d+, Day \d: /).map((n) => String(n.props.accessibilityLabel).split(":")[0]);
  const seven = (week: number) => [1, 2, 3, 4, 5, 6, 7].map((n) => `Week ${week}, Day ${n}`);

  it("opens on week 1 and steps by the arrows; off and dimmed at the two ends; a screen reader hears the new week", async () => {
    const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined).mockClear();
    mockServer.program = program({ weeks: 6 });
    await openProgram();
    expect([weekOn(), arrows(), rows()]).toEqual(["Week 1 of 6", [true, false], seven(1)]);
    await toWeek(3);
    expect([weekOn(), arrows(), rows()]).toEqual(["Week 3 of 6", [false, false], seven(3)]);
    expect(heard.mock.calls).toEqual([["Week 2 of 6"], ["Week 3 of 6"]]);
    // C_week: the week in the serif and "of 6" small, in the green, with the signs of the food week at the right.
    const head = host(screen.getAllByRole("header").find((n) => /^Week 3/.test(words(host(n)))));
    const small = inside(head).filter((n) => n.type === "Text")[1];
    expect([ground(head), flat(head).fontFamily, flat(head).fontSize, words(small), flat(small).fontSize, flat(small).color]).toEqual([GREEN, "CormorantGaramond_400Regular", 24, " of 6", 14, lightTokens.textOnMastheadMuted]);
    const dim = (label: string) => flat(screen.getByLabelText(label)).opacity;
    for (const [label, sign] of [["Previous week", "chevron-back"], ["Next week", "chevron-forward"]]) {
      expect(!!within(screen.getByLabelText(label)).getByTestId(`sign-${sign}`)).toBe(true);
      expect([screen.getByLabelText(label).props.accessibilityRole, flat(screen.getByLabelText(label)), dim(label)]).toEqual(["button", expect.objectContaining({ width: 44, height: 44 }), undefined]);
    }
    await toWeek(6);
    expect([weekOn(), arrows(), dim("Previous week"), dim("Next week")]).toEqual(["Week 6 of 6", [false, true], undefined, 0.4]);
    heard.mockClear();
    await fireEvent.press(screen.getByLabelText("Next week"));
    expect([weekOn(), heard.mock.calls]).toEqual(["Week 6 of 6", []]); // off: it does not even say another week
  });

  const marks = () => screen.queryByTestId("program-days", { includeHiddenElements: true });
  const LINE = lightTokens.data.frameOnDark;
  const LEAF = lightTokens.data.leaf;
  const rings = () => host(marks()).children.map((mark) => { const disc = flat(host(mark).children[0]); return [words(host(mark)), disc.borderWidth ?? 0, disc.borderColor]; });

  it("the strip: seven numbers, a ring for a workout, the bright ring for the open day; a press does what the row does; no reader hears it", async () => {
    await openProgram();
    const ring = (n: number, open = 0) => (n === open ? [`${n}`, 2, LEAF] : [1, 3, 5].includes(n) ? [`${n}`, 1, LINE] : [`${n}`, 0, undefined]);
    const all = (open?: number) => [1, 2, 3, 4, 5, 6, 7].map((n) => ring(n, open));
    expect(rings()).toEqual(all());
    expect([hidden(marks()), ground(marks()), host(marks()).children.map((m) => [flat(m).width, flat(m).height])]).toEqual([true, GREEN, Array(7).fill([44, 44])]);
    const mark = async (n: number) => { await fireEvent.press(host(marks()).children[n - 1] as never); };
    await mark(3);
    expect([rings(), under(row(1, 3)), read(host(panel()))[1]]).toEqual([all(3), true, "Open in workout builder"]);
    await mark(2);
    expect([rings(), under(row(1, 2)), read(host(panel()))[1]]).toEqual([all(2), true, "New workout"]);
    await mark(2);
    expect([rings(), !!panel()]).toEqual([all(), false]);
    await fireEvent.press(row(1, 1));
    expect(rings()).toEqual(all(1));
    mockServer.program = program({ weeks: 2, days: [day(0, 0), day(1, 1)] });
    await go(() => void client.invalidateQueries());
    await toWeek(2);
    expect(rings().map(([, wide]) => wide)).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });

  it.each([[844, 1, true], [844, 1.3, true], [844, 1.35, false], [700, 1, true], [699, 1, false], [667, 1, false]])("%i points high, text at %f: the strip is there: %s", async (height, text, there) => {
    phone(390, height, text);
    await openProgram();
    expect([!!marks(), weekOn(), rows()]).toEqual([there, "Week 1 of 4", seven(1)]);
  });

  it("more than eight weeks: a line of week numbers stands over \"Week 7 of 12\", each a button, the week on show selected and ringed", async () => {
    mockServer.program = program({ weeks: 8 });
    await openProgram();
    expect(!!screen.queryByTestId("program-weeks")).toBe(false);
    mockServer.program = program({ weeks: 12 });
    await go(() => void client.invalidateQueries());
    const numbers = Array.from({ length: 12 }, (_, i) => `Week ${i + 1}`);
    expect(read(host(top())).slice(3)).toEqual([...numbers, "Week 1 of 12", "Previous week", "Next week"]);
    await press("Week 7");
    expect([weekOn(), rows()]).toEqual(["Week 7 of 12", seven(7)]);
    const look = (label: string) => { const n = screen.getByLabelText(label); return [n.props.accessibilityState, words(host(n)), flat(n).borderColor, flat(n).width, flat(n).height]; };
    expect(look("Week 7")).toEqual([{ selected: true }, "7", LEAF, 44, 44]);
    expect(look("Week 6")).toEqual([{ selected: false }, "6", lightTokens.surface.forestBand, 44, 44]);
    await press("Next week");
    expect([look("Week 7")[0], look("Week 8")[0]]).toEqual([{ selected: false }, { selected: true }]);
  });

  it("a step closes the open day; the number of the week on show does nothing", async () => {
    mockServer.program = program({ weeks: 12 });
    await openProgram();
    await fireEvent.press(row(1, 3));
    await press("Week 1");
    expect(under(row(1, 3))).toBe(true);
    await press("Next week");
    expect([weekOn(), !!panel()]).toEqual(["Week 2 of 12", false]);
    await fireEvent.press(row(2, 3));
    await press("Week 1");
    expect([weekOn(), !!panel()]).toEqual(["Week 1 of 12", false]);
  });

  it("the week and the open day stay after the builder, Edit details, a saved workout, Copy another day, another tab and a read that failed", async () => {
    mockServer.saved = [{ id: "s1", name: "Legs at home", type: "strength", exercise_count: 5, duration_estimate_minutes: 40 }];
    mockServer.change = ({ url }) => {
      const [, w, d] = /days\/(\d+)\/(\d+)/.exec(url) ?? [];
      return { days: [...(mockServer.program.days as Row[]), day(Number(w), Number(d), { name: `Filled ${Number(d) + 1}` })] };
    };
    await openProgram();
    await toWeek(3);
    const page = host(screen.getByTestId("program-page"));
    const stays = (open: string) => expect([weekOn(), rows(), read(host(panel()))[0], same(screen.getByTestId("program-page"), page)]).toEqual(["Week 3 of 4", seven(3), open, true]);
    await fireEvent.press(row(3, 1));
    await press("Open in workout builder");
    await go(() => nav.goBack());
    stays("Week 3, Day 1");
    await press("Edit details");
    await go(() => nav.goBack());
    stays("Week 3, Day 1");
    await fireEvent.press(row(3, 2));
    await press("Use a saved workout");
    await press(/^Legs at home/);
    expect(nav.getCurrentRoute()?.name).toBe("ProgramEditor");
    stays("Week 3, Day 2");
    expect(row(3, 2).props.accessibilityLabel).toBe("Week 3, Day 2: Filled 2, 6 exercises");
    await fireEvent.press(row(3, 4));
    await press("Copy another day");
    await press(/^Week 1, Day 1: /);
    expect(nav.getCurrentRoute()?.name).toBe("ProgramEditor");
    stays("Week 3, Day 4");
    expect(row(3, 4).props.accessibilityLabel).toBe("Week 3, Day 4: Filled 4, 6 exercises");
    await go(() => nav.navigate("Clients"));
    await go(() => nav.navigate("Programs"));
    stays("Week 3, Day 4");
    mockServer.fail = offline;
    await go(() => void client.invalidateQueries());
    expect(!!screen.queryByTestId("program-page")).toBe(false);
    mockServer.fail = null;
    await press("Try again");
    expect([weekOn(), read(host(panel()))[0]]).toEqual(["Week 3 of 4", "Week 3, Day 4"]);
    // The same program opened anew starts on week 1.
    await go(() => nav.dispatch(StackActions.popToTop()));
    await go(() => nav.dispatch(StackActions.push("ProgramEditor", { programId: "p1" })));
    expect([weekOn(), !!panel()]).toEqual(["Week 1 of 4", false]);
  });

  /** Presses `order` in the open day, steps on to week 2 and opens its day 2 there; the answer comes when it is called. */
  const stepWhile = async (order: string) => {
    let answer = () => {};
    mockServer.hold = new Promise<void>((done) => { answer = done; });
    await press(order);
    await toWeek(2);
    await fireEvent.press(row(2, 2));
    return () => { mockServer.hold = null; return go(answer); };
  };
  const there = () => [weekOn(), read(host(panel())), nav.getCurrentRoute()?.name];
  const WEEK2 = ["Week 2 of 4", ["Week 2, Day 2", "New workout", "Use a saved workout", "Copy another day"], "ProgramEditor"];

  it("Adding that fails late says nothing in another week and moves nothing; the day is open with its answer when the coach is back", async () => {
    await openProgram();
    await fireEvent.press(row(1, 2));
    const answer = await stepWhile("New workout");
    // The day of the other week is not the one that is being filled.
    expect([there(), screen.getByLabelText("New workout").props.accessibilityState.disabled]).toEqual([WEEK2, true]);
    await press("Previous week");
    expect(read(host(panel())).slice(0, 2)).toEqual(["Week 1, Day 2", "Adding"]);
    await press("Next week");
    await fireEvent.press(row(2, 2));
    mockServer.fail = offline;
    await answer();
    expect(there()).toEqual(WEEK2);
    await press("Previous week");
    expect(under(row(1, 2))).toBe(true);
    expect(inOpenDay(screen.getByText(/^Could not add a workout to this day: /))).toBe(true);
    // Once it was there, a step closes the day like any other: who goes through the weeks is not taken down to it each time.
    await press("Next week");
    await press("Previous week");
    expect(!!panel()).toBe(false);
    await fireEvent.press(row(1, 2));
    expect(inOpenDay(screen.getByText(/^Could not add a workout to this day: /))).toBe(true);
  });

  it("a late failure that nobody saw yet is still there after an order in another week", async () => {
    await openProgram();
    await fireEvent.press(row(1, 2));
    const answer = await stepWhile("New workout");
    mockServer.fail = offline;
    await answer();
    Object.assign(mockServer, { fail: null, change: () => ({ days: [...weeksOf(4), day(1, 1)] }) });
    await press("New workout");
    expect(screen.getByText('Builder {"planId":"plan-1-1"}')).toBeTruthy();
    await go(() => nav.goBack());
    expect(weekOn()).toBe("Week 2 of 4");
    await press("Previous week");
    expect(inOpenDay(screen.getByText(/^Could not add a workout to this day: /))).toBe(true);
    await fireEvent.press(row(1, 4));
    await press("New workout");
    expect(screen.queryByText(/^Could not add/)).toBeNull(); // seen by now: the next order takes it away, as before
  });

  it("one order at a time: Try again under a late failure waits while the order of another week runs", async () => {
    await openProgram();
    await fireEvent.press(row(1, 2));
    const answer = await stepWhile("New workout");
    mockServer.fail = offline;
    await answer();
    mockServer.fail = null;
    let done = () => {};
    mockServer.hold = new Promise<void>((go2) => { done = go2; });
    await press("New workout");
    await press("Previous week");
    expect(inOpenDay(screen.getByText(/^Could not add a workout to this day: /))).toBe(true);
    expect(screen.queryByText("Try again")).toBeNull();
    mockServer.hold = null;
    await go(done);
    expect([weekOn(), inOpenDay(screen.getByText("Try again"))]).toEqual(["Week 1 of 4", true]);
  });

  it("Adding that is done late leaves the coach where the coach is; back in its week in time, the builder opens as before", async () => {
    await openProgram();
    await fireEvent.press(row(1, 2));
    const done = await stepWhile("New workout");
    mockServer.change = () => ({ days: [...weeksOf(4), day(0, 1, { name: "Week 1 Day 2" })], filled_days: 13 });
    await done();
    expect(there()).toEqual(WEEK2);
    await press("Previous week");
    expect([row(1, 2).props.accessibilityLabel, !!panel()]).toEqual(["Week 1, Day 2: Week 1 Day 2, 6 exercises", false]);
    await fireEvent.press(row(1, 4));
    const again = await stepWhile("New workout");
    await press("Previous week");
    mockServer.change = () => ({ days: [...(mockServer.program.days as Row[]), day(0, 3)] });
    await again();
    expect(screen.getByText('Builder {"planId":"plan-0-3"}')).toBeTruthy();
    await go(() => nav.goBack());
    expect(weekOn()).toBe("Week 1 of 4");
  });

  it("Clearing that is done late closes no day of another week", async () => {
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
    await openProgram();
    await fireEvent.press(row(1, 1));
    const done = await stepWhile("Clear day");
    await fireEvent.press(row(2, 1));
    expect([read(host(panel())), screen.getByLabelText("Clear day").props.accessibilityState.disabled]).toEqual([["Week 2, Day 1", "Open in workout builder", "Clear day"], true]);
    await fireEvent.press(row(2, 2));
    mockServer.change = () => ({ days: weeksOf(4).slice(1), filled_days: 11 });
    await done();
    expect(there()).toEqual(WEEK2);
    await press("Previous week");
    expect([row(1, 1).props.accessibilityLabel, !!panel()]).toEqual(["Week 1, Day 1: rest day, empty", false]);
  });

  describe("ROMAN-WEEK: a whole week with Roman on the page", () => {
    const change = (id: string, name: string, reps: number) => ({
      change_id: id, kind: "changed" as const, op: {}, exercise: { id: `seed:${id}`, name, thumbnail_url: null }, reason: "One more rep in each set.", warnings: [],
      before: { exercise_external_id: `seed:${id}`, sets: 3, reps_or_duration_seconds: reps }, after: { exercise_external_id: `seed:${id}`, sets: 3, reps_or_duration_seconds: reps + 1 },
    });
    const answer = (plan: string, n: number): AiBuilderProposal => ({
      draft_id: `draft-${plan}`, summary: "One more rep.", dropped: [], context_used: [], screening_flag: false,
      changes: [change("c0", "Back Squat", 8), change("c1", "Bench Press", 10), change("c2", "Row", 9), change("c3", "Plank", 30)].slice(0, n),
    });
    let propose: jest.SpyInstance, apply: jest.SpyInstance, discard: jest.SpyInstance;
    /** Each day's answer, in the order they are asked; `null` comes only when the test says so. */
    const late: ((a: AiBuilderProposal) => void)[] = [];
    const answers = (...counts: (number | Error | null)[]) => counts.forEach((c, i) => propose.mockImplementationOnce(
      (ask: { plan_id: string }) => (c instanceof Error ? Promise.reject(c) : c === null ? new Promise((done) => { late[i] = done; }) : Promise.resolve(answer(ask.plan_id, c))),
    ));
    beforeEach(() => {
      propose = jest.spyOn(aiBuilderApi, "propose").mockRejectedValue(new Error("not asked for"));
      apply = jest.spyOn(aiBuilderApi, "apply").mockResolvedValue({ status: "approved", materialised_ref: null });
      discard = jest.spyOn(aiBuilderApi, "discard").mockResolvedValue({ status: "rejected", materialised_ref: null });
    });
    const roman = () => screen.queryByTestId("roman-words")?.props.children ?? null;
    const noSafe = Object.assign(new Error("422"), { isAxiosError: true, response: { status: 422, data: {} } });
    const ask = async (week = 5) => {
      mockServer.program = program({ weeks: 6 });
      await openProgram();
      await toWeek(week);
      await press("Ask Roman");
    };

    it("the choices stand in the strip under the green head, in place of a system box; Cancel and another week take them away", async () => {
      const box = jest.spyOn(Alert, "alert");
      mockServer.program = program({ weeks: 6 });
      await openProgram();
      await toWeek(5);
      const button = screen.getByLabelText("Ask Roman");
      expect(button.props.accessibilityHint).toBe("Progress week 5 or make it a deload week");
      // C_week: a small button with a forest edge on the page's ground.
      expect(flat(button)).toMatchObject({ minHeight: 44, borderWidth: 1, borderColor: lightTokens.accent, backgroundColor: "transparent" });
      expect(within(button).getByTestId("roman-face", { includeHiddenElements: true })).toBeTruthy();
      await press("Ask Roman");
      expect([roman(), !!screen.getByLabelText("One step up"), !!screen.getByLabelText("Deload week"), !!screen.getByLabelText("Copy week 5"), !!screen.getByLabelText("Assign to clients")]).toEqual(["What does week 5 need?", true, true, true, true]);
      await press("Cancel");
      expect(screen.queryByTestId("roman-week-strip")).toBeNull();
      await press("Ask Roman");
      await press("Next week");
      await press("Previous week");
      expect([screen.queryByTestId("roman-week-strip"), box.mock.calls.length, propose.mock.calls.length]).toEqual([null, 0, 0]);
    });

    it("C9: a day stands in its row before the next has answered, and the page's own buttons are away", async () => {
      answers(4, 3, null);
      await ask();
      await press("One step up");
      expect(roman()).toBe("One step up for the week. Two of three days are in.");
      const DAYS = (third: string) => [
        "Week 5, Day 1: Full body A, 4 changes, one step up", "Week 5, Day 2: rest day, empty", "Week 5, Day 3: Upper body, 3 changes, one step up", "Week 5, Day 4: rest day, empty",
        `Week 5, Day 5: Conditioning, ${third}`, "Week 5, Day 6: rest day, empty", "Week 5, Day 7: rest day, empty",
      ];
      const rowsNow = () => [1, 2, 3, 4, 5, 6, 7].map((d) => row(5, d).props.accessibilityLabel);
      expect(rowsNow()).toEqual(DAYS("Roman is on this day"));
      expect([1, 2, 5].map((d) => row(5, d).props.accessibilityState.disabled ?? false)).toEqual([false, true, true]);
      expect(["Copy week 5", "Ask Roman", "Assign to clients", "Edit details", "Archive"].map((label) => screen.queryByLabelText(label))).toEqual([null, null, null, null, null]);
      expect([apply.mock.calls.length, mockServer.asks.filter((a) => a.method !== "get")]).toEqual([0, []]);
      await act(async () => late[2](answer("plan-4-4", 1)));
      await settle();
      expect([roman(), rowsNow()]).toEqual(["Here are 8 changes. Take out what you do not want.", DAYS("1 change, one step up")]);
      expect(screen.getByText("There is no Undo for a whole week.")).toBeTruthy();
    });

    it("a tap on a day opens its changes with crosses; what is taken out is not sent, and the last line counts what went in", async () => {
      answers(4, 3, 1);
      await ask();
      await press("One step up");
      await fireEvent.press(row(5, 3));
      const day3 = within(screen.getByTestId("week-ai-day-2"));
      expect([!!day3.getByText("Back Squat"), !!day3.getByText(/was 3 × 8/), screen.queryByLabelText("Open in workout builder"), screen.queryByTestId("week-ai-day-0")]).toEqual([true, true, null, null]);
      await fireEvent.press(day3.getByTestId("ai-keep-c1"));
      expect([row(5, 3).props.accessibilityLabel, roman()]).toEqual(["Week 5, Day 3: Upper body, 2 changes, one step up", "That change is out. Seven are left."]);
      expect([apply.mock.calls.length, discard.mock.calls.length]).toEqual([0, 0]);
      await press("Apply 7 changes");
      expect(apply.mock.calls).toEqual([["draft-plan-4-0", ["c0", "c1", "c2", "c3"]], ["draft-plan-4-2", ["c0", "c2"]], ["draft-plan-4-4", ["c0"]]]);
      const APPLIED = "Applied 7 changes across 3 days in week 5.";
      expect([roman(), row(5, 3).props.accessibilityLabel, !!screen.getByLabelText("Assign to clients"), !!screen.getByText("There is no Undo for a whole week.")]).toEqual([APPLIED, "Week 5, Day 3: Upper body, 6 exercises", true, true]);
      expect(screen.queryByText(/coach-approved/)).toBeNull();
      // It stands over its own week, and is there when the coach comes back to it.
      await press("Next week");
      expect([weekOn(), roman()]).toEqual(["Week 6 of 6", null]);
      await press("Previous week");
      expect(roman()).toBe(APPLIED);
    });

    // The page shows 500: a strip of more than 300 would leave no room for the week.
    const strip = async (high: number) => fireEvent(host(screen.getByTestId("roman-week-strip").parent as never) as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: high } } });
    const stays = () => screen.getByTestId("program-page").props.stickyHeaderIndices;

    it("the choices come into sight each time they open, and the strip stays at the top of the page while a draft waits", async () => {
      answers(1, 1, 1);
      await ask();
      const scroll = await placed(500, 200);
      await strip(200);
      expect([scroll.mock.calls, stays()]).toEqual([[[{ y: 224, animated: true }]], undefined]);
      await press("Cancel");
      await press("Ask Roman");
      await strip(200);
      expect(scroll).toHaveBeenCalledTimes(2);
      await press("One step up");
      await strip(165);
      expect([scroll.mock.calls.length, stays()]).toEqual([2, [1]]);
      await press("Apply 3 changes");
      await strip(119);
      // The last line stands under the head: to the top, and with large letters as far down as it needs.
      expect([scroll.mock.calls.slice(2), stays()]).toEqual([[[{ y: 0, animated: true }], [{ y: 224, animated: true }]], undefined]);
    });

    it("with large letters a strip that would fill the page scrolls with it, and Roman's words come into sight when they change", async () => {
      answers(1, 1, 1);
      await ask();
      const scroll = await placed(60, 400);
      await strip(400);
      await press("One step up");
      scroll.mockClear();
      await strip(400);
      expect([scroll.mock.calls, stays()]).toEqual([[[{ y: 60, animated: true }]], undefined]);
      // A change taken out far down the page leaves the coach there.
      await fireEvent.press(row(5, 1));
      await fireEvent.press(screen.getByTestId("ai-keep-c0"));
      await strip(360);
      expect(scroll).toHaveBeenCalledTimes(1);
    });

    it("one day that failed leaves the others: its row says why, and it does not open", async () => {
      answers(2, noSafe, 1);
      await ask();
      await press("Deload week");
      expect(row(5, 3).props).toMatchObject({ accessibilityLabel: "Week 5, Day 3: Upper body, No safe change found for this day.", accessibilityState: { disabled: true } });
      expect([row(5, 1).props.accessibilityLabel, !!screen.getByLabelText("Apply 3 changes")]).toEqual(["Week 5, Day 1: Full body A, 2 changes, fewer sets", true]);
    });

    it("Back and another week ask first; Leave turns every draft down, and nothing was applied", async () => {
      const box = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
      const choose = async (i: number) => { await act(async () => box.mock.calls.at(-1)?.[2]?.[i]?.onPress?.()); await settle(); };
      answers(1, 1, 1);
      await ask();
      await press("One step up");
      await press("Next week");
      expect([box.mock.calls[0][0], weekOn()]).toEqual(["Leave without Roman's draft?", "Week 5 of 6"]);
      await choose(0);
      expect(!!screen.getByLabelText("Apply 3 changes")).toBe(true);
      await go(() => nav.goBack());
      expect([box.mock.calls.length, nav.getCurrentRoute()?.name]).toEqual([2, "ProgramEditor"]);
      await choose(1);
      expect([nav.getCurrentRoute()?.name, discard.mock.calls.map(([id]) => id), apply.mock.calls.length]).toEqual(["ProgramsLibrary", ["draft-plan-4-0", "draft-plan-4-2", "draft-plan-4-4"], 0]);
    });

    it("no answer to one day's Apply, and no signal for the page's own read: the page, the draft and the choices stay, and a second tap settles it", async () => {
      answers(2, 1, 1);
      await ask();
      await press("One step up");
      const lost = Object.assign(new Error("Network Error"), { isAxiosError: true });
      apply.mockResolvedValueOnce({ status: "approved", materialised_ref: null }).mockRejectedValueOnce(lost);
      mockServer.fail = offline;
      await press("Apply 4 changes");
      expect(screen.getByTestId("week-ai-error")).toHaveTextContent("Applied 3 changes. The answer did not arrive. Tap Apply again. Nothing is applied twice.");
      expect([row(5, 1), row(5, 3)].map((r) => r.props.accessibilityLabel)).toEqual(["Week 5, Day 1: Full body A, 6 exercises", "Week 5, Day 3: Upper body, 1 change, one step up"]);
      mockServer.fail = null;
      await press("Apply 1 change");
      expect([apply.mock.calls.length, roman()]).toEqual([4, "Applied 4 changes across 3 days in week 5."]);
    });
  });

  it("a program made shorter elsewhere while a later week is open goes to its last week, and stays there when it is long again", async () => {
    await openProgram();
    await toWeek(4);
    await fireEvent.press(row(4, 1));
    const read4 = async (weeks: number) => { mockServer.program = program({ weeks }); await go(() => nav.navigate("Clients")); await go(() => nav.navigate("Programs")); };
    await read4(2);
    expect([weekOn(), rows(), !!panel(), arrows()]).toEqual(["Week 2 of 2", seven(2), false, [false, true]]);
    await read4(4);
    expect([weekOn(), arrows()]).toEqual(["Week 2 of 4", [false, false]]);
  });
});

describe("New program and Edit program", () => {
  const field = (label: string) => screen.getByLabelText(label);
  const type = (label: string, to: string) => fireEvent.changeText(field(label), to);
  const inTop = () => inside(host(top())).filter((n) => n.type === "Text").map(words);

  it("the green repeats the name and the length as they are typed, past a screen reader; a wrong number leaves it empty", async () => {
    await open("ProgramForm");
    expect(inTop()).toEqual(["4", "4 weeks x 3 days"]);
    expect(hidden(top())).toBe(true);
    await type("Program name", "Return to lifting");
    await type("Number of weeks, 1 to 52", "1");
    expect(inTop()).toEqual(["1", "Return to lifting", "1 week x 3 days"]);
    await type("Number of weeks, 1 to 52", "99");
    expect(inTop()).toEqual(["", "Return to lifting"]);
    expect(read(host(field("Number of weeks, 1 to 52").parent?.parent))).toEqual(["Weeks", "Weeks must be a whole number from 1 to 52."]);
    expect(screen.getByLabelText("Create program").props).toMatchObject({ accessibilityHint: "Fix the highlighted fields first", accessibilityState: { disabled: true } });
  });

  it("the labels and the help keep their words and their order, new and edit alike", async () => {
    mockServer.program = program({ description: "Four days, simple lifts." });
    const page = () => read(host(screen.getByTestId("program-form")));
    await open("ProgramForm");
    const all = ["Name", "Goal tag (optional)", "Intro", "Fat loss", "Strength", "Hypertrophy", "Mobility", "Conditioning", "Weeks", "Days a week",
      "Every week has 7 days. Put workouts on the days clients should train. Day 1 is the start date you choose when you give this program to a client.", "Description (optional)"];
    expect(page()).toEqual(all);
    expect(!!scroller(field("Create program"))).toBe(false);
    await go(() => nav.dispatch(StackActions.push("ProgramForm", { programId: "p1" })));
    expect(page()).toEqual(all);
    expect(["Program name", "Goal tag", "Number of weeks, 1 to 52", "Training days per week, 1 to 7", "Program description"].map((label) => field(label).props.value)).toEqual(["Strength foundations", "Strength", "4", "3", "Four days, simple lifts."]);
    expect(!!scroller(field("Save details"))).toBe(false);
  });

  it("Create closes the keyboard; a refusal stands over the button in the foot and nothing typed is lost; an unknown end says so there too", async () => {
    const down = jest.spyOn(Keyboard, "dismiss");
    await open("ProgramForm");
    await type("Program name", "Return to lifting");
    mockServer.fail = refused(400, { message: "name is taken" });
    await press("Create program");
    expect(down).toHaveBeenCalledTimes(1);
    const foot = () => read(host(above(field("Create program")).find((n) => flat(n).paddingBottom === 24)));
    expect(foot()).toEqual([expect.stringMatching(/^Could not create the program: name is taken\./), "Try again", "Contact support", "Create program"]);
    expect(field("Program name").props).toMatchObject({ value: "Return to lifting", editable: true });
    mockServer.fail = offline;
    await press("Create program");
    expect(foot()).toEqual([
      expect.stringMatching(/^Could not create the program: the app could not reach the server\./), "Try again", "Contact support",
      "The app could not confirm whether this saved, so your entries are kept exactly as sent. Retry to check; it cannot make a second copy.", "Create program",
    ]);
    expect(field("Program name").props).toMatchObject({ value: "Return to lifting", editable: false });
    mockServer.fail = null;
    await press("Create program");
    expect(nav.getCurrentRoute()?.name).toBe("ProgramEditor");
    expect(mockServer.asks.filter((a) => a.method === "post").map((a) => a.body?.name)).toEqual(Array(3).fill("Return to lifting"));
  });

  it("the choices after a change on another device stand right under the green, and the page goes there when they come", async () => {
    const to = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
    await open("ProgramForm", { programId: "p1" });
    await type("Program name", "My name");
    expect(to).not.toHaveBeenCalled();
    mockServer.change = () => { mockServer.program = { ...mockServer.program, name: "Their name", version: 4 }; throw refused(409, { code: "program_version_conflict" }); };
    await press("Save details");
    const said = read(host(screen.getByTestId("program-form")));
    expect(said.slice(0, 4)).toEqual(['Name also changed on another device to "Their name". Choose which to keep before saving.', "Keep mine", "Use latest", "Name"]);
    expect(to).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }));
    expect(field("Save details").props.accessibilityHint).toBe("Choose which change to keep first");
    await press("Keep mine");
    expect(field("Program name").props.value).toBe("My name");
  });
});

describe("on a phone: where React Native's own layout engine puts the parts", () => {
  /** The page's room: under the bar and over the tab bar, on the three phones the look is held to. */
  const PHONES = { ios390: [390, 844, 91, 94, 508], ios375: [375, 667, 64, 60, 407], android360: [360, 640, 80, 108, 344] } as const;
  type Phone = keyof typeof PHONES;
  /** The page in front, all of it, under the bar. */
  const page = () => {
    const root = above(screen.getByTestId("status-bar-band")).at(-1) as Host;
    const front = inside(root).find((n) => n.props.screenId === nav.getCurrentRoute()?.key) as Host;
    return inside(front).find((n) => n.type === "RNSScreenContentWrapper")?.children[0] as Host;
  };
  /** phoneScreen.ts has no letters of the italic: the upright serif of the same size stands in, which is a little wider. */
  const upright = (part: Part): Part => ({
    ...part, props: { ...part.props, style: { ...flat(part), ...(/_Italic$/.test(String(flat(part).fontFamily)) ? { fontFamily: "CormorantGaramond_400Regular" } : null) } },
    children: part.children?.map((c) => (typeof c === "string" ? c : upright(c))) ?? null,
  });
  const on = (name: Phone, text = 1) => { const [w, h] = PHONES[name]; phone(w, h, text); Platform.OS = name === "android360" ? "android" : "ios"; };
  /** The page in front, laid out; frames in points from the top of the glass. */
  const lay = (name: Phone, text = 1) => {
    const [width, height, from, tabs] = PHONES[name];
    const all = onPhone([upright(page().toJSON())], { width, height: height - tabs - from, fontScale: text });
    const at = (is: (p: Part) => boolean): Placed & { bottom: number } => {
      const found = all.find(({ part }) => is(part));
      if (!found) throw new Error("not on the page");
      return { ...found, y: found.y + from, bottom: found.y + found.height + from };
    };
    return { all, at, label: (is: string) => at((p) => p.props.accessibilityLabel === is), id: (is: string) => at((p) => p.props.testID === is), end: height - tabs };
  };
  const wordsIn = (part: Part): Part[] => (part.type === "Text" ? [part] : (part.children ?? []).flatMap((c) => (typeof c === "string" ? [] : wordsIn(c))));
  const CONDITIONING = 5.31; // the word's width in the serif, for a size of 1
  const SIZES = (Object.keys(PHONES) as Phone[]).flatMap((name) => [1, 1.3, 2].map((text) => [name, text] as const));

  it.each(SIZES)("%s, text at %f: Assign to clients and Create program end over the tab bar, with a long page and a long answer", async (name, text) => {
    on(name, text);
    mockServer.program = program({ weeks: 12, name: NAME60, description: `${NAME60}. ${NAME60}.` });
    await openProgram();
    const editor = lay(name, text);
    expect([editor.label("Assign to clients").bottom, editor.label("Assign to clients").height]).toEqual([editor.end - 24, 54]);
    mockServer.fail = offline;
    await go(() => nav.dispatch(StackActions.push("ProgramForm")));
    await fireEvent.changeText(screen.getByLabelText("Program name"), NAME60);
    const room = editor.end - PHONES[name][2];
    await fireEvent(page() as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: room } } });
    mockServer.fail = refused(400, { message: "a program with this name is already in your library" });
    await press("Create program");
    const one = lay(name, text);
    expect(one.label("Create program").bottom).toBeCloseTo(one.end - 24, 1);
    expect(one.id("program-form").height).toBeGreaterThanOrEqual(60); // the name can still be changed
    if (text < 2) expect(one.label("Try again").bottom).toBeLessThanOrEqual(one.id("program-form-answer").bottom + 0.5);
    mockServer.fail = offline;
    await press("Create program");
    const form = lay(name, text);
    expect(form.label("Create program").bottom).toBeCloseTo(form.end - 24, 1);
    const answer = form.id("program-form-answer");
    expect(answer.y).toBeGreaterThanOrEqual(PHONES[name][2]);
    // Up to 130 percent both sentences are whole over the button without a scroll; larger, the answer scrolls in itself.
    if (text < 2) expect(form.at((p) => /^The app could not confirm/.test(String(p.children?.[0]))).bottom).toBeLessThanOrEqual(answer.bottom + 0.5);
  });

  /**
   * What a coach sees of the days without a scroll: how many rows are whole between the bar and the foot, and whether the
   * next one has begun. At normal text the numbers of the decision; at 130 percent the page with all weeks in one column
   * (99cb6e51) had none in every one of these cases.
   */
  it.each([
    ["ios390", 1, 4, 4, true], ["ios390", 1, 6, 4, true], ["ios390", 1, 12, 4, true], ["ios375", 1, 4, 2, false], ["ios375", 1, 6, 2, false], ["ios375", 1, 12, 2, false],
    ["android360", 1, 4, 2, false], ["android360", 1, 6, 2, false], ["android360", 1, 12, 1, false],
    ["ios390", 1.3, 4, 1, false], ["ios390", 1.3, 12, 1, false], ["ios375", 1.3, 4, 1, false], ["ios375", 1.3, 12, 1, false], ["android360", 1.3, 4, 0, false], ["android360", 1.3, 12, 0, false],
  ] as const)("first sight on %s, text at %f, %i weeks: %i whole days or more", async (name, text, weeks, least, more) => {
    on(name, text);
    mockServer.program = program({ weeks, description: "Four days, simple lifts, small jumps each week." });
    await openProgram();
    const one = lay(name, text);
    const end = one.id("program-page").bottom;
    const days = one.all.filter(({ part }) => /^Week \d+, Day \d: /.test(String(part.props.accessibilityLabel))).map(({ y, height }) => [y, y + height].map((v) => v + PHONES[name][2]));
    const whole = days.filter(([, bottom]) => bottom <= end + 0.01).length;
    expect(whole).toBeGreaterThanOrEqual(least);
    if (more && whole === least) expect(end - days[whole][0]).toBeGreaterThanOrEqual(8); // the next one has begun
  });

  it.each(["ios390", "ios375", "android360"] as const)("%s: the number of the week on show is whole in sight, for 12 and for 52 weeks, also when the page is drawn anew", async (name) => {
    on(name);
    const [width] = PHONES[name];
    for (const weeks of [12, 52]) {
      const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
      mockServer.program = program({ weeks });
      if (weeks === 12) await openProgram();
      else await go(() => void client.invalidateQueries());
      const one = lay(name);
      const spots = Array.from({ length: weeks }, (_, i) => one.label(`Week ${i + 1}`).x);
      const line = one.id("program-weeks");
      const word = one.at((p) => p.type === "Text" && p.children?.[0] === "Weeks");
      expect([line.x, line.width]).toEqual([word.x + word.width + 8, width - line.x]); // after its word, to the edge of the phone
      let x = 0;
      const seen = (week: number) => {
        for (const [to] of scroll.mock.calls as unknown as [{ x?: number }][]) if (to.x !== undefined) x = to.x;
        scroll.mockClear();
        expect([week, spots[week - 1] - x >= line.x, spots[week - 1] + 44 - x <= width]).toEqual([week, true, true]);
      };
      seen(weeks === 12 ? 1 : 12);
      await fireEvent.press(screen.getByLabelText("Week 1"));
      for (const week of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) { await fireEvent.press(screen.getByLabelText("Next week")); seen(week); }
      await fireEvent.press(screen.getByLabelText(`Week ${weeks}`));
      seen(weeks);
      const content = one.at((p) => !!p.children?.some((c) => typeof c !== "string" && c.props.accessibilityLabel === "Week 1"));
      expect(x).toBeLessThanOrEqual(content.x + content.width - width + 0.5); // no further than the end of the line
      if (weeks === 12) continue;
      mockServer.fail = offline;
      await go(() => void client.invalidateQueries());
      mockServer.fail = null;
      await press("Try again");
      expect(weekOn()).toBe("Week 52 of 52");
      // A new line stands at its start until the phone has laid it out, whatever was asked of it before.
      scroll.mockClear();
      x = 0;
      await fireEvent(screen.getByTestId("program-weeks"), "contentSizeChange", 2642, 44);
      seen(52);
    }
  });

  it.each([[320, 1], [320, 1.3], [320, 2], [360, 1.3], [390, 1], [390, 2]])("%i wide, text at %f: the week, its arrows and its marks have their room in the green", async (width, text) => {
    phone(width, 844, text);
    mockServer.program = program({ weeks: 52 });
    await openProgram();
    await press("Week 52");
    const all = onPhone([upright(page().toJSON())], { width, height: 659, fontScale: text });
    const [green] = all.filter(({ part }) => part.props.testID === "program-top");
    const by = (is: (p: Part) => boolean) => all.filter(({ part }) => is(part));
    const [back, next] = ["Previous week", "Next week"].map((label) => by((p) => p.props.accessibilityLabel === label)[0]);
    expect([back, next].map((a) => [a.width, a.height])).toEqual([[44, 44], [44, 44]]);
    expect([back.x + 44 <= next.x, next.x + 44 <= width - 24]).toEqual([true, true]);
    const [head] = by((p) => p.props.accessibilityRole === "header" && /^Week 52/.test(String(p.children?.map((c) => (typeof c === "string" ? c : "")).join(""))));
    const grown = Math.min(text, Number(head.part.props.maxFontSizeMultiplier ?? text));
    expect([head.x, head.x + head.width <= back.x, head.width >= 2.25 * 24 * grown]).toEqual([24, true, true]); // "Week" never breaks
    const marks = by((p) => p.props.testID === "program-days").length ? all.slice(all.findIndex(({ part }) => part.props.testID === "program-days")).filter(({ part, width: w, height }) => part.type === "View" && w === 44 && height === 44).slice(0, 7) : [];
    expect(marks).toHaveLength(text > 1.3 ? 0 : 7);
    for (const [i, mark] of marks.entries()) expect([mark.x >= 0, mark.x + 44 <= width, i === 0 || marks[i - 1].x + 44 <= mark.x + 0.5]).toEqual([true, true, true]);
    for (const { y, height } of [back, next, ...marks]) expect(y + height).toBeLessThanOrEqual(green.y + green.height);
  });

  it("Copy week says its number only to a screen reader, and stays beside Ask Roman from week 1 to 24", async () => {
    mockServer.program = program({ weeks: 24 });
    phone(390, 844);
    await openProgram();
    for (const week of [1, 9, 10, 24]) {
      await toWeek(week);
      const copy = screen.getByLabelText(`Copy week ${week}`);
      expect(wordsIn(host(copy) as unknown as Part).map((one) => one.children)).toEqual([["Copy week"]]);
      for (const [width, text] of [[320, 1.15], [360, 1.3], [393, 1.3], [412, 1.3]] as const) {
        await act(async () => phone(width, 844, text));
        const all = onPhone([upright(page().toJSON())], { width, height: 659, fontScale: text });
        const [one, two] = [`Copy week ${week}`, "Ask Roman"].map((label) => all.find(({ part }) => part.props.accessibilityLabel === label) as Placed);
        expect([week, width, text, two.y - one.y, one.height, two.height, two.x + two.width <= width - 24 + 0.5]).toEqual([week, width, text, 0, 44, 44, true]);
      }
      await act(async () => phone(390, 844));
    }
  });

  it.each([[320, 1.3], [320, 1.9], [320, 2], [360, 2], [390, 2]])("%i wide, text at %f: every button of the page and of an open day is inside its place with its whole label", async (width, text) => {
    phone(width, 844, text);
    await openProgram();
    for (const n of [1, 2]) {
      await fireEvent.press(row(1, n));
      const tree = upright(page().toJSON());
      const whole = (part: Part): Part => ({ ...part, props: { ...part.props, numberOfLines: undefined }, children: part.children?.map((c) => (typeof c === "string" ? c : whole(c))) ?? null });
      const [drawn, free] = [tree, whole(tree)].map((t) => onPhone([t], { width, height: 659, fontScale: text }));
      const buttons = drawn.filter(({ part }) => part.props.accessibilityRole === "button" && !/^Week/.test(String(part.props.accessibilityLabel)));
      expect(buttons.length).toBeGreaterThanOrEqual(9);
      for (const { part, x, width: wide } of buttons) {
        const label = part.props.accessibilityLabel;
        expect([label, x + wide <= width - 24 + 0.5]).toEqual([label, true]);
        for (const written of wordsIn(part)) {
          const i = drawn.findIndex((one) => one.part === written);
          expect([label, drawn[i].height, drawn[i].x + drawn[i].width <= x + wide - 14 + 0.5]).toEqual([label, free[i].height, true]);
        }
      }
    }
  });

  it.each([[320, 1], [320, 1.3], [320, 2], [360, 1], [360, 1.3], [360, 2], [390, 1], [390, 1.3], [390, 2]])("%i wide, text at %f: a word of a name never breaks, in the green and in a row, and every row is 44 or higher", async (width, text) => {
    phone(width, 844, text);
    const NAME = "Strength foundations and conditioning";
    mockServer.program = program({ weeks: 1, name: NAME, days: [day(0, 0, { name: NAME })] });
    await openProgram();
    const all = onPhone([upright(page().toJSON())], { width, height: 659, fontScale: text });
    expect(all.filter(({ part }) => /^sign-(chevron-down|chevron-up|add)$/.test(String(part.props.testID)))).toHaveLength(7); // a sign in every row, wherever it stands
    const names = all.filter(({ part }) => part.children?.[0] === NAME);
    expect(names).toHaveLength(2);
    for (const { part, width: room } of names) {
      const size = Number(flat(part).fontSize) * Math.min(text, Number(part.props.maxFontSizeMultiplier ?? text));
      expect(room).toBeGreaterThanOrEqual(CONDITIONING * size);
    }
    for (const { part, height } of all.filter(({ part: p }) => p.props.accessibilityRole === "button")) expect([part.props.accessibilityLabel, height >= 43.99]).toEqual([part.props.accessibilityLabel, true]);
  });

  describe("the words Weeks and Days beside the two rows of numbers (#203-E194)", () => {
    /** Both words, the sliding line and the seven places of the days, as a phone of this size places them. */
    const rowsOf = (width: number, height: number, text: number) => {
      const all = onPhone([upright(page().toJSON())], { width, height: height - 182, fontScale: text });
      const word = (is: string) => all.find(({ part }) => part.type === "Text" && part.children?.[0] === is);
      const id = (is: string) => all.findIndex(({ part }) => part.props.testID === is);
      const strip = id("program-days");
      return {
        all, weeks: word("Weeks"), days: word("Days"), line: all[id("program-weeks")], row: all[strip],
        places: strip < 0 ? [] : all.slice(strip).filter(({ part, width: w, height: h }) => part.type === "View" && w === 44 && h === 44).slice(0, 7),
      };
    };
    const right = (one: Placed) => one.x + one.width;
    const middle = (one: Placed) => one.y + one.height / 2;

    it.each([
      [375, 812, 1, "beside", true], [390, 844, 1, "beside", true], [390, 844, 1.3, "beside", true], [430, 932, 1, "beside", true], [430, 932, 1.3, "beside", true],
      [320, 844, 1, "over", true], [320, 844, 1.3, "over", true], [360, 800, 1, "over", true], [360, 800, 1.3, "over", true], [375, 812, 1.3, "over", true],
      // No row of days here, so "Weeks" is alone and has its room beside the line that slides.
      [375, 667, 1, "beside", false], [375, 667, 1.3, "beside", false], [360, 640, 1, "beside", false], [360, 640, 1.3, "beside", false], [320, 693, 1.3, "beside", false], [390, 844, 1.35, "beside", false], [320, 844, 2, "beside", false],
    ] as const)("%i by %i, text at %f: the words stand %s their rows, whole and in one line; the days are there: %s", async (width, height, text, how, there) => {
      phone(width, height, text);
      mockServer.program = program({ weeks: 12 });
      await openProgram();
      const { weeks, days, line, row: holds, places } = rowsOf(width, height, text);
      expect([!!weeks, !!days, places.length]).toEqual([true, there, there ? 7 : 0]);
      const grown = Math.min(text, 1.3);
      for (const [word, letters] of [[weeks, 3.228], [days, 2.373]] as [Placed | undefined, number][]) {
        if (!word) continue;
        // The quiet style of "of 12" at the page's left margin; every week number and every day row says it to a screen reader.
        expect(flat(word.part)).toMatchObject({ fontFamily: "Inter_400Regular", fontSize: 14, color: lightTokens.textOnMastheadMuted });
        expect([word.part.props.maxFontSizeMultiplier, word.part.props.numberOfLines, word.part.props.importantForAccessibility, word.part.props.accessibilityElementsHidden]).toEqual([1.3, 1, "no", true]);
        expect([word.x, word.width >= letters * 14 * grown, word.height <= 22 * grown + 0.5]).toEqual([24, true, true]);
      }
      const [first, last] = [places[0], places[6]];
      for (const [i, one] of places.entries()) expect([i, one.x >= 0, i === 0 || right(places[i - 1]) <= one.x + 0.01, right(one) <= width]).toEqual([i, true, true, true]);
      if (there) expect([first.x >= holds.x - 0.01, right(last) <= right(holds) + 0.01]).toEqual([true, true]); // a press outside its row can get lost
      expect(right(line)).toBeCloseTo(width, 1); // it slides to the edge of the phone
      if (!weeks) return;
      const RING = 5; // the ring of a day is that much smaller than its place
      if (how === "beside") {
        expect([line.x - right(weeks), Math.abs(middle(weeks) - middle(line)) < 0.6]).toEqual([8, true]);
        if (!days) return;
        // As far from its ring as "Weeks" from its number; on 375 the row is as far in the right margin as it may go, and 4 are left.
        expect([Math.abs(middle(days) - middle(first)) < 0.6, first.x + RING - right(days), right(last) <= width - 24 + 14]).toEqual([true, width === 375 ? 4 : 8, true]);
      } else {
        const air = (word: Placed, ring: number) => ring - (word.y + word.height);
        expect(line.x).toBe(0);
        expect(Math.abs(air(weeks, line.y))).toBeLessThan(0.5); // to the ring of its number; at 130 percent a part of a point on it
        // The days stay in the middle, as without the word: on a narrow phone they take from both margins.
        expect(first.x + right(last)).toBeCloseTo(width, 0);
        expect(Math.abs(air(days as Placed, first.y + RING) - 1)).toBeLessThan(0.5);
      }
    });

    it.each([[4, 844, 1, false, true], [8, 844, 1, false, true], [9, 844, 1, true, true], [6, 667, 1, false, false], [6, 844, 1.35, false, false]])("%i weeks, %i points high, text at %f: Weeks is there: %s, Days is there: %s", async (weeks, height, text, first, second) => {
      phone(390, height, text);
      mockServer.program = program({ weeks });
      await openProgram();
      const is = (word: string) => screen.queryAllByText(word, { includeHiddenElements: true }).length;
      expect([is("Weeks"), is("Days")]).toEqual([Number(first), Number(second)]);
      // A screen reader reads the green as before.
      expect(read(host(top())).slice(3)).toEqual([...(first ? Array.from({ length: weeks }, (_, i) => `Week ${i + 1}`) : []), `Week 1 of ${weeks}`, "Previous week", "Next week"]);
    });

    it.each([[320, 693, 1.3], [320, 844, 1.3], [360, 640, 1], [360, 800, 1], [375, 667, 1], [375, 812, 1.3], [390, 844, 1], [390, 844, 1.3], [390, 844, 2], [430, 932, 1], [402, 874, 1], [414, 896, 1], [420, 912, 1], [375, 667, 1.3], [430, 932, 1.23]])("%i by %i, text at %f: the week on show is whole between the word and the edge of the phone, for 9, 12 and 52 weeks", async (width, height, text) => {
      phone(width, height, text);
      const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
      let x = 0;
      for (const weeks of [9, 12, 52]) {
        mockServer.program = program({ weeks });
        if (weeks === 9) await openProgram();
        else await go(() => void client.invalidateQueries());
        await fireEvent.press(screen.getByLabelText("Week 1"));
        const { all, line, weeks: word } = rowsOf(width, height, text);
        const half = Math.ceil(weeks / 2);
        const content = all.find(({ part }) => part.children?.some((c) => typeof c !== "string" && c.props.accessibilityLabel === "Week 1")) as Placed;
        const end = content.x + content.width - width;
        for (const week of [1, 2, half, half + 1, weeks - 1, weeks, 1]) {
          await fireEvent.press(screen.getByLabelText(`Week ${week}`));
          for (const [to] of scroll.mock.calls as unknown as [{ x?: number }][]) if (to.x !== undefined) x = to.x;
          const at = (all.find(({ part }) => part.props.accessibilityLabel === `Week ${week}`) as Placed).x - x;
          expect([weeks, week, at >= line.x, at + 44 <= width, x <= end + 0.01, !!word]).toEqual([weeks, week, true, true, true, true]);
          // Beside the word no number is cut, at the end of the line either.
          if (line.x > 0) expect([weeks, week, x % 50]).toEqual([weeks, week, 0]);
        }
      }
    });

    /** At normal text the words take nothing from the days: the numbers are those of ca9a41bb, before the words. */
    it.each([
      [390, 844, 4, 207, 271.7], [390, 844, 12, 253, 317.7], [375, 812, 4, 207, 271.7], [375, 812, 12, 253, 317.7], [375, 667, 4, 155, 219.7], [375, 667, 12, 201, 265.7],
    ])("%i by %i, %i weeks: the green is %f high and the first day stands at %f, as before the words", async (width, height, weeks, high, first) => {
      phone(width, height);
      mockServer.program = program({ weeks });
      await openProgram();
      const { all } = rowsOf(width, height, 1);
      const day1 = all.find(({ part }) => /^Week 1, Day 1: /.test(String(part.props.accessibilityLabel))) as Placed;
      expect([(all.find(({ part }) => part.props.testID === "program-top") as Placed).height, Math.round(day1.y * 10) / 10]).toEqual([high, first]);
    });

    /** Whole days without a scroll where the words stand over their rows: under the bar and over the tab bar, less Android's three buttons at 360. */
    it.each([
      [360, 800, 1, 4, 3], [360, 800, 1, 12, 2], [360, 800, 1.3, 4, 1], [360, 800, 1.3, 12, 0], [375, 812, 1.3, 4, 2], [375, 812, 1.3, 12, 0],
    ])("first sight at %i by %i, text at %f, %i weeks: %i whole days", async (width, height, text, weeks, whole) => {
      phone(width, height, text);
      mockServer.program = program({ weeks });
      await openProgram();
      const all = onPhone([upright(page().toJSON())], { width, height: height - (width === 360 ? 188 : 182), fontScale: text });
      const view = all.find(({ part }) => part.props.testID === "program-page") as Placed;
      const days = all.filter(({ part }) => /^Week \d+, Day \d: /.test(String(part.props.accessibilityLabel)));
      expect(days.filter((one) => one.y + one.height <= view.y + view.height + 0.01)).toHaveLength(whole);
    });

    it("a phone turned narrower and back: the words change their place with the width, and the week on show stays in sight", async () => {
      phone(390, 844);
      mockServer.program = program({ weeks: 12 });
      await openProgram();
      await press("Week 12");
      const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
      for (const [width, from] of [[320, 0], [390, 78]]) {
        scroll.mockClear();
        await act(async () => phone(width, 844));
        const { all, line } = rowsOf(width, 844, 1);
        const to = (scroll.mock.calls as unknown as [{ x: number }][]).at(-1)?.[0].x ?? 0;
        const at = (all.find(({ part }) => part.props.accessibilityLabel === "Week 12") as Placed).x - to;
        expect([width, line.x, at >= line.x, at + 44 <= width]).toEqual([width, from, true, true]);
      }
    });
  });

  it.each([["android360", 1], ["android360", 1.3], ["ios375", 1.3], ["ios390", 1]] as const)("%s, text at %f: after Archive at the end of a program of 12 weeks the notice is whole in sight", async (name, text) => {
    on(name, text);
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
    mockServer.program = program({ weeks: 12 });
    await openProgram();
    await fireEvent.scroll(screen.getByTestId("program-page"), { nativeEvent: { contentOffset: { x: 0, y: 900 } } });
    const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined).mockClear();
    mockServer.change = () => ({ archived_at: "2026-12-23T00:00:00Z" });
    await press("Archive");
    const one = lay(name, text);
    const view = one.id("program-page");
    const note = host(screen.getByText(/^Archived\. Restore it/));
    const card = one.at((p) => p.type === "View" && (p.children ?? []).some((c) => typeof c !== "string" && /^Archived\. Restore it/.test(String(c.children?.[0]))));
    await fireEvent(screen.getByTestId("program-page"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: view.height } } });
    jest.spyOn(View.prototype as unknown as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void }, "measureLayout").mockImplementation((_within, done) => done(24, card.y - view.y, card.width, card.height));
    // The phone lays the notice out while the page is still on its way up.
    const box = above(note).slice(0, 2).find((n) => typeof n.props.onLayout === "function");
    if (box) await fireEvent(box as never, "layout", { nativeEvent: { layout: { x: 24, y: 0, width: card.width, height: card.height } } });
    const y = (scroll.mock.calls as unknown as [{ y?: number }][]).map(([to]) => to.y).filter((to) => to !== undefined).at(-1) ?? 900;
    expect([card.y - y >= view.y, card.bottom - y <= view.bottom]).toEqual([true, true]);
    if (name === "ios390") expect(y).toBe(0); // no further than it has to
    // Laid out anew later: the coach stays where the coach is.
    scroll.mockClear();
    await fireEvent(box as never, "layout", { nativeEvent: { layout: { x: 24, y: 0, width: card.width, height: card.height + 20 } } });
    expect(scroll.mock.calls).toEqual([]);
  });

  /** Edit program with a choice waiting: the name was changed here and on another device, and Save details was pressed. */
  const choose = async (name: Phone, text: number) => {
    on(name, text);
    await open("ProgramForm", { programId: "p1" });
    const [width, height, from, tabs] = PHONES[name];
    await fireEvent(page() as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height: height - tabs - from } } });
    await fireEvent.changeText(screen.getByLabelText("Program name"), "My name for it");
    mockServer.change = () => { mockServer.program = { ...mockServer.program, name: "Their name", version: 4 }; throw refused(409, { code: "program_version_conflict" }); };
    await press("Save details");
  };

  it.each([["ios390", 1], ["ios390", 1.3], ["ios375", 1], ["ios375", 1.3], ["android360", 1], ["android360", 1.3]] as const)("%s, text at %f: Keep mine and Use latest stand whole over the foot after the name was changed on another device too", async (name, text) => {
    await choose(name, text);
    const one = lay(name, text);
    const view = one.id("program-form");
    expect(["Keep mine", "Use latest"].map((label) => [label, one.label(label).y >= view.y, Math.max(0, Math.round(one.label(label).bottom - view.bottom))])).toEqual([["Keep mine", true, 0], ["Use latest", true, 0]]);
  });

  it("the choice takes the place of the old failure and its Try again, which does nothing while it waits; then the button saves", async () => {
    await choose("ios390", 1);
    const foot = () => read(host(above(screen.getByLabelText("Save details")).find((n) => flat(n).paddingBottom === 24)));
    expect(foot()).toEqual(["Save details"]);
    await press("Keep mine");
    expect([foot(), screen.getByLabelText("Save details").props.accessibilityState.disabled]).toEqual([["Save details"], false]);
    // Another field of it was changed there: nothing to choose, so the answer and Try again stand over the button as before.
    mockServer.change = () => { mockServer.program = { ...mockServer.program, goal_tag: "Intro", version: 5 }; throw refused(409, { code: "program_version_conflict" }); };
    await press("Save details");
    expect(foot()).toEqual([expect.stringMatching(/^This program changed on another device\./), "Try again", "Save details"]);
    mockServer.change = ({ body }) => ({ ...body, version: 6 });
    await press("Try again");
    expect(mockServer.asks.filter((a) => a.method === "patch").map((a) => [a.body?.name, a.body?.goal_tag, a.body?.expected_version])).toEqual([["My name for it", "Strength", 3], ["My name for it", "Strength", 4], ["My name for it", "Intro", 5]]);
    expect(nav.getCurrentRoute()?.name).not.toBe("ProgramForm");
  });

  const keyboard = (name: Phone, up: boolean) => act(async () => {
    const [, height, , , at] = PHONES[name];
    const e = { endCoordinates: { screenX: 0, screenY: up ? at : height, width: 390, height: up ? height - at : 0 }, duration: 0, easing: "keyboard" };
    for (const when of ["Will", "Did"]) DeviceEventEmitter.emit(`keyboard${when}${up ? "Show" : "Hide"}`, e);
  });

  it.each(["ios390", "ios375"] as const)("%s, typing the description: the box and Create program can both be scrolled clear of the keyboard, for a page that starts under the bar", async (name) => {
    const [, height, from, tabs, keys] = PHONES[name];
    on(name);
    await open("ProgramForm");
    await fireEvent.changeText(screen.getByLabelText("Program name"), "Return to lifting");
    const scroll = (p: Part) => /ScrollView$/.test(p.type);
    const rest = lay(name);
    const lifts = host(scroller(screen.getByLabelText("Program description"))).props.automaticallyAdjustKeyboardInsets === true;
    // React Native works its lift out once, as the keyboard is announced: from where the scroll area ends to the keyboard.
    const lift = lifts ? rest.at(scroll).bottom - keys : 0;
    // Every view that asks hears its place as the phone tells it: from its own parent, so a whole page starts at 0.
    for (const n of above(screen.getByLabelText("Create program")).filter((v) => v.type === "View" && typeof v.props.onLayout === "function")) {
      const whole = inside(n).some((v) => /ScrollView$/.test(v.type));
      const high = whole ? height - tabs - from : height - tabs - rest.at(scroll).bottom;
      await fireEvent(n as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: high } }, persist: () => undefined });
    }
    await keyboard(name, true);
    const up = lay(name);
    const content = up.all[up.all.findIndex(({ part }) => scroll(part)) + 1];
    const far = content.height + lift - up.at(scroll).height; // the longest scroll
    const ends = (label: string) => up.label(label).bottom - far;
    expect(same(scroller(screen.getByLabelText("Create program")), screen.getByTestId("program-form"))).toBe(true); // in the page, not behind the keys
    expect(ends("Create program")).toBeLessThanOrEqual(keys);
    expect(ends("Program description")).toBeLessThanOrEqual(keys);
    expect(up.label("Program description").y - far).toBeGreaterThanOrEqual(from); // both at once
    expect(up.at(scroll).bottom).toBeCloseTo(rest.at(scroll).bottom, 1); // the page ends where it did, or the lift is short
    expect(host(screen.getByTestId("program-form")).props.keyboardShouldPersistTaps).toBe("handled");
    await keyboard(name, false);
    expect(!!scroller(screen.getByLabelText("Create program"))).toBe(false);
  });

  it("android360, the keyboard up: Create program stands right over it with room for the box; an answer goes to the end of the page, so that the box keeps its room", async () => {
    on("android360");
    const [, height, from, tabs, at] = PHONES.android360;
    jest.spyOn(View.prototype, "measure").mockImplementation((answer) => answer(0, 0, 360, height - tabs - from, 0, from));
    await open("ProgramForm");
    await fireEvent.changeText(screen.getByLabelText("Program name"), "Return to lifting");
    await keyboard("android360", true);
    const form = lay("android360");
    expect(form.label("Create program").bottom).toBeCloseTo(at - 24, 1);
    expect(form.id("program-form").height).toBeGreaterThanOrEqual(150);
    await keyboard("android360", false);
    mockServer.fail = refused(400, { message: "name is taken" });
    await press("Create program");
    await keyboard("android360", true);
    expect(same(scroller(screen.getByLabelText("Create program")), screen.getByTestId("program-form"))).toBe(true);
    expect(lay("android360").id("program-form").bottom).toBeCloseTo(at, 1);
  });
});
