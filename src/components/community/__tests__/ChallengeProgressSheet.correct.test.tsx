/**
 * LAST-MENDS-8: 25 typed for 2.5. The sheet asks once before a total that jumps, and where the server takes it
 * (`can_correct_total`) a wrong total can be lowered.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import ChallengeProgressSheet from '../ChallengeProgressSheet';
import type { CommunityChallenge, CommunityChallengeParticipation } from '../../../api/communityChallengesApi';

const challenge = (over: Partial<CommunityChallenge> = {}) => ({
  id: 'ch-1', title: 'Walk 20 miles this week', status: 'active', target_value: 20, unit: 'miles', ...over,
}) as CommunityChallenge;
const mine = (progress_value: number) => ({ challenge_id: 'ch-1', progress_value, completed: false }) as CommunityChallengeParticipation;
const CAN = { can_correct_total: true };

const onSubmit = jest.fn();
const onClose = jest.fn();
beforeEach(() => {
  onSubmit.mockReset().mockResolvedValue({ completed: false });
  onClose.mockReset();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

const open = (total: number, over: Partial<CommunityChallenge> = {}) =>
  render(<ChallengeProgressSheet visible challenge={challenge(over)} participation={mine(total)} onSubmit={onSubmit} onClose={onClose} testID="sheet" />);
const type = async (total: string) => {
  await fireEvent.changeText(screen.getByTestId('sheet-input'), total);
  await fireEvent.press(screen.getByTestId('sheet-submit'));
};

it('the server takes a correction: it asks once, then sends the lower total as a correction', async () => {
  await open(25, CAN);
  expect(screen.getByTestId('sheet-monotonic-help')).toHaveTextContent('Enter your total so far.');
  await type('2.5');

  expect(onSubmit).not.toHaveBeenCalled();
  expect(screen.getByText('Change your total from 25 to 2.5 miles?')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('sheet-ask-yes'));

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onSubmit.mock.calls).toEqual([[2.5, true]]);
});

it('"Go back" keeps what was typed and sends nothing', async () => {
  await open(25, CAN);
  await type('2.5');
  await fireEvent.press(screen.getByTestId('sheet-ask-back'));

  expect(screen.getByTestId('sheet-input').props.value).toBe('2.5');
  expect(screen.queryByTestId('sheet-ask')).toBeNull();
  expect(onSubmit).not.toHaveBeenCalled();
});

it.each([
  ['more than three times the last total', 2.5, 20, '8'],
  ['more than three times the goal', 21, 20, '61'],
  ['a first total above the goal', 0, 20, '25'],
])('with every server it asks once before %s', async (_what, last, goal, typed) => {
  await open(last, { target_value: goal });
  await type(typed);

  expect(onSubmit).not.toHaveBeenCalled();
  expect(screen.getByText(`Change your total from ${last} to ${typed} miles?`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('sheet-ask-yes'));
  await waitFor(() => expect(onSubmit.mock.calls).toEqual([[Number(typed)]]));
});

it.each([
  ['a first total up to the goal', 0, '20'],
  ['three times the last total', 2.5, '7.5'],
])('it does not ask before %s', async (_what, last, typed) => {
  await open(last, CAN);
  await type(typed);
  await waitFor(() => expect(onSubmit.mock.calls).toEqual([[Number(typed)]]));
});

it('a yes that did not go through is not asked again', async () => {
  onSubmit.mockRejectedValueOnce(new Error('no signal'));
  await open(25, CAN);
  await type('2.5');
  await fireEvent.press(screen.getByTestId('sheet-ask-yes'));
  await screen.findByTestId('sheet-error');

  await fireEvent.press(screen.getByTestId('sheet-submit'));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  expect(onSubmit).toHaveBeenLastCalledWith(2.5, true);
});

it('"Your total is locked in." is said only where that is so', async () => {
  onSubmit.mockResolvedValue({ completed: true });
  const sheet = await open(15, CAN);
  await type('20');
  expect(await screen.findByText('Nicely done.')).toBeTruthy();
  await sheet.unmount();

  await open(15);
  await type('20');
  expect(await screen.findByText('Nicely done. Your total is locked in.')).toBeTruthy();
});

it('large totals are written with a comma, and a part of a mile keeps its decimals (WALK-MENDS-M)', async () => {
  const steps = { target_value: 100000, unit: 'steps' };
  const page = await open(0, steps);
  expect(screen.getByTestId('sheet-value')).toHaveTextContent(/^0 of 100,000 steps/);
  await type('120000');
  expect(screen.getByText('Change your total from 0 to 120,000 steps?')).toBeTruthy();
  await page.unmount();
  await open(12500, steps);
  await fireEvent.changeText(screen.getByTestId('sheet-input'), '900');
  expect(screen.getByText('Keeping your saved total at 12,500 steps.')).toBeTruthy();
  await page.unmount();
  await open(2.55);
  expect(screen.getByTestId('sheet-value')).toHaveTextContent(/^2.55 of 20 miles/);
});
