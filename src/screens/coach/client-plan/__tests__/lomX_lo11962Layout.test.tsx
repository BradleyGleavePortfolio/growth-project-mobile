/** LO round 2: the rest, at rest and typed, as the phone's own layout engine places it, on both pages that draw it. */
jest.mock('../../../../components/coach/workout-builder/StepperField', () => jest.requireActual('../../../../components/coach/workout-builder/StepperField.lomX'));
jest.mock('../../../../screens/coach/client-plan/PlanExercisePage', () => jest.requireActual('../../../../screens/coach/client-plan/PlanExercisePage.lomX'));
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { drawnPanel } from '../../../../components/coach/workout-builder/drawnPanel';
import { spacing } from '../../../../theme/tokens';
import { ExercisePageLook } from '../PlanExercisePage';

type Props = React.ComponentProps<typeof ExercisePageLook>;
const look = (more: Partial<Props> = {}): Props => ({
  id: 'any-exercise', title: 'Full body A', under: 'Saved as you change it.', letter: 'C', name: 'Barbell Bench Press', rounds: null, clientFirst: 'Jordan', place: null, remove: 'Remove from this day',
  row: { sets: 3, reps_or_duration_seconds: 45, unit: 'seconds', weight_lbs: 187.5, rest_seconds: 120 },
  note: { value: 'Elbows tucked', max: 500, label: 'Note for the client', spoken: 'Note' }, can: { up: true, down: false },
  onChange: jest.fn(), onNote: jest.fn(), onMove: jest.fn(), onSwap: jest.fn(), onRemove: jest.fn(), onClose: jest.fn(), ...more,
});
const DRAWN: NonNullable<Props['drawn']> = { i: 0, facts: 'Chest \u00b7 Barbell', card: { ...drawnPanel, paddingVertical: spacing.sm }, load: true, buttonsOff: false, boxesOff: false, held: false, dim: false };
const LOOKS: [string, Partial<Props>][] = [['a client\'s day', {}], ['the builder', { drawn: DRAWN }]];
const page = (props: Props, width: number) => (
  <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height: 844 } }}>
    <QueryClientProvider client={new QueryClient()}><ExercisePageLook {...props} /></QueryClientProvider>
  </SafeAreaProvider>);
function known(part: Part): Part {
  const { marginStart, borderLeftWidth = 0, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (/_Italic$/.test(style.fontFamily ?? '')) style.fontFamily = style.fontFamily.replace('_Italic', '');
  if (marginStart != null) style.marginLeft = marginStart;
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const find = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : find(c, id)), undefined));
const said = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(said).join(''));
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part));
const right = (p: Placed) => p.x + p.width;
const end = (p: Placed) => p.y + p.height;
const lay = (width: number, fontScale: number) => onPhone([known(find([screen.toJSON()].flat()[0] as unknown as Part, 'any-exercise-page')!)], { width, height: 844, fontScale });
const before = Dimensions.get('window');
afterAll(() => Dimensions.set({ window: before, screen: before }));
const size = (width: number, fontScale: number) => { const w = { width, height: 844, scale: 3, fontScale }; Dimensions.set({ window: w, screen: w }); };
const show = async (props: Props, width: number, fontScale: number) => { size(width, fontScale); const v = await render(page(props, width)); await screen.findByTestId('any-exercise-done'); return v; };
const round = (n: number) => Math.round(n * 10) / 10;
const box = () => screen.getByLabelText('Rest in seconds');

