/**
 * Programs fix round (B-358-2 / B-358-3) — "Remove from program" acts on
 * every run of the program a client is on, so the screen offers one Remove
 * per client and the confirmation states that scope; failure telemetry never
 * carries a client name or a package title.
 */
import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

const mockNavigation = { navigate: jest.fn(), setOptions: jest.fn() };
const mockAssignees = jest.fn();
const mockUnassign = jest.fn();
const mockAttach = jest.fn();
const mockCapture = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("../../../../theme/ThemeProvider", () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => "#123456" }) }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: [
      {
        id: "pkg1",
        title: "Private Package Title",
        priceCents: 0,
        currency: "usd",
        status: "active",
        subscriberCount: 3,
        archivedAt: null,
      },
    ],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("../../../../services/sentry", () => ({
  captureError: (...a: unknown[]) => mockCapture(...a),
}));
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {},
  coachApi: {},
}));
jest.mock("../../../../hooks/usePrograms", () => ({
  useProgram: () => ({
    data: { id: "p1", name: "Master", packages: [] },
    isLoading: false,
    error: null,
  }),
  useProgramRevisions: () => ({ data: { items: [] }, isLoading: false }),
  useProgramAssignees: (...a: unknown[]) => mockAssignees(...a),
  useInvalidatePrograms: () => async () => undefined,
}));
jest.mock("../../../../api/programsApi", () => ({
  ...jest.requireActual("../../../../api/programsApi"),
  programsApi: { unassign: (...a: unknown[]) => mockUnassign(...a) },
}));
jest.mock("../../../../api/packagesApi", () => ({ coachPackagesApi: {} }));
jest.mock("../../../../api/packageContentsApi", () => ({
  coachPackageContentsApi: {
    attach: (...a: unknown[]) => mockAttach(...a),
  },
}));

import ProgramHistoryScreen from "../ProgramHistoryScreen";
import ProgramPackagesScreen from "../ProgramPackagesScreen";

function fake<T>(v: unknown): T {
  return v as T;
}
const props = <T,>() =>
  fake<T>({
    route: { params: { programId: "p1" } },
    navigation: mockNavigation,
  });

const run1 = {
  client_id: "c1",
  client_name: "Synthetic Person",
  copy_program_id: "run1",
  start_date: "2026-09-07",
  end_date: "2026-10-02",
  workouts: 12,
  completed: 10,
};
const run2 = {
  ...run1,
  copy_program_id: "run2",
  start_date: "2026-11-02",
  end_date: "2026-11-27",
  workouts: 5,
  completed: 0,
};

function assigneesReturn(items: unknown[], hasNextPage = false) {
  return {
    data: { pages: [{ items, next_cursor: hasNextPage ? "n" : null }] },
    isLoading: false,
    error: null,
    hasNextPage,
    isFetchingNextPage: false,
    refetch: jest.fn(),
    fetchNextPage: jest.fn(),
  };
}

async function confirmRemove() {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const screen = await render(
    <ProgramHistoryScreen
      {...props<Parameters<typeof ProgramHistoryScreen>[0]>()}
    />,
  );
  const removes = screen.getAllByLabelText("Remove");
  await fireEvent.press(removes[0]);
  return { screen, removes, alert };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  mockAssignees.mockReturnValue(assigneesReturn([run2, run1]));
  mockUnassign.mockResolvedValue({ removed_workouts: 7, kept_workouts: 10 });
});

it("US-UNITS-M: each run names its first and its last day month first", async () => {
  const iso = { ...run2, start_date: "2026-11-02T00:00:00.000Z", end_date: "2026-11-27T00:00:00.000Z" };
  mockAssignees.mockReturnValue(assigneesReturn([iso, run1]));
  const screen = await render(<ProgramHistoryScreen {...props<Parameters<typeof ProgramHistoryScreen>[0]>()} />);
  expect(screen.getByText("November 2, 2026 to November 27, 2026 · 0 of 5 workouts done")).toBeTruthy();
  expect(screen.getByText("September 7, 2026 to October 2, 2026 · 10 of 12 workouts done")).toBeTruthy();
  expect(screen.queryByText(/2026-/)).toBeNull();
});

