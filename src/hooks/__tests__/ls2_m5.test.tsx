/**
 * useAutosave hook tests (MWB-4).
 *
 * Covers the behaviours the operator intent and the hard gates ride on:
 *   - debounced flush after an edit (no save on a same-value re-render),
 *   - mirror-write-FIRST (the kill-the-app durability line) before the network,
 *   - kill/replay: a mirrored batch on mount replays with the SAME key,
 *   - 409 fast-forward: the hook adopts the conflict's fresh token + index,
 *     clears the mirror, and calls onConflict,
 *   - idempotency-key reuse across a re-flush of the same buffered edit,
 *   - a network failure leaves the batch in the mirror and marks 'offline'
 *     (never a silent success),
 *   - flag-off (`enabled: false`) is fully inert: zero network, zero mirror.
 *
 * The API layer + mirror are mocked so no real axios / AsyncStorage fires; we
 * assert the hook's orchestration, not the transport.
 */

import React from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';

// ─── Mocks ───────────────────────────────────────────────────────────────────

jest.mock('../../api/workoutAutosaveApi', () => {
  // Re-create a minimal error class with the fields the hook branches on.
  // No TS parameter-properties here — explicit assignment keeps the mock
  // factory portable across babel transforms (no hoisted out-of-scope refs).
  class WorkoutAutosaveApiError extends Error {
    kind: string;
    status: number;
    conflict?: unknown;
    constructor(kind: string, status: number, message: string, conflict?: unknown) {
      super(message);
      this.kind = kind;
      this.status = status;
      this.conflict = conflict;
      this.name = 'WorkoutAutosaveApiError';
    }
    get isNetwork() {
      return this.kind === 'network';
    }
  }
  return {
    __esModule: true,
    WorkoutAutosaveApiError,
    workoutAutosaveApi: { autosave: jest.fn(), undo: jest.fn() },
  };
});

jest.mock('../../storage/autosaveMirror', () => ({
  __esModule: true,
  writeAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  readAutosaveMirror: jest.fn().mockResolvedValue(null),
  clearAutosaveMirror: jest.fn().mockResolvedValue(undefined),
  // The keyed clear is the per-batch precise clear the queue relies on. Default
  // it to "cleared" (true) so a single-batch happy path behaves like the old
  // blanket clear; race tests override it to assert it is NOT called for a
  // superseded batch.
  clearAutosaveMirrorIfKey: jest.fn().mockResolvedValue(true),
}));

// NetInfo: capture the change listener so we can simulate offline→online
// transitions (the reconnect-replay path). Default unsubscribe is a no-op.
let mockNetInfoHandler: ((s: { isConnected: boolean | null }) => void) | null =
  null;
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(
      (cb: (s: { isConnected: boolean | null }) => void) => {
        mockNetInfoHandler = cb;
        return jest.fn();
      },
    ),
    fetch: jest.fn().mockResolvedValue({ isConnected: true }),
  },
}));

let mockKeyCounter = 0;
jest.mock('../../utils/idempotency', () => ({
  __esModule: true,
  generateIdempotencyKey: jest.fn(() => {
    mockKeyCounter += 1;
    return `idem-${mockKeyCounter}`;
  }),
}));

// AppState listener capture so we can simulate a background transition.
// We also expose a minimal `Platform` so that expo-modules-core's eager
// `ReactNativePlatform.select` read (Platform.ts) resolves during the
// jest-expo preset setup — without it the whole `react-native` mock leaves
// `Platform` undefined and the suite fails to run.
let mockAppStateHandler: ((s: string) => void) | null = null;
jest.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
    select: (obj: Record<string, unknown>) =>
      'ios' in obj ? obj.ios : obj.default,
  },
  AppState: {
    addEventListener: jest.fn((_evt: string, cb: (s: string) => void) => {
      mockAppStateHandler = cb;
      return { remove: jest.fn() };
    }),
  },
}));

import {
  workoutAutosaveApi,
  WorkoutAutosaveApiError,
} from '../../api/workoutAutosaveApi';
import {
  writeAutosaveMirror,
  readAutosaveMirror,
  clearAutosaveMirror,
  clearAutosaveMirrorIfKey,
} from '../../storage/autosaveMirror';
import {
  useAutosave,
  AUTOSAVE_DEBOUNCE_MS,
  AUTOSAVE_SAVED_SETTLE_MS,
  AUTOSAVE_BACKOFF_BASE_MS,
  AUTOSAVE_CONFLICT_BACKOFF_BASE_MS,
  AUTOSAVE_MAX_CONFLICT_ATTEMPTS,
  computeBackoffDelayMs,
  computeConflictBackoffDelayMs,
} from '../useAutosave__m5';

// The longest possible FIRST conflict-retry backoff (attempt 0 center 250ms,
// jittered +25%). Advancing past this guarantees the scheduled rebased re-pump
// has fired regardless of the random jitter the hook drew.
const AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS = Math.round(
  AUTOSAVE_CONFLICT_BACKOFF_BASE_MS * 1.25,
);

// jest-expo installs `global.fetch` as a LAZY getter that requires
// `ExpoFetchModule` on first access. This suite replaces `react-native` with a
// minimal stub (above), which leaves expo-modules-core unable to satisfy that
// require — so when the fetch getter is touched at/after teardown it logs an
// async warning that lands after the suite finishes ("Cannot log after tests
// are done"), tripping Jest to exit 1 in CI. The hook never makes real network
// calls here (the API is fully mocked), so eagerly pin `global.fetch` to an
// inert stub before any test runs, preventing the lazy expo require entirely.
beforeAll(() => {
  Object.defineProperty(global, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(() =>
      Promise.reject(new Error('fetch is not available in useAutosave tests')),
    ),
  });
});

const mockAutosave = workoutAutosaveApi.autosave as jest.Mock;
const mockWrite = writeAutosaveMirror as jest.Mock;
const mockRead = readAutosaveMirror as jest.Mock;
const mockClear = clearAutosaveMirror as jest.Mock;
const mockClearIfKey = clearAutosaveMirrorIfKey as jest.Mock;

const TOKEN_A = '0000000000000000';
const TOKEN_B = 'feedfacefeedface';

interface Copy {
  n: number;
}

/** A trivial diff: any change to `n` emits one plan_meta-shaped op. */
const diff = (prev: Copy, next: Copy) =>
  prev.n === next.n
    ? []
    : ([{ op: 'plan_meta', meta: { name: `v${next.n}` } }] as never);

function okResponse(over: Partial<{ head: number; token: string }> = {}) {
  return {
    head_revision_index: over.head ?? 1,
    lock_token: over.token ?? TOKEN_B,
    saved_at: '2026-01-01T00:00:00.000Z',
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockKeyCounter = 0;
  mockAppStateHandler = null;
  mockNetInfoHandler = null;
  mockRead.mockResolvedValue(null);
  mockWrite.mockResolvedValue(undefined);
  mockClear.mockResolvedValue(undefined);
  mockClearIfKey.mockResolvedValue(true);
});

