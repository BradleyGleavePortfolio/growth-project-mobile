/**
 * FitText: a number, an amount or a name on one line. It has the size the design gives it. Only what is too long for its
 * place gets a smaller one, worked out here from its letters and the room, never by the phone.
 *
 * Never put adjustsFontSizeToFit on a text with a line height. An iPhone fits such a text a second time when it draws it,
 * to the height it was laid out in. On a phone with three pixels a point that height can come out a hair short (31.99999
 * for 32: a top at a third of a point, a text that reaches over 128, 256 or 512 pt). The line height does not shrink with
 * the letters, so no size fits and the text is drawn at 4 pt; iOS never reads minimumFontScale. HOME-NUMBERS-M.
 */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, type View as Box, type StyleProp, type TextProps, type TextStyle } from 'react-native';

/** What a letter takes, in hundredths of its size: the widest of the weights and figures the app draws (FitText.test). */
const CHARS = " 0123456789,.:/%$£€+-–—≈·'’()&ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const SERIF = [
  24, 51, 50, 50, 50, 50, 50, 50, 50, 50, 50, 23, 21, 21, 35, 58, 51, 51, 69, 40, 33, 52, 83, 52, 20, 15, 20, 31, 31, 71, 71, 57, 69, 70, 55, 52, 72, 77, 34, 33, 66,
  54, 85, 73, 77, 55, 77, 69, 50, 64, 70, 67, 94, 66, 62, 60, 42, 52, 42, 52, 42, 31, 45, 51, 28, 26, 50, 27, 77, 52, 49, 52, 50, 37, 34, 34, 50, 44, 68, 44, 44, 41,
];
const SANS = [
  29, 66, 65, 65, 65, 67, 65, 65, 65, 65, 65, 32, 32, 32, 38, 101, 66, 63, 68, 68, 65, 50, 100, 68, 32, 33, 30, 40, 40, 67, 73, 66, 74, 73, 61, 60, 75, 75, 28, 58, 71,
  57, 93, 76, 77, 65, 78, 66, 66, 67, 75, 73, 102, 72, 72, 66, 58, 63, 59, 63, 60, 39, 63, 62, 27, 27, 57, 27, 91, 62, 61, 63, 63, 40, 55, 36, 62, 59, 84, 57, 59, 57,
];

/** A text and the style it is drawn in. */
export type Part = readonly [text: string, style: StyleProp<TextStyle>];

/** How wide these stand beside each other on one line, in pt, at 100% text. */
export function lineWidth(parts: readonly Part[]): number {
  return parts.reduce((sum, [text, style]) => {
    const { fontFamily, fontSize = 14, letterSpacing = 0, textTransform } = StyleSheet.flatten(style) ?? {};
    const ems = fontFamily?.startsWith('Cormorant') ? SERIF : SANS;
    return [...(textTransform === 'uppercase' ? text.toUpperCase() : text)].reduce((w, ch) => w + ((ems[CHARS.indexOf(ch)] ?? 100) / 100) * fontSize + letterSpacing, sum);
  }, 0);
}

/** 1 when they fit in `room` pt as designed, else the share of their size at which they do. 2% stays free: Android draws whole pixels. */
export const fitShare = (room: number, textScale: number, parts: readonly Part[]): number =>
  Math.min(1, (room * 0.98) / (lineWidth(parts) * textScale));

const sized = (style: StyleProp<TextStyle>, share: number): TextStyle | null => {
  const { fontSize = 14, letterSpacing = 0 } = StyleSheet.flatten(style) ?? {};
  return share < 1 ? { fontSize: fontSize * share, letterSpacing: letterSpacing * share } : null;
};

export interface FitTextProps extends Omit<TextProps, 'children' | 'numberOfLines' | 'adjustsFontSizeToFit' | 'minimumFontScale'> {
  children: string;
  /** The width of its place, in pt, or how it follows from the window's. */
  room: number | ((windowWidth: number) => number);
  /** A smaller text after it on the same line ("of 165"); both shrink as one. */
  tail?: Part | null;
}

export function FitText({ children, room, tail, style, ...rest }: FitTextProps): React.ReactElement {
  const { width, fontScale } = useWindowDimensions();
  const box = React.useRef<Box>(null); const born = React.useRef(Date.now()); const n = React.useRef(0);
  const old = !!(globalThis as { __OLD?: boolean }).__OLD;
  const words = `${old ? 'OLDWAY' : 'NEWWAY'} ${children}${tail ? tail[0] : ''}`;
  const probe = rest.onLayout ? {} : {
    onLayout: (e: { nativeEvent: { layout: { height: number; width: number; y: number } } }) => {
      const { height, width: w } = e.nativeEvent.layout; const pass = ++n.current;
      const at = Date.now() - born.current;
      box.current?.measureInWindow((_x: number, y: number) => console.info(`${words} | pass ${pass} at ${at} ms: height ${height} width ${w} top ${y}`));
    },
    onTextLayout: (e: { nativeEvent: { lines: { capHeight: number }[] } }) => console.info(`${words} | cap ${e.nativeEvent.lines.map((l) => l.capHeight).join(' ')}`),
  };
  if (old) return (
    <Text {...rest} {...probe} ref={box as never} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={style}>
      {children}
      {tail ? <Text style={tail[1]}>{tail[0]}</Text> : null}
    </Text>
  );
  const share = fitShare(typeof room === 'number' ? room : room(width), Math.min(fontScale, rest.maxFontSizeMultiplier ?? fontScale), tail ? [[children, style], tail] : [[children, style]]);
  return (
    <Text {...rest} {...probe} ref={box as never} numberOfLines={1} style={[style, sized(style, share)]}>
      {children}
      {tail ? <Text style={[tail[1], sized(tail[1], share)]}>{tail[0]}</Text> : null}
    </Text>
  );
}
