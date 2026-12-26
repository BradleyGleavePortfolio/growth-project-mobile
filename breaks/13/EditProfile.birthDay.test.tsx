/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
 * PROFILE-DATE-M: the saved day of birth on Edit profile, in every form the server or an older copy can hold, in five
 * time zones; and a box that Save refuses comes into sight. The server keeps UserProfile.date_of_birth as a point in
 * time (growth-project-backend prisma/schema.prisma) and answers it as "1990-01-01T00:00:00.000Z" (src/auth/auth.service.ts).
 */
jest.mock('../../src/screens/client/EditProfileScreen', () => jest.requireActual('./EditProfileScreen'));
import React from 'react';
import { ScrollView, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockBack = jest.fn(), mockUpdate = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: mockBack }) }));
jest.mock('../../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../src/services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../src/services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../src/services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../src/lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../src/ui/haptics/haptics.service', () => ({ HapticService: { warning: jest.fn(), success: jest.fn(), error: jest.fn(), light: jest.fn(), medium: jest.fn() } }));

import EditProfileScreen from '../../src/screens/client/EditProfileScreen';
import { clearUserCache, readUserCacheSync, setUserCache } from '../../src/lib/userCache';
import { confirmsMinClientAge } from '../../src/lib/ageGate';
import { getProfileCompletion } from '../../src/lib/profileCompletion';
import { calcBMR, calcMacros, calcTDEE, calculateAge } from '../../src/utils/nutrition';
import { SIGNED_UP } from '../../src/lib/__fixtures__/savedProfileRows';
import { buildProfileRows } from '../../src/screens/client/profileDisplay';
import type { CurrentUser } from '../../src/hooks/useCurrentUser';

