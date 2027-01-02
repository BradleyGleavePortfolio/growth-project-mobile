/**
 * LINE-PAIR-M: a hold on the real workout screen. "Start", the phone counts the seconds down from its own clock, and nothing is
 * marked before a tap on "Done": the seconds that were asked for when it was full, the seconds held when it was stopped early.
 */
import { StyleSheet } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  SQUAT, away, begin, button, end, lastTime, move, onThisPhone, open, page, tap, typeIn, wait, world, writes, type LineRow,
} from '../../../../../testSupport/lineWorkout';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { HapticService } from '../../../../../ui/haptics/haptics.service';

let mockClose: () => void;
jest.mock('../LineMenu', () => ({ LineMenu: ({ onClose }: { onClose: () => void }) => { mockClose = onClose; return null; } }));

const PLANK: LineRow = { id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 40, sets: 3, rest: 60 };
let buzz: jest.SpyInstance;
beforeEach(() => { begin(library); buzz = jest.spyOn(HapticService, 'heavyImpact').mockResolvedValue(undefined); });
afterEach(end);

/** The number of seconds that stands on the page, and what its line says to a screen reader. */
const seconds = () => screen.queryByText(/^[\d:]+$/)?.props.children as string | undefined;
const spoken = () => screen.getByTestId('line-numbers').props.accessibilityLabel as string;
const timer = () => screen.getByTestId('line-numbers').props.accessibilityRole as string;
/** The button fills only when the time is up. */
const look = () => (screen.queryByTestId('line-edge') ? ((StyleSheet.flatten(screen.getByTestId('line-fill').props.style) as { opacity: unknown }).opacity === 0 ? 'outline' : 'fill') : 'full');
const sets = async () => (await onThisPhone())[0].sets.map((s) => [s.reps, s.completed]);
const NOTHING = [[40, false], [40, false], [40, false]];

describe('the phone counts', () => {
  it('40 seconds down to 0, second by second; three short buzzes, and nothing is marked before a tap', async () => {
    await open([PLANK]);
    expect([button(), seconds(), look(), spoken(), !!screen.queryByTestId('line-mark')]).toEqual(['Start', '40', 'full', '40 seconds. Change', true]);
    await tap('line-button');
    expect([button(), seconds(), look(), spoken(), timer(), !!screen.queryByTestId('line-mark')]).toEqual(['Done', '40', 'outline', '40 seconds', 'timer', false]);
    for (let left = 39; left > 0; left -= 1) {
      await wait(1_000);
      expect([seconds(), look()]).toEqual([String(left), 'outline']);
    }
    expect(buzz).not.toHaveBeenCalled();
    await wait(1_000);
    expect([button(), seconds(), look(), spoken()]).toEqual(['Done', '0', 'fill', '0 seconds']);
    expect(buzz).toHaveBeenCalledTimes(1);
    await wait(250);
    expect(buzz).toHaveBeenCalledTimes(2);
    await wait(120_000);
    expect([page(), seconds(), await sets()]).toEqual(['now', '0', NOTHING]);
    expect(buzz).toHaveBeenCalledTimes(3);
    await tap('line-button');
    expect([page(), await sets()]).toEqual(['rest', [[40, true], [40, false], [40, false]]]);
    await wait(60_000);
    expect([page(), button(), seconds(), look()]).toEqual(['now', 'Start', '40', 'full']);
  });

  it('stopped early: the seconds held are saved, and the next set asks for the coach\'s again', async () => {
    await open([PLANK]);
    await tap('line-button');
    await wait(24_000);
    await tap('line-button'); // a second later
    expect([page(), await sets()]).toEqual(['rest', [[25, true], [40, false], [40, false]]]);
    expect(buzz).not.toHaveBeenCalled();
    await wait(60_000);
    expect([button(), seconds()]).toEqual(['Start', '40']);
  });

  it('away from the app it goes on by the phone\'s clock, and no alert is set for it', async () => {
    await open([PLANK]);
    await tap('line-button');
    await wait(5_000);
    await move('background');
    away(20_000);
    await move('active');
    expect([seconds(), look()]).toEqual(['15', 'outline']);
    await wait(1_000);
    expect(seconds()).toBe('14');
    await move('background');
    away(90_000);
    await move('active');
    expect([seconds(), look(), page()]).toEqual(['0', 'fill', 'now']);
    expect(buzz).toHaveBeenCalledTimes(1);
    await wait(1_000);
    expect(buzz).toHaveBeenCalledTimes(3);
    expect(writes.alerts).not.toHaveBeenCalled();
    expect(await sets()).toEqual(NOTHING);
    await tap('line-button');
    expect((await sets())[0]).toEqual([40, true]);
  });

  it('two fast taps are one: on "Start" it runs on, on "Done" one set is marked', async () => {
    await open([{ ...PLANK, rest: 0 }]);
    await tap('line-button');
    await tap('line-button', 0);
    expect([button(), look(), seconds()]).toEqual(['Done', 'outline', '40']);
    await wait(40_000);
    await tap('line-button', 0);
    await tap('line-button', 0);
    expect([!!screen.getByText('Set 2 of 3'), button(), await sets()]).toEqual([true, 'Start', [[40, true], [40, false], [40, false]]]);
  });

  it('the phone stays awake for it, with a lock of its own, from "Start" to the last second', async () => {
    const on = () => (activateKeepAwakeAsync as jest.Mock).mock.calls.filter(([tag]) => tag !== 'live-workout').length;
    const off = () => (deactivateKeepAwake as jest.Mock).mock.calls.filter(([tag]) => tag !== 'live-workout').length;
    await open([{ ...PLANK, reps: 900 }]);
    expect([on(), off()]).toEqual([0, 0]);
    await tap('line-button');
    await wait(800_000); // longer than the ten quiet minutes the workout itself keeps the screen on
    expect([on(), off()]).toEqual([1, 0]);
    await wait(100_000);
    expect([on(), off(), seconds()]).toEqual([1, 1, '0:00']);
  });

  it('what stands behind the dots does not stop it', async () => {
    await open([PLANK]);
    await tap('line-button');
    await wait(5_000);
    await tap('line-dots'); // a second later
    expect(screen.queryByTestId('line-now')).toBeNull();
    await wait(10_000);
    await act(async () => { mockClose(); });
    expect([page(), button(), look(), seconds()]).toEqual(['now', 'Done', 'outline', '24']);
  });
});

