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

const own = (week: number, d: number, name = "Upper body", over: Row = {}) => day(week, d, { name, ...over });
const inWeek2 = () => mockServer.program.days.filter((d) => d.week_index === 1).map((d) => d.plan_id);
const lost = async (how: unknown) => { Object.assign(mockServer, { next: [how], readFails: true }); await fireEvent.press(main()); await settle(); };
const land = async () => { const a = mockServer.asks[0]; mockServer.next = []; await act(async () => { await mockPost(a.url, a.body, { headers: { "Idempotency-Key": a.key as string } }); }); mockServer.asks.pop(); };

describe("LO round 2: a lost answer, then a look", () => {
  const two = () => program(2, [own(0, 0), own(1, 0, "Swim")]);
  it("L1 the copy lands late, the sheet still open: tapped again, one copy, and Undo brings Swim back", async () => {
    await open(two()); await press("Week 2, 1 workout");
    mockServer.next = [mockOffline()]; await fireEvent.press(main()); await settle();
    expect([sheet(), !!screen.queryByText(LOST), mockServer.copies]).toEqual([true, true, 0]);
    await land();
    await fireEvent.press(main()); await settle();
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo"), new Set(mockServer.asks.map((a) => a.key)).size]).toEqual([1, false, true, 1]);
    await press("Undo");
    expect(inWeek2()).toEqual(["plan-1-0"]);
  });
  it("L2 the copy lands late, after the look that Close starts: Undo still brings Swim back", async () => {
    await open(two()); await press("Week 2, 1 workout");
    mockServer.next = [mockOffline()]; await fireEvent.press(main()); await settle();
    await press("Close");
    await land();
    await press("Copy week 1");
    if (sheet()) { await press(/^Week 2, 1 workout/); await fireEvent.press(main()); await settle(); }
    expect(mockServer.copies).toBe(1);
    await press("Undo");
    expect(inWeek2()).toEqual(["plan-1-0"]);
  });
  it("L3 the read fails in the sheet, at Close and at the next tap: then the line with Undo, one copy, one key", async () => {
    await open(two()); await press("Week 2, 1 workout");
    await lost("lost");
    expect(!!screen.queryByText(LOST)).toBe(true);
    await press("Close");
    expect([sheet(), !!screen.queryByText(/^Could not look whether the week was copied/)]).toEqual([false, true]);
    await press("Copy week 1");
    expect([sheet(), mockServer.copies]).toEqual([false, 1]);
    mockServer.readFails = false;
    await press("Copy week 1");
    expect([sheet(), mockServer.copies, !!screen.queryByLabelText("Undo"), new Set(mockServer.asks.map((a) => a.key)).size]).toEqual([false, 1, true, 1]);
    await press("Undo");
    expect(inWeek2()).toEqual(["plan-1-0"]);
  });
  it("L4 the page's own read fails too, the sheet is closed on it, Try again: the copy is not forgotten", async () => {
    let fail = () => {};
    mockServer.program = two();
    client.setQueryData(["coach", "programs", "detail", "p1"], mockServer.program);
    mockServer.slowRead = new Promise<void>((_d, no) => { fail = () => no(mockOffline()); });
    await show(mockServer.program);
    await press("Copy week 1"); await press("Week 2, 1 workout");
    await lost("lost");
    await act(async () => fail()); await settle();
    expect(sheet()).toBe(true);
    await press("Close");
    const page = [!!screen.queryByLabelText("Try again"), sheet()];
    mockServer.readFails = false;
    if (screen.queryByLabelText("Try again")) await press("Try again");
    if (!screen.queryByLabelText("Undo")) await press("Copy week 1");
    console.log("LO2 L4 after Close", JSON.stringify(page));
    expect([mockServer.copies, !!screen.queryByLabelText("Undo")]).toEqual([1, true]);
  });
  it("L5 it arrived, and another phone emptied the week: the look writes nothing and the sheet opens", async () => {
    await open(two()); await press("Week 2, 1 workout");
    await lost("lost"); await press("Close");
    mockServer.readFails = false;
    await reread({ version: 9, days: [own(0, 0)] as never });
    const asks = mockServer.asks.length;
    await press("Copy week 1");
    expect([mockServer.copies, inWeek2(), sheet(), mockServer.asks.length]).toEqual([1, [], true, asks]);
  });
  it("L6 it arrived, and another phone changed a day beside it: no Undo that would fail, nothing written, the sheet opens", async () => {
    await open(two()); await press("Week 2, 1 workout");
    await lost("lost"); await press("Close");
    mockServer.readFails = false;
    await reread({ version: 9, days: [...mockServer.program.days, own(1, 4, "Run")] as never });
    await press("Copy week 1");
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo"), inWeek2().length]).toEqual([1, true, false, 2]);
  });
  it("L7 Keep it, never arrived; the kept day is cleared and the free one filled by hand: the look writes nothing", async () => {
    await open(program(2, [own(0, 0), own(0, 1), own(1, 0, "Swim")])); await press("Week 2, 1 workout"); await press("Keep it");
    await lost(mockOffline()); await press("Close");
    mockServer.readFails = false;
    await reread({ version: 9, days: [own(0, 0), own(0, 1), own(1, 1, "Own", { plan_id: "own-new" })] as never });
    await press("Copy week 1");
    expect([mockServer.copies, inWeek2()]).toEqual([0, ["own-new"]]);
  });
  it("L8 the first press still runs on the server (409 without a code): not forgotten", async () => {
    await open(two()); await press("Week 2, 1 workout");
    await lost("lost");
    mockServer.readFails = false;
    mockServer.next = [mockRefused(409, undefined, "Request in progress")];
    await press("Close");
    console.log("LO2 L8 said", JSON.stringify(screen.queryAllByText(/^Could not look/).map((t) => t.props.children)));
    expect([sheet(), !!screen.queryByLabelText("Undo")]).toEqual([false, false]);
    await press("Copy week 1");
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo")]).toEqual([1, false, true]);
  });
  it("L9 the whole program: two taps are one, and after a failure the sheet works again", async () => {
    await open(program(4, fullWeek(0)));
    mockServer.next = [mockRefused(500)];
    const link = screen.getByLabelText("Copy the whole program");
    await Promise.all([fireEvent.press(link), fireEvent.press(link)]); await settle();
    expect([mockServer.asks.length, sheet()]).toEqual([1, false]);
    await press("Copy week 1"); await press("Copy into 3 weeks");
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo")]).toEqual([1, false, true]);
  });
  it("L10 every sentence of a copy and of an Undo that failed, as a coach reads it", async () => {
    const all: string[] = [];
    for (const [status, why] of [[500, "x"], [401, "x"], [429, "x"], [403, "x"], [404, "x"], [422, "Too many weeks."]] as const) {
      await open(two()); await press("Week 2, 1 workout");
      mockServer.next = [mockRefused(status, undefined, why)]; await fireEvent.press(main()); await settle();
      all.push(...screen.queryAllByText(/^Could not copy/).map((t) => String(t.props.children)));
      if (status < 500) { await fireEvent.press(main()); await settle(); }
      if (sheet()) { await fireEvent.press(main()); await settle(); }
      mockServer.next = [mockRefused(status, undefined, why)]; await press("Undo");
      all.push(...screen.queryAllByText(/^Could not undo/).map((t) => String(t.props.children)));
      await cleanup(); client.clear();
    }
    console.log("LO2 SENTENCES\n" + all.join("\n"));
    expect(all.length).toBe(12);
  });
});

