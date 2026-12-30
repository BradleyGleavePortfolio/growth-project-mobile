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
    if (!mockServer.done.has(key ?? "")) {
      const into = body.into as number[];
      const week = p.days.filter((d) => d.week_index === Number(copy[1]));
      const stands = (w: number, d: Day) => p.days.find((x) => x.week_index === w && x.day_index === d.day_index);
      const [made, out] = [[] as Day[], new Set<Day>()];
      let kept = 0;
      for (const w of into) for (const d of week) {
        const there = stands(w, d);
        if (there && body.if_filled === "keep") { kept += 1; continue; }
        if (there) out.add(there);
        // NAMED_BY_PLACE of program-week-copy.ts: a workout called after its place is called after its new one.
        const { name } = d as Day & { name?: string };
        const called = /^Week \d+, Day \d+$/.test(name ?? "") ? `Week ${w + 1}, Day ${d.day_index + 1}` : name;
        made.push(Object.assign({ ...d, week_index: w, plan_id: `copy${mockServer.copies + 1}-${w}-${d.day_index}` }, { name: called }));
      }
      if (made.length === 0) throw mockRefused(409, "copy_week_nothing");
      mockServer.copies += 1;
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
    get: async () => { mockServer.reads += 1; const slow = mockServer.slowRead; mockServer.slowRead = null; await slow; if (mockServer.readFails) throw mockOffline(); return { data: mockServer.program }; },
    post: (u: string, b: Row, c?: never) => mockPost(u, b, c),
    /** setDay of program-library.service.ts: the name that was sent, else "Week N, Day M". */
    put: async (url: string, body: Row) => {
      const [week, d] = (/days\/(\d+)\/(\d+)$/.exec(url) ?? []).slice(1).map(Number);
      const name = (body.name as string | undefined) ?? `Week ${week + 1}, Day ${d + 1}`;
      const made = { week_index: week, day_index: d, plan_id: `own-${week}-${d}`, name, type: "strength", duration_estimate_minutes: null, exercise_count: 0, updated_at: "x" };
      const p = mockServer.program;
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
import { drawn } from "../../../../testSupport/answers";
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
let mockN = 0; const mockDiffs: string[] = [];
const seenNow = () => JSON.stringify([screen.toJSON(), mockServer.asks.length, mockServer.reads, mockServer.copies, client.isFetching(), mockNav.push.mock.calls.length, mockNav.navigate.mock.calls.length]);
const settle = async () => {
  await drawn(client);
  const a = seenNow();
  await act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });
  const b = seenNow();
  await act(async () => { await new Promise((done) => setTimeout(done, 40)); });
  const c = seenNow();
  mockN += 1;
  if (a !== b) mockDiffs.push(`8 turns later: ${expect.getState().currentTestName}`);
  if (b !== c) mockDiffs.push(`40 ms after the 8 turns: ${expect.getState().currentTestName}`);
};
afterAll(() => { process.stdout.write(`\nLSCMP settles ${mockN}, different ${mockDiffs.length}\n${mockDiffs.join('\n')}\n`); expect([mockN > 300, mockDiffs]).toEqual([true, []]); });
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

describe("the button", () => {
  it("1: stands beside Ask Roman while the week on show has a workout, also without Ask Roman", async () => {
    await show(program(4, fullWeek(0)));
    const row = screen.getByLabelText("Ask Roman").parent?.parent;
    expect(screen.getByLabelText("Copy week 1").parent?.parent === row).toBe(true);
    await press("Next week");
    expect(!!screen.queryByLabelText(/^Copy week/)).toBe(false);
    mockAi = false;
    await press("Previous week");
    expect([!!screen.queryByLabelText("Copy week 1"), !!screen.queryByLabelText("Ask Roman")]).toEqual([true, false]);
  });
  it.each([["shared by another coach", { can_edit: false }], ["archived", { archived_at: "2026-12-01T00:00:00Z" }]])("1: not in a program that is %s", async (_what, over) => {
    await show(program(4, fullWeek(0), over));
    expect(!!screen.queryByLabelText(/^Copy week/)).toBe(false);
  });
});

