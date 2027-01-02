/**
 * KEYBOARD-COACH-M, KEYBOARD-COACH-2-M: what a page keeps in view when the keyboard shortens it, or when it grows.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  AccessibilityInfo, Keyboard, Platform, TextInput,
  type FlatList, type HostInstance, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, type View,
} from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { THREAD_PAGE } from '../../components/messaging/threadPage';

type Scrolled = NativeSyntheticEvent<NativeScrollEvent>;
const NEAR = 40; // a reader this close to the newest message is reading it
const STANDS_MS = 100; // a few frames after the last change of the list's size
const ABOVE = 12; // the room left over a search that goes to the top

/**
 * A chat follows its newest message, as the keyboard shortens it and as messages arrive, while the reader is at the
 * bottom. Only the reader moving up leaves it, on a page that is otherwise as it was: not the list getting shorter or
 * longer under a reader who is there, nor its own scroll, which stops short while the last rows are not measured yet.
 * Who left keeps the place, also when older messages load above it (`keepPlace`). Android shortens the list at once; an
 * iPhone holds a scroll to the list's old end until the keyboard's animation is over, so there it follows once more then.
 *
 * `holds`: rows can be added over the reader, so the first message in view is held in place. Pass it only for a chat of a
 * full page or more: a shorter one never loads older messages, and an iPhone would move a page that fits on the screen
 * under its own top, where a new message at the bottom moves every row up. `onNewest` hears when the reader leaves the
 * newest message and is back.
 *
 * PHONE-FINDS-3-M: Android carries out a scroll before the layout of the same frame, so one that is asked for as the writing line
 * takes its room, or as rows grow, stops at the old end. There it is asked once more when the page stands.
 *
 * SPEED-13: the whole first page is drawn in one go. Ten rows at a time, a full chat opened on its oldest message and ran down
 * to the newest in ten steps.
 */
export function useNewestInView<Item>(list: RefObject<FlatList<Item> | null>, holds = false, onNewest?: (now: boolean) => void) {
  const reduced = useReducedMotion();
  const atNewest = useRef(true);
  const last = useRef({ y: 0, height: 0, content: 0 });
  const size = useRef({ height: 0, content: 0 }); // as laid out: the page may not have scrolled since
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isAtNewest = useCallback((now: boolean) => {
    if (atNewest.current === now) return;
    atNewest.current = now;
    onNewest?.(now);
  }, [onNewest]);
  // The phone's own way to the end: the list's scrollToEnd guesses a row it has not measured yet at the usual height, so
  // the end of a long message would stay under the box. The ref is the scroll view; React Native's types say less.
  const toEnd = useCallback((animated: boolean) => {
    (list.current?.getNativeScrollRef() as unknown as ScrollView | null | undefined)?.scrollToEnd({ animated });
  }, [list]);
  const follow = useCallback(() => {
    const { height, content } = size.current;
    if (content > 0 && content <= height) isAtNewest(true); // all of it is on the screen
    if (!atNewest.current) return;
    toEnd(false);
    if (Platform.OS !== 'android') return;
    clearTimeout(again.current);
    again.current = setTimeout(() => { if (atNewest.current) toEnd(false); }, STANDS_MS);
  }, [isAtNewest, toEnd]);
  const onScrollBeginDrag = useCallback(() => clearTimeout(again.current), []); // the reader's own finger goes first
  useEffect(() => () => clearTimeout(again.current), []);
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', follow);
    return () => shown.remove();
  }, [follow]);
  const onScroll = useCallback(({ nativeEvent: e }: Scrolled) => {
    const [y, height, content] = [e.contentOffset.y, e.layoutMeasurement.height, e.contentSize.height];
    if (content - height - y < NEAR || content <= height) isAtNewest(true);
    else if (y < last.current.y && height === last.current.height && content === last.current.content) isAtNewest(false);
    last.current = { y, height, content };
    size.current = { height, content };
  }, [isAtNewest]);
  /** The reader's own message: to the newest from wherever the reader is, and it stays there as the message is drawn. */
  const toNewest = useCallback(() => {
    isAtNewest(true);
    setTimeout(() => toEnd(!reduced), 50);
  }, [isAtNewest, toEnd, reduced]);
  /** A message whose notification was tapped: the same, at once and without a slide (the page may just be coming back). */
  const showNewest = useCallback(() => {
    toEnd(false);
    isAtNewest(true);
  }, [isAtNewest, toEnd]);
  const onLayout = useCallback((e: LayoutChangeEvent) => { size.current.height = e.nativeEvent.layout.height; follow(); }, [follow]);
  const onContentSizeChange = useCallback((_width: number, content: number) => { size.current.content = content; follow(); }, [follow]);
  return { toNewest, showNewest, keepPlace: { initialNumToRender: THREAD_PAGE, onLayout, onContentSizeChange, onScroll, onScrollBeginDrag, scrollEventThrottle: 16, maintainVisibleContentPosition: holds ? KEEP_FIRST : undefined } };
}
const KEEP_FIRST = { minIndexForVisible: 0 }; // the first message in view stays where it is when rows are added over it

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
 * box. Android does it by itself as the scroll view gets shorter. A box that grows as it is typed in keeps its end in
 * view, if that is where the page was.
 *
 * `under` (COACH-PACKAGES-C-M): room kept under the box too, for what stands there and belongs to it, such as the rule of a
 * price. A box nearly as tall as the page gets what is left under `above`, what covers the page's top (the clock), so its
 * first line stays in sight. With it Android is helped as well, which brings up the box alone, and so is a box that is
 * tapped with the keyboard already up. Left out, a page is as it was on both phones.
 */
