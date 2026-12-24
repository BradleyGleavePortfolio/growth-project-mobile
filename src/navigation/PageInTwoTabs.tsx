/**
 * BACK-TO-ORIGIN-M: the frame of a page that Home and You both hold (Progress, Timeline, the report, Fasting, Roman's
 * pages). These read when they open, so one left open in the other tab would come back with an old weight, or with a fast
 * that has ended. It begins anew when its twin was in front meanwhile; used in one tab alone, it stays as it was left.
 */
import React, { Fragment, useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

/** The copy that was in front last (its route key), by the page's name. */
const inFront = new Map<string, string>();

export default function PageInTwoTabs({ route, children }: { route: { key: string; name: string }; children: React.ReactElement }): React.ReactElement {
  const [round, setRound] = useState(0);
  const known = useRef(inFront.get(route.name));
  useFocusEffect(useCallback(() => {
    const last = inFront.get(route.name);
    if (last !== known.current && last !== route.key) setRound((n) => n + 1);
    known.current = route.key;
    inFront.set(route.name, route.key);
  }, [route.key, route.name]));
  return <Fragment key={round}>{children}</Fragment>;
}
