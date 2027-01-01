/**
 * S-MWB — Programs screens render live data (counts from the API), wire the
 * grid to the existing workout builder, and show specific failures.
 */
import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { Alert } from "react-native";

const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockRefetch = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    push: mockPush,
    setOptions: jest.fn(),
  }),
  useFocusEffect: jest.fn(),
  usePreventRemove: jest.fn(),
}));

jest.mock("react-native-safe-area-context", () => {
  // COACH-PROGRAMS-C-M: the green top (mealUi's Masthead) reads the insets, so the rest of the package stays real.
  const { View } = jest.requireActual("react-native");
  return { ...jest.requireActual("react-native-safe-area-context"), SafeAreaView: View };
});

jest.mock("../../../../theme/ThemeProvider", () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => "#123456" }),
    // EXPO_PUBLIC_FF_MEAL_PLANS_V2: the library's Programs/Meals tabs (mealUi.tsx) read semanticColors.
    semanticColors: new Proxy({}, { get: (_t, k) => (k === "data" ? new Proxy({}, { get: () => "#123456" }) : "#123456") }),
  }),
}));

const mockInvalidateQueries = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  // EXPO_PUBLIC_FF_COACH_LESSONS (lessons on the library) reads a query and a save mutation; they stay idle here.
  useQuery: () => ({ data: undefined, isLoading: true, isError: false, refetch: jest.fn() }),
  useMutation: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useQueryClient: () => ({
    setQueryData: jest.fn(),
    invalidateQueries: (...a: unknown[]) => mockInvalidateQueries(...a),
  }),
}));

const mockCaptureError = jest.fn();
jest.mock("../../../../services/sentry", () => ({
  captureError: (...a: unknown[]) => mockCaptureError(...a),
}));
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {},
  coachApi: {},
}));

const mockProgramList = jest.fn();
const mockSaved = jest.fn();
const mockProgram = jest.fn();
jest.mock("../../../../hooks/usePrograms", () => ({
  programKeys: { detail: (id: string) => ["d", id] },
  useProgramList: (...a: unknown[]) => mockProgramList(...a),
  useSavedWorkouts: (...a: unknown[]) => mockSaved(...a),
  useProgram: (...a: unknown[]) => mockProgram(...a),
  useInvalidatePrograms: () => jest.fn(),
}));

// AIB-FINISH-127: the library's New workout with Roman entry (Ask AI status visible + the builder's autosave flag).
let mockAutosaveFlag = false;
const mockAiEntry = jest.fn(() => ({ visible: true, status: null }));
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  // defineProperty, not a getter beside a spread: the spread transform would read the getter once at mock time.
  const featureFlags = Object.defineProperty({ ...actual.featureFlags }, "mwbAutosave", { get: () => mockAutosaveFlag });
  return { ...actual, featureFlags };
});
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({
  useAiEntryStatus: () => mockAiEntry(),
}));


import { aiBuilderApi } from "../../../../api/aiBuilderApi";
import ProgramsLibraryScreen from "../ProgramsLibraryScreen";
import ProgramEditorScreen from "../ProgramEditorScreen";

type EditorProps = Parameters<typeof ProgramEditorScreen>[0];
/** Test seam: hand a partial navigation fake to the typed screen prop. */
function fake<T>(value: unknown): T {
  return value as T;
}

const SUMMARY = {
  id: "p-1",
  name: "Men's intro",
  description: null,
  goal_tag: "Intro",
  weeks: 2,
  days_per_week: 3,
  filled_days: 2,
  assigned_count: 14,
  package_count: 1,
  is_regime: false,
  regime_display_name: null,
  version: 3,
  can_edit: true,
  updated_at: "2026-10-01T00:00:00.000Z",
  archived_at: null,
};

function listResult(over: Record<string, unknown> = {}) {
  return {
    data: {
      pages: [
        {
          items: [SUMMARY],
          next_cursor: null,
          goal_tags: ["Intro", "Strength"],
        },
      ],
    },
    error: null,
    isLoading: false,
    isRefetching: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    refetch: mockRefetch,
    fetchNextPage: jest.fn(),
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSaved.mockReturnValue(
    listResult({ data: { pages: [{ items: [], next_cursor: null }] } }),
  );
});

