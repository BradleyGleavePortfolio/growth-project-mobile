/**
 * ROMAN-MEET-M (#DYN-E88 point 2 "Lets explain roman SEPERATE of the AI credits", #ALM-E208 "meet roman - style a the
 * picture"): KR, the page where a new coach meets Roman. Its words, the row over the picture, the strip behind the clock,
 * the place of the picture (roman_A1_meet) and, laid out by the phone's own engine, the lower part on small phones with
 * large text. Its place in the talk: lib/coachConsultation/__tests__/creditsStep.test.ts and CoachConsultationFlow.test.tsx.
 */
import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

jest.mock('../../../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name, color }: { size: number; name: string; color: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size, backgroundColor: color }} /> };
});

import KRMeetRoman from '../KRMeetRoman';
import KCAICredits from '../KCAICredits';
import { StatusBarBand } from '../../../../../components/StatusBarBand';
import { lightTokens, withAlpha } from '../../../../../theme/tokens';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';
import type { CoachStepProps } from '../../types';

const CREAM = lightTokens.textOnAccent;
const HIDDEN = { includeHiddenElements: true };
const props = (over: Partial<CoachStepProps> = {}): CoachStepProps => ({
  answers: {},
  setAnswers: jest.fn(),
  onNext: jest.fn(),
  onBack: jest.fn(),
  onFinishLater: jest.fn(),
  progress: { chapter: 5, position: 2, count: 3, total: 5 },
  eyebrow: 'Your practice · 5 of 5',
  firstName: 'Jordan',
  completing: false,
  ...over,
});
type Phone = { width: number; height: number; top: number; bottom: number; text?: number };
const S412: Phone = { width: 412, height: 915, top: 24, bottom: 24 };
const at = ({ width, height, top, bottom, text = 1 }: Phone, page: React.ReactElement) => {
  const window = { width, height, scale: 3, fontScale: text };
  Dimensions.set({ window, screen: window });
  return <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><View style={{ flex: 1 }}>{page}</View></SafeAreaInsetsContext.Provider>;
};
const show = (phone: Phone = S412, over: Partial<CoachStepProps> = {}) => render(at(phone, <KRMeetRoman {...props(over)} />));
type Ui = Awaited<ReturnType<typeof show>>;
const style = (ui: Ui, id: string) => StyleSheet.flatten(ui.getByTestId(id, HIDDEN).props.style);