afterEach(async () => {
  // Unmount any still-mounted hook WHILE the fake clock is active. RTL's own
  // auto-cleanup otherwise runs after we restore real timers, so the
  // unmount-triggered stable flush would fire async on the real clock and
  // resolve after the test ("Cannot log after tests are done"), keeping a
  // handle open and making Jest exit 1.
  await act(async () => {
    cleanup();
    // Let the unmount flush + any armed debounce/backoff/saved-settle timers
    // run and settle their promise chains on the fake clock.
    jest.runOnlyPendingTimers();
    await Promise.resolve();
  });
  // Drop anything still scheduled, then restore the real clock.
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('[m5] useAutosave — debounce + happy path', () => {
  it('does not fire on an unchanged value', async () => {
    const value = { n: 0 };
    await renderHook(() =>
      useAutosave<Copy>({
        planId: 'p1',
        value,
        diff,
        baseRevisionIndex: 0,
        lockToken: TOKEN_A,
      }),
    );
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 50);
    });
    expect(mockAutosave).not.toHaveBeenCalled();
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it('writes the mirror BEFORE the network and advances on 200', async () => {
    const order: string[] = [];
    mockWrite.mockImplementation(async () => {
      order.push('mirror');
    });
    mockAutosave.mockImplementation(async () => {
      order.push('network');
      return okResponse({ head: 4, token: TOKEN_B });
    });

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('saved'));

    expect(order).toEqual(['mirror', 'network']);
    // The queue clears the confirmed batch's mirror entry BY KEY (precise
    // per-batch clear), not via a blanket clear that could delete a newer
    // batch's entry — the in-flight-coalescing P0 fix.
    expect(mockClearIfKey).toHaveBeenCalledWith('p1', 'idem-1');
    expect(mockClear).not.toHaveBeenCalled();
    expect(result.current.version).toBe(4);
    expect(result.current.lockToken).toBe(TOKEN_B);
    expect(result.current.lastSavedAt).not.toBeNull();
  });

  it('settles the saved confirmation back to idle after the settle delay (pill hides)', async () => {
    mockAutosave.mockResolvedValueOnce(okResponse({ head: 1, token: TOKEN_B }));

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('saved'));

    // Just before the settle delay elapses the confirmation is still showing.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_SAVED_SETTLE_MS - 100);
    });
    expect(result.current.status).toBe('saved');

    // Once the settle delay elapses the status returns to idle (pill hides).
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    // The last-saved timestamp is preserved — only the visible state settled.
    expect(result.current.lastSavedAt).not.toBeNull();
  });
});

describe('[m5] useAutosave — 409 rebase (P0: first-409 must not drop edits)', () => {
  it('adopts the conflict token + index, fires onConflict on a REAL conflict, then rebases + re-sends the local ops on the fresh head', async () => {
    const conflict = {
      // A genuine external-edit conflict (NOT the silent bootstrap stale-lock).
      error: 'autosave_conflict_retry' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    // First send 409s; the rebased re-send then lands a 200 on the fresh head.
    mockAutosave
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'conflict', conflict),
      )
      .mockResolvedValueOnce(okResponse({ head: 10, token: TOKEN_A }));
    const onConflict = jest.fn();

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    // A real conflict is adopted AND surfaced to the caller for its refetch.
    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));

    // MWB-4 #237 R11 (P1): a genuine conflict no longer re-sends immediately —
    // it waits a minimum jittered backoff (>=250ms) before the rebased re-pump
    // so a burst of 409s cannot tight-loop. Advance past the first conflict
    // backoff window (max 250ms * 1.25 = ~313ms) to let the retry fire.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS + 50);
    });

    // The local ops are NOT dropped — the hook re-diffs them onto the fresh head
    // and re-sends. The rebased re-send carries the adopted token/index and the
    // SAME idempotency key (one logical edit, dedupable transport).
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));
    const firstCall = mockAutosave.mock.calls[0][0];
    const rebaseCall = mockAutosave.mock.calls[1][0];
    expect(rebaseCall.idempotencyKey).toBe(firstCall.idempotencyKey);
    expect(rebaseCall.body.base_revision_index).toBe(9);
    expect(rebaseCall.body.lock_token).toBe(TOKEN_B);
    expect(rebaseCall.body.ops).toEqual([
      { op: 'plan_meta', meta: { name: 'v1' } },
    ]);

    // After the rebased 200, the save settles and the baseline advances to the
    // server's response — never on the bare 409.
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(result.current.version).toBe(10);
    expect(result.current.lockToken).toBe(TOKEN_A);
    // Only the keyed clear is used (no blanket clear that could nuke a newer
    // batch). The mirror is cleared for the confirmed batch's key after the 200.
    expect(mockClear).not.toHaveBeenCalled();
    expect(mockClearIfKey).toHaveBeenCalledWith('p1', firstCall.idempotencyKey);
  });

  it('D-001: a bootstrap autosave_lock_stale 409 (no prior save) AWAITS server-truth adoption (onConflict) BEFORE rebasing + resending, while keeping the quiet non-conflict UX', async () => {
    // MWB-4 #237 R13 (D-001). The prior behaviour (asserted by the test this
    // replaces) treated the first-ever 409 as a "bootstrap" that SKIPPED
    // onConflict entirely and rebased from the stale local baseline. That was
    // the data-loss bug: a concurrent server edit on the row was erased by the
    // full-row upsert resend. The bootstrap 409 must now adopt server truth on
    // the same path as a genuine conflict; it differs ONLY in the quiet UX
    // (it never enters the user-facing 'conflict' state) and in re-sending
    // immediately (exempt from the conflict backoff/budget).
    const conflict = {
      error: 'autosave_lock_stale' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    mockAutosave
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'stale', conflict),
      )
      .mockResolvedValueOnce(okResponse({ head: 10, token: TOKEN_A }));
    const adoptionOrder: string[] = [];
    // The screen's conflict handler refetches + re-anchors; model the await so
    // we can assert adoption ran BEFORE the rebased resend went out.
    const onConflict = jest.fn(async () => {
      await Promise.resolve();
      adoptionOrder.push('adopted-server-truth');
    });
    const statuses: string[] = [];

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) => {
        const r = useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        });
        statuses.push(r.status);
        return r;
      },
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    // D-001 core: the bootstrap 409 now AWAITS server-truth adoption — the same
    // authoritative path a genuine conflict uses — so onConflict IS called with
    // the conflict body.
    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));
    await waitFor(() => expect(result.current.status).toBe('saved'));
    // The quiet-UX invariant is preserved: a bootstrap 409 never enters the
    // actionable user-facing 'conflict' state (it recovers via 'syncing').
    expect(statuses).not.toContain('conflict');

    // The ops are still NOT dropped, AND the adoption ran BEFORE the rebased
    // re-send (so the resend diffs the adopted server baseline, not the stale
    // one) — the order assertion is the regression guard for D-001.
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));
    expect(adoptionOrder).toEqual(['adopted-server-truth']);
    const rebaseCall = mockAutosave.mock.calls[1][0];
    expect(rebaseCall.body.base_revision_index).toBe(9);
    expect(rebaseCall.body.lock_token).toBe(TOKEN_B);
    expect(rebaseCall.body.ops).toEqual([
      { op: 'plan_meta', meta: { name: 'v1' } },
    ]);
    expect(result.current.version).toBe(10);
  });

  it('P2: an autosave_lock_stale 409 AFTER a successful save is treated as a REAL conflict (onConflict fires, status=conflict)', async () => {
    const conflict = {
      error: 'autosave_lock_stale' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    // First edit saves cleanly (200). A later edit then 409s with stale-lock —
    // but because a real save already landed, this is a genuine conflict.
    mockAutosave
      .mockResolvedValueOnce(okResponse({ head: 1, token: TOKEN_B }))
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'stale', conflict),
      )
      .mockResolvedValueOnce(okResponse({ head: 10, token: TOKEN_A }));
    const onConflict = jest.fn();

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    // First edit → clean 200.
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('saved'));

    // Second edit → 409 stale-lock, now a REAL conflict (a save already landed).
    await rerender({ value: { n: 2 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));
    // MWB-4 #237 R11 (P1): the genuine-conflict rebased re-send is scheduled
    // behind the conflict backoff; advance past it so the 200 lands.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS + 50);
    });
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(result.current.version).toBe(10);
  });

  it('does NOT advance the diff baseline across repeated 409s (only a 200 advances it)', async () => {
    const conflict1 = {
      error: 'autosave_lock_stale' as const,
      head_revision_index: 5,
      lock_token: TOKEN_B,
    };
    const conflict2 = {
      error: 'autosave_lock_stale' as const,
      head_revision_index: 6,
      lock_token: TOKEN_A,
    };
    // Two 409s in a row, then a 200. Each 409 rebases + re-sends; the baseline
    // (lastSavedValueRef) must NOT advance until the 200 — so every rebased
    // re-send still carries the original op set.
    mockAutosave
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'c1', conflict1),
      )
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'c2', conflict2),
      )
      .mockResolvedValueOnce(okResponse({ head: 7, token: TOKEN_B }));

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    // Three sends total: original + two rebased re-sends.
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(3));
    // Every send carries the SAME ops (baseline never advanced on a 409) and the
    // SAME idempotency key (one logical edit).
    const key0 = mockAutosave.mock.calls[0][0].idempotencyKey;
    for (const [arg] of mockAutosave.mock.calls) {
      expect(arg.body.ops).toEqual([{ op: 'plan_meta', meta: { name: 'v1' } }]);
      expect(arg.idempotencyKey).toBe(key0);
    }
    // The second rebase adopts the second conflict's head/token.
    expect(mockAutosave.mock.calls[2][0].body.base_revision_index).toBe(6);
    expect(mockAutosave.mock.calls[2][0].body.lock_token).toBe(TOKEN_A);

    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(result.current.version).toBe(7);
  });
});

