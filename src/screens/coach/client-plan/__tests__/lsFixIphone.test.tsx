/**
 * LS review of #1196, round 2: "2:00" is tapped on an iPhone and 20 is typed.
 *
 * What an iPhone does with a box, as React Native 0.85.3 has it (RCTTextInputComponentView.mm): `autoFocus` makes the box the one
 * in use as it comes on the page and nothing more (didMoveToWindow), so the cursor stands behind the old number.
 * `selectTextOnFocus` is read in one place, the command `focus`, which a tap on a box sends and `ref.focus()` too. Android
 * selects either way. Red at the head it is made from: the 2 stands behind 120, the 0 is one digit too many, and the rest is 1202.
 */
jest.mock('../../../../components/coach/workout-builder/StepperField', () => jest.requireActual('../../../../components/coach/workout-builder/StepperFieldLsFix'));
import React, { useState } from 'react';
import { TextInput } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ExercisePageLook } from '../PlanExercisePage';

type Look = React.ComponentProps<typeof ExercisePageLook>;
const DRAWN: NonNullable<Look['drawn']> = { i: 0, facts: null, card: {}, load: true, buttonsOff: false, boxesOff: false, held: false, dim: false };
const nothing = () => undefined;

function Page({ drawn, first }: Pick<Look, 'drawn'> & { first: number }) {
  const [rest, setRest] = useState<number | null>(first);
  return (
    <ExercisePageLook id="any-exercise" title="Full body A" under={null} letter="A" name="Bench press" rounds={null} clientFirst={null} place={null} remove={null} drawn={drawn}
      row={{ sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: rest }} note={{ value: '', max: 500, label: 'A label', spoken: 'A spoken name' }}
      can={{ up: true, down: true }} onChange={(change) => { if (change.rest_seconds !== undefined) setRest(change.rest_seconds); }}
      onNote={nothing} onMove={nothing} onSwap={nothing} onRemove={nothing} onClose={nothing} />
  );
}

describe.each<[string, Pick<Look, 'drawn'>]>([['the workout builder', { drawn: DRAWN }], ['a client\'s day', {}]])('on an iPhone, the page of %s', (_whose, look) => {
  it.each([[120, 'Rest, 2 minutes', '20', '0:20'], [120, 'Rest, 2 minutes', '45', '0:45'], [90, 'Rest, 1 minute 30 seconds', '10', '0:10'], [0, 'Rest, none', '20', '0:20']])(
    'a rest of %d (%s) is tapped and %s is typed: it reads %s', async (first, words, keys, then) => {
      const focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, 'focus').mockClear();
      await render(<QueryClientProvider client={new QueryClient()}><Page {...look} first={first} /></QueryClientProvider>);
      await screen.findByTestId('any-exercise-done');
      await fireEvent.press(screen.getByLabelText(words));
      const box = () => screen.getByLabelText('Rest in seconds');
      const told = focus.mock.contexts.some((it) => (it as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel === 'Rest in seconds');
      let selected = told && box().props.selectTextOnFocus === true;
      for (const key of keys) {
        const text = selected ? key : `${box().props.value}${key}`;
        selected = false;
        if (text.length <= box().props.maxLength) await fireEvent.changeText(box(), text); // the phone takes no digit more
      }
      await fireEvent(box(), 'blur');
      expect(screen.getByLabelText(/^Rest, /).props.children).toBe(then);
      focus.mockRestore();
    });
});
