/**
 * BUILDER-ORDER-M: a block of the list is held by its six dots and drawn to its place (K3 C_day; the pattern of #1064). While a
 * finger holds it the rows only slide; they get their new order once, when it lets go. What ends the hold in any other way (a
 * save, an undo, a list that changes, the app put away, the phone turned) leaves the order as it was.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Animated, AppState, Easing, useWindowDimensions, type ScrollView } from 'react-native';
import { Gesture, type PanGesture } from 'react-native-gesture-handler';
import { useReduceMotion } from '../../../screens/client/wearables/components/useReduceMotion';
import { layout } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';

/** The page that scrolls, as the phone last told it: how far, how much of it is in sight, how long it is, where the list starts on it. */
export interface PageRoom { scroll: RefObject<ScrollView | null>; y: number; height: number; all: number; list: number }

const HOLD_MS = 200; // a finger that moves before is a swipe, and the page's
const GLIDE_MS = 200;
/** From the top of a block to its dots. */
export const DOTS_TOP = 4;
const EDGE = 60; // this near the edge of the page the list scrolls along, the nearer the faster
const NUDGE = 8; // the finger has gone this far toward that edge since the lift: one that keeps still moves nothing
const FASTEST = 12; // points a step
const STEP_MS = 16;

interface Hold { id: string; from: number; at: number; now: number; scrolled: number; base: number; finger: number; stop: () => void }
interface Told { absoluteY: number; y: number }
interface Drag { id: string; to: number; held: boolean }

