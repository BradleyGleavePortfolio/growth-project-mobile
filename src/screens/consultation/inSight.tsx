/**
 * CONSULT-C-M: the buttons of a consultation page stand in a foot that stays (Frame), so what a press opens or says in
 * the part that scrolls comes into sight over that foot. What stands on a page as it opens moves nothing.
 */
import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { TextInput, View, type HostInstance, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { useFieldInView } from '../../ui/layout/keepInView';

const EDGE = 12; // the room left over and under an answer

type Box = RefObject<View | null>;
type Page = { open: RefObject<boolean>; show: (box: Box) => void };
const PageContext = createContext<Page | null>(null);

/** The scrolling part of a page: spread `scroll` on its ScrollView and put `inPage` round what is in it. */
export function useInSight(field: ReturnType<typeof useFieldInView>) {
  const reduced = useReducedMotion();
  const open = useRef(false);
  const [room, y] = [useRef(0), useRef(0)];
  const last = useRef<Box | null>(null); // what came last, until the reader scrolls on
  const bring = useCallback((box: Box, animated: boolean) => {
    // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
    const inner = (field.ref.current as unknown as { getInnerViewRef?: () => HostInstance } | null)?.getInnerViewRef?.();
    if (inner) box.current?.measureLayout(inner, (_x, top, _width, height) => {
      const start = Math.max(0, top - EDGE);
      const to = Math.min(start, Math.max(y.current, top + height + EDGE - room.current));
      if (to !== y.current) field.ref.current?.scrollTo({ y: to, animated });
    });
  }, [field.ref, room, y]);
  // After the layout effects of the parts below, so each of those knows that it came with the page.
  useLayoutEffect(() => { open.current = true; }, []);
  const page = useMemo<Page>(() => ({ open, show: (box) => { last.current = box; bring(box, !reduced); } }), [bring, reduced]);
  const scroll = {
    ...field,
    onLayout: (e: LayoutChangeEvent) => {
      room.current = e.nativeEvent.layout.height;
      field.onLayout(e);
      // A Continue that arrives with the answer shortens the page under it. The keyboard does too: that is the field's.
      if (last.current && !TextInput.State.currentlyFocusedInput()) bring(last.current, false);
    },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = e.nativeEvent.contentOffset.y; field.onScroll(e); },
    onScrollBeginDrag: () => { last.current = null; },
  };
  const inPage = (children: React.ReactNode) => <PageContext.Provider value={page}>{children}</PageContext.Provider>;
  return { scroll, inPage };
}

/**
 * A part of the page a press can open or add to: it comes into sight when it arrives and each time it grows, whole or
 * from its top. `says`: words that change in place, at any height.
 */
export function InSight({ says, ...view }: ViewProps & { says?: string }) {
  const page = useContext(PageContext);
  const box = useRef<View>(null);
  const tall = useRef<number | null>(0); // null: it came with the page, whose first layout is no answer
  useLayoutEffect(() => { if (!page?.open.current) tall.current = null; }, [page]);
  useLayoutEffect(() => { if (says && page?.open.current) page.show(box); }, [says, page]);
  const onLayout = (e: LayoutChangeEvent) => {
    const { height } = e.nativeEvent.layout;
    const grew = tall.current !== null && height > tall.current;
    tall.current = height;
    if (grew && !TextInput.State.currentlyFocusedInput()) page?.show(box);
  };
  return <View {...view} ref={box} collapsable={false} onLayout={onLayout} />;
}
