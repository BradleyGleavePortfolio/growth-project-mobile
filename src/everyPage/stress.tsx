// Throwaway, never merged: twelve rows of waiting bars, each put on the glass and taken away again on its own clock, as the cards of a page do when
// their numbers arrive one after the other. Each taking away is one chance for a frame of the pulse to write to a bar that is gone.
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SkeletonRow } from '../ui/skeletons/Skeleton';

let taken = 0; // how often bars were taken away since the start of the app
function Row({ every }: { every: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((k) => { if (k % 2) taken += 1; return k + 1; }), every); return () => clearInterval(t); }, [every]);
  return n % 2 ? <SkeletonRow /> : <View style={{ padding: 8 }}><View><Text>{`Owen Price ${n}`}</Text><Text>{`Last logged December ${n % 31}`}</Text></View></View>;
}
export function Stress() {
  const [on, setOn] = useState(false);
  useEffect(() => { (globalThis as any).__stress = (x: boolean) => { setOn(x); return taken; }; }, []);
  if (!on) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 160, height: 620, overflow: 'hidden' }}>{Array.from({ length: 12 }, (_, i) => <Row key={i} every={130 + i * 11} />)}</View>;
}