describe('[m5] useAutosave — offline leaves the batch to replay', () => {
  it('marks offline and does NOT clear the mirror on a network error', async () => {
    mockAutosave.mockRejectedValueOnce(
      new WorkoutAutosaveApiError('network', 0, 'offline'),
    );
    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(mockWrite).toHaveBeenCalled();
    expect(mockClear).not.toHaveBeenCalled();
    expect(result.current.hasPending).toBe(true);
  });
});

describe('[m5] useAutosave — kill/replay via the mirror', () => {
  it('replays a mirrored batch on mount with the SAME idempotency key', async () => {
    mockRead.mockResolvedValueOnce({
      version: 1,
      planId: 'p1',
      idempotencyKey: 'survivor-key',
      queuedAtMs: 123,
      batch: {
        base_revision_index: 2,
        lock_token: TOKEN_A,
        cause: 'autosave',
        ops: [{ op: 'plan_meta', meta: { name: 'kept' } }],
      },
    });
    mockAutosave.mockResolvedValueOnce(okResponse({ head: 3, token: TOKEN_B }));

    const { result } = await renderHook(() =>
      useAutosave<Copy>({
        planId: 'p1',
        value: { n: 0 },
        diff,
        baseRevisionIndex: 2,
        lockToken: TOKEN_A,
      }),
    );

    await waitFor(() => expect(mockAutosave).toHaveBeenCalled());
    const callArg = mockAutosave.mock.calls[0][0];
    expect(callArg.idempotencyKey).toBe('survivor-key');
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(mockClearIfKey).toHaveBeenCalledWith('p1', 'survivor-key');
  });
});

describe('[m5] useAutosave — background force-flush', () => {
  it('flushes immediately when the app backgrounds (no debounce wait)', async () => {
    mockAutosave.mockResolvedValueOnce(okResponse());
    const { rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );
    await rerender({ value: { n: 1 } });
    // Background BEFORE the debounce elapses — should still flush.
    await act(async () => {
      mockAppStateHandler?.('background');
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalled());
  });
});

describe('[m5] useAutosave — flag-off invariance', () => {
  it('is fully inert with enabled:false (zero network, zero mirror)', async () => {
    const { rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          enabled: false,
        }),
      { initialProps: { value: { n: 0 } } },
    );
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 100);
      mockAppStateHandler?.('background');
    });
    expect(mockAutosave).not.toHaveBeenCalled();
    expect(mockWrite).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
  });
});

// ─── A small deferred so a test can hold a request "in flight" deterministically.
function defer<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('[m5] useAutosave — P0: in-flight coalescing must not drop the latest edit', () => {
  it('queues a second edit made while a save is in flight and sends it after the first 200, clearing only the first batch by key', async () => {
    // Hold the FIRST request open so a second edit lands while it is in flight.
    const first = defer<ReturnType<typeof okResponse>>();
    mockAutosave
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(okResponse({ head: 2, token: TOKEN_A }));

    // The first batch's 200 tries to clear by its key (idem-1) but the mirror is
    // now owned by the second batch (idem-2), so the keyed clear returns false:
    // the second batch's mirror entry is preserved (the dropped-edit P0 fix).
    mockClearIfKey.mockImplementation(async (_planId: string, key: string) =>
      key === 'idem-1' ? false : true,
    );

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    // First edit → debounce → first request starts (and stays in flight).
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(1));
    expect(mockAutosave.mock.calls[0][0].idempotencyKey).toBe('idem-1');
    expect(mockAutosave.mock.calls[0][0].body.ops).toEqual([
      { op: 'plan_meta', meta: { name: 'v1' } },
    ]);

    // SECOND edit while the first is still in flight → must be queued, NOT merged
    // into the in-flight batch, and must carry its OWN fresh key + mirror entry.
    await rerender({ value: { n: 2 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    // Still only one network call — the second batch is parked in pendingNext.
    expect(mockAutosave).toHaveBeenCalledTimes(1);
    expect(result.current.hasPending).toBe(true);
    // The second batch was mirrored under its own fresh key (idem-2), overwriting
    // the first batch's mirror entry on disk.
    const lastMirror = mockWrite.mock.calls[mockWrite.mock.calls.length - 1][0];
    expect(lastMirror.idempotencyKey).toBe('idem-2');

    // Resolve the first request. Its 200 clears ONLY its own key (which no longer
    // owns the mirror → false), then drains the queued second batch.
    await act(async () => {
      first.resolve(okResponse({ head: 1, token: TOKEN_B }));
    });

    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));
    // The first batch's keyed clear was attempted (and declined — newer batch
    // owns the mirror), proving we never blanket-cleared the second batch.
    expect(mockClearIfKey).toHaveBeenCalledWith('p1', 'idem-1');
    expect(mockClear).not.toHaveBeenCalled();
    // The queued second edit was actually sent — and it sees the FULL delta from
    // the first batch's saved snapshot (n:1) up to n:2.
    const secondCall = mockAutosave.mock.calls[1][0];
    expect(secondCall.idempotencyKey).toBe('idem-2');
    expect(secondCall.body.ops).toEqual([
      { op: 'plan_meta', meta: { name: 'v2' } },
    ]);
    // The second batch's 200 then clears its own key (now owns the mirror → true).
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(mockClearIfKey).toHaveBeenCalledWith('p1', 'idem-2');
    expect(result.current.version).toBe(2);
    expect(result.current.hasPending).toBe(false);
  });
});

