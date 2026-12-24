/**
 * NAME-LEFTOVERS-M: the quick tiles on client Profile (Settings, My report, Shortcuts) are 48% of the page wide,
 * two in a row, with every word whole, on 390, 360 and 320 pt wide phones with text at 100% and 130%.
 *
 * The phone's layout, not the web preview's (the web draws the same narrow outline but lets a word run over its edge; a
 * phone keeps the word inside, so it breaks by letters): the grid lays out HapticPressable's outer view, not the button
 * inside it. An outer view with no width is as wide as its content, and a percent on the button is taken of that.
 * `placed` below does that sum from the rendered styles, the way volumeExactLayout.test.tsx (m#1096) does for the volume
 * chart; it was checked against React Native's own engine (Yoga with YGErrataAll, compiled from node_modules): 45.3 pt
 * for Settings with the width on the button; 164.0 pt at 390 and 130.7 pt at 320 with it on the outer view.
 *
 * A word's width is its Inter Medium width at 16 pt with -0.16 letter spacing (the app's font file), times the text size.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client', name: 'Jo Lee', email: 'jo.lee@example.org', profile: {} }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => ({ data: null })) }, profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/community/MilestoneCabinet', () => () => null);
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: require('../../../constants/colors').default,
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));

import ProfileScreen from '../ProfileScreen_A2';
import { featureFlags } from '../../../config/featureFlags';
import { layout, radius } from '../../../theme/tokens';

type Node = { props?: Record<string, unknown>; children?: Array<Node | string> | null };
type Style = Record<string, number | string | undefined>;
const kids = (n: Node) => (n.children ?? []).filter((c): c is Node => typeof c === 'object');
const all = (n: Node): Node[] => [n, ...kids(n).flatMap(all)];
const text = (n: Node) => (n.children ?? []).filter((c): c is string => typeof c === 'string').join('');
const flat = (n: Node) => (StyleSheet.flatten(n.props?.style as never) ?? {}) as Style;
/** A set width in pt, a percent of `of`; undefined when there is none. */
const wide = (w: Style[string], of: number) => (typeof w === 'string' ? (parseFloat(w) / 100) * of : w);

const WORDS: Record<string, number> = { Settings: 61.48, 'My report': 73.48, Shortcuts: 72.72 };

/** Each tile as the phone's layout engine places it, in a page `phone` pt wide. */
function placed(root: Node, phone: number, scale: number) {
  const grid = all(root).find((n) => flat(n).flexWrap === 'wrap' && all(n).some((k) => text(k) === 'Settings')) as Node;
  const room = phone - 2 * layout.gutter;
  return kids(grid).map((outer) => {
    const button = kids(outer)[0];
    const label = all(button).map(text).find((t) => t in WORDS) ?? String(button.props?.accessibilityLabel);
    const s = flat(button);
    const edges = 2 * (s.padding as number) + 2 * (s.borderWidth as number);
    const needs = WORDS[label] * scale;
    const box = wide(flat(outer).width, room) ?? needs + edges;
    const width = wide(s.width, box) ?? box;
    return { label, box, width, wordRoom: width - edges, needs, share: width / room, room };
  });
}

const page = async () => (await render(<ProfileScreen />)).toJSON() as unknown as Node;

afterEach(() => { jest.restoreAllMocks(); });

const PHONES = [390, 360, 320].flatMap((phone) => [1, 1.3].map((scale) => [phone, scale * 100, scale] as const));

describe.each(PHONES)('the Profile tiles on a phone %i pt wide, text at %i%%', (phone, _percent, scale) => {
  it('every word is whole', async () => {
    const tiles = placed(await page(), phone, scale);
    expect(tiles.map((t) => t.label)).toEqual(['Settings', 'My report', 'Shortcuts']);
    expect(tiles.filter((t) => t.wordRoom < t.needs)
      .map((t) => `${t.label}: ${t.width.toFixed(1)} pt wide, room for ${t.wordRoom.toFixed(1)} of ${t.needs.toFixed(1)}`)).toEqual([]);
  });

  it('each tile is 48% of the page and two stand in a row', async () => {
    const tiles = placed(await page(), phone, scale);
    expect(tiles.map((t) => t.share.toFixed(2))).toEqual(['0.48', '0.48', '0.48']);
    expect(tiles.every((t) => 2 * t.box <= t.room && 3 * t.box > t.room)).toBe(true);
  });
});

// LEARN-OFF-M: Learn has no tile on Profile, whatever the switch says: with it on, Learn opens from the You list only.
it.each([[false], [true]])('learnHub %s: Profile has its three tiles, its rows and nothing that says Learn', async (on) => {
  jest.replaceProperty(featureFlags, 'learnHub', on);
  const root = await page();
  expect(placed(root, 390, 1).map((t) => t.label)).toEqual(['Settings', 'My report', 'Shortcuts']);
  const said = all(root).flatMap((n) => [text(n), n.props?.accessibilityLabel, n.props?.accessibilityHint])
    .filter((w): w is string => typeof w === 'string');
  expect(said.filter((w) => /learn|lesson|course/i.test(w))).toEqual([]);
  expect(said).toContain('Edit personal info');
});

it('the look of a tile is as it was: height, padding, border and corner', async () => {
  const root = await page();
  const tile = all(root).find((n) => n.props?.accessibilityLabel === 'Settings') as Node;
  expect(flat(tile)).toMatchObject({
    minHeight: 88, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card,
    alignItems: 'flex-start', justifyContent: 'space-between',
  });
  const grid = all(root).find((n) => flat(n).flexWrap === 'wrap' && all(n).includes(tile)) as Node;
  // SETTINGS-C-M: 36 pt to the next title as before; the page body's own gap gives 24 of it now.
  expect(flat(grid)).toMatchObject({ flexDirection: 'row', justifyContent: 'space-between', rowGap: 12, marginBottom: 12 });
});
