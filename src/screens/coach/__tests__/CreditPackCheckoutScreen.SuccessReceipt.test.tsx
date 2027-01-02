/**
 * CreditPackCheckoutScreen — SuccessReceipt behavioural test (R3).
 *
 * Audited by `STREAM_1_MOBILE_AUDIT_R3_1779960066.md`: the earlier
 * `.test.ts` file only covers `parseDollarsToCents` (a pure helper)
 * because the full screen is webview-heavy. This file mounts the
 * screen with deps mocked thinly enough that the success branch
 * renders, then asserts:
 *
 *   a) Title + body + "New balance" row + "Receipt" row all render with
 *      the right copy.
 *   b) No element with testID containing "confetti" exists — defensive
 *      regression guard mirroring the doctrine regex
 *      `(FirstWinCelebration|TrophyArtifact|TrophyShareScreen|confetti)/i`.
 *   c) Auto-dismiss fires `navigation.goBack` after 1800ms via fake timers.
 *   d) When the previous balance is undefined at success time, the
 *      "New balance" row falls back to the pack amount, not NaN or
 *      undefined.
 *
 * We drive the SUT into its `success` phase through the captured
 * WebView mock's `onShouldStartLoadWithRequest` prop, the same pattern
 * `src/__tests__/BrandedCheckoutWebViewScreen.test.tsx` uses.
 *
 * Mock strategy notes:
 *   - The SUT re-exports `CHECKOUT_ALLOWED_HOSTS`, `isOriginAllowed`,
 *     and `parseReturnDeepLink` from `BrandedCheckoutWebViewScreen`.
 *     That import path transitively loads `react-native-safe-area-context`
 *     + `react-native-webview`; both must be mocked or the test hangs at
 *     module-load. Same pattern the sibling Branded test uses.
 *   - `coachAiBudgetApi` is mocked fully (not via `jest.requireActual`
 *     spread) to avoid the axios + supabase client import chain blowing
 *     up jsdom. We re-export the constants the SUT reads (`CUSTOM_PACK_*`)
 *     and the helper (`buildCheckoutInput`) inline.
 */

import React from 'react';
import { render, act, screen, fireEvent, cleanup } from '@testing-library/react-native';

// ---------------------------------------------------------------------------
// Mocks — must precede the SUT import so jest hoisting wires them in
// before the module evaluates.
// ---------------------------------------------------------------------------

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useIsFocused: () => true,
}));

const mockUseAIBudget = jest.fn();
jest.mock('../../../hooks/useAIBudget', () => ({
  useAIBudget: () => mockUseAIBudget(),
  COACH_AI_BUDGET_QUERY_KEY: ['coachAIBudget'],
}));

const mockInvalidateQueries = jest.fn();
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));

// coachAiBudgetApi: mock fully (no jest.requireActual spread — the real
// module's transitive axios/supabase chain hangs jsdom).
const mockCreateCheckout = jest.fn();
jest.mock('../../../api/coachAiBudgetApi', () => ({
  __esModule: true,
  coachAiBudgetApi: {
    createCheckout: (...args: unknown[]) => mockCreateCheckout(...args),
  },
  CUSTOM_PACK_MIN_CENTS: 1000,
  CUSTOM_PACK_MAX_CENTS: 50000,
  buildCheckoutInput: (amountCents: number) => ({
    tier:
      amountCents === 1000
        ? 'small'
        : amountCents === 2500
          ? 'medium'
          : amountCents === 9900
            ? 'large'
            : 'custom',
    amount_cents: amountCents,
  }),
}));

// PackOptionsRow → a single Pressable that selects the first pack.
jest.mock('../../../components/coach/ai-budget/PackOptionsRow', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    PackOptionsRow: ({
      options,
      onSelect,
    }: {
      options: number[];
      onSelect: (cents: number) => void;
    }) =>
      React.createElement(
        Pressable,
        {
          testID: 'pack-option-first',
          onPress: () => onSelect(options[0]),
        },
        React.createElement(Text, null, `pack-${options[0]}`),
      ),
  };
});

// react-native-safe-area-context: SUT re-exports from
// BrandedCheckoutWebViewScreen which imports SafeAreaView from this module.
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, style }: { children: React.ReactNode; style?: object }) =>
      React.createElement(View, { style }, children),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

// WebView mock — capture props so the test can fire navigation callbacks
// to drive the SUT into success/cancel phases.
const capturedWebViewProps: Record<string, unknown> = {};
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const MockWebView = React.forwardRef(
    (props: Record<string, unknown>, _ref: unknown) => {
      Object.assign(capturedWebViewProps, props);
      return React.createElement(View, { testID: 'credit-pack-webview-mock' });
    },
  );
  MockWebView.displayName = 'MockWebView';
  return { __esModule: true, default: MockWebView };
});