describe('[m5] useAutosave — P1: stable flush on unmount captures the latest edit', () => {
  it('writes the latest edit to the mirror on immediate unmount (no stale closure)', async () => {
    // Keep the request open: the point of this test is the mirror-FIRST capture
    // on unmount, not the network round-trip.
    const open = defer<ReturnType<typeof okResponse>>();
    mockAutosave.mockReturnValue(open.promise);

    const { rerender, unmount } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    // Edit, then unmount IMMEDIATELY — before the debounce elapses. The stable
    // flush in the unmount cleanup must read latestValueRef (n:5), not a stale
    // closure that would see n:0 and compute no diff.
    await rerender({ value: { n: 5 } });
    await act(async () => {
      await unmount();
    });

    // The latest edit was mirrored on the way out (the kill-the-app guarantee).
    expect(mockWrite).toHaveBeenCalled();
    const mirrored = mockWrite.mock.calls[mockWrite.mock.calls.length - 1][0];
    expect(mirrored.batch.ops).toEqual([
      { op: 'plan_meta', meta: { name: 'v5' } },
    ]);
  });
});

describe('[m5] useAutosave — P1: aborts the obsolete request on unmount, retains the mirror', () => {
  it('aborts the in-flight network call on unmount and keeps the batch in the mirror for replay', async () => {
    let capturedSignal: AbortSignal | undefined;
    const open = defer<ReturnType<typeof okResponse>>();
    mockAutosave.mockImplementation(async (arg: { signal?: AbortSignal }) => {
      capturedSignal = arg.signal;
      return open.promise;
    });

    const { rerender, unmount } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    // Drive a request into flight.
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(1));
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    // A clear baseline: the mirror was written for this batch and never cleared
    // (the request is still open).
    const writesBefore = mockWrite.mock.calls.length;
    expect(writesBefore).toBeGreaterThan(0);

    // Unmount mid-flight → the obsolete network request is aborted (the batch is
    // already durable on disk), and the mirror is NOT cleared.
    await act(async () => {
      await unmount();
    });
    await waitFor(() => expect(capturedSignal?.aborted).toBe(true));
    expect(mockClearIfKey).not.toHaveBeenCalled();
    expect(mockClear).not.toHaveBeenCalled();
  });
});

describe('[m5] useAutosave — P1 (R10 Fix #3): a 409-rebase re-mirror rejection must not let unmount abort the non-durable rebased send', () => {
  it('does NOT abort the in-flight rebased retry on unmount when the 409-rebase re-mirror write failed (mirrorHeldRef is false, so the network send is the only surviving copy)', async () => {
    // A genuine external-edit conflict so the hook rebases + re-mirrors + re-
    // sends the still-unsaved ops (the path that re-mirrors at useAutosave.ts
    // :716). The first send 409s; the rebased retry is HELD open so it is still
    // in flight at unmount.
    const conflict = {
      error: 'autosave_conflict_retry' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    const retryOpen = defer<ReturnType<typeof okResponse>>();
    const retrySignals: Array<AbortSignal | undefined> = [];
    let sendCount = 0;
    mockAutosave.mockImplementation(async (arg: { signal?: AbortSignal }) => {
      sendCount += 1;
      if (sendCount === 1) {
        // The original send 409s, triggering the rebase + re-mirror + retry.
        throw new WorkoutAutosaveApiError('conflict', 409, 'conflict', conflict);
      }
      // The rebased retry: capture its abort signal and stay in flight (held).
      retrySignals.push(arg.signal);
      return retryOpen.promise;
    });

    // Mirror writes: the INITIAL flush write HELD (so a reverted Fix #3 would
    // leave mirrorHeldRef stale-TRUE from this success), but EVERY later write
    // FAILS — critically the 409-rebase re-mirror at :716. Under Fix #3 that
    // rejection drives mirrorHeldRef to FALSE; under the reverted code its
    // result is ignored and the ref stays true.
    let writeCount = 0;
    mockWrite.mockImplementation(async () => {
      writeCount += 1;
      if (writeCount === 1) return undefined; // initial flush mirror: holds
      throw new Error('mirror write failed (storage unavailable)');
    });

    const { rerender, unmount } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    // Edit → debounce → first send (idem-1) 409s → rebase + re-mirror (fails) →
    // rebased retry scheduled behind the conflict backoff, then sent + held.
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
      await Promise.resolve();
    });
    // MWB-4 #237 R11 (P1): the genuine-conflict rebased re-send waits the
    // conflict backoff; advance past it so the held retry actually goes out.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS + 50);
      await Promise.resolve();
    });
    await waitFor(() => expect(sendCount).toBeGreaterThanOrEqual(2));
    const retrySignal = retrySignals[retrySignals.length - 1];
    expect(retrySignal).toBeDefined();
    expect(retrySignal?.aborted).toBe(false);
    // The re-mirror at :716 was attempted and rejected.
    expect(writeCount).toBeGreaterThanOrEqual(2);

    // Revert the working copy back to its last-saved baseline (n:0) so the
    // unmount cleanup's stable flush diffs to an EMPTY op set and no-ops — it
    // therefore does NOT write a fresh mirror and cannot overwrite the
    // mirrorHeldRef the failed re-mirror just set. (We never advance the
    // debounce, so no new send is armed; the unmount clears the timer.)
    await rerender({ value: { n: 0 } });

    // Unmount mid-retry. With mirrorHeldRef FALSE (Fix #3), the teardown must
    // NOT abort the in-flight rebased send — it is the ONLY surviving copy of
    // the rescued edit, so aborting it would silently lose the edit. This
    // assertion FAILS if Fix #3 is reverted: the ignored re-mirror result leaves
    // mirrorHeldRef stale-true, so the teardown aborts the non-durable send.
    await act(async () => {
      await unmount();
      await Promise.resolve();
    });
    expect(retrySignal?.aborted).toBe(false);
  });
});

