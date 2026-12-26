/** LO lens, growth-project-mobile#1295: the real sheet, the real password call and the real sign-in library; only the wire is played. */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { __setSupabaseForTests } from '../../../../utils/supabaseAuth';
import { ChangePasswordSheet } from '../ChangePasswordSheet';

jest.mock('../../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('../../../../config/env', () => { const a = jest.requireActual('../../../../config/env'); return { ...a, env: { ...a.env, SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }; });
const mockWire: { look: 'ok' | 'lost'; change: 'ok' | 'lost' | 'err500' | 'same' | 'held'; end?: () => void; sent: number } = { look: 'ok', change: 'ok', sent: 0 };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: 4102444800 })}.c2lnbmF0dXJl`;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const realFetch = global.fetch;
const wireUp = () => {
  Object.assign(mockWire, { look: 'ok', change: 'ok', end: undefined, sent: 0 });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  (jest.requireMock('../../../../services/secureStorage') as { secureStorage: { getItem: jest.Mock } }).secureStorage.getItem.mockImplementation(async (k: string) => (k === 'supabase_token' ? TOKEN : k === 'supabase_refresh_token' ? 'refresh-test' : null));
  global.fetch = (async (_: string, init: RequestInit) => {
    if (init.method !== 'PUT') {
      if (mockWire.look === 'lost') throw new TypeError('Network request failed');
      return reply(200, USER);
    }
    mockWire.sent += 1;
    if (mockWire.change === 'held') await new Promise<void>((_done, no) => { mockWire.end = () => no(new TypeError('Network request failed')); });
    if (mockWire.change === 'lost') throw new TypeError('Network request failed');
    if (mockWire.change === 'err500') return reply(500, { error_code: 'unexpected_failure', msg: 'raw' });
    if (mockWire.change === 'same') return reply(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' });
    return reply(200, USER);
  }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
};

type Ui = Awaited<ReturnType<typeof render>>;
const shown = (ui: Ui, words: string | RegExp) => !!ui.queryByText(words);
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
let alert: jest.SpyInstance;
beforeEach(() => { wireUp(); alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { global.fetch = realFetch; jest.restoreAllMocks(); });

function Page() {
  const [open, setOpen] = React.useState(true);
  return <><Text onPress={() => setOpen(true)}>open it</Text><ChangePasswordSheet open={open} onClose={() => setOpen(false)} /></>;
}
const press = (node: unknown) => act(async () => { await fireEvent.press(node as never); });
const fill = async (ui: Ui) => { for (const f of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(ui.getByLabelText(f), 'New-passw0rd'); }); };
const update = (ui: Ui) => press(ui.getByLabelText('Update password'));
const ready = (ui: Ui) => waitFor(() => { if (ui.getByLabelText('Update password').props.accessibilityState?.busy) throw new Error('still busy'); });

const firstWithoutAnswer = async () => {
  const ui = await render(<Page />);
  await fill(ui);
  mockWire.change = 'lost';
  await update(ui);
  await waitFor(() => { if (!shown(ui, NO_ANSWER)) throw new Error('not yet'); });
  expect(mockWire.sent).toBe(1);
  return ui;
};

it('LO B1 coach: the change was sent and got no answer; Update again with no line at all does not say the password was not changed', async () => {
  const ui = await firstWithoutAnswer();
  mockWire.look = 'lost';
  await update(ui);
  await ready(ui);
  expect(mockWire.sent).toBe(1);
  expect(shown(ui, /was not changed/)).toBe(false);
});

it('LO B1 coach: the change was sent and got no answer; the coach leaves, comes back and taps Update with no line: not "was not changed"', async () => {
  const ui = await firstWithoutAnswer();
  await press(ui.getByLabelText('Cancel'));
  await press(ui.getByText('open it'));
  await fill(ui);
  mockWire.look = 'lost';
  await update(ui);
  await ready(ui);
  expect(shown(ui, /was not changed/)).toBe(false);
});

it('LO B1 coach: the change was sent and got no answer; Update again meets a server in trouble (500): not "was not changed"', async () => {
  const ui = await firstWithoutAnswer();
  mockWire.change = 'err500';
  await update(ui);
  await ready(ui);
  expect(shown(ui, /was not changed/)).toBe(false);
});

it('LO look: no answer, then the line is back and the server has it: told as updated, once', async () => {
  const ui = await firstWithoutAnswer();
  mockWire.change = 'same';
  await update(ui);
  await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
  expect(alert).toHaveBeenCalledWith('Password updated', 'Your password has been changed.');
  expect(!!ui.queryByLabelText('New password')).toBe(false);
});

it('LO look (a): left while the change is on its way, then no answer: nothing at all is said', async () => {
  const ui = await render(<Page />);
  await fill(ui);
  mockWire.change = 'held';
  await update(ui);
  await waitFor(() => { if (!mockWire.end) throw new Error('not sent yet'); });
  await press(ui.getByLabelText('Cancel'));
  await act(async () => { mockWire.end?.(); });
  await act(async () => { await new Promise((d) => { setTimeout(d, 20); }); });
  expect(alert).not.toHaveBeenCalled();
  await press(ui.getByText('open it'));
  expect(shown(ui, NO_ANSWER)).toBe(false);
});
