/**
 * LS lens round 2: the real builder screen on the phone's engine. Mocks from:
 * TIMED-SETS-M (agent 196): the coach builder row counts in Reps or Seconds
 * (K3-S-40 "Reps", K3-S-41 "Seconds", under K3-C-19 "Count by"). The choice is
 * saved by the explicit Save (PUT, a full replace, so every row sends the unit
 * it has) and by autosave (only the row that changed). A row the server sent
 * without a unit reads Reps and is sent back without one.
 *
 * The screen mocks are copied from coachWorkoutBuilderAutosave.test.tsx.
 */
import React from 'react';
import { render, waitFor, fireEvent, act, within } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

// AIB-5: Ask AI status reads 404 (current production backend), so the entry stays hidden.
jest.mock('../api/aiBuilderApi', () => ({ ...jest.requireActual('../api/aiBuilderApi'), aiBuilderApi: { getStatus: () => Promise.resolve(null) } }));
jest.mock('../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: { getById: jest.fn().mockRejectedValue(new Error('Catalog unavailable in this isolated autosave test')) },
}));

// Drive the MWB-4 autosave flag WITHOUT `jest.resetModules()`. The screen
// reads `featureFlags.mwbAutosave` at *render* time (a live property access in
// `autosaveEnabled`), so a module-scope mock whose getter reflects the current
// env var is enough to flip the flag between tests. This avoids resetting the
// module registry mid-test — a reset would hand the freshly-required screen a
// different React instance than the module-scope `@testing-library/react-native`
// import, producing two React copies, a null hook dispatcher, and the
// "Invalid hook call" at `useMemo`. Keeping a single React also keeps RTL's
// auto-cleanup `afterEach` intact, so no test leaks an open handle.
jest.mock('../config/featureFlags', () => {
  const readEnvFlag = () => {
    const raw = process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;
    if (raw == null || raw === '') return false;
    return ['1', 'true', 'yes', 'on'].includes(String(raw).trim().toLowerCase());
  };
  return {
    __esModule: true,
    featureFlags: {
      get mwbAutosave() {
        return readEnvFlag();
      },
    },
    isFeatureEnabled: (key: string) =>
      key === 'mwbAutosave' ? readEnvFlag() : false,
  };
});

// ─── Heavyweight-dep stubs (mirror exerciseCatalog.test.tsx) ─────────────────


jest.mock('../theme/ThemeProvider', () => {
  // Source the mock theme from the real semantic tokens (the single source of
  // truth) rather than raw hex literals — keeps the test honest about the
  // palette and satisfies the "no raw hex outside tokens.ts" invariant.
  const { lightTokens } = jest.requireActual('../theme/tokens');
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
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({
  __esModule: true,
  useReduceMotion: () => false,
}));

// Navigation: a minimal route (planId) + a no-op navigation object. The screen
// registers a `beforeRemove` listener to mirror-first flush on back-navigation
// (the stable-flush teardown path), so the stub must expose `addListener`
// returning an unsubscribe; without it the screen's effect throws on mount.
const mockGoBack = jest.fn();
const mockAddListener = jest.fn(() => jest.fn());
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useRoute: () => ({ params: { planId: 'plan-1' } }),
  useNavigation: () => ({ goBack: mockGoBack, addListener: mockAddListener }),
}));

// The workout-builder query/mutation hooks — deterministic stand-ins.
const mockRefetch = jest.fn().mockResolvedValue({});
const EXISTING_PLAN = {
  id: 'plan-1',
  coach_id: 'c1',
  name: 'Push day A',
  type: 'strength' as const,
  duration_estimate_minutes: 45,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  archived_at: null,
  exercises: [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      workout_plan_id: 'plan-1',
      exercise_external_id: 'bench',
      order: 1,
      sets: 3,
      reps_or_duration_seconds: 10,
      weight_lbs: null,
      rest_seconds: 60,
      superset_group_id: null,
      notes: null,
    },
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      workout_plan_id: 'plan-1',
      exercise_external_id: 'plank',
      order: 2,
      sets: 3,
      reps_or_duration_seconds: 60,
      unit: 'seconds' as const,
      weight_lbs: null,
      rest_seconds: 30,
      superset_group_id: null,
      notes: null,
    },
  ],
};