export function useFieldInView(under = 0, above = 0) {
  const scroll = useRef<ScrollView>(null);
  const [room, y, end] = [useRef(0), useRef(0), useRef<number | null>(null)]; // end: of the box in use, null with no keyboard
  const goTo = useCallback((to: number, animated: boolean) => {
    if (to <= y.current) return;
    y.current = to; // at once: the next line can come before the page tells where it is
    scroll.current?.scrollTo({ y: to, animated });
  }, [y]);
  const inUse = useCallback(() => {
    const box = placeOnPage(scroll.current, TextInput.State.currentlyFocusedInput());
    if (box) box.height = Math.max(box.height, Math.min(box.height + under, room.current - above));
    end.current = box && box.top + box.height;
    return box;
  }, [end, room, under, above]);
  const bring = useCallback(() => {
    const box = inUse();
    if (!box) return;
    const to = Math.min(box.top, box.top + box.height - room.current);
    // Asked here and not kept: every page with a footer has this, and few of them ever open a keyboard.
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => goTo(to, !reduced));
  }, [room, inUse, goTo]);
  const android = Platform.OS === 'android' && under > 0;
  useEffect(() => {
    if (Platform.OS !== 'ios' && !android) return undefined;
    const shown = android ? null : Keyboard.addListener('keyboardDidShow', bring);
    const hidden = Keyboard.addListener('keyboardDidHide', () => { end.current = null; });
    return () => { shown?.remove(); hidden.remove(); };
  }, [android, end, bring]);
  return {
    ref: scroll,
    onLayout: (e: LayoutChangeEvent) => {
      room.current = e.nativeEvent.layout.height;
      if (android && Keyboard.isVisible()) bring(); // the page is shorter only now, after the keyboard's own event
    },
    ...(under > 0 ? { onFocus: () => { if (room.current > 0 && Keyboard.isVisible()) bring(); } } : null),
    onContentSizeChange: () => {
      const before = end.current;
      if (before === null) return;
      const box = inUse();
      if (box && before <= y.current + room.current + 1) goTo(box.top + box.height - room.current, false);
    },
    onScroll: (e: Scrolled) => { y.current = e.nativeEvent.contentOffset.y; },
    scrollEventThrottle: 16,
  };
}

/**
 * For a list whose search is low on its page: while the keyboard is up and the search is in use, the search stands at the
 * top, so what it finds is seen under it. The phone stops at the end of the page. A page that is further down is left
 * alone. `list` goes on the list, `row` on the view around the search box (or on the box itself) and `box` on the box. On a
 * Screen that ends its scroll area at the keyboard, `list` is its scrollArea, and its scrollRef is given here as `page`.
 */
export function useSearchOnTop<Row extends View | TextInput = View>(page?: RefObject<ScrollView | null>) {
  const reduced = useReducedMotion();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- one page can draw two lists with it, of different rows
  const list = useRef<FlatList<any>>(null);
  const row = useRef<Row>(null);
  const [inUse, y] = [useRef(false), useRef(0)];
  const bring = useCallback((animated: boolean) => {
    if (!inUse.current || !Keyboard.isVisible()) return;
    const place = placeOnPage(page ? page.current : (list.current?.getNativeScrollRef() ?? null) as unknown as ScrollView | null, row.current);
    if (!place || place.top - ABOVE <= y.current) return;
    if (page) page.current?.scrollTo({ y: place.top - ABOVE, animated });
    else list.current?.scrollToOffset({ offset: place.top - ABOVE, animated });
  }, [inUse, page, y]);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => bring(!reduced));
    return () => shown.remove();
  }, [bring, reduced]);
  return {
    list: {
      ref: list,
      onLayout: () => bring(!reduced), // Android has shortened the list: there is room to scroll now
      onContentSizeChange: () => bring(false),
      onScroll: (e: Scrolled) => { y.current = e.nativeEvent.contentOffset.y; },
      scrollEventThrottle: 16,
    },
    row,
    box: { onFocus: () => { inUse.current = true; bring(!reduced); }, onBlur: () => { inUse.current = false; } },
  };
}

/**
 * For a page where something opens over a list when one of its rows is tapped: the row stays under the finger. The phone holds
 * the page itself, in one step with what opens (maintainVisibleContentPosition), by the first part in sight from number
 * `from` on. It must know which before the change, so the last touch says it: on the list the list is held, on anything else
 * the top, so that what a tap up there opens is seen. At the top of the page the top is held in any case and what opens is in
 * sight. That is also so while the page is scrolled by no more than the height of `over`, which holds all that opens: an
 * iPhone does not stop at the page's own top, and would leave it below when that closes.
 */
export function useListInPlace(from: number) {
  const [first, hold] = useState(0);
  const at = useRef({ y: 0, over: 0, list: false, touched: false });
  const tell = useCallback((news: Partial<typeof at.current>) => {
    const { y, over, list } = Object.assign(at.current, news);
    hold(list && y > over ? from : 0);
  }, [from]);
  return {
    page: {
      maintainVisibleContentPosition: { minIndexForVisible: first },
      scrollEventThrottle: 16,
      onScroll: (e: Scrolled) => tell({ y: e.nativeEvent.contentOffset.y }),
      onTouchStart: () => tell({ list: at.current.touched, touched: false }), // the list, if touched, has said so just before
    },
    list: { onTouchStart: () => { at.current.touched = true; } },
    over: { onLayout: (e: LayoutChangeEvent) => tell({ over: e.nativeEvent.layout.height }) },
  };
}
