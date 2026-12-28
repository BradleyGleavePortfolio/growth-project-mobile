/**
 * COACH-LAYOUT-DRAG-M: a row of Edit layout held by its six dots and brought to its place (C6CHAT-S-V2 l2). First the sums:
 * where a held row may land; then the hold itself, after the workout builder's useBlockDrag.
 *
 * While a row is held the others close up without it and without what is inside it. The gap nearest to it decides, and each gap
 * has its places, the deepest first: inside the section above it, right after the row above it, right after each section that
 * ends there. Only places that Move to would offer are there (moveTargets: 3 levels, never inside itself), and at the top level
 * spaces stand first and sections after them (coachLayout), so what may not be is refused before the finger lets go. Nothing is
 * in the draft until it lets go, and nothing is saved before Done.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, useWindowDimensions, type ScrollView } from 'react-native';
import { Gesture, type PanGesture } from 'react-native-gesture-handler';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useReduceMotion } from '../client/wearables/components/useReduceMotion';
import { draftRows, moveTargets, parentOf, type LayoutDraft } from './coachLayout';
import { isSection, visibleRows, type TreeRow } from './coachSpaceTree';

/** A section's id (null: the top level), the place in it counted without the held row, and the level there; `name`: right under
 * the name of a section that shows no rows, folded or empty, so a space laid on that name goes there. */
export type Place = { parent: string | null; index: number; level: number; name?: true };

/** The rows a held row lands between: the drawn ones but it and what is inside it. */
export const dropRows = (shown: readonly TreeRow[], id: string): TreeRow[] =>
  shown.filter((r) => r.cohort.id !== id && !r.ancestors.includes(id));

/** Where the row stands now. */
export function ownPlace(rows: readonly TreeRow[], draft: LayoutDraft, id: string): Place {
  const parent = parentOf(draft, id);
  return { parent, index: (draft.get(parent) ?? []).indexOf(id), level: rows.find((r) => r.cohort.id === id)?.level ?? 1 };
}

/** The places of each gap between `others` (0: above them all), the deepest first; a gap with none takes this row nowhere. */
export function landings(
  rows: readonly TreeRow[], draft: LayoutDraft, others: readonly TreeRow[], id: string, folded: ReadonlySet<string>,
): Place[][] {
  const level = new Map(rows.map((r) => [r.cohort.id, r.level]));
  const open = new Set(moveTargets(rows, id).map((r) => r.cohort.id));
  const inside = (parent: string | null) => (draft.get(parent) ?? []).filter((x) => x !== id);
  const spaces = inside(null).filter((x) => !draft.has(x)).length;
  const place = (parent: string | null, index: number): Place[] => {
    const takes = parent !== null ? open.has(parent) : draft.has(id) ? index >= spaces : index <= spaces;
    return takes ? [{ parent, index, level: parent === null ? 1 : (level.get(parent) ?? 0) + 1 }] : [];
  };
  return [null, ...others].map((above, gap) => {
    if (!above) return place(null, 0);
    const c = above.cohort;
    const found = isSection(c) ? place(c.id, folded.has(c.id) ? inside(c.id).length : 0) : [];
    if (found[0] && !others[gap]?.ancestors.includes(c.id)) found[0].name = true;
    for (const x of [c.id, ...[...above.ancestors].reverse()]) {
      if (others[gap]?.ancestors.includes(x)) break; // its rows go on under the gap
      const parent = parentOf(draft, x);
      found.push(...place(parent, inside(parent).indexOf(x) + 1));
    }
    return found;
  });
}

const sum = (heights: readonly number[], to = heights.length): number => heights.slice(0, to).reduce((a, h) => a + h, 0);
const OUT = 40; // a finger this far left steps out one level
const IN = 16; // and this far right in one: from the dots to the edge of the screen there are only 26
const ROOM = 8; // the leaf line's own, between the rows

/** What a hold knows of the list: the places, the rows' heights, the gap the row was lifted from. */
export type Field = { spots: Place[][]; heights: number[]; from: number; own: Place; section: boolean };

