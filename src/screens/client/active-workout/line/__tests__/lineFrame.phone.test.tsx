/**
 * LINE-FRAME-M: the frame of the "Line by line" pages, laid out by the phone's own engine with the app's own letters: where
 * the top row, the margins and the button stand on five phones, that every line stands where the drawing has it, and that
 * nothing is cut with the drawn words, at normal text and at 130 and 200 percent.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, StyleSheet, View, type TextStyle } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LinePage, type LineDraw, type LinePageProps } from '../LinePage';
import { foot, lineColors, steps } from '../lineRules';
import { DRAWN, LAST, NOTE, PAGES, PHONES, clip, lead, set, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));

const nothing = () => undefined;
const box = (piece: LineDraw): LineDraw => (piece.kind === 'box' ? { ...piece, draw: (row) => <View testID="box" style={{ height: row.height }} /> } : piece);
const DARK = ['start', 'rest'];
async function open(phone: LinePhone, name: string, more: Partial<LinePageProps> = {}, scale = PAGES[name].scale ?? 1): Promise<Placed[]> {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  const { page, groups } = PAGES[name];
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LinePage
        page={page} dark={DARK.includes(page)} top={page === 'start' ? 'back' : page === 'done' ? 'cross' : 'dots'} onTop={nothing} onBack={nothing}
        bar={[1, 1 / 3, 0, 0, 0, 0, 0, 0]} button={{ label: 'Done', onPress: nothing }} groups={groups.map((group) => group.map(box))} {...more}
      />
    </SafeAreaProvider>,
  );
  return placed(phone, scale);
}
function placed(phone: LinePhone, scale = 1): Placed[] {
  const [width, height, top, bottom] = PHONES[phone];
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
const by = (all: Placed[], testID: string): Placed => {
  const found = all.find((one) => one.part.props.testID === testID);
  if (!found) throw new Error(`not on the page: ${testID}`);
  return found;
};
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
/** The texts of the middle, each from its tallest letter to its lowest, as its phone draws it. */
const inks = (all: Placed[]) => {
  const middle = by(all, 'line-middle');
  return all.filter((one) => one.part.type === 'Text' && one.y >= middle.y - 40 && one.y < middle.y + middle.height).slice(0)
    .filter((one) => words(one.part) !== 'Done')
    .map((one) => {
      const style = StyleSheet.flatten(one.part.props.style as TextStyle);
      const { fontSize: size, lineHeight: line, fontFamily } = style as { fontSize: number; lineHeight: number; fontFamily: string };
      const inter = fontFamily.startsWith('Inter');
      const tall = (inter ? 1.21 : 1.211) * size;
      const pad = Number(style.paddingVertical ?? 0);
      // Android and the browser draw in the middle of a low line; an iPhone starts at its foot's descent and runs over its top.
      const lifted = Platform.OS === 'ios' && line < tall ? tall - line : (tall - line) / 2;
      const from = one.y + pad - lifted;
      const time = String(style.fontVariant).includes('tabular');
      return { text: words(one.part), size, x: one.x, width: one.width, top: from + (inter ? 0.235 : time ? 0.29 : 0.19) * size, lines: Math.round((one.height - 2 * pad) / line) };
    });
};
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(() => jest.restoreAllMocks());

/** A point, and the third of one to which a phone rounds what it lays out. */
const NEAR = 1.34;
const FIVE = Object.keys(PHONES) as LinePhone[];

