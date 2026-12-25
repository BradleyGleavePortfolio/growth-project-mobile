/** LO seat: the real network client (src/services/api.ts and axios) under the section, on a pretend phone connection. */
/* eslint-disable */
import React from 'react';

type Step = { at: number; do: 'answer' | 'break' | 'break-after-status' | 'silent'; status?: number; body?: object };
const script: Record<string, Step[]> = {};
const sent: string[] = [];
class PhoneXhr {
  timeout = 0; status = 0; readyState = 0; responseText = ''; response = ''; responseURL = ''; statusText = '';
  onloadend: any = null; onerror: any = null; ontimeout: any = null; onabort: any = null; onreadystatechange: any = null;
  private key = ''; private done = false;
  open(method: string, url: string) { this.key = `${method} ${String(url).replace(/^.*\/api/, '').split('?')[0]}`; }
  setRequestHeader() {}
  getAllResponseHeaders() { return ''; }
  abort() { this.done = true; }
  addEventListener() {}
  private end(kind: 'load' | 'error' | 'timeout') {
    if (this.done) return; this.done = true; this.readyState = 4;
    if (kind === 'error') this.onerror?.({ type: 'error' });
    if (kind === 'timeout') this.ontimeout?.({ type: 'timeout' });
    this.onloadend?.({ type: 'loadend' });
  }
  send() {
    sent.push(this.key);
    const step = (script[this.key] ?? []).length > 1 ? script[this.key].shift()! : script[this.key]?.[0] ?? { at: 0, do: 'answer' as const, status: 200, body: [] };
    if (this.timeout) setTimeout(() => this.end('timeout'), this.timeout);
    if (step.do === 'silent') return;
    setTimeout(() => {
      if (step.do === 'break') return this.end('error');
      this.status = step.status ?? 200;
      if (step.do === 'break-after-status') return this.end('error');
      this.responseText = JSON.stringify(step.body ?? {}); this.end('load');
    }, step.at * 1000);
  }
}
(global as any).XMLHttpRequest = PhoneXhr;
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors }) }));
jest.mock('../services/secureStorage', () => ({ secureStorage: {
  getItem: jest.fn(async (k: string) => (k === 'supabase_refresh_token' ? 'refresh-1' : 'access-1')), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined),
} }));
const { act, fireEvent, render } = require('@testing-library/react-native');
const client = require('../services/api');
const { AuthRetryableFetchError } = require('@supabase/supabase-js');
const Section = require('../components/coach/CoachAiSection').default;

const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const row = (id: string, s: number) => ({ id, type: 'WORKOUT_PROGRAM', clientId: 'c1', createdAt: new Date(Date.parse('2026-12-25T12:00:00Z') + s * 1000).toISOString() });
beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse('2026-12-25T12:00:00Z') });
  sent.length = 0;
  client.__resetRefreshStateForTests();
  script['GET /coach/ai/status'] = [{ at: 0, do: 'answer', body: { ready: true } }];
  script['GET /coach/ai/drafts'] = [{ at: 0, do: 'answer', body: [row('old', -900)] }, { at: 0, do: 'answer', body: [row('asked', 100), row('old', -900)] }];
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

const state = (v: any) => [
  v.queryByTestId('coach-ai-draft-ready-banner') && 'ready', v.queryByText(/^Still generating\. /) && 'looking', v.queryByText(/^No draft arrived/) && 'nothing came',
  v.queryByText(/could not be reached/) && 'could not be reached', v.queryByText(/temporarily unavailable/) && 'unavailable', v.queryByText('Generating…') && 'form waits',
].filter(Boolean).join('+') || 'nothing';

const POST = 'POST /coach/ai/workout-program';
it.each<[string, Step[], number, string]>([
  ['no answer at all, the phone gives up at 120', [{ at: 0, do: 'silent' }], 121, 'looking'],
  ['the connection breaks at 60', [{ at: 60, do: 'break' }], 61, 'looking'],
  ['the connection breaks at 5', [{ at: 5, do: 'break' }], 6, 'could not be reached'],
  ['the answer had begun with 201 and broke at 60', [{ at: 60, do: 'break-after-status', status: 201 }], 61, 'looking'],
  ['the answer had begun with 502 and broke at 60', [{ at: 60, do: 'break-after-status', status: 502 }], 61, 'could not be reached'],
  ['502 at 60', [{ at: 60, do: 'answer', status: 502 }], 61, 'unavailable'],
])('real client: %s', async (_name, steps, when, line) => {
  script[POST] = [...steps];
  const v = await render(<Section clientId="c1" clientName="Sam Lee" />);
  await tick(10);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  await act(async () => { void fireEvent.press(v.getByText('Generate')); });
  await tick(1000);
  expect(state(v)).toBe('form waits');
  await tick((when - 1) * 1000);
  expect(state(v)).toBe(line);
  await tick(60_000);
  expect(state(v)).toBe(line === 'looking' ? 'ready' : line);
  expect(sent.filter((k) => k === POST)).toHaveLength(1);
});

it('real client: the sign-in has run out and cannot be renewed: the form says so, no look', async () => {
  client.__setRefreshSessionForTests(async () => ({ data: { session: null }, error: new AuthRetryableFetchError('no signal', 0) }));
  script[POST] = [{ at: 20, do: 'answer', status: 401 }];
  const v = await render(<Section clientId="c1" clientName="Sam Lee" />);
  await tick(10);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  await act(async () => { void fireEvent.press(v.getByText('Generate')); });
  await tick(40_000);
  expect(state(v)).toBe('could not be reached');
});

it('real client: the sign-in is renewed, the ask goes out again and breaks at 60: the look starts', async () => {
  client.__setRefreshSessionForTests(async () => ({ data: { session: { access_token: 'access-2', refresh_token: 'refresh-2' } }, error: null }));
  script[POST] = [{ at: 1, do: 'answer', status: 401 }, { at: 60, do: 'break' }];
  const v = await render(<Section clientId="c1" clientName="Sam Lee" />);
  await tick(10);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  await act(async () => { void fireEvent.press(v.getByText('Generate')); });
  await tick(62_000);
  expect(state(v)).toBe('looking');
  await tick(10_000);
  expect(state(v)).toBe('ready');
  expect(sent.filter((k) => k === POST)).toHaveLength(2);
});
