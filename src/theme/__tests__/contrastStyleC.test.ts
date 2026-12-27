// Style C v2 (MOCK-C1V2 index-v2 sections 4-5): every new text and chart pair
// clears WCAG 2.x in light and dark. Text needs 4.5:1 (1.4.3); chart marks and
// rings need 3:1 (1.4.11). The table matches src/theme/README.md.
import { brand, colors, lightTokens, darkTokens, type SemanticTokens } from '../tokens';

function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const TEXT = 4.5;
const MARK = 3;

const pairs = (t: SemanticTokens): Array<[string, string, string, number]> => [
  ['masthead, secondary text', t.textOnMastheadMuted, t.surface.masthead, TEXT],
  ['masthead, primary text', t.textOnAccent, t.surface.masthead, TEXT],
  ['masthead, leaf text, done arcs and today ring', t.data.leaf, t.surface.masthead, TEXT],
  ['masthead, missed ring and number', t.data.missedOnDark, t.surface.masthead, TEXT],
  ['masthead, gold label and star', t.data.peak, t.surface.masthead, TEXT],
  ['masthead, planned arcs and rings', t.data.plannedOnDark, t.surface.masthead, MARK],
  ['weight trend', t.data.trend, t.surface.masthead, MARK],
  ['weight trend across range', t.data.trend, t.data.range, MARK],
  ['weight reading', t.data.weighIn, t.surface.masthead, MARK],
  ['weight reading across range', t.data.weighIn, t.data.range, MARK],
  ['weight goal label', t.data.goal, t.surface.masthead, TEXT],
  ['weight goal across range', t.data.goal, t.data.range, MARK],
  ['weight pending ring', t.data.pending, t.surface.masthead, MARK],
  ['weight empty frame', t.data.frameOnDark, t.surface.masthead, MARK],
  ['weight touch chip', colors.ink, t.textOnAccent, TEXT],
  ['masthead, error card edge', colors.warningBg, t.surface.masthead, MARK],
  ['masthead, effort 3-4 fill', t.data.fern, t.surface.masthead, MARK],
  ['error card title', colors.ink, colors.warningBg, TEXT],
  ['error card body', colors.charcoal, colors.warningBg, TEXT],
  ['error card border', colors.warningInk, colors.warningBg, MARK],
  ['food limits note, words', colors.ink, colors.limitsBg, TEXT],
  ['food limits note, icon', colors.warningInk, colors.limitsBg, MARK],
  ['forest band, primary text', t.textOnAccent, t.surface.forestBand, TEXT],
  ['forest band, secondary text', t.textOnMastheadMuted, t.surface.forestBand, TEXT],
  ['forest band, rest ring and done chip check', t.data.leaf, t.surface.forestBand, MARK],
  ['forest band, chip border', t.surface.forestBandLine, t.surface.forestBand, MARK],
  ['forest band, gold', t.data.peak, t.surface.forestBand, MARK],
  ['sage, primary text', t.textPrimary, t.surface.sage, TEXT],
  ['sage, secondary text', t.textMuted, t.surface.sage, TEXT],
  ['sage, accent text', t.accentText, t.surface.sage, TEXT],
  ['sage, done disc and up icon', t.data.forest, t.surface.sage, MARK],
  ['sage, sparkline', t.data.moss, t.surface.sage, MARK],
  ['sage, planned border', t.data.planned, t.surface.sage, MARK],
  ['sage, gold point outline', t.data.peakInk, t.surface.sage, MARK],
  ['check on leaf, effort 1-2', colors.ink, t.data.leaf, TEXT],
  ['effort 3-4', colors.ink, t.data.fern, TEXT],
  ['effort 5-6', t.textOnAccent, t.data.moss, TEXT],
  ['effort 7-8, check on a done disc', t.textOnAccent, t.data.forest, TEXT],
  ['effort 9-10', t.textOnAccent, t.data.deep, TEXT],
  ['progress fill on track', t.data.forest, t.data.trackLight, MARK],
  ['loading, disabled Start label', t.textOnDisabled, t.disabledBg, TEXT],
  ...([['bgPrimary', t.bgPrimary], ['bgSurface', t.bgSurface]] as const).flatMap(([n, bg]): Array<[string, string, string, number]> => [
    [`${n}, missed number`, t.data.missed, bg, TEXT],
    [`${n}, done arcs, discs and selected ring`, t.data.forest, bg, MARK],
    [`${n}, moss lines, dots and chip edges`, t.data.moss, bg, MARK],
    [`${n}, planned arcs and rings`, t.data.planned, bg, MARK],
    [`${n}, star outline`, t.data.peakInk, bg, MARK],
  ]),
];

