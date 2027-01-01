/**
 * CONSULT-C-M: the consultation and its result pages in the owner's picked first-day look (C7 Style B, #ALM-E182;
 * planning/MOCKUP3/C7/style-b: B_consult, B_goal, B_training, B_screening, B_food, B_under16, B_loading, B_offline,
 * B_plan, B_food1). The look only: words, labels, testIDs, handlers and their arguments are the ones on main.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { featureFlags } from '../../../config/featureFlags';
import { StatusBarBand, STATUS_BAR_BONE } from '../../../components/StatusBarBand';
import { colors, layout, lightTokens, radius, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { RoundBack } from '../../auth/AuthStyleB';
import QuestionScreen, { TILE_SCREENS } from '../QuestionScreen';
import ConsultationFlow from '../ConsultationFlow';
import * as parts from '../components';
import { CompleteProblemScreen, EscapeRow, MacroRevealScreen, PausedScreen, PlanRevealScreen, SummaryScreen } from '../RevealScreens';
import { SCREENS, screenById } from '../../../lib/consultation/definitions';
import { P8_COPY } from '../../../lib/consultation/copy';
import { chapterProgress } from '../../../lib/consultation/engine';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, RESULT } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers, ScreenDef } from '../../../lib/consultation/types';

let mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../tutorial/tutorialStore', () => ({ startClientTutorial: () => true }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});

const FOREST = lightTokens.surface.forestBand;
const HIDDEN = { includeHiddenElements: true };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const flat = (el: any) => StyleSheet.flatten(typeof el.props.style === 'function' ? el.props.style({ pressed: false }) : el.props.style) ?? {};
const ctx = { firstName: 'Maya', coachName: 'Bradley', now: NOW };
const noop = () => undefined;
let tick: jest.SpyInstance;

beforeEach(async () => {
  tick = jest.spyOn(HapticService, 'selection').mockResolvedValue(undefined);
  await resetStores();
});
afterEach(() => tick.mockRestore());

/** The nearest ancestor (or the element itself) that paints this ground. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ground(el: any): string | undefined {
  for (let n = el; n; n = n.parent) {
    const bg = flat(n).backgroundColor;
    if (bg && bg !== 'transparent') return bg as string;
  }
  return undefined;
}

async function renderQ(id: string, answers: Answers = {}) {
  const h = { onAnswer: jest.fn(), onNext: jest.fn(), onBack: jest.fn(), onFinishLater: jest.fn() };
  const screen = screenById(id) as ScreenDef;
  const r = await render(
    <QuestionScreen screen={screen} answers={answers} progress={screen.chapter ? chapterProgress(id, answers) : null} ctx={ctx} now={NOW}
      escape={(stopped) => (stopped ? <EscapeRow onSignOut={noop} onOpenDataExport={noop} onOpenDeleteAccount={noop} /> : null)} {...h} />,
  );
  return { r, ...h };
}

it('no part is left without a page that draws it', () => {
  expect(Object.keys(parts)).not.toContain('Eyebrow');
});

it('every question wears the look; the agreement keeps its own boxes and takes the frame only', () => {
  expect(featureFlags.consultTilesV2).toBe(true);
  expect(SCREENS.map((x) => x.id).filter((id) => !TILE_SCREENS.has(id))).toEqual(['P0']);
});

describe('the frame of every question (B_goal, B_screening)', () => {
  it('one row: the round Back of the sign-in pages, the eight chapter bars, Finish later', async () => {
    const auth = await render(<RoundBack onBack={noop} testID="auth" />);
    const { width, height, borderRadius, backgroundColor } = flat(auth.getByTestId('auth-back'));
    await auth.unmount();
    const { r, onBack, onFinishLater } = await renderQ('G1');
    const back = r.getByTestId('consult-back');
    expect(flat(back)).toMatchObject({ width, height, borderRadius, backgroundColor });
    const row = within(r.getByTestId('consult'));
    expect(row.getByTestId('consult-back')).toBeTruthy();
    expect(row.getByText('Finish later')).toBeTruthy();
    const bars = row.getByTestId('consult-progress');
    expect(bars.props.accessibilityValue).toMatchObject({ now: 1, max: 8, text: 'Chapter 1 of 8, Goals' });
    expect(bars.children).toHaveLength(8);
    for (const seg of bars.children) expect(flat(seg)).toMatchObject({ height: 4, borderRadius: radius.chip });
    await fireEvent.press(back);
    await fireEvent.press(r.getByTestId('consult-finish-later'));
    expect([onBack, onFinishLater].map((f) => f.mock.calls.length)).toEqual([1, 1]);
  });

  it('the agreement: the round Back beside its fixed title', async () => {
    const { r } = await renderQ('P0');
    expect(flat(r.getByTestId('consult-back'))).toMatchObject({ width: 48, backgroundColor: colors.cream });
    expect(within(r.getByTestId('consult')).getByText('Before we start')).toBeTruthy();
  });

  it('the seven screening questions stand in one cream card; what is left of the time stays', async () => {
    const { r } = await renderQ('P');
    expect(flat(r.getByTestId('consult-screening-list')).backgroundColor).toBe(colors.cream);
    expect(r.getByText('About 2 minutes left')).toBeTruthy();
    expect(r.getByText('Pause')).toBeTruthy();
  });
});

describe('the questions', () => {
  it("Roman's line is a forest card: the face, the name, the words in Inter; the same label for a screen reader", async () => {
    const { r } = await renderQ('G1');
    const words = r.getByTestId('roman-line-text');
    expect(ground(words)).toBe(FOREST);
    expect(flat(words)).toMatchObject({ fontFamily: typography.body.fontFamily, color: lightTokens.textOnAccent });
    const card = r.getByLabelText("Roman says: Let's start with what you want, and why it matters.");
    expect(flat(card)).toMatchObject({ borderRadius: radius.sheet });
    expect(within(card).getByText('Roman')).toBeTruthy();
  });

  it('small grey words on the page are graphite', async () => {
    const { r } = await renderQ('G1');
    for (const t of ['Chapter 1 of 8 · Goals', 'Your goal sets the direction of your daily calories.']) expect(flat(r.getByText(t)).color).toBe(colors.graphite);
  });

  it('T3: No and Yes side by side, the chosen one forest; the areas as pills; the note in a surface card', async () => {
    const { r, onAnswer } = await renderQ('T3', { T3: 'yes', T3_areas: ['knee'] });
    const no = r.getByTestId('consult-option-no');
    const yes = r.getByTestId('consult-option-yes');
    expect(flat(no)).toMatchObject({ flex: 1, minHeight: 64, borderRadius: radius.card, backgroundColor: colors.cream });
    expect(flat(yes)).toMatchObject({ flex: 1, backgroundColor: lightTokens.accent });
    expect(flat(no.parent).flexDirection).toBe('row');
    expect(yes.props.accessibilityState).toMatchObject({ selected: true, checked: true });
    expect(flat(r.getByTestId('consult-detail-chip-knee')).backgroundColor).toBe(lightTokens.accent);
    expect(flat(r.getByTestId('consult-detail-chip-hip'))).toMatchObject({ backgroundColor: colors.cream, minHeight: 44 });
    expect(ground(r.getByTestId('consult-detail-text-T3'))).toBe(lightTokens.bgSurface);
    expect(ground(r.getByText('Anything Bradley should know? (optional)'))).toBe(lightTokens.bgSurface);
    await fireEvent.press(no);
    await fireEvent.press(yes);
    await fireEvent.press(r.getByTestId('consult-detail-chip-hip'));
    await fireEvent.changeText(r.getByTestId('consult-detail-text-T3'), 'Left knee');
    expect(onAnswer.mock.calls).toEqual([
      ['T3', 'no', { advance: true }],
      ['T3', 'yes', { advance: false }],
      ['T3_areas', ['knee', 'hip']],
      ['T3_note', 'Left knee'],
    ]);
    expect(tick).toHaveBeenCalledTimes(3);
  });

  it.each([['L2', '7_8'], ['T4', '45_60'], ['S2', 'evening'], ['C1', '2026-10-01']])('%s: one answer of a few is a full-width tile, as every other single choice', async (id, chosen) => {
    const { r, onAnswer } = await renderQ(id, { [id]: chosen });
    const tile = r.getByTestId(`consult-chip-${chosen}`);
    expect(flat(tile)).toMatchObject({ minHeight: 64, borderRadius: radius.card, backgroundColor: lightTokens.accent });
    expect(tile.props.accessibilityRole).toBe('radio');
    expect(tile.props.accessibilityState).toMatchObject({ selected: true, checked: true });
    await fireEvent.press(tile);
    expect(onAnswer).toHaveBeenCalledWith(id, chosen, { advance: id !== 'C1' });
  });

  it.each([['S1', '4'], ['N3', '3']])('%s: the large grid in cream, the chosen number forest', async (id, chosen) => {
    const { r } = await renderQ(id, { [id]: chosen });
    expect(flat(r.getByTestId(`consult-chip-${chosen}`))).toMatchObject({ backgroundColor: lightTokens.accent, width: '48.5%' });
    expect(flat(r.getByTestId('consult-chip-2'))).toMatchObject({ backgroundColor: colors.cream, minHeight: 64, borderRadius: radius.card });
  });

  it.each([['G2', 'energy', 'family'], ['T2', 'weights', 'running'], ['S3b', 'barbell', 'other'], ['N5', 'time', 'cravings']])('%s: more than one answer stays pills', async (id, on, off) => {
    const { r, onNext } = await renderQ(id, { [id]: [on] });
    expect(flat(r.getByTestId(`consult-chip-${on}`)).backgroundColor).toBe(lightTokens.accent);
    expect(flat(r.getByTestId(`consult-chip-${off}`))).toMatchObject({ backgroundColor: colors.cream, borderRadius: radius.chip });
    await fireEvent.press(r.getByTestId('consult-continue'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('W1: the greeting, Roman on forest, how long it takes in a pill (B_consult)', async () => {
    const { r, onNext } = await renderQ('W1');
    expect(ground(r.getByTestId('roman-line-text'))).toBe(FOREST);
    expect(ground(r.getByText('About 30 short questions.'))).toBe(colors.cream);
    await fireEvent.press(r.getByTestId('consult-continue'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('P8: the habits and what happens next are two cream cards; no safety word moves', async () => {
    const { r } = await renderQ('P8', { P1: 'yes' });
    for (const t of [P8_COPY.guidanceTitle, P8_COPY.guidance[0], P8_COPY.nextTitle, P8_COPY.next[0], P8_COPY.physician]) expect(ground(r.getByText(t))).toBe(colors.cream);
    for (const t of [P8_COPY.intro, P8_COPY.emergency, P8_COPY.disclaimer]) expect(r.getByText(t)).toBeTruthy();
  });

  it('too young to join: the words on a forest card, the ways out under it, one forest button (B_under16)', async () => {
    const { r } = await renderQ('B2', { B2: '2015-01-01' });
    await fireEvent.press(r.getByTestId('consult-continue'));
    const title = r.getByText('TGP Fitness is for ages 16 and up.');
    expect(ground(title)).toBe(FOREST);
    expect(title.props.accessibilityRole).toBe('header');
    expect(ground(r.getByText('If the date was entered by mistake, go back and change it.'))).toBe(FOREST);
    for (const id of ['consult-data-export', 'consult-delete-account', 'consult-support', 'consult-sign-out']) expect(r.getByTestId(id)).toBeTruthy();
    expect(r.queryByTestId('consult-back')).toBeNull();
  });
});

describe('the result pages', () => {
  it('your answers: a forest head, one cream tile for each part, Roman on forest', async () => {
    const r = await render(<SummaryScreen answers={fullAnswers()} ctx={ctx} now={NOW} onEdit={noop} onBack={noop} onPrepare={noop} />);
    const title = r.getByText('Your consultation');
    expect(ground(title)).toBe(FOREST);
    expect(title.props.accessibilityRole).toBe('header');
    expect(ground(r.getByText('Prepared for Maya · September 30'))).toBe(FOREST);
    for (const t of ['Your goal', 'Your body', 'Your week', 'Care notes', 'How you eat', 'Safety screening']) expect(ground(r.getByText(t))).toBe(colors.cream);
    expect(ground(r.getByTestId('roman-line-text'))).toBe(FOREST);
  });

  it('preparing: the whole page is forest, with the face, the line and a bar (B_loading)', async () => {
    const r = await render(<SummaryScreen answers={fullAnswers()} ctx={ctx} now={NOW} onEdit={noop} onBack={noop} onPrepare={noop} preparing />);
    expect(flat(r.getByTestId('consult-screen-PREP')).backgroundColor).toBe(FOREST);
    expect(r.getByTestId('consult-preparing').props).toMatchObject({ accessibilityRole: 'progressbar', accessibilityLabel: 'Preparing your plan' });
    expect(flat(r.getByText('Preparing your plan')).color).toBe(lightTokens.textOnAccent);
    expect(r.getByText("One moment. I'm working through your numbers.")).toBeTruthy();
    expect(r.queryByText('Your goal')).toBeNull();
  });

  it.each([['full', ['Protein', 'Carbs', 'Fat']], ['simple', ['Protein']]] as const)('daily targets, %s: forest from edge to edge, a tile for each number, a cream button', async (mode, tiles) => {
    const r = await render(<MacroRevealScreen result={{ ...RESULT, macro_display_mode: mode }} answers={fullAnswers()} ctx={ctx} held={false} onNext={noop} />);
    expect(flat(r.getByTestId('consult-screen-MACRO')).backgroundColor).toBe(FOREST);
    expect(flat(r.getByTestId('macro-calories')).color).toBe(lightTokens.textOnAccent);
    for (const l of tiles) expect(flat(r.getByLabelText(new RegExp(`^${l} \\d+ grams$`)))).toMatchObject({ borderWidth: 1, borderRadius: radius.card });
    expect(r.getAllByLabelText(/ grams$/)).toHaveLength(tiles.length);
    expect(flat(r.getByTestId('consult-macro-next')).backgroundColor).toBe(lightTokens.textOnAccent);
    // The long explanation opens on paper, not on the green.
    await fireEvent.press(r.getByTestId('macro-why'));
    expect(ground(r.getByText(/^Calories are your overall energy budget/))).toBe(lightTokens.bgPrimary);
  });

  it('your plan: forest, the week in rings with the first day filled, the two numbers, a cream button (B_plan)', async () => {
    const r = await render(<PlanRevealScreen result={RESULT} answers={fullAnswers({ P1: 'yes' })} ctx={ctx} now={NOW} onBack={noop} onFinish={noop} />);
    expect(flat(r.getByTestId('consult-screen-PLAN')).backgroundColor).toBe(FOREST);
    expect(flat(r.getByTestId('plan-name')).color).toBe(lightTokens.textOnAccent);
    expect(flat(r.getByTestId('plan-first-day-ring')).backgroundColor).toBe(lightTokens.textOnAccent);
    expect(r.getAllByTestId('plan-day', HIDDEN)).toHaveLength(6);
    expect(r.getByLabelText('Calories 1,789')).toBeTruthy();
    expect(r.getByLabelText('Protein 150 grams')).toBeTruthy();
    expect(r.queryByLabelText(/^Carbs/)).toBeNull();
    expect(flat(r.getByTestId('consult-finish')).backgroundColor).toBe(lightTokens.textOnAccent);
    expect(r.getByLabelText(`Roman says: ${RESULT.program.why[0]}`)).toBeTruthy();
  });

  it('paused and could not save: the words on a forest card, one forest button', async () => {
    const paused = await render(<PausedScreen ctx={ctx} onResume={noop} />);
    expect(ground(paused.getByText('Your place is kept.'))).toBe(FOREST);
    expect(ground(paused.getByTestId('roman-line-text'))).toBe(FOREST);
    expect(flat(paused.getByTestId('consult-resume')).backgroundColor).toBe(lightTokens.accent);
    const problem = await render(<CompleteProblemScreen problem="network" onAction={noop} onBack={noop} />);
    for (const el of [problem.getByTestId('consult-problem-roman'), problem.getByText("I couldn't reach the server."), problem.getByText(/^Your answers are saved on this phone/)]) expect(ground(el)).toBe(FOREST);
  });
});

describe('a small phone and the largest text', () => {
  afterEach(() => { mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 }; });

  it('a long word in a plan name or a first name never breaks: the title gets smaller', async () => {
    const program = { ...RESULT.program, name: 'Strength and conditioning' };
    const size = async (fontScale: number, width: number) => {
      mockWindow = { ...mockWindow, width, fontScale };
      const r = await render(<PlanRevealScreen result={{ ...RESULT, program }} answers={fullAnswers()} ctx={ctx} now={NOW} onBack={noop} onFinish={noop} />);
      const { fontSize, lineHeight } = flat(r.getByTestId('plan-name'));
      await r.unmount();
      expect(lineHeight).toBeGreaterThanOrEqual(1.25 * fontSize);
      return fontSize;
    };
    expect(await size(1, 390)).toBe(44);
    expect(await size(1.3, 320)).toBeLessThanOrEqual(34);
  });

  it("the plan's two tiles keep the word and the number whole", async () => {
    mockWindow = { ...mockWindow, width: 320, fontScale: 2 };
    const r = await render(<PlanRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} now={NOW} onBack={noop} onFinish={noop} />);
    for (const word of ['Calories', 'Protein']) expect(r.getByText(word).props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.3);
    const total = r.getByText('1,789');
    expect([total.props.numberOfLines, total.props.adjustsFontSizeToFit]).toEqual([1, undefined]);
    expect(serif('1,789') * drawn(total)).toBeLessThanOrEqual((320 - 2 * layout.gutter - 10) / 2 - 2 * 15);
  });

  /** How wide words are, in parts of their size, read from the font file itself. */
  const measure = (file: string) => {
    const font = readFileSync(require.resolve(file));
    const at: Record<string, number> = {};
    for (let i = 0; i < font.readUInt16BE(4); i++) at[font.toString('ascii', 12 + i * 16, 16 + i * 16)] = font.readUInt32BE(20 + i * 16);
    const map = [...Array(font.readUInt16BE(at.cmap + 2)).keys()].map((i) => at.cmap + font.readUInt32BE(at.cmap + 8 + i * 8)).find((x) => font.readUInt16BE(x) === 4)!;
    const n = font.readUInt16BE(map + 6);
    const glyph = (code: number) => {
      let i = 0;
      while (code > font.readUInt16BE(map + 14 + i)) i += 2;
      const offset = font.readUInt16BE(map + 16 + 3 * n + i);
      const delta = font.readInt16BE(map + 16 + 2 * n + i);
      const id = offset ? font.readUInt16BE(map + 16 + 3 * n + i + offset + 2 * (code - font.readUInt16BE(map + 16 + n + i))) : code;
      return (id + delta) & 0xffff;
    };
    const last = font.readUInt16BE(at.hhea + 34) - 1;
    return (words: string) => [...words].reduce((sum, c) => sum + font.readUInt16BE(at.hmtx + 4 * Math.min(glyph(c.charCodeAt(0)), last)), 0) / font.readUInt16BE(at.head + 18);
  };
  const inter = measure('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf');
  const serif = measure('@expo-google-fonts/cormorant-garamond/400Regular/CormorantGaramond_400Regular.ttf');
  /** The size a phone draws these words at: the nearest size and the nearest limit, over them or around them. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const drawn = (el: any): number => {
    let [size, limit] = [undefined as number | undefined, undefined as number | undefined];
    for (let n = el; n && (size === undefined || limit === undefined); n = n.parent) { size ??= flat(n).fontSize as number; limit ??= n.props.maxFontSizeMultiplier; }
    return size! * Math.min(mockWindow.fontScale, limit ?? Infinity);
  };
  const SIZES = [1, 1.15, 1.3, 1.45, 2, 3.1];

  it('on a tablet the support address is as large as the words round it, never larger', async () => {
    mockWindow = { ...mockWindow, width: 820, fontScale: 3.1 };
    const r = await render(<CompleteProblemScreen problem="unknown" onAction={noop} onBack={noop} />);
    expect(drawn(r.getByText(/support@/))).toBeCloseTo(drawn(r.getByText(/^The server ran into a problem/)));
  });

  describe.each([320, 360, 375, 390])('%i wide', (width) => {
    it.each(['unknown', 'invalid_answers'] as const)('could not prepare (%s): the support address is one whole word at every text size, and the words round it still grow', async (problem) => {
      for (const fontScale of SIZES) {
        mockWindow = { ...mockWindow, width, fontScale };
        const r = await render(<CompleteProblemScreen problem={problem} onAction={noop} onBack={noop} />);
        const words = r.getByText(/support@/);
        const card = r.getByTestId('consult-problem-roman').parent;
        const room = width - 2 * layout.gutter - 2 * (flat(card).padding as number);
        const address = 'support@thegrowthproject.site.';
        expect([fontScale, inter(address) * drawn(words) <= room]).toEqual([fontScale, true]);
        expect(drawn(words)).toBeGreaterThanOrEqual(15);
        expect(drawn(r.getByText(/^(The server ran into a problem|Some of your answers)/))).toBeCloseTo(16 * Math.min(1.8, fontScale));
        await r.unmount();
      }
    });

    it("daily targets: each number's name stays whole in its tile", async () => {
      for (const fontScale of SIZES) {
        mockWindow = { ...mockWindow, width, fontScale };
        const r = await render(<MacroRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} held={false} onNext={noop} />);
        const page = width - 2 * layout.gutter;
        for (const name of ['Protein', 'Carbs', 'Fat']) {
          const word = r.getByText(name);
          const tile = flat(word.parent);
          const gap = flat(word.parent!.parent).gap as number;
          // As the row lays them out: as many as fit at their least width, then each as wide as its share.
          const inRow = Math.min(3, Math.floor((page + gap) / ((tile.minWidth as number) + gap)));
          const room = (page - gap * (inRow - 1)) / inRow - 2 * (tile.paddingHorizontal as number) - 2 * (tile.borderWidth as number);
          expect([fontScale, name, inter(name) * drawn(word) <= room]).toEqual([fontScale, name, true]);
        }
        await r.unmount();
      }
    });

    it("daily targets: the day's total stays in the page, on one line, at a size the app works out", async () => {
      mockWindow = { ...mockWindow, width, fontScale: 3.1 };
      const r = await render(<MacroRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} held={false} onNext={noop} />);
      const total = r.getByTestId('macro-calories');
      expect(serif('1,789') * drawn(total)).toBeLessThanOrEqual(width - 2 * layout.gutter);
      expect([total.props.numberOfLines, total.props.adjustsFontSizeToFit]).toEqual([1, undefined]);
    });
  });

  it('the step bars take their own line; a long area wraps inside its pill; no button cuts its words', async () => {
    mockWindow = { ...mockWindow, width: 320, fontScale: 2 };
    const { r } = await renderQ('T3', { T3: 'yes' });
    // On their own line the bars start at the page margin; beside Back they do not.
    expect(flat(r.getByTestId('consult-progress').parent).paddingHorizontal).toBe(layout.gutter);
    expect(within(r.getByTestId('consult')).getByTestId('consult-progress')).toBeTruthy();
    expect(flat(r.getByTestId('consult-detail-chip-upper_back_neck')).maxWidth).toBe('100%');
    expect(flat(r.getByText('Upper back or neck')).flexShrink).toBe(1);
    const paused = await render(<PausedScreen ctx={ctx} onResume={noop} />);
    expect(paused.getByText('Continue my consultation').props.numberOfLines).toBe(2);
  });
});

describe('the status bar', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  const Stack = createNativeStackNavigator();
  const page = (child: React.ReactElement) => (
    <SafeAreaInsetsContext.Provider value={insets}>
      <NavigationContainer><Stack.Navigator><Stack.Screen name="Consultation">{() => child}</Stack.Screen></Stack.Navigator></NavigationContainer>
      <StatusBarBand />
    </SafeAreaInsetsContext.Provider>
  );
  const band = (r: Awaited<ReturnType<typeof render>>) => flat(r.getByTestId('status-bar-band', HIDDEN)).backgroundColor;
  const plan = <PlanRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} now={NOW} onBack={noop} onFinish={noop} />;
  const macros = <MacroRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} held={false} onNext={noop} />;

  it('is forest on the forest pages and goes back when the page closes', async () => {
    const r = await render(page(macros));
    expect(band(r)).toBe(FOREST);
    await r.rerender(page(plan));
    expect(band(r)).toBe(FOREST);
    await r.rerender(page(<PausedScreen ctx={ctx} onResume={noop} />));
    expect(band(r)).toBe(STATUS_BAR_BONE);
  });

  it('the first loading page is forest with the spinner alone', async () => {
    let answer: (v: null) => void = noop;
    const api = makeApi({ getState: jest.fn(() => new Promise((ok) => { answer = ok; })) });
    const r = await render(page(<ConsultationFlow userId="u1" firstName="Maya" api={api as never} onFinished={jest.fn()} now={() => NOW} />));
    await waitFor(() => r.getByTestId('consult-loading'));
    expect(flat(r.getByTestId('consult-loading')).backgroundColor).toBe(FOREST);
    expect(r.getByLabelText('Loading your consultation').props.color).toBe(lightTokens.textOnAccent);
    expect(r.queryByText(/./)).toBeNull();
    expect(band(r)).toBe(FOREST);
    await act(async () => answer(null));
    await waitFor(() => r.getByTestId('consult-screen-W1'));
    expect(band(r)).toBe(STATUS_BAR_BONE);
  });
});
