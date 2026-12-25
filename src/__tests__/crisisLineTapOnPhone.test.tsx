/**
 * LO round 1 on CRISIS-LINE-CALL-M: does a finger on the drawn number open that number on a phone?
 * jest and a browser hand a press straight to the link. A phone looks up the letter under the finger first, and
 * react-native 0.85.3 does that without the Text's own padding and border: the words are drawn at the content frame's
 * origin (RCTTextLayoutManager.mm, drawGlyphsForGlyphRange atPoint:frame.origin), the letter is looked up at the bare
 * point (characterIndexForPoint:point). Android's ReactTextView.reactTagForTouch does the same. So inside a Text that has
 * padding the place that can be pressed lies above and left of the words. `under` is that lookup, for the app's Inter.
 * So the edge, the room, the ground and the corners of a line stand on a View around it (nothing moved: it is laid out by
 * the phone's own engine beside the old way), and the last case searches src, so a new place with room of its own is red.
 * No call is made: Linking.openURL is replaced.
 */
import React from 'react';
import { readFileSync, readdirSync } from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { AccessibilityInfo, Alert, Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { drawnText } from '../testSupport/crisisCall';
import { buildPhoneLayout, phoneLayout, removePhoneLayout } from '../testSupport/phoneLayout';

jest.mock('../services/api', () => ({
  __esModule: true,
  default: { post: jest.fn(async () => { throw new Error('offline'); }), get: jest.fn(async () => { throw new Error('offline'); }), delete: jest.fn() },
}));
jest.mock('../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, getAllKeys: async () => [], set: async () => undefined, delete: async () => undefined };
  return { ...jest.requireActual('../storage/mmkv'), cacheStorage: store, prefsStorage: store };
});
jest.mock('../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../lib/analytics', () => ({ ...jest.requireActual('../lib/analytics'), track: jest.fn(), capture: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => jest.requireActual('../lib/userCache').readUserCacheSync() }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [] }) }));
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientPathCopilot: true, romanChat: true } };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => undefined,
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { FormerCoachSheet } from '../components/community/FormerCoach';
import SafetyMenu from '../components/community/SafetyMenu';
import JoinCoachState from '../components/coachless/JoinCoachState';
import { ReportMessageSheet } from '../components/messaging/ReportMessageSheet';
import ClientPathCopilotScreen from '../screens/client/ClientPathCopilotScreen';
import MessagesInboxScreen from '../screens/client/MessagesInboxScreen';
import CommunitySafetyScreen from '../screens/community/CommunitySafetyScreen';
import { communitySafetyApi, COMMUNITY_GUIDELINES } from '../api/communitySafetyApi';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { ThemeContext } from '../theme/ThemeProvider';
import { darkTokens } from '../theme/tokens';

type View = Awaited<ReturnType<typeof render>>;
type Part = ReturnType<View['getByTestId']>;
let dark = false;
/** The app's own theme, light as it opens; dark is the same with the dark tokens (as in broadcastsLook.test.tsx). */
function InTheme({ children }: { children: React.ReactElement }) {
  const theme = React.useContext(ThemeContext);
  const night = { ...theme, colorScheme: 'dark' as const, semanticColors: darkTokens, colors: { ...theme.colors, textPrimary: darkTokens.textPrimary } };
  return <ThemeContext.Provider value={dark ? night : theme}>{children}</ThemeContext.Provider>;
}
const draw = (page: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><InTheme>{page}</InTheme></QueryClientProvider>);
const press = (part: Part) => act(async () => { await fireEvent.press(part); });
const noop = () => undefined;
const GUIDE = COMMUNITY_GUIDELINES[COMMUNITY_GUIDELINES.length - 1];

/** What stood on the line's own Text before, value for value: a report sheet's box, and the ink edge of Roman's lines. */
const SHEET = {
  overflow: 'hidden', borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, marginTop: 10, backgroundColor: '#EEF4E2', borderColor: '#D3E2B8',
};
const EDGE = { borderLeftWidth: 2, paddingLeft: 12, borderLeftColor: '#1A1A18' };