describe('[m5] useAutosave — P1: bounded backoff + NetInfo reconnect replay', () => {
  it('exposes a capped, jittered backoff schedule', () => {
    // Deterministic (no jitter) center values: 1s,2s,4s,8s,16s, capped at 16s.
    const noJitter = () => 0.5; // maps to jitterFactor 1.0
    expect(computeBackoffDelayMs(0, noJitter)).toBe(AUTOSAVE_BACKOFF_BASE_MS);
    expect(computeBackoffDelayMs(1, noJitter)).toBe(2000);
    expect(computeBackoffDelayMs(2, noJitter)).toBe(4000);
    expect(computeBackoffDelayMs(3, noJitter)).toBe(8000);
    expect(computeBackoffDelayMs(4, noJitter)).toBe(16000);
    // Cap holds beyond the ramp.
    expect(computeBackoffDelayMs(9, noJitter)).toBe(16000);
    // Jitter stays within ±25% of the center value.
    const lo = computeBackoffDelayMs(0, () => 0); // 1 - 0.25
    const hi = computeBackoffDelayMs(0, () => 1); // 1 + 0.25 (random()->~1)
    expect(lo).toBeGreaterThanOrEqual(Math.round(AUTOSAVE_BACKOFF_BASE_MS * 0.75));
    expect(hi).toBeLessThanOrEqual(Math.round(AUTOSAVE_BACKOFF_BASE_MS * 1.25));
  });

  it('schedules a backoff retry after a network error, then retries when the timer fires', async () => {
    mockAutosave
      .mockRejectedValueOnce(new WorkoutAutosaveApiError('network', 0, 'offline'))
      .mockResolvedValueOnce(okResponse({ head: 1, token: TOKEN_B }));

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    // First send failed transiently → offline, batch retained, backoff armed.
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(mockAutosave).toHaveBeenCalledTimes(1);
    expect(result.current.hasPending).toBe(true);

    // Advance past the first backoff delay (≤ 1s * 1.25 = 1250ms) — the retry
    // fires and the second response lands a 200.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_BACKOFF_BASE_MS * 2);
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(result.current.version).toBe(1);
  });

  it('replays immediately on a NetInfo offline→online reconnect transition', async () => {
    mockAutosave
      .mockRejectedValueOnce(new WorkoutAutosaveApiError('network', 0, 'offline'))
      .mockResolvedValueOnce(okResponse({ head: 1, token: TOKEN_B }));

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(mockAutosave).toHaveBeenCalledTimes(1);

    // Simulate the radio dropping then coming back. The offline→online edge
    // resets the backoff and replays the pending batch immediately.
    await act(async () => {
      mockNetInfoHandler?.({ isConnected: false });
    });
    await act(async () => {
      mockNetInfoHandler?.({ isConnected: true });
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.status).toBe('saved'));
  });
});


// --- MWB-4 #237 R11 (P1): server-truth await on 409 ---
//
// A richer working copy that carries a per-row `sets` and `notes`, with a diff
// that emits a FULL-ROW upsert whenever a row differs (mirroring the real
// workout-builder diff, which sends every persisted field). This is the shape
// that can erase a concurrent server edit if the 409 rebase runs against a
// STALE baseline: the full-row upsert would carry the OLD notes and reset the
// server's concurrently-changed notes to that stale value.
interface RowCopy {
  sets: number;
  notes: string | null;
}

const rowDiff = (prev: RowCopy, next: RowCopy) =>
  prev.sets === next.sets && prev.notes === next.notes
    ? []
    : ([
        {
          op: 'upsert_exercise',
          // A FULL-ROW upsert: BOTH fields are always present, so a resend on a
          // stale baseline would carry a stale `notes` and clobber the server.
          row: { sets: next.sets, notes: next.notes },
        },
      ] as never);

describe('[m5] useAutosave - MWB-4 #237 R11 (P1): 409 awaits server truth before rebasing', () => {
  it('AWAITS the onConflict promise (refetch + re-anchor) BEFORE rebasing, so the rebased resend does NOT erase a concurrent server edit', async () => {
    const conflict = {
      error: 'autosave_conflict_retry' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    // First send 409s; the rebased re-send then lands a 200 on the fresh head.
    mockAutosave
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'conflict', conflict),
      )
      .mockResolvedValueOnce(okResponse({ head: 10, token: TOKEN_A }));

    // The hook handle is captured so onConflict can re-anchor the baseline to
    // server truth, exactly as the screen does after its refetch resolves.
    let handle: ReturnType<typeof useAutosave<RowCopy>> | null = null;
    // The screen folds the refetched server truth into BOTH the autosave diff
    // baseline (via rebaselineTo) AND its local working copy (via setRows). We
    // model the setRows fold with a deferred rerender driven from onConflict.
    let rerenderValue: ((next: RowCopy) => Promise<void>) | null = null;
    // The server concurrently changed notes to 'tempo'. Server truth therefore
    // has the coach's last-saved sets (3) PLUS the new server notes ('tempo').
    const serverTruth: RowCopy = { sets: 3, notes: 'tempo' };
    const adoptionOrder: string[] = [];
    const onConflict = jest.fn(async () => {
      // Model the screen's async refetch: it resolves on a later microtask,
      // THEN re-anchors the autosave baseline to the refetched server truth and
      // folds that server truth into the local working copy (the coach's sets=4
      // edit replayed ON TOP OF the server's new notes='tempo').
      await Promise.resolve();
      adoptionOrder.push('adopted-server-truth');
      handle?.rebaselineTo(serverTruth);
      // v14: `rerender` is async, so the screen's setRows fold (server truth
      // into the working copy) only commits once awaited. The hook awaits
      // onConflict before rebasing, so we await the fold here to guarantee the
      // working copy carries notes='tempo' BEFORE the rebased resend diffs it
      // (in v13 rerender was sync, so the fold landed implicitly).
      await rerenderValue?.({ sets: 4, notes: 'tempo' });
    });

    const { result, rerender } = await renderHook(
      ({ value }: { value: RowCopy }) => {
        const r = useAutosave<RowCopy>({
          planId: 'p1',
          value,
          diff: rowDiff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        });
        handle = r;
        return r;
      },
      // Baseline: the coach's last-saved row is sets=3, notes=null (the coach
      // never touched notes; the server set it later).
      { initialProps: { value: { sets: 3, notes: null } as RowCopy } },
    );
    rerenderValue = async (next: RowCopy) => await rerender({ value: next });

    // The coach edits sets 3 -> 4 (a sets-only change). The pending batch's
    // full-row upsert therefore carries notes=null off the STALE baseline.
    await rerender({ value: { sets: 4, notes: null } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));
    // The conflict re-send waits the jittered backoff; advance past it.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS + 50);
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));

    // The server-truth adoption ran BEFORE the rebased resend went out.
    expect(adoptionOrder).toEqual(['adopted-server-truth']);

    // THE CORE ASSERTION: the rebased resend diffed the coach's edit against
    // the ADOPTED server truth (sets=3, notes='tempo'), not the stale local
    // baseline (notes=null). So the upsert carries the coach's sets=4 AND the
    // server's notes='tempo' - the concurrent server edit is NOT erased.
    const rebaseCall = mockAutosave.mock.calls[1][0];
    expect(rebaseCall.body.ops).toEqual([
      { op: 'upsert_exercise', row: { sets: 4, notes: 'tempo' } },
    ]);
    expect(rebaseCall.body.base_revision_index).toBe(9);
    expect(rebaseCall.body.lock_token).toBe(TOKEN_B);
    await waitFor(() => expect(result.current.status).toBe('saved'));
  });

  it('surfaces manual recovery and does NOT resend when server-truth adoption (onConflict) rejects', async () => {
    const conflict = {
      error: 'autosave_conflict_retry' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    // The first send 409s. The rebased resend must NOT go out because adoption
    // fails - so we never queue a second resolved response.
    mockAutosave.mockRejectedValueOnce(
      new WorkoutAutosaveApiError('conflict', 409, 'conflict', conflict),
    );
    const onConflict = jest.fn(async () => {
      await Promise.resolve();
      throw new Error('refetch failed');
    });

    const { result, rerender } = await renderHook(
      ({ value }: { value: RowCopy }) =>
        useAutosave<RowCopy>({
          planId: 'p1',
          value,
          diff: rowDiff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        }),
      { initialProps: { value: { sets: 3, notes: null } as RowCopy } },
    );

    await rerender({ value: { sets: 4, notes: null } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));
    // Give any (incorrectly) scheduled resend a chance to fire - it must not.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS + 50);
    });

    // No second send: a failed adoption must NOT resend over a possibly-stale
    // baseline. The hook surfaces manual recovery and keeps the batch queued.
    expect(mockAutosave).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    expect(result.current.hasPending).toBe(true);
    // The mirror was NOT cleared (the edit is still pending a manual re-drive).
    expect(mockClear).not.toHaveBeenCalled();
  });
});

