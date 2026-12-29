// FOOD-C2-MATCH-M: water as one row at the end of the Food day (the goal picture of 12-27): the total under the word, two
// adds, and behind a tap on the words the whole water card of the older food log. Nothing it could do is lost: the 12 oz
// add, each entry with Remove, the starter goal, and the line a glass carries while it waits offline or was refused.
import React from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import WaterRow from '../WaterRow';
import type { ShownWaterEntry } from '../../../../utils/log/queuedDay';

const onAdd = jest.fn();
const onRemove = jest.fn();
const glass = (id: string, amount_ml: number, offline?: ShownWaterEntry['offline']): ShownWaterEntry => ({ id, amount_ml, logged_at: '', ...(offline ? { offline } : {}) });
const show = (over: Partial<React.ComponentProps<typeof WaterRow>> = {}) =>
  render(<WaterRow today currentOz={67} onAdd={onAdd} entries={[glass('w-0', 237)]} onRemove={onRemove} removingId={null} {...over} />);
const row = () => screen.getByTestId('water-row');
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

beforeEach(async () => { jest.clearAllMocks(); await AsyncStorage.clear(); });

it('one row, 64 high under its line: Water, what is drunk of the goal, and two adds of 44', async () => {
  await show();
  expect(within(row()).getByText('Water')).toBeTruthy();
  expect(within(row()).getByText('67 of 100 oz')).toBeTruthy();
  expect(flat(row())).toMatchObject({ flexDirection: 'row', minHeight: 65, borderTopWidth: 1 });
  expect(within(row()).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(
    ["Water, 67 of 100 ounces. Show today's water", 'Add 8 ounces of water', 'Add 16 ounces of water']);
  for (const add of ['+ 8 oz', '+ 16 oz']) expect(flat(within(row()).getByText(add).parent as never).minHeight).toBe(44);
  // The rest stands behind the words, not on the page.
  expect([screen.queryByText('Starter goal'), screen.queryByText(/12 ?oz/), screen.queryByLabelText('Water progress')]).toEqual([null, null, null]);
});

it('a tap adds that glass once, and only that one', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
  expect(onAdd.mock.calls).toEqual([[8]]);
  await fireEvent.press(screen.getByLabelText('Add 16 ounces of water'));
  expect(onAdd.mock.calls).toEqual([[8], [16]]);
});

it('the words open the whole water card: 12 oz, the starter goal, and Remove for each glass; Done closes it', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText("Water, 67 of 100 ounces. Show today's water"));
  const sheet = screen.getByTestId('water-sheet');
  expect(within(sheet).getByText('67 / 100 oz')).toBeTruthy();
  expect(within(sheet).getByText('Starter goal')).toBeTruthy();
  // Under the sheet's grip the card has no line of its own.
  expect(flat(within(sheet).getByTestId('water-section')).borderTopWidth).toBe(0);
  await fireEvent.press(within(sheet).getByLabelText('Add 12 ounces of water'));
  expect(onAdd.mock.calls).toEqual([[12]]);
  await fireEvent.press(within(sheet).getByTestId('remove-water-w-0'));
  expect(onRemove.mock.calls).toEqual([[glass('w-0', 237)]]);
  await fireEvent.press(within(sheet).getByRole('button', { name: 'Done' }));
  expect(screen.queryByTestId('water-sheet')).toBeNull();
});

it('another day: the spoken words do not call it today', async () => {
  await show({ today: false });
  expect(screen.getByLabelText("Water, 67 of 100 ounces. Show this day's water")).toBeTruthy();
});

describe('a glass that is not on the server', () => {
  it.each([
    ['one waits', [glass('w-0', 237), glass('q1', 237, 'waiting')], 'Saved offline. 8 oz of water will sync when you reconnect.'],
    ['two wait', [glass('q1', 237, 'waiting'), glass('q2', 473, 'waiting')], 'Saved offline. 24 oz of water will sync when you reconnect.'],
    ['one was refused', [glass('q1', 237, 'waiting'), glass('q3', 355, 'refused')], "Couldn't log water"],
  ])('%s: the second line says so, and the spoken words keep the total too', async (_what, entries, line) => {
    await show({ entries });
    expect(within(row()).getByText(line)).toBeTruthy();
    expect(within(row()).queryByText('67 of 100 oz')).toBeNull();
    const spoken = line.endsWith('.') ? line : `${line}.`;
    expect(screen.getByLabelText(`Water, 67 of 100 ounces. ${spoken} Show today's water`)).toBeTruthy();
  });
});

