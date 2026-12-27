/** LS round 1, #1295: the real Change password sheet of the coach, the real call and the real library; only the wire stands in. */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { __setSupabaseForTests } from '../../../../utils/supabaseAuth';
import { ChangePasswordSheet } from '../ChangePasswordSheet';

let mockToken: string | null = null;
jest.mock('../../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(async (key: string) => (key === 'supabase_token' ? mockToken : 'refresh-test')) },
}));
jest.mock('../../../../config/env', () => ({ ...jest.requireActual('../../../../config/env'), env: { ...jest.requireActual('../../../../config/env').env, SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: Object.fromEntries(['selection', 'softImpact', 'mediumImpact', 'heavyImpact', 'success', 'warning', 'error'].map((k) => [k, jest.fn()])) }));

const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: 4102444800 })}.c2lnbmF0dXJl`;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
type Wire = (init: RequestInit) => Promise<unknown>;
const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const lost: Wire = async () => { throw new TypeError('Network request failed'); };
/** The server, which keeps what it was sent; `look` is GET /user, `change` PUT /user. */
let current: string;
let look: Wire;
let change: Wire;
let sent: string[];
const passwordOf = (init: RequestInit) => (JSON.parse(String(init.body)) as { password: string }).password;
const looks: Wire = async () => answer(200, USER);
const takes: Wire = async (init) => {
  const p = passwordOf(init);
  if (p === current) return answer(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' });
  current = p;
  return answer(200, USER);
};
/** The server takes it, the answer is lost on the way back. */
const takesAndIsLost: Wire = async (init) => { await takes(init); throw new TypeError('Network request failed'); };
const held = () => {
  let give: (a: unknown) => void = () => undefined;
  const wire: Wire = (init) => new Promise((done, fail) => {
    give = done;
    const end = () => fail(new Error('The operation was aborted.'));
    if (init.signal?.aborted) end();
    init.signal?.addEventListener('abort', end);
  });
  return { wire, give: (a: unknown) => act(async () => { give(a); }) };
};
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await new Promise((done) => { setImmediate(done); }); });
const realFetch = global.fetch;
const heard: string[] = [];
let alerts: unknown[][];
beforeEach(() => {
  mockToken = token;
  [current, look, change, sent, alerts] = ['the old one 0', looks, takes, [], []];
  heard.length = 0;
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) jest.spyOn(console, m).mockImplementation((...a: unknown[]) => { heard.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(' ')); });
  jest.spyOn(Alert, 'alert').mockImplementation((...a: unknown[]) => { alerts.push(a); });
  global.fetch = ((_: string, init: RequestInit) => {
    if (init.method !== 'PUT') return look(init);
    if (!init.signal?.aborted) sent.push(passwordOf(init));
    return change(init);
  }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
});
afterEach(() => { global.fetch = realFetch; jest.restoreAllMocks(); });

function Page() {
  const [open, setOpen] = React.useState(true);
  mockOpen = () => setOpen(true);
  return <ChangePasswordSheet open={open} onClose={() => setOpen(false)} />;
}
let mockOpen: () => void;
type Ui = Awaited<ReturnType<typeof render>>;
const reopen = async () => { await act(async () => { mockOpen(); }); };
const fill = async (ui: Ui, p: string) => { for (const f of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(ui.getByLabelText(f), p); }); };
const tap = async (ui: Ui, label: string) => { await act(async () => { await fireEvent.press(ui.getByLabelText(label)); }); await settle(); };
const NOT_CHANGED = /was not changed/;

it('LS 1 [B]: sent, the answer lost; Update again (as the sheet asks) while the line is still down: it does not say "was not changed", for it was', async () => {
  const ui = await render(<Page />);
  await fill(ui, 'New-passw0rd');
  change = takesAndIsLost;
  await tap(ui, 'Update password');
  expect(ui.getByText('No answer yet. Check your connection, then tap again.')).toBeTruthy();
  expect(current).toBe('New-passw0rd'); // the server has the new one
  look = lost;
  await tap(ui, 'Update password');
  expect(!!ui.queryByText(NOT_CHANGED)).toBe(false);
});

it('LS 1b [B]: the same after the sheet was closed and opened again', async () => {
  const ui = await render(<Page />);
  await fill(ui, 'New-passw0rd');
  change = takesAndIsLost;
  await tap(ui, 'Update password');
  await tap(ui, 'Cancel');
  await reopen();
  await fill(ui, 'New-passw0rd');
  look = lost;
  await tap(ui, 'Update password');
  expect(current).toBe('New-passw0rd');
  expect(!!ui.queryByText(NOT_CHANGED)).toBe(false);
});

it('LS 1c: and when the line is back, the third tap says it was updated', async () => {
  const ui = await render(<Page />);
  await fill(ui, 'New-passw0rd');
  change = takesAndIsLost;
  await tap(ui, 'Update password');
  look = lost;
  await tap(ui, 'Update password');
  [look, change] = [looks, takes];
  await tap(ui, 'Update password');
  expect(alerts).toEqual([['Password updated', 'Your password has been changed.']]);
  expect(!!ui.queryByLabelText('New password')).toBe(false);
});