describe('[m5] useAutosave - MWB-4 #237 R11 (P1): bounded conflict-retry budget', () => {
  it('stops auto-retrying after AUTOSAVE_MAX_CONFLICT_ATTEMPTS genuine 409s and surfaces manual recovery (no immediate-spin loop)', async () => {
    const conflict = {
      error: 'autosave_conflict_retry' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    // EVERY send 409s - a persistent contended conflict that, without a budget,
    // would re-pump forever.
    mockAutosave.mockRejectedValue(
      new WorkoutAutosaveApiError('conflict', 409, 'conflict', conflict),
    );
    const onConflict = jest.fn(() => Promise.resolve());

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    // Drain each scheduled conflict-backoff re-pump in turn. Each genuine 409
    // schedules the next retry behind a growing jittered backoff; advancing
    // generously past the cap window per iteration fires them all.
    for (let i = 0; i < AUTOSAVE_MAX_CONFLICT_ATTEMPTS + 3; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(20000);
        await Promise.resolve();
      });
    }

    // The original send PLUS at most AUTOSAVE_MAX_CONFLICT_ATTEMPTS auto-rebased
    // re-sends - never an unbounded spin. (1 original + 5 budgeted retries = 6.)
    await waitFor(() =>
      expect(mockAutosave.mock.calls.length).toBe(
        AUTOSAVE_MAX_CONFLICT_ATTEMPTS + 1,
      ),
    );
    // Past the budget the hook stops and surfaces the manual-recovery conflict
    // state, keeping the batch pending for a manual re-drive.
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    expect(result.current.hasPending).toBe(true);
    // onConflict fired on each genuine conflict (caller refetch) AND once more
    // when the budget was exhausted to surface manual recovery.
    expect(onConflict.mock.calls.length).toBeGreaterThanOrEqual(
      AUTOSAVE_MAX_CONFLICT_ATTEMPTS,
    );
  });

  it('treats a MALFORMED conflict body (kind=conflict, conflict=undefined) as non-auto-retriable: notifies the caller with undefined, surfaces conflict, and does NOT resend', async () => {
    // A 409 the API could not decode: kind='conflict' but conflict is undefined.
    mockAutosave.mockRejectedValueOnce(
      new WorkoutAutosaveApiError('conflict', 409, 'undecodable', undefined),
    );
    const onConflict = jest.fn(() => Promise.resolve());

    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        }),
      { initialProps: { value: { n: 0 } } },
    );

    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    // Generously advance: a doomed malformed-409 resend must NOT be scheduled.
    await act(async () => {
      jest.advanceTimersByTime(20000);
      await Promise.resolve();
    });

    // The caller is notified with `undefined` (no server head to trust) so it
    // can surface manual recovery, and there is NO auto-resend of the doomed
    // stale-token batch (an immediate-spin loop otherwise).
    expect(onConflict).toHaveBeenCalledWith(undefined);
    expect(mockAutosave).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.status).toBe('conflict'));
    expect(result.current.hasPending).toBe(true);
    expect(mockClear).not.toHaveBeenCalled();
  });
});

// A working copy carrying THREE persisted fields (sets, reps, notes) with a
// full-row-upsert diff. Used for the D-002 queued-edit scenario, where the
// failed batch changed `sets`, a queued edit (made while the request was in
// flight) changed `reps`, and the server concurrently changed `notes`. A
// stale-baseline rebase would carry the OLD notes and clobber the server.
interface TriRowCopy {
  sets: number;
  reps: number;
  notes: string | null;
}

const triRowDiff = (prev: TriRowCopy, next: TriRowCopy) =>
  prev.sets === next.sets && prev.reps === next.reps && prev.notes === next.notes
    ? []
    : ([
        {
          op: 'upsert_exercise',
          // FULL-ROW upsert: every field present, so a stale-baseline resend
          // would carry a stale `notes` and reset the server's concurrent edit.
          row: { sets: next.sets, reps: next.reps, notes: next.notes },
        },
      ] as never);