/**
 * The place under a row brought `dy` down and `dx` right: over the gap it was lifted from it is its own. A space that comes up
 * onto the name of a section that shows no rows (`was`: the gap before this step, still under it) goes inside until it has
 * passed the name; only over its own old place it is back there. From above the nearest gap does the same.
 */
export function landing({ spots, heights, from, own, section }: Field, dy: number, dx: number, was = from): { gap: number; place: Place } {
  const top = sum(heights, from) + dy;
  const far = spots.map((places, k) => (places.length ? Math.abs(sum(heights, k) - top) : Infinity));
  const on = section ? 0 : heights.map((h, i) => {
    const name = sum(heights, i);
    return !!spots[i + 1][0]?.name && i !== from && was > i && top <= name + h / 2 && top >= name - h / 4 - ROOM;
  }).lastIndexOf(true) + 1;
  const gap = on || far.indexOf(Math.min(...far));
  const places = spots[gap];
  const start = !on && gap === from ? places.findIndex((p) => p.parent === own.parent) : section ? places.findIndex((p) => p.level <= own.level) : 0;
  const steps = dx < 0 ? Math.floor(-dx / OUT) : -Math.floor(dx / IN);
  return { gap, place: places[Math.min(places.length - 1, Math.max(0, (start < 0 ? places.length - 1 : start) + steps))] };
}

/** The draft with the row at `to`; its own place again, or a space that is gone, changes nothing. */
export function moveToPlace(draft: LayoutDraft, id: string, to: Pick<Place, 'parent' | 'index'>): LayoutDraft {
  const from = [...draft].find(([, ids]) => ids.includes(id));
  if (!from || (from[0] === to.parent && from[1].indexOf(id) === to.index)) return draft;
  const next = new Map(draft).set(from[0], from[1].filter((x) => x !== id));
  const into = [...(next.get(to.parent) ?? [])];
  into.splice(to.index, 0, id);
  return next.set(to.parent, into);
}

/** l2's strip (C6S2-S-52), from the draft the drop would leave; at the top level a space counts among the spaces. */
export function movingLine(draft: LayoutDraft, rows: readonly TreeRow[], id: string): string {
  const name = (x: string) => rows.find((r) => r.cohort.id === x)?.cohort.name ?? '';
  const parent = parentOf(draft, id);
  const among = (draft.get(parent) ?? []).filter((x) => parent !== null || draft.has(x) === draft.has(id));
  return `Moving ${name(id)} into ${parent === null ? 'Top level' : name(parent)}, ${among.indexOf(id) + 1} of ${among.length}`;
}

/** The six dots of a row, 44 by 44. */
export const DOTS = 44;
const HOLD_MS = 200; // a finger that moves before is a swipe, and the list's
const GLIDE_MS = 200;
const EDGE = 60; // this near the edge of the list it scrolls along, the nearer the faster
const STRIP = 56; // the strip with one line lies over the foot of the list
const NEAR = 8; // the finger has gone this far toward that edge since the lift: one that rests moves nothing
const FASTEST = 12; // points a step
const STEP_MS = 16;

/** On the screen: where the finger went down (`at`, `x`) and where it is; in the scroll area: `start`; in the list: the row's `top`. */
interface Hold extends Field {
  id: string; tall: number; at: number; x: number; finger: number; dx: number; start: number; top: number; scrolled: number;
  gap: number; now: string; place: Place | null; stop: () => void;
}
interface Told { absoluteX: number; absoluteY: number; y: number }
/** The row on screen: held or on its way home, the level it stands at, and the leaf line and the words of a place that takes it. */
interface Held { id: string; held: boolean; level?: number; line?: number; words?: string }

