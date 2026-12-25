/**
 * LO round 1 on US-UNITS-M: a coach changes the day or the month in the start date box where it stands, and not from the
 * end. The keys go through a stand-in for the phone's box: a caret or a selection, and no key once ten letters stand there
 * (React Native drops a key typed into a full box, and keeps the caret where it was, counted from the end).
 */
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

beforeEach(() => {
  jest.clearAllMocks();
  mockAssign.mockResolvedValue({ results: [] });
  // Wednesday, September 30, 2026: the box opens with the next Monday, 10/05/2026.
  jest.useFakeTimers({ now: new Date(2026, 8, 30, 9, 30), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'hrtime'] });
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
  const box = () => view.getByLabelText(/^Start date, /);
  const text = () => String(box().props.value);
  /** Keys at the place `from` to `to` of the box ("<" is backspace). */
  const keysAt = async (from: number, to: number, keys: string) => {
    let end = text().length - to; // the caret, counted from the end
    let marked = to - from;
    for (const key of keys) {
      const now = text();
      const at = now.length - end;
      const start = at - marked;
      if (key === '<') await fireEvent.changeText(box(), now.slice(0, marked ? start : at - 1) + now.slice(at));
      else if (now.length - marked < Number(box().props.maxLength)) await fireEvent.changeText(box(), now.slice(0, start) + key + now.slice(at));
      marked = 0;
      end = Math.min(end, text().length);
    }
  };
  const assign = async () => { await fireEvent.press(view.getByLabelText('Assign to 1 client')); return mockAssign.mock.calls.map((c) => (c[1] as { start_date: string }).start_date); };
  return { view, text, keysAt, assign };
}

// 10/05/2026 stands in the box.
it.each([
  ['the day, taken away with two keys, then 15', 5, 5, '<<15', '10/15/2026', '2026-10-15'],
  ['the day, taken away with two keys, then 09', 5, 5, '<<09', '10/09/2026', '2026-10-09'],
  ['the day, marked with a double tap, then 15', 3, 5, '15', '10/15/2026', '2026-10-15'],
  ['the day, marked with a double tap, then 26', 3, 5, '26', '10/26/2026', '2026-10-26'],
  ['the month, taken away with two keys, then 11', 2, 2, '<<11', '11/05/2026', '2026-11-05'],
  ['the month, marked with a double tap, then 12', 0, 2, '12', '12/05/2026', '2026-12-05'],
])('%s: the box holds the date that was typed, and that day is sent', async (_name, from, to, keys, box, sent) => {
  const { text, keysAt, assign } = await open();
  expect(text()).toBe('10/05/2026');
  await keysAt(from, to, keys);
  expect({ box: text(), sent: await assign() }).toEqual({ box, sent: [sent] });
});

it('after the first of two digits no other real day stands in the box: nothing can be sent yet', async () => {
  const { view, keysAt, assign } = await open();
  await keysAt(5, 5, '<<1');
  expect(view.queryByText('Starts Thursday, October 1')).toBeNull();
  expect(await assign()).toEqual([]);
});

// Ways that work today and must go on working.
it.each([
  ['the last digit of the day', 5, 5, '<9', '10/09/2026', '2026-10-09'],
  ['the first digit of the day', 4, 4, '<1', '10/15/2026', '2026-10-15'],
  ['the year', 10, 10, '<<<<2027', '10/05/2027', '2027-10-05'],
  ['everything from the end', 10, 10, '<<<<<<<<10152026', '10/15/2026', '2026-10-15'],
])('works: %s', async (_name, from, to, keys, box, sent) => {
  const { text, keysAt, assign } = await open();
  await keysAt(from, to, keys);
  expect({ box: text(), sent: await assign() }).toEqual({ box, sent: [sent] });
});
