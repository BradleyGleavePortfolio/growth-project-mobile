/** Review of HOME-NUMBERS-M, LS lens: the numbers of Home with the real letters of the fonts the app ships. */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import HomeDial from '../../../components/home/rings/HomeDial';
import HomeTile from '../../../components/home/rings/HomeTile';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const FONTS = path.dirname(require.resolve('@expo-google-fonts/inter/package.json')) + '/..';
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
const SERIF = font('cormorant-garamond/400Regular/CormorantGaramond_400Regular.ttf');
const INTER = font('inter/400Regular/Inter_400Regular.ttf');
const wide = (text: string, letter: (ch: string) => number, size: number, spacing: number) => [...text].reduce((w, ch) => w + letter(ch) * size + spacing, 0);

const phone = (width: number, fontScale: number) => { const size = { width, height: 844, scale: 3, fontScale }; Dimensions.set({ window: size, screen: size }); };
const noop = (): void => undefined;
type Line = { type: string; props: { style?: TextStyle }; children: (Line | string)[] | null };
const words = (n: Line): string => (n.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
const all = (n: Line | string): Line[] => (typeof n === 'string' ? [] : [n, ...(n.children ?? []).flatMap(all)]);
const sizeOf = (text: string) => {
  const found = all(screen.toJSON() as unknown as Line).find((n) => n.type === 'Text' && words(n) === text);
  if (!found) throw new Error(`no line ${text}`);
  return (StyleSheet.flatten(found.props.style) as TextStyle).fontSize as number;
};
const tile = (value: string, small = '') => <HomeTile label="Fasting" view={{ value, small, sub: '', progress: null }} onPress={noop} testID="t" />;
const running = (minutes: number) => {
  return { value: `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h ` : ''}${minutes % 60} m` };
};

it.each([[390], [393], [402], [430], [440]])('LS-C1: %i wide, 100%% text: a running fast of 16 h that fits its tile has the designed 26 at every minute', async (width) => {
  phone(width, 1);
  const room = (width - 60) / 2 - 30;
  const shrunk: string[] = [];
  const view = await render(tile('0 m', 'of 16 h'));
  let fits = 0;
  for (let minutes = 0; minutes < 1440; minutes += 1) {
    const { value } = running(minutes);
    const real = wide(value, SERIF, 26, 0.3) + wide(' of 16 h', INTER, 14, 0);
    if (real > room * 0.98) continue; // it does not fit with the same 2% kept free: a smaller size is right
    fits += 1;
    await view.rerender(tile(value, 'of 16 h'));
    const size = sizeOf(`${value} of 16 h`);
    if (size < 26) shrunk.push(`${value}: ${size.toFixed(1)} (${real.toFixed(1)} of ${room})`);
  }
  await view.unmount();
  expect({ fits, shrunk: shrunk.length, some: shrunk.slice(0, 4) }).toEqual({ fits, shrunk: 0, some: [] });
});

it.each(['0', '\u2014', '9,999', '10,250', '100,000', '-12', '\u221212.5', '\u2248 3,785', '1,234 g', '23 h 59 m', 'Connect', '\u00bd', '12\u00a0345'])('the tile and the ring hold "%s" at every width and text size', async (value) => {
  const out: string[] = [];
  for (const width of [320, 360, 375, 390, 402, 440]) for (const fontScale of [0.85, 1, 1.3, 2, 3.1]) {
    phone(width, fontScale);
    const a = await render(tile(value));
    const s = sizeOf(value);
    const real = [...value].reduce((w, ch) => w + (SERIF(ch) || 0.6) * s + 0.3, 0) * Math.min(fontScale, 1.3);
    if (real > (width - 60) / 2 - 30 || s < 8) out.push(`tile ${width} ${fontScale}: ${s} ${real}`);
    await a.unmount();
    const b = await render(<HomeDial label="Calories" view={{ value, unit: 'kcal left', sub: '', progress: 0.5 }} onPress={noop} accessibilityLabel="Calories, words" testID="d" />);
    const r = sizeOf(value);
    if ([...value].reduce((w, ch) => w + Math.max(SERIF(ch), /\d/.test(ch) ? 0.5 : 0) * r + 0.3, 0) * Math.min(fontScale, 1.15) > 72.5 || r < 8) out.push(`ring ${width} ${fontScale}: ${r}`);
    expect(screen.getByLabelText('Calories, words')).toBeTruthy();
    await b.unmount();
  }
  expect(out).toEqual([]);
});

it('an empty value draws an empty line and nothing breaks', async () => {
  phone(390, 1);
  const view = await render(tile(''));
  expect(view.getByTestId('t')).toBeTruthy();
});

it('the text size turned, the phone turned to a zoomed width and a value that grows while the page stands: the same as a page opened so', async () => {
  const steps = [[440, 1.3, '9 m'], [440, 1.3, '15 h 59 m'], [320, 1.3, '15 h 59 m'], [320, 0.85, '15 h 59 m'], [440, 1, '9 m']] as const;
  const opened: number[] = [];
  for (const [width, scale, value] of steps) {
    phone(width, scale);
    const fresh = await render(tile(value, 'of 16 h'));
    opened.push(sizeOf(`${value} of 16 h`));
    await fresh.unmount();
  }
  phone(440, 1);
  const view = await render(tile('9 m', 'of 16 h'));
  const standing: number[] = [];
  for (const [width, scale, value] of steps) {
    await act(async () => { phone(width, scale); });
    await view.rerender(tile(value, 'of 16 h'));
    standing.push(sizeOf(`${value} of 16 h`));
  }
  expect(standing).toEqual(opened);
  expect(new Set(opened).size).toBeGreaterThan(2);
});

it('the text size alone, with nothing else drawn again', async () => {
  phone(390, 1);
  await render(tile('15 h 59 m', 'of 16 h'));
  const before = sizeOf('15 h 59 m of 16 h');
  await act(async () => { phone(390, 1.3); });
  expect(sizeOf('15 h 59 m of 16 h')).toBeLessThan(before);
  await act(async () => { phone(390, 1); });
  expect(sizeOf('15 h 59 m of 16 h')).toBe(before);
});

it('VoiceOver: the tile is one button, its value and its unit read as one', async () => {
  phone(390, 1);
  const view = await render(tile('10 h 45 m', 'of 16 h'));
  expect(view.getByTestId('t').props.accessibilityLabel).toBe('Fasting, 10 h 45 m of 16 h');
});
