/** LS round 2 on US-UNITS-M: the page itself, box, line above, note and call. Never merge. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockNavigation = { navigate: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
const mockAssign = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('../../../../hooks/usePrograms', () => ({
  useProgram: () => ({ data: { id: 'p1', name: 'Strength foundations' }, isLoading: false }),
  useAssignableClients: () => ({ data: [{ id: 'c1', name: 'Maya', email: '' }], isLoading: false, refetch: jest.fn() }),
  useInvalidatePrograms: () => jest.fn(async () => undefined),
}));
jest.mock('../../../../api/programsApi', () => ({
  ...jest.requireActual('../../../../api/programsApi'),
  programsApi: { assign: (...a: unknown[]) => mockAssign(...a) },
}));

import ProgramAssignScreen from '../ProgramAssignScreen';
import * as fs from 'fs';
import { phoneBox } from '../../../../testSupport/phoneBox';

const NOTE = 'Enter a real date as month, day, year, for example 10/05/2026.';

beforeEach(() => {
  jest.clearAllMocks();
  mockAssign.mockResolvedValue({ results: [] });
  // Wednesday, September 30, 2026, in the evening: Next Monday is October 5.
  jest.useFakeTimers({ now: new Date(2026, 8, 30, 23, 30), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'hrtime'] });
});
afterEach(() => jest.useRealTimers());

async function open() {
  const props = { route: { params: { programId: 'p1' } }, navigation: mockNavigation } as unknown as Parameters<typeof ProgramAssignScreen>[0];
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <ProgramAssignScreen {...props} />
    </SafeAreaProvider>,
  );
  await fireEvent.press(view.getByRole('checkbox', { name: 'Maya' }));
  const box = () => view.getByLabelText('Start date, month, day, year');
  const type = async (keys: string) => {
    for (const key of keys) await fireEvent.changeText(box(), key === '<' ? box().props.value.slice(0, -1) : box().props.value + key);
  };
  const assign = () => view.getByLabelText('Assign to 1 client');
  return { view, box, type, assign };
}


const say = (s: string) => fs.writeSync(2, `\nLSR ${s}\n`);
const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const D = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** My own reading of the box: the line above it and the day to send, or null. */
function eye(box: string) {
  const m = box.match(/^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})$/);
  if (!m) return null;
  const at = new Date(Date.UTC(2000, 0, 1)); at.setUTCFullYear(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
  if (at.getUTCMonth() !== Number(m[1]) - 1 || at.getUTCDate() !== Number(m[2]) || Number(m[3]) < 100) return null;
  return { line: `Starts ${D[at.getUTCDay()]}, ${M[at.getUTCMonth()]} ${at.getUTCDate()}`, day: `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` };
}
type Page = Awaited<ReturnType<typeof open>>;
async function edit({ box }: Page, a: number, b: number, keys: readonly string[]) {
  const phone = { at: a, to: b };
  for (const key of keys) {
    const was = String(box().props.value);
    const next = phoneBox(was, box().props.maxLength).at(phone.at, phone.to).put(key).text();
    if (next !== was) await fireEvent.changeText(box(), next);
    phone.at = phone.to = Math.max(String(box().props.value).length - (was.length - phone.to), 0);
  }
}
async function check(page: Page, name: string) {
  const { view, box, assign } = page;
  const shown = String(box().props.value);
  const want = eye(shown);
  const lines = view.queryAllByText(/^Starts /).map((n) => [n.props.children].flat().join(''));
  expect([name, shown, lines]).toEqual([name, shown, want ? [want.line] : []]);
  expect([name, shown, view.queryByText(NOTE) === null]).toEqual([name, shown, !!want]);
  mockAssign.mockClear();
  await fireEvent.press(assign());
  expect([name, shown, mockAssign.mock.calls.map((c) => c[1].start_date)]).toEqual([name, shown, want ? [want.day] : []]);
  return want?.day ?? null;
}

it('LS 2: 90 coaches who mark, delete, type and paste as they like: box, line, note and call say one day', async () => {
  let seed = 12762; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const puts = ['0', '1', '2', '3', '5', '7', '<', '<', '/', '15', '12', '7/4/2027', '10/5/2026 ', ' 1/9/2027', '2027'];
  let dates = 0;
  for (let i = 0; i < 90; i += 1) {
    const page = await open(); const log: string[] = [];
    for (let k = 0; k < 1 + rnd(3); k += 1) {
      const n = String(page.box().props.value).length; const a = rnd(n + 1); const b = rnd(3) ? a : a + rnd(n + 1 - a);
      const keys = Array.from({ length: 1 + rnd(3) }, () => puts[rnd(puts.length)]);
      log.push(`${a}-${b}:${keys.join(',')}`);
      await edit(page, a, b, keys);
    }
    if (await check(page, log.join(' '))) dates += 1;
    await page.view.unmount();
  }
  say(`page: 90 coaches, ${dates} ended with a date`);
  expect(dates).toBeGreaterThan(15);
}, 300_000);

it('LS 3: a slash taken away on a keyboard without one: what stands in sight, and the ways out', async () => {
  for (const [name, a, keys, after] of [
    ['a quick choice', 3, ['<'], async (p: Page) => { await fireEvent.press(p.view.getByRole('button', { name: 'Today' })); }],
    ['all marked, typed anew', 3, ['<'], async (p: Page) => edit(p, 0, 9, [...'10052026'])],
    ['from the end: five deletes, four digits', 3, ['<'], async (p: Page) => edit(p, 9, 9, [...'<<<<<2026'])],
    ['the second slash, from the end: four deletes, four digits', 6, ['<'], async (p: Page) => edit(p, 9, 9, [...'<<<<2026'])],
  ] as const) {
    const page = await open();
    await edit(page, a, a, keys);
    const stuck = String(page.box().props.value);
    expect(await check(page, `${name}, stuck`)).toBeNull();
    for (const label of ['Today', 'Tomorrow', 'Next Monday']) expect(page.view.getByRole('button', { name: label }).props.accessibilityState).toEqual({ selected: false });
    await after(page);
    const day = await check(page, name);
    say(`page, out of ${stuck} by ${name}: ${page.box().props.value}, sent ${day}`);
    expect(day).toBe(name === 'a quick choice' ? '2026-09-30' : '2026-10-05');
    await page.view.unmount();
  }
}, 60_000);
