/**
 * The ruler and the finger (growth-project-mobile#1138, fix round 1), in the portion sheet. The sheet scrolls and the
 * ruler is a 72 pt band across it, so a swipe up or down that starts there is a scroll and never a tap on a mark; a tap
 * and a sideways drag stay as they were (PortionSheet.stylec916). The food edit sheet draws the same ruler: its own
 * cases are in LogScreen.foodEditStyleC.
 */
import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QuantityPickerContent } from '../QuantityPickerModal';
import type { SearchResult } from '../../../utils/log/types';

const chicken: SearchResult = { name: 'Chicken breast, grilled', calories: 165, protein: 31, carbs: 0, fat: 3.6, nutrient_basis: 'PER_100G' };
const onQuantity = jest.fn();
function Sheet({ saving = false }: { saving?: boolean }) {
  const [quantity, setQuantity] = useState('150');
  return (
    <QuantityPickerContent selectedFood={chicken} quantityInput={quantity} selectedUnit="g" mealLabel="Lunch" saving={saving}
      onQuantityChange={(next) => { onQuantity(next); setQuantity(next); }} onUnitChange={jest.fn()} onConfirm={jest.fn()} onCancel={jest.fn()} />
  );
}

const ruler = () => screen.getByTestId('portion-ruler');
const amount = () => screen.getByLabelText('Food quantity').props.value;
const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY, locationX: pageX - 24, locationY: 30 } });
let now = 0;
/** The sheet with its ruler 300 pt wide, up for `stood` ms before the finger comes down. */
async function open(stood = 1000, saving = false) {
  await render(<Sheet saving={saving} />);
  await fireEvent(ruler(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 72 } } });
  now += stood;
}
/** Down at the first point, through the others, up at the last. */
async function finger(...path: [number, number][]) {
  const [down, ...rest] = path;
  await fireEvent(ruler(), 'responderGrant', at(...down));
  for (const p of rest) await fireEvent(ruler(), 'responderMove', at(...p));
  await fireEvent(ruler(), 'responderRelease', at(...path[path.length - 1]));
}