describe("LO round 2: on the phone's own layout engine", () => {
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

  const words = (p: Part): string => (p.children ?? []).map((c) => (typeof c === "string" ? c : words(c))).join("");
  const free = (p: Part): Part => ({ ...p, props: { ...p.props, numberOfLines: undefined }, children: p.children?.map((c) => (typeof c === "string" ? c : free(c))) ?? null });
  const SIZES = [[320, 568], [320, 693], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 1.31, 1.35, 1.6, 2, 2.35, 3.1].map((t) => [w, h, t] as const));
  it.each(SIZES)("R %i by %i at %f: the longest refusals", async (width, height, text) => {
    phone(width, height, text);
    await open(program(52, [...fullWeek(0), day(1, 0)])); await press("Week 2, 1 workout");
    const bad: unknown[] = [];
    for (const [status, why] of [[404, "x"], [500, "x"], [422, "Each value in into must be an integer number, and the list may hold 51 weeks at most"]] as const) {
      mockServer.next = [mockRefused(status, undefined, why)]; await fireEvent.press(main()); await settle();
      const { all, id, label } = laid(width, height, text);
      const [box, button, link, help] = [id("copy-week-words"), label(/^Copy into 51 weeks$/), label(/^Copy the whole program$/), label(/^Contact support$/)];
      const content = all.find((p) => p.part === (box.part.children as Part[])[0])!;
      const said = all.find((p) => p.part.type === "Text" && /^Could not copy/.test(words(p.part)))!;
      // Every word lies inside what the box scrolls over.
      const reach = said.y >= content.y - 0.5 && said.y + said.height <= content.y + content.height + 0.5 && help.y + help.height <= content.y + content.height + 0.5;
      const whole = onPhone((find(tree(), (p) => p.type === "Modal")!.children as Part[]).map(free), { width, height, fontScale: text }).find((p) => p.part.type === "Text" && words(p.part) === "Copy into 51 weeks")!;
      const row = { status, box: [box.y, box.height], content: content.height, button: [button.y, button.height], link: link.y + link.height, edge: height - 34, reach, linesWanted: whole.height / (22 * Math.min(1.6, text)) };
      console.log("LO2 R", width, height, text, JSON.stringify(row));
      if (!reach || box.y + box.height > button.y + 0.5 || link.y + link.height > height - 34 + 0.5 || box.y < 0) bad.push(row);
    }
    if (text <= 2) expect(bad).toEqual([]);
  });
  it.each(SIZES)("W %i by %i at %f: a program of one week: the words of its button are whole", async (width, height, text) => {
    phone(width, height, text);
    await open(program(1, fullWeek(0)));
    const modal = find(tree(), (p) => p.type === "Modal")!;
    const at = (parts: Part[]) => onPhone(parts, { width, height, fontScale: text }).find((p) => p.part.type === "Text" && words(p.part) === "Change the length")!;
    const [is, wants] = [at(modal.children as Part[]), at((modal.children as Part[]).map(free))];
    console.log("LO2 W", width, height, text, JSON.stringify([is.width, is.height, wants.height]));
    if (text <= 2) expect(is.height).toBeCloseTo(wants.height, 0);
  });
});
