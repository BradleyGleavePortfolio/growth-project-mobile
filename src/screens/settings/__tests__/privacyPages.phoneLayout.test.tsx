/**
 * PRIVACY-C-M on a phone and not in a browser (growth-project-mobile#1144, both reviews of round 1): the pages laid out by
 * the phone's own engine (src/testSupport/privacyPages.phone.ts). A long refusal never pushes Keep my account and Sign out off the page;
 * Unblock goes under a name that has no room beside it; no name, date or email address breaks where it fits.
 */
import React from 'react';
import { Alert, Dimensions, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { messagesModerationApi } from '../../../api/messagesApi';
import OfflineBanner from '../../../components/OfflineBanner';
import { deletionApi } from '../../../services/api';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import BlockedUsersScreen from '../BlockedUsersScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';
import { buildPhone, layOut, removePhone, said, type Host, type Laid } from '../../../testSupport/privacyPages.phone';

let mockTabs = true;
const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined,
}));
let mockEmail = 'alex@example.com';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: mockEmail, role: 'student' }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
let mockDeletion: Record<string, unknown> = {};
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: mockDeletion })), cancelDeletion: jest.fn() },
}));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => false })); // only the band reads it
let mockBlocked: unknown[] = [];
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: mockBlocked })), unblock: jest.fn() } }));

const scheduled = (purge_after: string) => ({ state: 'confirmed', grace_days: 14, purge_after, cancellable: true });
/** width, height, the phone's own room at the top and at the foot */
const PHONES = [[360, 640, 24, 24], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
/** The app's tab bar stands under the page (ClientNavigator). */
const TAB_BAR = 64;
const percent = (text: number) => `${Math.round(text * 100)} percent`;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });

const open = async (page: React.ReactElement, [width, height, top, bottom]: readonly [number, number, number, number], fontScale: number) => {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const ui = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>);
  await settle();
  const edge = height - (mockTabs ? TAB_BAR + bottom : 0);
  return { ui, edge, laid: () => layOut(ui.toJSON() as unknown as Host, { width, height: edge, fontScale }) };
};
const deleteAccount = <DeleteAccountScreen navigation={mockNavigation as never} />;
const byId = (laid: Laid[], id: string) => laid.find((l) => l.node.props.testID === id) as Laid;
const end = (l: Laid) => l.y + l.height;

beforeAll(buildPhone, 120000);
afterAll(removePhone);
beforeEach(() => { mockTabs = true; mockEmail = 'alex@example.com'; mockDeletion = scheduled('2027-09-28T12:00:00Z'); });
afterEach(() => { jest.restoreAllMocks(); });

const answered = (status: number, data: object = { request_id: '3f2b8c1e-0000' }) => ({ isAxiosError: true, message: 'no', response: { status, data } });
const REFUSED: Array<[string, unknown, RegExp]> = [
  ['no signal', { isAxiosError: true, message: 'Network Error' }, /^The server could not be reached/],
  ['too many attempts', answered(429), /^Too many attempts/],
  ['the sign-in ended', answered(401, { message: 'Invalid or expired token' }), /^Your sign-in on this phone has ended/],
  ['already being completed', answered(409), /^Your deletion is already being completed/],
  ['a server problem', answered(500), /^The app could not cancel the deletion because of a server problem/],
];

describe.each([['under the tab bar', true], ['with no tab bar', false]])('Keep my account is refused, %s', (_where, tabs) => {
  it.each([1, 1.3, 2, 3.1])('text times %d: on three phones both buttons are whole over the lower edge, and each answer begins in sight, scrolls and leaves the page room', async (text) => {
    const wrong: string[] = [];
    mockTabs = tabs;
    for (const phone of PHONES) {
      const ask = jest.spyOn(Alert, 'alert').mockClear().mockImplementation(() => undefined);
      const { ui, edge, laid } = await open(deleteAccount, phone, text);
      for (const [why, refusal, words] of REFUSED) {
        jest.mocked(deletionApi.cancelDeletion).mockRejectedValue(refusal);
        ask.mockClear();
        await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
        await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); });
        const page = laid();
        const at = `${phone[0]}x${phone[1]}, ${why}`;
        for (const id of ['keep-account-button', 'sign-out-button']) {
          const over = Math.round(end(byId(page, id)) - edge);
          if (over > 0) wrong.push(`${at}: ${id} ends ${over} pt under the lower edge`);
        }
        const foot = byId(page, 'delete-account-footer');
        const answer = page.find((l) => l.node.type === 'Text' && words.test(said(l.node))) as Laid;
        const area = page.find((l) => /ScrollView$/.test(l.node.type) && l.y >= foot.y);
        if (answer.y < foot.y || answer.y + 22 * text > byId(page, 'keep-account-button').y) wrong.push(`${at}: the answer does not begin in sight`);
        if (area && Math.round(area.height) > Math.round(0.28 * phone[1])) wrong.push(`${at}: the answer takes ${Math.round(area.height)} pt`);
        if (byId(page, 'delete-account-scroll').height < 44) wrong.push(`${at}: the page over it has ${Math.round(byId(page, 'delete-account-scroll').height)} pt left`);
      }
      await ui.unmount();
    }
    expect(wrong).toEqual([]);
  }, 60000);
});

