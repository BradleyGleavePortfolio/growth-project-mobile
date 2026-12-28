import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
/**
 * PROFILE-TRUE-M: Edit profile shows what a client answered to "Anything you can't or won't eat?" at sign-up, and a
 * save changes only what the client touched. The real page, the real hook and the real copy of the user on the phone;
 * the server is a stand-in that keeps the list as PUT /profile does.
 */
import React from 'react';
import { Alert, Keyboard } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: mockBack }) }));
const mockMe = jest.fn(), mockUpdate = jest.fn();
jest.mock('../../../services/api', () => ({ authApi: { me: () => mockMe() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { warning: jest.fn(), success: jest.fn(), error: jest.fn(), light: jest.fn(), medium: jest.fn() } }));

import EditProfileScreen from '../EditProfileScreen';
import { SCREENS } from '../../../lib/consultation/definitions';
import { clearUserCache, readUserCache, setUserCache } from '../../../lib/userCache';
import { allergensFromRestrictions as hidden } from '../../../lib/__fixtures__/serverAllergens';
import { HOME_SETUP, NO_EQUIPMENT, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { buildProfileRows, type ProfileValues } from '../profileDisplay';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { authEvents } from '../../../utils/authEvents';

/** The sign-up answer, and the one choice the page shows as picked for it. */
const SHOWN: Record<string, string> = {
  nothing: 'None', dairy: 'Dairy Allergy', gluten: 'Gluten-Free', nuts: 'Nut Allergy', shellfish: 'Shellfish Allergy',
  eggs: 'Egg Allergy', soy: 'Soy', sesame: 'Sesame', fish: 'Fish', pork: 'No Pork',
  halal: 'Halal only', kosher: 'Kosher only', other: 'Something else',
};
const CHOICES = ['None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame',
  'Fish', 'Gluten-Free', 'Vegetarian', 'Vegan', 'Pescatarian', 'No Pork', 'No Beef', 'No Fish', 'No Spicy'];

let onServer: string[] = [];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const row = (list: unknown) => ({ ...SIGNED_UP, dietary_restrictions: list });
/** Opens the page with this list on the server, and on the phone unless another copy is given. */
async function open(list: string[], onPhone: object = row(list)) {
  onServer = list;
  await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: onPhone as CurrentUser['profile'] });
  await render(<EditProfileScreen />);
  await settle();
}
const chip = (name: string) => screen.queryAllByLabelText(name)[0]; // the allergy choices stand before the diet ones
const picked = (extra: string[] = []) => [...CHOICES, 'Halal only', 'Kosher only', 'Something else', ...extra]
  .filter((name) => chip(name)?.props.accessibilityState?.selected);
const press = (name: string) => fireEvent.press(chip(name));
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const sent = () => mockUpdate.mock.calls.map(([body]) => (body as Record<string, unknown>).diet_restrictions);

let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  mockMe.mockImplementation(async () => ({ data: { id: 'client-1', profile: row(onServer) } }));
  mockUpdate.mockImplementation(async (body: { diet_restrictions?: string[] }) => { onServer = body.diet_restrictions ?? onServer; return {}; });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

describe('shown', () => {
  it.each((SCREENS.find((s) => s.id === 'N2')?.options ?? []).map((o) => o.value))('"%s" at sign-up is shown as picked, and nothing else', async (value) => {
    await open(value === 'nothing' ? [] : [value]);
    expect(picked()).toEqual([SHOWN[value]]);
  });
  it.each([
    ['nut_free', 'Nut Allergy'], ['gluten_free', 'Gluten-Free'], ['NUTS', 'Nut Allergy'], ['egg-allergy', 'Egg Allergy'],
    ['peanuts', 'Peanut Allergy'], ['no_fish', 'No Fish'],
  ])('the older or other spelling "%s" is shown as %s', async (word, name) => {
    await open([word]);
    expect(picked()).toEqual([name]);
  });
  it('a word this page does not know is shown as saved, and None beside another answer is not', async () => {
    await open(['None', 'kiwi', 'nuts']);
    expect(picked(['Kiwi'])).toEqual(['Nut Allergy', 'Kiwi']);
  });
  it('a client who said nothing special sees no choice that is not on the page', async () => {
    await open(['nuts']);
    for (const name of ['Halal only', 'Kosher only', 'Something else']) expect(chip(name)).toBeUndefined();
  });
});

