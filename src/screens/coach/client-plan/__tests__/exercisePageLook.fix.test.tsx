jest.mock('../../../../components/coach/workout-builder/StepperField', () => jest.requireActual('../../../../components/coach/workout-builder/StepperField.fix'));
/**
 * BUILDER-ROWS-0-M: the page of one exercise is cut in two. The look draws what it is given and says what was tapped; whose
 * exercise it is only its owner knows. That a client's day stays as it was is held by planExercisePage.test.tsx and
 * planExerciseLayout.test.tsx, which are not changed.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ExercisePageLook } from '../PlanExercisePage';
import { blocksIn, moveIn, type Way } from '../planDraft';
import { lightTokens } from '../../../../theme/tokens';

const look = (more: object = {}) => ({
  id: 'any-exercise', title: 'Full body A', under: 'Under the title', letter: 'C', name: 'Bench press', rounds: null, clientFirst: null, place: 'Exercise 3 of 5', remove: 'Take it out',
  row: { sets: 3, reps_or_duration_seconds: 6, unit: 'reps' as const, weight_lbs: 155, rest_seconds: 120 },
  note: { value: 'Elbows tucked', max: 7, label: 'A label', spoken: 'A spoken name', example: 'An example' }, can: { up: true, down: false },
  onChange: jest.fn(), onNote: jest.fn(), onMove: jest.fn(), onSwap: jest.fn(), onRemove: jest.fn(), onClose: jest.fn(), ...more,
});
type Props = ReturnType<typeof look> & Pick<React.ComponentProps<typeof ExercisePageLook>, 'drawn'>;
const page = (props: Props) => <QueryClientProvider client={new QueryClient()}><ExercisePageLook {...props} /></QueryClientProvider>;
const show = async (props: Props) => {
  await render(page(props));
  await screen.findByTestId('any-exercise-done');
};
const DRAWN: NonNullable<Props['drawn']> = { i: 0, facts: null, card: {}, load: true, buttonsOff: false, boxesOff: false, held: false, dim: false };
const LOOKS: [string, Pick<Props, 'drawn'>][] = [['a client\'s day', {}], ['the workout builder', { drawn: DRAWN }]];
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

it('the look says each change once, as it was tapped or typed, and keeps none of it', async () => {
  const props = look();
  await show(props);
  await press('Increase sets'); await press('Seconds'); await press('Increase load'); await press('Decrease rest');
  await fireEvent.changeText(screen.getByLabelText('Load in pounds'), '');
  expect(props.onChange.mock.calls).toEqual([[{ sets: 4 }], [{ unit: 'seconds' }], [{ weight_lbs: 160 }], [{ rest_seconds: 105 }], [{ weight_lbs: 0 }]]);
  expect(screen.getByLabelText('Sets').props.value).toBe('3'); // it shows what it is given, not what was tapped
  await fireEvent.changeText(screen.getByTestId('any-exercise-note'), 'Slow');
  await press('Move up'); await press('Move down'); await fireEvent.press(screen.getByText('Take it out')); await press('Done');
  expect([props.onNote.mock.calls, props.onMove.mock.calls]).toEqual([[['Slow']], [['up']]]);
  expect([props.onRemove, props.onClose].map((f) => f.mock.calls.length)).toEqual([1, 1]);
});
it('its words are the ones it is given; what is not given is not there', async () => {
  await show(look({ rounds: 4, mark: { shown: 'A mark', spoken: 'a mark' } }));
  for (const words of ['Full body A', 'Under the title', 'A label', 'Rounds', 'Exercise 3 of 5', 'A mark', 'Take it out']) expect(screen.getByText(words)).toBeTruthy();
  expect(screen.getByLabelText('A spoken name').props).toMatchObject({ value: 'Elbows tucked', maxLength: 7, placeholder: 'An example' });
  expect(screen.getByTestId('any-exercise-sees').props.accessibilityLabel).toBe('Your client sees, C, Bench press, Superset \u00b7 4 rounds, 3 sets of 6, 155 pounds, a mark');
  await act(async () => { screen.unmount(); });
  await show(look({ under: null, place: null, remove: null }));
  expect(['Under the title', 'Exercise 3 of 5', 'Take it out'].filter((words) => screen.queryByText(words))).toEqual([]);
});

describe.each(LOOKS)('the rest, on the page of %s', (_whose, own) => {
  const words = (name: string) => screen.queryByLabelText(name)?.props.children;
  const box = () => screen.queryByLabelText('Rest in seconds');
  const isBox = () => box() !== null; // a red check that holds an element of the page cannot be told from one jest worker to another
  const rest = (props: Props, rest_seconds: number, more: Partial<Props> = {}) => screen.rerender(page({ ...props, ...more, row: { ...props.row, rest_seconds } }));

  it('reads as a time until a tap makes it a number to type, in seconds; it is read as one thing, before and after', async () => {
    await show(look(own));
    const labels = () => ['Rest', 'Rest (s)'].map((label) => screen.queryAllByText(label).length);
    expect([words('Rest, 2 minutes'), isBox(), labels()]).toEqual(['2:00', false, [1, 0]]);
    await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
    expect(box()?.props).toMatchObject({ value: '120', selectTextOnFocus: true, keyboardType: 'number-pad', maxLength: 4, editable: true });
    expect(box()?.props.autoFocus).toBeUndefined(); // on an iPhone it selects nothing: restOnIphone.test.tsx
    expect([screen.queryAllByLabelText(/^Rest, /).length, screen.queryByText('2:00'), labels()]).toEqual([0, null, [0, 1]]);
    await fireEvent(box()!, 'blur');
    expect([words('Rest, 2 minutes'), isBox(), labels()]).toEqual(['2:00', false, [1, 0]]);
  });
  it('takes any number of seconds; an emptied box is none; plus and minus go on from the number, also while it is typed', async () => {
    const props = look(own);
    await show(props);
    await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
    await fireEvent.changeText(box()!, '20');
    await rest(props, 20);
    expect(box()?.props.value).toBe('20');
    await press('Increase rest'); await press('Decrease rest');
    await fireEvent.changeText(box()!, '');
    await rest(props, 0);
    await fireEvent(box()!, 'blur');
    expect(props.onChange.mock.calls).toEqual([20, 35, 5, 0].map((rest_seconds) => [{ rest_seconds }]));
    expect([words('Rest, none'), isBox()]).toEqual(['none', false]);
  });
  it('on Android the phone\'s own Back closes the keyboard and leaves the box in use: it reads as a time again, once; without a keyboard on the glass it is left as ever', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const props = look(own);
      const keyboard = (event: string, height: number) => act(async () => { DeviceEventEmitter.emit(event, { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 844 - height, width: 390, height } }); });
      await show(props);
      await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
      await keyboard('keyboardDidShow', 336);
      await fireEvent.changeText(box()!, '40');
      await rest(props, 40);
      expect([box()?.props.value, isBox()]).toEqual(['40', true]);
      await keyboard('keyboardDidHide', 0);
      expect([words('Rest, 40 seconds'), isBox()]).toEqual(['0:40', false]);
      await keyboard('keyboardDidHide', 0); // of another box
      await fireEvent.press(screen.getByLabelText('Rest, 40 seconds'));
      expect(isBox()).toBe(true);
      await fireEvent(box()!, 'blur');
      expect([words('Rest, 40 seconds'), isBox(), props.onChange.mock.calls]).toEqual(['0:40', false, [[{ rest_seconds: 40 }]]]);
    } finally { os.restore(); }
  });
});
it('while a save has shut the boxes a tap on the words of the rest opens none, and a box that is open takes no letter', async () => {
  const props = look({ drawn: { ...DRAWN, boxesOff: true, held: true } });
  await show(props);
  await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
  expect(screen.queryByLabelText('Rest in seconds')).toBeNull();
  await screen.rerender(page({ ...props, drawn: DRAWN }));
  await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
  await screen.rerender(page(props));
  expect(screen.getByLabelText('Rest in seconds').props.editable).toBe(false);
});

it.each(LOOKS)('the signs of minus and plus and the unit that is not picked, on the page of %s: ink, and forest green where the drawing has it', async (_whose, own) => {
  await show(look(own));
  const { accentText, textPrimary, textOnAccent } = lightTokens;
  const colour = own.drawn ? accentText : textPrimary;
  const inside = (n: unknown): unknown[] => { const p = n as { props?: { style?: object }; children?: unknown[] }; return [StyleSheet.flatten(p.props?.style as object) ?? {}, ...(p.children ?? []).flatMap(inside)]; };
  const button = (name: string) => inside(screen.getByRole('button', { name })) as { color?: string; borderColor?: string }[];
  const signs = ['sets', 'reps', 'load', 'rest'].flatMap((n) => [`Decrease ${n}`, `Increase ${n}`]).map((n) => [button(n)[0].borderColor, button(n).find((s) => s.color)?.color]);
  expect(signs).toEqual(Array(8).fill([colour, colour]));
  expect(['Reps', 'Seconds'].map((n) => button(n).find((s) => s.color)?.color)).toEqual([textOnAccent, colour]);
});

it('any rows with a superset stand in blocks and move as blocks: inside one past the next row, at its edge the whole of it', () => {
  const rows = [['a', null], ['b', 'g'], ['c', 'g'], ['d', 'h'], ['e', 'h'], ['f', null]].map(([id, superset_group_id]) => ({ id, superset_group_id }));
  const ids = (list: { id: string | null }[]) => list.map((r) => r.id).join('');
  const move = (id: string, way: Way) => ids(moveIn(rows, (r) => r.id === id, way));
  expect(blocksIn(rows).map(ids)).toEqual(['a', 'bc', 'de', 'f']);
  expect([move('b', 'down'), move('c', 'down'), move('d', 'up'), move('a', 'down'), move('a', 'up'), move('gone', 'up')]).toEqual(['acbdef', 'adebcf', 'adebcf', 'bcadef', 'abcdef', 'abcdef']);
  expect(ids(rows)).toBe('abcdef');
});

require('react-native').TextInput.prototype.setSelection = () => undefined;