describe("the sheet", () => {
  it("2: says the week, its workouts, a tile for each other week, the clients' line and the two ways on", async () => {
    await open(program(6, [...fullWeek(2), day(3, 0)]), 3);
    for (const words of ["4 workouts: Upper body, Full body A, B and C", "Into", "Clients already on this program keep their own copies. Change theirs from each client."]) expect(screen.getByText(words)).toBeTruthy();
    expect(tiles()).toEqual(["Week 4, 1 workout", "Week 5, empty, picked", "Week 6, empty, picked", "Week 1, empty", "Week 2, empty"]);
    expect(main().props.accessibilityLabel).toBe("Copy into 2 weeks");
  });
  it("3: the empty weeks after this one are picked; the question comes with a picked week that has a workout on such a day, and Replace it is chosen", async () => {
    await open(program(4, [...fullWeek(0), day(1, 0), day(1, 1), day(2, 6)]));
    expect([picked(), !!screen.queryByText(QUESTION)]).toEqual([[4], false]);
    await press("Week 3, 1 workout"); // on a day on which week 1 rests
    expect(!!screen.queryByText(QUESTION)).toBe(false);
    await press("Week 2, 2 workouts");
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(screen.getAllByRole("radio").map((r) => [r.props.accessibilityLabel, r.props.accessibilityState.checked])).toEqual([["Replace it", true], ["Keep it", false]]);
    expect(screen.getByText("2 workouts will be replaced.")).toBeTruthy();
    await press("Keep it");
    expect(screen.getByText("2 workouts stay as they are.")).toBeTruthy();
  });
  it("3: none is empty: none is picked and the button waits", async () => {
    await open(program(4, [0, 1, 2, 3].flatMap(fullWeek)));
    expect([picked(), main().props.accessibilityLabel, main().props.accessibilityState.disabled]).toEqual([[], "Pick a week", true]);
    await fireEvent.press(main());
    expect(mockServer.asks).toEqual([]);
  });
  it("4: All weeks after this from three later weeks on, None once all are picked; week 1 into the eleven after it is three taps", async () => {
    await open(program(12, [0, 1, 2].flatMap(fullWeek)));
    await press("All weeks after this");
    expect(picked()).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    await fireEvent.press(main());
    await settle();
    expect(copies()[0].body).toEqual({ into: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], if_filled: "replace" });
  });
  it("4: None takes all away; with two later weeks there is no such word", async () => {
    await open(program(4, fullWeek(0)));
    await press("None");
    expect([picked(), !!screen.queryByLabelText("All weeks after this")]).toEqual([[], true]);
    await fireEvent.press(screen.getByLabelText("Close"));
    await press("Next week");
    await reread({ days: [...fullWeek(0), ...fullWeek(1)] as never });
    await press("Copy week 2");
    expect(!!screen.queryByLabelText(/^(All weeks after this|None)$/)).toBe(false);
  });
  it("5: 52 weeks: every other week is there", async () => {
    await open(program(52, fullWeek(39)), 40);
    expect([tiles().length, tiles()[0], picked().length]).toEqual([51, "Week 41, empty, picked", 12]);
  });
  it("6: a program of one week says so and opens its length", async () => {
    await open(program(1, fullWeek(0)));
    expect(screen.getByText("This program has one week. Make it longer first.")).toBeTruthy();
    await press("Change the length");
    expect([mockNav.navigate.mock.calls, sheet()]).toEqual([[["ProgramForm", { programId: "p1" }]], false]);
  });
  it("9 (C3 of LO): after a tap on Copy the whole program the word there is Copying, and the sheet stays until the new program opens", async () => {
    let answer = () => {};
    await open(program(4, fullWeek(0)));
    mockServer.hold = new Promise((done) => { answer = done; });
    await press("Copy the whole program");
    const foot = () => screen.getAllByText("Copying").length;
    expect([sheet(), sheet() && foot(), mockNav.push.mock.calls.length]).toEqual([true, 1, 0]);
    expect(screen.getByLabelText("Copy into 3 weeks").props.accessibilityState.disabled).toBe(true);
    await press("Close");
    expect(sheet()).toBe(true);
    await act(async () => answer());
    await settle();
    expect([sheet(), mockNav.push.mock.calls, mockServer.asks.length]).toEqual([false, [["ProgramEditor", { programId: "p2" }]], 1]);
  });
  it("9: Copy the whole program that fails: the sheet goes and the page says it", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockRefused(500)];
    await press("Copy the whole program");
    expect([sheet(), !!screen.queryByText(/^Could not duplicate the program because/)]).toEqual([false, true]);
  });
  it("9: Copy the whole program is Duplicate, which stays on the page too", async () => {
    await open(program(4, fullWeek(0)));
    await press("Copy the whole program");
    expect(mockServer.asks).toEqual([{ url: "/v1/coach/programs/p1/duplicate", body: {}, key: expect.any(String) }]);
    expect([mockNav.push.mock.calls, sheet(), !!screen.queryByLabelText("Duplicate")]).toEqual([[["ProgramEditor", { programId: "p2" }]], false, true]);
  });
  it("11: a tile is a checkbox that says its week, its workouts and that it is picked", async () => {
    await open(program(4, [...fullWeek(0), day(3, 0), day(3, 1)]));
    const tile = () => screen.getByLabelText(/^Week 4/);
    expect([tile().props.accessibilityLabel, tile().props.accessibilityState]).toEqual(["Week 4, 2 workouts", { checked: false, disabled: false }]);
    await press(/^Week 4/);
    expect([tile().props.accessibilityLabel, tile().props.accessibilityState]).toEqual(["Week 4, 2 workouts, picked", { checked: true, disabled: false }]);
  });
});

