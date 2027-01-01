/**
 * LINE-CLIPS-M: the clip of the exercise in front, or none. Without one every page stands as it is drawn without, so a page
 * only waits for a clip when there is reason to think there is one, and never longer than a second and a half.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { VideoPlayer } from 'expo-video';
import type { Exercise } from '../../../../api/exerciseLibraryApi';
import { byIdQuery, freshById } from '../../../../hooks/exerciseByIdQuery';
import { exerciseById, exerciseByName, PICKER_ROWS } from '../../../../utils/workout/exerciseSearch';
import type { SessionExercise } from '../types';
import { dropClip, keepClips, keptClip } from './clipFiles';
import { isFailed, isLate, isReady, markLate, openPage, shapeOf, takeFilm, videoPart, type Film } from './clipFilms';
import type { ClipShape } from './lineRules';

/** An exercise of a workout. Its sets, where it has any, say which one is in front. */
export type ClipOf = Pick<SessionExercise, 'exerciseId' | 'exerciseName'> & Partial<Pick<SessionExercise, 'sets'>>;

/** Clips are filed under our own list: the coach's id, words for one, or else the exercise's name. */
export function listIdOf({ exerciseId, exerciseName }: ClipOf): string | null {
  return (exerciseById(exerciseId) ?? exerciseByName(PICKER_ROWS, exerciseName))?.id ?? null;
}

/** The address of a clip in the server's answer: one MP4 file, so never a stream (HLS), which a phone cannot keep or loop. */
export function clipSource(exercise: Pick<Exercise, 'video_url'> | null | undefined): string | null {
  const url = exercise?.video_url?.trim() ?? '';
  return /^https:\/\/[^?#]+\.mp4(?:[?#]|$)/i.test(url) ? url : null;
}

const linkOf = async (client: QueryClient, id: string, again: boolean) => clipSource(await freshById(client, id, again));

/** Whether there is reason to wait for this clip. A phone that has never seen one does not draw an empty frame to find out. */
function awaited(client: QueryClient, id: string | null): boolean {
  if (!id) return false;
  if (isReady(id) || keptClip(id)) return true;
  if (isLate(id)) return false;
  const known = client.getQueryData<Exercise>(byIdQuery(id).queryKey);
  if (known) return !!clipSource(known);
  return client.getQueriesData<Exercise>({ queryKey: byIdQuery(id).queryKey.slice(0, 2) }).some(([, other]) => !!clipSource(other));
}

export interface Clip {
  /** The id in our list. */
  id: string;
  shape: ClipShape;
  /** null until there is one: then the frame stands there alone. */
  player: VideoPlayer | null;
  onFirstPicture: () => void;
}

/** The page this stands on is in front, as its own navigation has it. */
export function usePageInFront(): boolean {
  const navigation = useNavigation();
  const listen = useCallback((look: () => void) => {
    const ends = [navigation.addListener('focus', look), navigation.addListener('blur', look)];
    return () => ends.forEach((end) => end());
  }, [navigation]);
  return useSyncExternalStore(listen, navigation.isFocused);
}

const WAIT_MS = 1500;

/**
 * The clip for the page, or null: the page without one. What it said for a set it does not take back during that set.
 * `known`: the page has the clip's address already. Then it waits as long as it takes, and null says that the clip did not load.
 */
export function useClip(exercise: ClipOf | null | undefined, known?: string | null): Clip | null {
  const client = useQueryClient();
  const front = usePageInFront();
  const id = exercise && videoPart() ? listIdOf(exercise) : null;
  const set = `${id} ${exercise?.sets?.filter((one) => one.completed).length ?? 0}`;
  const begin = () => ({ id, set, drawn: !!id && (!!known || awaited(client, id)), pictured: false, player: null as VideoPlayer | null });
  const [page, setPage] = useState(begin);
  let now = page;
  if (page.set !== set) {
    // The next set of the same exercise: a clip that plays goes on without a break, one that failed gives up its frame.
    const goesOn = page.drawn && !!id && !isLate(id);
    now = page.id === id ? { ...page, set, drawn: goesOn || awaited(client, id), pictured: goesOn && page.pictured } : begin();
    setPage(now);
  }

  useEffect(openPage, []);
  const give = useRef<(() => void) | null>(null);
  /** The set at which the page last had its clip, or asked for it. */
  const at = useRef('');
  useEffect(() => () => {
    give.current?.();
    give.current = null;
  }, [id]);
  useEffect(() => {
    if (!id || !front) return;
    // One that fails at this set keeps its last picture, also when another page was over it; at the next set it is asked for anew.
    // The exercise's own page (`known`) has no sets: there, coming back asks anew.
    const stays = give.current && (!isFailed(id) || (at.current === set && !known));
    at.current = set;
    if (stays) return;
    give.current?.();
    // The file on the phone, else the link. A file that did not play goes, and the link takes its place.
    const address = async (again: boolean) => {
      if (again) dropClip(id);
      return keptClip(id) ?? ((!again && known) || linkOf(client, id, again));
    };
    give.current = takeFilm(id, address, (film: Film | null) => {
      if (!film) give.current = null;
      const over = film?.state === 'none' || film?.state === 'failed';
      // A clip that has moved stays for the set, on its last picture: the page does not close up under a hand.
      setPage((was) => (was.id === id ? { ...was, player: film?.player ?? null, drawn: was.drawn && (!over || was.pictured) } : was));
    });
  }, [id, set, front, client, known]);

  const { drawn, pictured } = now;
  useEffect(() => {
    if (!id || !drawn || pictured || known) return undefined;
    const clock = setTimeout(() => {
      markLate(id);
      setPage((was) => (was.set === set ? { ...was, drawn: false } : was));
    }, WAIT_MS);
    return () => clearTimeout(clock);
  }, [id, set, drawn, pictured, known]);

  if (!id || !drawn) return null;
  return { id, shape: shapeOf(id), player: now.player, onFirstPicture: () => setPage((was) => (was.pictured ? was : { ...was, pictured: true })) };
}

/** Start and the open workout bring the clips of all their exercises to the phone, the first one first (clipFiles.ts). */
export function useKeptClips(exercises: ReadonlyArray<ClipOf>): void {
  const client = useQueryClient();
  const ids = exercises.map(listIdOf).filter(Boolean).join(' ');
  useEffect(() => {
    if (ids) keepClips(ids.split(' '), (id, again) => linkOf(client, id, again));
  }, [client, ids]);
}
