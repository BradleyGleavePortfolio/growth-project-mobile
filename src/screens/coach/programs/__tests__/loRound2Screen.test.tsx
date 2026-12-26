/** Seat LO, round 2: the box on its own page. Never merged. */
import React from 'react';
import * as fs from 'fs';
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

const NOTE = /^Enter a real date as month, day, year, for example \d\d\/\d\d\/\d{4}\.$/;
const FAKE = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'hrtime'] as const;
beforeEach(() => {
  jest.clearAllMocks();
  mockAssign.mockResolvedValue({ results: [] });
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 0), doNotFake: [...FAKE] });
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
  const cur = { a: 0, b: 0 };
  const put = async (what: string, a = cur.a, b = a) => {
    const was = String(box().props.value);
    let from = Math.min(a, was.length);
    const to = Math.min(b, was.length);
    if (what === '<' && from === to) from = Math.max(from - 1, 0);
    const letters = what === '<' ? '' : what.slice(0, Math.max(10 - was.length + to - from, 0));
    if (what === '<' ? from === to : !letters) return;
    await fireEvent.changeText(box(), was.slice(0, from) + letters + was.slice(to));
    cur.a = cur.b = Math.max(String(box().props.value).length - (was.length - to), 0);
  };
  return { view, box, put, assign: () => view.getByLabelText('Assign to 1 client') };
}
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function look(view: Awaited<ReturnType<typeof open>>['view'], text: string, assignOff: boolean) {
  const line = view.queryByText(/^Starts /);
  const note = view.queryByText(NOTE);
  const [, m, d, y] = /^(\d\d?)\/(\d\d?)\/(\d{4})$/.exec(text) ?? [];
  const real = !!y && +m >= 1 && +m <= 12 && +d >= 1 && +d <= new Date(+y, +m, 0).getDate();
  if (!real) { expect([text, line, !!note, assignOff]).toEqual([text, null, true, true]); return null; }
  expect([text, note, assignOff]).toEqual([text, null, false]);
  expect(String((line as unknown as { props: { children: unknown } }).props.children)).toMatch(new RegExp(`, ${months[+m - 1]} ${+d}$`));
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

it('G: 60 walks of random keys on the page: the box, the line above, the words, Assign and the call agree at every key', async () => {
  let seed = 77;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  let sent = 0;
  let looked = 0;
  for (let w = 0; w < 60; w += 1) {
    const s = await open();
    for (let i = 0; i < 10; i += 1) {
      const r = rnd(12);
      const key = r < 6 ? String(rnd(4)) : r < 10 ? '<' : r < 11 ? '/' : ['15', '7/4/2027', '11/30/2026\n'][rnd(3)];
      if (rnd(3) === 0) { const a = rnd(11); await s.put(key, a, rnd(2) ? a : a + rnd(5)); } else await s.put(key);
      look(s.view, String(s.box().props.value), !!s.assign().props.accessibilityState.disabled);
      looked += 1;
    }
    const day = look(s.view, String(s.box().props.value), !!s.assign().props.accessibilityState.disabled);
    mockAssign.mockClear();
    await fireEvent.press(s.assign());
    expect(mockAssign.mock.calls.map((c) => c[1])).toEqual(day ? [{ client_ids: ['c1'], start_date: day, allow_repeat: undefined }] : []);
    if (day) sent += 1;
    await s.view.unmount();
  }
  fs.writeSync(1, `LO2| G 60 walks, ${looked} looks, ${sent} sent\n`);
}, 240_000);

it('H: the day of 10/19/2026 to 26, and the month to 11, as in round 1; then a slash away on a keyboard without one, and one tap back', async () => {
  const s = await open();
  expect(s.box().props.value).toBe('10/19/2026');
  await s.put('<', 5); await s.put('<'); await s.put('2');
  expect(look(s.view, s.box().props.value, !!s.assign().props.accessibilityState.disabled)).toBe('2026-10-02');
  await s.put('6');
  expect(s.box().props.value).toBe('10/26/2026');
  expect(s.view.getByText('Starts Monday, October 26')).toBeTruthy();
  await s.put('<', 2); await s.put('<'); await s.put('1'); await s.put('1');
  expect(s.box().props.value).toBe('11/26/2026');
  // Three deletes behind the day take the slash too.
  await s.put('<', 5); await s.put('<'); await s.put('<'); await s.put('1'); await s.put('5');
  expect(s.box().props.value).toBe('1115/2026');
  expect(s.view.getByText(NOTE)).toBeTruthy();
  expect(s.assign().props.accessibilityState).toEqual({ disabled: true });
  for (const name of ['Today', 'Tomorrow', 'Next Monday']) expect(s.view.getByRole('button', { name })).toBeTruthy();
  await fireEvent.press(s.view.getByRole('button', { name: 'Next Monday' }));
  expect(s.box().props.value).toBe('10/19/2026');
  await fireEvent.press(s.assign());
  expect(mockAssign.mock.calls.map((c) => c[1].start_date)).toEqual(['2026-10-19']);
});
