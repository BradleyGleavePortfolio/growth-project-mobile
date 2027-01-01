/**
 * S-MWB-2 — CoachWorkoutBuilderScreen undo / redo buttons over the autosave
 * revisions. Harness copied from coachWorkoutBuilderAutosave.test.tsx (MWB-4).
 *
 * The two gates that matter most here:
 *
 *   1. FLAG-OFF INVARIANCE (the headline hard gate): with
 *      EXPO_PUBLIC_FF_MWB_AUTOSAVE unset/false the screen must do ZERO autosave
 *      work — no PATCH /autosave call ever fires, and no save-state pill renders
 *      (zero UI residue). The legacy explicit-Save (PUT replace-all) path is
 *      untouched.
 *
 *   2. FLAG-ON wiring: with the flag true AND an existing plan, the save-state
 *      pill renders and an edit eventually drives a PATCH /autosave.
 *
 * We drive the flag through the env var, read live by a mocked `featureFlags`
 * getter (no module reset — see the mock note below for why), and mock the
 * heavyweight deps (theme, icons, navigation, the workout-builder query hooks)
 * so the mount is deterministic. The autosave API is mocked at the boundary so
 * we can assert call counts without real axios.
 */

import React from "react";
import { render, waitFor, fireEvent, act, within } from "@testing-library/react-native";
import { builderRows } from "../testSupport/builderRows";
import { Alert } from "react-native";

const { closeRow, dotsLine, openDots, openRow, rowsOf, tapDots } = builderRows({ act, fireEvent, within });

// Drive the MWB-4 autosave flag WITHOUT `jest.resetModules()`. The screen
// reads `featureFlags.mwbAutosave` at *render* time (a live property access in
// `autosaveEnabled`), so a module-scope mock whose getter reflects the current
// env var is enough to flip the flag between tests. This avoids resetting the
// module registry mid-test — a reset would hand the freshly-required screen a
// different React instance than the module-scope `@testing-library/react-native`
// import, producing two React copies, a null hook dispatcher, and the
// "Invalid hook call" at `useMemo`. Keeping a single React also keeps RTL's
// auto-cleanup `afterEach` intact, so no test leaks an open handle.
// AIB-5: Ask AI status reads 404 on this backend, so the entry stays hidden.
const [mockAiStatus, mockAiPropose, mockAiApply] = [jest.fn(), jest.fn(), jest.fn()];
jest.mock('../api/aiBuilderApi', () => ({ ...jest.requireActual('../api/aiBuilderApi'), aiBuilderApi: {
  getStatus: (...a: unknown[]) => mockAiStatus(...a), propose: (...a: unknown[]) => mockAiPropose(...a), apply: (...a: unknown[]) => mockAiApply(...a), discard: () => Promise.resolve({ status: 'rejected' }),
} }));

// BUILDER-TOP-M: Redo, Ask AI and History stand behind the three dots, and open once that sheet says that it has gone.
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../testSupport/phoneWindows').MODAL_THAT_SAYS);
jest.mock('../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: { getById: jest.fn().mockRejectedValue(new Error('Catalog unavailable in this isolated undo test')) },
}));

jest.mock("../config/featureFlags", () => {
  const readEnvFlag = () => {
    const raw = process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;
    if (raw == null || raw === "") return false;
    return ["1", "true", "yes", "on"].includes(
      String(raw).trim().toLowerCase(),
    );
  };
  return {
    __esModule: true,
    featureFlags: {
      get mwbAutosave() {
        return readEnvFlag();
      },
    },
    isFeatureEnabled: (key: string) =>
      key === "mwbAutosave" ? readEnvFlag() : false,
  };
});

// ─── Heavyweight-dep stubs (mirror exerciseCatalog.test.tsx) ─────────────────

jest.mock("@expo/vector-icons", () => {
  function Icon() {
    return null;
  }
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});

jest.mock("../theme/ThemeProvider", () => {
  // Source the mock theme from the real semantic tokens (the single source of
  // truth) rather than raw hex literals — keeps the test honest about the
  // palette and satisfies the "no raw hex outside tokens.ts" invariant.
  const { lightTokens } = jest.requireActual("../theme/tokens");
  const semanticColors = lightTokens;
  const Pass = ({ children }: { children: React.ReactNode }) => children;
  return {
    __esModule: true,
    ThemeProvider: Pass,
    default: Pass,
    useTheme: () => ({ semanticColors, colors: semanticColors }),
  };
});

// useReduceMotion pulls a native accessibility module; stub to a stable false.
jest.mock("../screens/client/wearables/components/useReduceMotion", () => ({
  __esModule: true,
  useReduceMotion: () => false,
}));

