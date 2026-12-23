/** The Programs tab over a stand-in for its two list routes, for the LS cases of round 2: drawn, pressed and laid out as a phone does. */
import React from "react";
import { Dimensions, StyleSheet, Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { onPhone, type Part, type Placed } from "../../../../testSupport/phoneScreen";

export type Row = Record<string, unknown>;
export type Ask = Record<string, string> & { list: string };
export const mockServer = {
  programs: [] as Row[], saved: [] as Row[], goals: [] as string[], fail: null as unknown, failFrom: 0,
  hold: null as Promise<void> | null, asked: [] as Ask[],
};
export async function mockGet(url: string, config?: { params?: Record<string, string> }) {
  const p = config?.params ?? {};
  if (!url.startsWith("/v1/coach/programs")) return { data: [] };
  const list = url.endsWith("saved-workouts") ? "saved" : "programs";
  mockServer.asked.push({ list, ...p } as Ask);
  const hold = mockServer.hold;
  const [programs, saved] = [mockServer.programs, mockServer.saved];
  await hold;
  const from = Number(p.cursor ?? 0);
  if (mockServer.fail && from >= mockServer.failFrom) throw mockServer.fail;
  const has = (r: Row) => String(r.name).toLowerCase().includes((p.q ?? "").toLowerCase());
  const all = list === "saved" ? saved.filter(has)
    : programs.filter((r) => has(r) && !r.archived_at === (p.status !== "archived") && (!p.goal_tag || r.goal_tag === p.goal_tag));
  return { data: { items: all.slice(from, from + 50), next_cursor: from + 50 < all.length ? String(from + 50) : null, goal_tags: mockServer.goals } };
}
export const program = (over: Row = {}): Row => ({
  id: String(over.name ?? "p"), name: "Strength foundations", description: null, goal_tag: null, weeks: 6, days_per_week: 4, filled_days: 24,
  assigned_count: 38, package_count: 2, is_regime: false, regime_display_name: null, version: 1, can_edit: true, updated_at: "x", archived_at: null, ...over,
});
export const workout = (over: Row = {}): Row => ({ id: String(over.name ?? "w"), name: "Lower A", type: "strength", exercise_count: 6, duration_estimate_minutes: 45, ...over });
export const offline = Object.assign(new Error("Network Error"), { isAxiosError: true });
export const refused = (status: number) => ({ response: { status, data: {} } });

export const PHONES = { "390x844": [47, 34], "375x667": [20, 0], "360x640": [24, 0], "320x568": [20, 0] } as Record<string, [number, number]>;
export let phone = { width: 390, height: 844, top: 47, bottom: 34, text: 1 };
const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
export const nav = createNavigationContainerRef<Record<string, undefined>>();
const Stub = ({ route }: { route: { name: string; params?: object } }) => <Text>{`${route.name} ${JSON.stringify(route.params ?? {})}`}</Text>;
export const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
export const go = async (to: () => void) => { await act(async () => to()); await settle(); };
export const press = async (label: string | RegExp) => {
  const all = screen.getAllByLabelText(label);
  await fireEvent.press((all.find((n) => (n.props as Row).accessibilityRole === "button") ?? all[0]) as never);
  await settle();
};
export const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });

export async function open(Page: React.ComponentType, client: QueryClient, size = "390x844", text = 1) {
  const [width, height] = size.split("x").map(Number);
  const [top, bottom] = PHONES[size] ?? [24, 0];
  phone = { width, height, top, bottom, text };
  const window = { width, height, scale: 3, fontScale: text };
  Dimensions.set({ window, screen: window });
  const Tab = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ProgramsLibrary" component={Page} />
      {["ProgramForm", "ProgramEditor", "CoachWorkoutBuilder", "SupportInbox"].map((name) => <Stack.Screen key={name} name={name} component={Stub as never} />)}
    </Stack.Navigator>
  );
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav}>
          <Tabs.Navigator screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="Programs" component={Tab} options={{ tabBarAccessibilityLabel: "Programs tab", tabBarLabel: () => null }} />
            <Tabs.Screen name="Clients" component={Stub as never} options={{ tabBarAccessibilityLabel: "Clients tab", tabBarLabel: () => null }} />
          </Tabs.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

