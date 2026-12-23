/**
 * COACH-PROGRAMS-2-C-M: one program's own page and New program / Edit program in K3 Style C (planning/MOCKUP3/K3/style-c,
 * C_week, C_long, C_new). The real Programs stack in a real tab over the real hooks, against a stand-in for the routes:
 * the green bar and top and the clock's strip in every state, Back, what a coach could lose (the words, the doors, an
 * answer, what was typed), and where the phone's own layout engine puts the parts (testSupport/phoneScreen.ts).
 */
import React from "react";
import { Alert, Dimensions, Keyboard, DeviceEventEmitter, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

type Row = Record<string, unknown>;
type Ask = { method: string; url: string; body?: Row };
const mockServer = { program: {} as Row, fail: null as unknown, hold: null as Promise<void> | null, asks: [] as Ask[], change: (_: Ask) => ({}) as Row };
async function mockAsk(method: string, url: string, body?: Row) {
  const ask = { method, url, body };
  if (/saved-workouts/.test(url) || !/^\/v1\/coach\/programs\/?[^/]*(\/(days|duplicate|archive|restore).*)?$/.test(url)) return { data: { items: [], next_cursor: null, goal_tags: [] } };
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
const inOpenDay = (node: unknown) => above(node).some((n) => same(n, panel()));

beforeEach(() => {
  Object.assign(mockServer, { program: program(), fail: null, hold: null, asks: [], change: () => ({}) });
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
    expect([seen["ProgramForm over ProgramsLibrary"], seen["ProgramForm over ProgramEditor"]]).toEqual(["Programs", "Program"]);
  });
});

