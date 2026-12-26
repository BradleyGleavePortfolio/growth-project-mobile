/**
 * COPY-WEEK-M: "Copy week 1" on a program's page, its sheet, the press, Undo, and where the phone's own layout engine puts
 * the parts. The real page and hooks over a stand-in for the routes of growth-project-backend#1426. The number in a name is
 * the point of the order.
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
  next: [] as unknown[], hold: null as Promise<void> | null,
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
        const named = (d as unknown as { name: string }).name;
        const name = /^Week \d+, Day \d+$/.test(named) ? `Week ${w + 1}, Day ${d.day_index + 1}` : named;
        made.push({ ...d, name, week_index: w, plan_id: `copy${mockServer.copies}-${w}-${d.day_index}` } as Day);
      }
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
    get: async () => { mockServer.reads += 1; if (mockServer.readFails) throw mockOffline(); return { data: mockServer.program }; },
    post: (u: string, b: Row, c?: never) => mockPost(u, b, c),
    /** One day filled, as program-library.service.ts does: the name that was sent, else "Week N, Day M". */
    put: async (url: string, body: Row) => {
      const [, w, d] = /days\/(\d+)\/(\d+)$/.exec(url)!.map(Number);
      mockServer.asks.push({ url, body });
      const p = mockServer.program;
      const made = { week_index: w, day_index: d, plan_id: `own-${w}-${d}-${p.version}`, name: (body.name as string) || `Week ${w + 1}, Day ${d + 1}`, type: "strength", duration_estimate_minutes: null, exercise_count: 0, updated_at: "x" };
      mockServer.program = { ...p, version: p.version + 1, days: [...p.days, made] };
      return { data: mockServer.program };
    },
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
  Object.assign(mockServer, { asks: [], reads: 0, readFails: false, copies: 0, done: new Map(), before: [], next: [], hold: null });
  mockAi = true;
  mockNav.navigate.mockClear();
  mockNav.push.mockClear();
  phone(390, 844);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: false } } });
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); jest.useRealTimers(); Dimensions.set({ window: wasWindow, screen: wasWindow }); Platform.OS = wasOs; });

const oneDay = (week: number, d: number, name = "Push") => day(week, d, { name });
const words = () => screen.queryAllByText(/.+/).map((t) => [t.props.children].flat(9).join(""));

