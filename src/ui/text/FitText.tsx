/**
 * FitText: a number, an amount or a name on one line. It has the size the design gives it. Only what is too long for its
 * place gets a smaller one, worked out here from its letters and the room, never by the phone.
 *
 * Never put adjustsFontSizeToFit on a text with a line height. An iPhone fits such a text a second time when it draws it,
 * to the height it was laid out in. On a phone with three pixels a point that height can come out a hair short (31.99999
 * for 32: a top at a third of a point, a text that reaches over 128, 256 or 512 pt). The line height does not shrink with
 * the letters, so no readable size fits: Home drew a 25 pt number at 6.4 pt and a 26 pt one at 4 (measured on the simulated
 * iPhone). iOS never reads minimumFontScale. HOME-NUMBERS-M.
 */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, type StyleProp, type TextProps, type TextStyle } from 'react-native';

/** What a letter takes, in hundredths of its size: the widest of the weights and figures the app draws (FitText.test). */
const CHARS = " 0123456789,.:/%$£€+-–—≈·'’()&ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz−";
const SERIF = [
  24, 51, 50, 50, 50, 50, 50, 50, 50, 50, 50, 23, 21, 21, 35, 58, 51, 51, 69, 40, 33, 52, 83, 52, 20, 15, 20, 31, 31, 71, 71, 57, 69, 70, 55, 52, 72, 77, 34, 33, 66,
  54, 85, 73, 77, 55, 77, 69, 50, 64, 70, 67, 94, 66, 62, 60, 42, 52, 42, 52, 42, 31, 45, 51, 28, 26, 50, 27, 77, 52, 49, 52, 50, 37, 34, 34, 50, 44, 68, 44, 44, 41, 40,
];
const SANS = [
  29, 66, 65, 65, 65, 67, 65, 65, 65, 65, 65, 32, 32, 32, 38, 101, 66, 63, 68, 68, 65, 50, 100, 68, 32, 33, 30, 40, 40, 67, 73, 66, 74, 73, 61, 60, 75, 75, 28, 58, 71,
  57, 93, 76, 77, 65, 78, 66, 66, 67, 75, 73, 102, 72, 72, 66, 58, 63, 59, 63, 60, 39, 63, 62, 27, 27, 57, 27, 91, 62, 61, 63, 63, 40, 55, 36, 62, 59, 84, 57, 59, 57, 68,
];

/** A picture (emoji), whole: a flag of two letters, one spelled in tags, a skin tone, a joined one, a digit in a key. */
const PICTURE = /[\u{1F1E6}-\u{1F1FF}]{2}|[\d#*]\uFE0F?\u20E3|(?:[\u{1F000}-\u{1FAFF}]|\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]|\u200D\p{Extended_Pictographic})*/gu;
/** Android draws one 1.245 wide; an unknown letter's 100 would cut a name with two. */
const PICTURE_WIDTH = 130;

/** A text and the style it is drawn in. */
export type Part = readonly [text: string, style: StyleProp<TextStyle>];

/** True once the app's own letters are given up (App.tsx): the phone draws its own then, wider than the serif and no wider than the sans. */
let phoneLetters = false;
export const setPhoneLetters = (on: boolean): void => { phoneLetters = on; };
export const usesPhoneLetters = (): boolean => phoneLetters;

/** How wide these stand beside each other on one line, in pt, at 100% text. */
export function lineWidth(parts: readonly Part[]): number {
  return parts.reduce((sum, [text, style]) => {
    const { fontFamily, fontSize = 14, letterSpacing = 0, textTransform } = StyleSheet.flatten(style) ?? {};
    const ems = !phoneLetters && fontFamily?.startsWith('Cormorant') ? SERIF : SANS;
    let pictures = 0;
    const letters = (textTransform === 'uppercase' ? text.toUpperCase() : text).replace(PICTURE, () => { pictures += 1; return ''; });
    return [...letters].reduce((w, ch) => w + ((ems[CHARS.indexOf(ch)] ?? 100) / 100) * fontSize + letterSpacing, sum + pictures * ((PICTURE_WIDTH / 100) * fontSize + letterSpacing));
  }, 0);
}

/** 1 when they fit in `room` pt as designed, else the share of their size at which they do. 2% stays free: Android draws whole pixels. */
export const fitShare = (room: number, textScale: number, parts: readonly Part[]): number =>
  Math.min(1, (Math.max(room, 1) * 0.98) / (lineWidth(parts) * textScale));

const sized = (style: StyleProp<TextStyle>, share: number): TextStyle | null => {
  const { fontSize = 14, letterSpacing = 0 } = StyleSheet.flatten(style) ?? {};
  return share < 1 ? { fontSize: fontSize * share, letterSpacing: letterSpacing * share } : null;
};

export interface FitTextProps extends Omit<TextProps, 'children' | 'numberOfLines' | 'adjustsFontSizeToFit' | 'minimumFontScale'> {
  children: string;
  /** The width of its place, in pt, or how it follows from the window's (and the text size, beside other words). */
  room: number | ((windowWidth: number, fontScale: number) => number);
  /** A smaller text after it on the same line ("of 165"); both shrink as one. */
  tail?: Part | null;
}

export function FitText({ children, room, tail, style, ...rest }: FitTextProps): React.ReactElement {
  const { width, fontScale } = useWindowDimensions();
  const share = fitShare(typeof room === 'number' ? room : room(width, fontScale), Math.min(fontScale, rest.maxFontSizeMultiplier ?? fontScale), tail ? [[children, style], tail] : [[children, style]]);
  return (
    <Text {...rest} numberOfLines={1} style={[style, sized(style, share)]}>
      {tail ? [children, <Text key="tail" style={[tail[1], sized(tail[1], share)]}>{tail[0]}</Text>] : children}
    </Text>
  );
}