export type Host = Part & { parent: Host | null };
export const host = (n: unknown) => n as Host;
export const above = (n: Host): Host[] => (n.parent ? [n.parent, ...above(n.parent)] : []);
export const flat = (n: Part) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Row;
export const scroller = (n: unknown) => above(host(n)).find((p) => /ScrollView$/.test(p.type)) as Host;
export const words = (n: Part | string): string => (typeof n === "string" ? n : (n.children ?? []).map(words).join(""));
export const texts = (n: Part | string): Part[] => (typeof n === "string" ? [] : n.type === "Text" ? [n] : (n.children ?? []).flatMap(texts));

/** The page (list and foot) as the phone places it over the coach's tab bar (60 and the edge under it). */
export function lay(anchor: unknown = screen.getByRole("header", { name: /Programs|meal plans/ })): { at: (n: unknown) => Placed; all: Placed[]; page: Placed; list: Placed } {
  const list = scroller(anchor);
  const page = list.parent as Host;
  // phoneScreen copies a part with a spread, and a host of the test renderer keeps its props on its class: plain copies, each with its host.
  const from = new Map<Part, Host>();
  const plain = (n: Host): Part => {
    const copy: Part = { type: n.type, props: n.props, children: (n.children ?? []).map((c) => (typeof c === "string" ? c : plain(c as Host))) };
    from.set(copy, n);
    return copy;
  };
  const all = onPhone([plain(page)], { width: phone.width, height: phone.height - 60 - phone.bottom, fontScale: phone.text, insets: { top: phone.top, bottom: 0, left: 0, right: 0 } })
    .map((p) => ({ ...p, part: from.get(p.part) ?? p.part }));
  const at = (n: unknown) => {
    const found = all.find((p) => p.part === n);
    if (!found) throw new Error("not on the page");
    return found;
  };
  return { at, all, page: at(page), list: at(list) };
}
/** Words that do not fit the width their Text has: a phone breaks them by letters. */
export function broken(all: Placed[]): string[] {
  const jobs = all.filter((p) => p.part.type === "Text" && words(p.part).trim()).flatMap((p) => words(p.part).split(/[ \n]/).filter(Boolean).map((w) => ({ w, room: p.width, part: p.part })));
  const lone = jobs.map(({ w, part }): Part => ({ type: "View", props: { style: { width: 9000, flexDirection: "row", alignItems: "flex-start" } }, children: [{ type: "Text", props: { ...part.props, numberOfLines: undefined, style: { ...flat(part), flex: undefined, flexGrow: undefined, width: undefined, margin: 0, marginTop: 0 } }, children: [w] }] }));
  const wides = onPhone(lone, { width: 9000, height: 9000, fontScale: phone.text }).filter((p) => p.part.type === "Text").map((p) => p.width);
  return jobs.filter(({ room }, i) => wides[i] > room + 0.7).map(({ w }) => w);
}
/** Texts that lose words to their numberOfLines. */
export function cut(all: Placed[]): string[] {
  const capped = all.filter((p) => p.part.type === "Text" && p.part.props.numberOfLines);
  if (!capped.length) return [];
  const free = onPhone(capped.map((p): Part => ({ type: "View", props: { style: { width: p.width, flexDirection: "column" } }, children: [{ type: "Text", children: p.part.children, props: { ...p.part.props, numberOfLines: undefined, style: { ...flat(p.part), margin: 0, marginTop: 0 } } }] })), { width: 9000, height: 90000, fontScale: phone.text }).filter((p) => p.part.type === "Text");
  return capped.filter((p, i) => free[i].height > p.height + 1).map((p) => words(p.part));
}
