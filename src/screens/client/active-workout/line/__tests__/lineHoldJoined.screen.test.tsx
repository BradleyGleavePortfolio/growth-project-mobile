/**
 * LINE-ON-M: a hold with what stands behind the dots and with "Not done", on the real workout screen (from the reviews of
 * LINE-PAIR-M: LS C2 and C3, LO C4).
 */
import * as library from '@testing-library/react-native';
import { screen } from '@testing-library/react-native';
import { SQUAT, answer, begin, button, end, onThisPhone, open, page, reopen, tap, typeIn, wait, type LineRow } from '../../../../../testSupport/lineWorkout';
import { HapticService } from '../../../../../ui/haptics/haptics.service';

const PLANK: LineRow = { id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 40, sets: 3, rest: 60 };
const LEG = { ...SQUAT, sets: 2, rest: 60 };
let buzz: jest.SpyInstance;
beforeEach(() => { begin(library); buzz = jest.spyOn(HapticService, 'heavyImpact').mockResolvedValue(undefined); });
afterEach(end);

const seconds = () => screen.queryByText(/^\d+$/)?.props.children as string | undefined;
const sets = async (at = 0) => (await onThisPhone())[at].sets.map((s) => [s.reps, s.completed]);
/** Behind the dots, the list, and one exercise of it. */
const goTo = async (exercise: number) => { await tap('line-dots'); await tap('line-all'); await tap(`line-entry-${exercise}`); };
/** "Start", and "Done" after ten seconds. */
const tenOfIt = async () => { await tap('line-button'); await wait(9_000); await tap('line-button'); };

describe('"Not done" after a hold that was stopped early', () => {
  it('the coach\'s seconds are asked for again, and counted', async () => {
    await open([PLANK]);
    await tenOfIt();
    expect((await sets())[0]).toEqual([10, true]);
    await tap('line-change');
    await tap('line-not-done');
    expect([button(), seconds(), (await sets())[0]]).toEqual(['Start', '40', [40, false]]);
    await tap('line-button');
    await wait(30_000);
    expect([button(), seconds()]).toEqual(['Done', '10']);
    await wait(10_000);
    await tap('line-button');
    expect((await sets())[0]).toEqual([40, true]);
  });

  it('seconds the client typed before "Start" are the ones that come back', async () => {
    await open([PLANK]);
    await tap('line-reps');
    await typeIn('reps', '20');
    await tenOfIt();
    await tap('line-change');
    await tap('line-not-done');
    expect([button(), seconds()]).toEqual(['Start', '20']);
  });

  it('also when the app was closed in between', async () => {
    const rows = [{ ...PLANK, sets: 1 }, LEG];
    await open(rows);
    await tenOfIt();
    await reopen(rows);
    await goTo(0);
    await tap('line-set-0-0');
    await tap('line-not-done');
    expect([button(), seconds()]).toEqual(['Start', '40']);
  });
});

describe('what ends a hold', () => {
  it('another set in front: back at the hold it is "Start" with all its seconds, and nothing buzzes for the one that was left', async () => {
    await open([PLANK, LEG]);
    await tap('line-button');
    await wait(5_000);
    await goTo(1);
    expect(screen.getByText('Goblet Squat')).toBeTruthy();
    await goTo(0);
    expect([button(), seconds()]).toEqual(['Start', '40']);
    await wait(60_000);
    expect([button(), seconds(), buzz.mock.calls.length, (await sets())[0]]).toEqual(['Start', '40', 0, [40, false]]);
  });

  it('the last page: back from it, the same', async () => {
    await open([LEG, PLANK]);
    await tap('line-button');
    await wait(60_000); // its rest
    await goTo(1);
    buzz.mockClear();
    await tap('line-button');
    await wait(5_000);
    await tap('line-dots');
    await tap('line-finish');
    expect(page()).toBe('done');
    await tap('line-cross');
    await answer('Keep training');
    await goTo(1);
    expect([button(), seconds()]).toEqual(['Start', '40']);
    await wait(60_000);
    expect([button(), seconds(), buzz.mock.calls.length, (await sets(1))[0]]).toEqual(['Start', '40', 0, [40, false]]);
  });
});

it('a hold that is started over a rest ends the rest: one end is told, its own', async () => {
  await open([LEG, PLANK]);
  await tap('line-button');
  expect(page()).toBe('rest');
  await wait(20_000);
  await goTo(1);
  await tap('line-button');
  await wait(39_500); // the rest would have been over after 36
  expect([seconds(), buzz.mock.calls.length]).toEqual(['1', 0]);
  await wait(1_000);
  await wait(30_000);
  expect([page(), button(), seconds(), buzz.mock.calls.length]).toEqual(['now', 'Done', '0', 3]);
  await tap('line-button');
  expect(page()).toBe('rest');
  expect(screen.getByText('1:00')).toBeTruthy(); // its own rest, from the start
});
