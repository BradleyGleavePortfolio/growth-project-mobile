/**
 * TIME-PICKERS-M, point 1: the one part that opens the phone's own calendar or wheels in the page. Jest has no phone: the
 * package's part is a stand-in of the true size that keeps its props, and the tests turn it and dismiss it themselves.
 * Where it stands is laid out by the phone's own engine (testSupport/phoneScreen.ts).
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Animated, DeviceEventEmitter, Dimensions, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) => {
  const size = props.display === 'inline' ? { width: 343, height: 380 } : { width: 330, height: 216 };
  return require('react').createElement(require('react-native').View, { ...props, style: [props.style, size] });
} }));

import { lightTokens } from '../../../theme/tokens';
import { HapticService } from '../../haptics/haptics.service';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { PhonePicker, type PhonePickerProps } from '../PhonePicker';

jest.setTimeout(300_000);
const [NINE, TEN] = [new Date(2027, 0, 19, 9, 0), new Date(2027, 0, 19, 10, 5)];
const [onPicked, onClose] = [jest.fn(), jest.fn()];
const os = Platform.OS;
const phone = (width: number, height = 844, fontScale = 1) => { const size = { width, height, scale: 3, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };
const draw = (props: Partial<PhonePickerProps> = {}) => render(<PhonePicker mode="time" value={NINE} onPicked={onPicked} onClose={onClose} testID="p" {...props} />);
type Drawn = Awaited<ReturnType<typeof draw>>;
const turn = (r: Drawn, to: Date) => act(async () => r.getByTestId('p').props.onValueChange({ nativeEvent: { timestamp: +to, utcOffset: 0 } }, to));
const dismiss = (r: Drawn) => act(async () => r.getByTestId('p').props.onDismiss?.());
let [pick, reduce]: jest.SpyInstance[] = [];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 13, 9, 41) });
  phone(390);
  pick = jest.spyOn(HapticService, 'selection').mockResolvedValue();
  reduce = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});
afterEach(async () => { await cleanup(); Platform.OS = os; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

describe('1: what it says back', () => {
  it('1: every turn is picked at once and closes nothing; a dismiss between two turns changes nothing; Done closes', async () => {
    const r = await draw();
    for (const to of [NINE, TEN]) { await dismiss(r); await turn(r, to); await dismiss(r); }
    expect([onPicked.mock.calls, onClose.mock.calls]).toEqual([[[NINE], [TEN]], []]);
    await fireEvent.press(r.getByRole('button', { name: 'Done' }));
    expect([onPicked.mock.calls.length, onClose.mock.calls]).toEqual([2, [[]]]);
  });

  it('1: ten quick taps on Done are one; so the second tap never closes the wheels that follow a calendar', async () => {
    const r = await draw({ mode: 'day' });
    for (let i = 0; i < 10; i++) {
      await fireEvent.press(r.getByText('Done'));
      if (!i) await r.rerender(<PhonePicker mode="time" value={NINE} onPicked={onPicked} onClose={onClose} testID="p" />);
      await act(async () => { jest.advanceTimersByTime(120); });
    }
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(400); });
    await fireEvent.press(r.getByText('Done'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('1: one is open at a time, and a tap on the same button closes it', async () => {
    const Page = () => {
      const [open, setOpen] = useState<string>();
      return <>{['From', 'To'].map((word) => (
        <React.Fragment key={word}>
          <Pressable accessibilityRole="button" onPress={() => setOpen(open === word ? undefined : word)}><Text>{word}</Text></Pressable>
          {open === word ? <PhonePicker mode="time" value={NINE} onPicked={onPicked} onClose={() => setOpen(undefined)} testID={word} /> : null}
        </React.Fragment>))}</>;
    };
    const r = await render(<Page />);
    const seen = [];
    for (const word of ['From', 'To', 'To', 'From', 'Done']) { await fireEvent.press(r.getByText(word)); seen.push(['From', 'To'].filter((id) => r.queryByTestId(id)).join()); }
    expect(seen).toEqual(['From', 'To', '', 'From', '']);
    expect(pick).toHaveBeenCalledTimes(3);
  });
});

describe('1: what the phone is asked for', () => {
  const day = { minDay: new Date(2027, 0, 13), maxDay: new Date(2028, 0, 12) };
  it.each([
    ['a day is the phone\u2019s calendar', 'day', 360, { mode: 'date', display: 'inline', accentColor: lightTokens.accent, minimumDate: day.minDay, maximumDate: day.maxDay }],
    ['a day in a window under 360 is wheels', 'day', 359, { mode: 'date', display: 'spinner', minimumDate: day.minDay, maximumDate: day.maxDay }],
    ['a time is the phone\u2019s wheels in steps of five', 'time', 390, { mode: 'time', display: 'spinner', minuteInterval: 5 }],
  ] as const)('1: %s', async (_name, mode, width, asked) => {
    phone(width);
    const { props } = (await draw({ mode, ...day })).getByTestId('p');
    // en-US: a phone set to 24 hours or to another language shows AM and PM as the app does.
    expect(props).toMatchObject({ ...asked, value: NINE, locale: 'en-US' });
    expect(StyleSheet.flatten(props.style)).toMatchObject({ maxWidth: '100%' });
    if (mode === 'time') expect([props.minimumDate, props.maximumDate]).toEqual([undefined, undefined]);
    expect(Object.keys(props).filter((name) => /zone|offset|onChange/i.test(name))).toEqual([]);
  });

  it('1: Done stands at the right, in the app\u2019s forest, at least 44 high', async () => {
    const r = await draw();
    const [button, word] = [r.getByRole('button', { name: 'Done' }), r.getByText('Done')].map((n) => StyleSheet.flatten(n.props.style));
    expect([button.alignSelf, button.minHeight, word.color, word.textDecorationLine]).toEqual(['flex-end', 44, lightTokens.accentText, undefined]);
  });

  it('1: Android shows the phone\u2019s own window, which closes with any answer and is not opened anew by a page that draws again', async () => {
    Platform.OS = 'android';
    const r = await draw({ mode: 'day', onPicked: jest.fn(), onClose: jest.fn() });
    const { onValueChange, onDismiss } = r.getByTestId('p').props;
    await r.rerender(<PhonePicker mode="day" value={NINE} onPicked={onPicked} onClose={onClose} testID="p" />);
    expect(r.getByTestId('p').props).toMatchObject({ onValueChange, onDismiss });
    expect([r.getByTestId('p').props.mode, r.getByTestId('p').props.display, r.queryByText('Done')]).toEqual(['date', 'default', null]);
    await dismiss(r);
    expect([onPicked.mock.calls.length, onClose.mock.calls.length]).toEqual([0, 1]);
    await turn(r, TEN);
    expect([onPicked.mock.calls, onClose.mock.calls.length]).toEqual([[[TEN]], 2]);
  });
});

describe('1: how it opens', () => {
  it.each([[false, [[1, 150]], 0], [true, [], 1]])('1: the keyboard goes, one light haptic, a fade of 150 ms (Reduce Motion %s)', async (reduced, fades, seen) => {
    reduce.mockResolvedValue(reduced);
    const ran: unknown[] = [];
    const keyboard = jest.spyOn(Keyboard, 'dismiss');
    jest.spyOn(Animated, 'timing').mockImplementation((_value, how) => ({ start: () => { ran.push([how.toValue, how.duration]); } }) as Animated.CompositeAnimation);
    const r = await draw({ mode: 'day' });
    await turn(r, TEN);
    expect([keyboard.mock.calls.length, pick.mock.calls.length, ran]).toEqual([1, 1, fades]);
    // Without the fade the calendar is there at once; the fade itself runs on the phone's side.
    expect(JSON.stringify(r.toJSON())).toContain(`"opacity":${seen}`);
  });

  const [BAR, TABS] = [108, 64]; // an iPhone SE: the clock, the bar with its tabs; under the page the tab bar
  /** The page of a coach: `above` points of it stand over the button, and it is rolled to `at`. Answers where it goes. */
  async function opens(mode: 'day' | 'time', [width, height, text]: readonly number[], above: number, at: number, up = false) {
    const size = phone(width, height, text);
    const visible = jest.spyOn(Keyboard, 'isVisible').mockReturnValue(up);
    const r = await render(
      <View style={{ flex: 1 }}>
        <View style={{ height: BAR }} />
        <ScrollView testID="page"><View><View style={{ height: above }} /><View style={{ marginHorizontal: 24, padding: 16 }}>
          <View testID="button" style={{ height: 44 }} /><PhonePicker mode={mode} value={NINE} onPicked={onPicked} onClose={onClose} testID="p" />
        </View><View style={{ height: 700 }} /></View></ScrollView>
        <View style={{ height: TABS }} />
      </View>);
    const all = onPhone([r.toJSON() as unknown as Part], size);
    const of = (id: string) => all.find(({ part }) => part.props.testID === id)!;
    const [page, button, wheels, done] = ['page', 'button', 'p', 'p-done'].map(of);
    const place = (y: number, h: number) => ({ measureLayout: (_to: unknown, say: (...n: number[]) => void) => say(0, y - page.y, 300, h) });
    const to: { y: number; animated: boolean }[] = [];
    const around = { getInnerViewRef: () => 'inner', scrollTop: at, clientHeight: page.height, scrollTo: (go: { y: number; animated: boolean }) => { to.push(go); } };
    const answers = { parentElement: around, previousElementSibling: place(button.y, button.height), ...place(wheels.y, done.y + done.height - wheels.y) };
    const proto = View.prototype as unknown as Record<string, unknown>;
    const before = Object.fromEntries(Object.keys(answers).map((name) => [name, proto[name]]));
    Object.assign(proto, answers);
    try {
      // The phone tells the size of its own part a moment later than the page's.
      for (const h of [44, done.y + done.height - wheels.y]) await fireEvent(r.getByTestId('p-box'), 'layout', { nativeEvent: { layout: { x: 0, y: 44, width: 300, height: h } } });
      if (up) {
        expect(to).toEqual([]);
        visible.mockReturnValue(false);
        await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
      }
      const y = to.length ? to[to.length - 1].y : at;
      return { moved: to, shows: [button.y - page.y - y >= 0, done.y + done.height - page.y - y <= page.height] };
    } finally { Object.assign(proto, before); }
  }
  const SE = [375, 667, 1], SMALL = [320, 568, 1];
  it.each([
    ['a calendar low on the page', 'day', SE, 400, 0], ['a calendar with large text', 'day', [375, 667, 1.3], 900, 520], ['a calendar at 200 percent', 'day', [390, 844, 2], 900, 400],
    ['wheels low on a small phone', 'time', SMALL, 700, 400], ['a day on a small phone', 'day', SMALL, 700, 400], ['a button that has slid off the top', 'time', SE, 300, 420],
  ] as const)('1: %s: the tapped button and Done both stand between the bar and the tab bar', async (_name, mode, size, above, at) => {
    const { shows, moved } = await opens(mode, size, above, at);
    expect([shows, [...new Set(moved.map((go) => go.animated))]]).toEqual([[true, true], [true]]);
  });

  it('1: the page stays where both are in sight; with the keyboard up it is looked at once that has gone; Reduce Motion takes the slide away', async () => {
    expect((await opens('time', SE, 100, 0)).moved).toEqual([]);
    await cleanup();
    expect(await opens('time', SE, 500, 0, true)).toMatchObject({ shows: [true, true], moved: { length: 1 } });
    await cleanup();
    reduce.mockResolvedValue(true);
    expect((await opens('day', SE, 400, 0)).moved.map((go) => go.animated)).toContain(false);
  });
});
