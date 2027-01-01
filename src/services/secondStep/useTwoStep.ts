/**
 * TWO-STEP-M: whether two-step sign-in is there for this coach and on, as the server says it, and the two ways to change
 * it. The server asks the provider itself each time; what this phone thinks counts for nothing.
 */
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi, lastingAccessToken, type SecondStepState } from '../api';
import { removeKeys, SecondStepError } from './provider';

export const TWO_STEP_KEY = ['coach', 'second-step'] as const;

/** Null until the server says that it is there: a server without it, a client and a read without an answer look the same. */
export function useTwoStep(focused: boolean): SecondStepState | null {
  const { data } = useQuery({
    queryKey: TWO_STEP_KEY,
    queryFn: async () => (await authApi.secondStep()).data,
    enabled: focused,
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  });
  return data?.available === true ? data : null;
}

/** The access token for the provider, good for some minutes. */
export async function providerToken(): Promise<string> {
  const token = await lastingAccessToken().catch(() => { throw new SecondStepError('no_answer'); });
  if (!token) throw new SecondStepError('expired');
  return token;
}

/** Has the server set what it finds at the provider, and keeps its word for the row. */
export function useSettleTwoStep(): () => Promise<SecondStepState> {
  const client = useQueryClient();
  return useCallback(async () => {
    const { data } = await authApi.settleSecondStep();
    client.setQueryData(TWO_STEP_KEY, data);
    return data;
  }, [client]);
}

/** Every key goes at the provider, then the server looks. Told twice it does no harm: a second try finds what is left. */
export function useTurnOffTwoStep(): () => Promise<void> {
  const settle = useSettleTwoStep();
  return useCallback(async () => {
    await removeKeys(await providerToken());
    // Before the session is renewed: its next token has not passed the step, and the server would still ask for it.
    if ((await settle()).on) throw new SecondStepError('refused');
  }, [settle]);
}
