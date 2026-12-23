/**
 * LS-1178-1: the attack of the LS lens. The set-up is that of programPageStyleC.test.tsx, with the request keys kept.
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

jest.setTimeout(180_000);
describe("LS attack: one order, one key, one workout", () => {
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
    console.log("K2 before Try again", JSON.stringify([row(1, 2).props.accessibilityLabel, read(host(panel()))]));
    await press("Try again");
    const [first, again, other] = [keysOf(/days\/0\/1$/)[0], keysOf(/days\/0\/1$/)[1], keysOf(/days\/1\/1$/)[0]];
    console.log("K2 after Try again", JSON.stringify([row(1, 2).props.accessibilityLabel, read(host(panel()))]), "made", made(), "same key", first === again, "other order had the first key", other === first);
    expect(made()).toBe(2);
    expect([first === again, first === other]).toEqual([true, false]);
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
    console.log("K3 back in week 1", JSON.stringify([!!panel(), !!screen.queryByText(/^Could not add/)]));
    expect(!!screen.queryByText(/^Could not add/)).toBe(true);
  });

  it("K4 two presses in one moment send one key and make one workout", async () => {
    const made = server();
    await openProgram();
    await fireEvent.press(row(1, 2));
    const button = screen.getByLabelText("New workout");
    const tap = above(button).concat(host(button)).map((n) => n.props.onClick).find((f) => typeof f === "function") as ((e: object) => void) | undefined;
    const e = { persist: () => undefined, stopPropagation: () => undefined, preventDefault: () => undefined, nativeEvent: {} };
    await act(async () => { tap?.(e); tap?.(e); });
    await settle();
    console.log("K4 sent", puts().length, "keys", new Set(puts().map((a) => a.key)).size, "made", made());
    expect([new Set(puts().map((a) => a.key)).size, made()]).toEqual([1, 1]);
  });

  it("K5 every order after one that ended well has a key of its own; Clear day, New workout and Duplicate", async () => {
    server();
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
    await openProgram();
    await fireEvent.press(row(1, 1));
    await press("Clear day");
    await fireEvent.press(row(1, 1));
    await press("New workout");
    await go(() => nav.goBack());
    await press("Duplicate");
    const keys = puts().map((a) => a.key);
    expect([keys.length, new Set(keys).size, keys.every((k) => typeof k === "string" && k.length > 10)]).toEqual([3, 3, true]);
  });

  it("K6 Clear day asks once and Try again repeats that order alone, with its key", async () => {
    server();
    const asked = jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
    await openProgram();
    await fireEvent.press(row(1, 1));
    mockServer.lost = true;
    await press("Clear day");
    mockServer.lost = false;
    await press("Try again");
    const keys = keysOf(/days\/0\/0$/);
    expect([asked.mock.calls.length, keys.length, new Set(keys).size, !!panel(), row(1, 1).props.accessibilityLabel]).toEqual([1, 2, 1, false, "Week 1, Day 1: rest day, empty"]);
  });

  it("K7 Create program whose answer is lost: the fields lock, Try again and the button send the same key and body", async () => {
    await open("ProgramForm");
    await fireEvent.changeText(screen.getByLabelText("Program name"), "Return to lifting");
    mockServer.lost = true;
    await press("Create program");
    const fields = ["Program name", "Goal tag", "Number of weeks, 1 to 52", "Training days per week, 1 to 7", "Program description"].map((l) => screen.getByLabelText(l).props.editable);
    await press("Strength");
    await press("Try again");
    mockServer.lost = false;
    await press("Create program");
    const sent = puts();
    expect([fields, sent.length, new Set(sent.map((a) => a.key)).size, new Set(sent.map((a) => JSON.stringify(a.body))).size, nav.getCurrentRoute()?.name]).toEqual([Array(5).fill(false), 3, 1, 1, "ProgramEditor"]);
  });
});

describe("LS attack: what a screen reader and a team coach get", () => {
  it("S1 the kind and the length of a workout are read somewhere once its day is open, as before this change", async () => {
    await openProgram();
    await fireEvent.press(row(1, 1));
    const heard = [String(row(1, 1).props.accessibilityLabel), JSON.stringify(row(1, 1).props.accessibilityValue ?? ""), String(row(1, 1).props.accessibilityHint ?? ""), ...read(host(panel()))].join(" | ");
    console.log("S1 heard", heard);
    expect([/strength/i.test(heard), /45 min/.test(heard)]).toEqual([true, true]);
  });

  it.each([["shared", { can_edit: false }], ["archived", { archived_at: "2026-12-01T00:00:00Z" }], ["archived and shared", { can_edit: false, archived_at: "2026-12-01T00:00:00Z" }]])("S2 %s: a filled and an empty day", async (state, over) => {
    mockServer.program = program(over);
    await openProgram();
    const out: unknown[] = [];
    for (const n of [1, 2]) {
      await fireEvent.press(row(1, n));
      out.push(read(host(panel())), row(1, n).props.accessibilityActions);
    }
    console.log("S2", state, JSON.stringify(out));
    expect(JSON.stringify(out)).not.toMatch(/New workout|Clear day|Use a saved/);
    if (!(over as Row).can_edit && "can_edit" in over) expect(JSON.stringify(out)).not.toMatch(/Open in workout builder/);
  });
});

describe("LS attack: on a phone", () => {
  /** width, height, bar and clock over the page, tab bar and what the phone keeps under it */
  const PHONES: Record<string, [number, number, number, number, "ios" | "android"]> = {
    ios390: [390, 844, 91, 94, "ios"], ios375: [375, 667, 64, 60, "ios"], android360x640: [360, 640, 80, 108, "android"], android360x800: [360, 800, 80, 108, "android"], android320: [320, 693, 80, 84, "android"], ios430: [430, 932, 103, 94, "ios"],
  };
  const page = () => {
    const root = above(screen.getByTestId("status-bar-band")).at(-1) as Host;
    const front = inside(root).find((n) => n.props.screenId === nav.getCurrentRoute()?.key) as Host;
    return inside(front).find((n) => n.type === "RNSScreenContentWrapper")?.children[0] as Host;
  };
  const upright = (part: Part): Part => ({
    ...part, props: { ...part.props, style: { ...flat(part), ...(/_Italic$/.test(String(flat(part).fontFamily)) ? { fontFamily: "CormorantGaramond_400Regular" } : null) } },
    children: part.children?.map((c) => (typeof c === "string" ? c : upright(c))) ?? null,
  });
  const on = (name: string, text: number) => { const [w, h, , , os] = PHONES[name]; phone(w, h, text); Platform.OS = os; };
  const lay = (name: string, text: number) => {
    const [width, height, from, tabs] = PHONES[name];
    const all = onPhone([upright(page().toJSON())], { width, height: height - tabs - from, fontScale: text });
    const id = (is: string) => all.find(({ part }) => part.props.testID === is) as Placed;
    const label = (is: RegExp) => all.find(({ part }) => is.test(String(part.props.accessibilityLabel))) as Placed;
    return { all, id, label };
  };

  it("F1 first sight, counted", async () => {
    const out: string[] = [];
    for (const name of Object.keys(PHONES)) {
      for (const text of [1, 1.3]) {
        for (const weeks of [4, 6, 12]) {
          on(name, text);
          mockServer.program = program({ weeks, description: "Four days, simple lifts, small jumps each week." });
          client.clear();
          await openProgram();
          const one = lay(name, text);
          const sight = one.id("program-page");
          const end = sight.y + sight.height;
          const days = one.all.filter(({ part }) => /^Week \d+, Day \d: /.test(String(part.props.accessibilityLabel)));
          const whole = days.filter((d) => d.y + d.height <= end + 0.01).length;
          out.push(`${name} ${text} ${weeks}w: ${whole} whole, next ${days[whole] ? Math.max(0, Math.round(end - days[whole].y)) : "-"} of ${days[whole] ? Math.round(days[whole].height) : "-"}`);
          await screen.unmount();
        }
      }
    }
    console.log(`F1\n${out.join("\n")}`);
    const [nine] = out.filter((l) => l.startsWith("ios390 1 4w"));
    expect(Number(/: (\d+) whole/.exec(nine)?.[1])).toBeGreaterThanOrEqual(4);
  });

  /** The page as a phone would move it: the places come from the layout engine, the scroll from the page itself. */
  const drive = (name: string, text: number) => {
    let y = 0;
    const places = () => {
      const one = lay(name, text);
      const sight = one.id("program-page");
      const box = one.label(/^Week \d+, Day \d$/);
      const last = box && (box.part.children ?? []).filter((c) => typeof c !== "string").at(-1);
      const answer = last && one.all.find(({ part }) => part === last);
      return { one, room: sight.height, from: sight.y, box, answer, fail: one.id("program-failure") };
    };
    jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(((to: { y?: number; x?: number }) => { if (to.y !== undefined) y = Math.max(0, to.y); }) as never);
    jest.spyOn(View.prototype as unknown as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void }, "measureLayout").mockImplementation(function (this: { props: Record<string, unknown> }, _within, done) {
      const p = places();
      const is = this.props.accessibilityLabel ? p.box : this.props.testID === "program-failure" ? p.fail : p.answer;
      if (is) done(is.x, is.y - p.from, is.width, is.height);
    });
    const scrolled = () => fireEvent.scroll(screen.getByTestId("program-page"), { nativeEvent: { contentOffset: { x: 0, y } } });
    return {
      places, y: () => y,
      start: async () => { await fireEvent(screen.getByTestId("program-page"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: places().room } } }); },
      to: async (v: number) => { y = Math.max(0, v); await scrolled(); },
      panelLaid: async () => { await fireEvent(host(panel()) as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 1 } } }); await scrolled(); },
      failLaid: async () => { await fireEvent(screen.getByTestId("program-failure"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 1 } } }); await scrolled(); },
      sees: (part: Placed) => { const p = places(); const top0 = part.y - p.from - y; return { top: Math.round(top0), bottom: Math.round(top0 + part.height), room: Math.round(p.room) }; },
    };
  };
  const CASES = ["ios390", "ios375", "android360x640", "android320"].flatMap((name) => [1, 1.3, 2].map((text) => [name, text] as const));

  it.each(CASES)("A1 %s at %f: a day opened as low as it can be pressed, New workout that fails, its answer whole in sight; Duplicate that fails, the same", async (name, text) => {
    on(name, text);
    mockServer.program = program({ weeks: 12, description: `${NAME60}. ${NAME60}.` });
    await openProgram();
    await press("Week 9");
    const d = drive(name, text);
    await d.start();
    const out: string[] = [];
    const bad: string[] = [];
    for (const n of [2, 7]) {
      // As low on the page as a finger can still press the row.
      const r = d.places().one.label(new RegExp(`^Week 9, Day ${n}: `));
      await d.to(r.y - d.places().from + 30 - d.places().room);
      await fireEvent.press(row(9, n));
      await d.panelLaid();
      const box = d.sees(d.places().box as Placed);
      out.push(`day ${n} open ${JSON.stringify(box)}`);
      if (!(box.top >= 0 && (box.bottom <= box.room || box.top <= 75 * text))) bad.push(`day ${n} open`);
      mockServer.fail = offline;
      await press("New workout");
      await d.panelLaid();
      const p = d.places();
      const answer = d.sees(p.answer as Placed);
      out.push(`day ${n} answer ${JSON.stringify(answer)}`);
      if (!(answer.top >= 0 && (answer.bottom <= answer.room || answer.top <= 1))) bad.push(`day ${n} answer`);
      mockServer.fail = null;
    }
    // The six buttons: Duplicate pressed with its row at the lowest place.
    const dup = d.places().one.label(/^Duplicate$/);
    await d.to(dup.y - d.places().from + 44 - d.places().room);
    mockServer.fail = refused(500);
    await press("Duplicate");
    await d.failLaid();
    const fail = d.sees(d.places().fail);
    out.push(`duplicate ${JSON.stringify(fail)}`);
    if (!(fail.top >= 0 && (fail.bottom <= fail.room || fail.top <= 25))) bad.push("duplicate");
    console.log(`A1 ${name} ${text}\n${out.join("\n")}`);
    expect(bad).toEqual([]);
  });

  it("A2 the page drawn anew after a failed read starts at its top: the open day comes into sight there too", async () => {
    on("ios375", 1);
    mockServer.program = program({ weeks: 4 });
    await openProgram();
    const d = drive("ios375", 1);
    await d.start();
    await fireEvent.press(row(1, 7));
    await d.panelLaid();
    const before = d.y();
    mockServer.fail = offline;
    await go(() => void client.invalidateQueries());
    mockServer.fail = null;
    await press("Try again");
    // A new scroll view stands at 0, and no scroll is told for that.
    const shown = { y: 0 };
    jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(((to: { y?: number }) => { if (to.y !== undefined) shown.y = to.y; }) as never);
    await fireEvent(screen.getByTestId("program-page"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: d.places().room } } });
    await fireEvent(host(panel()) as never, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 1 } } });
    const p = d.places();
    const top0 = (p.box as Placed).y - p.from - shown.y;
    console.log("A2 scroll before", before, "after", shown.y, "open day from", Math.round(top0), "to", Math.round(top0 + (p.box as Placed).height), "room", Math.round(p.room));
    expect(top0 + (p.box as Placed).height).toBeLessThanOrEqual(p.room);
  });

  it.each(["ios390", "ios375", "android360x640", "android320"].flatMap((name) => [1, 1.3, 2].map((text) => [name, text] as const)))("A3 %s at %f: the foot of both pages ends over the tab bar, and nothing runs off the side, with an open day, every notice and an answer", async (name, text) => {
    on(name, text);
    const [width, height, from, tabs] = PHONES[name];
    mockAutosave = false;
    mockServer.program = program({ weeks: 12, name: NAME60, is_regime: true, days: [day(0, 0, { name: NAME60 })] });
    await openProgram();
    await fireEvent.press(row(1, 1));
    const one = lay(name, text);
    const assign = one.label(/^Assign to clients$/);
    expect(Math.abs(assign.y + assign.height + 24 - (height - tabs - from))).toBeLessThan(0.6);
    const strays = one.all.filter(({ part, x, width: w }) => (part.type === "Text" || part.props.accessibilityRole === "button") && !/^Week \d+$/.test(String(part.props.accessibilityLabel)) && !(part.type === "Text" && /^\d+$/.test(String(part.children?.[0]))) && (x < -0.5 || x + w > width + 0.5)).map(({ part, x, width: w }) => [part.props.accessibilityLabel ?? part.children, x, w]);
    expect(strays).toEqual([]);
  });
});