describe("the press", () => {
  it("7: one request for ten taps; the button says Copying and Back waits; then the sheet is gone and the page stands on the first copied week, with the new days", async () => {
    let answer = () => {};
    await open(program(4, [...fullWeek(0), ...fullWeek(1)]));
    mockServer.hold = new Promise((done) => { answer = done; });
    // Ten taps in one moment, before the button can be drawn anew.
    const tap = main().props.onClick as (e: object) => void;
    await act(async () => { for (let i = 0; i < 10; i += 1) tap({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });
    expect([main().props.accessibilityLabel, main().props.accessibilityState.disabled]).toEqual(["Copying", true]);
    await fireEvent(screen.getByTestId("copy-week"), "requestClose");
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(screen.getByLabelText("Copy the whole program"));
    expect(sheet()).toBe(true);
    await act(async () => answer());
    await settle();
    expect(mockServer.asks).toEqual([{ url: "/v1/coach/programs/p1/weeks/0/copy", body: { into: [2, 3], if_filled: "keep" }, key: expect.any(String) }]);
    expect(sheet()).toBe(false);
    expect(screen.getByLabelText("Week 3, Day 1: Upper body, 5 exercises")).toBeTruthy();
    expect(screen.getByText("Week 1 copied into 2 weeks.")).toBeTruthy();
  });
  /** The copy arrives, its answer does not, and the program cannot be read either. */
  const lose = async (p: typeof mockServer.program) => {
    await open(p);
    if (screen.queryByLabelText("Week 2, 1 workout")) await press("Week 2, 1 workout");
    Object.assign(mockServer, { next: ["lost"], readFails: true });
    await fireEvent.press(main());
    await settle();
  };
  it("7: a lost answer: the program is read, and a copy that stands shows its line without another tap", async () => {
    await open(program(4, [...fullWeek(0), day(1, 0)]));
    mockServer.next = ["lost"];
    await fireEvent.press(main());
    await settle();
    expect([sheet(), !!screen.queryByText("Week 1 copied into 2 weeks."), mockServer.copies]).toEqual([false, true, 1]);
    expect(copies()[1]).toEqual(copies()[0]);
  });
  it("7: lost and not to be read: only this choice is offered, with the same body and key, and it is one copy", async () => {
    await lose(program(4, fullWeek(0)));
    expect([!!screen.queryByText(LOST), picked(), !!screen.queryByLabelText("Contact support")]).toEqual([true, [2, 3, 4], false]);
    await press(/^Week 4/);
    await press("None");
    await press("Copy the whole program");
    expect([picked(), screen.getByLabelText(/^Week 4/).props.accessibilityState, copies().length, mockServer.asks.length]).toEqual([[2, 3, 4], { checked: true, disabled: true }, 1, 1]);
    mockServer.readFails = false;
    await reread({}); // the connection is back and the page reads: the copy stands already
    expect([picked(), !!screen.queryByText(QUESTION)]).toEqual([[2, 3, 4], false]);
    await fireEvent.press(main());
    await settle();
    expect(copies()[1]).toEqual(copies()[0]);
    expect([mockServer.copies, sheet(), !!screen.queryByText("Week 1 copied into 3 weeks.")]).toEqual([1, false, true]);
  });
  it("7, 8: lost, closed, and the week asked for again: the first copy is found before another is offered, and Undo brings back the coach's own workout", async () => {
    await lose(program(4, [...fullWeek(0), day(1, 0, { name: "Swim" })]));
    await press("Close");
    expect([sheet(), !!screen.queryByText(/^Could not look whether the week was copied: /)]).toEqual([false, true]);
    await press("Copy week 1"); // still no connection: nothing is offered
    expect(sheet()).toBe(false);
    mockServer.readFails = false;
    await press("Copy week 1");
    expect([sheet(), !!screen.queryByText("Week 1 copied into 3 weeks."), mockServer.copies]).toEqual([false, true, 1]);
    await press("Undo");
    expect([!!screen.queryByText(UNDONE), !!screen.queryByLabelText("Week 2, Day 1: Swim, 5 exercises")]).toEqual([true, true]);
  });
  it("7: closed after a press that did not arrive: the page reads the program, and the sheet opens anew", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockOffline()];
    await fireEvent.press(main());
    await settle();
    const reads = mockServer.reads;
    await press("Close");
    expect([sheet(), mockServer.reads > reads, !!screen.queryByTestId("program-copied")]).toEqual([false, true, false]);
    await press("Copy week 1");
    expect([sheet(), !!screen.queryByText(LOST), screen.getByLabelText(/^Week 4/).props.accessibilityState.disabled]).toEqual([true, false, false]);
  });
  it("7: the first press still runs on the server: said, and the same key again", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockOffline(), mockRefused(409, undefined, "Request in progress")];
    for (const words of [LOST, "It is still copying. Tap again in a moment: it is never copied twice."]) {
      await fireEvent.press(main());
      await settle();
      expect(screen.getByText(words)).toBeTruthy();
    }
    await fireEvent.press(main());
    await settle();
    expect([new Set(copies().map((c) => c.key)).size, mockServer.copies]).toEqual([1, 1]);
  });
  it("7: another choice after a refusal has a key of its own", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockRefused(409, "copy_week_nothing")];
    await fireEvent.press(main());
    await settle();
    await press(/^Week 4/);
    await fireEvent.press(main());
    await settle();
    expect(copies().map((c) => c.body.into)).toEqual([[1, 2, 3], [1, 2]]);
    expect(copies()[0].key).not.toBe(copies()[1].key);
  });
  it("8: with Keep it, a week that is full already is not counted, and the page stands on the one that got the workouts", async () => {
    await open(program(3, [...fullWeek(0), ...fullWeek(1), day(2, 0)]));
    await press("Week 2, 4 workouts");
    await press("Week 3, 1 workout");
    await press("Keep it");
    await fireEvent.press(main());
    await settle();
    expect(copies()[0].body).toEqual({ into: [1, 2], if_filled: "keep" });
    expect(screen.getByText("Week 1 copied into 1 week. 5 filled days were kept.")).toBeTruthy();
    expect(screen.getByLabelText("Week 3, Day 2: Full body A, 5 exercises")).toBeTruthy();
  });
  it("7: a week that another phone filled meanwhile is not replaced without a question", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.program = { ...mockServer.program, days: [...mockServer.program.days, day(1, 0, { name: "Swim" })] };
    await fireEvent.press(main());
    await settle();
    expect(screen.getByText("Week 1 copied into 3 weeks. 1 filled day was kept.")).toBeTruthy();
    expect(screen.getByLabelText("Week 2, Day 1: Swim, 5 exercises")).toBeTruthy();
  });
  it.each([
    [400, "copy_week_target", "Pick at least one other week to copy into."], [409, "copy_week_empty", "This week has no workouts to copy."],
    [409, "copy_week_nothing", "Every day is filled already, so nothing was copied."], [400, "program_day_out_of_range", "That day is outside this program. Add weeks first."],
    [409, "program_archived", "This program is archived. Restore it first, then edit or assign it."],
    [403, "program_read_only", "This program belongs to another coach on your team. Duplicate it to make your own editable copy."],
    [404, "program_not_found", "This program no longer exists or is not shared with you. Go back to the library to pick another."],
  ])("10: refused with %i %s: the sentence at the button, and what was picked stays", async (status, code, words) => {
    await open(program(4, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    await press("Keep it");
    mockServer.next = [mockRefused(status, code)];
    await fireEvent.press(main());
    await settle();
    expect(screen.getByText(words)).toBeTruthy();
    expect([picked(), screen.getByLabelText("Keep it").props.accessibilityState.checked, main().props.accessibilityLabel]).toEqual([[2, 3, 4], true, "Copy into 3 weeks"]);
  });
  it("10: Contact support closes the sheet first", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockRefused(500)];
    await fireEvent.press(main());
    await settle();
    await press("Contact support");
    expect([sheet(), mockNav.navigate.mock.calls]).toEqual([false, [["SupportInbox"]]]);
  });
  it("10: the program was made shorter elsewhere: after the refusal its weeks are the new ones", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.program = { ...mockServer.program, weeks: 2 };
    mockServer.next = [mockRefused(409, "copy_week_nothing")];
    await fireEvent.press(main());
    await settle();
    expect(tiles()).toEqual(["Week 2, empty, picked"]);
  });
});

