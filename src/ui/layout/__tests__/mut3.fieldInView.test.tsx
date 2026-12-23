jest.mock('../keepInView', () => jest.requireActual('../Mut3keepInView'));
/**
 * COACH-PACKAGES-C-M round 1: useFieldInView can keep room under the box in use for what stands there and belongs to it.
 * A page that does not ask for it is as it was, on both phones; every number here is what the phone is told.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Platform, ScrollView, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { useFieldInView } from '../keepInView';

const Page = ({ under }: { under?: number }) => {
  const field = useFieldInView(under);
  return <ScrollView testID="page" {...field}><TextInput testID="box" /></ScrollView>;
};
const realOS = Platform.OS;
const KEYS = { endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }, duration: 0, easing: 'keyboard' };
const emit = (name: string) => act(async () => { DeviceEventEmitter.emit(name, KEYS); });

/** The page with this box in use; `to` holds every place the page was sent to. */
async function start(os: 'ios' | 'android', under: number | undefined, box: { top: number; height: number }) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const to: number[] = [];
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((place) => { to.push((place as { y: number }).y); });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, box.top, 342, box.height) } as never);
  const view = await render(<Page under={under} />);
  const page = view.getByTestId('page');
  const layout = (height: number) => fireEvent(page, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });
  await layout(800);
  /** The keyboard comes: an iPhone tells of it once the page is shorter, Android before. */
  const keyboard = async (room: number) => {
    if (os === 'android') await emit('keyboardDidShow');
    await layout(room);
    if (os === 'ios') await emit('keyboardDidShow');
  };
  return { view, page, to, keyboard, layout, grows: () => fireEvent(page, 'contentSizeChange', 390, 2000), focus: () => fireEvent(view.getByTestId('box'), 'focus', { nativeEvent: {} }) };
}
afterEach(async () => {
  await emit('keyboardDidHide');
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
});

describe('a page that asks for no room under the box', () => {
  it('iPhone: the end of the box comes over the keyboard and no further, and a focus moves nothing', async () => {
    const { to, keyboard, focus } = await start('ios', undefined, { top: 600, height: 64 });
    await keyboard(500);
    await focus();
    expect(to).toEqual([164]);
  });

  it('Android: nothing is done for the phone', async () => {
    const { page, to, keyboard, focus, grows } = await start('android', undefined, { top: 600, height: 64 });
    await keyboard(500);
    await focus();
    await grows();
    expect(to).toEqual([]);
    expect(page.props.onFocus).toBeUndefined();
  });
});

describe('a page that asks for 54 under the box', () => {
  it.each(['ios', 'android'] as const)('%s: the box and the 54 under it end above the keyboard', async (os) => {
    const { to, keyboard } = await start(os, 54, { top: 600, height: 64 });
    await keyboard(500);
    expect(to).toEqual([218]);
  });

  it.each(['ios', 'android'] as const)('%s: the same when the box is tapped with the keyboard already up, and nothing at a tap without one', async (os) => {
    const box = { top: 60, height: 52 };
    const { to, keyboard, focus } = await start(os, 54, box);
    await focus();
    await keyboard(500);
    expect(to).toEqual([]); // the first box stands well above it
    Object.assign(box, { top: 440, height: 64 });
    await focus();
    expect(to).toEqual([58]);
  });

  it.each(['ios', 'android'] as const)('%s: a box as tall as the room left keeps its own top in sight, and its end as it grows', async (os) => {
    const box = { top: 600, height: 480 };
    const { to, keyboard, grows } = await start(os, 54, box);
    await keyboard(500);
    expect(to).toEqual([600]); // 20 of the 54 under it: the box itself is whole
    box.height = 520;
    await grows();
    expect(to).toEqual([600, 620]);
  });

  it('Android: a page that gets longer or shorter with no keyboard stays where it is', async () => {
    const { to, layout, keyboard } = await start('android', 54, { top: 600, height: 64 });
    await layout(500);
    expect(to).toEqual([]);
    await keyboard(500);
    await emit('keyboardDidHide');
    to.length = 0;
    await layout(300);
    expect(to).toEqual([]);
  });
});
