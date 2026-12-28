/**
 * Page colour guard (owner ruling 12-27, WHITE-PAGE-M, which replaces #203-E86, #203-E84, #203-E83 and #166-2).
 *
 * The owner chose the page colour: "Every page, everywhere - white background, not sand anymore". The page is #FFFDF8,
 * the white of bgSurface, swapped in everywhere at once. The token keeps its name, bone.
 * This guard fails if an earlier page colour comes back: the near-white of #166-2, the old tan of #203-E83, the earlier
 * cream of #203-E84 or the sand of #203-E86, anywhere under src/, docs/ or the root App test files, in any form:
 *   - hex, any case, with or without '#', 6-digit or 8-digit (alpha suffix)
 *   - rgb(r, g, b) / rgba(r, g, b, a), comma or space separated
 * app.json still holds the sand (the phone's splash and the Android icon fill) until the next app build: it is pinned
 * there, and the three colours before it stay banned in it.
 * Five files under docs/ held the old tan before it was the page, as records of what earlier renders measured (one of
 * them as a text colour, not the page). They are named below and keep it; nothing else may. The other three have no
 * such record: they are banned everywhere.
 * One use of the old tan is wanted, and it is no page (FOOD-C2-MATCH-M; the owner approved the goal pictures of 12-27 with
 * it): the ground of the Food day's up-next card. It stands once, as colors.nextCard in theme/tokens.ts, and one style reads it.
 * The guard also pins every place that paints the page, the status-bar band, the tab bar and text on forest fills to
 * the page white, so the page tokens can never drift apart; it holds the theme's body text colours to WCAG AA on it;
 * it lets no sheet, dialog, top or foot take the cream of the cards as its own ground; and it keeps the outlines of
 * what only its fill told apart from the page.
 *
 * The banned values are assembled at runtime so this file never contains them.
 */

import * as fs from 'fs';
import * as path from 'path';

import { Colors } from '../constants/colors';
import { colors as tokenColors, forestPop, gold, lightTokens, semantic } from '../theme/tokens';
import { STATUS_BAR_BONE } from '../components/StatusBarBand';

const BONE = '#FFFDF8';
// [name, hex, rgb] for each earlier page colour.
const BANNED: ReadonlyArray<readonly [string, string, readonly number[]]> = [
  ['near-white', ['f7', 'fa', 'f7'].join(''), [247, 250, 247]],
  ['old tan', ['f5', 'ef', 'e4'].join(''), [245, 239, 228]],
  ['earlier cream', ['f9', 'f4', 'ec'].join(''), [249, 244, 236]],
  ['sand', ['f7', 'ee', 'd9'].join(''), [247, 238, 217]],
];
const OLD_TAN = BANNED[1][0];
const [SAND, SAND_HEX] = BANNED[3];

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const APP_JSON = path.join(REPO_ROOT, 'app.json');
const SCAN_DIRS = ['src', 'docs', '__snapshots__'].map((dir) => path.join(REPO_ROOT, dir));
const SCAN_FILES = ['app.json', 'App.tsx', 'App.test.tsx', 'README.md'].map((file) => path.join(REPO_ROOT, file));

// Records on main before the old tan was banned (measurements of earlier renders); they keep the old tan as written.
const OLD_TAN_RECORDS = new Set([
  'docs/EXPO_56_LOCAL_VERIFICATION.md',
  'docs/ui-evidence/C3B-S2/measurements.jsonl',
  'docs/ui-evidence/C3B-THREAD/measurements.jsonl',
  'docs/ui-evidence/C4LOCKM/README.md',
  'docs/ui-evidence/K1-OVERVIEW/measurements.json',
]);

// The one line that may hold it: the token of the Food day's up-next card.
const NEXT_CARD = new RegExp(`^  nextCard:\\s+'#${BANNED[1][1]}',`, 'i');

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.snap',
  '.css', '.html', '.svg', '.txt', '.yml', '.yaml',
]);

// Hex: not preceded or followed by another hex digit, optional 2-digit alpha.
// rgb()/rgba(): comma- or space-separated, optional alpha (comma or slash).
const SEP = '\\s*[,\\s]\\s*';
const PATTERNS = BANNED.map(([name, hex, rgb]) => ({
  name,
  hex: new RegExp(`(^|[^0-9a-f])${hex}([0-9a-f]{2})?(?![0-9a-f])`, 'i'),
  rgb: new RegExp(`rgba?\\(\\s*${rgb.join(SEP)}\\s*([,/]\\s*[\\d.]+%?\\s*)?\\)`, 'i'),
}));

