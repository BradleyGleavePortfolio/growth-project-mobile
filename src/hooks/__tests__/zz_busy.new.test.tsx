/**
 * useFeatureFlags — hook behaviour tests for the v3-4 server-evaluated flag map
 * (D5=B+γ). The hook is the inner, server-authoritative RUNTIME gate the
 * community screens read. The contract under test:
 *
 *   - FAIL-SAFE: while loading AND on error, EVERY typed flag reads `false`.
 *     A failed flags fetch must never enable a gated surface.
 *   - On success, each of the four typed keys reflects the server map; a key
 *     absent from the map is treated as OFF.
 *   - The hook trusts the server's role gating: a non-coach caller simply gets
 *     `coach_community_wearable_prompts: false` in the map and the hook surfaces
 *     that as-is (no client-side role re-check).
 *
 * featureFlagsApi is mocked so the tests are deterministic and never touch the
 * network. (AppState foreground-refetch wiring is exercised by the screen
 * tests; here we pin the resolution semantics.)
 */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../api/featureFlagsApi', () => ({
  featureFlagsApi: { getFeatureFlags: jest.fn() },
  SERVER_FEATURE_FLAG_KEYS: [
    'community_search',
    'coach_community_wearable_prompts',
    'community_classroom',
    'community_events',
    'messaging_core_v2',
    'coachless_home',
    'coach_payment_actions',
    'roman_crisis_alert',
  ],
}));

import { featureFlagsApi } from '../../api/featureFlagsApi';
import type { FeatureFlagsResponse } from '../../api/featureFlagsApi';
import { useFeatureFlags } from '../useFeatureFlags';

const api = jest.mocked(featureFlagsApi);

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  qc.getQueryCache().subscribe(() => { const to = Date.now() + 3; while (Date.now() < to) { /* a busy processor */ } });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { Wrapper };
}

function resp(flags: Record<string, boolean>): FeatureFlagsResponse {
  return { flags, evaluated_at: '2026-06-15T00:00:00.000Z' };
}

beforeEach(() => {
  (api.getFeatureFlags as jest.Mock).mockReset();
});

describe('useFeatureFlags — fail-safe OFF', () => {
  it('reads every flag OFF while loading (before the first success)', async () => {
    // A never-resolving promise keeps the query in the loading state.
    api.getFeatureFlags.mockReturnValue(new Promise(() => undefined));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.flags).toEqual({
      community_search: false,
      coach_community_wearable_prompts: false,
      community_classroom: false,
      community_events: false,
      messaging_core_v2: false,
      coachless_home: false,
      coach_payment_actions: false,
      roman_crisis_alert: false,
    });
  });

  it('reads every flag OFF on error', async () => {
    api.getFeatureFlags.mockRejectedValue(new Error('boom'));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.flags).toEqual({
      community_search: false,
      coach_community_wearable_prompts: false,
      community_classroom: false,
      community_events: false,
      messaging_core_v2: false,
      coachless_home: false,
      coach_payment_actions: false,
      roman_crisis_alert: false,
    });
  });
});

describe('useFeatureFlags — server resolution', () => {
  it('reflects the server map for each typed key on success', async () => {
    api.getFeatureFlags.mockResolvedValue(
      resp({
        community_search: true,
        coach_community_wearable_prompts: true,
        community_classroom: false,
        community_events: true,
      }),
    );
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.flags).toEqual({
      community_search: true,
      coach_community_wearable_prompts: true,
      community_classroom: false,
      community_events: true,
      messaging_core_v2: false,
      coachless_home: false,
      coach_payment_actions: false,
      roman_crisis_alert: false,
    });
  });

  it('treats a key absent from the map as OFF', async () => {
    api.getFeatureFlags.mockResolvedValue(resp({ community_search: true }));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.flags.community_search).toBe(true));
    expect(result.current.flags.coach_community_wearable_prompts).toBe(false);
    expect(result.current.flags.community_classroom).toBe(false);
    expect(result.current.flags.community_events).toBe(false);
    expect(result.current.flags.messaging_core_v2).toBe(false);
  });

  it('reads messaging_core_v2 from the server map (messaging v2 inbox gate)', async () => {
    api.getFeatureFlags.mockResolvedValue(resp({ messaging_core_v2: true }));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.flags.messaging_core_v2).toBe(true));
    expect(result.current.flags.community_search).toBe(false);
  });

  it('reads coachless_home from the server map (coachless Home gate)', async () => {
    api.getFeatureFlags.mockResolvedValue(resp({ coachless_home: true }));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.flags.coachless_home).toBe(true));
    expect(result.current.flags.messaging_core_v2).toBe(false);
  });

  it('reads coach_payment_actions from the server map (coach payments gate, COACH-PAY-M-130)', async () => {
    api.getFeatureFlags.mockResolvedValue(resp({ coach_payment_actions: true }));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.flags.coach_payment_actions).toBe(true));
    expect(result.current.flags.coachless_home).toBe(false);
  });

  it('reads roman_crisis_alert from the server map (crisis sentence, CRISISAPP-M)', async () => {
    api.getFeatureFlags.mockResolvedValue(resp({ roman_crisis_alert: true }));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.flags.roman_crisis_alert).toBe(true));
    expect(result.current.flags.coach_payment_actions).toBe(false);
  });

  it('reads roman_crisis_alert off after a failed refresh; other flags keep the last map (FIX725)', async () => {
    api.getFeatureFlags
      .mockResolvedValueOnce(resp({ roman_crisis_alert: true, messaging_core_v2: true }))
      .mockRejectedValue(new Error('offline'));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.flags.roman_crisis_alert).toBe(true));

    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.flags.roman_crisis_alert).toBe(false);
    expect(result.current.flags.messaging_core_v2).toBe(true);
  });

  it('2: `data` tells an answer without roman_crisis_alert from no answer, also after a failed refresh (ROMAN-QUIET-M)', async () => {
    // Held back until the case has seen that there is no answer yet: one that comes by itself can be there before the first look.
    let answer!: (map: FeatureFlagsResponse) => void;
    api.getFeatureFlags.mockReturnValueOnce(new Promise((done) => { answer = done; })).mockRejectedValue(new Error('offline'));
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });
    expect(result.current.data).toBeUndefined();
    await act(async () => answer(resp({ messaging_core_v2: true })));
    await waitFor(() => expect(result.current.data?.flags).toEqual({ messaging_core_v2: true }));

    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data?.flags).toEqual({ messaging_core_v2: true });
  });

  it('surfaces a server-resolved coach flag without re-applying client role gating', async () => {
    // The server resolves coach_community_wearable_prompts: false for a
    // non-coach caller; the hook trusts that value as-is.
    api.getFeatureFlags.mockResolvedValue(
      resp({ coach_community_wearable_prompts: false, community_search: true }),
    );
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useFeatureFlags(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.flags.coach_community_wearable_prompts).toBe(false);
  });
});
