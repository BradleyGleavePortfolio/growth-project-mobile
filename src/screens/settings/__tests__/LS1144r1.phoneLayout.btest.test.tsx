/**
 * LS round 1 on growth-project-mobile#1144: two places that hold in a browser and break on a phone or with large text.
 * The styles are read from the drawn page; the rules and the numbers are those of the phone's own layout engine
 * (the installed React Native 0.85.3, ReactCommon/yoga, compiled and run with the app's own fonts).
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import BlockedUsersScreen from '../BlockedUsersScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const mockNavigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => ({ getState: () => ({ type: 'tab' }), getParent: () => undefined }) };
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => false), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: {
    getDeletionStatus: jest.fn(async () => ({ data: { state: 'confirmed', grace_days: 14, purge_after: '2027-01-05T12:00:00Z', cancellable: true } })),
    issueRecentAuthToken: jest.fn(), requestDeletion: jest.fn(),
    cancelDeletion: jest.fn(async () => { throw Object.assign(new Error('500'), { response: { status: 500, headers: { 'x-request-id': 'a1b2c3d4-0000' } } }); }),
  },
}));
let mockBlocked: unknown[] = [];
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: mockBlocked })), unblock: jest.fn() } }));

type Host = { type?: string; props: { style?: unknown; testID?: string }; parent: Host | null; children: (Host | string)[] };
type Style = Record<string, number | string | undefined>;
const flat = (n: Host): Style => (StyleSheet.flatten(n.props.style as never) ?? {}) as Style;
const num = (v: unknown) => (typeof v === 'number' ? v : 0);
const side = (st: Style, k: 'margin' | 'padding', e: 'Left' | 'Right') => num(st[`${k}${e}`] ?? st[`${k}Horizontal`] ?? st[k]);
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
const show = async (el: React.ReactElement, insets: { top: number; bottom: number }) => {
  const ui = await render(<SafeAreaInsetsContext.Provider value={{ ...insets, left: 0, right: 0 }}>{el}</SafeAreaInsetsContext.Provider>);
  await settle();
  return ui;
};

afterEach(() => { jest.restoreAllMocks(); });

describe('Delete account, scheduled: Keep my account and Sign out stay over the lower edge when the answer is long', () => {
  // The answer of a server fault, "The app could not cancel the deletion because of a server problem. Reference: ...":
  // the height of its words in the engine at that width and text size. `room`: from the bar to the app's tab bar.
  it.each([
    ['360 by 640, 130 percent', 360, 640, 1.3, { top: 24, bottom: 24 }, 200],
    ['360 by 640, 200 percent', 360, 640, 2, { top: 24, bottom: 24 }, 484],
    ['375 by 667, 200 percent', 375, 667, 2, { top: 20, bottom: 0 }, 484],
    ['390 by 844, 200 percent', 390, 844, 2, { top: 47, bottom: 34 }, 440],
  ])('%s', async (_size, width, height, fontScale, insets, words) => {
    mockWindow = { width, height, scale: 3, fontScale };
    const room = height - (64 + insets.bottom) - (insets.top + 46);
    const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const ui = await show(<DeleteAccountScreen navigation={mockNavigation as never} />, insets);
    await fireEvent.press(ui.getByTestId('keep-account-button'));
    const [, keep] = asked.mock.calls[0][2] as { onPress: () => Promise<void> }[];
    await act(async () => { await keep.onPress(); });
    await settle();
    let most = Infinity;
    let scrolls = false;
    let inFoot = false;
    for (let n = ui.getByText(/^The app could not cancel the deletion/) as unknown as Host | null; n; n = n.parent) {
      if (n.props.testID === 'delete-account-footer') { inFoot = true; break; }
      if (typeof flat(n).maxHeight === 'number') most = Math.min(most, flat(n).maxHeight as number);
      if (n.type === 'RCTScrollView') scrolls = true;
    }
    const answer = Math.min(words + 24, most);
    if (inFoot && answer < words + 24) expect(scrolls).toBe(true);
    // Air over the foot, the answer, Keep my account, Sign out, two gaps, the gutter: nothing here gives way, so what is more than the room goes under the tab bar.
    const foot = 12 + (inFoot ? answer + 8 : 0) + Math.max(54, 22 * Math.min(fontScale, 1.6) + 24) + 8 + 44 + 24;
    expect(foot).toBeLessThanOrEqual(room);
  });
});

/**
 * The width the engine gives `target`, a part of `row`. In a row whose width is known, a child that is the only one to
 * grow and to shrink starts from 0, whatever its flexBasis says (CalculateLayout.cpp:553-590); a line turns when the
 * starting widths, the margins and the gaps pass its room (FlexLine.cpp:69-80).
 */