beforeEach(() => {
  jest.clearAllMocks();
  now = 1_760_000_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

describe('a swipe up or down that starts on the ruler is a scroll of the sheet', () => {
  it.each<[string, [number, number][]]>([
    ['straight up', [[234, 420], [234, 415], [235, 370], [235, 300]]],
    ['straight down', [[234, 420], [234, 426], [233, 500]]],
    ['only a little way up', [[234, 420], [235, 415]]],
    ['up, drifting sideways on the way', [[234, 420], [236, 414], [246, 380], [270, 300]]],
    ['so fast that the first move is already both ways', [[234, 420], [252, 360], [266, 300]]],
  ])('%s: the amount stays, and the sheet may take the touch', async (_, path) => {
    await open();
    expect(ruler().props.onResponderTerminationRequest()).toBe(false);
    await finger(...path);
    expect(ruler().props.onResponderTerminationRequest()).toBe(true);
    expect(onQuantity).not.toHaveBeenCalled();
    expect(amount()).toBe('150');
  });

  it('also when the phone tells of the way only as the finger lifts', async () => {
    await open();
    await fireEvent(ruler(), 'responderGrant', at(234, 420));
    await fireEvent(ruler(), 'responderRelease', at(236, 330));
    expect(onQuantity).not.toHaveBeenCalled();
  });

  it('and the next touch starts afresh: a tap goes to its mark', async () => {
    await open();
    await finger([234, 420], [234, 300]);
    await finger([234, 420]);
    expect(amount()).toBe('200');
  });
});

describe('what was meant for the ruler still is', () => {
  it('a sideways drag moves the amount and keeps the touch, also when it wanders up later', async () => {
    await open();
    await finger([174, 420], [162, 422]);
    expect(amount()).toBe('160');
    expect(ruler().props.onResponderTerminationRequest()).toBe(false);
    await finger([174, 420], [168, 417], [150, 360]);
    expect(amount()).toBe('180');
  });

  it('a quick sideways drag is one from its first move, though that move is a little up as well', async () => {
    await open();
    await finger([174, 420], [150, 412]);
    expect(amount()).toBe('170');
    expect(ruler().props.onResponderTerminationRequest()).toBe(false);
  });

  it('a tap with a small tremble goes to its mark', async () => {
    await open();
    await finger([234, 420], [236, 423]);
    expect(amount()).toBe('200');
  });
});

describe('the second tap of a double tap on the food that opened the sheet', () => {
  it.each([0, 150, 399])('%i ms after the sheet came up it is no tap on the ruler', async (ms) => {
    await open(ms);
    await fireEvent(ruler(), 'responderGrant', at(234, 420));
    now += 500; // however long it stays down
    await fireEvent(ruler(), 'responderRelease', at(234, 420));
    expect(onQuantity).not.toHaveBeenCalled();
  });

  it('a person who sees the sheet and taps is heard, and a drag is heard at once', async () => {
    await open(400);
    await finger([234, 420]);
    expect(amount()).toBe('200');
    await screen.unmount();
    await open(0);
    await finger([174, 420], [162, 420]);
    expect(amount()).toBe('160');
  });
});

// FOOD-PAGES-WEEK-ONE-M (the review of growth-project-mobile#1138): the ruler follows the finger that came down first.
describe('a second finger on the glass', () => {
  const by = (identifier: number, pageX: number, pageY = 420) => ({ nativeEvent: { ...at(pageX, pageY).nativeEvent, identifier } });
  it('does not move the amount while the first one drags', async () => {
    await open();
    await fireEvent(ruler(), 'responderGrant', by(0, 234));
    await fireEvent(ruler(), 'responderMove', by(0, 222));
    await fireEvent(ruler(), 'responderMove', by(1, 90));
    expect(amount()).toBe('160');
    await fireEvent(ruler(), 'responderMove', by(0, 210));
    await fireEvent(ruler(), 'responderRelease', by(1, 90));
    expect(amount()).toBe('170');
  });

  it('that comes and goes during a scroll does not make the first one\'s lift a tap', async () => {
    await open();
    await fireEvent(ruler(), 'responderGrant', by(0, 234));
    await fireEvent(ruler(), 'responderMove', by(0, 234, 340));
    await fireEvent(ruler(), 'responderGrant', by(1, 150, 300));
    await fireEvent(ruler(), 'responderRelease', by(0, 234, 300));
    expect(onQuantity).not.toHaveBeenCalled();
  });

  it.each([['was down already, in a scroll that let it go', 1, 900, '150'], ['has just come down', 900, 900, '200']])('a finger that %s: %i to %i gives %s', async (_, startTimeStamp, currentTimeStamp, shown) => {
    await open();
    await fireEvent(ruler(), 'responderGrant', { ...by(0, 234), touchHistory: { touchBank: [{ startTimeStamp, currentTimeStamp }] } });
    await fireEvent(ruler(), 'responderRelease', by(0, 234));
    expect(amount()).toBe(shown);
  });
});

it('is at rest while the food is being saved: no touch and no spoken step moves the amount', async () => {
  await open(1000, true);
  const { onStartShouldSetResponder, onMoveShouldSetResponder, onResponderGrant, onResponderMove, onResponderRelease } = ruler().props;
  expect([onStartShouldSetResponder(), onMoveShouldSetResponder()]).toEqual([false, false]);
  await act(async () => {
    for (const path of [[at(174, 420), at(126, 420)], [at(234, 420)]]) {
      onResponderGrant(path[0]);
      path.slice(1).forEach(onResponderMove);
      onResponderRelease(path[path.length - 1]);
    }
  });
  await fireEvent(ruler(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await fireEvent(ruler(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(onQuantity).not.toHaveBeenCalled();
  expect(ruler().props.accessibilityState).toEqual({ disabled: true });
});