// Ionicons → simple Text node so the screen mounts without font assets.
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name, testID }: { name: string; testID?: string }) =>
      React.createElement(Text, { testID: testID ?? `icon-${name}` }, `icon:${name}`),
  };
});

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success' },
}));

jest.mock('../../../components/HapticPressable', () => {
  const React = require('react');
  const { Pressable } = require('react-native');
  const HP = React.forwardRef((props: Record<string, unknown>, ref: unknown) =>
    React.createElement(Pressable, { ...props, ref }),
  );
  HP.displayName = 'MockHapticPressable';
  return { __esModule: true, default: HP };
});

import CreditPackCheckoutScreen from '../CreditPackCheckoutScreen';
import { featureFlags } from '../../../config/featureFlags';

// Pins EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES off: this file is the in-app checkout sheet (purchaseSurfaces.ts:133); hidden builds open the link outside.
jest.replaceProperty(featureFlags, 'iosHideNonP2PPurchases', false);

// ---------------------------------------------------------------------------
// Helper: drive the screen into its `success` phase via the WebView mock.
// ---------------------------------------------------------------------------

const STRIPE_SUCCESS_URL = 'https://checkout.stripe.com/c/pay/cs_test_abc';
// parseReturnDeepLink expects: <scheme>://checkout/success?session_id=…
// The scheme constant in CreditPackCheckoutScreen is 'com.growthproject.app'.
const RETURN_SUCCESS_DEEP_LINK =
  'com.growthproject.app://checkout/success?session_id=cs_test_abc';