describe("a lost answer (review round 1)", () => {
  const oneDay = (week: number, d: number, name = "Upper body") => day(week, d, { name });
  it("B1 of LS: the page opens from the phone's own copy and its read is still under way; Replace it, the answer is lost, that read fails: the way back to the coach's own workout stays", async () => {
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
  it("LO-3: a press that never arrived, the sheet closed, the coach fills that day anew: the look does not replace the new workout", async () => {
    await open(program(4, [oneDay(0, 0), oneDay(1, 0, "Swim"), oneDay(2, 0), oneDay(3, 0)]));
    await press("Week 2, 1 workout");
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    mockServer.readFails = false;
    // The day is cleared and made again, here or on another phone.
    await reread({ version: 9, days: [oneDay(0, 0), day(1, 0, { name: "Hours of work", plan_id: "own-new" }), oneDay(2, 0), oneDay(3, 0)] as never });
    await press("Copy week 1");
    expect(mockServer.program.days.find((d) => d.week_index === 1)?.plan_id).toBe("own-new");
    expect([mockServer.copies, sheet()]).toEqual([0, true]);
  });
  it("LO-4: the same with empty weeks: the coach can still copy", async () => {
    await open(program(2, [oneDay(0, 0)]));
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    mockServer.readFails = false;
    await reread({ version: 9, days: [oneDay(0, 0), day(1, 0, { name: "Own", plan_id: "own-new" })] as never });
    await press("Copy week 1");
    expect(sheet()).toBe(true);
  });

  const planAt = (week: number, d: number) => mockServer.program.days.find((x) => x.week_index === week && x.day_index === d)?.plan_id ?? null;
  /** "Replace it" over Swim. No answer, and neither the read in the sheet nor the one that Close starts finds the copy: only then the press comes to the server. */
  const late = async () => {
    await open(program(2, [oneDay(0, 0), oneDay(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    mockServer.next = [mockOffline()];
    await fireEvent.press(main());
    await settle();
    await press("Close");
    const { url, body, key } = copies()[0];
    await act(async () => { await mockPost(url, body, { headers: { "Idempotency-Key": key as string } }); });
    await press("Copy week 1");
  };
  /** What a coach does when the sheet opens again. */
  const again = async () => { if (!sheet()) return; await press("Week 2, 1 workout"); await fireEvent.press(main()); await settle(); };
  it("L2 of LO: a copy that lands after the look of Close is found before another one is offered: one copy", async () => {
    await late();
    expect([sheet(), !!screen.queryByLabelText("Undo")]).toEqual([false, true]);
    await again();
    expect(mockServer.copies).toBe(1);
  });
  it("LS2-6: a copy that lands after the look of Close: Undo brings back the coach's own workout, not the first copy", async () => {
    await late();
    await again();
    await press("Undo");
    expect(planAt(1, 0)).toBe("plan-1-0");
  });
  /** The press never arrives, the look of Close cannot read, and the days are others when "Copy week 1" is tapped again. */
  const never = async (days: unknown[]) => {
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    mockServer.readFails = false;
    await reread({ version: 9, days: days as never });
    await press("Copy week 1");
  };
  it("L7 of LO: Keep it never arrived, the kept day is cleared and the free one filled by hand: the look writes nothing", async () => {
    await open(program(2, [oneDay(0, 0), oneDay(0, 1), oneDay(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await press("Keep it");
    await never([oneDay(0, 0), oneDay(0, 1), day(1, 1, { name: "Own", plan_id: "own-new" })]);
    expect([mockServer.copies, mockServer.program.days.filter((d) => d.week_index === 1).map((d) => d.plan_id)]).toEqual([0, ["own-new"]]);
  });
  it("LS2-1: the same, and the sheet opens on what is there", async () => {
    await open(program(2, [oneDay(0, 0), oneDay(0, 1), oneDay(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await press("Keep it");
    await never([oneDay(0, 0), oneDay(0, 1), day(1, 1, { name: "Own", plan_id: "own-1" })]);
    expect([mockServer.copies, planAt(1, 0), planAt(1, 1), sheet()]).toEqual([0, null, "own-1", true]);
  });
  it("LS2-2: never arrived, week 2 is filled by hand and week 1 has one more day: the look writes nothing", async () => {
    await open(program(2, [oneDay(0, 0)]));
    await never([oneDay(0, 0), oneDay(0, 4, "New"), day(1, 0, { name: "Own", plan_id: "own-1" })]);
    expect([mockServer.copies, planAt(1, 0), planAt(1, 4), sheet()]).toEqual([0, "own-1", null, true]);
  });
});

describe("the names in the copied weeks (review LO round 1, B1)", () => {
  const names = () => mockServer.program.days.map((d) => (d as Day & { name: string }).name.replace(",", ""));
  it("B1: a workout from New workout in week 1, copied into weeks 2 to 4: no copy is called Week 1", async () => {
    await show(program(4, []));
    await press("Week 1, Day 1: rest day, empty");
    await press("New workout");
    await press("Copy week 1");
    await press("Copy into 3 weeks");
    expect(names()).toEqual(["Week 1 Day 1", "Week 2 Day 1", "Week 3 Day 1", "Week 4 Day 1"]);
  });
  it("B1: a name of the coach's own stays the same in each week", async () => {
    await open(program(3, [day(0, 0)]));
    await press("Copy into 2 weeks");
    expect(names()).toEqual(["Upper body", "Upper body", "Upper body"]);
  });
});

describe("Undo", () => {
  const copied = async (p = program(4, [...fullWeek(0), day(1, 0, { name: "Swim" })])) => {
    await open(p);
    await press("Week 2, 1 workout");
    await fireEvent.press(main());
    await settle();
  };
  const LINE = "Week 1 copied into 3 weeks.";

  it("8: sends the version of the answer, brings the days back and says so for six seconds", async () => {
    await copied();
    expect(screen.getByLabelText("Week 2, Day 1: Upper body, 5 exercises")).toBeTruthy();
    jest.useFakeTimers({ doNotFake: ["setImmediate", "queueMicrotask", "nextTick"] });
    await fireEvent.press(screen.getByLabelText("Undo"));
    await act(async () => { await jest.advanceTimersByTimeAsync(50); });
    expect(undos()).toEqual([{ url: "/v1/coach/programs/p1/weeks/copy/undo", body: { version: 8 }, key: undefined }]);
    expect([!!screen.queryByText(UNDONE), !!screen.queryByLabelText("Undo"), !!screen.queryByLabelText("Week 2, Day 1: Swim, 5 exercises")]).toEqual([true, false, true]);
    await act(async () => { await jest.advanceTimersByTimeAsync(5800); });
    expect(!!screen.queryByText(UNDONE)).toBe(true);
    await act(async () => { await jest.advanceTimersByTimeAsync(300); });
    expect(!!screen.queryByText(UNDONE)).toBe(false);
  });
  it("8: the line stays through other weeks, and goes when the program changes, here or on another phone, and when the coach leaves", async () => {
    await copied();
    await press("Next week");
    expect(screen.getByText(LINE)).toBeTruthy();
    await reread({ version: 9 });
    expect(!!screen.queryByText(LINE)).toBe(false);
    await cleanup();
    await copied();
    await act(async () => mockBlur?.());
    expect(!!screen.queryByText(LINE)).toBe(false);
  });
  it("8: with Keep it, the days that were left", async () => {
    await open(program(3, [...fullWeek(0), day(1, 0), day(2, 0), day(2, 1)]));
    await press("Week 2, 1 workout");
    await press("Week 3, 2 workouts");
    await press("Keep it");
    await fireEvent.press(main());
    await settle();
    expect(copies()[0].body).toEqual({ into: [1, 2], if_filled: "keep" });
    expect(screen.getByText("Week 1 copied into 2 weeks. 3 filled days were kept.")).toBeTruthy();
  });
  it("8: a workout of the copy was changed on another phone: the server's sentence, and no Undo any more", async () => {
    await copied();
    mockServer.next = [mockRefused(409, "copy_undo_gone")];
    await press("Undo");
    expect(screen.getByText("The program was changed after the copy, so it cannot be undone in one step.")).toBeTruthy();
    expect([!!screen.queryByText(LINE), !!screen.queryByLabelText("Undo")]).toEqual([false, false]);
  });
  it("8: the answer of an Undo that arrived is lost: the program tells it", async () => {
    await copied();
    mockServer.next = ["lost"];
    await press("Undo");
    expect([!!screen.queryByText(UNDONE), undos().length]).toEqual([true, 1]);
  });
  it("8: lost, and the program cannot be read either: said, and the next press finds it undone", async () => {
    await copied();
    Object.assign(mockServer, { next: ["lost"], readFails: true });
    await fireEvent.press(screen.getByLabelText("Undo"));
    // The page's own read fails as well; that is today's page of a failed read, and the line waits under it.
    await settle();
    mockServer.readFails = false;
    if (screen.queryByLabelText("Try again")) await press("Try again");
    expect(!!screen.queryByLabelText("Undo")).toBe(false); // the version moved: nothing to take back any more
    expect(!!screen.queryByText(LINE)).toBe(false);
  });
  it("8: an Undo that did not arrive can be pressed again", async () => {
    await copied();
    mockServer.next = [mockOffline()];
    await press("Undo");
    expect([!!screen.queryByText("The connection dropped. Tap Undo again."), !!screen.queryByText(LINE)]).toEqual([true, true]);
    await press("Undo");
    expect(screen.getByText(UNDONE)).toBeTruthy();
  });
  it("11: the line is read when it comes: by the live region, and said once more on an iPhone when the sheet is gone", async () => {
    Platform.OS = "ios";
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await copied();
    expect(screen.getByText(LINE).props.accessibilityLiveRegion).toBe("polite");
    await act(async () => { await new Promise((done) => setTimeout(done, 650)); });
    expect(say.mock.calls).toContainEqual([LINE]);
  });
});

describe("on a phone: where React Native's own layout engine puts the parts", () => {
  const SIZES = [[320, 568], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((text) => [w, h, text] as const));
  const find = (parts: (Part | string)[], is: (p: Part) => boolean): Part | undefined => {
    for (const p of parts) { if (typeof p === "string") continue; const one = is(p) ? p : find(p.children ?? [], is); if (one) return one; }
    return undefined;
  };
  const tree = () => [screen.toJSON()].flat() as unknown as Part[];
  const NAME60 = "Full body strength and conditioning for busy working parents";
  const laid = (width: number, height: number, text: number) => {
    const all = onPhone(find(tree(), (p) => p.type === "Modal")?.children as Part[], { width, height, fontScale: text });
    const id = (testID: string) => all.find((p) => p.part.props.testID === testID)!;
    const label = (is: RegExp) => all.find((p) => is.test(String(p.part.props.accessibilityLabel)))!;
    return { all, id, label };
  };
  const checkAll = (all: ReturnType<typeof laid>["all"], width: number) => {
    for (const p of all.filter(({ part }) => /^(button|checkbox|radio)$/.test(String(part.props.accessibilityRole)) && part.props.accessibilityLabel !== "Close")) expect([p.part.props.accessibilityLabel, p.height >= 43.9]).toEqual([p.part.props.accessibilityLabel, true]);
    for (const p of all.filter(({ part }) => part.type === "Text" && [...(part.children ?? []).join("")].length > 1)) {
      expect([p.part.children, p.x >= 23.5, p.x + p.width <= width - 23.5]).toEqual([p.part.children, true, true]);
      expect(p.part.props.numberOfLines === 1 && !/^(Copy into|Pick a|Copying)/.test((p.part.children ?? []).join(""))).toBe(false);
    }
  };

  it.each(SIZES)("5: %i by %i, text at %f: twelve weeks and a filled one: the button stays in sight and the weeks scroll over it", async (width, height, text) => {
    phone(width, height, text);
    await open(program(12, [...fullWeek(0).map((d, i) => (i ? d : { ...d, name: NAME60 })), day(1, 0)]));
    await press("Week 2, 1 workout");
    const { all, id, label } = laid(width, height, text);
    const [button, scroll, foot, link] = [label(/^Copy into 11 weeks$/), id("copy-week-scroll"), id("copy-week-foot"), label(/^Copy the whole program$/)];
    const words = id("copy-week-words");
    expect([button.y >= foot.y, button.height >= 54, link.y + link.height <= height - 34, scroll.height >= 100, words.y - (scroll.y + scroll.height) < 13]).toEqual([true, true, true, true, true]);
    checkAll(all, width);
    expect(all.find((p) => p.part.type === "Text" && (p.part.children ?? []).join("") === "Copy into 11 weeks")?.part.props.numberOfLines).toBe(2); // never dots
    // A tile's words stand on one line each, inside it.
    for (const tile of all.filter((p) => p.part.props.accessibilityRole === "checkbox")) {
      const own = onPhoneWords(tile.part).filter((p) => (p.children ?? []).join("").length > 2); // the ring's number and the sign have their own size
      for (const p of all.filter((x) => own.includes(x.part))) expect([p.x >= tile.x + 2, p.x + p.width <= tile.x + tile.width - 2, p.height <= 18 * text + 1.5]).toEqual([true, true, true]);
    }
  });
  const onPhoneWords = (part: Part): Part[] => (part.type === "Text" ? [part] : (part.children ?? []).flatMap((c) => (typeof c === "string" ? [] : onPhoneWords(c))));

  it.each(SIZES)("6 (N1 of LO, C3 of LS): %i by %i, text at %f: a program of one week: the words of its button take a second line, never dots", async (width, height, text) => {
    phone(width, height, text);
    await open(program(1, fullWeek(0)));
    const { all, label } = laid(width, height, text);
    const [button, link] = [label(/^Change the length$/), label(/^Copy the whole program$/)];
    const words = all.find((p) => p.part.type === "Text" && (p.part.children ?? []).join("") === "Change the length")!;
    expect([words.part.props.numberOfLines, words.y >= button.y, words.y + words.height <= button.y + button.height, link.y + link.height <= height - 34]).toEqual([2, true, true, true]);
    checkAll(all, width);
  });

  it("5: 52 weeks at 320 wide with text at 200 percent: every week is there, inside the edges, and the button in sight", async () => {
    phone(320, 568, 2);
    await open(program(52, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    const { all, label, id } = laid(320, 568, 2);
    expect(all.filter((p) => p.part.props.accessibilityRole === "checkbox")).toHaveLength(51);
    checkAll(all, 320);
    expect(label(/^Copy into 51 weeks$/).y).toBeGreaterThanOrEqual(id("copy-week-foot").y);
  });

  it.each(SIZES)("7, 10: %i by %i, text at %f: a lost answer and a refusal stand at the button, whole in sight", async (width, height, text) => {
    phone(width, height, text);
    await open(program(12, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    for (const [meets, words] of [[mockOffline(), LOST], [mockRefused(409, "copy_week_nothing"), "Every day is filled already, so nothing was copied."]] as const) {
      mockServer.next = [meets];
      await fireEvent.press(main());
      await settle();
      const { all, label, id } = laid(width, height, text);
      const said = all.find((p) => p.part.type === "Text" && (p.part.children ?? []).join("") === words)!;
      const button = label(/^Copy into 11 weeks$/);
      expect([said.y >= id("copy-week-words").y, said.y + said.height <= button.y, button.y + button.height < height - 34]).toEqual([true, true, true]);
    }
  });

  it.each(SIZES)("10 (C6 of LS): %i by %i, text at %f: with the longest refusals both buttons stay on the phone, and the words have the room above them", async (width, height, text) => {
    phone(width, height, text);
    await open(program(12, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    for (const status of [404, 500, 401]) {
      mockServer.next = [mockRefused(status)];
      await fireEvent.press(main());
      await settle();
      const { all, label } = laid(width, height, text);
      const said = all.find((p) => p.part.type === "Text" && /^Could not copy this week/.test((p.part.children ?? []).join("")))!;
      const [button, link] = [label(/^Copy into 11 weeks$/), label(/^Copy the whole program$/)];
      expect([status, button.height >= 54, button.y > 0, link.y + link.height <= height - 34]).toEqual([status, true, true, true]);
      if (text < 2) expect([status, said.y + said.height <= button.y]).toEqual([status, true]); // whole, without a scroll
      else {
        const words = all.find((p) => p.part.props.testID === "copy-week-words")!;
        expect([status, words.y + words.height <= button.y, words.height >= 120, words.part.type]).toEqual([status, true, true, "RCTScrollView"]);
      }
    }
  });

  it.each(SIZES)("8: %i by %i, text at %f: the line's words and Undo have their room under the green top", async (width, height, text) => {
    phone(width, height, text);
    await open(program(4, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    await press("Keep it");
    await fireEvent.press(main());
    await settle();
    const all = onPhone(tree(), { width, height, fontScale: text });
    const at = (is: (p: Part) => boolean) => all.find(({ part }) => is(part))!;
    const [box, undo] = [at((p) => p.props.testID === "program-copied"), at((p) => p.props.accessibilityLabel === "Undo")];
    const words = at((p) => p.type === "Text" && (p.children ?? []).join("") === "Week 1 copied into 3 weeks. 1 filled day was kept.");
    expect([box.x, box.x + box.width, undo.height >= 44, undo.width >= 44, undo.x + undo.width <= box.x + box.width - 16, words.width >= (text > 1.3 ? 180 : 140)]).toEqual([24, width - 24, true, true, true, true]);
    expect(undo.y >= words.y + words.height - 0.5 || undo.x >= words.x + words.width).toBe(true);
    expect(StyleSheet.flatten(words.part.props.style as never)).toMatchObject({ fontSize: 14 });
    // Without Undo beside them the words stand in the middle of their box.
    await press("Undo");
    const then = onPhone(tree(), { width, height, fontScale: text });
    const [card, undone] = [(p: Part) => p.props.testID === "program-copied", (p: Part) => p.type === "Text" && (p.children ?? []).join("") === UNDONE].map((is) => then.find(({ part }) => is(part))!);
    expect(Math.abs(card.y + card.height / 2 - (undone.y + undone.height / 2))).toBeLessThan(1);
  });
});