describe("ProgramsLibraryScreen", () => {
  it("shows each program with live counts and goal filters, and opens the editor", async () => {
    mockProgramList.mockReturnValue(listResult());
    const screen = await render(<ProgramsLibraryScreen />);
    expect(screen.getByText("Men's intro")).toBeTruthy();
    // DECISION on COACH-PROGRAMS-C-M: the card as drawn; its whole sentence stays as the spoken label.
    for (const line of ["2 weeks x 3 days", "2 of 6 days filled", "14", "clients"])
      expect(screen.getByText(line)).toBeTruthy();
    expect(
      screen.getByLabelText(
        "Men's intro, goal Intro, 2 weeks x 3 days, 2 workouts, 14 clients assigned, 1 package",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Goal Strength")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Men's intro, goal Intro/));
    expect(mockNavigate).toHaveBeenCalledWith("ProgramEditor", {
      programId: "p-1",
    });
  });

  it("flag-off backend shows the specific unavailable copy with a support path, not a generic error", async () => {
    mockProgramList.mockReturnValue(
      listResult({
        data: undefined,
        error: {
          response: { status: 404, data: { code: "programs_unavailable" } },
        },
      }),
    );
    const screen = await render(<ProgramsLibraryScreen />);
    expect(
      screen.getByText(/Programs are not switched on for your account yet/),
    ).toBeTruthy();
    expect(screen.getByLabelText("Contact support")).toBeTruthy();
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
  });

  it.each([
    [true, true, true], [false, true, false], [true, false, false],
  ])("New workout with Roman (status visible %s, autosave %s) shows %s and opens the builder straight into Ask AI", async (visible, flag, shown) => {
    [(mockAutosaveFlag = flag), mockAiEntry.mockReturnValue({ visible, status: null }), mockProgramList.mockReturnValue(listResult())];
    const screen = await render(<ProgramsLibraryScreen />);
    const entry = screen.queryByLabelText("New workout with Roman");
    expect(!!entry).toBe(shown);
    if (entry) {
      await fireEvent.press(entry);
      expect(mockNavigate).toHaveBeenCalledWith("CoachWorkoutBuilder", { openAi: true });
    }
    mockAutosaveFlag = false;
  });

  it("saved workouts tab opens the builder for a new standalone workout", async () => {
    mockProgramList.mockReturnValue(listResult());
    const screen = await render(<ProgramsLibraryScreen />);
    await fireEvent.press(screen.getByLabelText("Saved workouts"));
    await fireEvent.press(screen.getByLabelText("New workout"));
    expect(mockNavigate).toHaveBeenCalledWith("CoachWorkoutBuilder");
  });
});

describe("ProgramEditorScreen", () => {
  const nav = {
    navigate: mockNavigate,
    push: mockPush,
    setOptions: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
  };
  async function renderEditor() {
    return render(
      <ProgramEditorScreen
        route={{
          key: "k",
          name: "ProgramEditor",
          params: { programId: "p-1" },
        }}
        navigation={fake<EditorProps["navigation"]>(nav)}
      />,
    );
  }

  it("renders the week x day grid; a filled day opens the existing workout builder", async () => {
    mockProgram.mockReturnValue({
      data: {
        ...SUMMARY,
        days: [
          {
            week_index: 0,
            day_index: 0,
            plan_id: "plan-a",
            name: "Full body A",
            type: "strength",
            duration_estimate_minutes: 45,
            exercise_count: 6,
            updated_at: "x",
          },
        ],
        packages: [
          {
            content_id: "c",
            package_id: "pkg",
            package_name: "Partner intro",
            cadence_kind: "immediate",
          },
        ],
      },
      error: null,
      isLoading: false,
      refetch: mockRefetch,
    });
    const screen = await renderEditor();
    expect(screen.getByText("Partner intro")).toBeTruthy();
    // One week at a time (DECISION 7989170425): week 2 is one step away.
    await fireEvent.press(screen.getByLabelText("Next week"));
    expect(
      screen.getByLabelText("Week 2, Day 7: rest day, empty"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Previous week"));
    await fireEvent.press(
      screen.getByLabelText("Week 1, Day 1: Full body A, 6 exercises"),
    );
    await fireEvent.press(screen.getByLabelText("Open in workout builder"));
    expect(mockNavigate).toHaveBeenCalledWith("CoachWorkoutBuilder", {
      planId: "plan-a",
    });
    await fireEvent.press(screen.getByLabelText("Assign to clients"));
    expect(mockNavigate).toHaveBeenCalledWith("ProgramAssign", {
      programId: "p-1",
    });
  });

  it("S-MWB-4: a read-only team program offers no builder, not even as an accessibility action", async () => {
    mockProgram.mockReturnValue({
      data: {
        ...SUMMARY,
        can_edit: false,
        days: [
          {
            week_index: 0,
            day_index: 0,
            plan_id: "plan-a",
            name: "Full body A",
            type: "strength",
            duration_estimate_minutes: 45,
            exercise_count: 6,
            updated_at: "x",
          },
        ],
        packages: [],
      },
      error: null,
      isLoading: false,
      refetch: mockRefetch,
    });
    const screen = await renderEditor();
    const cell = screen.getByLabelText("Week 1, Day 1: Full body A, 6 exercises");
    expect(cell.props.accessibilityActions).toEqual([{ name: "activate", label: "Select" }]);
    await fireEvent(cell, "accessibilityAction", { nativeEvent: { actionName: "open" } });
    expect(mockNavigate).not.toHaveBeenCalledWith("CoachWorkoutBuilder", expect.anything());
    await fireEvent.press(cell);
    expect(screen.queryByLabelText("Open in workout builder")).toBeNull();
  });

  it("an empty program cannot be assigned or packaged (buttons disabled with a reason)", async () => {
    mockProgram.mockReturnValue({
      data: { ...SUMMARY, filled_days: 0, days: [], packages: [] },
      error: null,
      isLoading: false,
      refetch: mockRefetch,
    });
    const screen = await renderEditor();
    const assign = screen.getByLabelText("Assign to clients");
    expect(assign.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    await fireEvent.press(
      screen.getByLabelText("Week 1, Day 2: rest day, empty"),
    );
    expect(screen.getByLabelText("New workout")).toBeTruthy();
    expect(screen.getByLabelText("Use a saved workout")).toBeTruthy();
  });

  it("ROW-NOTE-M: after Ask AI on a week, the kept plans of that week's workouts are read again, and no other", async () => {
    const day = (week_index: number, day_index: number, plan_id: string) => ({
      week_index, day_index, plan_id, name: plan_id, type: "strength", duration_estimate_minutes: 45, exercise_count: 6, updated_at: "x",
    });
    mockProgram.mockReturnValue({
      data: { ...SUMMARY, days: [day(0, 0, "plan-a"), day(0, 2, "plan-b"), day(1, 0, "plan-c")], packages: [] },
      error: null, isLoading: false, refetch: mockRefetch,
    });
    const change = { change_id: "c0", kind: "changed" as const, op: {}, before: null, after: null, reason: "One more rep.", warnings: [], exercise: { id: "e", name: "Row", thumbnail_url: null } };
    jest.spyOn(aiBuilderApi, "propose").mockImplementation(async (ask) => ({ draft_id: ask.plan_id, summary: "", changes: [change], dropped: [], context_used: [], screening_flag: false }));
    jest.spyOn(aiBuilderApi, "apply").mockResolvedValue({ status: "approved", materialised_ref: null });
    const screen = await renderEditor();
    await fireEvent.press(screen.getAllByLabelText("Ask Roman")[0]);
    await fireEvent.press(screen.getByLabelText("One step up"));
    await fireEvent.press(await screen.findByLabelText("Apply 2 changes"));
    const asked = mockInvalidateQueries.mock.calls.map(([q]) => q);
    // A plan nobody has open is read again too, or the builder would open with the old one.
    expect(asked).toEqual(["plan-a", "plan-b"].map((id) => expect.objectContaining({ queryKey: ["workout-plans", id], refetchType: "all" })));
    jest.restoreAllMocks();
  });

  // SMALL-TRUTHS-M, 8: the app has no list of regimes; the button could only set a tag.
  it("no Promote to regime, and the tag of a program that has it stays", async () => {
    mockProgram.mockReturnValue({
      data: { ...SUMMARY, is_regime: false, days: [], packages: [] },
      error: null,
      isLoading: false,
      refetch: mockRefetch,
    });
    const screen = await renderEditor();
    expect(screen.getByLabelText("Duplicate")).toBeTruthy();
    expect(screen.queryByText(/promote|regime/i)).toBeNull();
    await screen.unmount();
    mockProgram.mockReturnValue({
      data: { ...SUMMARY, is_regime: true, days: [], packages: [] },
      error: null,
      isLoading: false,
      refetch: mockRefetch,
    });
    expect((await renderEditor()).getByText(/regime/i)).toBeTruthy();
  });
});