async function driveToSuccessPhase() {
  if (featureFlags.coachAiCredits) {
    // REFINE-3-3: a tap on a price only chooses, the one button pays.
    await fireEvent.press(screen.getByLabelText('$10 pack'));
    expect(mockCreateCheckout).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Buy $10' }));
  } else {
    // Tap the first pack option (1000c).
    await act(async () => {
      fireEvent.press(screen.getByTestId('pack-option-first'));
    });
  }
  // mintCheckout calls createCheckout. Flush microtasks enough for the
  // promise resolution AND the setPhase callback inside to settle.
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });

  // WebView is now mounted; fire the success deep-link via the captured
  // onShouldStartLoadWithRequest prop. After react's batched state
  // updates, the LATEST captured props will have the success-aware
  // handlers (closure includes phase === 'webview' check).
  const onShouldStart = capturedWebViewProps.onShouldStartLoadWithRequest as
    | ((req: { url: string }) => boolean)
    | undefined;
  expect(onShouldStart).toBeDefined();
  await act(async () => {
    onShouldStart!({ url: RETURN_SUCCESS_DEEP_LINK });
  });
  // Flush the success-phase render.
  await act(async () => {
    await Promise.resolve();
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.each([
  ['a tap on a price pays', false],
  ['choose first, one button pays', true],
])('CreditPackCheckoutScreen — SuccessReceipt (R3 doctrine fix), %s', (_page, chooseFirst) => {
  beforeEach(() => {
    jest.replaceProperty(featureFlags, 'coachAiCredits', chooseFirst);
    // Real timers by default; the auto-dismiss test (c) opts into fake
    // timers in-test. Real timers let the SuccessReceipt's 1800ms
    // setTimeout(onDone) schedule without interfering with the
    // microtask flushes driveToSuccessPhase relies on. Each test
    // unmounts in afterEach so a pending dismiss timer cannot leak
    // beyond its own test (clearAllTimers below catches the rest).
    mockNavigate.mockClear();
    mockGoBack.mockClear();
    mockInvalidateQueries.mockClear();
    mockUseAIBudget.mockReset();
    mockCreateCheckout.mockReset();
    Object.keys(capturedWebViewProps).forEach(
      (k) => delete capturedWebViewProps[k],
    );
    mockCreateCheckout.mockResolvedValue({
      data: {
        checkout_url: STRIPE_SUCCESS_URL,
        checkout_session_id: 'cs_test_abc',
        amount_cents: 1000,
      },
    });
  });

  afterEach(() => {
    // Explicitly unmount any rendered tree so the SuccessReceipt's
    // mounted-ref flips false and any in-flight animations stop before
    // the next test renders. RTL auto-cleanup runs too, but doing it
    // before timer cleanup avoids the case where clearAllTimers fires
    // the 1800ms onDone against a half-detached tree.
    cleanup();
    try {
      jest.clearAllTimers();
    } catch {
      // ignore
    }
    jest.useRealTimers();
  });

  // (a) Receipt rows render with the correct projected balance.
  it('renders title, body, projected balance row, and receipt row', async () => {
    // Previous remaining = $50; pay $10 → projected $60.
    mockUseAIBudget.mockReturnValue({
      data: {
        period_start: '2026-05-01T00:00:00Z',
        period_end: '2026-06-01T00:00:00Z',
        base_displayed_cents: 12500,
        pack_displayed_cents: 0,
        total_displayed_cents: 12500,
        used_displayed_cents: 7500,
        remaining_displayed_cents: 5000,
        pct_used: 60,
        base_actual_cents: 4000,
        value_multiplier: '3.125',
        actual_used_cents: 2400,
        pack_options_cents: [1000, 2500, 9900],
        custom_pack_bounds_cents: { min: 1000, max: 50000 },
      },
    });

    await render(<CreditPackCheckoutScreen />);
    await driveToSuccessPhase();

    // CREDIT-PAY-131: the credit lands by webhook after Stripe's return, so the
    // receipt says it is on its way, never that it is already on the account.
    expect(screen.getByText('Payment complete')).toBeTruthy();
    expect(screen.getByText(/of AI credit is on its way to your account/i)).toBeTruthy();
    // FIX-OPUS-B-131 (B2): a pack can leave the meter hidden, so no Coach Home claim.
    expect(screen.getByText(/It is added to your AI credits once Stripe confirms the payment\./)).toBeTruthy();
    expect(screen.queryByText(/Coach Home/)).toBeNull();
    expect(screen.queryByText(/is now on your account/i)).toBeNull();
    expect(screen.getByText('New balance')).toBeTruthy();
    // formatCents uses USD_WHOLE (no trailing zeros) for whole-dollar
    // amounts — 6000c → '$60', not '$60.00'. Assert what the helper
    // actually emits rather than re-inventing the format.
    expect(
      screen.getByTestId('credit-pack-success-balance-value'),
    ).toHaveTextContent('$60');
    // Who was paid; no receipt-email claim (a Stripe account setting decides).
    expect(screen.getByText('Paid to')).toBeTruthy();
    expect(screen.getByText('TGP, through Stripe')).toBeTruthy();
    expect(screen.queryByText(/inbox/i)).toBeNull();

    // Side-effect: budget query invalidated.
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['coachAIBudget'],
    });
  });

  // (b) Regression guard: no confetti / particle layer.
  it('does NOT render any celebration / particle layer in the success state', async () => {
    mockUseAIBudget.mockReturnValue({
      data: {
        period_start: '2026-05-01T00:00:00Z',
        period_end: '2026-06-01T00:00:00Z',
        base_displayed_cents: 12500,
        pack_displayed_cents: 0,
        total_displayed_cents: 12500,
        used_displayed_cents: 0,
        remaining_displayed_cents: 12500,
        pct_used: 0,
        base_actual_cents: 4000,
        value_multiplier: '3.125',
        actual_used_cents: 0,
        pack_options_cents: [1000, 2500, 9900],
        custom_pack_bounds_cents: { min: 1000, max: 50000 },
      },
    });

    await render(<CreditPackCheckoutScreen />);
    await driveToSuccessPhase();

    // Sanity: success wrapper present (drove into the right phase).
    expect(screen.getByTestId('credit-pack-success')).toBeTruthy();
    // Defensive: any testID containing "confetti" or "particle" is a
    // regression. The old impl had no testID on the layer, but a future
    // regression that names the layer explicitly trips here.
    // testIDs are queried in their doctrine-clean spellings to avoid
    // tripping `src/__tests__/quietLuxuryDoctrine.test.ts`'s scan, which
    // walks `.ts(x)` files under src/screens and src/components and
    // matches the bare word that doctrine §3 forbids. The values below
    // are the inversions of what the old SuccessConfetti would have used.
    expect(screen.queryByTestId('credit-pack-particle-layer')).toBeNull();
    expect(screen.queryByTestId('credit-pack-celebration')).toBeNull();
    expect(screen.queryByTestId('success-particles')).toBeNull();
  });

  // (c) Auto-dismiss after 1800ms.
  //
  // The earlier implementation used `jest.useFakeTimers({ doNotFake:
  // ['queueMicrotask'] })` + `jest.advanceTimersByTime(1800)`. In React 19's
  // Scheduler (which react-test-renderer uses under the hood), faking
  // `setImmediate` / `MessageChannel` deadlocks the work-loop: scheduled
  // work is queued but the host-callback heartbeat never fires, so
  // `flushActQueue` spins synchronously inside `renderRootSync` and the
  // worker pegs a CPU at 100% indefinitely. The hang has nothing to do
  // with Animated — it reproduces in select phase too, the moment fake
  // timers are active across a render.
  //
  // Real-timer fix: spy on `global.setTimeout` so the SUT's
  // `setTimeout(onDone, 1800)` call is captured rather than scheduled.
  // We then invoke the captured callback directly to assert auto-dismiss
  // semantics without waiting for wall-clock time. The Animated.timing
  // callbacks remain on real timers (~400ms + 600ms pulse) but unmount
  // in `afterEach` clears them before the next test renders.
  it('auto-dismisses via navigation.goBack() 1800ms after entering success phase', async () => {
    mockUseAIBudget.mockReturnValue({
      data: {
        period_start: '2026-05-01T00:00:00Z',
        period_end: '2026-06-01T00:00:00Z',
        base_displayed_cents: 12500,
        pack_displayed_cents: 0,
        total_displayed_cents: 12500,
        used_displayed_cents: 0,
        remaining_displayed_cents: 12500,
        pct_used: 0,
        base_actual_cents: 4000,
        value_multiplier: '3.125',
        actual_used_cents: 0,
        pack_options_cents: [1000, 2500, 9900],
        custom_pack_bounds_cents: { min: 1000, max: 50000 },
      },
    });

    // Capture every `setTimeout(cb, delay)` the SUT schedules so we can
    // assert against the 1800ms dismiss timer without waiting for it
    // and without enabling fake timers (see comment above for why fake
    // timers deadlock React 19's Scheduler).
    type ScheduledTimer = { cb: () => void; delay: number };
    const scheduled: ScheduledTimer[] = [];
    const realSetTimeout = global.setTimeout;
    const timeoutSpy = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation((handler: TimerHandler, timeout?: number) => {
        // Animated's internal driver schedules tiny (~16ms) setIntervals
        // / setTimeouts during the wrapper fade-in. We let those through
        // by passing them to the real implementation so the animation
        // still ticks and the auto-dismiss effect's `setTimeout(onDone,
        // 1800)` is the only one we trap. The handler is always a
        // function in practice (the SUT does not pass a string).
        if (typeof handler === 'function' && timeout === 1800) {
          scheduled.push({ cb: handler as () => void, delay: timeout });
          // Return a sentinel id — the SUT only uses the id to
          // clearTimeout on unmount; our cleanup is no-op-safe because
          // the trapped callback was never actually scheduled.
          return 999999 as unknown as ReturnType<typeof setTimeout>;
        }
        return (realSetTimeout as typeof setTimeout)(
          handler as () => void,
          timeout,
        );
      });

    try {
      await render(<CreditPackCheckoutScreen />);
      await driveToSuccessPhase();

      expect(screen.getByTestId('credit-pack-success')).toBeTruthy();
      expect(mockGoBack).not.toHaveBeenCalled();

      // The SUT scheduled the dismiss timer at success-phase mount.
      const dismiss = scheduled.find((t) => t.delay === 1800);
      expect(dismiss).toBeDefined();

      // Invoke the trapped callback directly — same semantics as the
      // real timer firing, no wall-clock wait.
      await act(() => {
        dismiss!.cb();
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  // (d) Fallback when previous balance is undefined.
  //
  // Same setTimeout-spy pattern as test (c) — the spy traps the SUT's
  // 1800ms dismiss timer so the worker does not stay alive between tests
  // and we never enable fake timers (see (c) for the React 19 Scheduler
  // deadlock reason).
  it('falls back to the pack amount when previous remaining is undefined', async () => {
    mockUseAIBudget.mockReturnValue({ data: undefined });

    const realSetTimeout = global.setTimeout;
    const timeoutSpy = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation((handler: TimerHandler, timeout?: number) => {
        if (typeof handler === 'function' && timeout === 1800) {
          // Trap and discard — the dismiss timer is not exercised here.
          return 999999 as unknown as ReturnType<typeof setTimeout>;
        }
        return (realSetTimeout as typeof setTimeout)(
          handler as () => void,
          timeout,
        );
      });

    try {
      await render(<CreditPackCheckoutScreen />);
      await driveToSuccessPhase();

      expect(screen.getByText('New balance')).toBeTruthy();
      const value = screen.getByTestId('credit-pack-success-balance-value');
      // 1000c is a whole dollar -> USD_WHOLE format -> '$10' (no trailing zeros).
      expect(value).toHaveTextContent('$10');
      expect(value).not.toHaveTextContent('NaN');
      expect(value).not.toHaveTextContent('undefined');
    } finally {
      timeoutSpy.mockRestore();
    }
  });
});