function widthOf(row: Host, target: Host, given: number, button: number): number {
  const path: Host[] = [];
  for (let n: Host | null = target; n && n !== row; n = n.parent) path.unshift(n);
  let at = row;
  let width = given;
  for (const next of path) {
    const st = flat(at);
    const border = num(st.borderLeftWidth ?? st.borderWidth) + num(st.borderRightWidth ?? st.borderWidth);
    const inner = width - side(st, 'padding', 'Left') - side(st, 'padding', 'Right') - border;
    const own = flat(next);
    if (st.flexDirection !== 'row') { width = inner - side(own, 'margin', 'Left') - side(own, 'margin', 'Right'); at = next; continue; }
    const kids = at.children.filter((c): c is Host => typeof c !== 'string');
    const grow = (k: Host) => num(flat(k).flexGrow ?? flat(k).flex);
    const flexible = kids.filter((k) => grow(k) || num(flat(k).flexShrink));
    const lone = flexible.length === 1 && grow(flexible[0]) && num(flat(flexible[0]).flexShrink) ? flexible[0] : null;
    const start = (k: Host) => {
      const { flexBasis, flex, width: w, minWidth } = flat(k);
      if (k === lone) return 0;
      if (typeof flexBasis === 'string' && flexBasis.endsWith('%')) return (parseFloat(flexBasis) / 100) * inner;
      if (typeof flexBasis === 'number' || flex) return num(flexBasis);
      return typeof w === 'number' ? w : typeof minWidth === 'number' && minWidth >= 44 ? Math.max(minWidth, button) : 0;
    };
    const outer = (k: Host) => start(k) + side(flat(k), 'margin', 'Left') + side(flat(k), 'margin', 'Right');
    const lines: Host[][] = [[]];
    let used = 0;
    for (const k of kids) {
      const line = lines[lines.length - 1];
      const more = outer(k) + (line.length ? num(st.gap) : 0);
      if (st.flexWrap === 'wrap' && line.length && used + more > inner) { lines.push([k]); used = outer(k); } else { line.push(k); used += more; }
    }
    const line = lines.find((l) => l.includes(next)) as Host[];
    const free = inner - line.reduce((sum, k) => sum + outer(k), 0) - num(st.gap) * (line.length - 1);
    width = start(next) + (free > 0 && !grow(next) ? 0 : free);
    at = next;
  }
  return width;
}

describe('Blocked users: no name breaks by letters where Unblock should stand under it', () => {
  // The widest word of the name in Inter Medium at 16 pt, and the whole page's width and text size.
  it.each([
    ['Alexander Hamilton', 79, 360, 1.3],
    ['Christopher Lee', 92, 360, 1.3],
    ['Maximiliana Featherstonehaugh', 148, 360, 1],
    ['Maximiliana Featherstonehaugh', 148, 320, 1],
    ['Robin Vale', 45, 375, 1.6],
    ['Robin Vale', 45, 390, 2],
  ])('%s (widest word %d pt) on a phone %d wide, text times %d', async (name, word, width, fontScale) => {
    mockWindow = { width, height: 800, scale: 3, fontScale };
    mockBlocked = [{ blockedId: 'b1', displayName: name, blockedAt: '2026-10-01T10:00:00Z' }];
    await useBlockedUsersStore.getState().reset();
    const ui = await show(<BlockedUsersScreen />, { top: 24, bottom: 24 });
    const said = ui.getByText(name) as unknown as Host;
    const button = ui.getByLabelText(`Unblock ${name}`) as unknown as Host;
    const over = new Set<Host>();
    for (let n: Host | null = button; n; n = n.parent) over.add(n);
    let row = said.parent as Host;
    while (!over.has(row)) row = row.parent as Host;
    const st = flat(row);
    const given = width - side(st, 'margin', 'Left') - side(st, 'margin', 'Right');
    expect(widthOf(row, said, given, 64 * Math.min(fontScale, 1.6) + 30)).toBeGreaterThanOrEqual(word * fontScale);
  });
});