// Navigation: a minimal route (planId) + a no-op navigation object. The screen
// registers a `beforeRemove` listener to mirror-first flush on back-navigation
// (the stable-flush teardown path), so the stub must expose `addListener`
// returning an unsubscribe; without it the screen's effect throws on mount.
const mockGoBack = jest.fn();
const mockReplace = jest.fn();
const mockAddListener = jest.fn(() => jest.fn());
let mockRouteParams: { planId?: string; openAi?: boolean; clientId?: string; clientName?: string; roman?: object } = { planId: "plan-1" }; // AIB-FINISH-127: new-workout cases
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/routers"), // StackActions and CommonActions
  __esModule: true,
  usePreventRemove: jest.fn(),
  useRoute: () => ({ name: "CoachWorkoutBuilder", params: mockRouteParams }),
  useNavigation: () => ({
    goBack: mockGoBack, addListener: mockAddListener, getState: () => ({ key: "stack" }),
    dispatch: (to: { type: string; payload: { name: string; params: object } }) => (to.type === "REPLACE" ? mockReplace(to.payload.name, to.payload.params) : mockGoBack()),
  }),
}));

// The workout-builder query/mutation hooks — deterministic stand-ins.
const mockRefetch = jest.fn().mockResolvedValue({});
const EXISTING_PLAN = {
  id: "plan-1",
  coach_id: "c1",
  name: "Push day A",
  type: "strength" as const,
  duration_estimate_minutes: 45,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  archived_at: null,
  exercises: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      workout_plan_id: "plan-1",
      exercise_external_id: "bench",
      order: 1,
      sets: 3,
      reps_or_duration_seconds: 10,
      weight_lbs: null,
      rest_seconds: 60,
      superset_group_id: null,
      notes: null,
    },
  ],
};

// The refreshed server truth delivered by the post-replay reconciliation
// refetch: the rescued edit landed, so the server now holds the `deadlift` row
// (and the stale `squat` row a naive racing Save would have re-pushed is gone).
// A distinct object + distinct rows from EXISTING_PLAN so the regression below
// proves the screen ADOPTED refreshed truth rather than echoing the mock.
const RESCUED_PLAN = {
  ...EXISTING_PLAN,
  name: "Rescued name A",
  exercises: [
    {
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      workout_plan_id: "plan-1",
      exercise_external_id: "deadlift",
      order: 1,
      sets: 5,
      reps_or_duration_seconds: 5,
      weight_lbs: null,
      rest_seconds: 120,
      superset_group_id: null,
      notes: null,
    },
  ],
};

// Mutable holder the mocked `useWorkoutPlan` reads each render. Defaults to the
// canonical EXISTING_PLAN; the P2 kill/replay regression starts it at
// `undefined` (the invalidate-driven reconciliation refetch is in flight, so the
// cache has no settled data to adopt yet — keeping the adoption effect from
// recording `initialLoadDoneRef` or consuming the replay's refetchSeq bump
// mid-flight), then swaps it to RESCUED_PLAN once the replay retry is terminal so
// the refreshed server truth is folded in by a clean full replace. Reset in
// beforeEach.
let mockCurrentPlan: typeof EXISTING_PLAN | undefined = EXISTING_PLAN;
// Named mutation spies so the kill/replay regression test can assert the exact
// full-replace payload an explicit Save sends AFTER a replay (it must carry the
// post-replay/refreshed rows, never an empty/reverted set).
const mockUpdateMutateAsync = jest.fn().mockResolvedValue({ id: "plan-1" });
const mockCreateMutateAsync = jest.fn().mockResolvedValue({ id: "plan-1" });
const mockSetExercisesMutateAsync = jest.fn().mockResolvedValue(undefined);
jest.mock("../hooks/useWorkoutBuilder", () => ({
  __esModule: true,
  useWorkoutPlan: () => ({ data: mockCurrentPlan, refetch: mockRefetch }),
  useCreateWorkoutPlan: () => ({
    mutateAsync: mockCreateMutateAsync,
    isPending: false,
  }),
  useUpdateWorkoutPlan: () => ({
    mutateAsync: mockUpdateMutateAsync,
    isPending: false,
  }),
  useSetWorkoutExercises: () => ({
    mutateAsync: mockSetExercisesMutateAsync,
    isPending: false,
  }),
  useAssignWorkoutPlan: () => ({ mutateAsync: jest.fn(), isPending: false }), // AIB-FINISH-127 job 6 ClientCopyBar
}));

jest.mock("../hooks/useExerciseLibrary", () => ({
  __esModule: true,
  useExerciseSearch: () => ({ data: { items: [] } }),
}));

// Mock the autosave API boundary so we can count PATCH calls without axios.
const mockAutosaveCall = jest.fn();
const mockUndoCall = jest.fn();
jest.mock("../api/workoutAutosaveApi", () => {
  class WorkoutAutosaveApiError extends Error {
    kind: string;
    status: number;
    conflict?: unknown;
    cause?: unknown;
    headMoved?: unknown;
    constructor(
      kind: string,
      status: number,
      message: string,
      conflict?: unknown,
      cause?: unknown,
      headMoved?: unknown,
    ) {
      super(message);
      this.kind = kind;
      this.status = status;
      this.conflict = conflict;
      this.cause = cause;
      this.headMoved = headMoved;
    }
    get isNetwork() {
      return this.kind === "network";
    }
  }
  return {
    __esModule: true,
    WorkoutAutosaveApiError,
    workoutAutosaveApi: {
      autosave: (...args: unknown[]) => mockAutosaveCall(...args),
      undo: (...args: unknown[]) => mockUndoCall(...args),
    },
    AUTOSAVE_DEBOUNCE_MS: 800,
  };
});

