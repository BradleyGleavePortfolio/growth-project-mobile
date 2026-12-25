/** LS round 1: the composer as Broadcasts opens it, against the one on main, step by step: every word, every control with its label and state, every request. */
import React from 'react';
import { Alert } from 'react-native';
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack, dispatch: jest.fn() }), usePreventRemove: jest.fn() }));

import NewComposer from '../BroadcastComposerScreen';
import OldComposer from '../LsOldComposer';

type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };
const all = (n: Node | Node[] | null): Node[] => [n].flat().flatMap((x) => (x ? [x, ...(x.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all(c)))] : []));
const said = (n: Node): string => (n.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
function seen() {
  const nodes = all(screen.toJSON() as unknown as Node);
  const words = nodes.filter((n) => n.type === 'Text').map((n) => said(n).trim()).filter((t) => /\w/.test(t));
  const parts = nodes.filter((n) => n.props.accessibilityRole || n.props.role || n.type === 'TextInput')
    .map((n) => JSON.stringify([n.props.testID, n.props.accessibilityRole ?? n.type, n.props.accessibilityLabel, n.props.accessibilityState, n.props.value, n.props.placeholder, n.props.maxLength]));
  return { words: words.sort(), parts: parts.sort() };
}
const OPTIONS = { roster_size: 45, packages: [{ id: 'p1', name: 'Monthly' }], programs: [{ id: 'g1', name: 'Base' }], tags: [{ tag: 'travel', client_count: 1 }] };
const wait = () => act(async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const press = async (id: string) => { await fireEvent.press(screen.getByTestId(id)); await wait(); };
const type = async (t: string) => { await fireEvent.changeText(screen.getByTestId('composer-body'), t); await wait(); };
type Step = [string, () => Promise<unknown>];
const WALK: Step[] = [
  ['opened', wait], ['no words', () => press('composer-send')], ['typed', () => type(' Gym closed {first_name} ')],
  ['tag', () => press('composer-audience-tag')], ['no tag picked', () => press('composer-send')], ['a tag', () => press('composer-value-travel')],
  ['package', () => press('composer-audience-package')], ['program', () => press('composer-audience-program')], ['all', () => press('composer-audience-all')],
  ['weekly', () => press('composer-repeat-weekly')], ['no weekday', () => press(`composer-weekday-${new Date().getDay()}`)], ['refused', () => press('composer-send')],
  ['monthly', () => press('composer-repeat-monthly')], ['daily', () => press('composer-repeat-daily')], ['no repeat', () => press('composer-repeat-none')], ['asked', () => press('composer-send')],
];
async function walk(Page: React.ComponentType, how: 'well' | 'options' | 'preview' | 'off') {
  mockGet.mockReset(); mockPost.mockReset();
  mockGet.mockImplementation(async () => { if (how === 'options') throw new Error('x'); if (how === 'off') throw { response: { status: 503, data: { code: 'broadcasts.disabled' } } }; return { data: OPTIONS }; });
  mockPost.mockImplementation(async (url: string) => { if (url.endsWith('/preview')) { if (how === 'preview') throw new Error('x'); return { data: { recipient_count: 44, excluded_blocked_count: 1, roster_size: 45, blocked_client_ids: ['b'], not_on_list_ids: [] } }; } throw new Error('lost'); });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  alert.mockClear();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>);
  const out: Record<string, ReturnType<typeof seen>> = {};
  for (const [name, step] of how === 'off' ? WALK.slice(0, 1) : how === 'options' ? [WALK[0], WALK[1], WALK[2], WALK[15]] : WALK) { await step(); out[name] = seen(); }
  if (how !== 'off') {
    await act(async () => { alert.mock.calls.at(-1)?.[2]?.find((b) => b.text === 'Send')?.onPress?.(); });
    await wait();
    out['lost answer'] = seen();
  }
  const asked = alert.mock.calls.map((c) => [c[0], c[1], c[2]?.map((b) => [b.text, b.style])]);
  const sent = mockPost.mock.calls.map((c) => [c[0], c[1]]);
  await cleanup(); qc.clear();
  return { out, asked, sent };
}
const minus = (a: string[], b: string[]) => { const left = [...b]; return a.filter((x) => { const i = left.indexOf(x); if (i < 0) return true; left.splice(i, 1); return false; }); };

it.each(['well', 'options', 'preview', 'off'] as const)('%s: nothing is gone and nothing is new but the green top', async (how) => {
  const before = await walk(OldComposer, how);
  const after = await walk(NewComposer as React.ComponentType, how);
  expect(after.asked).toEqual(before.asked);
  expect(after.sent).toEqual(before.sent);
  const diff = Object.keys(before.out).flatMap((k) => {
    const [b, a] = [before.out[k], after.out[k]];
    const d = { gone: [...minus(b.words, a.words), ...minus(b.parts, a.parts)], come: [...minus(a.words, b.words), ...minus(a.parts, b.parts)].filter((x) => x !== 'New message' && !x.includes('"Back"') && !x.includes('"header"')) };
    return d.gone.length + d.come.length ? [{ step: k, ...d }] : [];
  });
  expect(diff).toEqual([]);
});
