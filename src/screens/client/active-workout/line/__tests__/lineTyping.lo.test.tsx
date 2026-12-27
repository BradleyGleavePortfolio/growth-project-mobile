/**
 * LO-LINE-FRAME-1-1: a field stands in the middle (the numbers of a set, the own words of the last page). The keyboard comes
 * up, `typing` goes on, the clip or the result steps aside: the field a client types in must stay the same field.
 */
import React, { useEffect } from 'react';
import { Dimensions, TextInput, View } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LinePage, type LineDraw } from '../LinePage';
import { PAGES, PHONES, clip, lead, set, LAST, type LinePhone } from '../../../../../testSupport/linePages';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
const nothing = () => undefined;

let log: string[] = [];
function Field({ height = 48 }: { height?: number }) {
  useEffect(() => { log.push('field in'); return () => { log.push('field gone'); }; }, []);
  return <View style={{ height }}><TextInput testID="field" /></View>;
}
const page = (phone: LinePhone, props: { page: 'now' | 'pair' | 'done'; groups: LineDraw[][]; typing: boolean }) => {
  const [width, height, top, bottom] = PHONES[phone];
  return (
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LinePage top="dots" onTop={nothing} bar={[1, 0]} button={{ label: 'Done', onPress: nothing }} {...props} />
    </SafeAreaProvider>
  );
};
const size = (phone: LinePhone) => { const [width, height] = PHONES[phone]; const window = { width, height, scale: 3, fontScale: 1 }; Dimensions.set({ window, screen: window }); };
const laidOut = async (height: number) => {
  await act(async () => { screen.getByTestId('line-middle').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 393, height } } }); });
};
beforeEach(() => { log = []; });

it('Now: a tap on the numbers brings the keyboard, the clip steps aside, the number field stays', async () => {
  size('MEDIUM');
  const groups: LineDraw[][] = [[clip()], set('Goblet Squat', { ...lead('35\u00a0lb, 10\u00a0times'), draw: () => <Field /> } as LineDraw, LAST), PAGES.now.groups[2]];
  const view = await render(page('MEDIUM', { page: 'now', groups, typing: false }));
  expect(log).toEqual(['field in']);
  await act(async () => { view.rerender(page('MEDIUM', { page: 'now', groups, typing: true })); });
  expect(log).toEqual(['field in']);
});

it.each([['MEDIUM', 336], ['LARGE', 346], ['412x915', 300], ['360x780', 300], ['375x667', 260]] as const)('Done on %s: the own words grow to four lines over the keyboard, the field stays', async (phone, keys) => {
  size(phone);
  const [, H, top] = PHONES[phone];
  const groups = (own: number): LineDraw[][] => [PAGES.done.groups[0], [{ kind: 'box', height: 48, draw: () => <View /> }, { kind: 'box', height: own, draw: () => <Field height={own} /> }]];
  const view = await render(page(phone, { page: 'done', groups: groups(56), typing: false }));
  await act(async () => { view.rerender(page(phone, { page: 'done', groups: groups(56), typing: true })); });
  await laidOut(H - top - 48 - 60 - 12 - keys);
  const first = [...log];
  for (const own of [80, 104, 128]) await act(async () => { view.rerender(page(phone, { page: 'done', groups: groups(own), typing: true })); });
  expect([phone, first, log]).toEqual([phone, ['field in'], ['field in']]);
});