// Mock the mirror so no AsyncStorage write fires during the test.
// `readAutosaveMirror` defaults to null (no mirror); the kill/replay regression
// test below overrides it per-test with `mockResolvedValueOnce(...)` so only
// that test exercises the on-mount replay path.
const mockReadMirror = jest.fn().mockResolvedValue(null);
const mockClearMirrorIfKey = jest.fn().mockResolvedValue(undefined);
jest.mock("../storage/autosaveMirror", () => ({
  __esModule: true,
  writeAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  readAutosaveMirror: (...args: unknown[]) => mockReadMirror(...args),
  clearAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  clearAutosaveMirrorIfKey: (...args: unknown[]) =>
    mockClearMirrorIfKey(...args),
}));

// The screen now reads `useQueryClient()` directly (MWB-4 #237 R6 P1) to force-
// invalidate the plan cache on replay. `useWorkoutBuilder` is fully mocked so
// the real query client is never otherwise touched — we mock React Query's
// `useQueryClient` to a spy-able stub and assert the exact invalidation keys
// the replay handler fires. (`requireActual` keeps every other RQ export real
// so the screen's other imports are untouched.)
const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
jest.mock("@tanstack/react-query", () => {
  const actual = jest.requireActual("@tanstack/react-query");
  return {
    ...actual,
    __esModule: true,
    useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries, getQueryState: () => undefined, getQueryData: () => undefined }),
  };
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ORIGINAL_FLAG = process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;

function setFlag(on: boolean): void {
  if (on) process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE = "true";
  else delete process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;
}

/** The mocked `featureFlags` getter reads the env var live, so a single
 *  module-scope require (no reset) is correct for both flag states. */
function loadScreen(): React.ComponentType {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require("../screens/coach/CoachWorkoutBuilderScreen").default;
}

beforeEach(() => {
  jest.clearAllMocks();
  // `clearAllMocks` wipes implementations too, so re-establish the defaults the
  // boundary mocks need between tests.
  mockCurrentPlan = EXISTING_PLAN;
  mockRouteParams = { planId: "plan-1" };
  mockAiStatus.mockResolvedValue(null);
  mockReadMirror.mockResolvedValue(null);
  mockClearMirrorIfKey.mockResolvedValue(undefined);
  mockInvalidateQueries.mockResolvedValue(undefined);
  mockRefetch.mockResolvedValue({});
  mockUpdateMutateAsync.mockResolvedValue({ id: "plan-1" });
  mockCreateMutateAsync.mockResolvedValue({ id: "plan-1" });
  mockSetExercisesMutateAsync.mockResolvedValue(undefined);
  mockAutosaveCall.mockResolvedValue({
    head_revision_index: 1,
    lock_token: "feedfacefeedface",
    saved_at: "2026-01-01T00:00:00.000Z",
  });
});

afterEach(() => {
  // RTL's auto-cleanup unmounts the tree (single React, default behaviour).
  // Clear any timers the screen's autosave hook left armed before restoring the
  // real clock so no debounced flush resolves after the test ("Cannot log after
  // tests are done") and keeps a handle open that makes Jest exit 1.
  jest.clearAllTimers();
  jest.useRealTimers();
  if (ORIGINAL_FLAG === undefined)
    delete process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;
  else process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE = ORIGINAL_FLAG;
});

const UNDONE_PLAN = { ...EXISTING_PLAN, name: "Push day A" };

type Screen = Awaited<ReturnType<typeof render>>;

async function editAndSave(
  getByLabelText: Screen["getByLabelText"],
  nextName: string,
) {
  await act(async () => {
    await fireEvent.changeText(getByLabelText("Plan name"), nextName);
  });
  await act(async () => {
    jest.advanceTimersByTime(900);
  });
}