function findBanned(text: string, skip: readonly string[] = []): string[] {
  const hits: string[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    for (const pattern of PATTERNS) {
      if (skip.includes(pattern.name)) continue;
      if (pattern.hex.test(line) || pattern.rgb.test(line)) hits.push(`line ${index + 1} (${pattern.name})`);
    }
  });
  return hits;
}

function walk(dir: string, out: string[]): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('page colour guard (WHITE-PAGE-M)', () => {
  it.each(BANNED)('the matcher catches every form of the banned %s', (name, hex, rgb) => {
    const upper = hex.toUpperCase();
    const samples = [
      `'#${upper}'`,
      `"#${hex}"`,
      `'#${upper}CC'`,
      `0x${upper}`,
      `rgb(${rgb.join(', ')})`,
      `rgb(${rgb.join(',')})`,
      `rgb(${rgb.join(' ')})`,
      `rgba(${rgb.join(', ')}, 0.5)`,
      `RGBA(${rgb.join(',')},1)`,
      `rgb(${rgb.join(' ')} / 50%)`,
    ];
    for (const sample of samples) {
      expect(findBanned(sample)).toEqual([`line 1 (${name})`]);
    }
    // Neighbouring values must not trip it.
    expect(findBanned(`'#${hex}1'`)).toEqual([]);
    expect(findBanned(`'#A${hex}'`)).toEqual([]);
    expect(findBanned(`rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2] + 1})`)).toEqual([]);
    expect(findBanned(`'${BONE}'`)).toEqual([]);
  });

  it('no file under src/, docs/ or the root App files uses an earlier page colour', () => {
    const files = SCAN_DIRS.reduce<string[]>((all, dir) => walk(dir, all), []);
    for (const file of SCAN_FILES) {
      if (file !== APP_JSON && fs.existsSync(file)) files.push(file);
    }
    const offenders: string[] = [];
    for (const file of files) {
      const relative = path.relative(REPO_ROOT, file).split(path.sep).join('/');
      const text = fs.readFileSync(file, 'utf8');
      const own = relative === 'src/theme/tokens.ts' ? text.split('\n').filter((line) => !NEXT_CARD.test(line)).join('\n') : text;
      const hits = findBanned(own, OLD_TAN_RECORDS.has(relative) ? [OLD_TAN] : []);
      if (hits.length > 0) {
        offenders.push(`${relative} (${hits.join(', ')})`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the old tan is the ground of the up-next card, and of nothing else', () => {
    const readers = walk(path.join(REPO_ROOT, 'src'), [])
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))
      .flatMap((file) => fs.readFileSync(file, 'utf8').split('\n').filter((line) => /\b(colors|palette|tokenColors)\.nextCard\b/.test(line))
        .map((line) => `${path.relative(REPO_ROOT, file).split(path.sep).join('/')}: ${line.trim().split(/:|\s/)[0]}`));
    expect(readers).toEqual(['src/components/log/FoodDayView.tsx: card']);
    expect(fs.readFileSync(path.join(REPO_ROOT, 'src/theme/tokens.ts'), 'utf8').split('\n').filter((line) => NEXT_CARD.test(line))).toHaveLength(1);
  });

  it('every named record of the old tan still exists', () => {
    for (const relative of OLD_TAN_RECORDS) {
      expect(fs.existsSync(path.join(REPO_ROOT, relative))).toBe(true);
    }
  });

  it('app.json holds the sand and none of the colours before it', () => {
    expect(findBanned(fs.readFileSync(APP_JSON, 'utf8'), [SAND])).toEqual([]);
  });

  // They live in the installed app, which an update cannot reach: app.json keeps the sand until the next app build.
  it('splash and Android icon fill are still the sand', () => {
    const expo = JSON.parse(fs.readFileSync(APP_JSON, 'utf8')).expo;
    expect(expo.android.adaptiveIcon.backgroundColor).toBe(`#${SAND_HEX.toUpperCase()}`);
    const splash = (expo.plugins as unknown[]).find(
      (plugin): plugin is [string, { backgroundColor?: string }] =>
        Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
    );
    expect(splash).toBeDefined();
    expect(splash?.[1].backgroundColor).toBe(`#${SAND_HEX.toUpperCase()}`);
    expect(findBanned(fs.readFileSync(APP_JSON, 'utf8'))).toHaveLength(2);
  });

  it.each([
    ['Colors.background', () => Colors.background],
    ['Colors.tabBackground', () => Colors.tabBackground],
    ['Colors.textOnPrimary', () => Colors.textOnPrimary],
    ['colors.bone', () => tokenColors.bone],
    ['lightTokens.bgPrimary', () => lightTokens.bgPrimary],
    ['lightTokens.bgSurface', () => lightTokens.bgSurface],
    ['STATUS_BAR_BONE', () => STATUS_BAR_BONE],
  ])('%s is the page white', (_name, read) => {
    expect(read()).toBe(BONE);
  });

  // WCAG AA body text (4.5:1) on the page, for the theme's own text colours. Each floor is the measured ratio, cut to two
  // places (the sand gave 15.09, 9.43, 8.49, 12.09, 15.09, 4.87, 8.49, 6.59, 6.59).
  it.each([
    ['ink', () => tokenColors.ink, 17.14],
    ['charcoal', () => tokenColors.charcoal, 10.71],
    ['forest', () => tokenColors.forest, 9.65],
    ['graphite', () => tokenColors.graphite, 13.73],
    ['textPrimary', () => lightTokens.textPrimary, 17.14],
    ['textMuted', () => lightTokens.textMuted, 5.53],
    ['accentText', () => lightTokens.accentText, 9.65],
    // Warning words drawn on the page (a connection row's "needs attention").
    ['semantic.warning.fg', () => semantic.warning.fg, 7.48],
    ['Colors.noticeWarningText', () => Colors.noticeWarningText, 7.48],
  ])('%s reads on the page', (_name, read, floor) => {
    const ratio = contrast(read(), BONE);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeGreaterThanOrEqual(floor);
  });

  // warningInk is not body text on the page: its readers are icons on the warning ground and three edges, and the
  // safety alert's in-app banner reads it for its edge and mark (ForegroundNotificationBanner), so its value is not
  // this swap's to change. It is held at the 3:1 floor for marks and at its value.
  it('warningInk keeps its value and reads as a mark on the page', () => {
    expect(tokenColors.warningInk).toBe(gold[700]);
    const ratio = contrast(tokenColors.warningInk, BONE);
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeGreaterThanOrEqual(4.94);
  });
});

/** Each `name: { ... }` of a source, as [name, its text]. */
function styleObjects(source: string, names: RegExp): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  for (const match of source.matchAll(/(?<![\w.])(\w+): \{/g)) {
    if (!names.test(match[1])) continue;
    const open = (match.index ?? 0) + match[0].length - 1;
    let depth = 0;
    let end = open;
    do {
      if (source[end] === '{') depth += 1;
      if (source[end] === '}') depth -= 1;
      end += 1;
    } while (depth > 0 && end < source.length);
    found.push([match[1], source.slice(open, end)]);
  }
  return found;
}

const SRC = path.join(REPO_ROOT, 'src');
const source = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');

describe('no page, sheet, top or foot is cream', () => {
  // The cream of the cards (colors.cream) and its two older names. The Community pages' own `surface` (forestPop, fp) is
  // the page white.
  const CREAM = /backgroundColor: (?!fp\.|forestPop\.)\w+\.(cream|surface|surfaceElevated)\b(?!\.)/;
  const GROUND = /^(page|screen|container|safe|root|\w*[sS]heet|topBar|header|headerStyle|chatHeader|foot|footer|inputBar|modal(Content|Card)|\w+ModalContent)$/;
  // A cream panel over the message box, with its own outline, as the owner picked it. The page under it is white.
  const KEEPS_CREAM = ['components/community/space-chat/SpaceMentionList.tsx: sheet'];

  it('no style named for a ground is filled with the cream of the cards', () => {
    const cream = walk(SRC, [])
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))
      .flatMap((file) => styleObjects(fs.readFileSync(file, 'utf8'), GROUND)
        .filter(([, body]) => CREAM.test(body))
        .map(([name]) => `${path.relative(SRC, file).split(path.sep).join('/')}: ${name}`));
    expect(cream).toEqual(KEEPS_CREAM);
    expect(forestPop.surface).toBe(BONE);
  });

  it.each([
    ['the AI paused notice', 'components/coach/ai-budget/AIBudgetHardPauseModal.tsx', 'card'],
    ['the AI usage guide', 'components/coach/ai-budget/AIBudgetTutorialModal.tsx', 'card'],
    ['Reject draft', 'screens/coach/AIWorkoutDraftScreen.tsx', 'rejectCard'],
    ['the invite of a sub-coach', 'screens/coach/SubCoachInviteModal.tsx', 'content'],
  ])('%s is the page white', (_what, file, name) => {
    const [[, body]] = styleObjects(source(file), new RegExp(`^${name}$`));
    expect(body).toContain('backgroundColor: colors.background');
  });
});

