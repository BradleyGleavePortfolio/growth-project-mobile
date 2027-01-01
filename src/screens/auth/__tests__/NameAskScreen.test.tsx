/**
 * NAME-ASK-M, the page itself: the sign-up field and button, what is refused before anything is sent, what a screen
 * reader hears, the wait for an answer, and the field and button above the keyboard. Who sees it and where each answer
 * leads is src/__tests__/rootNavigatorNameAsk.test.tsx.
 */
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockSaveName = jest.fn();
const mockMe = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {},
  authApi: { me: () => mockMe() },
  usersApi: { saveName: (name: string) => mockSaveName(name) },
}));

import React from 'react';
import { AccessibilityInfo, ActionSheetIOS, Keyboard, Platform, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NameAskScreen from '../NameAskScreen';
import { readUserCacheSync, setUserCache } from '../../../lib/userCache';

const EMAIL = 'jo.smith@example.com';
const ADDRESS_LINE = 'Type your name, not your email address.';
const LONG_LINE = 'Use 80 letters or fewer.';
const ONCE = 'Check the spelling. You cannot change it in the app yet.';
const onDone = jest.fn();
const os = Platform.OS;
const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });

async function page(role = 'student') {
  await setUserCache({ id: 'u1', email: EMAIL, role, name: '' });
  return render(<NameAskScreen onDone={onDone} />);
}
type Page = Awaited<ReturnType<typeof page>>;
const type = (view: Page, text: string) => fireEvent.changeText(view.getByLabelText('Full name'), text);
const press = (view: Page, name = 'Continue') => fireEvent.press(view.getByRole('button', { name }));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockSaveName.mockImplementation(async (name: string) => ({ data: { id: 'u1', name } }));
});
afterEach(() => {
  setOS(os);
  jest.useRealTimers();
});

it.each([
  ['student', 'Your coach sees this name. Other members see your first name.'],
  ['coach', 'Your clients see this name.'],
])('a %s: reads the title first, then the two lines and the sign-up field; Continue waits for a name', async (role, line) => {
  const view = await page(role);
  expect(view.getByRole('header')).toHaveTextContent('What is your name?');
  const texts = JSON.stringify(view.toJSON());
  const order = ['What is your name?', line, ONCE, 'FULL NAME', 'Your full name', 'Continue'];
  expect(order.map((t) => texts.indexOf(t)).every((at, i, all) => at > (i ? all[i - 1] : -1))).toBe(true);
  expect(view.getByText(ONCE).props.style).toEqual(view.getByText(line).props.style); // the same quiet words
  const field = view.getByLabelText('Full name');
  expect(field.props).toEqual(expect.objectContaining({ placeholder: 'Your full name', autoCapitalize: 'words', textContentType: 'name' }));
  expect(field.props.autoFocus).toBeFalsy(); // the keyboard never opens over the title before it is read
  for (const empty of ['', '   ']) {
    await type(view, empty);
    expect(view.getByRole('button', { name: 'Continue' })).toBeDisabled();
  }
});

it.each([EMAIL, EMAIL.toUpperCase(), 'jo.smith', 'Jo jo@example.org', '  jo.smith  '])('%s is not a name: the line, nothing sent, and typing clears it', async (text) => {
  const view = await page();
  await type(view, text);
  await press(view);
  expect(view.getByRole('alert')).toHaveTextContent(ADDRESS_LINE);
  expect(mockSaveName).not.toHaveBeenCalled();
  await type(view, 'Jo');
  expect(view.queryByText(ADDRESS_LINE)).toBeNull();
});