/** Each place, how wide it is on a phone 390 points wide (its box with it), the part that says the line, and its box. */
const PLACES: [place: string, wide: number, open: () => Promise<Part>, box?: Record<string, unknown>][] = [
  ['Your path without a coach', 342, async () => (await draw(<ClientPathCopilotScreen />)).getByTestId('copilot-coach-lock-crisis')],
  ['Community safety', 324, async () => (await draw(<CommunitySafetyScreen />)).findByText(GUIDE)],
  ['Roman without a coach', 342, async () => (await draw(<JoinCoachState title="Roman" body="Words" roman />)).getByTestId('join-coach-state-crisis'), EDGE],
  ['Messages without a coach', 306, async () => (await draw(<MessagesInboxScreen navigation={{ navigate: noop } as never} />)).getByTestId('inbox-crisis'), EDGE],
  ['the community report sheet', 350, async () => {
    const v = await draw(<SafetyMenu targetType="post" targetId="p-1" authorUserId="other-1" authorName="Sam" viewerUserId="me-1" testID="sm" />);
    await press(v.getByTestId('sm'));
    await press(v.getByTestId('sm-report'));
    return v.getByTestId('sm-emergency');
  }, { ...SHEET, marginBottom: 4 }],
  ['the former coach\'s sheet', 346, async () => {
    const v = await draw(<FormerCoachSheet visible name="Maya" coachId="c-1" reportMessageId="m-1" onClose={noop} onBlocked={noop} />);
    await press(v.getByTestId('former-sheet-report'));
    return v.getByText(GUIDE);
  }, { ...SHEET, marginBottom: 4 }],
  ['the report sheet of Roman\'s chat', 350, async () => {
    const v = await draw(<ReportMessageSheet visible look="roman" messagePreview="Words" onSubmit={async () => undefined} onClose={noop} />);
    await press(v.getByLabelText('Violence or threats'));
    return v.getByTestId('report-emergency-note');
  }, SHEET],
];

/** Inter Regular's letter widths, for a size of 2048 (Inter_400Regular.ttf, hmtx). */
const WIDE: Record<number, string> = {
  576: ' ', 1319: '&', 590: ',.', 833: '1', 1267: '8', 1270: '9', 1496: 'C', 550: 'I', 1158: 'L', 1318: 'R', 1314: 'S', 1322: 'T', 1150: 'a',
  1170: 'c', 1254: 'dp', 1194: 'e', 758: 'f', 1256: 'g', 1211: 'hu', 496: 'il', 1794: 'm', 1210: 'n', 1228: 'o', 771: 'r', 1081: 's', 670: 't', 1118: 'x', 1151: 'y',
};
const letterWide = (c: string) => Number(Object.keys(WIDE).find((w) => WIDE[Number(w)].includes(c)) ?? NaN) / 2048;

/** react-native's lookup as installed: with no word of the frame's origin, padding and border are not taken off the point. */
const native = readFileSync(path.join(path.dirname(require.resolve('react-native/package.json')), 'ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTTextLayoutManager.mm'), 'utf8');
const lookup = native.slice(native.indexOf('getEventEmitterWithAttributeString'), native.indexOf('getRectWithAttributedString'));
const takesInsetsOff = /frame\.origin/.test(lookup);

const inset = (style: Record<string, number | undefined>, side: 'Left' | 'Right' | 'Top' | 'Bottom') => {
  const axis = side === 'Left' || side === 'Right' ? 'paddingHorizontal' : 'paddingVertical';
  return (style[`padding${side}`] ?? style[axis] ?? style.padding ?? 0) + (style[`border${side}Width`] ?? style.borderWidth ?? 0);
};

/** What the phone finds under a finger in the middle of `digits` (their nth time in the line): the link's words, or null. */
function under(line: Part, wide: number, digits: string): Part | null {
  const text = drawnText(line);
  const style = StyleSheet.flatten(line.props.style) as Record<string, number>;
  const [left, top] = [inset(style, 'Left'), inset(style, 'Top')];
  const room = wide - left - inset(style, 'Right');
  const width = (s: string) => [...s].reduce((sum, c) => sum + letterWide(c) * style.fontSize, 0);
  const rows: { from: number; to: number }[] = [];
  for (const m of text.matchAll(/\S+\s*/g)) {
    const row = rows[rows.length - 1];
    if (row && width(text.slice(row.from, m.index + m[0].trimEnd().length)) <= room) row.to = m.index + m[0].length;
    else rows.push({ from: m.index, to: m.index + m[0].length });
  }
  const at = text.lastIndexOf(digits);
  const n = rows.findIndex((r) => at >= r.from && at < r.to);
  // Where the eye sees the middle of the digits, from the corner of the Text.
  const x = left + width(text.slice(rows[n].from, at)) + width(digits) / 2;
  const y = top + (n + 0.5) * style.lineHeight;
  // Where the phone looks for a letter.
  const [px, py] = takesInsetsOff ? [x - left, y - top] : [x, y];
  const row = rows[Math.min(rows.length - 1, Math.floor(py / style.lineHeight))];
  let index = row.from;
  while (index < row.to - 1 && width(text.slice(row.from, index + 1)) < px) index += 1;
  let from = 0;
  for (const child of line.children) {
    const words = typeof child === 'string' ? child : drawnText(child as Part);
    if (index < from + words.length) return typeof child === 'string' ? null : (child as Part);
    from += words.length;
  }
  return null;
}

