/**
 * CLIENT-FOLLOWS-C-M: the recap sheet on a phone. The drawn sheet is laid out by the installed React Native's own engine
 * (testSupport/phoneScreen.ts), with the keyboard down and up, as an iPhone and as an Android phone tell it to the keyboard
 * view: Save ends above the edge or the keyboard, the answer stands whole right over it, and the box stays in sight.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { put: (...a: unknown[]) => mockPut(...a) } }));
jest.setTimeout(120000); // the engine is built once, by the first case

/** Width, height, the edge at the bottom, and where the keyboard starts. */
const PHONES = { '320 by 568': ['ios', 320, 568, 0, 315], '360 by 640': ['android', 360, 640, 48, 344], '375 by 667': ['ios', 375, 667, 0, 407], '390 by 844': ['ios', 390, 844, 34, 508] } as const;
const refused = (status: number) => Object.assign(new Error('x'), { response: { status } });
const STATES: Array<[string, string | null, (() => void) | null]> = [
  ['empty', null, null],
  ['990 letters', 'word '.repeat(198), null],
  ['no signal', 'Swapped lunges.', () => mockPut.mockRejectedValue(new Error('Network Error'))],
  ['not complete', 'Swapped lunges.', () => mockPut.mockRejectedValue(refused(409))],
];
const realOS = Platform.OS;
const cache = new QueryClient();
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); jest.restoreAllMocks(); cache.clear(); });
const at = (all: Placed[], id: string) => all.find((p) => p.part.props.testID === id);
const end = (p: Placed) => p.y + p.height;

it.each((Object.keys(PHONES) as (keyof typeof PHONES)[]).flatMap((phone) => [1, 1.3, 2].map((text) => [phone, text] as const)))('%s, text times %d', async (phone, fontScale) => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RecapSheet } = require('../RecapSheet');
  const [os, width, height, bottom, keyboardTop] = PHONES[phone];
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  mockWindow = { width, height, scale: 3, fontScale };
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, width, height, 0, 0));
  const wrong: string[] = [];
  for (const [name, words, press] of STATES) for (const keyboard of [false, true]) {
    const r = await render(
      <QueryClientProvider client={cache}>
        <SafeAreaInsetsContext.Provider value={{ top: 24, bottom, left: 0, right: 0 }}>
          <RecapSheet sessionId="s1" first="Alexandria" recap={press ? null : words} onClose={jest.fn()} onSaved={jest.fn()} />
        </SafeAreaInsetsContext.Provider>
      </QueryClientProvider>,
    );
    if (press) {
      press();
      await fireEvent.changeText(r.getByTestId('recap-text'), words!);
      await fireEvent.press(r.getByTestId('recap-save'));
      await r.findByTestId('recap-answer');
    }
    if (keyboard) {
      await fireEvent(r.getByTestId('recap-lift'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: () => undefined });
      await act(async () => { DeviceEventEmitter.emit(os === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', { endCoordinates: { screenX: 0, screenY: keyboardTop, width, height: height - keyboardTop }, duration: 0, easing: 'keyboard' }); });
    }
    const all = onPhone([r.toJSON() as unknown as Part], { ...mockWindow });
    const say = (what: string) => wrong.push(`${name}, keyboard ${keyboard ? 'up' : 'down'}: ${what}`);
    const [save, room, box, answer] = [at(all, 'recap-save')!, at(all, 'recap-room')!, at(all, 'recap-text')!, at(all, 'recap-answer')];
    const edge = keyboard ? keyboardTop : height - bottom;
    if (end(save) > edge) say(`Save ends ${Math.round(end(save) - edge)} under the edge`);
    if (edge - end(save) > 13) say(`${Math.round(edge - end(save))} lost between Save and the edge`); // the phone's own bar is under the keyboard
    if (save.height < 54) say(`Save is ${save.height} high`);
    if (at(all, 'recap-sheet')!.y < 0) say('the sheet starts over the top');
    if (box.height < 120) say(`the box is ${box.height} high`);
    if (room.height < 60) say(`${Math.round(room.height)} of the box are in sight`);
    if (!!press !== !!answer) say('the answer is missing');
    const count = at(all, 'recap-count');
    if ((name === '990 letters') !== !!count || (count && (count.height > 22 * fontScale + 1 || count.width < 100))) say('the count is not whole on one line');
    if (answer && (answer.y < end(room) - 1 || end(answer) > save.y || answer.height < 22)) say('the answer is not whole between the box and Save');
    await act(async () => { DeviceEventEmitter.emit(os === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', { endCoordinates: { screenY: height, height: 0 }, duration: 0, easing: 'keyboard' }); });
    await r.unmount();
  }
  expect(wrong).toEqual([]);
});