describe('[m5] useAutosave - MWB-4 #237 R13 (D-001/D-002): conflict adoption preserves concurrent server fields', () => {
  it('D-001: a bootstrap stale-lock 409 with a concurrent server edit adopts server truth so the resend does NOT erase it', async () => {
    // The first-ever autosave 409s with the bootstrap stale-lock. The server
    // row concurrently carries notes='tempo'; the coach only changed sets 3->4
    // (notes untouched, still null in the local baseline). With the D-001 fix
    // the bootstrap awaits server-truth adoption, so the rebased resend diffs
    // the coach's sets=4 against the ADOPTED server truth (sets=3, notes='tempo')
    // and carries notes='tempo' - the concurrent server edit survives.
    const conflict = {
      error: 'autosave_lock_stale' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    mockAutosave
      .mockRejectedValueOnce(
        new WorkoutAutosaveApiError('conflict', 409, 'stale', conflict),
      )
      .mockResolvedValueOnce(okResponse({ head: 10, token: TOKEN_A }));

    let handle: ReturnType<typeof useAutosave<RowCopy>> | null = null;
    let rerenderValue: ((next: RowCopy) => Promise<void>) | null = null;
    // Server truth: the coach's last-saved sets (3) PLUS the concurrent server
    // notes ('tempo'). The coach never touched notes locally.
    const serverTruth: RowCopy = { sets: 3, notes: 'tempo' };
    const onConflict = jest.fn(async () => {
      await Promise.resolve();
      // Adopt server truth into the diff baseline AND fold it into the working
      // copy (the coach's sets=4 replayed on top of the server's notes='tempo').
      handle?.rebaselineToConflict(serverTruth);
      // v14: await the async rerender fold so the working copy commits server
      // truth BEFORE the awaited adoption returns and the rebased resend runs.
      await rerenderValue?.({ sets: 4, notes: 'tempo' });
    });

    const { result, rerender } = await renderHook(
      ({ value }: { value: RowCopy }) => {
        const r = useAutosave<RowCopy>({
          planId: 'p1',
          value,
          diff: rowDiff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
          onConflict,
        });
        handle = r;
        return r;
      },
      { initialProps: { value: { sets: 3, notes: null } as RowCopy } },
    );
    rerenderValue = async (next: RowCopy) => await rerender({ value: next });

    // The coach's first-ever edit: sets 3 -> 4 (notes stays null locally). The
    // pending full-row upsert therefore carries notes=null off the baseline.
    await rerender({ value: { sets: 4, notes: null } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });

    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));
    // Bootstrap re-sends immediately (no conflict backoff), but let microtasks
    // settle so the awaited adoption + rebase complete.
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));

    // THE CORE D-001 ASSERTION: the rebased resend carries the coach's sets=4
    // AND the server's notes='tempo' - the concurrent server edit is NOT erased
    // by a stale-baseline full-row upsert (the pre-fix bootstrap data loss).
    const rebaseCall = mockAutosave.mock.calls[1][0];
    expect(rebaseCall.body.ops).toEqual([
      { op: 'upsert_exercise', row: { sets: 4, notes: 'tempo' } },
    ]);
    expect(rebaseCall.body.base_revision_index).toBe(9);
    expect(rebaseCall.body.lock_token).toBe(TOKEN_B);
    await waitFor(() => expect(result.current.status).toBe('saved'));
  });

  it('D-002: a queued edit made while the request was in flight survives conflict adoption, AND the concurrent server field is preserved', async () => {
    // Baseline {sets:3, reps:10, notes:null}. The coach changes sets 3->4 -
    // request A goes in flight. WHILE A is in flight the coach changes reps
    // 10->12 (this lands in pendingNextRef). The server concurrently sets
    // notes='tempo'. Request A 409s. After conflict adoption + resend we assert:
    //   (a) the server's notes='tempo' is NOT overwritten, AND
    //   (b) the coach's sets=4 AND reps=12 both persist.
    const conflict = {
      error: 'autosave_conflict_retry' as const,
      head_revision_index: 9,
      lock_token: TOKEN_B,
    };
    // Hold request A open until we have queued the second edit, so the reps=12
    // edit genuinely lands in pendingNextRef while A is in flight.
    let releaseA: (() => void) | null = null;
    const aGate = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    mockAutosave
      .mockImplementationOnce(async () => {
        await aGate;
        throw new WorkoutAutosaveApiError('conflict', 409, 'conflict', conflict);
      })
      .mockResolvedValueOnce(okResponse({ head: 10, token: TOKEN_A }));

    let handle: ReturnType<typeof useAutosave<TriRowCopy>> | null = null;
    // The screen's local working copy is driven by component STATE (setRows),
    // NOT by a parent prop rerender. v14 (react 19 + test-renderer 1.2): we
    // model that with a useState inside the hook container and expose its
    // setter. Folding the working copy via this setState (rather than
    // renderHook's act-wrapped `rerender`) avoids nesting an act() inside
    // onConflict's promise - which would overlap the conflict-recovery act the
    // test is already inside and either error ("overlapping act() calls") or
    // race the fold against the hook's rebaseBatch. A plain setState just
    // schedules an update that the surrounding waitFor's managed act() flushes
    // in order, so latestValueRef holds the folded copy BEFORE rebaseBatch runs.
    let setWorkingCopy: ((next: TriRowCopy) => void) | null = null;
    // Server truth: last-saved sets/reps (3/10) PLUS the concurrent notes.
    const serverTruth: TriRowCopy = { sets: 3, reps: 10, notes: 'tempo' };
    const onConflict = jest.fn(async () => {
      await Promise.resolve();
      // The screen routes adoption through rebaselineToConflict: it adopts the
      // server baseline EVEN THOUGH a queued edit exists, re-deriving that
      // queued delta on top of server truth. Fold server truth + both coach
      // edits into the working copy (sets=4, reps=12 on top of notes='tempo')
      // via setState, then move the diff baseline. The hook awaits this whole
      // callback before rebaseBatch, so the folded working copy is live by the
      // time rebaseBatch re-diffs it against the adopted server baseline,
      // yielding the combined sets=4/reps=12 delta on top of notes='tempo'.
      setWorkingCopy?.({ sets: 4, reps: 12, notes: 'tempo' });
      handle?.rebaselineToConflict(serverTruth);
    });
    const { result } = await renderHook(() => {
      const [value, setValue] = React.useState<TriRowCopy>({
        sets: 3,
        reps: 10,
        notes: null,
      });
      setWorkingCopy = setValue;
      const r = useAutosave<TriRowCopy>({
        planId: 'p1',
        value,
        diff: triRowDiff,
        baseRevisionIndex: 0,
        lockToken: TOKEN_A,
        onConflict,
      });
      handle = r;
      return r;
    });

    // Edit 1: sets 3 -> 4. Debounce fires -> request A goes in flight (and
    // blocks on aGate).
    await act(async () => {
      setWorkingCopy?.({ sets: 4, reps: 10, notes: null });
    });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(1));

    // Edit 2 (WHILE A in flight): reps 10 -> 12. Its debounced flush builds a
    // batch that lands in pendingNextRef (A still owns the in-flight slot).
    await act(async () => {
      setWorkingCopy?.({ sets: 4, reps: 12, notes: null });
    });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    expect(result.current.hasPending).toBe(true);

    // Release request A so it rejects with the 409, then drive the conflict
    // recovery to its committed rest state with the SAME act()+waitFor shape as
    // the R11-P1 single-edit adoption test above (:1115-1135). v14 (react 19 +
    // test-renderer 1.2): the 409 catch path is a floating async chain - 409 ->
    // setStatus('conflict') -> await onConflict (which awaits its working-copy
    // fold rerender) -> rebaseBatch -> arm the jittered conflict-backoff timer.
    // Wrap the release in act() and drain microtasks so onConflict's awaited
    // rerender fold commits and the backoff timer is armed inside an act scope.
    await act(async () => {
      releaseA?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(onConflict).toHaveBeenCalledWith(conflict));
    // Fire the single armed backoff timer inside act() so pump -> sendBatch
    // dispatches the resend, then let waitFor settle the resend's awaited
    // 200-success chain (clearMirror -> setState 'saved'/version=10) and flush
    // the passive effect that refreshes result.current - exactly the R11-P1
    // ending. We poll the resend head (version=10), set ONLY by the success
    // path, as the precise signal that the resend's commit has landed.
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_CONFLICT_BACKOFF_MAX_FIRST_MS + 50);
    });
    await waitFor(() => expect(mockAutosave).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.version).toBe(10));

    // THE CORE D-002 ASSERTION: the rebased resend diffed the COMBINED coach
    // edit (sets=4 AND reps=12) against the ADOPTED server truth (notes='tempo'),
    // so the upsert carries sets=4, reps=12 AND notes='tempo'. (a) the server's
    // notes is preserved; (b) both coach edits persist. The pre-fix path would
    // have no-op'd the adoption (queued edit blocked rebaselineTo) and resent
    // notes=null, clobbering the server.
    const rebaseCall = mockAutosave.mock.calls[1][0];
    expect(rebaseCall.body.ops).toEqual([
      { op: 'upsert_exercise', row: { sets: 4, reps: 12, notes: 'tempo' } },
    ]);
    expect(rebaseCall.body.base_revision_index).toBe(9);
    expect(rebaseCall.body.lock_token).toBe(TOKEN_B);
    // The resend's 200 success committed inside the advance-timer act() above
    // (its full chain was drained there): the diff baseline advanced to the
    // resend head (version=10) and the status pill went to 'saved'. (The
    // saved-settle pill may later advance 'saved' -> 'idle'; both are clean
    // rest states meaning the conflict is fully resolved - never 'conflict'.)
    expect(result.current.version).toBe(10);
    expect(['saved', 'idle']).toContain(result.current.status);
  });
});

