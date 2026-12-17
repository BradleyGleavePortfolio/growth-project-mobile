/**
 * LO-COACH-PAGES-FIX-M-1 lens probe (throwaway, never merged): the Workout editor's two
 * search lines under React Query's real states (the app's query defaults), the Name row
 * cases and the goal chip cases. The harness is coachPagesFixM's, with the real
 * useExerciseSearch over a mocked exerciseLibraryApi.search.
 */
import React from "react";
import fs from "fs";
import path from "path";
import {
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { TestInstance } from "test-renderer";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryClient as appQueryClient } from "../../../services/queryClient";
import { layout, lightTokens, radius } from "../../../theme/tokens";
import { useTheme } from "../../../theme/ThemeProvider";
import { coachCodesApi, type CoachCode } from "../../../api/coachCodesApi";
import CoachCodesScreen from "../CoachCodesScreen";
import CoachSetupScreen from "../setup/CoachSetupScreen";
import ProgramFormScreen from "../programs/ProgramFormScreen";
import { Chip, SmallButton } from "../programs/ProgramUi";
import { ProfileSection } from "../settings/ProfileSection";
import { makeStyles as makeSettingsStyles } from "../settings/styles";
import { describeError } from "../../../lib/coachSetup/errors";

// ─── Mocks (one set for the five pages) ──────────────────────────────────────

// Icons render as host views that keep their name and size, so a case can read them.
jest.mock("@expo/vector-icons", () => {
  const R = jest.requireActual("react");
  const { View: V } = jest.requireActual("react-native");
  const Icon = (p: { name: string; size?: number; color?: string }) =>
    R.createElement(V, {
      testID: `icon-${p.name}`,
      iconSize: p.size,
      iconColor: p.color,
    });
  Icon.glyphMap = {};
  return {
    Ionicons: Icon,
    MaterialIcons: Icon,
    Feather: Icon,
    MaterialCommunityIcons: Icon,
  };
});