// The plan the mocked `useWorkoutPlan` returns.
let mockCurrentPlan: typeof EXISTING_PLAN | undefined = EXISTING_PLAN;
// Named mutation spies so the kill/replay regression test can assert the exact
// full-replace payload an explicit Save sends AFTER a replay (it must carry the
// post-replay/refreshed rows, never an empty/reverted set).
const mockUpdateMutateAsync = jest.fn().mockResolvedValue({ id: 'plan-1' });
const mockCreateMutateAsync = jest.fn().mockResolvedValue({ id: 'plan-1' });
const mockSetExercisesMutateAsync = jest.fn().mockResolvedValue(undefined);
jest.mock('../hooks/useWorkoutBuilder', () => ({
  __esModule: true,
  useWorkoutPlan: () => ({ data: mockCurrentPlan, refetch: mockRefetch }),
  useCreateWorkoutPlan: () => ({ mutateAsync: mockCreateMutateAsync, isPending: false }),
  useUpdateWorkoutPlan: () => ({ mutateAsync: mockUpdateMutateAsync, isPending: false }),
  useSetWorkoutExercises: () => ({
    mutateAsync: mockSetExercisesMutateAsync,
    isPending: false,
  }),
}));

jest.mock('../hooks/useExerciseLibrary', () => ({
  __esModule: true,
  useExerciseSearch: () => ({ data: { items: [] } }),
}));

