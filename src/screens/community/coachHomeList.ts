/**
 * The list behind the coach's Community home (CoachSpacesHomeScreen): when it is read again, and whose rows stand together.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { coachSpaceTree, type TreeRow } from './coachSpaceTree';

/**
 * The page stays mounted under its tab all day, so its numbers are read again by themselves (the client's Home does it in
 * SpaceTree.tsx): `onCount` when the community's own count, which useCommunityMe asks for each minute, has moved; `onFront`
 * when the page is back in front, or the app is back from the background with the page in front. One call for each, and none
 * while another page or tab is in front: the way back reads what was missed.
 */
export function useReadAgain(count: number | undefined, onCount: () => void, onFront: () => void): void {
  const focused = useIsFocused();
  const read = useRef({ onCount, onFront });
  read.current = { onCount, onFront };
  const last = useRef({ focused, count });
  useEffect(() => {
    const was = last.current;
    last.current = { focused, count: count ?? was.count };
    if (!focused) return;
    if (!was.focused) read.current.onFront();
    else if (count !== undefined && was.count !== undefined && count !== was.count) read.current.onCount();
  }, [focused, count]);
  useEffect(() => {
    if (!focused) return undefined;
    let away = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && away) read.current.onFront();
      away = state === 'background' || (away && state !== 'active'); // an iPhone passes "inactive" on its way back
    });
    return () => sub.remove();
  }, [focused]);
}

/**
 * The tree of the coach's spaces. The platform owner's list holds several communities, each with an order of its own: one
 * community's rows stand together, the first listed first. A row that names none, a provisional one, goes last.
 */
export function homeTree(list: readonly CoachCohort[]): TreeRow[] {
  const tree = coachSpaceTree(list);
  const all = [...new Set(list.map((c) => c.workspace_id))].filter(Boolean);
  if (all.length < 2) return tree;
  const place = new Map(tree.map(({ cohort: c }) => [c.id, c.workspace_id ? all.indexOf(c.workspace_id) : all.length]));
  const of = (r: TreeRow) => place.get(r.ancestors[0] ?? r.cohort.id) ?? all.length;
  return [...tree].sort((a, b) => of(a) - of(b));
}