export function useBlockDrag({ ids, off, page, onHold, onPlace }: {
  ids: string[]; // the blocks, from the top
  off: boolean;
  page: PageRoom;
  onHold: (held: boolean) => void;
  onPlace: (id: string, to: number) => boolean; // false: not taken
}) {
  const reduce = useReduceMotion();
  const [heights] = useState(() => new Map<string, number>());
  const [gestures] = useState(() => new Map<string, PanGesture>());
  // How far each block stands from its place. A new order brings new ones, drawn with it: no row is seen where it does not belong.
  const [slides, setSlides] = useState(() => new Map<string, Animated.Value>());
  const drawn = useRef(slides);
  const slideOf = (id: string, of = drawn.current) => {
    const known = of.get(id) ?? new Animated.Value(0);
    of.set(id, known);
    return known;
  };
  const [drag, setDrag] = useState<Drag | null>(null);
  const hold = useRef<Hold | null>(null);
  const resting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const high = (id: string) => heights.get(id) ?? 0;
  const topOf = (order: string[], i: number) => order.slice(0, i).reduce((sum, id) => sum + high(id), 0);
  const moved = (id: string, to: number) => { const next = ids.filter((one) => one !== id); next.splice(to, 0, id); return next; };
  const glide = (slide: Animated.Value, to: number) => {
    slide.stopAnimation();
    if (reduce) slide.setValue(to);
    else Animated.timing(slide, { toValue: to, duration: GLIDE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  };
  const standing = (slide: Animated.Value) => { let at = 0; slide.stopAnimation((now) => { at = now; }); return at; };

  /** The new order, with every block starting from where it is seen. */
  const place = (id: string, to: number): boolean => {
    const next = moved(id, to);
    const starts = new Map(ids.map((one, i) => [one, standing(slideOf(one)) + topOf(ids, i) - topOf(next, next.indexOf(one))]));
    if (!onPlace(id, to)) { ids.forEach((one) => glide(slideOf(one), 0)); return false; }
    const fresh = new Map([...starts].map(([one, start]) => [one, new Animated.Value(reduce ? 0 : start)]));
    drawn.current = fresh;
    setSlides(fresh);
    if (!reduce) fresh.forEach((slide) => glide(slide, 0));
    return true;
  };

  const end = (settles: boolean) => {
    const was = hold.current;
    if (!was) return;
    was.stop();
    hold.current = null;
    if (settles) void HapticService.softImpact();
    if (settles && was.now !== was.from) place(was.id, was.now);
    else ids.forEach((id) => glide(slideOf(id), 0));
    onHold(false);
    // The rows stay shut a moment: the finger that lets go is no tap.
    setDrag({ id: was.id, to: was.from, held: false });
    resting.current = setTimeout(() => setDrag(null), GLIDE_MS + 50);
  };

  /** The held block follows the finger and the page; the others make room at the nearest place. */
  const follow = () => {
    const was = hold.current;
    if (!was) return;
    const [top, room] = [topOf(ids, was.from), topOf(ids, ids.length)];
    const at = Math.min(room - high(was.id), Math.max(0, top + was.base + was.finger - was.at + page.y - was.scrolled));
    slideOf(was.id).setValue(at - top);
    const others = ids.filter((id) => id !== was.id);
    const far = ids.map((_, i) => Math.abs(topOf(others, i) - at));
    const to = far.indexOf(Math.min(...far));
    if (to === was.now) return;
    was.now = to;
    const next = moved(was.id, to);
    others.forEach((id) => glide(slideOf(id), topOf(next, next.indexOf(id)) - topOf(ids, ids.indexOf(id))));
    setDrag({ id: was.id, to, held: true });
  };

  const lift = (id: string, { absoluteY, y }: Told) => {
    if (off || hold.current || !ids.includes(id) || ids.some((one) => !heights.has(one))) return;
    clearTimeout(resting.current);
    const from = ids.indexOf(id);
    const start = page.list + topOf(ids, from) + DOTS_TOP + y - page.y; // where on the page the finger came down
    const timer = setInterval(() => {
      const was = hold.current;
      if (!was) return;
      const finger = start + was.finger - was.at;
      const deep = finger < EDGE ? finger - EDGE : Math.max(0, finger - page.height + EDGE);
      const to = Math.min(Math.max(0, page.all - page.height), Math.max(0, page.y + Math.sign(deep) * Math.min(FASTEST, Math.ceil((Math.abs(deep) / EDGE) * FASTEST))));
      if (Math.sign(deep) * (was.finger - was.at) < NUDGE || to === page.y) return;
      page.y = to;
      page.scroll.current?.scrollTo({ y: to, animated: false });
      now.current.follow();
    }, STEP_MS);
    const away = AppState.addEventListener('change', (state) => { if (state !== 'active') now.current.end(false); });
    hold.current = { id, from, at: absoluteY, now: from, scrolled: page.y, base: standing(slideOf(id)), finger: absoluteY, stop: () => { clearInterval(timer); away.remove(); } };
    void HapticService.softImpact();
    onHold(true);
    setDrag({ id, to: from, held: true });
  };

  /** A block that is not whole in sight, brought there with the end of the one before it over it, as the page does with a new exercise. */
  const show = (id: string) => {
    const top = page.list + topOf(ids, ids.indexOf(id));
    if (top >= page.y && top + high(id) <= page.y + page.height) return;
    page.scroll.current?.scrollTo({ y: Math.max(0, Math.min(top - layout.buttonHeight, page.all - page.height)), animated: false });
  };

  // The gestures are made once; what they call is of the last draw.
  const now = useRef({ lift, follow, end });
  now.current = { lift, follow, end };
  const gestureOf = (id: string) => {
    const known = gestures.get(id) ?? Gesture.Pan().runOnJS(true).activateAfterLongPress(HOLD_MS).maxPointers(1).shouldCancelWhenOutside(false).withTestId(`drag-${id}`)
      .onStart((e) => now.current.lift(id, e))
      .onUpdate(({ absoluteY }) => {
        if (hold.current?.id !== id) return;
        hold.current.finger = absoluteY;
        now.current.follow();
      })
      .onFinalize((_e, whole) => { if (hold.current?.id === id) now.current.end(whole); });
    gestures.set(id, known);
    return known;
  };

  const { width, fontScale } = useWindowDimensions();
  const list = ids.join(' ');
  useEffect(() => () => now.current.end(false), [list, off, width, fontScale]);
  useEffect(() => () => clearTimeout(resting.current), []);

  const measure = useCallback((id: string, height: number) => { heights.set(id, height); }, [heights]);
  return {
    gestureOf, measure, place, show,
    slideOf: (id: string) => slideOf(id, slides),
    held: drag?.held ? drag.id : null,
    over: drag?.id ?? null, // held, or on its way to its place: it lies over the others
    /** The blocks as they would stand now: the letters follow at once. */
    order: drag?.held && ids.includes(drag.id) ? moved(drag.id, drag.to) : ids,
  };
}