let openURL: jest.SpyInstance;
let alert: jest.SpyInstance;
let now = Date.now();
beforeEach(async () => {
  now += 60_000; // past the guard against a quick second tap
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  openURL = jest.spyOn(Linking, 'openURL').mockReset().mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockReset().mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(communitySafetyApi, 'getSafetyInfo').mockRejectedValue(new Error('offline'));
  jest.spyOn(communitySafetyApi, 'listBlocks').mockResolvedValue([]);
  jest.spyOn(communitySafetyApi, 'listNotices').mockResolvedValue({ notices: [], unread_count: 0 });
  await setUserCache({ id: 'me-1', email: 'me@example.test', firstName: 'Dana', role: 'student' } as never);
});
afterEach(async () => {
  dark = false;
  jest.restoreAllMocks();
  await clearUserCache();
});

describe.each(PLACES)('%s, a phone 390 points wide, normal text', (_place, wide, open) => {
  it('a finger in the middle of 911 opens tel:911', async () => {
    const link = under(await open(), wide, '911');
    alert.mockClear();
    if (link) await press(link);
    expect({ opened: openURL.mock.calls.map(([url]) => url), asked: alert.mock.calls.map(([, , b]) => (b as { text: string }[]).map((x) => x.text)) })
      .toEqual({ opened: ['tel:911'], asked: [] });
  });

  it('a finger in the middle of 988 asks Call 988 or Text 988', async () => {
    const link = under(await open(), wide, '988');
    alert.mockClear();
    if (link) await press(link);
    expect({ opened: openURL.mock.calls.map(([url]) => url), asked: alert.mock.calls.map(([, , b]) => (b as { text: string }[]).map((x) => x.text)) })
      .toEqual({ opened: [], asked: [['Call 988', 'Text 988', 'Cancel']] });
  });
});

it('in the dark look the two sheets that have one keep their edge and ground on the View, and the light ink on the line', async () => {
  dark = true;
  const seen: Record<string, unknown> = {};
  for (const [place, , open] of PLACES.filter(([name]) => /the (community report sheet|report sheet of)/.test(name))) {
    const line = await open();
    const [box, words] = [line.parent as Part, line].map((part) => StyleSheet.flatten(part.props.style) as Record<string, unknown>);
    seen[place] = [box.borderColor, box.backgroundColor, words.color];
  }
  expect(seen).toEqual({
    'the community report sheet': [darkTokens.border, undefined, darkTokens.textPrimary],
    'the report sheet of Roman\'s chat': [darkTokens.border, darkTokens.bgSurface, darkTokens.textPrimary],
  });
});

describe('the box of a line', () => {
  beforeAll(buildPhoneLayout, 300000);
  afterAll(removePhoneLayout);

  it.each(PLACES.filter(([, , , box]) => box))('%s: the same box on a View around the line, which is no part of its own to a screen reader', async (_place, _wide, open, box) => {
    const line = await open();
    const around = line.parent as Part;
    expect([around.type, StyleSheet.flatten(around.props.style)]).toEqual(['View', box]);
    for (const told of ['accessible', 'accessibilityLabel', 'accessibilityRole']) expect(around.props[told]).toBeUndefined();
    expect(line.props.accessibilityLabel).toContain('call 9 1 1');
    // Laid out by the phone's engine beside the Text that had it all on itself: as wide, as high, in the same place.
    const words = { ...StyleSheet.flatten(line.props.style), fontFamily: 'Inter_400Regular' };
    const { maxFontSizeMultiplier } = line.props;
    const now = { type: 'View', props: { style: box }, children: [{ type: 'Text', props: { style: words, maxFontSizeMultiplier }, children: line.children }] };
    const was = { type: 'Text', props: { style: { ...words, ...box }, maxFontSizeMultiplier }, children: line.children };
    for (const width of [272, 306, 324, 350, 392]) {
      for (const textSize of [1, 1.3, 2, 3.1]) {
        const [a, b] = [now, was].map((part) => phoneLayout({ type: 'View', props: { style: { width } }, children: [part] }, textSize).get(part));
        expect({ width, textSize, x: a?.x, y: a?.y, wide: a?.width, high: a?.height }).toEqual({ width, textSize, x: b?.x, y: b?.y, wide: width, high: b?.height });
      }
    }
  });
});