describe('the numbers of a hold', () => {
  it('typed before "Start", they are the ones that count; "Start" closes the keyboard', async () => {
    await open([PLANK]);
    await tap('line-reps');
    await typeIn('reps', '20');
    expect(button()).toBe('Start');
    await tap('line-button');
    expect([!!screen.queryByTestId('line-reps-field'), seconds(), look()]).toEqual([false, '20', 'outline']);
    await wait(20_000);
    expect([seconds(), look()]).toEqual(['0', 'fill']);
    await tap('line-button');
    expect((await sets())[0]).toEqual([20, true]);
  });

  it('cannot be changed while it runs: no tap on the figure, none on last time', async () => {
    world.history = lastTime('Side Plank', 0, 30, 'seconds');
    await open([PLANK]);
    expect(screen.getByTestId('line-last')).toBeTruthy();
    await tap('line-button');
    expect([!!screen.queryByTestId('line-reps'), !!screen.queryByTestId('line-last'), !!screen.getByText('Last time 30\u00a0sec')]).toEqual([false, false, true]);
    await fireEvent.press(screen.getByTestId('line-numbers'));
    await fireEvent.press(screen.getByText('Last time 30\u00a0sec'));
    expect([!!screen.queryByTestId('line-reps-field'), await sets()]).toEqual([false, NOTHING]);
  });

  it('a set without seconds counts last time\'s, and stopped early it keeps the ones held', async () => {
    world.history = lastTime('Side Plank', 0, 30, 'seconds');
    await open([{ ...PLANK, reps: 0 }]);
    expect([button(), seconds()]).toEqual(['Start', '30']);
    await tap('line-button');
    await wait(9_000);
    await tap('line-button');
    expect((await sets())[0]).toEqual([10, true]);
  });

  it('nobody wrote any: there is nothing to count, and "Done" marks it', async () => {
    await open([{ ...PLANK, reps: 0 }]);
    expect(button()).toBe('Done');
    await tap('line-button');
    expect(page()).toBe('rest');
  });

  it('with a weight: the pounds stay, the seconds count', async () => {
    await open([{ ...PLANK, weight: 20 }]);
    await tap('line-button');
    await wait(10_000);
    expect([!!screen.getByText('20'), !!screen.getByText('30'), spoken()]).toEqual([true, true, '20 pounds, 30 seconds']);
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 20, reps: 11, completed: true });
  });

  it('a hold that is done is opened again: "Done", its seconds can be typed, and no clock starts', async () => {
    await open([PLANK]);
    await tap('line-button');
    await wait(9_000);
    await tap('line-button');
    await tap('line-change');
    expect([button(), look(), seconds()]).toEqual(['Done', 'full', '10']);
    await tap('line-reps');
    await typeIn('reps', '35');
    await tap('line-button');
    expect([page(), (await sets())[0]]).toEqual(['rest', [35, true]]);
  });

  it('stopped in the first second it is one second, never none', async () => {
    await open([PLANK]);
    await tap('line-button');
    await tap('line-button', 600);
    expect((await sets())[0]).toEqual([1, true]);
  });

  it('without a clip the large figure counts, in the size it began with, and stands where a 0 does', async () => {
    world.clip = null;
    await open([{ ...PLANK, reps: 12 }]);
    const size = () => (StyleSheet.flatten(screen.getByText(/^\d+$/).props.style) as { fontSize: number; marginLeft: number });
    const { fontSize, marginLeft } = size();
    expect(marginLeft).toBeCloseTo(-0.083 * fontSize, 1);
    await tap('line-button');
    for (const left of ['12', '7', '2']) {
      expect([seconds(), size().fontSize, spoken(), !!screen.queryByTestId('line-mark')]).toEqual([left, fontSize, `${left} seconds`, false]);
      expect(size().marginLeft).toBeCloseTo(-0.04 * fontSize, 1);
      await wait(5_000);
    }
  });
});