/** No signal: the app's band stands over the screen area (RootNavigator), and the page begins where the band ends (ScreenArea). */
describe('Keep my account is refused with no signal, under the offline band of the app', () => {
  const underTheBand = (
    <View style={{ flex: 1 }}>
      <OfflineBanner />
      <SafeAreaInsetsContext.Consumer>
        {(phone) => <SafeAreaInsetsContext.Provider value={{ left: 0, right: 0, bottom: 0, ...phone, top: 0 }}><View style={{ flex: 1 }}>{deleteAccount}</View></SafeAreaInsetsContext.Provider>}
      </SafeAreaInsetsContext.Consumer>
    </View>
  );
  const SMALL_TOO = [[320, 568, 20, 0], ...PHONES, [360, 640, 24, 0], [360, 640, 24, 48]] as const;

  it.each([1, 1.3, 1.5, 2, 3.1])('text times %d: on six phones no button ends under the tab bar, each answer begins in sight, and something of the page stays over it', async (text) => {
    const wrong: string[] = [];
    for (const phone of SMALL_TOO) {
      const ask = jest.spyOn(Alert, 'alert').mockClear().mockImplementation(() => undefined);
      const { ui, edge, laid } = await open(underTheBand, phone, text);
      for (const [why, refusal, words] of REFUSED) {
        jest.mocked(deletionApi.cancelDeletion).mockRejectedValue(refusal);
        ask.mockClear();
        await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
        await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); });
        const page = laid();
        const at = `${phone[0]}x${phone[1]}, ${phone[3]} pt for the phone's own bar, ${why}`;
        for (const id of ['keep-account-button', 'sign-out-button']) {
          const over = Math.round(end(byId(page, id)) - edge);
          if (over > 0) wrong.push(`${at}: ${id} ends ${over} pt under the tab bar`);
        }
        const answer = page.find((l) => l.node.type === 'Text' && words.test(said(l.node))) as Laid;
        if (answer.y < byId(page, 'delete-account-footer').y || answer.y + 22 * text > byId(page, 'keep-account-button').y) wrong.push(`${at}: the answer does not begin in sight`);
        const left = Math.round(byId(page, 'delete-account-scroll').height);
        if (left < (phone[0] < 360 ? 1 : 30)) wrong.push(`${at}: the page has ${left} pt left over the foot`);
      }
      await ui.unmount();
    }
    expect(wrong).toEqual([]);
  }, 60000);
});

it.each(['2027-01-06T12:00:00Z', '2027-09-28T12:00:00Z'])('a deletion for %s: the whole date is in sight at once on 360 by 640 with text at 130 percent', async (day) => {
  mockDeletion = scheduled(day);
  const { laid } = await open(deleteAccount, PHONES[0], 1.3);
  const page = laid();
  expect(end(byId(page, 'deletion-date'))).toBeLessThanOrEqual(byId(page, 'delete-account-footer').y);
});

it('the form: an email address turns only after its dots and its at sign, and is still spoken as it is written', async () => {
  const wrong: string[] = [];
  mockDeletion = { state: 'none', grace_days: 14 };
  for (mockEmail of ['alexandra.hale@example.com', 'morgan.whitcombe@example.com']) {
    for (const width of [320, 360, 375, 390]) for (const text of [1, 1.3, 2]) {
      const { ui, laid } = await open(deleteAccount, [width, 844, 47, 34], text);
      const line = laid().find((l) => l.node.type === 'Text' && said(l.node).startsWith('When you confirm below, deletion of the account')) as Laid;
      for (const { word, needs } of line.words) if (needs > line.width) wrong.push(`${width} wide at ${percent(text)}: "${word}" needs ${Math.round(needs)} pt and has ${Math.round(line.width)}`);
      expect(line.node.props.accessibilityLabel ?? said(line.node)).toBe(`When you confirm below, deletion of the account ${mockEmail} is scheduled straight away. You will see the exact date on the next screen.`);
      await ui.unmount();
    }
  }
  expect(wrong).toEqual([]);
}, 60000);

