// Throwaway, never merged: the waiting bars put on the glass and taken away again three times a second, as a page does once when its numbers arrive.
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SkeletonList } from '../ui/skeletons/Skeleton';

let taken = 0; // how often the bars were taken away since the start of the app
export function Stress() {
  const [on, setOn] = useState(false); const [n, setN] = useState(0);
  useEffect(() => { (globalThis as any).__stress = (x: boolean) => { setOn(x); return taken; }; }, []);
  useEffect(() => { if (!on) return undefined; const t = setInterval(() => setN((k) => { if (k % 2) taken += 1; return k + 1; }), 160); return () => clearInterval(t); }, [on]);
  if (!on) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 300, height: 320 }}>{n % 2 ? <SkeletonList count={6} /> : <Text>{n}</Text>}</View>;
}