// FIX718B R1: each mark the picked C1 v2 design draws has a supported,
// contrast-safe path on the surface where the design draws it. One row per part
// role and ground (StyleCMarks.tsx header): light ground on the page and white
// and sage cards; the on-dark roles on the masthead (Today, Summary, the History
// "This week" card, the Best ever and star tiles); the leaf ring alone on the
// rest band, where planned (2.89) and the missed number (4.19) are not drawn.
type Role = readonly [string, string, number];
const parts = (t: SemanticTokens): Array<[string, string, string, number]> => {
  const light: Role[] = [
    ['done disc, arc and today ring', t.data.forest, MARK], ['planned ring and arc', t.data.planned, MARK],
    ['missed ring and number', t.data.missed, TEXT], ['today and planned number', t.textPrimary, TEXT],
    ['rest number', t.textMuted, TEXT], ['star outline', t.data.peakInk, MARK],
  ];
  const dark: Role[] = [
    ['done disc, arc and today ring', t.data.leaf, MARK], ['planned ring and arc', t.data.plannedOnDark, MARK],
    ['missed ring and number', t.data.missedOnDark, TEXT], ['today and planned number', t.textOnAccent, TEXT],
    ['rest number', t.textOnMastheadMuted, TEXT], ['star fill and outline', t.data.peak, MARK],
  ];
  const grounds: Array<[string, string, Role[]]> = [
    ['page', t.bgPrimary, light], ['white card', t.bgSurface, light], ['sage card', t.surface.sage, light],
    ['masthead', t.surface.masthead, dark], ['rest band', t.surface.forestBand, [['leaf ring', t.data.leaf, MARK]]],
  ];
  return grounds.flatMap(([ground, bg, roles]) => roles.map(([role, fg, min]): [string, string, string, number] => [`${ground}, ${role}`, fg, bg, min]));
};

describe.each<[string, SemanticTokens]>([['light', lightTokens], ['dark', darkTokens]])('Style C v2 contrast, %s', (_scheme, t) => {
  it.each(pairs(t))('%s', (_pair, fg, bg, min) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
  it.each(parts(t))('parts: %s', (_pair, fg, bg, min) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

// Light only: charcoal is light-ground ink (dark uses textMuted), and deep on
// the dark page (1.34) and missed on the white disc (2.58) wait for the owner's dark review (theme README).
it.each<[string, string, string, number]>([
  ['charcoal cue text on sage', colors.charcoal, lightTokens.surface.sage, TEXT],
  ['food limits note, Try again', lightTokens.accentText, colors.limitsBg, TEXT],
  ['up-next card, foods and days', colors.charcoal, colors.nextCard, TEXT],
  ['up-next card, before a workout', lightTokens.textMuted, colors.nextCard, TEXT],
  ['up-next card, links', lightTokens.accentText, colors.nextCard, TEXT],
  ['charcoal legend and history labels on the page', colors.charcoal, lightTokens.bgPrimary, TEXT],
  ['effort 9-10 fill on the page', lightTokens.data.deep, lightTokens.bgPrimary, MARK],
  ['missed ring on the white disc of the open day', lightTokens.data.missed, lightTokens.textOnAccent, MARK],
])('light: %s', (_pair, fg, bg, min) => {
  expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
});

it('keeps the index-v2 section 4 light values', () => {
  expect(lightTokens.surface).toEqual({ masthead: '#1C3023', forestBand: '#2C4A36', forestBandLine: '#A8B2A6', sage: '#E0EBE4', sageLine: '#C9D8CD' });
  expect(lightTokens.textOnMastheadMuted).toBe('#B8CCBF');
  expect(lightTokens.data).toEqual({
    leaf: '#A3C46A', fern: '#7FA653', moss: '#4E7A3F', forest: '#2C4A36', deep: '#1C3023', peak: '#D4B96B',
    peakInk: '#6B4F1A', planned: '#857F75', plannedOnDark: '#6E9479', missed: '#6B675F', missedOnDark: '#B1A89F',
    trackLight: '#E6DFD3',
    trend: '#A3C46A', range: '#3A5C46', weighIn: '#B8CCBF', goal: '#D4B96B',
    frameOnDark: '#6E9479', pending: '#A3C46A',
  });
});

it.each([lightTokens, darkTokens])('keeps all six weight roles as aliases', (t) => {
  expect(t.data.trend).toBe(t.data.leaf);
  expect(t.data.pending).toBe(t.data.trend);
  expect(t.data.range).toBe(brand[500]);
  expect(t.data.weighIn).toBe(t.textOnMastheadMuted);
  expect(t.data.goal).toBe(t.data.peak);
  expect(t.data.frameOnDark).toBe(t.data.plannedOnDark);
});
