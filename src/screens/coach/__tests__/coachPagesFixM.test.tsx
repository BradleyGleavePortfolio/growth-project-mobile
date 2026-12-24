/**
 * COACH-PAGES-FIX-M (#ALM-E103): five coach pages get room at the top (the shared
 * top inset plus layout.statusBarGap, on iOS and Android) and the drawn fixes of
 * COACH-PAGES-MOCK (tgp-agent-context#687, frames CO_A, WE_A, NP_A, SE_A, GP_U).
 * W1-W16 are the states that change; U1-U6 stay as they were.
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

// The green top of Codes paints the clock's strip on focus; the navigator above has no focus (COACH-INVITES-C-M).
jest.mock("../../../components/StatusBarBand", () => ({
  ForestStatusBar: () => null,
  useStatusBarBand: () => undefined,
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
jest.mock("../../../api/exerciseLibraryApi", () => ({
  exerciseLibraryApi: {
    getById: jest.fn().mockRejectedValue(new Error("no catalog in this test")),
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
  usePreventRemove: jest.fn(),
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

type SearchState = {
  data?: { items: Array<Record<string, unknown>> };
  isFetching: boolean;
  isSuccess: boolean;
  isError: boolean;
};
let mockSearch: SearchState = {
  data: undefined,
  isFetching: false,
  isSuccess: false,
  isError: false,
};
const mockSearchParams = jest.fn();
jest.mock("../../../hooks/useExerciseLibrary", () => ({
  __esModule: true,
  useExerciseSearch: (params: unknown, opts: unknown) => {
    mockSearchParams(params, opts);
    return mockSearch;
  },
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

jest.mock("../../../services/sentry", () => ({
  captureError: jest.fn(),
  setSentryUser: jest.fn(),
}));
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
      name={[props.firstName, props.lastName].filter(Boolean).join(" ") || null}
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
  mockSearch = {
    data: undefined,
    isFetching: false,
    isSuccess: false,
    isError: false,
  };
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

// ─── W1-W3: the top room, one class, every page ──────────────────────────────

describe.each(DEVICES)(
  "top room on $os (W1, W2, W3: inset + layout.statusBarGap through the shared inset)",
  ({ os, top }) => {
    const want = top + layout.statusBarGap;

    // COACH-INVITES-C-M: the green of Codes reaches the top edge, so its room stands in the green top instead of the page's root.
    it("Codes (W1): the first row sits the inset plus the gap below the edge, in a green top that starts at it", async () => {
      setOs(os);
      const { view } = await mountCodes(top);
      const back = view.getByTestId("coach-codes-back");
      expect(roomAbove(back)).toBe(want);
      const green = hostAncestors(back).find(
        (n) => num(flat(n.props.style).paddingTop) === want,
      );
      expect(flat(green?.props.style).backgroundColor).toBe(
        lightTokens.surface.masthead,
      );
    });

    it.each([
      ["Get paid (W2)", async () => mountSetup(top), "coach-setup-back"],
      ["Workout editor (W3)", async () => mountBuilder(top), "builder-top-bar"],
    ] as const)(
      "%s: the page root pads the inset plus the gap and the first row sits below it",
      async (_name, mount, firstRow) => {
        setOs(os);
        const view = await mount();
        const tree = view.toJSON();
        const root = Array.isArray(tree) ? tree[0] : tree;
        expect(flat(root?.props.style).paddingTop).toBe(want);
        expect(roomAbove(view.getByTestId(firstRow))).toBeGreaterThanOrEqual(
          want,
        );
      },
    );
  },
);

describe("top room on the pages that already hold it (W3)", () => {
  it("Settings keeps the inset plus the gap on its header", () => {
    expect(read("../SettingsScreen.tsx")).toMatch(
      /paddingTop: insets\.top \+ layout\.statusBarGap/,
    );
  });

  it("New program keeps the native header (its title sits below the status bar)", () => {
    const src = read("../../../navigation/ProgramsStackNavigator.tsx");
    const block = src.slice(
      src.indexOf('name="ProgramForm"'),
      src.indexOf('name="ProgramDayPicker"'),
    );
    expect(block).toMatch(/title: "New program"/);
    expect(block).not.toMatch(/headerShown: false/);
  });
});

// ─── Codes: W1 Back and title, W15 counts, W16 Rotate, U1 ────────────────────

describe("Codes (CO_A)", () => {
  it('W1: a 44 pt Back with chevron-back 24 goes back; the title "Codes" is a header in Cormorant 400 at 40', async () => {
    const { view, nav } = await mountCodes(47);
    const back = view.getByTestId("coach-codes-back");
    expect(back.props.accessibilityLabel).toBe("Back");
    expect(back.props.accessibilityRole).toBe("button");
    const box = flat(back.props.style);
    expect(box.width).toBe(layout.touchMin);
    expect(box.height).toBe(layout.touchMin);
    const icon = view.getByTestId("icon-chevron-back");
    expect(icon.props.iconSize).toBe(24);
    await fireEvent.press(back);
    expect(nav.goBack).toHaveBeenCalledTimes(1);
    const title = view.getByText("Codes");
    expect(title.props.accessibilityRole).toBe("header");
    expect(flat(title.props.style).fontFamily).toBe(
      "CormorantGaramond_400Regular",
    );
    expect(flat(title.props.style).fontSize).toBe(40);
  });

  it("W1: no Back when there is no back stack", async () => {
    const { view } = await mountCodes(47, false);
    expect(view.getByText("Codes")).toBeTruthy();
    expect(view.queryByTestId("coach-codes-back")).toBeNull();
    expect(view.queryByTestId("icon-arrow-back")).toBeNull();
    expect(view.queryByTestId("icon-chevron-back")).toBeNull();
  });

  it('W15: the counts read "Signups: N today · N in 7 days · N in total", and keep "· N of M used"', async () => {
    const { view } = await mountCodes(47);
    expect(
      await view.findByText("Signups: 6 today · 7 in 7 days · 9 in total"),
    ).toBeTruthy();
    expect(
      view.getByText(
        "Signups: 1 today · 3 in 7 days · 4 in total · 3 of 20 used",
      ),
    ).toBeTruthy();
    expect(view.queryByText(/Today 6 signups/)).toBeNull();
  });

  it("W15: with today unknown there is no today part", async () => {
    api.signups.mockRejectedValue(new Error("Network Error"));
    const { view } = await mountCodes(47);
    expect(
      await view.findByText("Signups: 7 in 7 days · 9 in total"),
    ).toBeTruthy();
  });

  it("W16: Rotate sits in its own 44 pt row below a hairline, refresh-outline 16 and Inter 500 14, apart from the actions", async () => {
    const { view } = await mountCodes(47, true, [ROW]);
    const rotate = view.getByTestId("coach-code-rotate-GP-ROW234");
    const share = view.getByTestId("coach-code-share-GP-ROW234");
    const rotateRow = hostAncestors(rotate)[0];
    const actionsRow = hostAncestors(share)[0];
    expect(rotateRow).not.toBe(actionsRow);
    expect(hostAncestors(rotate)).not.toContain(actionsRow);
    expect(num(flat(rotateRow.props.style).borderTopWidth)).toBeGreaterThan(0);
    expect(num(flat(rotate.props.style).minHeight)).toBeGreaterThanOrEqual(
      layout.touchMin,
    );
    const word = view.getByText("Rotate");
    expect(hostAncestors(word)).toContain(rotate);
    expect(flat(word.props.style).fontFamily).toBe("Inter_500Medium");
    expect(flat(word.props.style).fontSize).toBe(14);
    const icons = view.getAllByTestId("icon-refresh-outline");
    expect(
      icons.some(
        (i) => hostAncestors(i).includes(rotate) && i.props.iconSize === 16,
      ),
    ).toBe(true);
  });

  it("U1: share, QR, who joined and turn off stay in the actions row; Rotate still opens the same sheet", async () => {
    const { view } = await mountCodes(47, true, [ROW]);
    const actionsRow = hostAncestors(
      view.getByTestId("coach-code-share-GP-ROW234"),
    )[0];
    for (const id of ["qr", "joined", "revoke"]) {
      expect(
        hostAncestors(view.getByTestId(`coach-code-${id}-GP-ROW234`))[0],
      ).toBe(actionsRow);
    }
    await act(async () => {
      await fireEvent.press(view.getByTestId("coach-code-rotate-GP-ROW234"));
    });
    expect(view.getByTestId("coach-code-rotate-sheet")).toBeTruthy();
    expect(view.getByText("Replace GP-ROW234")).toBeTruthy();
  });
});

// ─── Workout editor: W4 pills, W5 search lines, W6 AI bar, U2, U5 ────────────

describe("Workout editor (WE_A)", () => {
  it("W4: the pills read Strength / Cardio / Mobility, grow in a wrapping row with 12 pt sides", async () => {
    const view = await mountBuilder(47);
    for (const word of ["Strength", "Cardio", "Mobility"]) {
      const label = view.getByText(word);
      const pill = hostAncestors(label).find(
        (n) => n.props.accessibilityRole === "button",
      );
      expect(pill).toBeTruthy();
      expect(flat(pill?.props.style).paddingHorizontal).toBe(12);
      const wrap = hostAncestors(label).find(
        (n) => flat(n.props.style).flexGrow === 1,
      );
      expect(wrap).toBeTruthy();
      expect(flat(wrap?.props.style).flexShrink).toBe(0);
      const row = wrap ? hostAncestors(wrap)[0] : undefined;
      expect(flat(row?.props.style).flexWrap).toBe("wrap");
    }
    expect(view.queryByText("strength")).toBeNull();
  });

  it("U2: the type sent to the server stays lower case", async () => {
    const view = await mountBuilder(47);
    await act(async () => {
      await fireEvent.press(view.getByText(/^cardio$/i));
    });
    const bar = await view.findByTestId("ai-prompt-bar");
    await act(async () => {
      await fireEvent.press(bar);
    });
    await waitFor(() => expect(mockCreatePlan).toHaveBeenCalled());
    expect(mockCreatePlan.mock.calls[0][0]).toEqual(
      expect.objectContaining({ type: "cardio" }),
    );
  });

  const typeSearch = async (text: string) => {
    const view = await mountBuilder(47);
    await act(async () => {
      await fireEvent.changeText(
        view.getByLabelText("Search exercise catalog"),
        text,
      );
    });
    return view;
  };

  it('W5: "Searching exercises…" shows while the search runs', async () => {
    mockSearch = {
      data: undefined,
      isFetching: true,
      isSuccess: false,
      isError: false,
    };
    const view = await typeSearch("lunge");
    expect(view.getByText("Searching exercises…")).toBeTruthy();
    expect(view.queryByText(/No exercise matches/)).toBeNull();
  });

  it("W5: the no-match line shows only after a successful empty answer, with the trimmed search", async () => {
    mockSearch = {
      data: { items: [] },
      isFetching: false,
      isSuccess: true,
      isError: false,
    };
    const view = await typeSearch("  lunge twst ");
    expect(
      view.getByText("No exercise matches “lunge twst”. Try a shorter word."),
    ).toBeTruthy();
    expect(view.queryByText("Searching exercises…")).toBeNull();
  });

  it("W5: a failed search shows neither line (10c needs the operator)", async () => {
    mockSearch = {
      data: undefined,
      isFetching: false,
      isSuccess: false,
      isError: true,
    };
    const view = await typeSearch("lunge twst");
    expect(view.queryByText(/No exercise matches/)).toBeNull();
    expect(view.queryByText("Searching exercises…")).toBeNull();
  });

  it("U5: search hits still list, with no search lines", async () => {
    mockSearch = {
      data: {
        items: [
          {
            id: "lunge",
            external_id: "lunge",
            name: "Walking lunge",
            muscle_groups: [],
            equipment: [],
          },
        ],
      },
      isFetching: false,
      isSuccess: true,
      isError: false,
    };
    const view = await typeSearch("lunge");
    expect(view.getByText("Walking lunge")).toBeTruthy();
    expect(view.queryByText(/No exercise matches/)).toBeNull();
  });

  it("W6: the AI bar is outlined (1 pt accent, radius 12) with sparkles-outline 20 and accent words", async () => {
    const view = await mountBuilder(47);
    const bar = await view.findByTestId("ai-prompt-bar");
    const s = flat(bar.props.style);
    expect(s.borderWidth).toBe(1);
    expect(s.borderColor).toBe(lightTokens.accent);
    expect(s.borderRadius).toBe(radius.button);
    const words = view.getByText("Ask AI to build this workout");
    expect(hostAncestors(words)).toContain(bar);
    expect(flat(words.props.style).color).toBe(lightTokens.accentText);
    const icon = view.getByTestId("icon-sparkles-outline");
    expect(hostAncestors(icon)).toContain(bar);
    expect(icon.props.iconSize).toBe(20);
    expect(view.queryByText("Describe the workout to build")).toBeNull();
  });
});

// ─── New program: W7 goals, W8 fonts, W9 button, W10 words ───────────────────

describe("New program (NP_A)", () => {
  it("W7: the goals are chips, and the goal typed is the one selected; the hint is kept", async () => {
    const view = await mountProgramForm();
    await act(async () => {
      await fireEvent.press(view.getByText("Strength"));
    });
    for (const g of [
      "Intro",
      "Fat loss",
      "Strength",
      "Hypertrophy",
      "Mobility",
      "Conditioning",
    ]) {
      const chip = hostAncestors(view.getByText(g)).find(
        (n) => n.props.accessibilityRole === "button",
      );
      expect(chip?.props.accessibilityState).toEqual(
        expect.objectContaining({ selected: g === "Strength" }),
      );
      expect(chip?.props.accessibilityHint).toBe(`Sets the goal tag to ${g}`);
      expect(flat(chip?.props.style).borderRadius).toBe(22);
    }
    expect(view.getByLabelText("Goal tag").props.value).toBe("Strength");
  });

  it("W8: labels, inputs, help, chip and small button text are Inter", async () => {
    const view = await mountProgramForm();
    expect(flat(view.getByText("Name").props.style).fontFamily).toBe(
      "Inter_600SemiBold",
    );
    expect(
      flat(view.getByLabelText("Program name").props.style).fontFamily,
    ).toBe("Inter_400Regular");
    expect(
      flat(view.getByText(/^Every week has 7 days\./).props.style).fontFamily,
    ).toBe("Inter_400Regular");
    expect(flat(view.getByText("Intro").props.style).fontFamily).toBe(
      "Inter_600SemiBold",
    );
    const small = await render(
      <SmallButton label="Keep mine" onPress={jest.fn()} />,
    );
    expect(flat(small.getByText("Keep mine").props.style).fontFamily).toBe(
      "Inter_600SemiBold",
    );
    const chip = await render(
      <Chip label="Week 1" selected={false} onPress={jest.fn()} />,
    );
    expect(flat(chip.getByText("Week 1").props.style).fontFamily).toBe(
      "Inter_600SemiBold",
    );
  });

  it("W8: the Programs header title is Inter 600 17", () => {
    const src = read("../../../navigation/ProgramsStackNavigator.tsx");
    expect(src).toMatch(
      /<Stack\.Navigator\s+screenOptions=\{\{\s*headerTitleStyle: \{ fontFamily: voiceFaces\.semibold, fontSize: 17 \}/,
    );
  });

  it("W9: Create program is the main button: full width, 54 pt, radius 12, Inter 500 16", async () => {
    const view = await mountProgramForm();
    const btn = view.getByLabelText("Create program");
    const s = flat(btn.props.style);
    expect(s.alignSelf).toBe("stretch");
    expect(s.minHeight).toBe(layout.buttonHeight);
    expect(s.borderRadius).toBe(radius.button);
    const word = view.getByText("Create program");
    expect(flat(word.props.style).fontFamily).toBe("Inter_500Medium");
    expect(flat(word.props.style).fontSize).toBe(16);
  });

  it("W9: Saving and Save details stay on the same button", () => {
    expect(read("../programs/ProgramFormScreen.tsx")).toMatch(
      /saving \? "Saving" : existing \? "Save details" : "Create program"/,
    );
  });

  it('W10: "Days a week" and the new help words', async () => {
    const view = await mountProgramForm();
    expect(view.getByText("Days a week")).toBeTruthy();
    expect(view.queryByText("Training days per week")).toBeNull();
    expect(
      view.getByText(
        "Every week has 7 days. Put workouts on the days clients should train. Day 1 is the start date you choose when you give this program to a client.",
      ),
    ).toBeTruthy();
    expect(view.getByLabelText("Training days per week, 1 to 7")).toBeTruthy();
  });
});

// ─── Settings: W11 Email row, W12 Name row, W13 count, U3 ────────────────────

describe("Settings (SE_A)", () => {
  it("W11: the Email label keeps its width and the address takes one line, cut in the middle", async () => {
    const view = await render(
      <ProfileHarness
        firstName="Sam"
        lastName="Lee"
        email="coach@example.com"
      />,
    );
    const label = view.getByText("Email");
    expect(flat(label.props.style).flexShrink).toBe(0);
    expect(flat(label.props.style).flex).toBeUndefined();
    const value = view
      .getAllByText("coach@example.com")
      .find((t) => t.props.ellipsizeMode === "middle");
    expect(value).toBeTruthy();
    expect(value?.props.numberOfLines).toBe(1);
    expect(flat(value?.props.style).flex).toBe(1);
    expect(flat(value?.props.style).textAlign).toBe("right");
  });

  it('W12: with no name the Name row says "Not added yet" in the muted value style', async () => {
    const view = await render(<ProfileHarness email="coach@example.com" />);
    const word = view.getByText("Not added yet");
    const row = hostAncestors(word)[0];
    expect(
      row.queryAll(
        (n: TestInstance) =>
          typeof n.type === "string" && n.props.children === "Name",
      ).length,
    ).toBe(1);
    expect(flat(word.props.style).maxWidth).toBe(140);
    expect(read("../settings/ProfileSection.tsx")).toMatch(
      /<Text style=\{styles\.rowValueMuted\}[^>]*>Not added yet<\/Text>/,
    );
    const named = await render(
      <ProfileHarness
        firstName="Sam"
        lastName="Lee"
        email="coach@example.com"
      />,
    );
    expect(named.queryByText("Not added yet")).toBeNull();
  });

  it("W13: the Active clients count is Inter 500 16/26 with tabular figures, on its own style", () => {
    const styles = makeSettingsStyles(
      lightTokens as unknown as Parameters<typeof makeSettingsStyles>[0],
    ) as unknown as Record<string, Style>;
    const count = flat(styles.rowValueCount);
    expect(count.fontFamily).toBe("Inter_500Medium");
    expect(count.fontSize).toBe(16);
    expect(count.lineHeight).toBe(26);
    expect(count.fontVariant).toEqual(["tabular-nums"]);
    expect(read("../SettingsScreen.tsx")).toMatch(
      /<Text style=\{styles\.rowValueCount\} testID="settings-active-clients-value">/,
    );
  });

  it("U3: the shared row styles keep their faces (AI credits stays on rowValueHighlight)", () => {
    const styles = makeSettingsStyles(
      lightTokens as unknown as Parameters<typeof makeSettingsStyles>[0],
    ) as unknown as Record<string, Style>;
    expect(flat(styles.rowLabel).flex).toBe(1);
    expect(flat(styles.rowValue).flexShrink).toBe(1);
    expect(flat(styles.rowValueHighlight).fontFamily).toBe(
      "CormorantGaramond_500Medium",
    );
    expect(flat(styles.rowValueMuted).maxWidth).toBe(140);
  });
});

// ─── Get paid: W14 words, U4, U6 ─────────────────────────────────────────────

describe("Get paid (GP_U)", () => {
  const notConfigured = () =>
    describeError(
      Object.assign(new Error("x"), {
        response: {
          status: 503,
          data: { error: "CONNECT_NOT_CONFIGURED" },
          headers: {},
        },
      }),
      "open Stripe",
    );

  it("W14: the payouts note has the drawn words; item 19's sentence is not built (OR-115-4, needs operator)", () => {
    const e = notConfigured();
    expect(e.title).toBe("Payouts are not ready yet");
    expect(e.body).toBe(
      "There is nothing to set up now. When payouts are ready, connect Stripe here or from Get paid on the Home tab.",
    );
    expect(e.body).not.toMatch(/\b(we|us|our)\b/i);
    expect(e.code).toBe("CONNECT_NOT_CONFIGURED");
    expect(e.retryable).toBe(false);
  });

  it("U4: other codes keep their words", () => {
    const e = describeError(
      Object.assign(new Error("x"), {
        response: { status: 429, data: {}, headers: {} },
      }),
      "open Stripe",
    );
    expect(e.title).toBe("Too many tries in a row");
    expect(e.body).toBe("Wait a minute, then try again.");
  });

  it("U6: Get paid and Invite a client keep their sections", async () => {
    const paid = await mountSetup(47);
    expect(paid.getByText("Get paid")).toBeTruthy();
    expect(paid.getByTestId("get-paid-panel")).toBeTruthy();
    const invite = await mountSetup(47, "invite");
    expect(invite.getByText("Invite a client")).toBeTruthy();
    expect(invite.getByTestId("invite-share-card")).toBeTruthy();
    await fireEvent.press(invite.getByTestId("coach-setup-back"));
    expect(mockGoBack).toHaveBeenCalled();
  });
});
