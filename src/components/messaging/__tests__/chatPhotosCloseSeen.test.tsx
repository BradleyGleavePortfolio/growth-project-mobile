/**
 * CHAT-PHOTO-SEE-M (growth-project-mobile#1245, LS round 1, B1): at full size a white screenshot of a phone lies under Close and under "1 of 2".
 * Both must be seen on it: an iPhone's window has no other way out.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));

import { ChatPhotos } from '../ChatPhotos';

type Part = { type: string; props: Record<string, unknown>; children: (Part | string)[] | null };
type Colour = [number, number, number];
const WHITE: Colour = [255, 255, 255];
/** A colour of the app laid over another one. */
const over = (colour: unknown, under: Colour): Colour => {
  if (typeof colour !== 'string' || colour === 'transparent') return under;
  const hex = /^#(..)(..)(..)$/.exec(colour);
  const [r, g, b, a = 1] = hex ? hex.slice(1).map((v) => parseInt(v, 16)) : (colour.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b].map((v, i) => v * a + under[i] * (1 - a)) as Colour;
};
const light = (c: Colour) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: Colour, b: Colour) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const styleOf = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as { backgroundColor?: string; color?: string };

/** How well the words or the sign in `is` stand out where a white picture lies under the whole of it. */
const seen = (tree: Part, is: (p: Part) => boolean): number => {
  const down = (p: Part, ground: Colour, inside: boolean): number | undefined => {
    const here = over(styleOf(p).backgroundColor, ground);
    const now = inside || is(p);
    if (now && p.type === 'Text') return contrast(over(styleOf(p).color ?? p.props.color, here), here);
    for (const c of p.children ?? []) { const found = typeof c === 'string' ? undefined : down(c, here, now); if (found) return found; }
    return undefined;
  };
  return (tree.children ?? []).map((c) => (typeof c === 'string' ? undefined : down(c, WHITE, false))).find((v) => v !== undefined) as number;
};

it('a white screenshot at full size: Close and the count stand out on it', async () => {
  const shot = (i: number) => ({ url: `https://files.example.com/${i}`, width: 1170, height: 2532 }); // an iPhone's own screenshot fills the window
  const u = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <ChatPhotos id="m1" photos={{ items: [shot(0), shot(1)], expiresAt: '', words: true }} onLongPress={jest.fn()} />
    </SafeAreaInsetsContext.Provider>,
  );
  await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  const find = (p: Part | string | null): Part | undefined => (!p || typeof p === 'string' ? undefined : p.props?.testID === 'chat-photo-viewer' ? p : (p.children ?? []).map(find).find(Boolean));
  const viewer = find({ type: '', props: {}, children: [u.toJSON()].flat() as unknown as Part[] }) as Part;
  const [close, count] = [seen(viewer, (p) => p.props.accessibilityLabel === 'Close photo'), seen(viewer, (p) => p.type === 'Text' && (p.children ?? []).join('') === '1 of 2')];
  expect({ close: close >= 3, count: count >= 4.5 }).toEqual({ close: true, count: true });
});
