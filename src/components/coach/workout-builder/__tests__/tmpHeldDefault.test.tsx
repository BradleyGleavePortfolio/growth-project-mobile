/**
 * BUILDER-SAVE-M meets PLAN-DAY-EXERCISE-M: the plus and minus line is one file for the workout builder and for the page
 * of a client's day. The builder holds its numbers while a save runs (`held`); the client's day never passes it.
 */
import React, { type ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import StepperField from '../TmpHeldDefault';
import { lightTokens } from '../../../../theme/tokens';

type Line = Omit<ComponentProps<typeof StepperField>, 'sc' | 'onChange'>;
/** Each line, then what is typed into its box and the number of it. The rest of the client's day has no box. */
const LINES: [string, Line, [string, string, number] | null][] = [
  ['a count of the builder', { label: 'Sets', spoken: 'sets', value: 3, step: 1, min: 1 }, ['Sets', '12', 12]],
  ['a count with a highest number', { label: 'Rounds', spoken: 'rounds', value: 3, step: 1, min: 1, max: 20, closer: true }, ['Rounds', '99', 20]],
  ['a weight', { label: 'Load in lb', spoken: 'load', value: 185, step: 5, max: 2000, weight: 'Load in pounds' }, ['Load in pounds', '187.5', 187.5]],
  ['a rest in words', { label: 'Rest', spoken: 'rest', value: 120, step: 15, show: () => ({ shown: '2:00', spoken: '2 minutes' }) }, null],
];
const draw = async (line: Line) => {
  const onChange = jest.fn();
  const at = (more: Partial<Line> = {}) => <StepperField {...line} {...more} sc={lightTokens} onChange={onChange} />;
  const view = await render(at());
  const buttons = () => ['Decrease', 'Increase'].map((way) => view.getByLabelText(`${way} ${line.spoken}`));
  return {
    set: (more?: Partial<Line>) => view.rerender(at(more)),
    /** Minus, plus, and the words into the box: the numbers that were handed on. */
    touch: async (box: [string, string, number] | null) => {
      onChange.mockClear();
      for (const b of buttons()) await fireEvent.press(b);
      if (box) await fireEvent.changeText(view.getByLabelText(box[0]), box[1]);
      return onChange.mock.calls.flat();
    },
    off: () => buttons().map((b) => b.props.accessibilityState.disabled),
    grey: () => buttons().map((b) => (StyleSheet.flatten(b.props.style).opacity ?? 1) < 1),
    look: () => JSON.stringify(view.toJSON(), (key, v) => (/^(accessibilityState|disabled|editable|focusable|onClick)$/.test(key) ? undefined : v)),
  };
};

it.each(LINES)('%s, held: minus, plus and typing change nothing, it looks as before, and it is open again after', async (_name, line, box) => {
  const p = await draw(line);
  const before = p.look();
  await p.set({ held: true }); // the box in use is still closing: its last word may come, a tap on minus or plus may not
  expect([await p.touch(null), p.off(), p.look()]).toEqual([[], [true, true], before]);
  await p.set({ held: true, editable: false }); // shut
  expect([await p.touch(box), p.off(), p.look()]).toEqual([[], [true, true], before]);
  await p.set();
  expect([(await p.touch(null)).length, p.off()]).toEqual([2, [false, false]]);
});

it.each(LINES)('%s, not held: as on main, at rest, at both ends and locked', async (_name, line, box) => {
  const p = await draw(line);
  const { value, step, min = 0, max = 9999 } = line;
  expect([await p.touch(box), p.off(), p.grey()]).toEqual([[value - step, value + step, ...(box ? [box[2]] : [])], [false, false], [false, false]]);
  await p.set({ value: min });
  expect([p.off(), p.grey()]).toEqual([[true, false], [true, false]]);
  await p.set({ value: max });
  expect([p.off(), p.grey()]).toEqual([[false, true], [false, true]]);
  await p.set({ editable: false });
  expect([await p.touch(box), p.off(), p.grey()]).toEqual([[], [true, true], [true, true]]);
});
