/**
 * TWO-STEP-M: whether two-step sign-in is there for this coach and on, as the server says it, and the two ways to change
 * it. The server asks the provider itself each time; what this phone thinks counts for nothing.
 */
import { useEffect, useState } from 'react';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { errorStatus } from '../../types/common';
import { authApi, lastingAccessToken, type SecondStepState } from '../api';
import { removeKeys, SecondStepError } from './provider';

/** The Settings that are open hear a change at once, also from the page above them. */
const hearing = new Set<(state: SecondStepState) => void>();

/**
 * Read on every return to the page. Null until the server says that it is there: a server without it, a client and a
 * first read without an answer look the same. Later, a read without an answer leaves what stands.
 */
export function useTwoStep(navigation: Pick<NavigationProp<ParamListBase>, 'addListener'>): SecondStepState | null {
  const [state, setState] = useState<SecondStepState | null>(null);
  useEffect(() => {
    let turn = 0; // the newest read or change counts
    const hear = (next: SecondStepState | null) => {
      turn += 1;
      setState(next);
    };
    let reading = false; // opening the page is a return as well: one read, not two
    const read = async () => {
      if (reading) return;
      reading = true;
      turn += 1;
      const mine = turn;
      try {
        const { data } = await authApi.secondStep();
        if (turn === mine) setState(data);
      } catch (err) {
        if (turn === mine && errorStatus(err) === 404) setState(null);
      } finally {
        reading = false;
      }
    };
    hearing.add(hear);
    void read();
    const unsubscribe = navigation.addListener?.('focus', () => void read());
    return () => {
      turn = -1;
      hearing.delete(hear);
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [navigation]);
  return state?.available === true ? state : null;
}

/** The access token for the provider, good for some minutes. */
export async function providerToken(): Promise<string> {
  const token = await lastingAccessToken().catch(() => { throw new SecondStepError('no_answer'); });
  if (!token) throw new SecondStepError('expired');
  return token;
}

/** Has the server set what it finds at the provider, and tells the row. */
export async function settleTwoStep(): Promise<SecondStepState> {
  const { data } = await authApi.settleSecondStep();
  hearing.forEach((tell) => tell(data));
  return data;
}

/** Every key goes at the provider, then the server looks. Told twice it does no harm: a second try finds what is left. */
export async function turnOffTwoStep(): Promise<void> {
  await removeKeys(await providerToken());
  // Before the session is renewed: its next token has not passed the step, and the server would still ask for it.
  if ((await settleTwoStep()).on) throw new SecondStepError('refused');
}
