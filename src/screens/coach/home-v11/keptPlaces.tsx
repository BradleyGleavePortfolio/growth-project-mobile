/**
 * CALM-LOAD: the coach Home keeps the place of what is still on its way, so a card that comes moves nothing. What stood there
 * when it was last whole is kept on this phone for each coach (heights alone, no name and no number; gone at sign-out). Nothing
 * kept yet, or other letters or another width: the Home loads as it always did.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { cacheStorage } from '../../../storage/mmkv';
import { SkeletonRow } from '../../../ui/skeletons/Skeleton';
import { useCardStyles } from './HomeParts';

export type PlaceId = 'setup' | 'day' | 'ended' | 'needs' | 'unpaid' | 'new' | 'roman' | 'month';
/** 0: nothing stood there. No entry: not known. */
export type Heights = Partial<Record<PlaceId, number>>;

const key = (coachId: string) => `coach_home_places:${coachId}`;
/** The newest copy: the Home and the setup checklist both write to it. */
let copy: { coachId: string; look: string; heights: Heights } | null = null;

async function read(coachId: string, look: string): Promise<Heights> {
  if (copy?.coachId !== coachId || copy.look !== look) {
    let kept: { look?: unknown; heights?: unknown } | null = null;
    try { kept = JSON.parse((await cacheStorage.getStringAsync(key(coachId))) ?? 'null'); } catch { /* as nothing kept */ }
    const heights = Object.entries(kept?.look === look ? kept.heights ?? {} : {}).filter(([, h]) => typeof h === 'number' && h >= 0 && h < 2000);
    // The other of the two may have read, or written, in the meantime: its copy is the newer one.
    if (copy?.coachId !== coachId || copy.look !== look) copy = { coachId, look, heights: Object.fromEntries(heights) };
  }
  return { ...copy.heights };
}

/** `kept`: the heights as this opening found them (null until they are read). `keep`: how tall a part stands now that it is whole. */
export function useKeptPlaces(coachId: string | undefined) {
  const { width, fontScale } = useWindowDimensions();
  const look = `${Math.round(width)}/${fontScale}`;
  const [kept, setKept] = useState<Heights | null>(null);
  useEffect(() => {
    if (!coachId) return undefined;
    let here = true;
    void read(coachId, look).then((h) => { if (here) setKept(h); });
    return () => { here = false; };
  }, [coachId, look]);
  const keep = useCallback((id: PlaceId, height: number) => {
    if (!coachId || copy?.coachId !== coachId || copy.look !== look || copy.heights[id] === height) return;
    copy = { coachId, look, heights: { ...copy.heights, [id]: height } };
    void Promise.resolve(copy).then((c) => cacheStorage.set(key(coachId), JSON.stringify({ look, heights: c.heights }))).catch(() => undefined);
  }, [coachId, look]);
  return { kept, keep };
}
export type Keep = ReturnType<typeof useKeptPlaces>['keep'];

/** For a part that is whole: hears its height. */
export const heard = (keep: Keep, id: PlaceId) => ({ onLayout: (e: LayoutChangeEvent) => keep(id, e.nativeEvent.layout.height) });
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