describe('saved', () => {
  it.each([[['nuts']], [['halal', 'other']], [['Nut Allergy', 'nuts', 'kiwi']], [[]], [['None']]])('%j opened and saved without a touch: the request does not hold the list', async (list) => {
    await open(list);
    await save();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0]).not.toHaveProperty('diet_restrictions');
    expect(onServer).toEqual(list);
  });
  it('unpicked, every form of the answer goes, and the rest stays word for word', async () => {
    await open(['nuts', 'halal', 'nut_free', 'EGGS', 'Nut Allergy']);
    await press('Nut Allergy');
    await save();
    expect(onServer).toEqual(['halal', 'EGGS']);
    expect(hidden(onServer)).toEqual(['eggs']);
  });
  it('one picked keeps the others word for word, and None takes out all', async () => {
    await open(['nuts', 'halal']);
    await press('Soy');
    expect(picked()).toEqual(['Nut Allergy', 'Soy', 'Halal only']);
    await save();
    expect(onServer).toEqual(['nuts', 'halal', 'Soy']);
    await press('None');
    expect(picked()).toEqual(['None']);
    await save();
    expect(onServer).toEqual(['None']);
  });
  it('Halal only and Something else can be taken out, and picked again as they were saved', async () => {
    await open(['halal', 'other']);
    await press('Halal only');
    await press('Something else');
    expect(picked()).toEqual([]);
    await press('Something else');
    await save();
    expect(onServer).toEqual(['other']);
  });
  it('picked and unpicked quickly, the list is the one that was saved', async () => {
    await open(['nuts', 'halal']);
    for (const name of ['Nut Allergy', 'Soy', 'Nut Allergy', 'Soy', 'Nut Allergy', 'Nut Allergy']) await press(name);
    await save();
    expect([...onServer].sort()).toEqual(['halal', 'nuts']);
  });
  it('two taps on Save, the list still being read: one request goes out', async () => {
    await open(['nuts']);
    let answer: () => void = () => undefined;
    mockMe.mockReturnValue(new Promise((resolve) => { answer = () => resolve({ data: { id: 'client-1', profile: row(['nuts']) } }); }));
    await press('Soy');
    await fireEvent.press(screen.getByLabelText('Save profile'));
    expect(screen.getByLabelText('Saving profile')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Save profile'));
    expect(sent()).toEqual([]);
    await act(async () => answer());
    await settle();
    expect(mockMe).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([['nuts', 'Soy']]);
  });
});

