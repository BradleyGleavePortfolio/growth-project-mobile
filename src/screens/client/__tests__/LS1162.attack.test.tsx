/**
 * LS lens, round 1 of growth-project-mobile#1162: make Edit profile lose, hide, invent or rewrite an allergy.
 * The real page, hook, saved copy and one account read; the server is a stand-in that keeps the list as PUT /profile does.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined), useNavigation: () => ({ goBack: mockBack, navigate: jest.fn() }) }));
const mockMe = jest.fn(), mockUpdate = jest.fn();
jest.mock('../../../services/api', () => ({ authApi: { me: () => mockMe() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import ProfileNudge from '../../../components/home/ProfileNudge';
import { HomeNoticeSlot } from '../../../components/home/HomeNoticeSlot';
import { clearUserCache, readUserCache, readUserCacheSync, setUserCache } from '../../../lib/userCache';
import { authEvents } from '../../../utils/authEvents';
import { allergensFromRestrictions as hidden } from '../../../lib/__fixtures__/serverAllergens';
import { NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

let onServer: string[] = [];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const row = (list: unknown) => ({ ...SIGNED_UP, dietary_restrictions: list });
const person = (id: string, profile: object) => ({ id, email: `${id}@example.test`, role: 'student', profile }) as unknown as CurrentUser;
async function open(list: string[], onPhone: object = row(list)) {
  onServer = list;
  await setUserCache(person('client-1', onPhone));
  const view = await render(<EditProfileScreen />);
  await settle();
  return view;
}
const chip = (name: string) => screen.queryAllByLabelText(name)[0];
const isPicked = (name: string) => chip(name)?.props.accessibilityState?.selected === true;
const press = (name: string) => fireEvent.press(chip(name));
const pressSave = () => fireEvent.press(screen.getByLabelText('Save profile'));
const save = async () => { await pressSave(); await settle(); };
function later<T>() { let go: (v: T) => void = () => undefined; const p = new Promise<T>((r) => { go = r; }); return { p, go }; }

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

describe('C1: a choice tapped while Save is still working', () => {
  it('during the read of the account: an allergy the page shows as picked is saved, or is not shown as picked', async () => {
    await open(['dairy']);
    const read = later<unknown>();
    mockMe.mockReturnValue(read.p);
    await press('Soy');
    await pressSave();
    expect(screen.getByLabelText('Saving profile')).toBeTruthy();
    await press('Nut Allergy');
    const shown = isPicked('Nut Allergy');
    await act(async () => read.go({ data: { id: 'client-1', profile: row(['dairy']) } }));
    await settle();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect({ shown, saved: hidden(onServer).includes('peanuts') }).toEqual({ shown, saved: shown });
  });
  it('during the save itself: the same (red on main too)', async () => {
    await open(['dairy']);
    const answer = later<unknown>();
    mockUpdate.mockImplementation((body: { diet_restrictions?: string[] }) => { onServer = body.diet_restrictions ?? onServer; return answer.p; });
    await press('Soy');
    await save();
    await press('Nut Allergy');
    const shown = isPicked('Nut Allergy');
    await act(async () => answer.go({}));
    await settle();
    expect({ shown, saved: hidden(onServer).includes('peanuts') }).toEqual({ shown, saved: shown });
  });
});

describe('B: two phones for one person', () => {
  it('C2: nuts saved on another phone since, and the read before the save gets no answer: nuts stay saved', async () => {
    await open(['dairy', 'nuts'], row(['dairy']));
    mockMe.mockRejectedValue(new Error('timeout'));
    await press('Soy');
    await save();
    expect(hidden(onServer)).toEqual(expect.arrayContaining(['peanuts', 'tree_nuts']));
  });
  it('a save whose answer never came, though the server has it: Save again sends the same list, nothing twice', async () => {
    await open(['nuts', 'halal']);
    mockUpdate.mockImplementationOnce(async (body: { diet_restrictions?: string[] }) => { onServer = body.diet_restrictions ?? onServer; throw { code: 'ERR_NETWORK' }; });
    await press('Soy');
    await press('Halal only');
    await save();
    expect(alert).toHaveBeenCalledTimes(1);
    await save();
    expect(onServer).toEqual(['nuts', 'Soy']);
  });
  it('the other phone took None since: what is picked here is saved and None is gone', async () => {
    await open(['None'], row(['nuts']));
    await press('Soy');
    await save();
    expect(onServer).toEqual(['nuts', 'Soy']);
  });
  it('None taken off here while the other phone saved nuts: nuts stay', async () => {
    await open(['nuts'], row(['None']));
    await press('None');
    await save();
    expect(onServer).toEqual(['nuts']);
  });
});

describe('C: sign-out in the middle', () => {
  it('signed out, nobody in, then the read answers: nothing is sent, nothing is said', async () => {
    await open(['nuts']);
    const read = later<unknown>();
    mockMe.mockReturnValue(read.p);
    await press('Soy');
    await pressSave();
    await act(async () => { authEvents.emit('logout'); await clearUserCache(); });
    await act(async () => read.go({ data: { id: 'client-1', profile: row(['nuts']) } }));
    await settle();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    expect(readUserCacheSync()).toBeNull();
  });
  it('the read fails after the sign-out of a phone without the list: nothing is said to the next person', async () => {
    await open(['nuts'], row(null));
    let fail: (e: Error) => void = () => undefined;
    mockMe.mockReturnValue(new Promise((_r, reject) => { fail = reject; }));
    await press('Soy');
    await pressSave();
    await act(async () => { await setUserCache(person('client-2', row(['fish']))); });
    await act(async () => fail(new Error('gone')));
    await settle();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    expect((await readUserCache())?.id).toBe('client-2');
  });
  it('the same person signs back in while the read runs: one request, with every saved word', async () => {
    await open(['nuts', 'kiwi']);
    const read = later<unknown>();
    mockMe.mockReturnValueOnce(read.p);
    await press('Soy');
    await pressSave();
    await act(async () => { await clearUserCache(); await setUserCache(person('client-1', row(['nuts', 'kiwi']))); });
    await act(async () => read.go({ data: { id: 'client-1', profile: row(['nuts', 'kiwi']) } }));
    await settle();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(onServer).toEqual(['nuts', 'kiwi', 'Soy']);
  });
  it('the read answers for another account: its list is never taken over', async () => {
    await open(['nuts']);
    mockMe.mockResolvedValue({ data: { id: 'client-2', profile: row(['fish', 'halal']) } });
    await press('Soy');
    await save();
    expect(onServer).toEqual(['nuts', 'Soy']);
  });
});

describe('D: the answers of other shapes', () => {
  it.each([
    ['tree_nuts', 'Tree nuts'], ['Tree Nuts', 'Tree Nuts'], ['dairy_free', 'Dairy free'], ['  nuts ', 'Nut Allergy'], ['NUT-FREE', 'Nut Allergy'],
    ['nut   allergy', 'Nut Allergy'], ['Peanuts', 'Peanut Allergy'], ['PORK', 'No Pork'], ['no-pork', 'No Pork'], ['kosher_only', 'Kosher only'],
  ])('%j is shown as %s; another choice leaves it word for word; taken out it is gone', async (word, name) => {
    await open([word]);
    expect(isPicked(name)).toBe(true);
    expect(isPicked('None')).toBe(false);
    await press('Vegan');
    await save();
    expect(onServer).toEqual([word, 'Vegan']);
    await press(name);
    await save();
    expect(onServer).toEqual(['Vegan']);
  });
  it('None tapped by mistake and the allergy picked again: the saved words are back', async () => {
    await open(['nuts', 'nut_free', 'eggs']);
    for (const name of ['None', 'Nut Allergy', 'Egg Allergy']) await press(name);
    await save();
    expect([...onServer].sort()).toEqual(['eggs', 'nut_free', 'nuts']);
  });
  it('Peanut Allergy stands when Nut Allergy is taken out, and the other way round', async () => {
    await open(['nuts', 'Peanut Allergy']);
    await press('Nut Allergy');
    await save();
    expect(hidden(onServer)).toEqual(['peanuts']);
    await press('Nut Allergy');
    await press('Peanut Allergy');
    await save();
    expect(hidden(onServer)).toEqual(['peanuts', 'tree_nuts']);
  });
  it('a list left alone is never sent, though six other answers change', async () => {
    await open(['NUTS', 'other']);
    for (const name of ['Male', 'Active', 'Maintain', '5', 'Home setup', 'Keto']) await press(name);
    await save();
    expect(mockMe).not.toHaveBeenCalled();
    expect(mockUpdate.mock.calls[0][0]).not.toHaveProperty('diet_restrictions');
  });
});

describe('E: Home and an account nobody asked', () => {
  const home = async (profile: object) => {
    await setUserCache(person('client-1', profile));
    await render(<><HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot><EditProfileScreen /></>);
    await settle();
  };
  const ASKS = 'Add allergies and restrictions so food suggestions take them into account.';
  it('nobody asked: nothing is picked, Home asks, and a save of something else does not silence it', async () => {
    await home(NEVER_ASKED);
    onServer = [];
    expect(isPicked('None')).toBe(false);
    await press('Active');
    await save();
    expect(screen.getByText(ASKS)).toBeTruthy();
    expect(isPicked('None')).toBe(false);
  });
  it('the list cleared at the finish: Home asks; with the read answered, a pick keeps nuts and the notice goes', async () => {
    onServer = ['nuts'];
    await home(row(null));
    expect(screen.getByText(ASKS)).toBeTruthy();
    await press('Dairy Allergy');
    await save();
    expect(onServer).toEqual(['nuts', 'Dairy Allergy']);
    expect(screen.queryByText(ASKS)).toBeNull();
  });
  it('the list cleared at the finish, one choice tapped on and off: nuts stay saved', async () => {
    onServer = ['nuts'];
    await home(row(null));
    await press('Dairy Allergy');
    await press('Dairy Allergy');
    await save();
    expect(onServer).toEqual(['nuts']);
  });
  it('N1: nobody asked, one choice tapped on and off, saved, the app opened again: the question stays open', async () => {
    mockMe.mockImplementation(async () => ({ data: { id: 'client-1', profile: { ...NEVER_ASKED, dietary_restrictions: onServer } } }));
    onServer = [];
    await open([], NEVER_ASKED);
    await press('Dairy Allergy');
    await press('Dairy Allergy');
    await save();
    await cleanup();
    await render(<><HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot><EditProfileScreen /></>);
    await settle();
    expect({ asks: !!screen.queryByText(ASKS), none: isPicked('None') }).toEqual({ asks: true, none: false });
  });
});

describe('F: what the phone keeps after a save', () => {
  it('an older copy here: after the save this phone holds the whole list too, and the page shows it when it is opened again', async () => {
    const view = await open(['nuts', 'dairy'], row(['dairy']));
    await press('Soy');
    await save();
    expect((await readUserCache())?.profile?.diet_restrictions).toEqual(['nuts', 'dairy', 'Soy']);
    await view.unmount();
    await render(<EditProfileScreen />);
    await settle();
    expect(['Nut Allergy', 'Dairy Allergy', 'Soy', 'None'].map(isPicked)).toEqual([true, true, true, false]);
  });
  it('answered here since the finish, now without a connection to the read: the copy on this phone stands in', async () => {
    await open(['nuts', 'Soy'], { ...row(null), diet_restrictions: ['nuts', 'Soy'] });
    mockMe.mockRejectedValue(new Error('no answer'));
    await press('Vegan');
    await save();
    expect(onServer).toEqual(['nuts', 'Soy', 'Vegan']);
    expect(alert).not.toHaveBeenCalled();
  });
});
