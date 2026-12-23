/**
 * A drawn page on three small and usual phones, with the keyboard down or up, laid out by the phone's own engine
 * (pageLayout.ts). The keyboard view is told its place as the phone tells it: from its parent on an iPhone, from the top of
 * the screen on Android; so a page that forgets its bar or the clock's strip is caught. Test code only.
 */
import { act } from 'react';
import { DeviceEventEmitter, View } from 'react-native';
import { findParts, pageLayout, type Frame, type Part } from './pageLayout';

/** The strip at the top, the tab bar under the page (64 and the phone's own space), the keyboard. Android's tab bar steps aside for it. */
export const PHONES = [
  { name: 'Android 360 by 640', os: 'android', width: 360, height: 640, strip: 24, tabs: 64, keyboard: 260 },
  { name: 'iPhone 375 by 667', os: 'ios', width: 375, height: 667, strip: 20, tabs: 64, keyboard: 260 },
  { name: 'iPhone 390 by 844', os: 'ios', width: 390, height: 844, strip: 47, tabs: 98, keyboard: 336 },
] as const;
export type SmallPhone = (typeof PHONES)[number];
/** Every phone with text at 100, 130 and 200 percent. */
export const SIZES = PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [`${phone.name}, text at ${text * 100} percent`, phone, text] as const));

export const withId = (id: string) => (part: Part) => part.props.testID === id;
export const endOf = (f: Frame) => f.y + f.height;

type Host = { props: Record<string, unknown>; children?: unknown[] };
/** What a test's `render` answers, as far as it is used here. */
interface Drawn { toJSON: () => unknown; getByTestId: (id: string) => unknown }

/** Where the parts of the page `root` lie. `edge`: the lowest point a person sees, the keyboard's top or the tab bar's. */
export async function onPhone(view: Drawn, root: string, phone: SmallPhone, text: number, keyboard = false) {
  const room = keyboard && phone.os === 'android' ? phone.height : phone.height - phone.tabs;
  const drawn = () => {
    const page = findParts(view.toJSON() as unknown as Part, withId(root))[0].part;
    return { page, frames: pageLayout(page, { width: phone.width, height: room, strip: phone.strip, text }) };
  };
  if (keyboard) {
    const { page, frames } = drawn();
    const { part, inside } = findParts(page, (p) => p.type === 'View' && typeof p.props.onLayout === 'function' && p.props.collapsable !== false)[0];
    const at = frames.get(part) as Frame;
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, at.width, at.height, at.x, at.y));
    const find = (el: Host): Host | null => (typeof el.props?.onLayout === 'function' ? el
      : (el.children ?? []).reduce<Host | null>((found, c) => found ?? (typeof c === 'string' ? null : find(c as Host)), null));
    const lift = find(view.getByTestId(root) as Host) as Host;
    const layout = { ...at, y: at.y - (frames.get(inside[0]) as Frame).y };
    await act(async () => { (lift.props.onLayout as (e: object) => void)({ nativeEvent: { layout }, persist: () => undefined }); });
    const e = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - phone.keyboard, width: phone.width, height: phone.keyboard } };
    await act(async () => { DeviceEventEmitter.emit(phone.os === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', e); });
  }
  const { page, frames } = drawn();
  return {
    page, frames, edge: keyboard ? phone.height - phone.keyboard : room,
    frame: (id: string) => frames.get(findParts(page, withId(id))[0].part) as Frame,
    /** The scroll view a part stands in, if any. */
    scrollOf: (match: (part: Part) => boolean) => findParts(page, match)[0].inside.find((p) => /ScrollView$/.test(p.type)),
  };
}