describe('safe', () => {
  it('an allergy saved on another phone since stays when one is picked here', async () => {
    await open(['nuts', 'dairy'], row(['dairy']));
    await press('Soy');
    await save();
    expect(onServer).toEqual(['nuts', 'dairy', 'Soy']);
    expect(hidden(onServer)).toEqual(['peanuts', 'tree_nuts', 'dairy', 'soy']);
    expect((await readUserCache())?.profile?.diet_restrictions).toEqual(['nuts', 'dairy', 'Soy']); // this phone keeps the whole list too
  });
  it('the read answers for another account: its list is never taken over', async () => {
    await open(['nuts']);
    mockMe.mockResolvedValue({ data: { id: 'client-2', profile: row(['fish', 'halal']) } });
    await press('Soy');
    await save();
    expect(onServer).toEqual(['nuts', 'Soy']);
  });
  it('answered here since the end of sign-up, and no answer to the read: the copy on this phone stands in', async () => {
    await open(['nuts', 'Soy'], { ...row(null), diet_restrictions: ['nuts', 'Soy'] });
    mockMe.mockRejectedValue(new Error('no answer'));
    await press('Vegan');
    await save();
    expect(onServer).toEqual(['nuts', 'Soy', 'Vegan']);
    expect(alert).not.toHaveBeenCalled();
  });
  it('the read before the save fails: the copy on this phone stands in, as before', async () => {
    await open(['nuts']);
    mockMe.mockRejectedValue(new Error('no answer'));
    await press('Soy');
    await save();
    expect(sent()).toEqual([['nuts', 'Soy']]);
  });
  it('the read before the save takes too long: after 4 seconds the copy on this phone stands in', async () => {
    await open(['nuts']);
    mockMe.mockReturnValue(new Promise(() => undefined));
    await press('Soy');
    jest.useFakeTimers();
    try {
      await fireEvent.press(screen.getByLabelText('Save profile'));
      await act(async () => { await jest.advanceTimersByTimeAsync(3900); });
      expect(sent()).toEqual([]);
      await act(async () => { await jest.advanceTimersByTimeAsync(200); });
      expect(sent()).toEqual([['nuts', 'Soy']]);
    } finally { jest.useRealTimers(); }
  });
  it('sign-up answers not on this phone yet and no answer to the read: nothing is sent, and the page says so', async () => {
    await open(['nuts'], { ...row(null) });
    expect(picked()).toEqual([]);
    mockMe.mockRejectedValue(new Error('no answer'));
    await press('Soy');
    await save();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith("Couldn't save", 'The service could not be reached. Check your connection and try again.');
    expect(mockBack).not.toHaveBeenCalled();
    mockMe.mockImplementation(async () => ({ data: { id: 'client-1', profile: row(onServer) } }));
    await save();
    expect(onServer).toEqual(['nuts', 'Soy']);
  });
  it('a failed save says so and changes no answer on the phone, which only keeps in mind what the server may hold', async () => {
    await open(['nuts']);
    const before = await readUserCache();
    mockUpdate.mockRejectedValue({ code: 'ERR_NETWORK' });
    await press('Nut Allergy');
    await save();
    expect(alert).toHaveBeenCalledWith("Couldn't save", 'The service could not be reached. Check your connection and try again.');
    expect(await readUserCache()).toEqual({ ...before, profile: { ...before?.profile, food_unsure: ['nuts'] } });
    expect(onServer).toEqual(['nuts']);
  });
  it('another person signs in while the page is open: that person\'s own values, and no pick of the first one', async () => {
    await open(['nuts', 'halal']);
    await press('Soy');
    await fireEvent.changeText(screen.getByLabelText('Current weight in pounds'), '143');
    await act(async () => {
      await setUserCache({ id: 'client-2', email: 'next@example.test', profile: { ...row(['fish']), current_weight_lbs: 190 } } as unknown as CurrentUser);
      authEvents.emit('login');
    });
    await settle();
    expect(picked()).toEqual(['Fish']);
    expect(chip('Halal only')).toBeUndefined();
    expect(screen.getByLabelText('Current weight in pounds').props.value).toBe('190');
  });
  it('signed out while the list is read: nothing is sent for the next person', async () => {
    await open(['nuts']);
    let answer: (v: unknown) => void = () => undefined;
    mockMe.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await press('Soy');
    await fireEvent.press(screen.getByLabelText('Save profile'));
    const next = { id: 'client-2', email: 'next@example.test', profile: row(['fish']) } as unknown as CurrentUser;
    await act(async () => { await setUserCache(next); });
    await act(async () => answer({ data: { id: 'client-1', profile: row(['nuts']) } }));
    await settle();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(await readUserCache()).toEqual(next);
  });
});