describe.each(FIVE)('%s', (phone) => {
  const [W, H, top, bottom] = PHONES[phone];

  it('the frame: the top row, the margins and the button', async () => {
    for (const name of ['start', 'now', 'rest', 'pair', 'done']) {
      const all = await open(phone, name);
      expect(by(all, 'line-top')).toMatchObject({ x: 0, y: top, width: W, height: 48 });
      const icon = by(all, name === 'done' ? 'line-cross' : 'line-dots');
      expect([icon.x + icon.width, icon.width, icon.height]).toEqual([W - 24, 48, 48]);
      const drawing = all[all.indexOf(icon) + 1];
      expect(drawing.x + drawing.width).toBeCloseTo(W - 24, 0); // the drawing itself meets the margin
      if (name === 'start') expect(by(all, 'line-back')).toMatchObject({ x: 24, y: top, width: 48, height: 48 });
      else {
        const bar = by(all, 'line-bar');
        expect([bar.x, bar.x + bar.width]).toEqual([24, W - 24 - 48 - 8]);
        const parts = all.filter((one) => one.height === 4 && one.y === bar.y && (one.part.children ?? []).length === 1);
        expect(parts).toHaveLength(8);
        expect(Math.round(parts[1].x - parts[0].x - parts[0].width)).toBe(5);
        expect(bar.y).toBeCloseTo(top + 22, 0);
      }
      const button = by(all, 'line-button');
      expect(button).toMatchObject({ x: 24, width: W - 48, height: 60 });
      expect(H - button.y - button.height).toBeCloseTo(Math.max(16, bottom + 8), 0);
    }
  });

  it.each(DRAWN.filter(([on]) => on === phone).map(([, name, frame]) => [name, frame] as const))('%s: every line stands where the drawing has it', async (name, frame) => {
    const { page, groups, scale = 1 } = PAGES[name];
    for (const os of ['ios', 'android'] as const) {
      jest.replaceProperty(Platform, 'OS', os);
      const all = await open(phone, name);
      if (frame) {
        const film = by(all, 'line-clip');
        expect([film.x, film.width]).toEqual([24, W - 48]);
        expect(Math.abs(film.y - frame[0])).toBeLessThanOrEqual(NEAR);
        expect(Math.abs(film.height - frame[1])).toBeLessThanOrEqual(NEAR);
      }
      const rows = steps({ page, groups, W, H, scale, room: H - top - 48 - 60 - foot(bottom) }).rows.filter((row) => row.size && row.piece?.kind !== 'figure');
      const drawn = inks(all).filter(({ text }) => !['30', 'sec'].includes(text));
      expect(drawn.map(({ text }) => text)).toEqual(rows.map((row) => row.text));
      rows.forEach((row, i) => expect([name, os, row.text, Math.abs(drawn[i].top - (row.y + top + 48)) <= NEAR]).toEqual([name, os, row.text, true]));
      const button = by(all, 'line-button');
      const last = rows[rows.length - 1];
      if (page !== 'done') expect(last.y + top + 48 + last.height).toBeLessThan(button.y - 28);
      expect(all.some((one) => one.part.props.testID === 'line-fade')).toBe(false);
      await screen.unmount();
    }
  });

  it('nothing is cut: every word is whole, on as many lines as were counted, inside the margins', async () => {
    for (const scale of [1, 1.3, 2]) for (const name of Object.keys(PAGES)) {
      const all = await open(phone, name, {}, scale);
      const { page, groups } = PAGES[name];
      const { rows, step } = steps({ page, groups, W, H, scale, room: H - top - 48 - 60 - foot(bottom) });
      const middle = by(all, 'line-middle');
      const content = all[all.indexOf(middle) + 1];
      for (const { text, size, x, width, lines } of inks(all)) {
        const row = rows.find((one) => one.text === text);
        expect(x).toBeGreaterThanOrEqual(24 - 0.083 * size - 0.5); // the air before a first figure, no more
        expect(x + width).toBeLessThanOrEqual(W - 24 + 12.5); // a line that never turns has 12 to spare in the margin
        if (row) expect([name, scale, text, lines <= row.lines!]).toEqual([name, scale, text, true]);
      }
      // All of it is in the middle, or the middle scrolls and says so.
      if (step < 7) expect(content.height).toBeLessThanOrEqual(middle.height + 1);
      else expect(by(all, 'line-fade')).toMatchObject({ height: 24, y: middle.y + middle.height - 24 });
      await screen.unmount();
    }
  });
});

