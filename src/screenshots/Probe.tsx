/* Throwaway probe of HOME-NUMBERS-M: never merged. The same number the old way and the new way, at tops that do and do not
   cross 128, 256 and 512 pt at a third of a point. */
import React from 'react';
import { Text, View } from 'react-native';
import { typography } from '../theme/tokens';
import { FitText } from '../ui/text/FitText';

const TOPS = [111 + 1 / 3, 111 + 2 / 3, 175 + 1 / 3, 175 + 2 / 3, 240 + 1 / 3, 240 + 2 / 3, 300 + 1 / 3, 300 + 2 / 3, 400, 500 + 1 / 3, 500 + 2 / 3, 560 + 1 / 3, 560 + 2 / 3];
const number = { ...typography.h2, fontSize: 25, lineHeight: 32, letterSpacing: 0.3, color: '#142019' } as const;
const say = (what: string, top: number) => ({
  onLayout: (e: { nativeEvent: { layout: { height: number; y: number } } }) => console.info(`PROBE ${what} ${top.toFixed(3)} height ${e.nativeEvent.layout.height}`),
  onTextLayout: (e: { nativeEvent: { lines: { capHeight: number; height: number; text: string }[] } }) => console.info(`PROBE ${what} ${top.toFixed(3)} cap ${JSON.stringify(e.nativeEvent.lines.map((l) => [l.text, l.capHeight, l.height]))}`),
});

export default function Probe(): React.ReactElement {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <Text style={{ position: 'absolute', top: 70, left: 16, fontSize: 11 }}>Probe page: top | old | old, no line | short box | new</Text>
      {TOPS.map((top) => (
        <React.Fragment key={top}>
          <Text style={{ position: 'absolute', top: top + 8, left: 12, fontSize: 11 }}>{top.toFixed(3)}</Text>
          <Text {...say('old', top)} style={[number, { position: 'absolute', top, left: 70 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>930</Text>
          <Text {...say('noline', top)} style={[number, { lineHeight: undefined, position: 'absolute', top, left: 140 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>930</Text>
          <Text {...say('short', top)} style={[number, { height: 31.5, position: 'absolute', top, left: 210 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>930</Text>
          <FitText {...say('new', top)} style={[number, { position: 'absolute', top, left: 280 }]} room={72}>930</FitText>
        </React.Fragment>
      ))}
    </View>
  );
}