describe('white on white keeps an edge', () => {
  // A white fill that stood on the sand by its colour alone, or a page-coloured one that stood on a white card. Each has
  // the border colour of the theme at a hairline now.
  const HAIRLINE = 'borderWidth: StyleSheet.hairlineWidth';
  it.each([
    ['the round letter of a private chat', 'components/community/DmRow.tsx', 'avatar', '{ backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.border }'],
    ['the tile of the rules that did not load', 'components/community/CommunityTermsGate.tsx', 'unknownTile', '[styles.unknownTile, { backgroundColor: sc.bgSurface, borderColor: sc.border }]'],
    ["the cards of a client's week", 'screens/coach/client-detail/StyleCFile.tsx', 'card', '[s.card, s.row, { backgroundColor: sc.bgSurface, borderColor: sc.border }]'],
    ['their still cards', 'screens/coach/client-detail/StyleCFile.tsx', 'card', 'const bg = { backgroundColor: sc.bgSurface, borderColor: sc.border }'],
    ["a day plan's meal tile", 'screens/coach/meals/DayPlanBuilderScreen.tsx', 'tile', '[styles.tile, { backgroundColor: sc.bgPrimary, borderColor: sc.border }]'],
    ['the open day of a program', 'screens/coach/programs/ProgramEditorScreen.tsx', 'panel', '[styles.panel, { backgroundColor: sc.bgPrimary, borderColor: sc.border }]'],
    ["the counts on the coach Home's Roman card", 'screens/coach/home-v11/CoachHomeV11.tsx', 'chip', '[s.chip, { backgroundColor: sc.bgPrimary, borderColor: sc.border }]'],
    ['Cancel in the menu of a photo', 'components/messaging/ActionMenu.tsx', 'cancelRow', 'borderColor: colors.border'],
    ['Cancel in the menu of a message', 'components/messaging/MessageActionSheet.tsx', 'cancelRow', 'borderColor: colors.border'],
    ["the quote in a client's words to Roman", 'components/roman/RomanQuoteStrip.tsx', 'quote', '{ backgroundColor: fill ?? c.bgPrimary, borderColor: c.border }'],
  ])('%s', (_what, file, name, holds) => {
    const text = source(file);
    expect(styleObjects(text, new RegExp(`^${name}$`))[0][1]).toContain(HAIRLINE);
    expect(text).toContain(holds);
  });

  it('the quote in a message that waits or failed, where the bubble is white too', () => {
    expect(source('components/messaging/StyleBThread.tsx')).toContain(
      'waiting || failed ? { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line } : null',
    );
  });

  // These had a coloured left edge and nothing on the other three sides.
  it.each([
    ['a booked session', 'screens/client/calendar/CalendarWeekScreen.tsx', 'session'],
    ['the next set of a workout', 'screens/client/active-workout/styles.ts', 'setLineNext'],
    ['a notice under Notifications', 'screens/notifications/NotificationCenterScreen.tsx', 'inlineError'],
    ["the chat's load error", 'screens/coach/ClientMessagesScreen.tsx', 'errorCard'],
    ['the notice of a program', 'screens/coach/programs/ProgramEditorScreen.tsx', 'noticeCard'],
    ['a change on another device', 'screens/coach/programs/ProgramFormScreen.tsx', 'conflict'],
    ['what the client sees of a superset', 'components/coach/workout-builder/SupersetPage.tsx', 'sees'],
    ['what the client sees of an exercise', 'screens/coach/client-plan/PlanExercisePage.tsx', 'sees'],
  ])('%s has an edge on every side', (_what, file, name) => {
    const [[, body]] = styleObjects(source(file), new RegExp(`^${name}$`));
    expect(body).toContain(HAIRLINE);
    expect(body).toContain('...schemeCardOutline');
    // The coloured edge comes after the hairline, so it keeps its own width.
    expect(body.search(/borderLeftWidth|\.\.\.schemeCard,/)).toBeGreaterThan(body.indexOf(HAIRLINE));
  });

  // A track 3 to 6 points high has no room for an outline: it takes the colour of the app's other tracks.
  it.each([
    ['a score in the leaderboard', 'components/community/leaderboard/BoardParts.tsx', 'backgroundColor: sc.data.trackLight'],
    ['a challenge card', 'components/community/ChallengeCard.tsx', '[styles.track, { backgroundColor: semanticColors.data.trackLight }]'],
    ['the progress sheet of a challenge', 'components/community/ChallengeProgressSheet.tsx', '[styles.track, { backgroundColor: semanticColors.data.trackLight }]'],
    ['a challenge', 'screens/community/CommunityChallengeDetailScreen.tsx', '[styles.track, { backgroundColor: semanticColors.data.trackLight }]'],
  ])('the track of %s shows', (_what, file, holds) => {
    expect(source(file)).toContain(holds);
  });
});