describe("CoachWorkoutBuilderScreen — undo / redo (S-MWB-2)", () => {
  it("flag off: no Undo or Redo button", async () => {
    setFlag(false);
    const Screen = loadScreen();
    const screen = await render(<Screen />);
    expect(screen.queryByLabelText("Undo last change")).toBeNull();
    expect(await dotsLine(screen, "redo")).toBeNull();
  });

  it("undo after a save restores the earlier revision, adopts the new head, and redo goes forward again", async () => {
    setFlag(true);
    jest.useFakeTimers();
    const Screen = loadScreen();
    const screen = await render(<Screen />);
    expect(
      screen.getByLabelText("Undo last change").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));

    await editAndSave(screen.getByLabelText, "Push day B");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        screen.getByLabelText("Undo last change").props.accessibilityState,
      ).toEqual(expect.objectContaining({ disabled: false })),
    );

    mockUndoCall.mockResolvedValueOnce({
      head_revision_index: 2,
      lock_token: "abababababababab",
    });
    mockRefetch.mockResolvedValueOnce({ data: UNDONE_PLAN, isError: false });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(mockUndoCall).toHaveBeenCalledWith("plan-1", {
      to_revision_index: 0,
      expected_head_index: 1,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A"),
    );
    expect(screen.getByText("Undone. Redo puts the change back.")).toBeTruthy();

    // The adopted state is the new baseline: nothing is re-sent.
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockAutosaveCall).toHaveBeenCalledTimes(1);

    // A later edit saves against the head the undo wrote (index 2 + its token).
    await editAndSave(screen.getByLabelText, "Push day C");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(2));
    const batch = (
      mockAutosaveCall.mock.calls[1][0] as {
        body: { base_revision_index: number; lock_token: string };
      }
    ).body;
    expect(batch.base_revision_index).toBe(2);
    expect(batch.lock_token).toBe("abababababababab");
  });

  it("redo goes back to the head the undo left", async () => {
    setFlag(true);
    jest.useFakeTimers();
    const Screen = loadScreen();
    const screen = await render(<Screen />);
    await editAndSave(screen.getByLabelText, "Push day B");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(1));

    mockUndoCall.mockResolvedValueOnce({
      head_revision_index: 2,
      lock_token: "abababababababab",
    });
    mockRefetch.mockResolvedValueOnce({ data: UNDONE_PLAN, isError: false });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(await dotsLine(screen, "redo")).toEqual({ words: "Redo", off: false });
    mockUndoCall.mockResolvedValueOnce({
      head_revision_index: 3,
      lock_token: "cdcdcdcdcdcdcdcd",
    });
    mockRefetch.mockResolvedValueOnce({
      data: { ...EXISTING_PLAN, name: "Push day B" },
      isError: false,
    });
    await tapDots(screen, "redo");
    expect(mockUndoCall).toHaveBeenLastCalledWith("plan-1", {
      to_revision_index: 1,
      expected_head_index: 2,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe("Push day B"),
    );
  });

  it("a pruned revision (404) says what happened, changes nothing, and clears the undo history", async () => {
    setFlag(true);
    jest.useFakeTimers();
    const Screen = loadScreen();
    const screen = await render(<Screen />);
    await editAndSave(screen.getByLabelText, "Push day B");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(1));

    const { WorkoutAutosaveApiError } = jest.requireMock(
      "../api/workoutAutosaveApi",
    ) as {
      WorkoutAutosaveApiError: new (
        kind: string,
        status: number,
        message: string,
      ) => Error;
    };
    mockUndoCall.mockRejectedValueOnce(
      new WorkoutAutosaveApiError("gone", 404, "gone"),
    );
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(screen.getByText(/no longer kept/)).toBeTruthy();
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
    expect(screen.getByLabelText("Plan name").props.value).toBe("Push day B");
    expect(
      screen.getByLabelText("Undo last change").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));
  });

  it("a non-HTTP failure is an unknown outcome: could not confirm, reference, support path, editing paused", async () => {
    setFlag(true);
    jest.useFakeTimers();
    const Screen = loadScreen();
    const screen = await render(<Screen />);
    await editAndSave(screen.getByLabelText, "Push day B");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(1));
    mockUndoCall.mockRejectedValueOnce(new Error("boom"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(
      screen.getByText(
        /could not confirm whether the change was undone.*Tap Check again.*contact support \(Settings, Help\) and quote reference [A-Z0-9]{1,8}\./,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/nothing was undone/)).toBeNull();
    expect(screen.getByLabelText("Check again")).toBeTruthy();
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);
  });
});

// ─── S-MWB-3: history barrier (B-328-5) and unknown outcomes (B-328-6) ─────

type ApiErrorCtor = new (
  kind: string,
  status: number,
  message: string,
  conflict?: unknown,
  cause?: unknown,
  headMoved?: unknown,
) => Error;

function apiError(): ApiErrorCtor {
  return (
    jest.requireMock("../api/workoutAutosaveApi") as {
      WorkoutAutosaveApiError: ApiErrorCtor;
    }
  ).WorkoutAutosaveApiError;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function mountWithOneSave() {
  setFlag(true);
  jest.useFakeTimers();
  const Screen = loadScreen();
  const screen = await render(<Screen />);
  await editAndSave(screen.getByLabelText, "Push day B");
  await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(
      screen.getByLabelText("Undo last change").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: false })),
  );
  return screen;
}