describe('a time that is not whole minutes', () => {
  it.each([['beside its clip', 'clip'], ['as the large figure', null]])('%s: "1:30 min" before it counts, the same form as while it counts; a list still says "1 min 30 sec"', async (_where, clip) => {
    if (!clip) world.clip = null;
    await open([{ ...PLANK, reps: 90 }]);
    const large = () => [seconds(), !!screen.queryByText(/^\s?min$/), !!screen.queryByText(/sec/)];
    expect([large(), !!screen.getByLabelText('1 minute 30 seconds. Change')]).toEqual([['1:30', true, false], true]);
    await tap('line-button');
    await wait(1_000);
    expect([large(), spoken()]).toEqual([['1:29', true, false], '1 minute 29 seconds']);
    await tap('line-button'); // a second later
    expect([page(), (await sets())[0]]).toEqual(['rest', [2, true]]);
  });
  it('whole minutes stay "20 min" until it counts', async () => {
    await open([{ ...PLANK, reps: 1200 }]);
    expect([seconds(), spoken()]).toEqual(['20', '20 minutes. Change']);
  });
});

describe('in a superset', () => {
  it('the hold is started when it is lit, and the rest comes after the round', async () => {
    await open([{ ...SQUAT, sets: 3, rest: 60, superset: 'g' }, { ...PLANK, superset: 'g' }]);
    expect([page(), button(), !!screen.getByText('Then Side Plank, 40\u00a0sec')]).toEqual(['pair', 'Done', true]);
    await tap('line-button');
    expect([page(), button()]).toEqual(['pair', 'Start']);
    await tap('line-button');
    await wait(40_000);
    expect([button(), look(), seconds()]).toEqual(['Done', 'fill', '0']);
    await tap('line-button');
    expect(page()).toBe('rest');
    await wait(60_000);
    expect([page(), button(), look()]).toEqual(['pair', 'Done', 'full']);
  });

  it('lit first it keeps what comes next under it while it counts', async () => {
    await open([{ ...PLANK, superset: 'g' }, { ...SQUAT, sets: 3, rest: 60, superset: 'g' }]);
    await tap('line-button');
    await wait(10_000);
    expect([seconds(), !!screen.getByText('Then Goblet Squat, 35\u00a0lb, 10\u00a0times'), !!screen.queryByTestId('line-tie')]).toEqual(['30', true, true]);
    await tap('line-button');
    expect([page(), !!screen.getByText('Goblet Squat'), button(), look()]).toEqual(['pair', true, 'Done', 'full']);
  });
});
