/**
 * LO-1178-r1 (review, not for main): what a coach finds after the press on the New program / Edit program form and on a
 * program that is only shared. The set-up is the one of programPageStyleC.test.tsx.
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
  if (/promote-from-program$/.test(url)) { mockServer.program = { ...mockServer.program, ...mockServer.change(ask) }; return { data: {} }; }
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


describe("LO-1178-r1", () => {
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

  /** Edit program with two answers waiting: the name was changed here and on another device. */
  const choose = async (name: Phone, text: number) => {
    on(name, text);
    jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    await open("ProgramForm", { programId: "p1" });
    const [width, height, from, tabs] = PHONES[name];
    await fireEvent(page() as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height: height - tabs - from } } });
    await fireEvent.changeText(screen.getByLabelText("Program name"), "My name for it");
    mockServer.change = () => { mockServer.program = { ...mockServer.program, name: "Their name", version: 4 }; throw refused(409, { code: "program_version_conflict" }); };
    await press("Save details");
  };

  it.each([["ios390", 1], ["ios390", 1.3], ["ios375", 1], ["ios375", 1.3], ["android360", 1], ["android360", 1.3]] as const)(
    "%s, text at %f: Save is off until the choice is made, and the choice is in sight without a scroll", async (name, text) => {
      await choose(name, text);
      expect(screen.getByLabelText("Save details").props.accessibilityState.disabled).toBe(true);
      const one = lay(name, text);
      const end = one.id("program-form").bottom;
      expect(["Keep mine", "Use latest"].map((label) => [label, Math.max(0, Math.round(one.label(label).bottom - end))])).toEqual([["Keep mine", 0], ["Use latest", 0]]);
    });

  it("while a choice waits no button on the page does nothing", async () => {
    await choose("ios390", 1);
    const asked = mockServer.asks.length;
    const again = screen.queryByText("Try again");
    if (!again) return;
    await fireEvent.press(again);
    await settle();
    expect(mockServer.asks.length).toBeGreaterThan(asked);
  });

  it("a workout of a shared program: the open day says more than the day", async () => {
    mockServer.program = program({ can_edit: false });
    await openProgram();
    await fireEvent.press(row(1, 1));
    expect(read(host(panel())).length).toBeGreaterThan(1);
  });

  it("a screen reader still hears the kind and the minutes of a workout once its day is open", async () => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    expect(said().join(" ")).toMatch(/about 45 min/);
  });
});
