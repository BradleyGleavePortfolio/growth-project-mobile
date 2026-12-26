/**
 * Review seat LS, round 1, growth-project-mobile#1279: a copy that replaced the coach's own workout, whose answer was
 * lost, while the page's own read is still under way. When that read fails too, the page shows its failure card, the
 * sheet goes with it, and what it knew of the unsure press is gone: no Undo, no way back to the replaced workout.
 * The stand-in for the server is the one of copyWeekPage.test.tsx.
 */
import React from "react";
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

type Row = Record<string, unknown>;
type Ask = { url: string; body: Row; key?: string };
type Day = { week_index: number; day_index: number; plan_id: string };
const mockServer = {
  program: {} as Row & { days: Day[]; version: number; weeks: number },
  asks: [] as Ask[], reads: 0, readFails: false, copies: 0, done: new Map<string, unknown>(), before: [] as Day[],
  /** What the next writes meet, in turn: an error before the work, or "lost": the work is done and the answer is not. */
  next: [] as unknown[], hold: null as Promise<void> | null, slowRead: null as Promise<void> | null,
};
const mockOffline = () => Object.assign(new Error("Network Error"), { isAxiosError: true });
const mockRefused = (status: number, code?: string, message = "x") => ({ response: { status, data: { code, message } } });
/** The two routes as program-week-copy.ts answers them. */
async function mockPost(url: string, body: Row, config?: { headers: Record<string, string> }) {
  const key = config?.headers["Idempotency-Key"];
  mockServer.asks.push({ url, body, key });
  await mockServer.hold;
  const meets = mockServer.next.shift();
  if (meets && meets !== "lost") throw meets;
  const p = mockServer.program;
  let answer: Row = {};
  const copy = /\/weeks\/(\d+)\/copy$/.exec(url);
  if (copy) {
    // The server's own check (assertSlot, program-library.service.ts): a week outside the program.
    if (!mockServer.done.has(key ?? "") && [Number(copy[1]), ...(body.into as number[])].some((w) => w >= p.weeks)) throw mockRefused(400, "program_day_out_of_range", "Week 4 is outside this 2-week program.");
    if (!mockServer.done.has(key ?? "")) {
      mockServer.copies += 1;
      const into = body.into as number[];
      const week = p.days.filter((d) => d.week_index === Number(copy[1]));
      const stands = (w: number, d: Day) => p.days.find((x) => x.week_index === w && x.day_index === d.day_index);
      const [made, out] = [[] as Day[], new Set<Day>()];
      let kept = 0;
      for (const w of into) for (const d of week) {
        const there = stands(w, d);
        if (there && body.if_filled === "keep") { kept += 1; continue; }
        if (there) out.add(there);
        made.push({ ...d, week_index: w, plan_id: `copy${mockServer.copies}-${w}-${d.day_index}` });
      }
      if (made.length === 0) throw mockRefused(409, "copy_week_nothing");
      mockServer.before = p.days;
      mockServer.program = { ...p, version: p.version + 1, days: [...p.days.filter((d) => !out.has(d)), ...made] };
      mockServer.done.set(key ?? "", { version: p.version + 1, weeks: into.length, copied: made.length, replaced: out.size, kept });
    }
    answer = { program: mockServer.program, copy: mockServer.done.get(key ?? "") };
  } else if (/\/weeks\/copy\/undo$/.test(url)) {
    if (body.version !== p.version) throw mockRefused(409, "copy_undo_gone");
    mockServer.program = { ...p, version: p.version + 1, days: mockServer.before };
    answer = { program: mockServer.program };
  } else if (/duplicate$/.test(url)) answer = { ...p, id: "p2" };
  else answer = p;
  if (meets === "lost") throw mockOffline();
  return { data: answer };
}
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: async () => { mockServer.reads += 1; const slow = mockServer.slowRead; mockServer.slowRead = null; if (slow) await slow; if (mockServer.readFails) throw mockOffline(); return { data: mockServer.program }; },
    post: (u: string, b: Row, c?: never) => mockPost(u, b, c),
  },
  coachApi: {},
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
let mockAi = true;
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: mockAi, status: null }) }));
const mockNav = { navigate: jest.fn(), push: jest.fn() };
let mockBlur: (() => void) | undefined;
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNav,
  useFocusEffect: (run: () => (() => void) | undefined) => { const R = jest.requireActual("react"); R.useEffect(() => { mockBlur = run(); return mockBlur; }, [run]); },
}));

import ProgramEditorScreen from "../ProgramEditorScreen";
import { onPhone, type Part } from "../../../../testSupport/phoneScreen";

