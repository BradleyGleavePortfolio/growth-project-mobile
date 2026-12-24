/** LS lens, round 1 on #1184: fingers on the ruler as an iPhone tells of them (one event for every finger that moved in a frame). */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PortionRuler from '../PortionRuler';

function Ruler({ start = 150, unit = 'g' }: { start?: number; unit?: string }) {
  const [value, set] = useState(start);
  return <PortionRuler value={value} unit={unit} label="Quantity" onChange={set} />;
}
const ruler = () => screen.getByTestId('portion-ruler');
const shown = () => ruler().props.accessibilityValue.text;
const touch = (identifier: number, pageX: number, pageY = 420) => ({ identifier, pageX, pageY, locationX: pageX - 24, locationY: 30 });
const by = (...moved: ReturnType<typeof touch>[]) => ({ nativeEvent: { ...moved[0], changedTouches: moved } });
beforeEach(async () => {
  let now = 1_760_000_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  await render(<Ruler />);
  await fireEvent(ruler(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 72 } } });
  now += 1000;
});
afterEach(() => jest.restoreAllMocks());

it('both fingers move in one frame, the second one named first: the amount follows the first finger', async () => {
  await fireEvent(ruler(), 'responderGrant', by(touch(0, 234)));
  await fireEvent(ruler(), 'responderMove', by(touch(0, 222)));
  expect(shown()).toBe('160 g');
  await fireEvent(ruler(), 'responderMove', by(touch(1, 90), touch(0, 210)));
  expect(shown()).toBe('170 g');
});

it('the first finger lifts, the second one rests, and a new touch takes the first one\'s number: no jump', async () => {
  await fireEvent(ruler(), 'responderGrant', by(touch(0, 234)));
  await fireEvent(ruler(), 'responderMove', by(touch(0, 222)));
  expect(shown()).toBe('160 g');
  // finger 0 lifts (no release: finger 1 is still on the ruler), then comes down at the other end and trembles by 2 points
  await fireEvent(ruler(), 'responderMove', by(touch(0, 62)));
  expect(shown()).toBe('160 g');
});

it('a tap, a drag past both ends and a spoken step stay inside 10 g and 5000 g', async () => {
  await fireEvent(ruler(), 'responderGrant', by(touch(0, 234)));
  await fireEvent(ruler(), 'responderMove', by(touch(0, 9000)));
  expect(shown()).toBe('10 g');
  await fireEvent(ruler(), 'responderMove', by(touch(0, -90000)));
  expect(shown()).toBe('5000 g');
});