describe('while Save works the page takes no taps', () => {
  const FIELDS = ['Date of birth', 'Current weight in pounds', 'Height in centimeters', 'Target weight in pounds'];
  /** Every choice of the page: all its buttons but Back and Save. */
  const choices = () => screen.getAllByRole('button').filter((b) => !['Back', 'Save profile'].includes(b.props.accessibilityLabel));
  const off = () => choices().filter((b) => b.props.accessibilityState?.disabled === true).length;
  function later() { let end: (error?: unknown) => void = () => undefined; const p = new Promise((yes, no) => { end = (e) => (e ? no(e) : yes({})); }); return { p, end }; }

  it.each(['the read of the account', 'the save itself'])('during %s: what is shown as picked is what is saved', async (part) => {
    await open(['dairy']);
    const wait = later();
    if (part === 'the save itself') mockUpdate.mockImplementation(async (body: { diet_restrictions: string[] }) => { onServer = body.diet_restrictions; await wait.p; });
    else mockMe.mockImplementation(async () => { await wait.p; return { data: { id: 'client-1', profile: row(['dairy']) } }; });
    await press('Soy');
    await save();
    expect(screen.getByLabelText('Saving profile')).toBeTruthy();
    await press('Nut Allergy');
    await press('Dairy Allergy');
    expect(picked()).toEqual(['Dairy Allergy', 'Soy']);
    await act(async () => wait.end());
    await settle();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(onServer).toEqual(['dairy', 'Soy']);
  });
  it('every choice and every box is off and says so, the keyboard goes, and Back stays on', async () => {
    const keyboardGoes = jest.spyOn(Keyboard, 'dismiss');
    await open(['nuts']);
    const all = choices().length;
    expect([all > 40, off()]).toEqual([true, 0]);
    const wait = later();
    mockUpdate.mockReturnValue(wait.p);
    await press('Home setup');
    await save();
    expect([choices().length, off()]).toEqual([all, all]);
    expect(keyboardGoes).toHaveBeenCalledTimes(1);
    for (const box of FIELDS) expect(screen.getByLabelText(box).props.editable).toBe(false);
    expect(screen.getByLabelText('Back').props.accessibilityState?.disabled).not.toBe(true);
    await fireEvent.press(screen.getByLabelText('Back'));
    expect(mockBack).toHaveBeenCalledTimes(1);
    await act(async () => wait.end()); // answered, or the next case's Save would wait for it (PROFILE-REOPEN-M)
  });
  it('after a failed save it comes back to life with what the client had chosen, and the next Save sends that', async () => {
    await open(['nuts']);
    const wait = later();
    mockUpdate.mockReturnValueOnce(wait.p);
    await press('Home setup');
    await press('Soy');
    await fireEvent.changeText(screen.getByLabelText('Target weight in pounds'), '150');
    await save();
    await act(async () => wait.end({ code: 'ERR_NETWORK' }));
    await settle();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
    expect(off()).toBe(0);
    for (const box of FIELDS) expect(screen.getByLabelText(box).props.editable).not.toBe(false);
    expect(picked()).toEqual(['Nut Allergy', 'Soy']);
    expect(chip('Home setup').props.accessibilityState.selected).toBe(true);
    await press('Sesame');
    await save();
    expect(mockUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ gym_membership: 'home_gym', target_weight: 150, diet_restrictions: ['nuts', 'Soy', 'Sesame'] }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe('Profile names the equipment as Edit profile does', () => {
  const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
  it.each<[string, object, string | undefined, string]>([
    ['a gym', {}, 'A gym', 'A gym'],
    ['a mix of gym and home', { equipment_access: ['full_gym', 'dumbbells'] }, 'A gym', 'A gym'],
    ['at home with some equipment', HOME_SETUP, 'Home setup', 'Home setup'],
    ['at home or anywhere, no equipment', NO_EQUIPMENT, 'Bodyweight only', 'Bodyweight only'],
    ['picked on Edit profile since', { ...HOME_SETUP, gym_membership: 'yes_occasional' }, 'A gym, now and then', 'A gym, now and then'],
    ['a gym that was taken back: nothing more is known', { has_gym_membership: false }, undefined, 'No gym membership'],
    ['no gym and nothing more', { has_gym_membership: false, equipment_access: [] }, undefined, 'No gym membership'],
    ['never answered', { has_gym_membership: null, equipment_access: [] }, undefined, 'Not set'],
  ])('%s', async (_what, answers, onPage, onProfile) => {
    const saved = { ...row(['nuts']), ...answers } as ProfileValues;
    await open(['nuts'], saved);
    expect(PLACES.find((name) => chip(name).props.accessibilityState.selected)).toBe(onPage);
    expect(buildProfileRows(null, saved).find((r) => r.label === 'Equipment')?.value).toBe(onProfile);
  });
});

it('"Prefer not to say" at sign-up is an answer here too: Save, not Save progress', async () => {
  await open(['nuts'], { ...row(['nuts']), sex: 'prefer_not_to_say' });
  expect(screen.getByText('Save')).toBeTruthy();
  expect(screen.queryByText('Save progress')).toBeNull();
});
