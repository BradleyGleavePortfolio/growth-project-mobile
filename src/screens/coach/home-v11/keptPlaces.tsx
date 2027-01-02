/**
 * CALM-LOAD: the coach Home keeps the place of what is still on its way, so a card that comes moves nothing. What stood there
 * when it was last whole is kept on this phone (heights alone, no name and no number; gone at sign-out). Nothing kept yet, or
 * other letters or another width: the Home loads as it always did.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { cacheStorage } from '../../../storage/mmkv';
import { authEvents } from '../../../utils/authEvents';
import { SkeletonRow } from '../../../ui/skeletons/Skeleton';
import { useCardStyles } from './HomeParts';

export type PlaceId = 'setup' | 'day' | 'ended' | 'needs' | 'unpaid' | 'new' | 'roman' | 'month';
/** 0: nothing stood there. No entry: not known. */
export type Heights = Partial<Record<PlaceId, number>>;

const KEY = 'coach_home_places';
interface Copy { look: string; heights: Heights }
/** The newest copy: the Home and the setup checklist both read it and write to it. */
let copy: Copy | null = null;
authEvents.on('logout', () => { copy = null; });

async function read(look: string): Promise<Heights> {
  if (copy?.look !== look) {
    let kept: Partial<Copy> | null = null;
    try { kept = JSON.parse((await cacheStorage.getStringAsync(KEY)) ?? 'null'); } catch { /* as nothing kept */ }
    const heights = Object.entries(kept?.look === look ? kept.heights ?? {} : {}).filter(([, h]) => typeof h === 'number' && h >= 0 && h < 2000);
    // The other of the two may have read, or written, in the meantime: its copy is the newer one.
    if (copy?.look !== look) copy = { look, heights: Object.fromEntries(heights) };
  }
  return { ...copy.heights };
}

/** `kept`: the heights as this opening found them (null until they are read). `keep`: how tall a part stands now that it is whole. */
export function useKeptPlaces() {
  const { width, fontScale } = useWindowDimensions();
  const look = `${Math.round(width)}/${fontScale}`;
  const [kept, setKept] = useState<Heights | null>(null);
  useEffect(() => {
    let here = true;
    void read(look).then((h) => { if (here) setKept(h); });
    return () => { here = false; };
  }, [look]);
  const keep = useCallback((id: PlaceId, height: number) => {
    if (copy?.look !== look || copy.heights[id] === height) return;
    const next = { look, heights: { ...copy.heights, [id]: height } };
    copy = next;
    void Promise.resolve().then(() => cacheStorage.set(KEY, JSON.stringify(next))).catch(() => undefined);
  }, [look]);
  return { kept, keep };
}
export type Keep = ReturnType<typeof useKeptPlaces>['keep'];

/** For a card that is only drawn whole: hears its height. */
export const heard = (keep: Keep, id: PlaceId) => ({ onLayout: (e: LayoutChangeEvent) => keep(id, e.nativeEvent.layout.height) });
/** For a part that stands there from the start: at least as tall as last time until it is whole, and kept then. */
export function useHeld(kept: Heights | null, keep: Keep, id: PlaceId, whole: boolean) {
  const tall = useRef<number | null>(null);
  useEffect(() => { if (whole && tall.current !== null) keep(id, tall.current); }, [whole, keep, id]);
  return {
    minHeight: whole ? undefined : kept?.[id],
    onLayout: (e: LayoutChangeEvent) => { tall.current = e.nativeEvent.layout.height; if (whole) keep(id, tall.current); },
  };
}
/** For a card that is loading: as tall as it stood last. */
export const asTall = (height: number | undefined) => (height ? { height, paddingVertical: 0, justifyContent: 'center' as const, overflow: 'hidden' as const } : null);

interface PlaceProps {
  id: PlaceId; kept: Heights | null; keep: Keep;
  waiting: boolean;
  /** The read failed: nothing to draw, and nothing learned for the next opening. */
  failed?: boolean;
  /** The Home is out of sight, or the coach has just pulled it: now nobody is about to tap what stands under it. */
  away: boolean;
  /** On the green hero: room alone, no card. */
  bare?: boolean;
  /** What stands there; null for nothing. */
  children: React.ReactElement | null;
}

/**
 * The place of a part that often is not there at all. It is kept only when the part stood there last. Did it turn out empty,
 * the room stays quietly until the Home is left or pulled, and closes then: a button never moves away under a finger.
 */
export function Place({ id, kept, keep, waiting, failed = false, away, bare = false, children }: PlaceProps): React.ReactElement | null {
  const cs = useCardStyles();
  const [over, setOver] = useState(false);
  useEffect(() => { if (!waiting && away) setOver(true); }, [waiting, away]);
  const none = !waiting && !failed && !children;
  useEffect(() => { if (none && kept) keep(id, 0); }, [none, kept, keep, id]);
  if (children) return React.cloneElement(children, heard(keep, id));
  const height = over ? 0 : kept?.[id] ?? 0;
  if (!height) return null;
  return (
    <View style={waiting && !bare ? [cs.card, asTall(height)] : { height }} testID={`home-place-${id}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {waiting && !bare ? <View style={s.inset}><SkeletonRow /></View> : null}
    </View>
  );
}

const s = StyleSheet.create({ inset: { paddingVertical: 8 } }); // QuietLoading's own room
