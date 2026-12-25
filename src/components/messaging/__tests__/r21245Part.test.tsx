/** Seat LS round 2, attack on the full size and the bubble. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
import { StyleBBubble } from '../StyleBThread';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { withoutLink } from '../threadPage';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const AT = '2026-12-24T12:40:00.000Z';
const shot = (i: number, url: string | null = `https://files.example.com/${i}?token=t${i}`) => ({ url, width: 1170, height: 2532 });
const row = (photos: unknown[], o: Record<string, unknown> = {}) => ({ id: 'm1', sender_id: 'client-1', body: 'k', created_at: AT, card: { card_type: 'photo', ref_id: null, snapshot: { photos, expires_at: '2026-12-24T12:55:00.000Z', words: true } }, ...o });
const bubbleOf = (raw: Record<string, unknown>) => ({ id: 'm1', body: String(raw.body), created_at: AT, ...bubbleV2Fields(readThreadV2Fields(raw), 'client-1', null) });
const chat = (raw: Record<string, unknown>, key = 'a') => (
  <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><View key={key} style={{ paddingHorizontal: 16 }}>
    <StyleBBubble message={bubbleOf(raw)} isMe state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} />
  </View></SafeAreaInsetsContext.Provider>
);
const say = (s: string) => process.stderr.write(`LS ${s}\n`);
type Colour = [number, number, number];
const over = (colour: unknown, under: Colour): Colour => {
  if (typeof colour !== 'string' || colour === 'transparent') return under;
  const hex = /^#(..)(..)(..)$/.exec(colour);
  const [r, g, b, a = 1] = hex ? hex.slice(1).map((v) => parseInt(v, 16)) : (colour.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b].map((v, i) => v * a + under[i] * (1 - a)) as Colour;
};
const light = (c: Colour) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: Colour, b: Colour) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const styleOf = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as { backgroundColor?: string; color?: string; opacity?: number };
const mix = (top: Colour, under: Colour, a: number) => top.map((v, i) => v * a + under[i] * (1 - a)) as Colour;

it('RQ1 Close and the count on every grey and on strong colours, still and pressed, and where they stand', async () => {
  const u = await render(chat(row([shot(0), shot(1)])));
  await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  const find = (p: Part | string | null, is: (x: Part) => boolean): Part | undefined => (!p || typeof p === 'string' ? undefined : is(p) ? p : (p.children ?? []).map((c) => find(c as Part, is)).find(Boolean));
  const root = { type: '', props: {}, children: [u.toJSON()].flat() } as unknown as Part;
  const viewer = find(root, (p) => p.props.testID === 'chat-photo-viewer') as Part;
  const kids = (viewer.children ?? []).filter((c): c is Part => typeof c !== 'string');
  const place = (is: (p: Part) => boolean) => kids.findIndex((k) => !!find(k, is));
  const [pages, count, close] = [place((p) => p.props.testID === 'chat-photo-pages'), place((p) => p.type === 'Text' && (p.children ?? []).join('') === '1 of 2'), place((p) => p.props.accessibilityLabel === 'Close photo')];
  say(`RQ1 order in the window: pages ${pages}, count ${count}, close ${close}`);
  expect([pages >= 0, count > pages, close > pages]).toEqual([true, true, true]); // drawn over the pages, and not inside what zooms
  const isClose = kids[close]; const disc = (isClose.children ?? [])[0] as Part; const cross = find(disc, (p) => p.type === 'Text') as Part;
  const words = find(kids[count], (p) => p.type === 'Text') as Part; const ground = find(kids[count], (p) => (p.children ?? []).includes(words as never)) as Part;
  const pictures: Colour[] = [...Array.from({ length: 256 }, (_x, i) => [i, i, i] as Colour), [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [247, 238, 217], [26, 26, 24], [61, 60, 55]];
  const worst = { cross: 99, crossPressed: 99, count: 99, discWhite: 0, discLight: 0, discDark: 0, discLeast: 99, crossOnPictureWhereDiscIsLost: 0 };
  for (const under of pictures) for (const beside of [under, [255, 255, 255] as Colour, [0, 0, 0] as Colour]) { // beside: the other half of a mixed picture
    for (const p of [under, beside]) {
      const d = over(styleOf(disc).backgroundColor, over(styleOf(isClose).backgroundColor, p)); const x = over(styleOf(cross).color ?? cross.props.color, d);
      worst.cross = Math.min(worst.cross, contrast(x, d)); worst.crossPressed = Math.min(worst.crossPressed, contrast(mix(x, p, 0.85), mix(d, p, 0.85)));
      const g = over(styleOf(ground).backgroundColor, p); worst.count = Math.min(worst.count, contrast(over(styleOf(words).color, g), g));
      const least = contrast(d, p); if (least < worst.discLeast) { worst.discLeast = least; worst.crossOnPictureWhereDiscIsLost = contrast(x, p); }
    }
  }
  const d = over(styleOf(disc).backgroundColor, over(styleOf(isClose).backgroundColor, [0, 0, 0]));
  worst.discWhite = contrast(d, [255, 255, 255]); worst.discLight = contrast(d, [200, 200, 200]); worst.discDark = contrast(d, [26, 26, 24]);
  say(`RQ1 ${JSON.stringify(Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, Math.round(v * 100) / 100])))}; the disc falls under 3 to 1 on greys ${pictures.slice(0, 256).filter((p) => contrast(d, p) < 3).map((p) => p[0]).filter((_v, i, a) => i === 0 || i === a.length - 1)}`);
  expect([worst.cross >= 3, worst.crossPressed >= 3, worst.count >= 4.5, worst.discWhite >= 3, worst.discLight >= 3]).toEqual([true, true, true, true, true]);
});

it.each([[320, 1], [320, 2], [320, 3.1], [375, 3.1], [390, 3.1]])('RQ2 %i wide, words at %f: the ground of the count is around all of its words and does not touch Close', async (width, fontScale) => {
  Object.assign(mockWindow, { width });
  const u = await render(chat(row([shot(0), shot(1), shot(2)]))); await fireEvent.press(u.getByTestId('chat-photo-m1-2'));
  const laid = onPhone([u.toJSON() as unknown as Part], { width, height: 844, fontScale });
  const of = (is: (p: Part) => boolean) => laid.filter(({ part }) => is(part)).map(({ x, y, width: w, height }) => ({ x, y, w, h: height }))[0];
  const words = (p: Part) => p.type === 'Text' && (p.children ?? []).join('') === '3 of 3';
  const [text, ground, close] = [of(words), of((p) => (p.children ?? []).some((c) => typeof c !== 'string' && words(c))), of((p) => p.props.accessibilityLabel === 'Close photo')];
  say(`RQ2 ${width} at ${fontScale}: words ${JSON.stringify(text)} ground ${JSON.stringify(ground)} close ${JSON.stringify(close)}`);
  expect(ground.x).toBeLessThanOrEqual(text.x); expect(ground.x + ground.w).toBeGreaterThanOrEqual(text.x + text.w); expect(ground.h).toBeGreaterThanOrEqual(text.h);
  expect(ground.x + ground.w).toBeLessThan(close.x);
  Object.assign(mockWindow, { width: 390 }); await act(async () => u.unmount());
});

it('RQ3 after a full size that failed, the row drawn anew (scrolled far away and back, no signal)', async () => {
  const u = await render(chat(row([shot(0), shot(1)]))); await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  await fireEvent(u.getByTestId('chat-photo-full-0'), 'error', { nativeEvent: {} });
  const now = () => [0, 1].map((i) => (u.queryByTestId(`chat-photo-image-m1-${i}`) ? 'picture' : 'sign'));
  const v2 = readThreadV2Fields(row([shot(0), shot(1)]));
  const lost = withoutLink({ id: 'm1', sender_role: 'client' as const, created_at: AT, v2 }, shot(0).url as string).v2?.photos?.items ?? [];
  await u.rerender(chat(row(lost))); const stays = now();
  await u.rerender(chat(row(lost), 'b')); say(`RQ3 same row ${stays}, drawn anew ${now()}`);
});