it('the form with normal text: an address that fits on a line of its own is not turned', async () => {
  mockDeletion = { state: 'none', grace_days: 14 };
  mockEmail = 'alexandra.hale@example.com';
  for (const width of [360, 375, 390]) {
    const { ui, laid } = await open(deleteAccount, [width, 844, 47, 34], 1);
    const line = laid().find((l) => l.node.type === 'Text' && said(l.node).startsWith('When you confirm below, deletion of the account')) as Laid;
    expect({ width, whole: line.words.some(({ word }) => word === mockEmail) }).toEqual({ width, whole: true });
    await ui.unmount();
  }
});

describe('Blocked users: a row on a phone', () => {
  const LONG = ['Christina Anderson', 'Alexander Hamilton', 'Christopher Lee', 'Maximiliana Featherstonehaugh', 'Bartholomew Featherstonehaugh'];
  /** The rows as the phone draws them: whether Unblock stands under the name, and what breaks inside a word that has room under it. */
  const rows = async (width: number, text: number) => {
    mockBlocked = ['Robin Vale', ...LONG].map((displayName, i) => ({ blockedId: `b${i}`, displayName, blockedAt: '2026-12-23T18:00:00Z' }));
    await useBlockedUsersStore.getState().reset();
    const { ui, laid } = await open(<BlockedUsersScreen />, [width, 844, 47, 34], text);
    const page = laid();
    await ui.unmount();
    const whole = width - 2 * 24 - 2 * 16 - 52; // the card's room beside the 40 pt circle and its gap
    return Object.fromEntries(['Robin Vale', ...LONG].map((name) => {
      const at = page.findIndex((l) => l.node.type === 'Text' && said(l.node) === name);
      const [who, when] = [page[at], page[at + 1]];
      const button = page.find((l) => l.node.props.accessibilityLabel === `Unblock ${name}`) as Laid;
      const broken = [who, when].flatMap((l) => l.words.filter((w) => w.needs > l.width + 0.5 && w.needs <= whole)
        .map((w) => `${name}: "${w.word}" needs ${Math.round(w.needs)} pt and has ${Math.round(l.width)}`));
      const cut = button.x + button.width > width - 24 - 16 + 0.5 ? [`${name}: Unblock ends ${Math.round(button.x + button.width)}`] : [];
      return [name, { under: button.y >= end(when), wrong: [...broken, ...cut], date: when.words.every((w) => w.needs <= when.width + 0.5) }];
    }));
  };

  it.each([320, 360, 375, 390, 412])('%d wide, text at 100, 130, 150 and 200 percent: no name and no date breaks inside a word that the card has room for', async (width) => {
    const wrong: string[] = [];
    for (const text of [1, 1.3, 1.5, 2]) {
      const all = await rows(width, text);
      wrong.push(...Object.values(all).flatMap((r) => r.wrong).map((w) => `${percent(text)}, ${w}`));
      if (text >= 1.5) wrong.push(...Object.keys(all).filter((name) => !all[name].under).map((name) => `${percent(text)}, ${name}: Unblock stands beside the name`));
    }
    expect(wrong).toEqual([]);
  }, 60000);

  it('normal text: Unblock stays beside a short name, and goes under one that is too long for it', async () => {
    for (const width of [360, 375, 390]) {
      const { 'Robin Vale': short, 'Maximiliana Featherstonehaugh': long } = await rows(width, 1);
      expect({ width, short: short.under, long: long.under }).toEqual({ width, short: false, long: width < 390 }); // at 390 each word of the long one fits beside it
    }
  });

  it('the cream card: 12 pt between the words and their button, and the title stays 8 over its words', async () => {
    jest.mocked(messagesModerationApi.listBlocked).mockRejectedValueOnce(new Error('off'));
    await useBlockedUsersStore.getState().reset();
    const page = (await open(<BlockedUsersScreen />, [390, 844, 47, 34], 1)).laid();
    const at = (words: RegExp) => page.find((l) => l.node.type === 'Text' && words.test(said(l.node))) as Laid;
    const [title, body] = [at(/^Couldn't load your block list/), at(/^The latest block list/)];
    const retry = page.find((l) => l.node.props.accessibilityLabel === 'Retry loading block list') as Laid;
    expect([body.y - end(title), retry.y - end(body)].map(Math.round)).toEqual([8, 12]);
  });

  it('the largest text of a phone: the date is still whole', async () => {
    for (const width of [320, 360]) expect({ width, whole: (await rows(width, 3.1))['Robin Vale'].date }).toEqual({ width, whole: true });
  });
});
