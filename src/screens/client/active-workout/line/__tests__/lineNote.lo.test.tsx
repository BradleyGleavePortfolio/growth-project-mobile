/** LO-LINE-FRAME-1-1: a coach's note typed on lines of its own (the note boxes of the builder and of the client's plan are multiline). */
import React from 'react';
import { Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LinePage } from '../LinePage';
import { PAGES, PHONES, clip, set, lead, LAST, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part } from '../../../../../testSupport/phoneScreen';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
const nothing = () => undefined;
const STEPS = 'Feet flat.\nChest up.\nKnees out.\nSlow on the way down.\nPause for one.\nDrive up.';

it.each(Object.keys(PHONES) as LinePhone[])('%s: a note on six short lines stands whole, or in four at least with "Read all", and the page does not scroll', async (phone) => {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LinePage page="now" top="dots" onTop={nothing} bar={[1, 0]} button={{ label: 'Done', onPress: nothing }}
        groups={[[clip(false)], set('Goblet Squat', lead('35\u00a0lb, 10\u00a0times'), LAST), [{ kind: 'coach', text: STEPS }]]} />
    </SafeAreaProvider>,
  );
  const json = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: 1, insets: { top, bottom, left: 0, right: 0 } });
  const note = all.find((one) => one.part.type === 'Text' && String((one.part.children ?? [])[0]).startsWith('Feet'))!;
  const style = StyleSheet.flatten(note.part.props.style as TextStyle);
  const lines = Math.round((note.height - 2 * Number(style.paddingVertical ?? 0)) / Number(style.lineHeight));
  const middle = all.find((one) => one.part.props.testID === 'line-middle')!;
  const content = all[all.indexOf(middle) + 1];
  const button = all.find((one) => one.part.props.testID === 'line-button')!;
  expect(lines).toBeGreaterThanOrEqual(4);
  expect({ phone, over: Math.max(0, Math.round(content.height - middle.height)), under: Math.max(0, Math.round(note.y + note.height - button.y)), opens: !!screen.queryByTestId('line-coach') })
    .toEqual({ phone, over: 0, under: 0, opens: !!screen.queryByText('Read\u00a0all') });
  void PAGES;
});
