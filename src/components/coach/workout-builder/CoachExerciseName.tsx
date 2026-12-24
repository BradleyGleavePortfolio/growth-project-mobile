import React, { useEffect, useState } from 'react';
import { Text, type TextProps } from 'react-native';
import { exerciseLibraryApi } from '../../../api/exerciseLibraryApi';
import { ownName } from './foundNames';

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
  const own = fallback === id ? ownName(id) : fallback;
  return <Text testID={testID} style={style}>{prefix}{resolved?.id === id ? resolved.name : own}</Text>;
}
