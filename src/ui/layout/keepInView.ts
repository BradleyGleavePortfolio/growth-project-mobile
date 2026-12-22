/**
 * KEYBOARD-COACH-M: what a page keeps in view when the keyboard shortens it.
 */
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import {
  Keyboard, Platform, TextInput,
  type FlatList, type HostInstance, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView,
} from 'react-native';

type Scrolled = NativeSyntheticEvent<NativeScrollEvent>;
const NEAR = 40; // a reader this close to the newest message is reading it

/**
 * A chat follows its newest message as the keyboard shortens it. Only the reader moving up leaves it: a list that is
 * already shorter but has not moved yet still counts as at the bottom. An iPhone holds a scroll to the list's old end
 * until the keyboard's animation is over, so it follows once more then.
 */
export function useNewestInView<Item>(list: RefObject<FlatList<Item> | null>) {
  const atNewest = useRef(true);
  const last = useRef(0);
  const follow = useCallback(() => {
    if (atNewest.current) list.current?.scrollToEnd({ animated: false });
  }, [list]);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', follow);
    return () => shown.remove();
  }, [follow]);
  const onScroll = useCallback(({ nativeEvent: e }: Scrolled) => {
    const y = e.contentOffset.y;
    if (e.contentSize.height - e.layoutMeasurement.height - y < NEAR) atNewest.current = true;
    else if (y < last.current) atNewest.current = false;
    last.current = y;
  }, []);
  return { onLayout: follow, onScroll, scrollEventThrottle: 16 };
}

/** Where a box sits on a scroll view's page, as the phone answers it: at once. Null when there is no answer. */
export function placeOnPage(page: ScrollView | null, box: Pick<HostInstance, 'measureLayout'> | null | undefined): { top: number; height: number } | null {
  const place = { on: null as { top: number; height: number } | null };
  // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
  if (page) box?.measureLayout((page as unknown as { getInnerViewRef: () => HostInstance }).getInnerViewRef(), (_x, top, _width, height) => { place.on = { top, height }; });
  return place.on;
}

/**
 * For a scroll view inside the shared KeyboardAvoidingView. An iPhone brings the box in use into view only in a scroll
 * view that lifts itself, and one that did both would lift twice; so this does it there, no further than the top of the
 * box. Android does it by itself as the scroll view gets shorter.
 */
export function useFieldInView() {
  const scroll = useRef<ScrollView>(null);
  const [room, y] = [useRef(0), useRef(0)];
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      const box = placeOnPage(scroll.current, TextInput.State.currentlyFocusedInput());
      const to = box ? Math.min(box.top, box.top + box.height - room.current) : 0;
      if (to > y.current) scroll.current?.scrollTo({ y: to, animated: true });
    });
    return () => shown.remove();
  }, [room, y]);
  return {
    ref: scroll,
    onLayout: (e: LayoutChangeEvent) => { room.current = e.nativeEvent.layout.height; },
    onScroll: (e: Scrolled) => { y.current = e.nativeEvent.contentOffset.y; },
    scrollEventThrottle: 16,
  };
}