describe("LO", () => {
  it("LO-1 Kim: a new workout, then its week into the others: each one is called after its own week", async () => {
    await show(program(4, []));
    await press("Week 1, Day 1: rest day, empty");
    await press("New workout");
    expect(mockServer.program.days).toHaveLength(1);
    await press("Copy week 1");
    await fireEvent.press(main());
    await settle();
    expect(copies()).toHaveLength(1);
    expect(mockServer.program.days.map((d) => `${d.week_index + 1}/${d.day_index + 1}: ${(d as unknown as { name: string }).name.replace(",", "")}`)).toEqual(["1/1: Week 1 Day 1", "2/1: Week 2 Day 1", "3/1: Week 3 Day 1", "4/1: Week 4 Day 1"]);
  });
  it("LO-2 Kim: twelve weeks, one filled: two taps, and Undo is on the page", async () => {
    await open(program(12, fullWeek(0)));
    await fireEvent.press(main());
    await settle();
    expect([copies().length, copies()[0].body, !!screen.queryByLabelText("Undo")]).toEqual([1, { into: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], if_filled: "keep" }, true]);
  });
  it("LO-3 a press that never arrived, the sheet closed, the coach fills that day anew: the look does not replace the new workout", async () => {
    await open(program(4, [oneDay(0, 0), oneDay(1, 0, "Swim"), oneDay(2, 0), oneDay(3, 0)]));
    await press("Week 2, 1 workout");
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    mockServer.readFails = false;
    // The day is cleared and made again, here or on another phone.
    await reread({ version: 9, days: [oneDay(0, 0), day(1, 0, { name: "Hours of work", plan_id: "own-new" }), oneDay(2, 0), oneDay(3, 0)] as never });
    const sent = copies().length;
    await press("Copy week 1");
    expect(mockServer.program.days.find((d) => d.week_index === 1)?.plan_id).toBe("own-new");
    expect([copies().length - sent, mockServer.copies]).toEqual([0, 0]);
  });
  it("LO-4 the same with empty weeks: the coach can still copy", async () => {
    await open(program(2, [oneDay(0, 0)]));
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    mockServer.readFails = false;
    await reread({ version: 9, days: [oneDay(0, 0), day(1, 0, { name: "Own", plan_id: "own-new" })] as never });
    mockServer.next = [mockRefused(409, "copy_week_nothing")];
    await press("Copy week 1");
    mockServer.next = [mockRefused(409, "copy_week_nothing")];
    await press("Copy week 1");
    expect(sheet()).toBe(true);
  });
  it.each([[375, 667], [390, 844]])("LO-5 %i by %i: Copy the whole program while it waits: a word of it is in sight", async (width, height) => {
    phone(width, height);
    await open(program(12, fullWeek(0)));
    let answer = () => {};
    mockServer.hold = new Promise((done) => { answer = done; });
    await press("Copy the whole program");
    const tree = [screen.toJSON()].flat() as unknown as Part[];
    const all = onPhone(tree, { width, height, fontScale: 1 });
    const said = all.filter((p) => p.part.type === "Text" && /Duplicating|Copying/.test((p.part.children ?? []).join("")));
    const at = said.map((p) => Math.round(p.y));
    answer();
    await settle();
    expect([said.length > 0, at.every((y) => y < height - 100), at]).toEqual([true, true, at]);
  });
  it("LO-6 a server without the route: one refusal in words, nothing lost, the page as it was", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [{ response: { status: 404, data: { statusCode: 404, message: "Cannot POST /api/v1/coach/programs/p1/weeks/0/copy", error: "Not Found" } } }];
    await fireEvent.press(main());
    await settle();
    expect([copies().length, picked(), mockServer.program.days.length]).toEqual([1, [2, 3, 4], 4]);
    expect(words().filter((w) => /^Could not/.test(w)).map((w) => w.replace(/[0-9A-Z]{8}/, "REF"))).toEqual(["SAY"]);
  });
  it("LO-7 the words of a 500 for the copy and for Undo", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockRefused(500), mockRefused(500)];
    await fireEvent.press(main());
    await settle();
    const one = words().filter((w) => /^Could not/.test(w));
    mockServer.next = [];
    await fireEvent.press(main());
    await settle();
    mockServer.next = [mockRefused(500)];
    await press("Undo");
    expect([...one, ...words().filter((w) => /^Could not/.test(w))].map((w) => w.replace(/[0-9A-Z]{8}/, "REF"))).toEqual(["SAY"]);
  });
  it("LO-8 two copies, and Undo takes back the second alone; then no Undo any more", async () => {
    await open(program(4, [...fullWeek(0), oneDay(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await press("Week 3, empty, picked");
    await press("Week 4, empty, picked");
    await fireEvent.press(main());
    await settle();
    await press("Copy week 2");
    await fireEvent.press(main());
    await settle();
    expect(copies().map((c) => [c.url.slice(-12), c.body])).toEqual([["weeks/0/copy", { into: [1], if_filled: "replace" }], ["weeks/1/copy", { into: [2, 3], if_filled: "keep" }]]);
    await press("Undo");
    expect([undos()[0].body, mockServer.program.days.filter((d) => d.week_index > 1).length, mockServer.program.days.filter((d) => d.week_index === 1).length, !!screen.queryByLabelText("Undo")]).toEqual([{ version: 9 }, 0, 4, false]);
  });
  it("LO-9 the same key and body after three lost answers, and one copy", async () => {
    await open(program(4, fullWeek(0)));
    for (let i = 0; i < 3; i += 1) {
      Object.assign(mockServer, { next: ["lost"], readFails: true });
      await fireEvent.press(main());
      await settle();
    }
    mockServer.readFails = false;
    await fireEvent.press(main());
    await settle();
    expect([new Set(copies().map((c) => JSON.stringify([c.key, c.body]))).size, mockServer.copies, !!screen.queryByLabelText("Undo")]).toEqual([1, 1, true]);
  });
});