describe.each(LOOKS)('%s', (_n, own) => {
  it.each([320, 360, 390, 430].flatMap((w) => [1, 1.3, 2].map((f) => [w, f] as const)))('%d wide, text times %d: nothing moves on the tap, and nothing leaves the page, for 0:10, 3:00 and none', async (width, fontScale) => {
    for (const rest_seconds of [10, 180, 0]) {
      const props = look(own); props.row = { ...props.row, rest_seconds };
      const v = await show(props, width, fontScale);
      const one = lay(width, fontScale);
      await fireEvent.press(screen.getByLabelText(/^Rest, /));
      expect(box().props.value).toBe(String(rest_seconds));
      const two = lay(width, fontScale);
      // Every part but the rest's own words, its button and its box: the same place and the same size.
      const others = (all: Placed[]) => {
        const rest = all.findIndex((p) => /^Rest(,| in )/.test(String(p.part.props.accessibilityLabel)));
        const own_ = new Set([rest]);
        for (let i = rest - 1; i >= 0 && !/^Decrease rest/.test(nameOf(all[i])) && !/Ionicons|Text/.test(all[i].part.type); i -= 1) own_.add(i); // what stands around the words
        return all.filter((p, i) => !own_.has(i)).map((p) => [p.part.type, p.part.props.testID ?? '', p.part.props.accessibilityLabel ?? '', p.x, p.y, p.width, p.height].map((x) => (typeof x === 'number' ? round(x) : x)).join(' '));
      };
      expect(others(two)).toEqual(others(one));
      for (const all of [one, two]) {
        const seen = all.filter((p) => p.width > 0 && (StyleSheet.flatten(p.part.props.style as object) as any)?.position !== 'absolute');
        expect(seen.filter((p) => p.x < -0.5 || right(p) > width + 0.5).map(nameOf)).toEqual([]);
        const [down, up] = ['Decrease rest', 'Increase rest'].map((n) => all.find((p) => nameOf(p) === n)!);
        const rest = all.find((p) => /^Rest(,| in )/.test(String(p.part.props.accessibilityLabel)))!;
        expect([rest.x >= right(down) - 0.5, right(rest) <= up.x + 0.5]).toEqual([true, true]); // it lies on neither button
      }
      const wordsButton = one.filter((p) => p.part.props.accessibilityRole === 'button' && /^(0:10|3:00|none)$/.test(said(p.part)) && p.height >= 44);
      expect(wordsButton.map((b) => b.width >= 44)).toEqual([true]);
      await act(async () => { v.unmount(); });
    }
  });
  it.each([[320, 0.82], [320, 0.88], [320, 0.94], [360, 0.82], [375, 1], [375, 1.1], [412, 1.15], [393, 1], [414, 1.15]])('%d wide, text times %s: every label stands beside its buttons or whole over them, and all signs under each other', async (width, fontScale) => {
    const v = await show(look(own), width, fontScale);
    const all = lay(width, fontScale);
    const lines = ['sets', 'seconds', 'load', 'rest'].map((n) => { const i = all.findIndex((p) => nameOf(p) === `Decrease ${n}`); return { minus: all[i], label: all.slice(0, i).reverse().find((p) => p.part.type === 'Text' && said(p.part))! }; });
    expect(lines.map((l) => said(l.label.part))).toEqual(['Sets', 'Seconds', 'Load in lb', 'Rest']);
    expect([`${width} ${fontScale}`, ...lines.map((l) => (right(l.label) <= l.minus.x + 0.5 && end(l.label) > l.minus.y ? 'beside' : 'over'))]).toEqual([`${width} ${fontScale}`, 'beside', 'beside', 'beside', 'beside']);
    await act(async () => { v.unmount(); });
  });
  it('the longest rest four digits can make, 9999, stands on one line at 320 wide and with large text', async () => {
    const out: unknown[] = [];
    for (const [width, fontScale] of [[320, 1], [320, 2], [390, 1], [390, 2]]) {
      const props = look(own); props.row = { ...props.row, rest_seconds: 9999 };
      const v = await show(props, width, fontScale);
      const words = lay(width, fontScale).find((p) => /^Rest, /.test(String(p.part.props.accessibilityLabel)))!;
      out.push([width, fontScale, said(words.part), words.height < 44]);
      await act(async () => { v.unmount(); });
    }
    expect(out).toEqual([[320, 1, '166:39', true], [320, 2, '166:39', true], [390, 1, '166:39', true], [390, 2, '166:39', true]]);
  });
  it('ANDROID: the keyboard is closed with the phone\'s own Back while the rest is typed: it reads as a time again', async () => {
    const was = Platform.OS;
    (Platform as { OS: string }).OS = 'android';
    try {
      const props = look(own); props.row = { ...props.row, rest_seconds: 40 };
      const v = await show(props, 390, 1);
      await fireEvent.press(screen.getByLabelText(/^Rest, /));
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 } }); });
      await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 } }); });
      const shows = screen.queryByLabelText('Rest in seconds')?.props.value ?? screen.getByLabelText(/^Rest, /).props.children;
      await act(async () => { v.unmount(); });
      expect(shows).toBe('0:40');
    } finally { (Platform as { OS: string }).OS = was; }
  });
});