const src = path.join(__dirname, '..');
const all = <T extends ts.Node>(root: ts.Node, is: (node: ts.Node) => node is T): T[] => {
  const found: T[] = [];
  const look = (node: ts.Node): void => { if (is(node)) found.push(node); node.forEachChild(look); };
  look(root);
  return found;
};
/** The names a style sets, in every branch and by every name it goes through. What cannot be read is told, never passed. */
function sets(style: ts.Expression, file: ts.SourceFile): string[] {
  const each = (parts: readonly ts.Expression[]) => parts.flatMap((part) => sets(part, file));
  const unread = [`cannot read ${style.getText(file)}`];
  if (ts.isArrayLiteralExpression(style)) return each(style.elements);
  if (ts.isConditionalExpression(style)) return each([style.whenTrue, style.whenFalse]);
  if (ts.isBinaryExpression(style)) return each(style.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? [style.right] : [style.left, style.right]);
  if (ts.isObjectLiteralExpression(style)) return style.properties.flatMap((p) => (ts.isSpreadAssignment(p) ? sets(p.expression, file) : [p.name.getText(file).replace(/['"]/g, '')]));
  if (/^(null|undefined|false)$/.test(style.getText(file))) return [];
  if (ts.isIdentifier(style)) {
    const made = all(file, ts.isVariableDeclaration).filter((d) => d.name.getText(file) === style.text).flatMap((d) => d.initializer ?? []);
    return made.length ? each(made) : unread;
  }
  if (!ts.isPropertyAccessExpression(style) || !ts.isIdentifier(style.expression)) return unread;
  const [from, name] = [style.expression.text, style.name.text];
  const brought = all(file, ts.isImportDeclaration).find((d) => all(d, ts.isImportSpecifier).some((x) => x.name.text === from));
  if (brought) {
    const home = require(path.resolve(path.dirname(file.fileName), (brought.moduleSpecifier as ts.StringLiteral).text)) as Record<string, Record<string, object> | undefined>;
    const given = home[from]?.[name];
    return given ? Object.keys(given) : unread;
  }
  const made = all(file, ts.isPropertyAssignment).filter((p) => p.name.getText(file) === name).map((p) => p.initializer);
  return made.length ? each(made) : unread;
}

it('no Text that holds a number to press has padding or a border of its own', async () => {
  const own: string[] = [];
  for (const [place, , open] of PLACES) {
    const line = await open();
    expect(within(line).getAllByRole('link')).toHaveLength(2);
    const style = StyleSheet.flatten(line.props.style) as Record<string, number>;
    const [left, top] = [inset(style, 'Left'), inset(style, 'Top')];
    if (left || top) own.push(`${place}: ${left} left, ${top} top`);
  }
  // Every place in the source, each in all its looks. Lede is the app's own Text; Roman without a coach above draws it.
  let places = 0;
  for (const name of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(name) || /__tests__|__fixtures__|testSupport|\.test\.|crisisDial\.tsx$/.test(name)) continue;
    const code = readFileSync(path.join(src, name), 'utf8');
    if (!code.includes('crisisWords(')) continue;
    const file = ts.createSourceFile(path.join(src, name), code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    for (const call of all(file, ts.isCallExpression).filter((c) => c.expression.getText(file) === 'crisisWords')) {
      places += 1;
      const at = `${name}:${file.getLineAndCharacterOfPosition(call.getStart(file)).line + 1}`;
      const text = ts.isJsxSpreadAttribute(call.parent) ? call.parent.parent.parent : null;
      if (!text || !(ts.isJsxSelfClosingElement(text) || ts.isJsxOpeningElement(text)) || !/^(Text|Lede)$/.test(text.tagName.getText(file))) {
        own.push(`${at} is not on a Text`);
        continue;
      }
      const style = text.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(file) === 'style')?.initializer;
      const names = style && ts.isJsxExpression(style) && style.expression ? sets(style.expression, file) : style ? ['cannot read its style'] : [];
      const bad = [...new Set(names)].filter((n) => /^(padding|border|cannot)/.test(n));
      if (bad.length) own.push(`${at} ${bad.join(', ')}`);
    }
  }
  expect(own).toEqual([]);
  expect(places).toBeGreaterThan(10); // a search that finds nothing proves nothing
});