describe("ProgramHistoryScreen Remove scope (B-358-2)", () => {
  it("a client on two runs gets one Remove whose confirmation covers every run", async () => {
    const { removes, alert } = await confirmRemove();
    expect(removes).toHaveLength(1);
    const message = String(alert.mock.calls[0][1]);
    expect(message).toContain("is on 2 runs of this program");
    expect(message).toContain(
      "Every run of this program on their plan, including copies delivered by a package",
    );
    // 2 + 5 not finished across both runs. COACH-REMOVES-ANY-M: the old words were not true, a workout that is open leaves too.
    expect(message).toContain("This takes away the 7 workouts Synthetic has not finished, any missed ones included. The 10 finished ones stay in the history. If Synthetic has one open right now, it leaves the plan too, and it still counts when Synthetic finishes it. This cannot be undone.");
    expect(message).not.toMatch(/upcoming|already started|not yet started/);
    expect(removes[0].props.accessibilityHint).toBe("Takes this program off Synthetic Person's plan");
  });

  it.each([
    [10, 10, "No unfinished workout is left to take away. The 10 finished ones stay in the history. This cannot be undone."],
    [2, 1, "This takes away the one workout Synthetic has not finished. The finished one stays in the history. If"],
  ])("a client with %s workouts, %s of them finished", async (workouts, completed, words) => {
    mockAssignees.mockReturnValue(assigneesReturn([{ ...run1, workouts, completed }]));
    const { alert } = await confirmRemove();
    expect(alert.mock.calls[0][1]).toContain(`including copies delivered by a package, is taken off. ${words}`);
  });

  it("with more clients still to load, no count is promised", async () => {
    mockAssignees.mockReturnValue(assigneesReturn([run2, run1], true));
    const { alert } = await confirmRemove();
    const message = String(alert.mock.calls[0][1]);
    expect(message).toContain("Every run of this program");
    expect(message).toContain("This takes away every workout Synthetic has not finished, any missed ones included. Finished ones stay in the history.");
    expect(message.replace("2 runs", "")).not.toMatch(/\d/);
  });

  it("after removal the server's own totals are shown", async () => {
    const { screen, alert } = await confirmRemove();
    const remove = alert.mock.calls[0][2]!.find((b) => b.text === "Remove")!;
    await act(async () => {
      await remove.onPress!();
    });
    expect(mockUnassign).toHaveBeenCalledWith("p1", "c1", expect.any(String));
    expect(
      screen.getByText(
        "Synthetic Person is off this program. 7 workouts were taken away, 10 finished ones stay.",
      ),
    ).toBeTruthy();
  });

  it("another phone was faster: no number of 0 workouts", async () => {
    mockUnassign.mockResolvedValue({ removed_workouts: 0, kept_workouts: 10 });
    const { screen, alert } = await confirmRemove();
    await act(async () => { await alert.mock.calls[0][2]![1].onPress!(); });
    expect(screen.getByText("Synthetic Person is off this program.")).toBeTruthy();
  });
});

describe("Programs failure telemetry carries no names (B-358-3)", () => {
  it("a failed removal sends no client name to telemetry", async () => {
    mockUnassign.mockRejectedValueOnce(new Error("Network Error"));
    const { alert } = await confirmRemove();
    const remove = alert.mock.calls[0][2]!.find((b) => b.text === "Remove")!;
    await act(async () => {
      await remove.onPress!();
    });
    await waitFor(() => expect(mockCapture).toHaveBeenCalled());
    expect(JSON.stringify(mockCapture.mock.calls)).not.toContain(
      "Synthetic Person",
    );
  });

  it("a failed package attach sends no package title to telemetry", async () => {
    mockAttach.mockRejectedValueOnce(new Error("Network Error"));
    const screen = await render(
      <ProgramPackagesScreen
        {...props<Parameters<typeof ProgramPackagesScreen>[0]>()}
      />,
    );
    await act(async () => {
      await fireEvent.press(
        screen.getByLabelText(
          "Private Package Title, Free ($0), active, 3 clients",
        ),
      );
    });
    await waitFor(() => expect(mockCapture).toHaveBeenCalled());
    expect(JSON.stringify(mockCapture.mock.calls)).not.toContain(
      "Private Package Title",
    );
  });
});
