jest.mock("../ProgramEditorScreen", () => jest.requireActual("../ProgramEditorScreen.cure"));
/**
 * LS round 1 on COACH-PROGRAMS-2-C-M: K1 is green at ca9a41bb; K2, K3, S1 and S2 are red there (points C1 to C4 of the AUDIT). The set-up is that of programPageStyleC.test.tsx, with the request keys kept.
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
type Ask = { method: string; url: string; body?: Row; key?: string };
const mockServer = { program: {} as Row, saved: [] as Row[], fail: null as unknown, hold: null as Promise<void> | null, asks: [] as Ask[], change: (_: Ask) => ({}) as Row, lost: false };
type Sent = { headers?: Record<string, string> };
async function mockAsk(method: string, url: string, body?: Row, sent?: Sent) {
  const ask: Ask = { method, url, body, key: sent?.headers?.["Idempotency-Key"] };
  if (/saved-workouts/.test(url)) return { data: { items: mockServer.saved, next_cursor: null } };
  if (/promote-from-program$/.test(url)) { mockServer.program = { ...mockServer.program, ...mockServer.change(ask) }; return { data: {} }; }
  if (!/^\/v1\/coach\/programs\/?[^/]*(\/(days|duplicate|archive|restore).*)?$/.test(url)) return { data: { items: [], next_cursor: null, goal_tags: [] } };
  mockServer.asks.push(ask);
  await mockServer.hold;
  if (mockServer.fail) throw mockServer.fail;
  if (method === "get") return { data: url === "/v1/coach/programs" ? { items: [], next_cursor: null, goal_tags: [] } : mockServer.program };
  mockServer.program = { ...mockServer.program, ...mockServer.change(ask) };
  if (mockServer.lost) throw Object.assign(new Error("Network Error"), { isAxiosError: true });
  return { data: mockServer.program };
}
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: (u: string) => mockAsk("get", u), post: (u: string, b: Row, c?: Sent) => mockAsk("post", u, b, c), put: (u: string, b: Row, c?: Sent) => mockAsk("put", u, b, c),
    patch: (u: string, b: Row, c?: Sent) => mockAsk("patch", u, b, c), delete: (u: string, c?: Sent) => mockAsk("delete", u, undefined, c),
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
  Object.assign(mockServer, { program: program(), saved: [], fail: null, hold: null, asks: [], change: () => ({}), lost: false });
  [mockAi, mockAutosave] = [true, true];
  phone(390, 844);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); Dimensions.set({ window: wasWindow }); Platform.OS = wasOs; });

/** The server's own rule for a day (program-library.service.ts, setDay, clearDay): a key it has done is answered again and does nothing; a filled day is refused. */
const server = () => {
  const done = new Set<string>();
  let made = 0;
  mockServer.change = ({ method, url, key }) => {
    const [, w, d] = /days\/(\d+)\/(\d+)/.exec(url) ?? [];
    const days = mockServer.program.days as Row[];
    const here = days.find((one) => one.week_index === Number(w) && one.day_index === Number(d));
    if (method === "delete") return { days: days.filter((one) => one !== here) };
    if (method !== "put" || done.has(`${url} ${key}`)) return {};
    if (here) throw refused(409, { code: "program_day_filled" });
    done.add(`${url} ${key}`);
    made += 1;
    return { days: [...days, day(Number(w), Number(d), { name: `Made ${made}`, exercise_count: 0 })] };
  };
  return () => made;
};
const puts = () => mockServer.asks.filter((a) => a.method !== "get");
const keysOf = (url: RegExp) => puts().filter((a) => url.test(a.url)).map((a) => a.key);

describe("LS round 1: one order, one key, one workout", () => {
  it("K1 New workout whose answer is lost, then Try again: the same key, one workout, no word of a failure", async () => {
    const made = server();
    await openProgram();
    await fireEvent.press(row(1, 2));
    mockServer.lost = true;
    await press("New workout");
    mockServer.lost = false;
    await press("Try again");
    const keys = keysOf(/days\/0\/1$/);
    expect([keys.length, new Set(keys).size, made(), !!screen.queryByText(/^Could not add|already has a workout/)]).toEqual([2, 1, 1, false]);
    expect(row(1, 2).props.accessibilityLabel).toBe("Week 1, Day 2: Made 1, 0 exercises");
  });

  it("K2 the same with an order in another week between the two: Try again still sends the key of its own order", async () => {
    const made = server();
    await openProgram();
    await fireEvent.press(row(1, 2));
    let answer = () => {};
    mockServer.hold = new Promise<void>((done) => { answer = done; });
    await press("New workout");
    await toWeek(2);
    mockServer.lost = true;
    mockServer.hold = null;
    await go(answer);
    mockServer.lost = false;
    await fireEvent.press(row(2, 2));
    await press("New workout");
    await go(() => nav.goBack());
    await press("Previous week");
    await press("Try again");
    const [first, again] = keysOf(/days\/0\/1$/);
    expect(made()).toBe(2);
    expect(again).toBe(first);
  });

  it("K3 an answer nobody saw is still there after an order in another week that fails too", async () => {
    await openProgram();
    await fireEvent.press(row(1, 2));
    let answer = () => {};
    mockServer.hold = new Promise<void>((done) => { answer = done; });
    await press("New workout");
    await toWeek(2);
    mockServer.fail = offline;
    mockServer.hold = null;
    await go(answer);
    await fireEvent.press(row(2, 2));
    await press("New workout");
    expect(inOpenDay(screen.getByText(/^Could not add a workout to this day: /))).toBe(true);
    await press("Previous week");
    expect(!!screen.queryByText(/^Could not add/)).toBe(true);
  });
});

describe("LS round 1: what a screen reader and a team coach get", () => {
  it("S1 the kind and the length of a workout are read somewhere once its day is open, as before this change", async () => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    const heard = [String(row(1, 1).props.accessibilityLabel), JSON.stringify(row(1, 1).props.accessibilityValue ?? ""), String(row(1, 1).props.accessibilityHint ?? ""), ...read(host(panel()))].join(" | ");
    expect([/strength/i.test(heard), /45 min/.test(heard)]).toEqual([true, true]);
  });

  it("S2 a workout of a program shared by another coach: the open day says more than which day it is, and offers no builder", async () => {
    mockServer.program = program({ can_edit: false });
    await openProgram();
    await fireEvent.press(row(1, 1));
    const says = read(host(panel()));
    expect(says.length).toBeGreaterThan(1);
    expect(says).not.toContain("Open in workout builder");
  });
});
