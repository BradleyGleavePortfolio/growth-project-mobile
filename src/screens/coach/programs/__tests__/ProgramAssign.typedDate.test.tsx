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

// The box opens with 10/05/2026. [what the coach does, where and with which keys or pastes, the box, the line above it, the day that is sent]
const all = [0, 10, '<'] as const;
it.each<[string, (readonly [number, number, ...string[]])[], string, string | null, string | null]>([
  ['the box emptied', [all], '', null, null],
  ['half typed', [all, [0, 0, ...'1015']], '10/15/', null, null],
  ['typed whole', [all, [0, 0, ...'10152026']], '10/15/2026', 'Thursday, October 15', '2026-10-15'],
  ['one digit away from the end', [[10, 10, '<']], '10/05/202', null, null],
  ['six away from the end, then 152026', [[10, 10, ...'<<<<<<152026']], '10/15/2026', 'Thursday, October 15', '2026-10-15'],
  ['the 0 of the day away', [[4, 4, '<']], '10/5/2026', 'Monday, October 5', '2026-10-05'],
  ['the 0 of the month away', [[2, 2, '<']], '1/05/2026', 'Monday, January 5', '2026-01-05'],
  ['the day away', [[5, 5, ...'<<']], '10//2026', null, null],
  ['the day away, then 1', [[5, 5, ...'<<1']], '10/1/2026', 'Thursday, October 1', '2026-10-01'],
  ['the day away, then 15', [[5, 5, ...'<<15']], '10/15/2026', 'Thursday, October 15', '2026-10-15'],
  ['the day marked, then 26', [[3, 5, ...'26']], '10/26/2026', 'Monday, October 26', '2026-10-26'],
  ['the month marked, then 12', [[0, 2, ...'12']], '12/05/2026', 'Saturday, December 5', '2026-12-05'],
  ['the year marked, then 2027', [[6, 10, ...'2027']], '10/05/2027', 'Tuesday, October 5', '2027-10-05'],
  ['a slash away', [[3, 3, '<']], '1005/2026', null, null],
  ['a slash away, and typed again', [[3, 3, ...'</']], '10/05/2026', 'Monday, October 5', '2026-10-05'],
  ['a slash away, then the rest from the end, then 152026', [[3, 3, '<'], [9, 9, ...'<<<<<<<152026']], '10/15/2026', 'Thursday, October 15', '2026-10-15'],
  ['a digit more than fits', [[4, 4, '1']], '10/05/2026', 'Monday, October 5', '2026-10-05'],
  ['15 pasted over the day', [[3, 5, '15']], '10/15/2026', 'Thursday, October 15', '2026-10-15'],
  ['7 pasted over the day', [[3, 5, '7']], '10/7/2026', 'Wednesday, October 7', '2026-10-07'],
  ['a date with zeros pasted over it', [[0, 10, '11/02/2026']], '11/02/2026', 'Monday, November 2', '2026-11-02'],
  ['a date without zeros', [[0, 10, '7/4/2027']], '07/04/2027', 'Sunday, July 4', '2027-07-04'],
  ['the same date without its zero', [[0, 10, '10/5/2026']], '10/5/2026', 'Monday, October 5', '2026-10-05'],
  ['a date with a time after it', [[0, 10, '7/4/2027 9:00 AM']], '07/04/2027', 'Sunday, July 4', '2027-07-04'],
  ['a year of two digits with a time after it', [[0, 10, '5/1/26 10:00']], '5/1/26 10:', null, null],
  ['the ISO form', [[0, 10, '2026-10-05']], '2026-10-05', null, null],
])('12, 13, the states: %s', async (_name, edits, holds, line, sent) => {
  const { view, box, assign } = await open();
  expect(box().props).toMatchObject({ value: '10/05/2026', maxLength: 10 });
  const phone = { at: 0, to: 0 };
  for (const [from, to, ...puts] of edits) {
    phone.at = from;
    phone.to = to;
    for (const put of puts) {
      // The phone makes its text, the page answers, and the cursor goes as far from the end as it was.
      const was = String(box().props.value);
      const next = phoneBox(was, box().props.maxLength).at(phone.at, phone.to).put(put).text();
      if (next !== was) await fireEvent.changeText(box(), next);
      phone.at = phone.to = Math.max(String(box().props.value).length - (was.length - phone.to), 0);
    }
  }
  expect(box().props.value).toBe(holds);
  if (line) expect(view.getByText(`Starts ${line}`)).toBeTruthy();
  else expect(view.queryByText(/^Starts /)).toBeNull();
  expect(view.queryByText(NOTE) === null).toBe(!!sent);
  await fireEvent.press(assign());
  expect(mockAssign.mock.calls.map((c) => c[1].start_date)).toEqual(sent ? [sent] : []);
});

it('13: the server that refuses a start date is told in the same words', () => {
  const refused = { isAxiosError: true, response: { status: 400, data: { code: 'invalid_start_date' } } };
  expect(describeProgramFailure(refused, 'assign the program').message).toBe('Enter the start date as month, day, year, for example 10/05/2026.');
});