/** FOOD-DAY-ONE-M (LS C1 of growth-project-mobile#1313): one refused glass hid the day's total behind "Couldn't log water" for good. */
describe('after a refused glass', () => {
  // Only a glass of this phone has a time. The server stores a glass at its date, midnight UTC (water.service.ts of the backend).
  const at = (hhmmss: string) => `2026-11-05T${hhmmss}.000Z`;
  const refused = (id = 'q3') => ({ ...glass(id, 355, 'refused'), logged_at: at('09:00:00'), refused_at: at('10:00:00') });
  const waits = (id: string, time: string) => ({ ...glass(id, 237, 'waiting'), logged_at: at(time) });
  const saved = (id: string) => ({ ...glass(id, 473), logged_at: at('00:00:00') });
  const line = (over: object) => <WaterRow today currentOz={67} onAdd={onAdd} entries={[]} onRemove={onRemove} removingId={null} {...over} />;
  const told = () => [!!within(row()).queryByText("Couldn't log water"), !!within(row()).queryByText(/of 100 oz$/)];

  it('the next saved glass takes the sentence away and brings the total back; the card still marks the refused one', async () => {
    const view = await render(line({ entries: [saved('w-0')] }));
    await view.rerender(line({ entries: [saved('w-0'), refused()] }));
    expect(told()).toEqual([true, false]);
    await view.rerender(line({ currentOz: 83, entries: [saved('w-0'), refused(), saved('w-1')] }));
    expect(within(row()).getByText('83 of 100 oz')).toBeTruthy();
    expect(told()).toEqual([false, true]);
    await fireEvent.press(screen.getByLabelText("Water, 83 of 100 ounces. Show today's water"));
    expect(within(screen.getByTestId('water-sheet')).getByTestId('water-offline-q3').props.children).toBe("Couldn't log water");
  });

  it('it stays away when that saved glass is taken out again', async () => {
    const view = await render(line({ entries: [refused()] }));
    await view.rerender(line({ entries: [saved('w-1'), refused()] }));
    await view.rerender(line({ entries: [refused()] }));
    expect(told()).toEqual([false, true]);
  });

  it('a page opened later: the total stands where the day has a saved glass, the sentence where it has none', async () => {
    const view = await render(line({ entries: [saved('w-0'), refused()] }));
    expect(told()).toEqual([false, true]);
    await view.unmount();
    await render(line({ entries: [refused()] }));
    expect(told()).toEqual([true, false]);
  });

  it('a glass sent together with it does not hide it, also once the day is read again', async () => {
    const view = await render(line({ entries: [waits('q2', '09:30:00'), waits('q3', '09:00:00')] }));
    await view.rerender(line({ entries: [waits('q2', '09:30:00'), refused()] }));
    expect(told()).toEqual([true, false]);
    await view.rerender(line({ entries: [saved('w-2'), refused()] }));
    expect(told()).toEqual([true, false]);
    await view.rerender(line({ entries: [saved('w-2'), refused(), saved('w-3')] }));
    expect(told()).toEqual([false, true]);
  });

  it('a glass that waits offline after it speaks for itself, and the total is back once it is sent; taken off the phone, it said nothing', async () => {
    const view = await render(line({ entries: [refused()] }));
    const waiting = line({ entries: [refused(), waits('q4', '10:00:20')] });
    await view.rerender(waiting);
    expect(within(row()).getByText('Saved offline. 8 oz of water will sync when you reconnect.')).toBeTruthy();
    await view.rerender(line({ entries: [refused()] }));
    expect(told()).toEqual([true, false]);
    await view.rerender(waiting);
    await view.rerender(line({ entries: [saved('w-4'), refused()] }));
    expect(told()).toEqual([false, true]);
  });

  it('a second refused glass is said again; taking one of them off the phone says nothing new', async () => {
    const view = await render(line({ entries: [refused()] }));
    await view.rerender(line({ entries: [saved('w-1'), refused()] }));
    expect(told()).toEqual([false, true]);
    const second = { ...refused('q5'), refused_at: at('10:00:40') };
    await view.rerender(line({ entries: [saved('w-1'), refused(), second] }));
    expect(told()).toEqual([true, false]);
    await view.rerender(line({ entries: [saved('w-1'), saved('w-2'), refused(), second] }));
    expect(told()).toEqual([false, true]);
    await view.rerender(line({ entries: [saved('w-1'), saved('w-2'), refused()] }));
    expect(told()).toEqual([false, true]);
  });
});

it('a glass that was not saved: the second line says so, before a glass that waits too, and the card marks none', async () => {
  await show({ notSaved: true, entries: [glass('w-0', 237), glass('q1', 237, 'waiting')] });
  expect(within(row()).getByText("Couldn't log water")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Water, 67 of 100 ounces. Couldn't log water. Show today's water"));
  expect(within(screen.getByTestId('water-sheet')).queryByText("Couldn't log water")).toBeNull();
});

it('the card writes an amount as the row does: "+ 16 oz"', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText("Water, 67 of 100 ounces. Show today's water"));
  const sheet = within(screen.getByTestId('water-sheet'));
  for (const add of ['+ 8 oz', '+ 12 oz', '+ 16 oz']) expect(sheet.getByText(add)).toBeTruthy();
  expect(screen.queryByText(/\+\d/)).toBeNull();
});

it('while a glass is being removed nothing is added', async () => {
  await show({ removingId: 'w-0' });
  await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
  expect(onAdd).not.toHaveBeenCalled();
});

it('metric: 250 and 500 ml, the total in ml, and exactly those amounts are kept', async () => {
  await AsyncStorage.setItem('gp_client_settings', JSON.stringify({ unit: 'kg' }));
  await show({ entries: [glass('q1', 250, 'waiting')] });
  expect(await screen.findByText('+ 250 ml')).toBeTruthy();
  expect(within(row()).getByText('Saved offline. 250 ml of water will sync when you reconnect.')).toBeTruthy();
  expect(screen.getByLabelText(/^Water, about 1981 of 2957 milliliters\./)).toBeTruthy();
  for (const ml of [250, 500]) {
    await fireEvent.press(screen.getByLabelText(`Add ${ml} milliliters of water`));
    expect(Math.round(onAdd.mock.calls.at(-1)[0] * 29.5735)).toBe(ml);
  }
  expect(onAdd).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/oz/)).toBeNull();
});
