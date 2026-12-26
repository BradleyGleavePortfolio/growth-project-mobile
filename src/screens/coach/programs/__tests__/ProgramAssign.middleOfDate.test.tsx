/**
 * LS round 1 on US-UNITS-M: the coach changes the day or the month in the middle of the start date, as the box opens
 * filled in. The day that is sent must be the day that was typed.
 *
 * The field below does what the phone's own field does: a key goes in where the cursor stands, a key past maxLength is
 * dropped (react-native RCTTextInputComponentView textInputShouldChangeText, Android LengthFilter), and after the app
 * writes the box the cursor keeps its distance from the end.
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
  // Wednesday, October 14, 2026: the box opens on Next Monday, October 19.
  jest.useFakeTimers({ now: new Date(2026, 9, 14, 9, 41), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'hrtime'] });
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
  const value = () => String(box().props.value);
  /** `from` to `to`: what is selected, or a cursor when they are the same. "<" is the delete key. */
  const edit = async (from: number, to: number, keys: string) => {
    let a = from;
    let b = to;
    for (const key of keys) {
      const now = value();
      if (key === '<' && a === b) a -= 1;
      const put = key === '<' ? '' : key;
      if (a < 0 || now.length - (b - a) + put.length > Number(box().props.maxLength)) { a = b; continue; }
      const next = now.slice(0, a) + put + now.slice(b);
      await fireEvent.changeText(box(), next);
      a = b = value().length - (next.length - (a + put.length));
    }
  };
  const sent = async () => {
    await fireEvent.press(view.getByLabelText('Assign to 1 client'));
    return mockAssign.mock.calls.map((c) => c[1].start_date);
  };
  return { value, edit, sent };
}

it.each([
  // [what the coach does, from, to, keys, the box, the day that is sent]
  ['the cursor after the day, two digits taken away, 26 typed', 5, 5, '<<26', '10/26/2026', '2026-10-26'],
  ['the day selected, 26 typed over it', 3, 5, '26', '10/26/2026', '2026-10-26'],
  ['the cursor after the month, two digits taken away, 11 typed', 2, 2, '<<11', '11/19/2026', '2026-11-19'],
])('LS-1: %s', async (_name, from, to, keys, box, day) => {
  const page = await open();
  expect(page.value()).toBe('10/19/2026');
  await page.edit(from, to, keys);
  expect({ box: page.value(), sent: await page.sent() }).toEqual({ box, sent: [day] });
});

it('LS-1, the pin: the same keys from the end of the box, and one digit in the middle, are right', async () => {
  const page = await open();
  await page.edit(10, 10, '<<<<<<<<10262026');
  expect(page.value()).toBe('10/26/2026');
  await page.edit(5, 5, '<8');
  expect({ box: page.value(), sent: await page.sent() }).toEqual({ box: '10/28/2026', sent: ['2026-10-28'] });
});