describe('what a page may ask of the frame', () => {
  const now = PAGES.now.groups;

  it('the keyboard: the button stands 12 over it, the clip and the note step aside', async () => {
    await open('MEDIUM', 'now', { typing: true });
    const show = (keys: number) => act(async () => {
      DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: 852 - keys, width: 393, height: keys }, duration: 0, easing: 'keyboard' });
    });
    for (let n = screen.getByTestId('line-top').parent; n; n = n.parent) {
      if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 852 } }, persist: nothing });
    }
    await show(336);
    const all = placed('MEDIUM');
    const button = by(all, 'line-button');
    expect(852 - 336 - button.y - button.height).toBeCloseTo(12, 0);
    expect(screen.queryByTestId('line-clip')).toBeNull();
    expect(inks(all).map(({ text }) => text)).toEqual(['Set 2 of 3', 'Goblet Squat', '35\u00a0lb, 10\u00a0times', 'Last time 30 lb']);
    await act(async () => { DeviceEventEmitter.emit('keyboardWillHide', { endCoordinates: { screenX: 0, screenY: 852, width: 393, height: 0 }, duration: 0, easing: 'keyboard' }); });
  });

  it('a long note is cut at whole words; a tap opens it, the page then scrolls, a second tap closes it', async () => {
    const long = [1, 2, 3].map(() => NOTE.replace('stop the set', 'rest')).join(' ');
    await open('MEDIUM', 'now', { groups: [...now.slice(0, 2), [{ kind: 'coach', text: long }]] });
    const note = screen.getByTestId('line-coach');
    expect(note.props.accessibilityLabel).toBe(long); // a screen reader hears all of it
    expect(screen.queryByText(long)).toBeNull();
    expect(screen.queryByTestId('line-fade')).toBeNull();
    await act(async () => { fireEvent.press(note); });
    expect(screen.getByText(long)).toBeTruthy();
    expect(screen.getByTestId('line-fade')).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getByTestId('line-coach')); });
    expect(screen.queryByText(long)).toBeNull();
  });

  it('a line that can be tapped has an area 48 high at least', async () => {
    const all = await open('MEDIUM', 'now', { groups: [[clip()], set('Goblet Squat', lead('35 lb, 10 times'), { ...LAST, onPress: nothing } as LineDraw)] });
    const last = by(all, 'line-last');
    const { top, bottom } = last.part.props.hitSlop as { top: number; bottom: number };
    expect(last.height + top + bottom).toBeGreaterThanOrEqual(48);
    expect(top).toBe(bottom);
  });

  it('the button: full, an outline, filled again, waiting, off', async () => {
    const press = jest.fn();
    const fill = () => StyleSheet.flatten(screen.getByTestId('line-fill').props.style);
    await open('MEDIUM', 'now', { button: { label: 'Done', onPress: press } });
    await act(async () => { fireEvent.press(screen.getByTestId('line-button')); });
    expect(press).toHaveBeenCalledTimes(1);
    expect(fill()).toMatchObject({ backgroundColor: lineColors.light.button, opacity: 1 });
    expect(screen.queryByTestId('line-edge')).toBeNull();
    await screen.unmount();
    await open('MEDIUM', 'now', { button: { label: 'Done', look: 'outline', onPress: press } });
    expect(StyleSheet.flatten(screen.getByTestId('line-edge').props.style)).toMatchObject({ borderColor: lineColors.light.edge, borderWidth: 1 });
    expect(fill()).toMatchObject({ opacity: 0 });
    expect(StyleSheet.flatten(screen.getByText('Done').props.style)).toMatchObject({ color: lineColors.light.ink });
    await screen.unmount();
    await open('MEDIUM', 'now', { button: { label: 'Send to Sam', busy: true, onPress: press } });
    expect(screen.getByRole('button', { name: 'Send to Sam' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    await act(async () => { fireEvent.press(screen.getByTestId('line-button')); });
    expect(press).toHaveBeenCalledTimes(1);
    // The waiting circle has the color the words would have, on an outline too.
    const waits = () => placed('MEDIUM').find((one) => /ActivityIndicator/.test(one.part.type))!.part.props.color;
    expect(waits()).toBe(lineColors.light.onButton);
    await screen.unmount();
    await open('MEDIUM', 'now', { button: { label: 'Send to Sam', look: 'outline', busy: true, onPress: press } });
    expect(waits()).toBe(lineColors.light.ink);
  });

  it('is read out in one order: the top row, the label, the name, the numbers, last time, the note, the button', async () => {
    await open('MEDIUM', 'now', { groups: [now[0], set('Goblet Squat', { ...lead('35 lb, 10 times'), spoken: '35 pounds, 10 times. Change', onPress: nothing } as LineDraw, LAST), now[2]] });
    const said: string[] = [];
    const walk = (part: Part | string) => {
      if (typeof part === 'string') return;
      const { accessibilityLabel, accessible } = part.props;
      if (accessibilityLabel) said.push(String(accessibilityLabel));
      else if (part.type === 'Text') said.push(words(part));
      if (accessibilityLabel || accessible) return;
      (part.children ?? []).forEach(walk);
    };
    ([] as Part[]).concat(screen.toJSON() as unknown as Part).forEach(walk);
    expect(said).toEqual(['Progress', 'More', 'Set 2 of 3', 'Goblet Squat', '35 pounds, 10 times. Change', 'Last time 30 lb', 'Slow on the way down.', 'Done']);
    expect(screen.getByTestId('line-bar').props).toMatchObject({ accessibilityRole: 'progressbar', accessibilityValue: { min: 0, max: 100, now: 17 } });
  });

  it('a name with a hyphen on two lines is not turned at its hyphen, and is said as it is written', async () => {
    const name = 'Then Push-up, 8\u00a0times';
    await open('360x780', 'pair', { groups: [...PAGES.pair.groups.slice(0, 2), [{ kind: 'then', text: name }]] }, 2);
    // U+2011 looks like the hyphen and has its width in these letters, and no phone turns a line there.
    expect(screen.getByText('Then Push\u2011up, 8\u00a0times').props.accessibilityLabel).toBe(name);
    await screen.unmount();
    await open('412x915', 'pair', { groups: [...PAGES.pair.groups.slice(0, 2), [{ kind: 'then', text: name }]] });
    expect(screen.getByText(name)).toBeTruthy(); // on one line there is nothing to turn
  });

  it('a page can draw over the middle where a line stands, and a list has the frame too', async () => {
    const over = jest.fn(() => null);
    await open('MEDIUM', 'pair', { over });
    const [rows, colors] = over.mock.calls[0] as unknown as Parameters<NonNullable<LinePageProps['over']>>;
    expect(colors.tie).toBe('#C9A961');
    const name = rows.find((row) => row.piece?.kind === 'name')!;
    const second = rows.find((row) => row.piece?.kind === 'then')!;
    expect(second.y + second.height - name.y).toBeGreaterThan(80);
    await screen.unmount();
    const all = await open('MEDIUM', 'now', { groups: undefined, button: undefined, children: <View testID="row" style={{ height: 52 }} /> });
    expect(by(all, 'row')).toMatchObject({ x: 24, width: 345, height: 52 });
  });
});
