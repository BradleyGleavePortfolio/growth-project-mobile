import React, { useEffect, useState } from 'react';
import { Text, type TextProps } from 'react-native';
import { exerciseLibraryApi } from '../../../api/exerciseLibraryApi';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';

/** Resolve server-loaded ids without changing the builder's working copy or wire payload. */
export default function CoachExerciseName({ id, fallback, prefix = '', style, onName, testID }: {
  id: string; fallback: string; prefix?: string; style: TextProps['style']; testID?: string;
  /** Told the name once the catalog has answered. */
  onName?: (id: string, name: string) => void;
}) {
  const [resolved, setResolved] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (fallback !== id) return; // A freshly chosen exercise already has its name.
    let mounted = true;
    exerciseLibraryApi.getById(id).then(({ data }) => {
      if (!mounted || !data.name) return;
      setResolved({ id, name: data.name });
      onName?.(id, data.name);
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [id, fallback, onName]);
  // Until the server answers, and when it never does: the phone's own name, as the client's pages have it. Never the id.
  const own = fallback === id ? prettifyExerciseName(id) || 'Exercise' : fallback;
  return <Text testID={testID} style={style}>{prefix}{resolved?.id === id ? resolved.name : own}</Text>;
}
