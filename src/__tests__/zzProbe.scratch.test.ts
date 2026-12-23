import { writeSync } from 'fs';
import { onPhone, type Part } from '../testSupport/phoneScreen';
const meta = { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 22 };
const V = (style: object, ...children: Part[]): Part => ({ type: 'View', props: { style }, children });
const T = (style: object, words: string): Part => ({ type: 'Text', props: { style: { ...meta, ...style } }, children: [words] });
it('probe', () => {
  for (const day of ['Wednesday, September 29, 2027', 'Monday, January 4, 2027']) for (const fontScale of [1.3, 2, 3.1]) for (const width of [272, 342]) for (const max of [true, false]) for (const shrink of [true, false]) {
    const dot = 11.97 * fontScale;
    const all = onPhone([V({ width }, V({ overflow: 'hidden' }, V({ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -dot },
      T({ marginLeft: dot }, 'Workout plan'), V({ flexDirection: 'row', ...(max ? { maxWidth: '100%' } : {}) }, T({ width: dot }, ' \u00b7'), T(shrink ? { flexShrink: 1 } : {}, day)))))], { width: 390, height: 800, fontScale });
    const [time, words] = [all[5], all[7]];
    writeSync(2, `PROBE ${day.slice(0, 6)} text ${fontScale} row ${width} max ${max} shrink ${shrink}: box ${time.x.toFixed(1)} to ${(time.x + time.width).toFixed(1)}, words ${words.x.toFixed(1)} to ${(words.x + words.width).toFixed(1)} high ${words.height} OVER ${(words.x + words.width - width).toFixed(1)}\n`);
  }
});