// Mock the autosave API boundary so we can count PATCH calls without axios.
const mockAutosaveCall = jest.fn();
jest.mock('../api/workoutAutosaveApi', () => {
  class WorkoutAutosaveApiError extends Error {
    kind: string;
    status: number;
    conflict?: unknown;
    constructor(kind: string, status: number, message: string, conflict?: unknown) {
      super(message);
      this.kind = kind;
      this.status = status;
      this.conflict = conflict;
    }
    get isNetwork() {
      return this.kind === 'network';
    }
  }
  return {
    __esModule: true,
    WorkoutAutosaveApiError,
    workoutAutosaveApi: {
      autosave: (...args: unknown[]) => mockAutosaveCall(...args),
      undo: jest.fn(),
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
jest.mock('../storage/autosaveMirror', () => ({
  __esModule: true,
  writeAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  readAutosaveMirror: (...args: unknown[]) => mockReadMirror(...args),
  clearAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  clearAutosaveMirrorIfKey: (...args: unknown[]) => mockClearMirrorIfKey(...args),
}));

// The screen now reads `useQueryClient()` directly (MWB-4 #237 R6 P1) to force-
// invalidate the plan cache on replay. `useWorkoutBuilder` is fully mocked so
// the real query client is never otherwise touched — we mock React Query's
// `useQueryClient` to a spy-able stub and assert the exact invalidation keys
// the replay handler fires. (`requireActual` keeps every other RQ export real
// so the screen's other imports are untouched.)
const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
jest.mock('@tanstack/react-query', () => {
  const actual = jest.requireActual('@tanstack/react-query');
  return {
    ...actual,
    __esModule: true,
    useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
  };
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ORIGINAL_FLAG = process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;

function setFlag(on: boolean): void {
  if (on) process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE = 'true';
  else delete process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;
}

/** The mocked `featureFlags` getter reads the env var live, so a single
 *  module-scope require (no reset) is correct for both flag states. */
function loadScreen(): React.ComponentType {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('../screens/coach/CoachWorkoutBuilderScreen').default;
}

beforeEach(() => {
  jest.clearAllMocks();
  // `clearAllMocks` wipes implementations too, so re-establish the defaults the
  // boundary mocks need between tests.
  mockCurrentPlan = EXISTING_PLAN;
  mockReadMirror.mockResolvedValue(null);
  mockClearMirrorIfKey.mockResolvedValue(undefined);
  mockInvalidateQueries.mockResolvedValue(undefined);
  mockRefetch.mockResolvedValue({});
  mockUpdateMutateAsync.mockResolvedValue({ id: 'plan-1' });
  mockCreateMutateAsync.mockResolvedValue({ id: 'plan-1' });
  mockSetExercisesMutateAsync.mockResolvedValue(undefined);
  mockAutosaveCall.mockResolvedValue({
    head_revision_index: 1,
    lock_token: 'feedfacefeedface',
    saved_at: '2026-01-01T00:00:00.000Z',
  });
});

afterEach(() => {
  // RTL's auto-cleanup unmounts the tree (single React, default behaviour).
  // Clear any timers the screen's autosave hook left armed before restoring the
  // real clock so no debounced flush resolves after the test ("Cannot log after
  // tests are done") and keeps a handle open that makes Jest exit 1.
  jest.clearAllTimers();
  jest.useRealTimers();
  if (ORIGINAL_FLAG === undefined) delete process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE;
  else process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE = ORIGINAL_FLAG;
});

// ─── Pure payloads ───────────────────────────────────────────────────────────



jest.setTimeout(900000);
function known(part: Part): Part {
  const { marginStart, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part));
const has = (p: Part, id: string): boolean => p.props?.testID === id || (p.children ?? []).some((c) => typeof c !== 'string' && has(c, id));
/** The card of the row: the lowest part that holds both its band and its plus and minus lines. */
const cardOf = (p: Part, i: number): Part => { const down = (p.children ?? []).find((c): c is Part => typeof c !== 'string' && has(c, `row-${i}-header`) && has(c, `row-${i}-steppers`)); return down ? cardOf(down, i) : p; };
it('the real builder screen: each label whole on one line from 320 to 430 at every text size', async () => {
  setFlag(false);
  const Screen = loadScreen();
  const view = await render(<Screen />);
  await waitFor(() => expect(view.getByTestId('row-1-count-seconds')).toBeTruthy());
  const json = view.toJSON() as unknown as Part;
  let whole = 'yes'; try { onPhone([known(json)], { width: 390, height: 844, fontScale: 1, insets: { top: 47, bottom: 34, left: 0, right: 0 } }); } catch (e) { whole = String(e).slice(0, 160); }
  const wrong: Record<string, string[]> = {}; let layouts = 0;
  for (const i of [0, 1]) for (const fontScale of [0.82, 0.88, 0.94, 1, 1.06, 1.12, 1.15, 1.2, 1.24, 1.3, 1.35, 1.5, 1.6, 1.79, 2, 2.14, 2.35, 2.64, 3.12]) for (let width = 320; width <= 430; width += 2) {
    const page: Part = { type: 'View', props: { style: { paddingHorizontal: 24 } }, children: [known(cardOf(json, i))] };
    const all = onPhone([page], { width, height: 3000, fontScale }); layouts += 1;
    const lines = all.flatMap((minus, at) => (/^Decrease /.test(nameOf(minus)) && minus.part.props.accessibilityRole === 'button' ? [{ minus, plus: all.slice(at).find((p) => /^Increase /.test(nameOf(p)))!, label: all.slice(0, at).reverse().find((p) => p.part.type === 'Text')! }] : []));
    const bad = (what: string) => (wrong[`${what} ${fontScale}`] ??= []).push(String(width));
    if (lines.length !== 3) bad(`lines ${lines.length}`);
    for (const l of lines) {
      if (Math.round((l.label.height / (26 * fontScale)) * 10) !== 10) bad(`row ${i} "${nameOf(l.label)}" on ${(l.label.height / (26 * fontScale)).toFixed(1)} lines`);
      if (l.minus.width !== 44 || l.plus.width !== 44 || Math.abs(l.minus.y - l.plus.y) > 0.4 || Math.round(l.plus.x + 44 - l.minus.x) !== 164) bad(`row ${i} torn "${nameOf(l.label)}"`);
      if (l.label.x + l.label.width > l.minus.x + 0.4 && l.label.y + l.label.height > l.minus.y + 0.4) bad(`row ${i} over each other "${nameOf(l.label)}"`);
    }
    if (new Set(lines.map((l) => Math.round(l.minus.x))).size !== 1) bad(`row ${i} not under each other`);
  }
  process.stdout.write(`LSR2 real builder: whole page on the engine: ${whole}; ${layouts} layouts; ${JSON.stringify(wrong)}\n`);
  expect(wrong).toEqual({});
  void View;
});
