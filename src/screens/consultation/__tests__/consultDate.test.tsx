/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * CONSULT-DATE-M: your answers name the day month first ("October 14"; v1 is sold in the US), the phone's own day,
 * whatever language the phone is set to. A hard space holds the two together, so the number never stands on a line alone.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { SummaryScreen } from '../RevealScreens';
import { fullAnswers } from '../../../lib/consultation/__fixtures__/consultFixtures';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const HARD = '\u00a0';

const line = async (now: Date, firstName: string | null = 'Jordan') => {
  const noop = () => undefined;
  const r = await render(<SummaryScreen answers={fullAnswers()} ctx={{ firstName, coachName: null, now }} now={now} onEdit={noop} onBack={noop} onPrepare={noop} />);
  const text = r.getByText(/October|November/).props.children;
  await r.unmount();
  return text;
};

afterEach(() => jest.restoreAllMocks());

it('month first, after the name or alone', async () => {
  expect(await line(new Date(2026, 9, 14, 9, 41))).toBe(`Prepared for Jordan \u00b7 October${HARD}14`);
  expect(await line(new Date(2026, 9, 14, 9, 41), null)).toBe(`October${HARD}14`);
});

it("the phone's own day, late in the evening and on the last day of a month", async () => {
  expect(new Date(2026, 9, 31, 23, 30).toISOString().slice(0, 10)).toBe('2026-11-01'); // this phone is west of London
  expect(await line(new Date(2026, 9, 31, 23, 30), null)).toBe(`October${HARD}31`);
  expect(await line(new Date(2026, 10, 1, 0, 10), null)).toBe(`November${HARD}1`);
});

it.each(['en-GB', 'de-DE'])('a phone set to %s reads the same', async (phone) => {
  const real = Date.prototype.toLocaleDateString;
  jest.spyOn(Date.prototype, 'toLocaleDateString').mockImplementation(function on(this: Date, locale?: Intl.LocalesArgument, how?: Intl.DateTimeFormatOptions) {
    return real.call(this, locale ?? phone, how);
  });
  expect(new Date(2026, 9, 14).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })).toMatch(/^14/);
  expect(await line(new Date(2026, 9, 14, 9, 41), null)).toBe(`October${HARD}14`);
});