describe("CoachWorkoutBuilderScreen — history barrier and unknown outcomes (S-MWB-3)", () => {
  it("B-328-5: while an undo is in flight the editor is read-only, and typing, adding or removing a row is never lost to the returned copy", async () => {
    const screen = await mountWithOneSave();
    const pending = deferred<{
      head_revision_index: number;
      lock_token: string;
    }>();
    mockUndoCall.mockReturnValueOnce(pending.promise);
    mockRefetch.mockResolvedValueOnce({ data: UNDONE_PLAN, isError: false });

    // BUILDER-TOP-M: one page over the workout at a time. Undo does not start under the page of an exercise, and none opens over it.
    await openRow(screen);
    await act(async () => {
      fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(mockUndoCall).not.toHaveBeenCalled();
    await closeRow(screen);
    await act(async () => {
      fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    await waitFor(() => expect(mockUndoCall).toHaveBeenCalledTimes(1));

    // Read-only while the request is out.
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);
    expect(
      screen.getByTestId("row-0-header").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));
    expect(
      screen.getByTestId("builder-add").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));

    // The coach tries to type and to open the row: nothing changes.
    await act(async () => {
      fireEvent.changeText(
        screen.getByLabelText("Plan name"),
        "Typed meanwhile",
      );
      fireEvent.press(screen.getByTestId("row-0-header"));
    });
    expect(screen.queryByTestId("builder-exercise-page")).toBeNull();
    expect(screen.getByLabelText("Plan name").props.value).toBe("Push day B");
    expect(rowsOf(screen)).toHaveLength(1);

    await act(async () => {
      pending.resolve({
        head_revision_index: 2,
        lock_token: "abababababababab",
      });
      await pending.promise;
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A"),
    );
    expect(screen.getByLabelText("Plan name").props.editable).not.toBe(false);
    // Nothing typed during the request was queued behind the undo.
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockAutosaveCall).toHaveBeenCalledTimes(1);
  });

  it("B-328-6: a committed undo whose response was lost says could not confirm, keeps editing paused, and Check again confirms it with the same fence", async () => {
    const screen = await mountWithOneSave();
    const ApiError = apiError();
    mockUndoCall.mockRejectedValueOnce(new ApiError("network", 0, "offline"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(
      screen.getByText(/could not confirm whether the change was undone/),
    ).toBeTruthy();
    expect(screen.queryByText(/nothing was undone/)).toBeNull();
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);
    expect(
      screen.getByLabelText("Undo last change").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));

    // The first request had landed: the fenced retry finds the head one step on.
    mockUndoCall.mockRejectedValueOnce(
      new ApiError("conflict", 409, "moved", undefined, undefined, {
        error: "undo_head_moved",
        head_revision_index: 2,
        lock_token: "abababababababab",
      }),
    );
    mockRefetch.mockResolvedValueOnce({ data: UNDONE_PLAN, isError: false });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Check again"));
    });
    expect(mockUndoCall).toHaveBeenCalledTimes(2);
    expect(mockUndoCall.mock.calls[1]).toEqual(mockUndoCall.mock.calls[0]);
    expect(mockUndoCall.mock.calls[1][1]).toEqual({
      to_revision_index: 0,
      expected_head_index: 1,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A"),
    );
    expect(screen.getByText("Undone. Redo puts the change back.")).toBeTruthy();
    expect(screen.queryByLabelText("Check again")).toBeNull();
    expect(await dotsLine(screen, "redo")).toEqual({ words: "Redo", off: false });

    // The next edit saves on the adopted head, never the pre-undo one.
    await editAndSave(screen.getByLabelText, "Push day C");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(2));
    const batch = (
      mockAutosaveCall.mock.calls[1][0] as {
        body: { base_revision_index: number; lock_token: string };
      }
    ).body;
    expect(batch.base_revision_index).toBe(2);
    expect(batch.lock_token).toBe("abababababababab");
  });

  it("B-328-6: a 5xx that never committed is applied by Check again", async () => {
    const screen = await mountWithOneSave();
    const ApiError = apiError();
    mockUndoCall.mockRejectedValueOnce(new ApiError("server", 503, "down"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(
      screen.getByText(
        /could not confirm whether the change was undone.*quote reference [A-Z0-9]{1,8}\./,
      ),
    ).toBeTruthy();
    mockUndoCall.mockResolvedValueOnce({
      head_revision_index: 2,
      lock_token: "abababababababab",
    });
    mockRefetch.mockResolvedValueOnce({ data: UNDONE_PLAN, isError: false });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Check again"));
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A"),
    );
    expect(screen.getByText("Undone. Redo puts the change back.")).toBeTruthy();
  });

  it("B-328-6: a failed reconciliation fetch keeps editing paused, and Check again loads and adopts the copy", async () => {
    const screen = await mountWithOneSave();
    mockUndoCall.mockResolvedValueOnce({
      head_revision_index: 2,
      lock_token: "abababababababab",
    });
    mockRefetch.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(
      screen.getByText(
        /The change was undone, but the updated workout did not load/,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);
    expect(screen.getByLabelText("Plan name").props.value).toBe("Push day B");

    // Still offline: stays paused, no second undo is sent.
    mockRefetch.mockResolvedValueOnce({ data: undefined, isError: true });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Check again"));
    });
    expect(mockUndoCall).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);

    mockRefetch.mockResolvedValueOnce({ data: UNDONE_PLAN, isError: false });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Check again"));
    });
    expect(mockUndoCall).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A"),
    );
    expect(screen.getByLabelText("Plan name").props.editable).not.toBe(false);
    await editAndSave(screen.getByLabelText, "Push day C");
    await waitFor(() => expect(mockAutosaveCall).toHaveBeenCalledTimes(2));
    const batch = (
      mockAutosaveCall.mock.calls[1][0] as {
        body: { base_revision_index: number; lock_token: string };
      }
    ).body;
    expect(batch.base_revision_index).toBe(2);
  });

  it("B-328-6: a head moved by another session shows the latest version and resets the history", async () => {
    const screen = await mountWithOneSave();
    const ApiError = apiError();
    mockUndoCall.mockRejectedValueOnce(
      new ApiError("conflict", 409, "moved", undefined, undefined, {
        error: "undo_head_moved",
        head_revision_index: 5,
        lock_token: "cdcdcdcdcdcdcdcd",
      }),
    );
    mockRefetch.mockResolvedValueOnce({
      data: { ...EXISTING_PLAN, name: "Edited on the web" },
      isError: false,
    });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Plan name").props.value).toBe(
        "Edited on the web",
      ),
    );
    expect(
      screen.getByText(/changed in another session, so Undo history was reset/),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Undo last change").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));
    expect(await dotsLine(screen, "redo")).toEqual({ words: "Redo", off: true });
  });

  it("B-356-2: a Check again refused with 401 keeps editing paused and never says nothing was undone", async () => {
    const screen = await mountWithOneSave();
    const ApiError = apiError();
    mockUndoCall.mockRejectedValueOnce(new ApiError("network", 0, "offline"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    mockUndoCall.mockRejectedValueOnce(new ApiError("unauthorized", 401, "expired"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Check again"));
    });
    expect(screen.queryByText(/nothing was undone/)).toBeNull();
    expect(screen.getByText(/Your session has ended, so the app could not confirm/)).toBeTruthy();
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);
    expect(screen.getByLabelText("Check again")).toBeTruthy();
  });

  it("B-356-1: an undo_head_moved 409 without head and lock token is unconfirmed, not a refusal", async () => {
    const screen = await mountWithOneSave();
    const ApiError = apiError();
    mockUndoCall.mockRejectedValueOnce(
      new ApiError("conflict", 409, "moved", undefined, {
        isAxiosError: true,
        response: {
          status: 409,
          data: { statusCode: 409, code: "undo_head_moved", error: "undo_head_moved" },
        },
      }),
    );
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(screen.queryByText(/nothing was undone/)).toBeNull();
    expect(screen.getByText(/could not confirm whether the change was undone/)).toBeTruthy();
    expect(screen.getByLabelText("Plan name").props.editable).toBe(false);
    expect(screen.getByLabelText("Check again")).toBeTruthy();
  });

  it("a definite refusal (403) still says nothing was undone and reopens editing", async () => {
    const screen = await mountWithOneSave();
    const ApiError = apiError();
    mockUndoCall.mockRejectedValueOnce(new ApiError("forbidden", 403, "no"));
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Undo last change"));
    });
    expect(screen.getByText(/so nothing was undone/)).toBeTruthy();
    expect(screen.queryByLabelText("Check again")).toBeNull();
    expect(screen.getByLabelText("Plan name").props.editable).not.toBe(false);
  });
});