describe('what the page says', () => {
  it('the name, that it is an AI, three lines and one button; no price and no credits', async () => {
    const p = props();
    const ui = await show(S412, p);
    expect(ui.getByRole('header')).toHaveTextContent('Meet Roman.');
    expect(ui.getByText('AI assistant')).toBeTruthy();
    expect(ui.getAllByTestId(/^kr-line-/).map((line) => line.props.children)).toEqual([
      'Drafts messages. You\u00a0send\u00a0them.',
      "Answers your clients' questions about their plan and food, day and night.",
      'Helps you build and change\u00a0workouts.',
    ]);
    expect(ui.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Back', 'Finish later', 'Continue']);
    expect(ui.queryByText(/\$|credit|price|free|remember|meal plan/i)).toBeNull();
    await fireEvent.press(ui.getByTestId('kr-continue'));
    await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
    await fireEvent.press(ui.getByTestId('coach-consult-finish-later'));
    expect([p.onNext, p.onBack, p.onFinishLater].map((f) => (f as jest.Mock).mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('a screen reader hears what the picture shows, and the bar as on every page', async () => {
    const ui = await show();
    expect(ui.getByLabelText('Roman, with a silver tray').props.accessibilityRole).toBe('image');
    const bar = ui.getByLabelText('Practice setup progress');
    expect(bar.props.testID).toBe('coach-consult-progress');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 5, now: 5, text: 'Step 5 of 5' });
    expect(ui.getByTestId('coach-consult-finish-later').props.accessibilityHint).toBe('Saves your answers so you can continue later');
  });
});

describe('over the picture', () => {
  it('Back, Finish later and the bars are cream; the last bar is two thirds full, the rest of it a quarter as strong', async () => {
    const ui = await show();
    expect(style(ui, 'icon-chevron-back').backgroundColor).toBe(CREAM);
    expect(StyleSheet.flatten(ui.getByText('Finish later').props.style).color).toBe(CREAM);
    const bars = (ui.getByTestId('coach-consult-progress').children as unknown as Array<{ props: { style: object }; children: Array<{ props: { style: object } }> }>);
    expect(bars.map((b) => StyleSheet.flatten(b.props.style as never))).toEqual(Array(5).fill(expect.objectContaining({ height: 2, backgroundColor: withAlpha(CREAM, 0.25) })));
    expect(bars.map((b) => StyleSheet.flatten(b.children[0].props.style as never))).toEqual(['100%', '100%', '100%', '100%', '67%'].map((width) => expect.objectContaining({ width, backgroundColor: CREAM })));
  });

  it('the strip behind the clock lets the picture through with a light clock, and is the white page again on the next', async () => {
    const band = (ui: Ui) => [style(ui, 'status-bar-band').backgroundColor, ui.getByTestId('status-bar-band', HIDDEN).children.length];
    const ui = await render(at(S412, <><StatusBarBand /><KRMeetRoman {...props()} /></>));
    expect(style(ui, 'status-bar-band').backgroundColor).toBe('transparent');
    await ui.rerender(at(S412, <><StatusBarBand /><KCAICredits {...props()} /></>));
    expect(band(ui)).toEqual(['#FFFDF8', 0]);
  });
});

describe('the picture', () => {
  const box = (ui: Ui) => { const { left, top, width, height } = style(ui, 'kr-picture') as Record<string, number>; return { left, top, width, height }; };
  // Width, the phone's own top; then the drawing: the picture's left edge, its top, its width.
  it.each([
    [412, 24, -119.6, 52, 532.8],
    [393, 47, -111, 76, 504],
    [360, 24, -86.4, 56, 446.4],
    [440, 47, -127.6, 80, 568.8],
  ])('stands as drawn at %d wide', async (width, top, left, down, wide) => {
    const place = box(await show({ width, height: 900, top, bottom: 24 }));
    expect(place.left).toBeCloseTo(left, 3);
    expect(place.top).toBeCloseTo(down, 3);
    expect(place.width).toBeCloseTo(wide, 3);
    expect(place.height).toBeCloseTo((wide * 1280) / 720, 3);
  });

  it.each([320, 360, 375, 384, 390, 393, 402, 411, 414, 430, 440, 448, 673])('%d wide: no edge of it is seen, and its own colour stands over its first line', async (width) => {
    const ui = await show({ width, height: 900, top: 47, bottom: 24 });
    const { left, top, width: wide } = box(ui);
    expect(left).toBeLessThanOrEqual(0);
    expect(left + wide).toBeGreaterThanOrEqual(width);
    expect(style(ui, 'kr-above').height).toBeCloseTo(top + 1, 3);
  });

  it.each([
    ['iPhone 15', 393, 59], ['iPhone 16 Pro', 402, 62], ['iPhone 16 Pro Max', 440, 62], ['Pixel 8', 412, 50], ['Galaxy S24', 360, 36],
  ])('%s: under a higher clock it moves down, so the bars never cross the hair', async (_name, width, top) => {
    const place = box(await show({ width, height: 900, top, bottom: 24 }));
    const barsEnd = top + 12 + 44 + 4 + 2;
    expect(place.top + (68 / 720) * place.width).toBeGreaterThanOrEqual(barsEnd + 7.99);
  });
});

describe('on a phone', () => {
  const foot = (p: Placed) => p.y + p.height;
  const PIXEL = 0.4; // the phone puts every edge on a whole pixel, three to a point
  async function laid(phone: Phone) {
    const ui = await show(phone);
    const placed = onPhone(ui.container.children as unknown as Part[], { width: phone.width, height: phone.height, fontScale: phone.text ?? 1 });
    const by = (id: string) => placed.find((p) => p.part.props.testID === id) as Placed;
    const picture = by('kr-picture');
    expect(foot(picture)).toBeGreaterThan(by('kr-lower').y + 24); // it reaches under the round corners
    return { by, beard: picture.y + (256 / 720) * picture.width, lines: placed.filter((p) => String(p.part.props.testID).startsWith('kr-line-')) };
  }

  it.each<[string, Phone]>([
    ['412 by 915', S412],
    ['393 by 852', { width: 393, height: 852, top: 59, bottom: 34 }],
    ['440 by 956', { width: 440, height: 956, top: 62, bottom: 34 }],
    ['360 by 780', { width: 360, height: 780, top: 24, bottom: 24 }],
    ['412 by 915, text at 130 percent', { ...S412, text: 1.3 }],
    ['393 by 852, text at 130 percent', { width: 393, height: 852, top: 59, bottom: 34, text: 1.3 }],
    ['360 by 780, text at 130 percent', { width: 360, height: 780, top: 24, bottom: 24, text: 1.3 }],
  ])('%s: the lower part and Continue are whole and the face is free', async (_name, phone) => {
    const { by, beard, lines } = await laid(phone);
    const [lower, words, title, go] = ['kr-lower', 'kr-words', 'kr-title', 'kr-continue'].map(by);
    expect(Math.abs(foot(lower) - phone.height)).toBeLessThan(PIXEL);
    expect(lower.y).toBeGreaterThan(beard);
    expect(title.y).toBeGreaterThanOrEqual(words.y);
    expect(lines).toHaveLength(3);
    expect(foot(lines[2])).toBeLessThanOrEqual(foot(words) + PIXEL);
    expect(go.y).toBeGreaterThanOrEqual(foot(words));
    expect(go.height).toBeCloseTo(54, 0);
    expect(foot(go)).toBeLessThanOrEqual(phone.height - phone.bottom - 8 + PIXEL);
  });

  it.each<[string, Phone]>([
    ['360 by 640, text at 200 percent', { width: 360, height: 640, top: 24, bottom: 24, text: 2 }],
    ['320 by 568, text at 130 percent', { width: 320, height: 568, top: 20, bottom: 0, text: 1.3 }],
  ])('%s: the words scroll, the face stays free and Continue stays in view', async (_name, phone) => {
    const { by, beard, lines } = await laid(phone);
    expect(by('kr-lower').y).toBeGreaterThanOrEqual(beard - PIXEL);
    expect(foot(lines[2])).toBeGreaterThan(foot(by('kr-words')));
    expect(by('kr-words').height).toBeGreaterThan(100);
    expect(foot(by('kr-continue'))).toBeLessThanOrEqual(phone.height - phone.bottom - 8 + PIXEL);
  });
});

describe('the switches', () => {
  const NAMES = ['EXPO_PUBLIC_FF_COACH_AI_CREDITS', 'EXPO_PUBLIC_FF_ROMAN_CHAT'] as const;
  const saved = NAMES.map((name) => process.env[name]);
  afterEach(() => NAMES.forEach((name, i) => { if (saved[i] === undefined) delete process.env[name]; else process.env[name] = saved[i]; }));
  it.each([
    ['true', 'true', ['K5', 'K6', 'K7', 'KR', 'KC', 'K8']],
    ['true', 'false', ['K5', 'K6', 'K7', 'KC', 'K8']],
    ['false', 'true', ['K5', 'K6', 'K7', 'K8']],
    ['false', 'false', ['K5', 'K6', 'K7', 'K8']],
  ])('credits %s, Roman %s: the pages are %j', (credits, roman, pages) => {
    process.env.EXPO_PUBLIC_FF_COACH_AI_CREDITS = credits;
    process.env.EXPO_PUBLIC_FF_ROMAN_CHAT = roman;
    jest.isolateModules(() => {
      expect(Object.keys((require('../practiceSteps') as { PRACTICE_STEPS: object }).PRACTICE_STEPS)).toEqual(pages);
    });
  });
});