const NAMES = ["Upper body", "Full body A", "", "Full body B", "", "Full body C"];
const day = (week_index: number, day_index: number, over: Row = {}) => ({
  week_index, day_index, plan_id: `plan-${week_index}-${day_index}`, name: NAMES[day_index] || "Run", type: "strength", duration_estimate_minutes: 45, exercise_count: 5, updated_at: "x", ...over,
});
const fullWeek = (week: number) => [0, 1, 3, 5].map((d) => day(week, d));
const program = (weeks: number, days: Row[], over: Row = {}) => ({
  id: "p1", name: "Strength foundations", description: null, goal_tag: null, weeks, days_per_week: 4, filled_days: days.length, assigned_count: 2, package_count: 0, is_regime: false,
  regime_display_name: null, version: 7, can_edit: true, updated_at: "x", archived_at: null, packages: [], days, ...over,
}) as unknown as typeof mockServer.program;

let client: QueryClient;
const wasWindow = Dimensions.get("window");
const wasOs = Platform.OS;
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const press = async (label: string | RegExp) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };
const phone = (width: number, height: number, fontScale = 1) => Dimensions.set({ window: { width, height, scale: 2, fontScale }, screen: { width, height, scale: 2, fontScale } });
const show = async (p: typeof mockServer.program) => {
  mockServer.program = p;
  const Page = ProgramEditorScreen as unknown as React.ComponentType<Row>;
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}><Page route={{ params: { programId: "p1" } }} navigation={mockNav} /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
};
const open = async (p: typeof mockServer.program, week = 1) => {
  await show(p);
  for (let w = 1; w < week; w += 1) await press("Next week");
  await press(`Copy week ${week}`);
};
const reread = async (change: Partial<typeof mockServer.program>) => {
  mockServer.program = { ...mockServer.program, ...change };
  await act(async () => { await client.invalidateQueries(); });
  await settle();
};
const sheet = () => screen.queryByTestId("copy-week-sheet") !== null;
const tiles = () => screen.getAllByRole("checkbox").map((t) => String(t.props.accessibilityLabel));
const picked = () => tiles().filter((t) => / picked$/.test(t)).map((t) => Number(/\d+/.exec(t)?.[0]));
const copies = () => mockServer.asks.filter((a) => /\/copy$/.test(a.url));
const undos = () => mockServer.asks.filter((a) => /undo$/.test(a.url));
const main = () => screen.getByLabelText(/^(Copy into \d+ weeks?|Pick a week|Copying)$/);
const QUESTION = "If a day already has a workout";
const LOST = "The connection dropped. Tap again: it is never copied twice.";
const UNDONE = "Undone. The program is as it was.";

beforeEach(() => {
  Object.assign(mockServer, { asks: [], reads: 0, readFails: false, copies: 0, done: new Map(), before: [], next: [], hold: null, slowRead: null });
  mockAi = true;
  mockNav.navigate.mockClear();
  mockNav.push.mockClear();
  phone(390, 844);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); jest.useRealTimers(); Dimensions.set({ window: wasWindow, screen: wasWindow }); Platform.OS = wasOs; });

it("the page opens from the phone's own copy and its read is still under way; Replace it, the answer is lost, that read fails: the way back to the coach's own workout stays", async () => {
  let fail = () => {};
  mockServer.program = program(2, [day(0, 0), day(1, 0, { name: "Swim" })]);
  client.setQueryData(["coach", "programs", "detail", "p1"], mockServer.program);
  mockServer.slowRead = new Promise<void>((_done, no) => { fail = () => no(mockOffline()); });
  await show(mockServer.program);
  await press("Copy week 1");
  await press("Week 2, 1 workout");
  Object.assign(mockServer, { next: ["lost"], readFails: true });
  await fireEvent.press(main());
  await settle();
  expect([mockServer.copies, !!screen.queryByText(LOST)]).toEqual([1, true]);
  await act(async () => fail());
  await settle();
  mockServer.readFails = false; // the connection is back
  if (screen.queryByLabelText("Try again")) await press("Try again");
  if (sheet() && screen.queryByText(LOST)) { await fireEvent.press(main()); await settle(); }
  if (sheet()) await press("Close");
  if (!screen.queryByLabelText("Undo")) await press("Copy week 1");
  expect(!!screen.queryByLabelText("Undo")).toBe(true);
  await press("Undo");
  expect(!!screen.queryByLabelText("Week 2, Day 1: Swim, 5 exercises")).toBe(true);
});
