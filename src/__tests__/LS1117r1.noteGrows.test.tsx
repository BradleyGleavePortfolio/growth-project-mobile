/**
 * LS seat, m#1117 round 1: on an iPhone the note of the consultation grows as it is typed. The page brings the note into
 * view once, as the keyboard comes up; nothing brings it back as it grows, so the line being typed goes under Continue.
 * A phone 375 x 812 whose keyboard starts at 476: the scroll area over Continue is 240 tall.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, ScrollView, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
import { screenById } from '../lib/consultation/definitions';
import QuestionScreen from '../screens/consultation/QuestionScreen';

const nothing = () => undefined;
const realOS = Platform.OS;
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); jest.restoreAllMocks(); });

it('iPhone: a note that grows past the room over Continue is followed, so the line being typed stays in view', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  const at = (note: string) => (
    <SafeAreaProvider initialMetrics={{ insets: { top: 50, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 375, height: 812 } }}>
      <QuestionScreen screen={screenById('T3')!} answers={{ T3: 'yes', T3_areas: ['shoulder'], T3_note: note }} progress={null} ctx={{ firstName: 'Maya', coachName: 'Sam' }}
        now={new Date('2026-12-22T12:00:00Z')} onAnswer={nothing} onNext={nothing} onBack={nothing} onFinishLater={nothing} />
    </SafeAreaProvider>
  );
  const view = await render(at(''));
  const scroll = view.getByTestId('consult-scroll');
  const box = { top: 640, height: 72 };
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, box.top, 327, box.height) } as never);
  const place = { y: 380 };
  const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((to: { y: number }) => { place.y = to.y; }) as never);
  const ROOM = 240;
  await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: place.y } } });
  await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: ROOM } } });
  const up = { endCoordinates: { screenX: 0, screenY: 476, width: 375, height: 336 }, duration: 0, easing: 'keyboard' };
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', up); DeviceEventEmitter.emit('keyboardDidShow', up); });
  expect(place.y + ROOM).toBe(box.top + box.height); // the empty note ends right over Continue
  await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: place.y } } });
  // Six lines typed: the note is 160 tall, the page longer by as much. Every event the phone sends for it.
  box.height = 160;
  await view.rerender(at('One. Two. Three. Four. Five. Six.'));
  const input = view.getByTestId('consult-detail-text-T3');
  await fireEvent(input, 'contentSizeChange', { nativeEvent: { contentSize: { width: 303, height: 144 } } });
  await fireEvent(input, 'layout', { nativeEvent: { layout: { x: 0, y: 30, width: 327, height: 160 } } });
  await fireEvent(scroll, 'contentSizeChange', 375, 900);
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(place.y + ROOM).toBeGreaterThanOrEqual(box.top + box.height);
  expect(scrollTo).toHaveBeenCalled();
});
