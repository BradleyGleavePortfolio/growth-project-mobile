/**
 * LS round 1 on growth-project-mobile#1163: what a coach meets on the Programs tab, in the phone's own layout engine.
 * B1: on a 390 by 844 phone, with goals and New workout with AI shown, at least one whole program card is in view.
 * B2: a picked goal is still in sight after a look at Saved workouts or at Meal plans.
 * C1: an empty list that is read again by itself does not move the page on an iPhone.
 */
import React from "react";
import { Text } from "react-native";
import * as RN from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { buildPhonePage, phonePage, removePhonePage, type Frame, type Host } from "./ls1163PhonePage";

type Row = Record<string, unknown>;
const mockServer = { programs: [] as Row[], saved: [] as Row[], goals: [] as string[], hold: null as Promise<void> | null, answer: () => {} };
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: async (url: string, c?: { params?: Record<string, string> }) => {
    if (!url.startsWith("/v1/coach/programs")) return { data: [] };
    await mockServer.hold;
    const goal = c?.params?.goal_tag;
    const items = url.endsWith("saved-workouts") ? mockServer.saved : mockServer.programs.filter((p) => !goal || p.goal_tag === goal);
    return { data: { items, next_cursor: null, goal_tags: mockServer.goals } };
  } },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("@expo/vector-icons", () => {
  const { View: Box } = jest.requireActual("react-native");
  return { Ionicons: ({ size = 24 }: { size?: number }) => <Box style={{ width: size, height: size }} /> };
});
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: true }) }));
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, mwbAutosave: true, coachLessons: false } };
});
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({ __esModule: true, default: () => mockPhone }));
import ProgramsLibraryScreen from "../ProgramsLibraryScreen";

// The drawing's own programs (planning/MOCKUP3/K3/style-c, C_library), with a goal each.
const program = (over: Row): Row => ({
  id: String(over.name), description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 24, assigned_count: 38, package_count: 2,
  is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over,
});
const PROGRAMS = [
  program({ name: "Strength foundations", goal_tag: "Strength", description: "Four days, simple lifts, small jumps each week." }),
  program({ name: "Lean and strong", goal_tag: "Fat loss", weeks: 12, filled_days: 40, assigned_count: 21, package_count: 1, description: "Twelve weeks of steady lifting with short conditioning finishers." }),
  program({ name: "Spring reset", weeks: 4, days_per_week: 3, filled_days: 12, assigned_count: 100, package_count: 3 }),
];
const Stack = createNativeStackNavigator();
const Stub = () => <Text>stub</Text>;
let client: QueryClient;
let phone = { width: 390, height: 844, top: 47, bottom: 34, text: 1 };
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const open = async (over: Partial<typeof phone> = {}) => {
  phone = { width: 390, height: 844, top: 47, bottom: 34, text: 1, ...over };
  Object.assign(mockPhone, { width: phone.width, height: phone.height, fontScale: phone.text });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="ProgramsLibrary" component={ProgramsLibraryScreen} />
            <Stack.Screen name="ProgramEditor" component={Stub} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
};
const host = (n: unknown) => n as Host;
const above = (n: Host): Host[] => (n.parent ? [n.parent, ...above(n.parent)] : []);
const scroller = (n: Host) => above(n).find((p) => /ScrollView$/.test(p.type)) as Host;
const press = async (label: string) => { await fireEvent.press(screen.getAllByLabelText(label).find((n) => n.props.accessibilityState || n.props.accessibilityRole === "button") as never); await settle(); };
/** Every part of the page as the phone places it over the coach's tab bar (60 and the edge under it, CoachNavigator). */
const lay = (): Map<Host, Frame> => {
  const list = scroller(host(screen.getByRole("header", { name: /./ })));
  const page = list.parent as Host;
  return phonePage(page, { width: phone.width, height: phone.height - 60 - phone.bottom }, phone.text);
};
const frame = (all: Map<Host, Frame>, label: string | RegExp) => all.get(host(screen.getByLabelText(label))) as Frame;

beforeAll(buildPhonePage, 120000);
afterAll(removePhonePage);
beforeEach(() => {
  Object.assign(mockServer, { programs: PROGRAMS, saved: [], goals: ["Endurance", "Fat loss", "Strength"], hold: null });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

it("B1: the first program is whole over the button on a 390 by 844 phone, with goals and New workout with AI shown", async () => {
  await open();
  expect(screen.getByLabelText("New workout with AI")).toBeTruthy();
  const all = lay();
  const card = frame(all, /^Strength foundations/);
  const list = all.get(scroller(host(screen.getByLabelText(/^Strength foundations/)))) as Frame;
  expect(card.y + card.height).toBeLessThanOrEqual(list.y + list.height);
});

it.each(["Saved workouts", "Meal plans"])("B2: the picked goal is in sight after a look at %s", async (away) => {
  await open();
  const before = scroller(host(screen.getByLabelText("Goal Strength")));
  const first = frame(lay(), "Goal Strength");
  const x = Math.max(0, first.x + first.width + 24 - phone.width); // the coach slides the line until the goal is in sight
  const event = { nativeEvent: { contentOffset: { x, y: 0 }, contentSize: { width: 624, height: 44 }, layoutMeasurement: { width: 390, height: 44 } } };
  for (const name of ["scroll", "scrollEndDrag", "momentumScrollEnd"]) await fireEvent(before as never, name, event);
  await press("Goal Strength");
  if (away === "Saved workouts") { await press(away); await press("Programs"); }
  else {
    await fireEvent.press(screen.getByTestId("programs-tab-plans")); await settle();
    await fireEvent.press(screen.getByTestId("programs-tab-workouts")); await settle();
  }
  const goal = host(screen.getByLabelText("Goal Strength"));
  expect(goal.props.accessibilityState).toEqual({ selected: true });
  const line = scroller(goal);
  if (line === before) return; // the same line, still where the coach left it
  const all = lay();
  // The phone tells every part that asks where it stands; the page may then slide its line.
  const slid = jest.spyOn(RN.ScrollView.prototype as unknown as { scrollTo: (to: { x?: number }) => void }, "scrollTo");
  for (const [part, at] of all) {
    const over = part.parent && all.get(part.parent);
    if (typeof part.props.onLayout === "function") await fireEvent(part as never, "layout", { nativeEvent: { layout: { ...at, x: at.x - (over?.x ?? 0), y: at.y - (over?.y ?? 0) } } });
  }
  await settle();
  const offset = Number(slid.mock.calls.at(-1)?.[0]?.x ?? (line.props.contentOffset as { x?: number } | undefined)?.x ?? 0);
  const at = frame(all, "Goal Strength");
  expect({ left: at.x - offset >= 0, right: at.x - offset + at.width <= phone.width }).toEqual({ left: true, right: true });
});

it("C1: on an iPhone the page does not drop by the spinner's height when an empty list is read again by itself", async () => {
  Object.assign(mockServer, { programs: [], goals: [] });
  await open();
  const spins: unknown[] = [];
  const list = () => scroller(host(screen.getByRole("header", { name: "Programs" })));
  const wait = new Promise<void>((done) => { mockServer.hold = new Promise((go) => { mockServer.answer = () => { go(); done(); }; }); });
  await press("Saved workouts");
  spins.push((list().props.refreshControl as React.ReactElement<{ refreshing: boolean }>).props.refreshing);
  await act(async () => mockServer.answer());
  await wait;
  await settle();
  // RCTPullToRefreshViewComponentView.mm, beginRefreshingProgrammatically: `refreshing` set by the page moves the list down by the control's height.
  expect(spins).toEqual([false]);
});
