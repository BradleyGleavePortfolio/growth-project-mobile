/**
 * CONSULT-C-M: the buttons of a consultation page stand in a foot that stays (Frame), so what a press opens or says in
 * the part that scrolls comes into sight over that foot. What stands on a page as it opens moves nothing.
 * What has just come takes no press for a moment (Settling): a second quick tap was meant for what stood there before.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, TextInput, View, type HostInstance, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { useFieldInView } from '../../ui/layout/keepInView';

const EDGE = 12; // the room left over and under an answer
const SETTLE_MS = 350;
const OVER = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

let reading = false; // a screen reader is on, as last heard, so the next page knows it as it opens
/** VoiceOver presses with a touch in the middle of the button, so nothing may lie over it. */
function useScreenReader(): boolean {
  const [on, setOn] = useState(reading);
  useEffect(() => {
    let live = true;
    const hear = (now: boolean) => { reading = now; if (live) setOn(now); };
    void AccessibilityInfo.isScreenReaderEnabled().then(hear);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', hear);
    return () => { live = false; sub?.remove?.(); };
  }, []);
  return on;
}

/**
 * Put last in a part that has just come: unseen, it takes the touches meant for what stood there before, then it is
 * gone. A screen reader and a keyboard press what is under it at once, and the page scrolls as ever.
 */
export function Settling() {
  const reader = useScreenReader();
  const [there, setThere] = useState(true);
  useEffect(() => { const end = setTimeout(() => setThere(false), SETTLE_MS); return () => clearTimeout(end); }, []);
  if (!there || reader) return null;
  return <View testID="consult-settling" collapsable={false} style={OVER} onStartShouldSetResponder={() => true} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />;
}

type Box = RefObject<View | null>;
type Page = { open: RefObject<boolean>; show: (box: Box) => void };
const PageContext = createContext<Page | null>(null);

/**
 * The scrolling part of a page: spread `scroll` on its ScrollView and put `inPage` round what is in it. `settling` goes
 * last in its foot: the whole page settles when it opens and each time it moves to an answer, and a foot that comes
 * with a press (Yes brings Continue) when it comes.
 */
export function useInSight(field: ReturnType<typeof useFieldInView>) {
  const reduced = useReducedMotion();
  const still = useRef(reduced);
  useEffect(() => { still.current = reduced; }, [reduced]);
  const open = useRef(false);
  const [room, y] = [useRef(0), useRef(0)];
  const last = useRef<Box | null>(null); // what came last, until the reader scrolls on
  const [moves, setMoves] = useState(0);
  const bring = useCallback(() => {
    // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
    const inner = (field.ref.current as unknown as { getInnerViewRef?: () => HostInstance } | null)?.getInnerViewRef?.();
    if (inner) last.current?.current?.measureLayout(inner, (_x, top, _width, height) => {
      const start = Math.max(0, top - EDGE);
      const to = Math.min(start, Math.max(y.current, top + height + EDGE - room.current));
      if (Math.abs(to - y.current) < 1) return; // a phone gives the place in fractions of a point
      setMoves((n) => n + 1);
      field.ref.current?.scrollTo({ y: to, animated: !still.current });
    });
  }, [field.ref, room, y]);
  // After the effects of the parts below, so each of those knows that it came with the page.
  useEffect(() => { open.current = true; }, []);
  const page = useMemo<Page>(() => ({ open, show: (box) => { last.current = box; bring(); } }), [bring]);
  const scroll = {
    ...field,
    onLayout: (e: LayoutChangeEvent) => {
      room.current = e.nativeEvent.layout.height;
      field.onLayout(e);
      // A Continue that arrives with the answer shortens the page under it. The keyboard does too: that is the field's.
      if (last.current && !TextInput.State.currentlyFocusedInput()) bring();
    },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = e.nativeEvent.contentOffset.y; field.onScroll(e); },
    onScrollBeginDrag: () => { last.current = null; },
  };
  const settling = <Settling key={moves} />;
  const inPage = (children: React.ReactNode) => <PageContext.Provider value={page}>{children}{settling}</PageContext.Provider>;
  return { scroll, inPage, settling };
}

/**
 * What a press opens or says. It comes into sight, whole or from its top, when it arrives on a page that is open and
 * each time `on` changes to something. Only a press does it: a page that is laid out again (a font, a name) stays.
 */
export function InSight({ on = true, ...view }: ViewProps & { on?: string | boolean }) {
  const page = useContext(PageContext);
  const box = useRef<View>(null);
  useEffect(() => { if (on && page?.open.current) page.show(box); }, [on, page]);
  return <View {...view} ref={box} collapsable={false} />;
}
