/** US-UNITS-M, points 12 and 13: the coach types the start date of a program as month, day, year. */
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
import { describeProgramFailure } from '../../../../utils/programErrors';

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

it('12: a quick choice fills the box, which has the number keyboard and shows its form while it is empty', async () => {
  const { view, box } = await open();
  expect(box().props).toMatchObject({ value: '10/05/2026', keyboardType: 'number-pad', placeholder: 'MM/DD/YYYY' });
  for (const [label, value] of [['Today', '09/30/2026'], ['Tomorrow', '10/01/2026'], ['Next Monday', '10/05/2026']]) {
    await fireEvent.press(view.getByRole('button', { name: label }));
    expect(box().props.value).toBe(value);
  }
});

it('12: 10/05/2026, typed over the old date, is sent as 2026-10-05 in the call of today', async () => {
  const { view, box, type, assign } = await open();
  await fireEvent.press(view.getByRole('button', { name: 'Today' }));
  await type('<<<<<<<<');
  expect(box().props.value).toBe('');
  await type('10052026');
  expect(box().props.value).toBe('10/05/2026');
  expect(view.getByText('Starts Monday, October 5')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Next Monday' }).props.accessibilityState).toEqual({ selected: true });
  await fireEvent.press(assign());
  expect(mockAssign.mock.calls).toEqual([['p1', { client_ids: ['c1'], start_date: '2026-10-05', allow_repeat: undefined }, expect.any(String)]]);
});

it.each([['a day that is not there', '02302026'], ['a month that is not there', '13012026'], ['an unfinished date', '100520']])(
  '13: %s is not sent: the words stand under the box and Assign is off', async (_name, keys) => {
    const { view, type, assign } = await open();
    expect(view.queryByText(NOTE)).toBeNull();
    await type(`<<<<<<<<${keys}`);
    expect(view.getByText(NOTE)).toBeTruthy();
    expect(view.queryByText(/^Starts /)).toBeNull();
    expect(assign().props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.press(assign());
    expect(mockAssign).not.toHaveBeenCalled();
  });

it('13: the server that refuses a start date is told in the same words', () => {
  const refused = { isAxiosError: true, response: { status: 400, data: { code: 'invalid_start_date' } } };
  expect(describeProgramFailure(refused, 'assign the program').message).toBe('Enter the start date as month, day, year, for example 10/05/2026.');
});