export function useLayoutDrag({ list, draft, rows, folded, off, onDrop }: {
  list: readonly CoachCohort[] | undefined;
  draft: LayoutDraft | null;
  rows: readonly TreeRow[];
  folded: ReadonlySet<string>;
  off: boolean;
  onDrop: (id: string, next: LayoutDraft, parent: string | null) => void;
}) {
  const reduce = useReduceMotion();
  const [heights] = useState(() => new Map<string, number>());
  const [gestures] = useState(() => new Map<string, PanGesture>());
  /** The scroll area as the phone last told it: how far, how much is in sight, where the rows start in it. */
  const [area] = useState(() => ({ y: 0, height: 0, list: 0 }));
  const [strip, setStrip] = useState(STRIP); // with large words it takes two lines
  const scroll = useRef<ScrollView>(null);
  // How far each row stands from its place. A new order brings new ones, drawn with it, so no row is seen where it is not.
  const [slides, setSlides] = useState(() => new Map<string, Animated.Value>());
  const drawn = useRef(slides);
  const slideOf = (id: string, of = drawn.current) => {
    const known = of.get(id) ?? new Animated.Value(0);
    of.set(id, known);
    return known;
  };
  const [drag, setDrag] = useState<Held | null>(null);
  const hold = useRef<Hold | null>(null);
  const resting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const all = visibleRows(rows, folded);
  const shown = drag?.held ? all.filter((r) => !r.ancestors.includes(drag.id)) : all;
  const high = (r: TreeRow) => heights.get(r.cohort.id) ?? 0;
  /** Where each row stands or glides to: a step of the drag moves only the rows whose place it changes. */
  const goals = useRef(new Map<string, number>());
  const glide = (id: string, to: number) => {
    if ((goals.current.get(id) ?? 0) === to) return;
    goals.current.set(id, to);
    const slide = slideOf(id);
    slide.stopAnimation();
    if (reduce) slide.setValue(to);
    else Animated.timing(slide, { toValue: to, duration: GLIDE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  };
  const standing = (id: string) => { let at = 0; slideOf(id).stopAnimation((now) => { at = now; }); return at; };
  const tops = (of: readonly TreeRow[]) => new Map(of.map((r, i) => [r.cohort.id, sum(of.map(high), i)]));
  /** Other rows, or an other order: each starts where it is seen and glides home. */
  const redraw = (was: readonly TreeRow[], next: readonly TreeRow[]) => {
    const [before, after] = [tops(was), tops(next)];
    goals.current = new Map([...after].map(([id, top]) => {
      const seen = before.get(id);
      return [id, reduce || seen === undefined ? 0 : seen + standing(id) - top];
    }));
    drawn.current = new Map([...goals.current].map(([id, off]) => [id, new Animated.Value(off)]));
    setSlides(drawn.current);
    after.forEach((_top, id) => glide(id, 0));
  };

  /** The held row goes with the finger and the list; the others make room at the place that takes it. */
  const follow = () => {
    const h = hold.current;
    if (!h || !draft) return;
    const gone = h.finger - h.at;
    const from = sum(h.heights, h.from);
    const at = h.top + gone + area.y - h.scrolled;
    slideOf(h.id).setValue(Math.min(sum(h.heights), Math.max(0, at)) - from + ROOM); // the card stays over the list
    const outside = h.start + gone < 0 || h.start + gone > area.height; // over the title or the foot: nothing takes it
    const to = outside ? null : landing(h, at - from, h.dx, h.gap);
    h.gap = to?.gap ?? h.gap;
    const now = to ? `${to.gap} ${to.place.parent} ${to.place.index}` : '';
    if (now === h.now) return;
    h.now = now;
    h.place = to?.place ?? null;
    dropRows(shown, h.id).forEach((r, j) => glide(r.cohort.id, (j >= (to?.gap ?? h.from) ? h.tall + (to ? ROOM : 0) : 0) - (j >= h.from ? h.tall : 0)));
    if (!to) { setDrag({ id: h.id, held: true }); return; }
    const words = movingLine(moveToPlace(draft, h.id, to.place), rows, h.id);
    void HapticService.selection();
    AccessibilityInfo.announceForAccessibility(words);
    setDrag({ id: h.id, held: true, level: to.place.level, line: sum(h.heights, to.gap), words });
  };

  /** Near an edge the list goes along under a finger that rests, to its last row and no further. */
  const along = () => {
    const h = hold.current;
    if (!h) return;
    const finger = h.start + h.finger - h.at;
    const deep = finger < EDGE ? finger - EDGE : Math.max(0, finger - (area.height - strip - EDGE));
    const last = Math.max(area.y, area.list + sum(h.heights) + h.tall + strip + 8 - area.height);
    const to = Math.min(last, Math.max(0, area.y + Math.sign(deep) * Math.min(FASTEST, Math.ceil((Math.abs(deep) / EDGE) * FASTEST))));
    if (Math.sign(deep) * (h.finger - h.at) < NEAR || to === area.y) return;
    area.y = to;
    scroll.current?.scrollTo({ y: to, animated: false });
    follow();
  };

  const lift = (id: string, { absoluteX, absoluteY, y }: Told) => {
    const from = all.findIndex((r) => r.cohort.id === id);
    if (off || hold.current || !draft || from < 0 || all.some((r) => !heights.has(r.cohort.id))) return;
    clearTimeout(resting.current);
    const others = dropRows(all, id);
    const top = sum(all.map(high), from);
    const timer = setInterval(() => now.current.along(), STEP_MS);
    const away = AppState.addEventListener('change', (state) => { if (state !== 'active') now.current.end(false); });
    hold.current = {
      id, from, tall: high(all[from]), spots: landings(rows, draft, others, id, folded), heights: others.map(high), own: ownPlace(rows, draft, id), section: draft.has(id),
      at: absoluteY, x: absoluteX, dx: 0, finger: absoluteY, start: area.list + top + (high(all[from]) - DOTS) / 2 + y - area.y,
      top: top + standing(id), scrolled: area.y, gap: from, now: 'lifted', place: null, stop: () => { clearInterval(timer); away.remove(); },
    };
    redraw(all, all.filter((r) => !r.ancestors.includes(id)));
    follow();
  };

  /** The finger let go (`drops`), or something else ended the hold: then every space stays where it was. */
  const end = (drops: boolean) => {
    const h = hold.current;
    if (!h) return;
    h.stop();
    hold.current = null;
    const place = drops ? h.place : null;
    const next = place && draft ? moveToPlace(draft, h.id, place) : draft;
    if (place && next && list) {
      void HapticService.softImpact();
      const above = new Set([place.parent, ...(rows.find((r) => r.cohort.id === place.parent)?.ancestors ?? [])]);
      redraw(shown, visibleRows(draftRows(list, next), new Set([...folded].filter((x) => !above.has(x)))));
      onDrop(h.id, next, place.parent);
    } else redraw(shown, all);
    setDrag({ id: h.id, held: false });
    resting.current = setTimeout(() => setDrag(null), GLIDE_MS + 50); // until then it lies over the others
  };

  // The gestures are made once; what they call is of the last draw.
  const now = useRef({ lift, follow, along, end });
  now.current = { lift, follow, along, end };
  const gestureOf = (id: string) => {
    const known = gestures.get(id) ?? Gesture.Pan().runOnJS(true).activateAfterLongPress(HOLD_MS).maxPointers(1).shouldCancelWhenOutside(false)
      .withTestId(`edit-layout-drag-${id}`)
      .onStart((e) => now.current.lift(id, e))
      .onUpdate(({ absoluteX, absoluteY }) => {
        const h = hold.current;
        if (h?.id !== id) return;
        Object.assign(h, { finger: absoluteY, dx: absoluteX - h.x });
        now.current.follow();
      })
      .onFinalize((_e, whole) => { if (hold.current?.id === id) now.current.end(whole); });
    gestures.set(id, known);
    return known;
  };

  // Another space, order, section, name or tag ends the hold; a new number of unread messages or members does not.
  const order = useMemo(() => JSON.stringify(rows.map(({ cohort: c, ancestors }) => [c.id, ancestors.at(-1), c.name, c.kind, c.visibility])), [rows]);
  const { width, fontScale } = useWindowDimensions();
  useEffect(() => () => now.current.end(false), [order, folded, off, width, fontScale]);
  useEffect(() => () => clearTimeout(resting.current), []);
  const measure = useCallback((id: string, height: number) => { heights.set(id, height); }, [heights]);
  const measureStrip = useCallback((height: number) => setStrip((was) => Math.max(was, height)), []);
  return {
    area, drag, gestureOf, measure, measureStrip, reduce, scroll, shown, strip, slideOf: (id: string) => slideOf(id, slides), tall: (id: string) => heights.get(id),
    length: drag?.held ? sum(all.map(high)) : undefined, // the list keeps its length while a section's rows are away, so it does not jump
  };
}
