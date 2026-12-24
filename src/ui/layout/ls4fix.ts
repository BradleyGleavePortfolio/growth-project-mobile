/**
 * EDGES-C-M: for a page with one part that must be in sight as it opens (the crisis line on Roman without a coach). The
 * page has a few arrangements in a row, each with more room for that part, and it looks where the part really stands.
 * It opens in `first`; while the part ends lower than the scroll area does it goes one on, never back, up to `last`. From
 * `rolls` on the button is no longer pinned.
 *
 * Two boxes are measured, and not mixed up. The scroll area's height only says if the part fits: it grows when a pinned
 * button leaves the foot. The page's own outer box says if it is another page now: a button that moves inside it does not
 * change it, the offline band or a turned phone does. Then, or with another text size or another part, it starts anew.
 *
 * A phone answers at once and before it paints (as placeOnPage in keepInView.ts), so nobody sees a step; onLayout tells
 * what changes later. A page under a finger is not moved. Only for a page without a text box (keyboardAware off).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useWindowDimensions, type HostInstance, type LayoutChangeEvent, type ScrollView, type View } from 'react-native';

import { useScreenInsets } from './Screen';

type Seen = { size: string; room: number; end: number };
const rect = (box: unknown) => (box as HostInstance | null | undefined)?.getBoundingClientRect?.();
const sizeOf = (box: { width: number; height: number }) => `${Math.round(box.width)} ${Math.round(box.height)}`;

export function useInSight(part: string | null, first: number, last: number, rolls: number) {
  const key = `${part} ${useWindowDimensions().fontScale} ${useScreenInsets().top}`;
  const [gone, go] = useState({ key, step: first });
  const step = gone.key === key ? Math.max(first, gone.step) : first;
  const [box, area, mark] = [useRef<View>(null), useRef<ScrollView>(null), useRef<View>(null)];
  const seen = useRef({ size: '', room: 0, end: 0, key, chosenFor: '', finger: null as ScrollView | null });

  /** All three numbers of one layout, as a phone gives them. Null where nothing is laid out. */
  const read = (): Seen | null => {
    // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
    const content = (area.current as unknown as { getInnerViewRef?: () => unknown } | null)?.getInnerViewRef?.();
    const [page, room, inner, own] = [box.current, area.current, content, mark.current].map(rect);
    return page && room?.height && inner && own?.height ? { size: sizeOf(page), room: room.height, end: own.bottom - inner.top } : null;
  };
  const look = (news: Partial<Seen>) => {
    const s = seen.current;
    if (s.key !== key) Object.assign(s, { key, end: 0 });
    Object.assign(s, news);
    if (part === null || (s.finger && s.finger === area.current) || !s.room || !s.end) return;
    const from = s.chosenFor && s.chosenFor !== s.size ? first : step;
    s.chosenFor = s.size;
    const to = from === step && step < last && s.end > s.room - 0.5 ? step + 1 : from; // half a point: a text can be a pixel longer than its box
    if (to === step) return;
    // What this surely moves is not known until it is told anew: the room when the button leaves the foot, else the end.
    if (step < rolls === to < rolls) s.end = 0;
    else s.room = 0;
    go({ key, step: to });
  };
  const tell = (news: Partial<Seen>) => {
    const s = seen.current;
    if (s.key !== key || Object.entries(news).some(([name, value]) => s[name as keyof Seen] !== value)) look(read() ?? news);
  };
  useLayoutEffect(() => { const now = read(); if (now) look(now); });

  return {
    step,
    page: { ref: box, onLayout: (e: LayoutChangeEvent) => tell({ size: sizeOf(e.nativeEvent.layout) }) },
    screen: {
      scrollRef: area,
      scrollArea: {
        onLayout: (e: LayoutChangeEvent) => tell({ room: e.nativeEvent.layout.height }),
        onScrollBeginDrag: () => { seen.current.finger = area.current; }, // on this very scroll area: another state brings its own
        onScrollEndDrag: () => { seen.current.finger = null; look(read() ?? {}); },
      },
    },
    mark: { ref: mark, onLayout: ({ nativeEvent: { layout: at } }: LayoutChangeEvent) => tell({ end: at.y + at.height }) },
  };
}