describe("one program", () => {
  it("says the same words as before, in this order, with the name whole in the green and every head a header", async () => {
    mockServer.program = program({ weeks: 1, name: `${NAME60} at home`, description: "Four days, simple lifts.", is_regime: true });
    mockAutosave = false;
    await openProgram();
    const page = host(screen.getByTestId("program-page"));
    expect(read(page)).toEqual([
      `${NAME60} at home`, "Strength · 1 week x 3 days · Named regime", "3 of 3 days filled · 14 clients assigned · in 1 package",
      "Four days, simple lifts.", "Workouts save when you tap Save in the builder.",
      "Add to package", "Edit details", "Duplicate", "History and clients", "Archive",
      "In packages", "Partner intro", "Schedule", "Day 1 of week 1 lands on the start date. Tap a day to open, fill or clear it.",
      "Week 1", "Ask AI", "Week 1, Day 1: Full body A, 6 exercises", "Week 1, Day 2: rest day, empty", "Week 1, Day 3: Upper body, 6 exercises", "Week 1, Day 4: rest day, empty",
      "Week 1, Day 5: Conditioning, 1 exercise", "Week 1, Day 6: rest day, empty", "Week 1, Day 7: rest day, empty",
    ]);
    expect(screen.getAllByRole("header").map((n) => words(host(n)))).toEqual([`${NAME60} at home`, "In packages", "Schedule", "Week 1"]);
    const name = screen.getByText(`${NAME60} at home`);
    expect([ground(name), name.props.numberOfLines, flat(name).fontSize]).toEqual([GREEN, undefined, 28]);
    expect(hidden(within(top()).getByText("1", { includeHiddenElements: true }))).toBe(true); // the ring's number
    expect(flat(host(screen.getByText(/^Workouts save when/)).parent)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderLeftWidth: 3, borderLeftColor: gold[500] });
  });

  it.each([
    [3, 1, 4, "3 of 4 days filled"], [0, 6, 4, "0 of 24 days filled"], [24, 6, 4, "24 of 24 days filled"], [26, 6, 4, "26 days filled"],
  ])("%i workouts in %i weeks x %i days: \"%s\"", async (filled_days, weeks, days_per_week, said) => {
    mockServer.program = program({ weeks, days_per_week, filled_days, assigned_count: 1 });
    await openProgram();
    expect(read(host(top()))[2]).toBe(`${said} · 1 client assigned · in 1 package`);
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
    const buttons = () => ["Add to package", "Edit details", "Duplicate", "History and clients", "Promote to regime", "Archive", "Restore", "Ask AI"].filter((label) => screen.queryAllByLabelText(label).length > 0);
    expect(buttons()).toEqual(["Add to package", "Edit details", "Duplicate", "History and clients", "Promote to regime", "Archive", "Ask AI"]);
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
    await fireEvent.press(row(4, 7));
    expect(under(row(4, 7))).toBe(true);
    expect(read(host(panel()))).toEqual(["Week 4, Day 7", "New workout", "Use a saved workout", "Copy another day"]);
    expect(row(1, 1).props.accessibilityState).toEqual({ selected: false });
    await fireEvent(row(4, 7), "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    expect(!!panel()).toBe(true);
    await fireEvent.press(row(4, 7));
    expect(!!panel()).toBe(false);
    await fireEvent(row(2, 1), "accessibilityAction", { nativeEvent: { actionName: "open" } });
    await settle();
    expect(screen.getByText('Builder {"planId":"plan-1-0"}')).toBeTruthy();
  });

  it("the page and its open day are as the coach left them after the builder", async () => {
    await openProgram();
    await fireEvent.press(row(3, 1));
    const page = host(screen.getByTestId("program-page"));
    await press("Open in workout builder");
    await go(() => nav.goBack());
    expect(same(screen.getByTestId("program-page"), page)).toBe(true);
    expect(read(host(panel()))[0]).toBe("Week 3, Day 1");
  });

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
  });

  it("New workout that fails says so in the open day, and Try again there adds it", async () => {
    await openProgram();
    await fireEvent.press(row(4, 7));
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
    await fireEvent.press(row(2, 1));
    let answer = () => {};
    Object.assign(mockServer, { fail: offline, hold: new Promise<void>((done) => { answer = done; }) });
    await press("Clear day");
    expect(screen.getByLabelText("Clearing").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(row(2, 1));
    expect(!!panel()).toBe(false);
    await go(answer);
    expect(inOpenDay(screen.getByText(/^Could not clear this day: /))).toBe(true);
    Object.assign(mockServer, { fail: null, hold: null, change: () => ({ days: weeksOf(4).filter((d) => d.plan_id !== "plan-1-0"), filled_days: 11 }) });
    await press("Try again");
    expect([!!panel(), !!screen.queryByText(/^Could not clear/)]).toEqual([false, false]);
    expect(row(2, 1).props.accessibilityLabel).toBe("Week 2, Day 1: rest day, empty");
  });

  it("every other failure stands over the page's buttons, not in the open day", async () => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    mockServer.fail = refused(500);
    await press("Duplicate");
    const said = read(host(screen.getByTestId("program-page")));
    expect(said.findIndex((w) => /^Could not duplicate the program/.test(w))).toBe(said.indexOf("Add to package") - 3);
    expect(read(host(panel()))).toEqual(["Week 1, Day 1", "Open in workout builder", "Clear day"]);
  });

  it("the Ask AI answer stands under the head of its own week", async () => {
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[0]?.onPress?.());
    mockServer.program = program({ weeks: 6 });
    await openProgram();
    await fireEvent.press(screen.getAllByLabelText("Ask AI")[4]);
    await press("Apply to the week");
    const said = read(host(screen.getByTestId("program-page")));
    const at = said.indexOf("Applied 4 changes across 3 days in week 5. AI-suggested, coach-approved.");
    expect(said.slice(at - 2, at + 2)).toEqual(["Week 5", "Ask AI", said[at], "Week 5, Day 1: Full body A, 6 exercises"]);
    expect(screen.getByText(said[at]).props.accessibilityLiveRegion).toBe("polite");
  });

  it("52 weeks: every day is on the page, and a press draws again only the row that opens and the one that closes", async () => {
    mockServer.program = program({ weeks: 52 });
    await openProgram();
    expect(screen.getAllByLabelText(/^Week \d+, Day \d: /)).toHaveLength(364);
    await fireEvent.press(row(50, 1));
    const before = mockSigns;
    await fireEvent.press(row(51, 1));
    // The six buttons over the schedule, an Ask AI a week and Clear day have a sign as well.
    expect(mockSigns - before).toBeLessThanOrEqual(6 + 52 + 1 + 2);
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
    expect(all.filter(({ part }) => /^sign-(chevron|add)/.test(String(part.props.testID)))).toHaveLength(7); // a sign in every row, wherever it stands
    const names = all.filter(({ part }) => part.children?.[0] === NAME);
    expect(names).toHaveLength(2);
    for (const { part, width: room } of names) {
      const size = Number(flat(part).fontSize) * Math.min(text, Number(part.props.maxFontSizeMultiplier ?? text));
      expect(room).toBeGreaterThanOrEqual(CONDITIONING * size);
    }
    for (const { part, height } of all.filter(({ part: p }) => p.props.accessibilityRole === "button")) expect([part.props.accessibilityLabel, height >= 44]).toEqual([part.props.accessibilityLabel, true]);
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
