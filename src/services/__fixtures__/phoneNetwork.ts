/**
 * CLIENT-DAY-M: the one stand-in of its page tests, the network. The pages, the hooks, the request code and the saved
 * person are the real ones. An address nobody gave an answer for says 404; `null` is no signal; a function answers anew
 * each time, and one that returns a promise is a slow server.
 */
import { AxiosError, type AxiosAdapter } from 'axios';
import api from '../api';

export type Answer = { status?: number; data?: unknown; headers?: Record<string, string> } | null;
export type Answers = Record<string, Answer | ((body: unknown) => Answer | Promise<Answer>)>;

/** Every request the phone sent since `answerWith`, as "GET /messages". */
export const asked: string[] = [];

export function answerWith(answers: Answers): void {
  asked.length = 0;
  const adapter: AxiosAdapter = async (config) => {
    const key = `${(config.method ?? 'get').toUpperCase()} ${(config.url ?? '').split('?')[0]}`;
    asked.push(key);
    const given = key in answers ? answers[key] : { status: 404, data: { error: 'not_found' } };
    const answer = typeof given === 'function' ? await given(typeof config.data === 'string' ? JSON.parse(config.data) : config.data) : given;
    if (!answer) throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    const response = { status: answer.status ?? 200, data: answer.data ?? {}, statusText: '', headers: answer.headers ?? {}, config };
    if (response.status >= 400) {
      throw new AxiosError(`Request failed with status code ${response.status}`, 'ERR_BAD_REQUEST', config, {}, response);
    }
    return response;
  };
  api.defaults.adapter = adapter;
}