describe("CoachWorkoutBuilderScreen — Ask AI (AIB-5)", () => {
  const STATUS = (state: string) => ({ state, create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: "AI-suggested, coach-approved" });
  const press = (screen: Screen, id: string) => act(async () => { await fireEvent.press(screen.getByTestId(id)); });

  /** The field of Roman's strip, once the status has come. */
  const openAskAi = async (screen: Screen) => {
    await waitFor(() => expect(screen.getByTestId("ai-prompt-bar")).toBeTruthy());
    await press(screen, "ai-prompt-bar");
  };
  const mount = async (status: object | null) => {
    setFlag(true);
    if (status instanceof Error) mockAiStatus.mockRejectedValue(status);
    else mockAiStatus.mockResolvedValue(status);
    const Screen = loadScreen();
    return render(<Screen />);
  };

  it("status 404 (a coach who does not own the client list gets that): no strip and no line behind the three dots", async () => {
    const screen = await mount(null);
    await waitFor(() => expect(mockAiStatus).toHaveBeenCalled());
    await act(async () => {});
    expect([screen.queryByTestId("roman-strip"), await dotsLine(screen, "ai")]).toEqual([null, null]);
  });

  it.each([
    ["paused", STATUS("paused"), /^Ask Roman is paused for maintenance\. Your workouts are unchanged\.$/], ["not_configured", STATUS("not_configured"), /^Ask Roman is paused/],
    ["unreadable (network), with a retry", new Error("socket"), /^No connection\./],
  ])("status %s: Roman stands there and says so without a tap; no field, nothing proposed", async (_label, status, copy) => {
    const screen = await mount(status);
    await waitFor(() => expect(screen.getByTestId("ai-builder-blocked").props.children).toMatch(copy));
    await tapDots(screen, "ai"); // the line behind the three dots leads to the strip, and changes nothing
    [expect(screen.queryByTestId("ai-builder-input") ?? screen.queryByTestId("ai-prompt-bar")).toBeNull(), expect(mockAiPropose).not.toHaveBeenCalled()];
    if (status instanceof Error) expect(screen.getByTestId("ai-builder-retry")).toBeTruthy();
  });

  const applyOnce = async (ref: object | null, refetched: Promise<unknown>) => { // ref as aiBuilderApi hands it over (b#809's plan id -> null)
    const exercise = { id: "bench", name: "Bench press", thumbnail_url: null };
    const own = { order: 0, exercise_external_id: "bench", sets: 3, reps_or_duration_seconds: 10, rest_seconds: 60, weight_lbs: null };
    const changes = [{ change_id: "c1", kind: "changed", op: {}, before: own, after: { ...own, sets: 4 }, exercise, reason: "One step.", warnings: [] }];
    mockAiPropose.mockResolvedValue({ draft_id: "d1", summary: "1 change.", dropped: [], context_used: [], screening_flag: false, changes });
    [mockAiApply.mockResolvedValue({ status: "approved", materialised_ref: ref }), mockRefetch.mockReturnValue(refetched)];
    const screen = await mount(STATUS("on"));
    await openAskAi(screen);
    await act(async () => { await fireEvent.changeText(screen.getByTestId("ai-builder-input"), "progress this"); });
    await press(screen, "ai-builder-send");
    await waitFor(() => expect(screen.getByTestId("ai-builder-apply")).toBeTruthy());
    expect(mockAiPropose).toHaveBeenCalledWith(expect.objectContaining({ mode: "edit", plan_id: "plan-1", lock_token: undefined }));
    await press(screen, "ai-builder-apply");
    expect(mockAiApply).toHaveBeenCalledWith("d1", ["c1"]);
    return screen;
  };

  it("b#809 plan id reply: the fresh plan from the awaited GET is adopted (never the cached copy), and the next change goes on top of it", async () => {
    let deliver!: (v: unknown) => void;
    const screen = await applyOnce(null, new Promise((resolve) => { deliver = resolve; }));
    const fresh = { ...EXISTING_PLAN, exercises: EXISTING_PLAN.exercises.map((row) => ({ ...row, sets: 4 })) };
    // ASK-ROMAN-BESIDE-M: until that copy is read the draft stands in the plan, and the coach's own line is not there to change.
    [expect(screen.getByTestId("ai-change-c1")).toBeTruthy(), expect(screen.getByText("Applying")).toBeTruthy(), expect(rowsOf(screen)).toEqual([])];
    await act(async () => { [(mockCurrentPlan = fresh), deliver({ data: fresh, isError: false })]; }); // the cached plan stays until here
    await waitFor(() => expect(rowsOf(screen)[0].sets).toBe("4"));
    [expect(screen.getByText("Done. 1 change is in your plan.")).toBeTruthy(), expect(screen.queryByTestId("ai-toast-undo")).toBeNull()];
    // BUILDER-TOP-2-M: it saves by itself: the one change, and none of what Ask AI has saved.
    mockAutosaveCall.mockClear();
    await act(async () => { fireEvent.changeText(screen.getByLabelText("Plan name"), "Legs"); });
    await waitFor(() => expect(mockAutosaveCall.mock.calls.map(([call]) => call.body.ops)).toEqual([[{ op: "plan_meta", meta: { name: "Legs" } }]]), { timeout: 3_000 });
    expect(mockSetExercisesMutateAsync).not.toHaveBeenCalled();
  });

  it("apply with a head token adopts the server rows, and Undo beside Roman calls the undo route for that change", async () => {
    const screen = await applyOnce({ plan_id: "plan-1", revision_index: 1, lock_token: "abcdefabcdefabcd" }, Promise.resolve({ data: { ...EXISTING_PLAN, name: "AI push day" }, isError: false }));
    await waitFor(() => expect(screen.getByText("Done. 1 change is in your plan.")).toBeTruthy());
    expect(screen.queryByTestId("ai-builder-review")).toBeNull();
    expect(screen.getByLabelText("Plan name").props.value).toBe("AI push day");

    mockUndoCall.mockResolvedValueOnce({ head_revision_index: 2, lock_token: "abababababababab" });
    mockRefetch.mockResolvedValueOnce({ data: EXISTING_PLAN, isError: false });
    await press(screen, "ai-toast-undo");
    expect(mockUndoCall).toHaveBeenCalledWith("plan-1", { to_revision_index: 0, expected_head_index: 1 });
    [expect(screen.queryByText(/^Done\./)).toBeNull(), expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A")];
  });

  it("the read after Apply never comes: after ten seconds the page goes on, and Roman still says what was applied", async () => {
    jest.useFakeTimers();
    const screen = await applyOnce(null, new Promise(() => undefined));
    expect(screen.getByText("Applying")).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(10_500); });
    [expect(screen.queryByTestId("ai-builder-review")).toBeNull(), expect(screen.getByText("Done. 1 change is in your plan.")).toBeTruthy()];
  });
});