it('81 letters are refused here, 80 are sent; a letter outside the basic set counts as one', async () => {
  const view = await page();
  await type(view, 'a'.repeat(81));
  await press(view);
  expect(view.getByRole('alert')).toHaveTextContent(LONG_LINE);
  expect(mockSaveName).not.toHaveBeenCalled();
  const eighty = '\u{20BB7}'.repeat(80);
  await type(view, eighty);
  await press(view);
  expect(mockSaveName).toHaveBeenCalledWith(eighty);
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('the keyboard Done key sends too; two sends at once send once, and the button is busy until the app moves on', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockSaveName.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const view = await page();
  await type(view, 'Jo Smith');
  const done = view.getByLabelText('Full name').props.onSubmitEditing as () => void;
  await act(async () => {
    done();
    done();
  });
  expect(mockSaveName).toHaveBeenCalledTimes(1);
  expect(view.getByRole('button', { name: 'Continue' })).toBeBusy();
  await act(async () => answer({ data: { id: 'u1', name: 'Jo Smith' } }));
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(view.getByRole('button', { name: 'Continue' })).toBeBusy();
});

it('no answer in 15 seconds: the notice and Not now; the answer that comes later still names the person', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockSaveName.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const view = await page('coach');
  await type(view, 'Jo Smith');
  jest.useFakeTimers();
  await press(view);
  await act(async () => { await jest.advanceTimersByTimeAsync(14_900); });
  expect(view.queryByText('Not now')).toBeNull();
  await act(async () => { await jest.advanceTimersByTimeAsync(200); });
  expect(view.getByRole('alert')).toHaveTextContent('Your name did not save.');
  expect(view.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(view.getByRole('button', { name: 'Not now' })).toBeTruthy();
  await act(async () => {
    answer({ data: { id: 'u1', name: 'Jo Smith' } });
    await jest.advanceTimersByTimeAsync(10);
  });
  expect(readUserCacheSync()?.name).toBe('Jo Smith');
});

it('typing after a failed save takes the notice away and keeps Not now', async () => {
  mockSaveName.mockRejectedValueOnce(new Error('Network Error'));
  const view = await page();
  await type(view, 'Jo Smith');
  await press(view);
  await type(view, 'Jo Smithe');
  expect(view.queryByText('Your name did not save.')).toBeNull();
  expect(view.getByRole('button', { name: 'Continue' })).toBeEnabled();
  await press(view, 'Not now');
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('errors are spoken: a live alert on Android, said aloud on iPhone', async () => {
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  setOS('android');
  let view = await page();
  await type(view, EMAIL);
  await press(view);
  expect(view.getByRole('alert').props.accessibilityLiveRegion).toBe('assertive');
  expect(say).not.toHaveBeenCalled();
  await view.unmount();
  setOS('ios');
  view = await page();
  await type(view, EMAIL);
  await press(view);
  expect(say).toHaveBeenCalledWith(ADDRESS_LINE);
});

it('the button is pinned over the keyboard (the shared Screen) and the field scrolls into view above it', async () => {
  const shown: Array<() => void> = [];
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: () => void) => {
    if (event === 'keyboardDidShow') shown.push(fn);
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  const view = await page();
  expect(within(view.getByTestId('name-ask-footer')).getByRole('button', { name: 'Continue' })).toBeTruthy();
  expect(within(view.getByTestId('name-ask-scroll')).getByLabelText('Full name')).toBeTruthy();
  const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
  await act(async () => shown.forEach((fn) => fn()));
  expect(toEnd).toHaveBeenCalled();
});

it('the phone does not correct the name on its own: one that can be saved only once is saved as typed', async () => {
  const view = await page();
  expect(view.getByLabelText('Full name').props.autoCorrect).toBe(false);
});

it('with the keyboard up the way out steps aside, so the field and Continue are what is left over it; down, it is back', async () => {
  const on: Record<string, () => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: () => void) => {
    on[event] = fn;
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  const view = await page();
  const link = () => view.queryByRole('button', { name: 'Account and support' });
  expect(link()).toBeTruthy();
  expect(within(view.getByTestId('name-ask-scroll')).getByText('Account and support')).toBeTruthy(); // never in the pinned foot
  await act(async () => on.keyboardDidShow());
  expect(link()).toBeNull();
  await act(async () => on.keyboardDidHide());
  expect(link()).toBeTruthy();
});

it('no connection: Not now is there before anything is typed; two taps on it leave once, and it leaves during a try', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockSaveName.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  await setUserCache({ id: 'u1', email: EMAIL, role: 'student', name: '' });
  const view = await render(<NameAskScreen onDone={onDone} offline />);
  await type(view, 'Jo Smith');
  await press(view);
  const later = view.getByRole('button', { name: 'Not now' });
  expect(later).toBeEnabled();
  await act(async () => {
    fireEvent.press(later);
    fireEvent.press(later);
  });
  expect(view.getByRole('button', { name: 'Not now' })).toBeDisabled();
  await act(async () => answer({ data: { id: 'u1', name: 'Jo Smith' } }));
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('no connection, the keyboard up: Not now makes room for the field, and is back as soon as the keyboard closes', async () => {
  const on: Record<string, () => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: () => void) => {
    on[event] = fn;
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  await setUserCache({ id: 'u1', email: EMAIL, role: 'student', name: '' });
  const view = await render(<NameAskScreen onDone={onDone} offline />);
  const room = () => StyleSheet.flatten(view.getByTestId('name-ask-scroll').props.contentContainerStyle).paddingBottom;
  expect(view.getByRole('button', { name: 'Not now' })).toBeEnabled();
  await act(async () => on.keyboardDidShow());
  expect(view.queryByText('Not now')).toBeNull();
  expect(room()).toBe(0);
  await act(async () => on.keyboardDidHide());
  expect(view.getByRole('button', { name: 'Not now' })).toBeEnabled();
  expect(room()).toBeGreaterThan(0);
  // With a connection nothing is given up for the keyboard: Not now after a failed save stays, as before.
  await view.rerender(<NameAskScreen onDone={onDone} />);
  mockSaveName.mockRejectedValueOnce(new Error('Network Error'));
  await type(view, 'Jo Smith');
  await press(view);
  await act(async () => on.keyboardDidShow());
  expect(view.getByRole('button', { name: 'Not now' })).toBeEnabled();
  expect(room()).toBeGreaterThan(0);
});

it('a try that fails after Not now says nothing and gives the page no second life', async () => {
  let refuse: (err: unknown) => void = () => undefined;
  mockSaveName.mockImplementation(() => new Promise((_resolve, reject) => { refuse = reject; }));
  await setUserCache({ id: 'u1', email: EMAIL, role: 'student', name: '' });
  const view = await render(<NameAskScreen onDone={onDone} offline />);
  await type(view, 'Jo Smith');
  await press(view);
  await press(view, 'Not now');
  await act(async () => refuse(new Error('Network Error')));
  expect(view.queryByText('Your name did not save.')).toBeNull();
  expect(view.getByRole('button', { name: 'Continue' })).toBeBusy();
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('the way out shows only the rows that lead somewhere', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  await setUserCache({ id: 'u1', email: EMAIL, role: 'student', name: '' });
  const view = await render(<NameAskScreen onDone={onDone} onSignOut={jest.fn()} />);
  await press(view, 'Account and support');
  expect(sheet.mock.calls.map(([menu]) => menu.options)).toEqual([['Contact support', 'Sign out', 'Cancel']]);
});

describe('NAME-ASK-3-M: the connection changes while the keyboard is up', () => {
  async function typing(offline: boolean, failedBefore = false) {
    const on: Record<string, () => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: () => void) => {
      on[event] = fn;
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    await setUserCache({ id: 'u1', email: EMAIL, role: 'student', name: '' });
    const view = await render(<NameAskScreen onDone={onDone} offline={offline} />);
    if (failedBefore) {
      mockSaveName.mockRejectedValueOnce(new Error('Network Error'));
      await type(view, 'Jo Smith');
      await press(view);
    }
    await act(async () => on.keyboardDidShow());
    return {
      later: () => view.queryByRole('button', { name: 'Not now' }),
      connection: (back: boolean) => view.rerender(<NameAskScreen onDone={onDone} offline={!back} />),
      close: () => act(async () => on.keyboardDidHide()),
    };
  }

  it('it goes: the page scrolls the typed line over the keyboard again', async () => {
    const page = await typing(false);
    const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
    toEnd.mockClear();
    await page.connection(false);
    expect(toEnd).toHaveBeenCalled();
  });

  it('it goes, and Not now was on the page: Not now stays, so Continue does not move to its place', async () => {
    const page = await typing(false, true);
    expect(page.later()).toBeEnabled();
    await page.connection(false);
    expect(page.later()).toBeEnabled();
    await page.connection(true);
    expect(page.later()).toBeEnabled();
  });

  it.each([['it comes back', true], ['it goes', false]])('%s, and Not now was not over the keyboard: it comes only once the keyboard closes', async (_case, back) => {
    const page = await typing(back);
    expect(page.later()).toBeNull();
    await page.connection(back);
    expect(page.later()).toBeNull();
    await page.close();
    expect(page.later()).toBeEnabled();
  });
});