const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
const ZONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'Europe/Berlin', 'Pacific/Auckland'];
const DAY = 'Date of birth', WEIGHT = 'Current weight in pounds', FEET = 'Height, feet';
const REASON = 'Enter a real date as month, day, year, for example 04/15/1992.', AGE = 'Enter a date of birth for an age between 16 and 110.';
/** A day as the box shows it. */
const inBox = (day: string) => day.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$2/$3/$1');
type Row = CurrentUser['profile'];

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function open(over: object) {
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: { ...SIGNED_UP, ...over } as Row });
  await render(<EditProfileScreen />);
  await settle();
}
const box = (label: string) => screen.getByLabelText(label).props.value;
const types = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
/** The clock stands still at this moment; timers go on. */
const at = (now: string) => jest.useFakeTimers({ now: new Date(now), doNotFake: ['setTimeout', 'setImmediate', 'clearTimeout', 'clearImmediate', 'setInterval', 'clearInterval', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });

beforeEach(async () => {
  jest.clearAllMocks();
  mockUpdate.mockResolvedValue({});
  await clearUserCache();
  await AsyncStorage.clear();
});
afterEach(() => { jest.useRealTimers(); setZone('UTC'); });

describe('the day stays the day', () => {
  it.each(ZONES)('%s: in the box, on Profile, in what is sent and in what the phone keeps', async (zone) => {
    setZone(zone);
    expect(new Date('1990-01-01T00:00:00.000Z').getDate()).toBe(zone.startsWith('Pacific/H') || zone.startsWith('America') ? 31 : 1); // the zone is on
    const sent = '1990-01-01T00:00:00.000Z';
    await open({ date_of_birth: sent, dob: sent });
    expect(box(DAY)).toBe('01/01/1990');
    await types(WEIGHT, '171'); await save();
    expect(mockUpdate.mock.calls.map(([body]) => [body.dob, body.current_weight])).toEqual([['1990-01-01', 171]]);
    expect(mockBack).toHaveBeenCalledTimes(1);
    const kept = readUserCacheSync()?.profile;
    expect([kept?.dob, kept?.date_of_birth]).toEqual(['1990-01-01', '1990-01-01']);
    expect(buildProfileRows(null, kept).find((r) => r.label === DAY)?.value).toBe('January 1, 1990');
  });

  const T = 'T00:00:00.000Z';
  it.each([
    ['with a time, under both names', { dob: `1990-01-01${T}`, date_of_birth: `1990-01-01${T}` }, '1990-01-01'],
    ['with a time, as sign-in saves the row', { date_of_birth: `1990-01-01${T}` }, '1990-01-01'],
    ['without a time', { dob: '1990-01-01', date_of_birth: '1990-01-01' }, '1990-01-01'],
    ['with another zone', { dob: '1990-01-01T00:00:00+13:00' }, '1990-01-01'],
    ['with a space before the time', { dob: '1990-01-01 00:00:00-08' }, '1990-01-01'],
    ['the older name empty, the date under the server name', { dob: '', date_of_birth: `1990-01-01${T}` }, '1990-01-01'],
    ['the older name nonsense, the date under the server name', { dob: 'soon', date_of_birth: `1990-01-01${T}` }, '1990-01-01'],
    ['empty', { dob: '', date_of_birth: '' }, ''],
    ['null', { dob: null, date_of_birth: null }, ''],
    ['nonsense', { dob: 'Invalid Date', date_of_birth: 'soon' }, ''],
    ['no text', { dob: 631152000000, date_of_birth: {} }, ''],
  ])('saved %s: the box shows the day or nothing, and a weight typed is saved', async (_name, saved, shown) => {
    await open(saved);
    expect(box(DAY)).toBe(inBox(shown));
    await types(WEIGHT, '171'); await save();
    expect(mockUpdate.mock.calls.map(([body]) => [body.dob ?? '', body.current_weight])).toEqual([[shown, 171]]);
    // Without a day the question is open: Profile says Not set and Home asks for it.
    const profile = { ...SIGNED_UP, ...saved } as unknown as NonNullable<Row>;
    expect(getProfileCompletion({ profile }).missing.includes('dob')).toBe(shown === '');
    expect(buildProfileRows(null, profile).find((r) => r.label === DAY)?.value).toBe(shown ? 'January 1, 1990' : 'Not set');
  });
});

describe('a birthday', () => {
  const BIRTHDAY = '2027-03-01';
  const born = (years: number) => `${2027 - years}-03-01`;
  const NIGHTS = [['the evening before', '2027-02-28T19:00:00', -1], ['the birthday, just after midnight', `${BIRTHDAY}T00:30:00`, 0], ['the birthday, late', `${BIRTHDAY}T23:30:00`, 0]] as const;
  it.each(ZONES.flatMap((zone) => NIGHTS.map(([name, clock, less]) => [zone, name, clock, less] as const)))('%s, %s: the age behind the daily targets goes by the day on that phone', async (zone, _name, clock, less) => {
    setZone(zone);
    at(clock); // the phone's own clock
    for (const dob of [born(30), `${born(30)}T00:00:00.000Z`]) expect(calculateAge(dob)).toBe(30 + less);
    await open({ date_of_birth: `${born(30)}T00:00:00.000Z` });
    await types(WEIGHT, '171'); await save();
    const right = calcMacros(171, calcTDEE(calcBMR(171, 178, 30 + less, 'female'), 'moderate'), 'lose_moderate').calories;
    expect(mockUpdate.mock.calls[0][0]).toMatchObject({ dob: born(30), calorie_target: right });
  });
  it('the 16 of the age gate: to the day in UTC, as the server counts, with and without a time in the text', () => {
    for (const zone of ZONES) {
      setZone(zone);
      for (const dob of [born(16), `${born(16)}T00:00:00.000Z`]) {
        expect([zone, dob, confirmsMinClientAge(dob, new Date('2027-02-28T23:59:59Z')), confirmsMinClientAge(dob, new Date(`${BIRTHDAY}T00:00:00Z`))]).toEqual([zone, dob, false, true]);
      }
    }
  });
  // SMALL-TRUTHS-M, 3: with a younger date saved the server refuses nearly every page (growth-project-backend
  // src/auth/auth.guard.ts:159-177). The upper end is main's, counted in years of 365.25 days.
  it.each([[13, false], [15, false], [16, true], [17, true], [18, true], [110, true], [111, false]])('%i today, at 11:00 UTC: taken is %s', async (years, taken) => {
    at(`${BIRTHDAY}T11:00:00Z`);
    await open({ date_of_birth: `${born(years)}T00:00:00.000Z` });
    expect(box(DAY)).toBe(inBox(born(years)));
    await types(WEIGHT, '171'); await save();
    expect([mockUpdate.mock.calls.length, screen.queryAllByText(AGE).length]).toEqual(taken ? [1, 0] : [0, 1]);
  });
  it('typed: the day of the 16th birthday is taken, one day younger is not, and nothing is sent for that', async () => {
    at(`${BIRTHDAY}T11:00:00Z`);
    await open({});
    await types(DAY, '03/02/2011'); await save();
    expect([mockUpdate.mock.calls.length, screen.queryAllByText(AGE).length]).toEqual([0, 1]);
    await types(DAY, inBox(born(16))); await save();
    expect(mockUpdate.mock.calls.map(([body]) => body.dob)).toEqual(['2011-03-01']);
  });
});

describe('a box Save refuses comes into sight', () => {
  // Where each field begins on the page; the page stops 12 points over it.
  const PLACES: Record<string, number> = { 'edit-dob': 312, 'edit-currentWeight': 442, 'edit-height': 552, 'edit-targetWeight': 692 };
  const comesTo = jest.mocked(ScrollView.prototype.scrollTo);
  const laidOut = async () => {
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function (this: { props: { testID?: string } }, ...[, answer]: Parameters<View['measureLayout']>) {
      const y = PLACES[String(this.props.testID)];
      if (y) answer(24, y, 342, 90);
    } as never);
    comesTo.mockClear();
  };
  afterEach(() => { jest.mocked(View.prototype.measureLayout).mockRestore(); });
  it.each([
    [DAY, '13/40/1990', REASON, 300],
    [DAY, '02/30/1990', REASON, 300], // no such day: it would be kept as March 2
    [DAY, '01/01/1890', AGE, 300],
    [WEIGHT, '40', 'Enter a current weight between 60 and 700 lbs.', 430],
    [FEET, '2', 'Enter a height between 3 ft 0 in and 8 ft 2 in.', 540],
    ['Target weight in pounds', '40', 'Enter a weight between 50 and 700 lbs.', 680],
  ])('%s, %s: nothing is sent, the page comes to the box, and the reason stands under it', async (label, value, reason, y) => {
    await open({});
    await laidOut();
    await types(label, value); await save();
    expect(comesTo.mock.calls).toEqual([[{ y, animated: false }]]);
    expect([mockUpdate.mock.calls.length, screen.queryAllByText(reason).length, box(label)]).toEqual([0, 1, value]);
  });
  it('several are wrong: the page comes to them from the top, one by one, and a reason goes as soon as its own box is typed in', async () => {
    await open({});
    await laidOut();
    const boxes = [DAY, WEIGHT, FEET, 'Target weight in pounds'], wrong = ['13/40/1990', '40', '2', '40'];
    for (const [i, label] of boxes.entries()) await types(label, wrong[i]);
    for (const [i, y] of [300, 430, 540, 680].entries()) {
      await save();
      expect([(comesTo.mock.calls.at(-1)?.[0] as { y: number }).y, screen.queryAllByText(/^Enter a/).length]).toEqual([y, 1]);
      if (i < 3) await types(boxes[i + 1], i === 1 ? '1' : '41'); // another box typed in: this reason stays
      expect(screen.queryAllByText(/^Enter a/)).toHaveLength(1);
      await types(boxes[i], ['01/01/1990', '171', '5', '165'][i]);
      expect(screen.queryAllByText(/^Enter a/)).toHaveLength(0);
    }
    await save();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });
  it('mended, and another box is wrong: only that one has a reason; all right, it is saved', async () => {
    await open({});
    await laidOut();
    await types(DAY, '13/40/1990'); await types(FEET, '2'); await save();
    await types(DAY, '01/01/1990'); await save();
    expect(comesTo.mock.calls.map(([to]) => (to as { y: number }).y)).toEqual([300, 540]);
    expect(screen.queryAllByText(/^Enter a/).map((t) => t.props.children)).toEqual(['Enter a height between 3 ft 0 in and 8 ft 2 in.']);
    await types(FEET, '6'); await save();
    expect(screen.queryAllByText(/^Enter a/)).toEqual([]);
    expect(mockUpdate.mock.calls.map(([body]) => [body.dob, body.height_cm])).toEqual([['1990-01-01', 208.3]]);
  });
});
