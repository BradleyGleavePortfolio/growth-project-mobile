/** LIVE-RUN: the run for a page, new at every second it runs. `engine` is another one only in tests and for pictures. */
import { useEffect, useSyncExternalStore } from 'react';
import { liveRun } from './liveRun';
import type { LiveRun, LiveRunActions, LiveRunEngine } from './types';

export function useLiveRun(userId: string | undefined, engine: LiveRunEngine = liveRun): { run: LiveRun | null } & LiveRunActions {
  const run = useSyncExternalStore(engine.subscribe, engine.get, engine.get);
  useEffect(() => { if (userId) void engine.open(userId); }, [engine, userId]);
  const { start, askPhone, pause, resume, stop, changeKind, end } = engine;
  return { run, start, askPhone, pause, resume, stop, changeKind, end };
}