jest.mock("../../../api/coachCodesApi", () => {
  const actual = jest.requireActual("../../../api/coachCodesApi");
  return {
    ...actual,
    coachCodesApi: {
      list: jest.fn(),
      signups: jest.fn(),
      create: jest.fn(),
      rotate: jest.fn(),
      revoke: jest.fn(),
    },
  };
});
jest.mock("../InviteCodesScreen", () => () => null);
jest.mock("react-native-view-shot", () => ({
  captureRef: jest.fn().mockResolvedValue("file:///tmp/qr.png"),
}));
jest.mock("expo-sharing", () => ({
  shareAsync: jest.fn().mockResolvedValue(undefined),
  isAvailableAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock("../../../components/coach/setup/GetPaidPanel", () => {
  const { Text: T } = jest.requireActual("react-native");
  return () => <T testID="get-paid-panel">Get paid panel</T>;
});
jest.mock("../../../components/coach/setup/InviteShareCard", () => {
  const { Text: T } = jest.requireActual("react-native");
  return () => <T testID="invite-share-card">Invite card</T>;
});

const mockAiStatus = jest.fn();
jest.mock("../../../api/aiBuilderApi", () => ({
  ...jest.requireActual("../../../api/aiBuilderApi"),
  aiBuilderApi: {
    getStatus: (...a: unknown[]) => mockAiStatus(...a),
    propose: jest.fn(),
    apply: jest.fn(),
    discard: () => Promise.resolve({ status: "rejected" }),
  },
}));
const mockSearchApi = jest.fn();
jest.mock("../../../api/exerciseLibraryApi", () => ({
  exerciseLibraryApi: {
    getById: jest.fn().mockRejectedValue(new Error("no catalog in this test")),
    search: (...a: unknown[]) => mockSearchApi(...a),
  },
}));
jest.mock("../../../config/featureFlags", () => ({
  __esModule: true,
  featureFlags: new Proxy({}, { get: (_t, k) => k === "mwbAutosave" }),
  isFeatureEnabled: (k: string) => k === "mwbAutosave",
}));
jest.mock("../../client/wearables/components/useReduceMotion", () => ({
  __esModule: true,
  useReduceMotion: () => false,
}));

const mockGoBack = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
let mockRouteParams: { planId?: string } = {};
jest.mock("@react-navigation/native", () => ({
  __esModule: true,
  useRoute: () => ({ name: "CoachWorkoutBuilder", params: mockRouteParams }),
  useNavigation: () => ({
    goBack: mockGoBack,
    replace: mockReplace,
    navigate: mockNavigate,
    addListener: jest.fn(() => jest.fn()),
    setOptions: jest.fn(),
    canGoBack: () => true,
  }),
}));

const mockCreatePlan = jest.fn();
jest.mock("../../../hooks/useWorkoutBuilder", () => ({
  __esModule: true,
  useWorkoutPlan: () => ({
    data: undefined,
    refetch: jest.fn().mockResolvedValue({}),
  }),
  useCreateWorkoutPlan: () => ({
    mutateAsync: mockCreatePlan,
    isPending: false,
  }),
  useUpdateWorkoutPlan: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useSetWorkoutExercises: () => ({
    mutateAsync: jest.fn().mockResolvedValue(undefined),
    isPending: false,
  }),
  useAssignWorkoutPlan: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock("../../../api/workoutAutosaveApi", () => {
  class WorkoutAutosaveApiError extends Error {}
  return {
    __esModule: true,
    WorkoutAutosaveApiError,
    workoutAutosaveApi: { autosave: jest.fn(), undo: jest.fn() },
    AUTOSAVE_DEBOUNCE_MS: 800,
  };
});
jest.mock("../../../storage/autosaveMirror", () => ({
  __esModule: true,
  writeAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  readAutosaveMirror: jest.fn().mockResolvedValue(null),
  clearAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  clearAutosaveMirrorIfKey: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@tanstack/react-query", () => {
  const actual = jest.requireActual("@tanstack/react-query");
  return {
    ...actual,
    __esModule: true,
    useQueryClient: () => ({
      invalidateQueries: jest.fn().mockResolvedValue(undefined),
      setQueryData: jest.fn(),
      getQueryData: jest.fn(),
    }),
  };
});

jest.mock("../../../services/sentry", () => ({ captureError: jest.fn() }));
const mockCreateProgram = jest.fn();
jest.mock("../../../api/programsApi", () => ({
  ...jest.requireActual("../../../api/programsApi"),
  programsApi: {
    create: (...a: unknown[]) => mockCreateProgram(...a),
    update: jest.fn(),
    assign: jest.fn(),
  },
}));
jest.mock("../../../hooks/usePrograms", () => ({
  programKeys: {
    all: ["programs"],
    list: () => ["programs", "list"],
    detail: (id: string) => ["programs", id],
  },
  useProgram: () => ({
    data: undefined,
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
  useAssignableClients: () => ({ data: [], isLoading: false }),
  useInvalidatePrograms: () => jest.fn(),
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

type Style = Record<string, unknown>;
const flat = (s: unknown): Style =>
  (StyleSheet.flatten(s as StyleProp<ViewStyle>) ?? {}) as Style;
const num = (v: unknown): number => (typeof v === "number" ? v : 0);
const topOf = (s: Style): number =>
  num(s.paddingTop ?? s.paddingVertical ?? s.padding) +
  num(s.marginTop ?? s.marginVertical ?? s.margin);

/** The room above a row: every top padding and margin on it and on the host views above it. */
function roomAbove(el: TestInstance): number {
  let sum = 0;
  for (let n: TestInstance | null = el; n; n = n.parent) {
    if (typeof n.type === "string") sum += topOf(flat(n.props.style));
  }
  return sum;
}

function hostAncestors(el: TestInstance): TestInstance[] {
  const out: TestInstance[] = [];
  for (let n: TestInstance | null = el.parent; n; n = n.parent)
    if (typeof n.type === "string") out.push(n);
  return out;
}

const DEVICES = [
  { os: "ios" as const, top: 47 },
  { os: "android" as const, top: 28 },
];

function withInsets(top: number, ui: React.ReactElement) {
  return (
    <SafeAreaInsetsContext.Provider
      value={{ top, bottom: 34, left: 0, right: 0 }}
    >
      {ui}
    </SafeAreaInsetsContext.Provider>
  );
}

function setOs(os: "ios" | "android") {
  jest.replaceProperty(Platform, "OS", os);
}

const api = jest.mocked(coachCodesApi);

function code(over: Partial<CoachCode>): CoachCode {
  return {
    id: "row-1",
    kind: "invite_code",
    code: "GP-ROW234",
    label: "Front desk",
    status: "active",
    issued_by_user_id: null,
    join_url: "https://app.trygrowthproject.com/join/GP-ROW234",
    qr_payload: "https://app.trygrowthproject.com/join/GP-ROW234",
    created_at: "2026-10-01T10:00:00.000Z",
    expires_at: null,
    revoked_at: null,
    max_uses: null,
    used_count: 0,
    signups_total: 9,
    signups_7d: 7,
    package: null,
    grant_mode: "none",
    rotated_from: null,
    rotated_to: null,
    ...over,
  };
}
const ROW = code({});
const CAPPED = code({
  id: "row-2",
  code: "GP-CAP777",
  label: "Gym wall",
  max_uses: 20,
  used_count: 3,
  signups_7d: 3,
  signups_total: 4,
});

function codesNav(canGoBack: boolean) {
  return { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => canGoBack };
}

async function mountCodes(
  top: number,
  canGoBack = true,
  codes: CoachCode[] = [ROW, CAPPED],
) {
  const nav = codesNav(canGoBack);
  const props = {
    initial: { codes, tracking_note: "Counts note." },
    navigation: nav,
  } as unknown as React.ComponentProps<typeof CoachCodesScreen>;
  const view = await render(withInsets(top, <CoachCodesScreen {...props} />));
  await waitFor(() => expect(api.signups).toHaveBeenCalled());
  return { view, nav };
}

async function mountSetup(
  top: number,
  section: "get_paid" | "invite" = "get_paid",
) {
  const props = {
    route: { params: { section } },
    navigation: { goBack: mockGoBack },
  } as unknown as React.ComponentProps<typeof CoachSetupScreen>;
  return render(withInsets(top, <CoachSetupScreen {...props} />));
}

function loadBuilder(): React.ComponentType {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require("../CoachWorkoutBuilderScreen").default;
}

async function mountBuilder(top: number) {
  const Builder = loadBuilder();
  const view = await render(withInsets(top, <Builder />));
  await waitFor(() => expect(view.getByTestId("builder-top-bar")).toBeTruthy());
  return view;
}

async function mountProgramForm() {
  const props = {
    route: { params: {} },
    navigation: {
      goBack: mockGoBack,
      navigate: mockNavigate,
      setOptions: jest.fn(),
    },
  } as unknown as React.ComponentProps<typeof ProgramFormScreen>;
  return render(<ProgramFormScreen {...props} />);
}

function ProfileHarness(props: {
  firstName?: string;
  lastName?: string;
  email?: string;
}) {
  const { colors } = useTheme();
  const styles = makeSettingsStyles(colors);
  return (
    <ProfileSection
      initials="SL"
      firstName={props.firstName}
      lastName={props.lastName}
      email={props.email}
      bioText="Add a short bio"
      onOpenBio={jest.fn()}
      onOpenPassword={jest.fn()}
      colors={colors}
      styles={styles}
    />
  );
}

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, rel), "utf8");

beforeEach(() => {
  jest.clearAllMocks();
  mockRouteParams = {};
  mockAiStatus.mockResolvedValue({
    state: "on",
    create: true,
    edit: true,
    credits: { remaining_pct: 50, resets_at: null },
    label: "AI-suggested, coach-approved",
  });
  mockCreatePlan.mockResolvedValue({ id: "new-1" });
  api.signups.mockResolvedValue({
    timezone: "America/Los_Angeles",
    from: "2026-09-29",
    to: "2026-10-05",
    total: 7,
    today: 6,
    days: [],
    by_code: [
      {
        code: "GP-ROW234",
        id: "row-1",
        kind: "invite_code",
        label: "Front desk",
        total: 7,
        today: 6,
        unusual_today: false,
        days: [],
      },
      {
        code: "GP-CAP777",
        id: "row-2",
        kind: "invite_code",
        label: "Gym wall",
        total: 3,
        today: 1,
        unusual_today: false,
        days: [],
      },
    ],
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

// ─── Probe P: the two search lines under React Query's real states (trap 3, check 4b) ───

const SEARCHING = "Searching exercises…";
const NO_MATCH = /No exercise matches/;
const hit = (name: string) => ({
  id: name.toLowerCase().replace(/ /g, "-"),
  name,
  bodyPart: "upper legs",
  target: "glutes",
  equipment: "body weight",
  gifUrl: "",
});
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}
/** A client with the app's own query defaults (services/queryClient.ts): two retries, 1 s then 2 s. */
const freshClient = () =>
  new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
const searchKey = (q: string) => [
  "exercises",
  "search",
  JSON.stringify({ q, limit: 8 }),
];
/** What the server at backend main sends for a search with no catalog key (exercise-library.service.ts:191-202). */
const notConfigured = () =>
  Object.assign(new Error("Request failed with status code 503"), {
    response: {
      status: 503,
      data: {
        code: "EXERCISEDB_NOT_CONFIGURED",
        message: "Exercise catalog is temporarily unavailable. Please try again later.",
      },
      headers: {},
    },
  });

async function mountBuilderWith(qc: QueryClient) {
  const Builder = loadBuilder();
  const view = await render(
    withInsets(
      47,
      <QueryClientProvider client={qc}>
        <Builder />
      </QueryClientProvider>,
    ),
  );
  await waitFor(() => expect(view.getByTestId("builder-top-bar")).toBeTruthy());
  return view;
}

type View = Awaited<ReturnType<typeof mountBuilderWith>>;
async function typeInto(view: View, text: string) {
  await act(async () => {
    await fireEvent.changeText(
      view.getByLabelText("Search exercise catalog"),
      text,
    );
  });
}

describe("probe P: search lines with React Query's real states", () => {
  jest.setTimeout(30000);
  beforeEach(() => {
    mockSearchApi.mockReset();
  });

  it("P1 under two characters: no line and no request", async () => {
    const view = await mountBuilderWith(freshClient());
    await typeInto(view, " l ");
    expect(view.queryByText(SEARCHING)).toBeNull();
    expect(view.queryByText(NO_MATCH)).toBeNull();
    expect(mockSearchApi).not.toHaveBeenCalled();
  });

  it("P2 a new query: the searching line while it runs, then the hits and no line", async () => {
    const d = deferred<unknown>();
    mockSearchApi.mockReturnValueOnce(d.promise);
    const view = await mountBuilderWith(freshClient());
    await typeInto(view, "lunge");
    expect(view.getByText(SEARCHING)).toBeTruthy();
    expect(view.queryByText("Walking lunge")).toBeNull();
    await act(async () => {
      d.resolve({ data: { items: [hit("Walking lunge")], nextCursor: null, total: 1 } });
    });
    await waitFor(() => expect(view.getByText("Walking lunge")).toBeTruthy());
    expect(view.queryByText(SEARCHING)).toBeNull();
    expect(view.queryByText(NO_MATCH)).toBeNull();
  });

  it("P3 a background refetch over drawn hits (an answer cached 16 min ago): the hits and the searching line show together", async () => {
    const qc = freshClient();
    qc.setQueryData(
      searchKey("squat"),
      { items: [hit("Barbell squat")], nextCursor: null, total: 1 },
      { updatedAt: Date.now() - 16 * 60 * 1000 },
    );
    const d = deferred<unknown>();
    mockSearchApi.mockReturnValueOnce(d.promise);
    const view = await mountBuilderWith(qc);
    await typeInto(view, "squat");
    expect(view.getByText("Barbell squat")).toBeTruthy();
    expect(view.getByText(SEARCHING)).toBeTruthy();
    expect(mockSearchApi).toHaveBeenCalledTimes(1);
    await act(async () => {
      d.resolve({ data: { items: [hit("Barbell squat")], nextCursor: null, total: 1 } });
    });
    await waitFor(() => expect(view.queryByText(SEARCHING)).toBeNull());
    expect(view.getByText("Barbell squat")).toBeTruthy();
  });

  it("P4 an answer cached under 15 min ago: the hits, no line, no request", async () => {
    const qc = freshClient();
    qc.setQueryData(searchKey("squat"), {
      items: [hit("Barbell squat")],
      nextCursor: null,
      total: 1,
    });
    const view = await mountBuilderWith(qc);
    await typeInto(view, "squat");
    expect(view.getByText("Barbell squat")).toBeTruthy();
    expect(view.queryByText(SEARCHING)).toBeNull();
    expect(mockSearchApi).not.toHaveBeenCalled();
  });

  it("P5 no catalog key on the server (503 EXERCISEDB_NOT_CONFIGURED): the searching line through two retries, then neither line", async () => {
    mockSearchApi.mockImplementation(() => Promise.reject(notConfigured()));
    const view = await mountBuilderWith(freshClient());
    const t0 = Date.now();
    await typeInto(view, "lunge");
    expect(view.getByText(SEARCHING)).toBeTruthy();
    await waitFor(() => expect(mockSearchApi).toHaveBeenCalledTimes(2), { timeout: 5000 });
    expect(view.getByText(SEARCHING)).toBeTruthy();
    await waitFor(() => expect(mockSearchApi).toHaveBeenCalledTimes(3), { timeout: 8000 });
    await waitFor(() => expect(view.queryByText(SEARCHING)).toBeNull(), { timeout: 5000 });
    const ms = Date.now() - t0;
    expect(view.queryByText(NO_MATCH)).toBeNull();
    expect(ms).toBeGreaterThanOrEqual(2900);
    // eslint-disable-next-line no-console
    console.log(`LO probe P5: the searching line showed for ${ms} ms over 3 tries, then no line`);
  });

  it("P6 a successful empty answer: the no-match line with the trimmed words, no searching line", async () => {
    mockSearchApi.mockResolvedValueOnce({ data: { items: [], nextCursor: null, total: 0 } });
    const view = await mountBuilderWith(freshClient());
    await typeInto(view, "  lunge twst ");
    await waitFor(() =>
      expect(view.getByText("No exercise matches “lunge twst”. Try a shorter word.")).toBeTruthy(),
    );
    expect(view.queryByText(SEARCHING)).toBeNull();
    expect(mockSearchApi).toHaveBeenCalledWith({ q: "lunge twst", limit: 8 });
  });

  it("P7 a new word after an empty answer: the old no-match line goes while the new search runs", async () => {
    mockSearchApi.mockResolvedValueOnce({ data: { items: [], nextCursor: null, total: 0 } });
    const d = deferred<unknown>();
    mockSearchApi.mockReturnValueOnce(d.promise);
    const view = await mountBuilderWith(freshClient());
    await typeInto(view, "lunge twst");
    await waitFor(() => expect(view.getByText(NO_MATCH)).toBeTruthy());
    await typeInto(view, "lunge");
    expect(view.queryByText(NO_MATCH)).toBeNull();
    expect(view.getByText(SEARCHING)).toBeTruthy();
    await act(async () => {
      d.resolve({ data: { items: [hit("Walking lunge")], nextCursor: null, total: 1 } });
    });
    await waitFor(() => expect(view.getByText("Walking lunge")).toBeTruthy());
    expect(view.queryByText(SEARCHING)).toBeNull();
  });

  it("P8 a failed refetch over a cached empty answer: neither line", async () => {
    const qc = freshClient();
    qc.setQueryData(
      searchKey("lunge twst"),
      { items: [], nextCursor: null, total: 0 },
      { updatedAt: Date.now() - 16 * 60 * 1000 },
    );
    mockSearchApi.mockImplementation(() => Promise.reject(notConfigured()));
    const view = await mountBuilderWith(qc);
    await typeInto(view, "lunge twst");
    expect(view.getByText(SEARCHING)).toBeTruthy();
    await waitFor(() => expect(mockSearchApi).toHaveBeenCalledTimes(3), { timeout: 8000 });
    await waitFor(() => expect(view.queryByText(SEARCHING)).toBeNull(), { timeout: 5000 });
    expect(view.queryByText(NO_MATCH)).toBeNull();
  });
});

// ─── Probe N: the Name row (check 6b) ───────────────────────────────────────

describe("probe N: Settings Name row cases", () => {
  it.each([
    ["first only", { firstName: "Sam" }, false],
    ["last only", { lastName: "Lee" }, false],
    ["both blank", { firstName: "", lastName: "" }, true],
    ["whitespace", { firstName: "  ", lastName: " " }, true],
    ["none", {}, true],
  ] as const)("N %s", async (_n, names, notAdded) => {
    const view = await render(
      <ProfileHarness {...names} email="coach@example.com" />,
    );
    if (notAdded) expect(view.getByText("Not added yet")).toBeTruthy();
    else expect(view.queryByText("Not added yet")).toBeNull();
  });
});

// ─── Probe C: goal chips (check 5a) ──────────────────────────────────────────

const GOALS = ["Intro", "Fat loss", "Strength", "Hypertrophy", "Mobility", "Conditioning"];
describe("probe C: New program goal chips", () => {
  it.each([
    ["exact", "Strength", ["Strength"]],
    ["padded", "  Strength ", ["Strength"]],
    ["lower case", "strength", []],
    ["longer words", "Strength block", []],
  ] as const)("C %s goal typed", async (_n, typed, lit) => {
    const view = await mountProgramForm();
    await act(async () => {
      await fireEvent.changeText(view.getByLabelText("Goal tag"), typed);
    });
    const selected = GOALS.filter(
      (g) =>
        hostAncestors(view.getByText(g)).find(
          (n) => n.props.accessibilityRole === "button",
        )?.props.accessibilityState?.selected === true,
    );
    expect(selected).toEqual([...lit]);
  });
});
