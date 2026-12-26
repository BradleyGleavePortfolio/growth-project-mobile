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

const say = (what: string, v: unknown) => console.log(`LS1279 ${what}: ${JSON.stringify(v)}`);
const texts = () => screen.root ? screen.queryAllByText(/\S/).map((t) => [t.props.children].flat(9).filter((c: unknown) => typeof c === "string" || typeof c === "number").join("")) : [];
const own = (week: number, d: number, name = "Own work") => ({ ...day(week, d, { name }), plan_id: `own-${week}-${d}` }) as never as Day;
const put = (days: Day[], version: number) => { mockServer.program = { ...mockServer.program, days, version }; };

describe("LS attack", () => {
  it("B1: the page opens from the phone's own copy and its read is still under way; Replace it, the answer is lost, that read fails: the way back to the coach's own workout stays", async () => {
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
    say("B1 when the first read fails", [sheet(), texts()]);
    mockServer.readFails = false; // the connection is back
    if (screen.queryByLabelText("Try again")) await press("Try again");
    say("B1 back", [sheet(), texts()]);
    if (sheet() && screen.queryByText(LOST)) { await fireEvent.press(main()); await settle(); }
    if (sheet()) await press("Close");
    if (!screen.queryByLabelText("Undo")) await press("Copy week 1");
    say("B1 end", [sheet(), texts()]);
    expect(!!screen.queryByLabelText("Undo")).toBe(true);
    await press("Undo");
    expect(!!screen.queryByLabelText("Week 2, Day 1: Swim, 5 exercises")).toBe(true);
  });
  it("A1: replace, the answer lost, and a read of the page that was under way fails: what the coach has once the connection is back", async () => {
    await open(program(2, [day(0, 0), day(1, 0, { name: "Swim" })]));
    await press("Week 2, 1 workout");
    Object.assign(mockServer, { next: ["lost"], readFails: true });
    await fireEvent.press(main());
    await settle();
    expect(!!screen.queryByText(LOST)).toBe(true);
    await act(async () => { await client.invalidateQueries(); }); // the read of the focus, or any other one of this program
    await settle();
    say("A1 while it fails", [sheet(), texts()]);
    mockServer.readFails = false;
    if (screen.queryByLabelText("Try again")) await press("Try again");
    say("A1 back", [sheet(), texts()]);
    expect(mockServer.copies).toBe(1); // the coach's own workout is replaced on the server
    // Either the line with Undo stands, or the sheet still holds this one choice.
    expect(!!screen.queryByLabelText("Undo") || !!screen.queryByText(LOST)).toBe(true);
  });
  it("A1b: and after that, Close and Copy week 1 again: is there a way back to Swim", async () => {
    await open(program(2, [day(0, 0), day(1, 0, { name: "Swim" })]));
    await press("Week 2, 1 workout");
    Object.assign(mockServer, { next: ["lost"], readFails: true });
    await fireEvent.press(main());
    await settle();
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    mockServer.readFails = false;
    if (screen.queryByLabelText("Try again")) await press("Try again");
    if (sheet()) await press("Close");
    if (!screen.queryByLabelText("Undo")) await press("Copy week 1");
    say("A1b", [sheet(), texts()]);
    expect(!!screen.queryByLabelText("Undo")).toBe(true);
  });
  it("A2: replace that never arrived, closed, the look fails; the coach makes that day by hand; Copy week 1 writes nothing by itself", async () => {
    await open(program(2, [day(0, 0), day(1, 0, { name: "Swim" })]));
    await press("Week 2, 1 workout");
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    expect(mockServer.copies).toBe(0);
    mockServer.readFails = false;
    put([day(0, 0) as never, own(1, 0)], 9); // cleared, and a new one made: two versions
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    expect(!!screen.queryByLabelText("Copy week 1")).toBe(true);
    await press("Copy week 1");
    say("A2", [sheet(), copies().map((c) => c.body), mockServer.program.days.map((d) => d.plan_id), texts()]);
    expect([mockServer.copies, mockServer.program.days.some((d) => d.plan_id === "own-1-0")]).toEqual([0, true]);
  });
  it("A3: keep that never arrived, closed, the look fails; the coach fills those days by hand; Copy week still opens", async () => {
    await open(program(3, [day(0, 0)]));
    await press(/^Week 3/);
    Object.assign(mockServer, { next: [mockOffline()], readFails: true });
    await fireEvent.press(main());
    await settle();
    await press("Close");
    mockServer.readFails = false;
    put([day(0, 0) as never, own(1, 0)], 8);
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    await press("Copy week 1");
    const first = [sheet(), texts()];
    await press("Copy week 1");
    say("A3", [first, sheet()]);
    expect(sheet()).toBe(true);
  });
  it("A4: made shorter on another phone, with the server's own refusal: the weeks are the new ones", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.program = { ...mockServer.program, weeks: 2, version: 8 };
    await fireEvent.press(main());
    await settle();
    say("A4", [tiles(), texts()]);
    expect(tiles()).toEqual(["Week 2, empty, picked"]);
  });
  it("A5: the page read an old copy: a week that was suggested as empty turns out full while the sheet is open", async () => {
    await open(program(4, fullWeek(0)));
    await reread({ days: [...fullWeek(0), ...fullWeek(1)] as never, version: 9 });
    say("A5", [tiles(), screen.queryAllByRole("radio").map((r) => [r.props.accessibilityLabel, r.props.accessibilityState.checked]), main().props.accessibilityLabel, texts()]);
    expect(picked()).toEqual([3, 4]);
  });
  it("A6: a server without the route: the words, and nothing lost", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [{ response: { status: 404, data: { statusCode: 404, message: "Cannot POST /v1/coach/programs/p1/weeks/0/copy", error: "Not Found", request_id: "abcdef12-3456" } } }];
    await fireEvent.press(main());
    await settle();
    say("A6", [sheet(), texts()]);
    expect([sheet(), picked(), mockServer.copies]).toEqual([true, [2, 3, 4], 0]);
  });
  it("A7: another phone filled a whole week meanwhile: the line counts the weeks that got a workout", async () => {
    await open(program(4, fullWeek(0)));
    put([...mockServer.program.days, ...(fullWeek(1) as never as Day[])], 8);
    await fireEvent.press(main());
    await settle();
    say("A7", texts());
    expect(!!screen.queryByText("Week 1 copied into 2 weeks. 4 filled days were kept.")).toBe(true);
  });
  it("A8: replace, and another phone filled one more day than was shown: said", async () => {
    await open(program(3, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    expect(!!screen.queryByText("1 workout will be replaced.")).toBe(true);
    put([...mockServer.program.days, own(2, 0), own(2, 1), own(1, 1)], 10);
    await fireEvent.press(main());
    await settle();
    say("A8", [mockServer.program.days.map((d) => d.plan_id), texts()]);
    expect(texts().some((t) => /replaced|kept/.test(t))).toBe(true);
  });
  it("A9: Undo with a key pressed twice, then a third time after a new copy: only the newest copy goes", async () => {
    await open(program(3, [...fullWeek(0), day(1, 0, { name: "Swim" })]));
    await fireEvent.press(main()); await settle(); // into week 3 alone
    await press("Next week").catch(() => undefined);
    const undo = screen.getByLabelText("Undo").props.onClick as (e: object) => void;
    await act(async () => { for (let i = 0; i < 5; i += 1) undo({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });
    await settle();
    say("A9", [undos(), texts()]);
    expect([undos().length, mockServer.program.days.map((d) => d.plan_id)]).toEqual([1, ["plan-0-0", "plan-0-1", "plan-0-3", "plan-0-5", "plan-1-0"]]);
  });
  it("A10: the coach is on another page when the answer comes: no old line with Undo waits on the way back", async () => {
    let answer = () => {};
    await open(program(3, fullWeek(0)));
    mockServer.hold = new Promise((done) => { answer = done; });
    await fireEvent.press(main());
    await act(async () => mockBlur?.());
    await act(async () => answer());
    await settle();
    say("A10", [sheet(), !!screen.queryByLabelText("Undo")]);
  });
  it("A11: how long the coach is held when nothing answers", async () => {
    await open(program(3, fullWeek(0)));
    mockServer.hold = new Promise(() => {});
    await fireEvent.press(main());
    await press("Close");
    say("A11", [sheet(), main().props.accessibilityLabel]);
    expect(sheet()).toBe(true);
  });
});

describe("LS layout", () => {
  const LONG: [string, unknown][] = [
    ["404 without the route", { response: { status: 404, data: { message: "Cannot POST /x", error: "Not Found" } } }],
    ["500", mockRefused(500)],
    ["401", mockRefused(401)],
    ["429", mockRefused(429)],
    ["program_read_only", mockRefused(403, "program_read_only")],
    ["program_not_found", mockRefused(404, "program_not_found")],
    ["copy_week_nothing", mockRefused(409, "copy_week_nothing")],
    ["lost", mockOffline()],
  ];
  const find = (parts: (Part | string)[], is: (p: Part) => boolean): Part | undefined => {
    for (const p of parts) { if (typeof p === "string") continue; const one = is(p) ? p : find(p.children ?? [], is); if (one) return one; }
    return undefined;
  };
  it.each([[320, 568], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((t) => [w, h, t] as const)))("L1: %i by %i, text at %f: every refusal at the button, the button on the phone", async (width, height, text) => {
    phone(width, height, text);
    const out: unknown[] = [];
    for (const [what, meets] of LONG) {
      await open(program(4, [...fullWeek(0), day(1, 0)]));
      mockServer.next = [meets];
      mockServer.readFails = what === "lost";
      await fireEvent.press(main());
      await settle();
      mockServer.readFails = false;
      const tree = [screen.toJSON()].flat() as unknown as Part[];
      const modal = find(tree, (p) => p.type === "Modal");
      if (!modal) { out.push([what, "no sheet"]); await cleanup(); client.clear(); continue; }
      const all = onPhone(modal.children as Part[], { width, height, fontScale: text });
      const foot = all.find((p) => p.part.props.testID === "copy-week-foot")!;
      const button = all.find((p) => /^Copy into/.test(String(p.part.props.accessibilityLabel)))!;
      const scroll = all.find((p) => p.part.props.testID === "copy-week-scroll")!;
      const link = all.find((p) => /^Copy the whole/.test(String(p.part.props.accessibilityLabel)))!;
      const ok = button.y + button.height <= height && foot.y >= height * 0.1 - 1;
      out.push([what, ok ? "ok" : "OFF", { foot: Math.round(foot.y), scroll: Math.round(scroll.height), button: Math.round(button.y), link: Math.round(link.y + link.height), height }]);
      await cleanup(); client.clear();
    }
    say(`L1 ${width}x${height} ${text}`, out);
    expect(out.filter((o) => (o as string[])[1] === "OFF")).toEqual([]);
  });
});