describe("CoachWorkoutBuilderScreen — Ask AI on a new workout (AIB-FINISH-127 U3)", () => {
  const ON = { state: "on", create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: "AI-suggested, coach-approved" };
  const press = (screen: Screen, id: string) => act(async () => { await fireEvent.press(screen.getByTestId(id)); });
  const mountNew = async (params: typeof mockRouteParams, status: object = ON) => {
    [setFlag(true), (mockRouteParams = params), mockAiStatus.mockResolvedValue(status), mockCreateMutateAsync.mockResolvedValue({ id: "new-1" })];
    if (!params.planId) mockCurrentPlan = undefined;
    const Screen = loadScreen();
    return render(<Screen />);
  };
  const reopened = () => expect(mockReplace).toHaveBeenCalledWith("CoachWorkoutBuilder", { planId: "new-1", openAi: true, roman: expect.objectContaining({ state: "on" }) }); // the status goes along: Roman stands there at once

  it.each([
    new Error("Request failed with status code 400"),
    { response: { status: 400, data: { message: "name must be a string" } } },
    { response: { status: 400, data: { message: "Exercise order values must be unique within a plan" } } },
    { response: { status: 400, data: { message: "Any server message" } } },
  ])("explicit Save shows plain copy and stays on the draft after a failure", async (error) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    setFlag(false);
    const Screen = loadScreen();
    const screen = await render(<Screen />);
    mockUpdateMutateAsync.mockRejectedValueOnce(error);
    await fireEvent.press(screen.getByLabelText("Save changes"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Could not save workout", "The workout could not be saved. Try again in a moment."));
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Plan name").props.value).toBe("Push day A");
    alert.mockRestore();
  });

  it("the field invites a description (no save-first dead end); a tap saves through Create plan and reopens the saved plan with Ask AI open", async () => {
    const alert = jest.spyOn(Alert, "alert");
    const screen = await mountNew({});
    await waitFor(() => expect(screen.getByTestId("ai-prompt-bar")).toBeTruthy());
    [expect(screen.getByText("Ask Roman to build this workout")).toBeTruthy(), expect(screen.queryByText(/Save this workout first/)).toBeNull()];
    await press(screen, "ai-prompt-bar");
    expect(mockCreateMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ name: "New workout", type: "strength" }));
    expect(mockSetExercisesMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ planId: "new-1", rows: [] }));
    [reopened(), expect(alert).not.toHaveBeenCalled(), expect(mockGoBack).not.toHaveBeenCalled()];
    alert.mockRestore();
  });

  it("a failed save shows its own copy and keeps the coach on the screen", async () => {
    const screen = await mountNew({});
    mockCreateMutateAsync.mockRejectedValueOnce(new Error("offline"));
    await waitFor(() => expect(screen.getByTestId("ai-prompt-bar")).toBeTruthy());
    await press(screen, "ai-prompt-bar");
    expect(screen.getByTestId("ai-save-error").props.children).toMatch(/^The workout could not be saved, so Ask Roman did not open\./);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("paused: the strip says so without a tap, there is no field, and nothing is saved", async () => {
    const screen = await mountNew({}, { ...ON, state: "paused" });
    await waitFor(() => expect(screen.getByTestId("ai-builder-blocked").props.children).toMatch(/^Ask Roman is paused/));
    expect(screen.queryByTestId("ai-prompt-bar")).toBeNull();
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it("arriving on the saved plan with openAi opens the field without another tap", async () => {
    const screen = await mountNew({ planId: "plan-1", openAi: true });
    await waitFor(() => expect(screen.getByTestId("ai-builder-input")).toBeTruthy());
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it("New workout with AI (a new workout with openAi) saves and reopens straight into Ask AI", async () => {
    await mountNew({ openAi: true });
    await waitFor(() => reopened());
    expect(mockCreateMutateAsync).toHaveBeenCalledTimes(1);
  });

  it("job 6: a client's copy opens in Ask AI with the client's copy bar, and propose carries client_id", async () => {
    mockAiPropose.mockResolvedValue({ draft_id: "d1", summary: "0 changes.", dropped: [], context_used: [], screening_flag: false, changes: [] });
    const screen = await mountNew({ planId: "plan-1", openAi: true, clientId: "client-1", clientName: "Sam Lee" });
    await waitFor(() => expect(screen.getByTestId("ai-builder-input")).toBeTruthy());
    expect(screen.getByText(/^Sam's copy\./)).toBeTruthy();
    await act(async () => { await fireEvent.changeText(screen.getByTestId("ai-builder-input"), "fit this to Sam"); });
    await press(screen, "ai-builder-send");
    expect(mockAiPropose).toHaveBeenCalledWith(expect.objectContaining({ plan_id: "plan-1", client_id: "client-1" }));
  });
});
