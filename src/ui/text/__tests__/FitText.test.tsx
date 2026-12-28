/**
 * HOME-NUMBERS-M: a number, an amount or a name keeps the size its design gives it, and what is too long for its place
 * gets a smaller one that the app works out, never one the phone picks (an iPhone drew such numbers at 4 to 6 pt). Nothing here
 * can draw: the words are measured from the font files the app ships, and the places from the pages' own measures.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet, type TextStyle } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import CoachLtvDashboard, { type LtvMetrics } from '../../../components/command-center/CoachLtvDashboard';
import CreditStatementCard from '../../../components/coach/credits/CreditStatementCard';
import HomeDial from '../../../components/home/rings/HomeDial';
import HomeTile from '../../../components/home/rings/HomeTile';
import BodyNumbers from '../../../components/progress/BodyNumbers';
import { WeekBlock } from '../../../screens/client/copilot/WeekBlock';
import { EarningsHero, StatRow } from '../../../screens/coach/command-center/CoachHomeSections';
import { DayRing, MiniTile } from '../../../screens/coach/home-v11/HomeParts';
import { setPhoneLetters } from '../FitText';

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const FONTS = path.dirname(require.resolve('@expo-google-fonts/inter/package.json')) + '/..';
/** How wide a letter is, in parts of its size, read from the font file (its cmap and hmtx tables). */
const font = (file: string) => {
  const b = fs.readFileSync(path.join(FONTS, file));
  const at: Record<string, number> = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) at[b.toString('ascii', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const map = [...Array(b.readUInt16BE(at.cmap + 2)).keys()].map((i) => at.cmap + b.readUInt32BE(at.cmap + 8 + i * 8)).find((x) => b.readUInt16BE(x) === 4)!;
  const n = b.readUInt16BE(map + 6);
  const last = b.readUInt16BE(at.hhea + 34) - 1;
  return (ch: string): number => {
    const code = ch.charCodeAt(0);
    let i = 0;
    while (code > b.readUInt16BE(map + 14 + i)) i += 2;
    const offset = b.readUInt16BE(map + 16 + 3 * n + i);
    const id = offset ? b.readUInt16BE(map + 16 + 3 * n + i + offset + 2 * (code - b.readUInt16BE(map + 16 + n + i))) : code;
    const glyph = (id + b.readInt16BE(map + 16 + 2 * n + i)) & 0xffff;
    return b.readUInt16BE(at.hmtx + 4 * Math.min(glyph, last)) / b.readUInt16BE(at.head + 18);
  };
};
const FILES: Record<string, (ch: string) => number> = {
  CormorantGaramond_400Regular: font('cormorant-garamond/400Regular/CormorantGaramond_400Regular.ttf'),
  CormorantGaramond_500Medium: font('cormorant-garamond/500Medium/CormorantGaramond_500Medium.ttf'),
  Inter_400Regular: font('inter/400Regular/Inter_400Regular.ttf'),
  Inter_500Medium: font('inter/500Medium/Inter_500Medium.ttf'),
  Inter_600SemiBold: font('inter/600SemiBold/Inter_600SemiBold.ttf'),
};

interface Node { type: string; props: { style?: TextStyle; numberOfLines?: number; maxFontSizeMultiplier?: number }; children: (Node | string)[] | null }
const flat = (n: Node): TextStyle => StyleSheet.flatten(n.props.style) ?? {};
const words = (n: Node): string => (n.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
/** APP-OPENS-M-2: the app's letters did not come, so a phone draws its own, which are no wider than Inter. */
let phoneLetters = false;
afterEach(() => { phoneLetters = false; setPhoneLetters(false); });
/** How wide a phone draws this line, with the texts inside it. */
const drawn = (n: Node, scale: number): number => (n.children ?? []).reduce<number>((sum, c) => {
  if (typeof c !== 'string') return sum + drawn(c, scale);
  const { fontFamily, fontSize = 14, letterSpacing = 0, textTransform } = flat(n);
  const wide = FILES[(phoneLetters ? undefined : fontFamily) ?? 'Inter_600SemiBold']; // no family: the phone's own font, narrower than Inter
  return [...(textTransform === 'uppercase' ? c.toUpperCase() : c)].reduce((w, ch) => w + (wide(ch) * fontSize + letterSpacing) * scale, sum);
}, 0);
const all = (n: Node | string): Node[] => (typeof n === 'string' ? [] : [n, ...(n.children ?? []).flatMap(all)]);

const noop = (): void => undefined;
const dial = (value: string, unit: string) => <HomeDial label="Calories" view={{ value, unit, sub: '9,999 of 9,999', progress: 0.5 }} onPress={noop} accessibilityLabel="Calories" testID="d" />;
const tile = (value: string, small: string) => <HomeTile label="Fasting" view={{ value, small, sub: '', progress: null }} onPress={noop} testID="t" />;
const month = { kind: 'ok', summary: { currency: 'usd', changeCents: null, totals: { netCents: 1234567800, chargeCount: 3 } } } as unknown as React.ComponentProps<typeof EarningsHero>['state'];
const ltv = {
  mrr_cents: 50000000, mrr_label: '$500,000', mrr_30d_ago_cents: 50000000, mrr_trend: 'flat', active_client_count: 40, churn_rate_pct: 0, net_revenue_retention_pct: 100,
  revenue_per_client_month_label: '$12,345', is_new_rpcm_record: true, estimated_ltv_label: '$123,456', avg_client_lifespan_months: 10, zero_churn_streak_months: 0,
  projected_annual_revenue_label: '$6M', all_time_peak_rpcm_label: '$12,345', ltv_cac_ratio: null, nrr_is_stub: false, currency: 'usd',
  next_milestone: { clients_needed: 3, mrr_target_cents: 60000000, mrr_target_label: '$600,000' },
} as unknown as LtvMetrics;
const cells = (n: number, value: string) => Array.from({ length: n }, (_, i) => ({ key: `${i}`, label: 'Now', value, testID: `c${i}` }));
const week = { number: 3, coach: 'Ana', target: { kcal: 9999, changedAt: null }, workouts: { done: 10, total: 12 }, lastCheckIn: '2026-10-28' } as unknown as React.ComponentProps<typeof WeekBlock>['week'];

/** The longest true values, the text they stand in, the width of that place (from the page's own measures; none: the text may
 * wrap there), and whether all of it has the designed size on a phone 390 and 440 wide. */
const PLACES: [name: string, el: () => React.ReactElement, line: string, room: (w: number, scale: number) => number | null, whole: boolean][] = [
  ['the food ring', () => dial('9,999', 'kcal left'), '9,999', () => 72, true],
  ['the words in the ring', () => dial('9,999', 'kcal left'), 'kcal left', () => 72, true],
  ['the week ring', () => dial('10 of 12', 'workouts'), '10 of 12', () => 72, false],
  ['a ring without its source', () => dial('Connect', ''), 'Connect', () => 72, true],
  ['the name under a ring', () => dial('9,999', 'kcal left'), 'Calories', (w) => (w - 48) * 0.33, true],
  ['the protein tile', () => tile('88 g', 'of 165'), '88 g of 165', (w) => (w - 60) / 2 - 30, true],
  ['the protein tile, at its longest', () => tile('1,234 g', 'of 1,250'), '1,234 g of 1,250', (w) => (w - 60) / 2 - 30, false],
  ['the water tile', () => tile('128', 'of 128 oz'), '128 of 128 oz', (w) => (w - 60) / 2 - 30, true],
  ['the water tile in ml', () => tile('\u2248 3,785', 'of 3,785 ml'), '\u2248 3,785 of 3,785 ml', (w) => (w - 60) / 2 - 30, false],
  ["the coach's day", () => <MiniTile value="1,234" label="active" />, '1,234', (w) => (w - 58) / 2 - 24, true],
  ["the coach's ring", () => <DayRing ring={{ key: 'replies', label: 'Replies', done: 112, of: 140 } as never} />, '112/140', () => 34, false],
  ["the coach's month", () => <EarningsHero state={month} now={new Date('2026-12-24T12:00:00Z')} onRetry={noop} />, '$12,345,678', (w) => w - 48, true],
  ["the coach's three numbers", () => <StatRow cells={cells(3, '1,234')} />, '1,234', (w) => (w - 48) / 3 - 12, true],
  ['an amount for a client a month, a record', () => <CoachLtvDashboard apiGet={async () => ({ data: ltv })} inlineMode />, '$12,345', (w, scale) => (w - 60) / 2 - 24 - (24 + 53 * Math.min(scale, 1.15)), false],
  ['the credit card', () => <CreditStatementCard budget={{ used_displayed_cents: 123456, total_displayed_cents: 500099, pct_used: 25, period_end: '2026-12-31' }} />, '$1,234.56 / $5,000.99', (w) => w - 96, false],
  ['four body numbers', () => <BodyNumbers cells={cells(4, '1,234.5')} />, '1,234.5', (w) => (w - 48) / 4 - 8, false],
  ['the change of a weight', () => <BodyNumbers cells={cells(4, '\u221213.5')} />, '\u221213.5', (w) => (w - 48) / 4 - 8, true],
  ['the week with a coach', () => <WeekBlock week={week} compact={false} />, '9,999', (w, scale) => {
    const page = w - (w < 375 ? 32 : 40);
    if (scale < 1.2) return Math.max(96, (page - 16) / 3) - 22;
    return w / scale < 200 ? null : page * 0.48 - 22;
  }, true],
];

describe.each(PLACES)('%s', (_name, el, line, room, whole) => {
  const show = async (width: number, fontScale: number): Promise<Node> => {
    Object.assign(mockWindow, { width, fontScale });
    const view = await render(el());
    let found: Node | undefined;
    await waitFor(() => { found = all(view.toJSON() as unknown as Node).find((n) => n.type === 'Text' && words(n) === line); expect(found).toBeTruthy(); });
    await view.unmount();
    return found!;
  };

  it.each([['the letters of the app', false], ['the letters of the phone', true]])('fits its place in %s on one line at every phone width and text size, at a size the app works out', async (_letters, own) => {
    phoneLetters = own;
    setPhoneLetters(own);
    for (const width of [320, 360, 390, 440]) {
      for (const fontScale of [0.85, 1, 1.15, 1.3, 2, 3.1]) {
        const n = await show(width, fontScale);
        expect(Object.keys(n.props)).not.toContain('adjustsFontSizeToFit');
        const place = room(width, fontScale);
        const share = place === null ? 1 : drawn(n, Math.min(fontScale, n.props.maxFontSizeMultiplier ?? fontScale)) / place;
        expect({ width, fontScale, fits: share <= 1, lines: n.props.numberOfLines }).toEqual({ width, fontScale, fits: true, lines: place === null ? undefined : 1 });
      }
    }
  });

  if (whole) {
    it('has the size the design gives it at 100% text, 390 and 440 wide', async () => {
      const wide = flat(await show(2000, 1));
      for (const width of [390, 440]) expect(flat(await show(width, 1))).toEqual(wide);
    });
  }
});

it('no text of the app asks the phone to pick its size: the pairing code may (it has no line height), and the volume chart on Android', () => {
  const src = path.join(__dirname, '../../..');
  const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
  const asks = files.flatMap((f) => (fs.readFileSync(path.join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    .match(/^\s*[^/\n]*(<Text\b[^\n]*)?\badjustsFontSizeToFit\b(=\{.*?\})?/gm) ?? []).map((l) => `${f.split(path.sep).join('/')}: ${l.trim()}`));
  expect(asks.filter((l) => !l.startsWith('ui/text/FitText.tsx')).sort()).toEqual([
    'components/coach/ExtensionPairingPanel.tsx: adjustsFontSizeToFit',
    "screens/client/WorkoutScreen.tsx: adjustsFontSizeToFit={Platform.OS === 'android'}",
  ]);
  expect(/\n {4}code: \{[^}]*\}/.exec(fs.readFileSync(path.join(src, 'components/coach/ExtensionPairingPanel.tsx'), 'utf8'))?.[0]).not.toContain('lineHeight');
});

describe('the part itself', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const part = () => require('../FitText') as typeof import('../FitText');
  const LETTERS = " 0123456789,.:/%$\u00a3\u20ac+-\u2013\u2014\u2248\u00b7'\u2019()&ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz\u2212";

  it.each(Object.keys(FILES))('%s: no letter is wider than the width it is counted with', (fontFamily) => {
    const short = [...LETTERS].filter((ch) => part().lineWidth([[ch, { fontFamily, fontSize: 100 }]]) < FILES[fontFamily](ch) * 100 - 0.05);
    expect(short).toEqual([]);
  });

  it('a letter it does not know counts as wide as its size, so the line is never too long', () => {
    expect(part().lineWidth([['\u0416', { fontFamily: 'Inter_400Regular', fontSize: 20 }]])).toBe(20);
  });

  // LS C1 of mobile#1324: Android draws a picture (emoji) 1.245 wide. Two in a name counted as 1 each and its end became "...".
  it.each([
    ['one', '\u{1F525}', 1],
    ['two', '\u{1F525}\u{1F4AA}', 2],
    ['an old one, drawn as a picture by itself', '\u2B50', 1],
    ['a heart, which a mark makes a picture', '\u2764\uFE0F', 1],
    ['a skin tone', '\u{1F4AA}\u{1F3FD}', 1],
    ['a flag of two letters', '\u{1F1FA}\u{1F1F8}', 1],
    ['two flags', '\u{1F1FA}\u{1F1F8}\u{1F1E9}\u{1F1EA}', 2],
    ['a flag spelled in tags', '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}', 1],
    ['a joined flag', '\u{1F3F3}\uFE0F\u200D\u{1F308}', 1],
    ['a family', '\u{1F469}\u200D\u{1F469}\u200D\u{1F467}', 1],
    ['a joined one with a skin tone', '\u{1F3CB}\u{1F3FD}\u200D\u2640\uFE0F', 1],
    ['a digit in a key', '7\uFE0F\u20E3', 1],
  ])('a picture counts as wide as it is drawn, whole: %s', (_what, text, pictures) => {
    for (const fontFamily of ['CormorantGaramond_400Regular', 'Inter_600SemiBold']) {
      const each = part().lineWidth([[text, { fontFamily, fontSize: 100 }]]) / pictures;
      expect(each).toBeGreaterThanOrEqual(124.5);
      expect(each).toBeLessThanOrEqual(131);
    }
    const spaced = (letterSpacing: number) => part().lineWidth([[`A${text}B`, { fontSize: 20, letterSpacing }]]);
    expect(spaced(1) - spaced(0)).toBeCloseTo(pictures + 2, 6);
  });

  it.each([
    "Sam's Strength Club", '$12,345.67', '7 of 12', '#1 & 2*', '\u00a9 Sam\u2122 \u00ae', '\u2192 \u2713 \u2605', 'E\u0301lan', '\uac15\ud55c \ud074\ub7fd', '\u0627\u0644\u0642\u0648\u0629',
    '\u{1D4E2}\u{1D4EA}\u{1D4F6}', '\u2640 \u2764', '',
  ])('a text without a picture counts sign by sign, as it always has: "%s"', (text) => {
    for (const fontFamily of ['CormorantGaramond_400Regular', 'Inter_400Regular']) {
      const style = { fontFamily, fontSize: 28, letterSpacing: 0.5 };
      expect(part().lineWidth([[text, style]])).toBeCloseTo([...text].reduce((w, ch) => w + part().lineWidth([[ch, style]]), 0), 6);
    }
  });

  it('a sign that is no picture by itself still counts as wide as its size', () => {
    const wide = [...'\u00a9\u00ae\u2122\u2192\u2713\u2605\u2640\u2764\u0416\uac15\u0627\u{1D4E2}'].filter((ch) => part().lineWidth([[ch, { fontFamily: 'Inter_400Regular', fontSize: 20 }]]) !== 20);
    expect(wide).toEqual([]);
  });

  it('shrinks letters and their spacing alike, never the line, so nothing on the page moves', async () => {
    const { FitText } = part();
    Object.assign(mockWindow, { width: 390, fontScale: 1 });
    const style = { fontFamily: 'Inter_400Regular', fontSize: 20, lineHeight: 26, letterSpacing: 1 };
    const view = await render(<FitText room={40} style={style} tail={[' of 12', { ...style, fontSize: 10 }]}>1,234</FitText>);
    const own = view.toJSON() as unknown as Node;
    const [a, b] = [flat(own), flat(own.children![1] as Node)];
    expect(a.fontSize).toBeLessThan(20);
    expect([a.letterSpacing! * 20, b.fontSize! * 2, a.lineHeight]).toEqual([expect.closeTo(a.fontSize!, 6), expect.closeTo(a.fontSize!, 6), 26]);
  });
});