describe('[m5] useAutosave — S-MWB-4 access refusal (OR-112-18)', () => {
  it('records a 403 refusal with its code, keeps the batch, and clears on the next save', async () => {
    const refused = Object.assign(
      new WorkoutAutosaveApiError('forbidden', 403, 'workout autosave request failed (403)'),
      { cause: { response: { status: 403, data: { code: 'program_read_only' } } } },
    );
    mockAutosave.mockResolvedValue(okResponse());
    mockAutosave.mockRejectedValueOnce(refused);
    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );
    expect(result.current.refusal).toBeNull();
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(result.current.refusal).toEqual({ status: 403, code: 'program_read_only' });
    expect(result.current.hasPending).toBe(true);
    expect(mockClear).not.toHaveBeenCalled();

    // Access restored (for example the head coach assigned the client): the
    // next edit saves and the refusal clears.
    await rerender({ value: { n: 2 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(result.current.refusal).toBeNull();
    mockAutosave.mockReset();
  });

  it.each([
    ['Workout plan not found', { status: 404, code: null }], ['Cannot PATCH /workout-plans/p1/autosave', null], [undefined, null],
  ])('COPY-WEEK-M: a 404 that says "%s": only a workout the server does not find is a refusal, and what was typed is kept', async (message, want) => {
    mockAutosave.mockRejectedValueOnce(Object.assign(new WorkoutAutosaveApiError('gone', 404, 'x'), { cause: { response: { status: 404, data: { message } } } }));
    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) => useAutosave<Copy>({ planId: 'p1', value, diff, baseRevisionIndex: 0, lockToken: TOKEN_A }),
      { initialProps: { value: { n: 0 } } },
    );
    await rerender({ value: { n: 1 } });
    await act(async () => { jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10); });
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect([result.current.refusal, result.current.hasPending]).toEqual([want, true]);
    expect(mockClear).not.toHaveBeenCalled();
  });

  it('a network failure is not an access refusal', async () => {
    mockAutosave.mockRejectedValueOnce(new WorkoutAutosaveApiError('network', 0, 'offline'));
    const { result, rerender } = await renderHook(
      ({ value }: { value: Copy }) =>
        useAutosave<Copy>({
          planId: 'p1',
          value,
          diff,
          baseRevisionIndex: 0,
          lockToken: TOKEN_A,
        }),
      { initialProps: { value: { n: 0 } } },
    );
    await rerender({ value: { n: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + 10);
    });
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(result.current.refusal).toBeNull();
  });
});

describe('[m5] useAutosave - a save that is read back before the next one (ROW-NOTE-M)', () => {
  /** A mounted hook whose saves are read back by a promise the case settles. */
  async function mountWithReadBack() {
    const asked: { copy: Copy; give: (copy: Copy) => void; fail: () => void }[] = [];
    const onSaved = (_next: unknown, saved: Copy) =>
      new Promise<Copy>((resolve, reject) => {
        asked.push({ copy: saved, give: resolve, fail: () => reject(new Error('no answer')) });
      });
    let head = 0;
    mockAutosave.mockImplementation(async () => {
      head += 1;
      return okResponse({ head, token: String(head).padStart(16, 'b') });
    });
    const view = await renderHook(
      ({ v }: { v: Copy }) =>
        useAutosave<Copy>({ planId: 'p1', value: v, diff, baseRevisionIndex: 0, lockToken: TOKEN_A, onSaved }),
      { initialProps: { v: { n: 1 } } },
    );
    const edit = async (n: number) => {
      await act(async () => { await view.rerender({ v: { n } }); });
      await act(async () => { await jest.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS); });
    };
    const sent = () => mockAutosave.mock.calls.map(([c]) => [c.body.lock_token, c.body.ops[0].meta.name]);
    return { ...view, asked, edit, sent };
  }
  const saveOne = String(1).padStart(16, 'b');

  it('is told what was saved, and sends nothing more until that copy is back', async () => {
    const { result, asked, edit, sent } = await mountWithReadBack();
    await edit(2);
    expect(asked.map((a) => a.copy)).toEqual([{ n: 2 }]);
    await edit(3);
    await edit(4);
    expect(sent()).toEqual([[TOKEN_A, 'v2']]);
    expect(result.current.status).toBe('saving');
    await act(async () => { asked[0].give({ n: 2 }); });
    expect(sent()).toEqual([[TOKEN_A, 'v2'], [saveOne, 'v4']]);
  });

  it('an edit taken back while it waits sends nothing and does not stay on Saving', async () => {
    const { result, asked, edit, sent } = await mountWithReadBack();
    await edit(2);
    await edit(3);
    await edit(2);
    await act(async () => { asked[0].give({ n: 2 }); });
    expect(sent()).toHaveLength(1);
    expect(result.current.status).toBe('saved');
    expect(result.current.hasPending).toBe(false);
  });

  it('without that copy, or after 10 seconds, the next save goes out with the token a visit starts with', async () => {
    const { asked, edit, sent } = await mountWithReadBack();
    await edit(2);
    await edit(3);
    await act(async () => { asked[0].fail(); });
    expect(sent()).toEqual([[TOKEN_A, 'v2'], [TOKEN_A, 'v3']]);
    await edit(4);
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000 - AUTOSAVE_DEBOUNCE_MS - 1); });
    expect(sent()).toHaveLength(2);
    await act(async () => { await jest.advanceTimersByTimeAsync(1); });
    expect(sent()[2]).toEqual([TOKEN_A, 'v4']);
  });

  it('a server head adopted meanwhile (an undo) is not overwritten by it', async () => {
    const { result, asked, edit, sent, rerender } = await mountWithReadBack();
    await edit(2);
    await act(async () => {
      expect(result.current.adoptServerHead({ headRevisionIndex: 9, lockToken: TOKEN_B, serverCopy: { n: 1 } })).toBe(true);
      await rerender({ v: { n: 1 } });
    });
    await act(async () => { asked[0].fail(); });
    expect(result.current.hasPending).toBe(false);
    await edit(5);
    expect(sent()[1]).toEqual([TOKEN_B, 'v5']);
  });

  it('nor by the copy itself when that comes late: nothing counts as unsaved, and nothing is sent', async () => {
    const { result, asked, edit, sent, rerender } = await mountWithReadBack();
    await edit(2);
    await act(async () => {
      expect(result.current.adoptServerHead({ headRevisionIndex: 9, lockToken: TOKEN_B, serverCopy: { n: 1 } })).toBe(true);
      await rerender({ v: { n: 1 } });
    });
    await act(async () => { asked[0].give({ n: 2 }); });
    await act(async () => { await jest.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS); });
    expect(result.current.hasPending).toBe(false);
    expect(sent()).toHaveLength(1);
  });
});
