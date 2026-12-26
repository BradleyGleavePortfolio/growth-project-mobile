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

describe("LS2: the look after a lost answer", () => {
  const one = (week: number, d: number, name = "Upper body", over: Row = {}) => day(week, d, { name, ...over });
  const at = (w: number, d: number) => mockServer.program.days.find((x) => x.week_index === w && x.day_index === d)?.plan_id ?? null;
  /** Pressed, never arrived, the read fails too, the sheet closed: the look fails as well and the press stays unsure. */
  const never = async (meets: unknown = mockOffline()) => {
    Object.assign(mockServer, { next: [meets], readFails: true });
    await fireEvent.press(main());
    await settle();
    expect(!!screen.queryByText(LOST)).toBe(true);
    await press("Close");
    mockServer.readFails = false;
  };
  it("LS2-1: Keep it never arrived; the kept day was emptied and the free one filled by hand: the look writes nothing", async () => {
    await open(program(2, [one(0, 0), one(0, 1), one(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await press("Keep it");
    await never();
    await reread({ version: 9, days: [one(0, 0), one(0, 1), one(1, 1, "Own", { plan_id: "own-1" })] as never });
    await press("Copy week 1");
    expect([mockServer.copies, at(1, 0), at(1, 1), sheet()]).toEqual([0, null, "own-1", true]);
  });
  it("LS2-2: never arrived; the coach filled week 2 by hand and gave week 1 one more day: the look writes nothing", async () => {
    await open(program(2, [one(0, 0)]));
    await never();
    await reread({ version: 10, days: [one(0, 0), one(0, 4, "New"), one(1, 0, "Own", { plan_id: "own-1" })] as never });
    await press("Copy week 1");
    expect([mockServer.copies, at(1, 0), at(1, 4), sheet()]).toEqual([0, "own-1", null, true]);
  });
  it.each([["429", mockRefused(429)], ["401", mockRefused(401)], ["409 that still runs", mockRefused(409)], ["500", mockRefused(500)], ["no answer", mockOffline()]])("LS2-3: arrived; two reads fail, then the look's own request meets %s: the copy is not forgotten, once only, and Undo brings Swim back", async (_what, meets) => {
    await open(program(2, [one(0, 0), one(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await never("lost");
    mockServer.readFails = true;
    if (screen.queryByLabelText("Copy week 1")) await press("Copy week 1"); // the second read fails
    expect(sheet()).toBe(false);
    mockServer.readFails = false;
    if (!screen.queryByLabelText("Copy week 1")) await press(/^Try again$/);
    if (!screen.queryByLabelText("Undo")) {
      mockServer.next = [meets];
      await press("Copy week 1");
      expect([sheet(), !!screen.queryByText(/^Could not look whether the week was copied/)]).toEqual([false, true]);
      await press("Copy week 1");
    }
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo")]).toEqual([1, false, true]);
    expect(copies().slice(1).every((a) => a.body.if_filled === "keep" && a.key === copies()[0].key)).toBe(true);
    await press("Undo");
    expect(at(1, 0)).toBe("plan-1-0");
  });
  it("LS2-4: arrived; another phone empties the copied day: no line that cannot be taken back, the sheet opens on what is there, nothing written", async () => {
    await open(program(3, [one(0, 0), one(0, 1), one(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await never("lost");
    await reread({ version: 9, days: mockServer.program.days.filter((d) => !(d.week_index === 1 && d.day_index === 0)) });
    await press("Copy week 1");
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo"), tiles()]).toEqual([1, true, false, ["Week 2, 1 workout", "Week 3, 2 workouts"]]);
  });
  it("LS2-5: arrived; another phone changes a workout elsewhere: no line, the sheet opens, one copy", async () => {
    await open(program(3, [one(0, 0), one(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    await press("Week 3, empty, picked");
    await never("lost");
    await reread({ version: 9, days: [...mockServer.program.days, one(2, 6, "Else")] as never });
    await press("Copy week 1");
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo")]).toEqual([1, true, false]);
  });
  it("LS2-6: the press comes to the server only after the look (late): what the coach meets next", async () => {
    await open(program(2, [one(0, 0), one(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    mockServer.next = [mockOffline()];
    await fireEvent.press(main());
    await settle();
    const first = copies()[0];
    await press("Close"); // the look reads: not there
    await mockPost(first.url, first.body, { headers: { "Idempotency-Key": first.key! } }); // now it comes
    await press("Copy week 1");
    await press("Week 2, 1 workout");
    await fireEvent.press(main());
    await settle();
    const line = !!screen.queryByLabelText("Undo");
    if (line) await press("Undo");
    console.log(`LS2-6 copies ${mockServer.copies} line ${line} after undo ${at(1, 0)}`);
    expect(at(1, 0)).toBe("plan-1-0");
  });
  it("LS2-7: the read of the page fails twice under the open sheet, before and after the press: the sheet stays and the copy gets its line", async () => {
    await open(program(2, [one(0, 0), one(1, 0, "Swim")]));
    await press("Week 2, 1 workout");
    mockServer.readFails = true;
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    expect([sheet(), picked()]).toEqual([true, [2]]);
    mockServer.next = ["lost"];
    await fireEvent.press(main());
    await settle();
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    expect([sheet(), !!screen.queryByText(LOST)]).toEqual([true, true]);
    mockServer.readFails = false;
    await fireEvent.press(main());
    await settle();
    expect([mockServer.copies, sheet(), !!screen.queryByLabelText("Undo")]).toEqual([1, false, true]);
  });
});

describe("LS2: Copy the whole program", () => {
  it("LS2-8: ten taps are one request, Back waits; refused: the sheet goes and the page says it in words", async () => {
    let answer = () => {};
    await open(program(4, fullWeek(0)));
    mockServer.hold = new Promise((done) => { answer = done; });
    mockServer.next = [mockRefused(429)];
    const link = screen.getByLabelText("Copy the whole program");
    for (let i = 0; i < 10; i += 1) void fireEvent.press(link);
    await settle();
    await act(async () => { screen.getByTestId("copy-week").props.onRequestClose?.(); });
    expect([sheet(), mockServer.asks.length]).toEqual([true, 1]);
    await act(async () => answer());
    await settle();
    expect([sheet(), mockNav.push.mock.calls.length, !!screen.queryByText(/^Could not duplicate the program: too many/)]).toEqual([false, 0, true]);
    await press("Copy week 1");
    expect([sheet(), !!screen.queryByLabelText("Copying")]).toEqual([true, false]);
  });
});

describe("LS2: large text", () => {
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

  const textOf = (p: Part): string => (p.children ?? []).map((c) => (typeof c === "string" ? c : textOf(c))).join("");
  const free = (p: Part): Part => ({ ...p, props: { ...p.props, numberOfLines: undefined }, children: (p.children ?? []).map((c) => (typeof c === "string" ? c : free(c))) });
  const LONG = "each value in into must not be greater than 51; if_filled must be one of the following values: replace, keep; property week should not exist; into must contain no more than 51 elements; into must be an array";
  it.each([[320, 568], [375, 667], [390, 844]].flatMap(([w, h]) => [1.353, 1.786, 2, 2.143].map((text) => [w, h, text] as const)))("LS2-9: %i by %i, text at %f: each refusal: both buttons on the phone, all words in the part that scrolls", async (width, height, text) => {
    phone(width, height, text);
    await open(program(12, [...fullWeek(0), day(1, 0)]));
    await press("Week 2, 1 workout");
    const out: unknown[] = [];
    for (const meets of [mockRefused(404), mockRefused(500), mockRefused(401), mockRefused(403), mockRefused(422, undefined, LONG), mockRefused(409, "copy_week_nothing"), mockOffline()]) {
      mockServer.next = [meets];
      await fireEvent.press(main());
      await settle();
      const { all, id, label } = laid(width, height, text);
      const [button, link, words, list] = [label(/^Copy into 11 weeks$/), label(/^Copy the whole program$/), id("copy-week-words"), id("copy-week-scroll")];
      const inside = all.filter((p) => p.part.type === "Text" && /^(Could not|The connection|Every day|Contact support|Sign in)/.test(textOf(p.part)));
      const end = Math.max(...inside.map((p) => p.y + p.height));
      out.push([(meets as { response?: { status: number } }).response?.status ?? "lost", Math.round(list.height), Math.round(words.height), Math.round(end - words.y), Math.round(height - 34 - link.y - link.height)]);
      expect([button.y > 0, words.y + words.height <= button.y, link.y + link.height <= height - 34, words.part.type]).toEqual([true, true, true, "RCTScrollView"]);
    }
    console.log(`LS2-9 ${width}x${height} ${text} [status, list, words shown, words whole, room under the link] ${JSON.stringify(out)}`);
  });
  it.each([[320, 568, 1], [320, 568, 1.3], [320, 568, 2], [375, 667, 2]])("LS2-10: %i by %i, text at %f: a program of one week: the words of its button have their room", async (width, height, text) => {
    phone(width, height, text);
    await open(program(1, fullWeek(0)));
    const raw = (find(tree(), (p) => p.type === "Modal")?.children as Part[]);
    const all = onPhone(raw.map(free), { width, height, fontScale: text });
    const word = all.find((p) => p.part.type === "Text" && textOf(p.part) === "Change the length")!;
    console.log(`LS2-10 ${width} ${text}: ${word.width} by ${word.height}`);
    expect(word.height).toBeLessThan(22 * Math.min(text, 1.6) + 2); // one line; the button has numberOfLines 1
  });
});
