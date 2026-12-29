/**
 * SMALL-TRUTHS-2-M: on Sign in, Reset password and Set a new password the button stands in a foot that stays, on Create
 * account at the end of the page, and what it answers in the part that scrolls. Once for each press it comes into sight,
 * whole; one that is higher than its room is shown from its top. Where it is in sight already nothing moves. An iPhone
 * says it too; TalkBack reads the live words by itself. Check your inbox has a way of its own.
 *
 * It goes by the press and not by the layout: the same answer a second time draws nothing new, so no layout comes. The
 * place is asked for before the page is painted, as in ui/layout/useInSight. An answer that comes when another page is in
 * front does nothing there: that page keeps its keyboard, and an iPhone does not say words of the page behind it.
 */
import { useCallback, useContext, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, Keyboard, Platform, type HostInstance, type ScrollView } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const EDGE = 12; // the room left over or under it
const rect = (part: unknown) => (part as HostInstance | null | undefined)?.getBoundingClientRect?.();

/** `words`: what the page answers now, as it is said; empty when it says nothing. */
export function useAnswerInSight(page: RefObject<ScrollView | null>, words: string) {
  const reduceMotion = useReducedMotion();
  const navigation = useContext(NavigationContext);
  const drawn = useRef<unknown>(null);
  const press = useRef({ waits: false, heard: false });
  const [presses, count] = useState(0);

  useLayoutEffect(() => {
    if (!press.current.waits || !words || !drawn.current) return;
    press.current.waits = false;
    if (navigation?.isFocused?.() === false) return;
    // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
    const inner = (page.current as unknown as { getInnerViewRef?: () => unknown } | null)?.getInnerViewRef?.();
    const [room, all, own] = [page.current, inner, drawn.current].map(rect);
    if (room && all && own && (own.top < room.top || own.bottom > room.bottom)) {
      const now = room.top - all.top;
      const start = Math.max(0, own.top - all.top - EDGE);
      const to = Math.min(start, Math.max(now, own.bottom - all.top + EDGE - room.height));
      // The field in use would be left behind, and an iPhone holds that in sight (useFieldInView); or the keyboard takes the room.
      if (to < now || own.height > room.height) Keyboard.dismiss();
      // A frame later: an Android phone scrolls before it draws what is new, and would stop at the old end of the page.
      requestAnimationFrame(() => page.current?.scrollTo({ y: to, animated: !reduceMotion }));
    }
    if (Platform.OS === 'ios' && !press.current.heard) AccessibilityInfo.announceForAccessibility(words);
  }, [page, presses, words, reduceMotion, navigation]);

  return {
    /** The ref of the answer's box. */
    box: useCallback((part: unknown) => { drawn.current = part; }, []),
    /** Called as the button is pressed, before anything is said or sent. */
    asked: useCallback(() => {
      press.current = { waits: true, heard: false };
      count((n) => n + 1);
    }, []),
    /** The answer to this press stands in an alert too, and that is read by itself. */
    heard: useCallback(() => { press.current.heard = true; }, []),
  };
}
