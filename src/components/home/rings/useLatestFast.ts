/**
 * useLatestFast — the client's fasts for the rings Home's Fasting tile (FASTING-TILE-M): GET /fasting/history read
 * with useState, as the Fasting screen reads it (FastingScreen.tsx loadAll), never react-query, so a Home without a
 * QueryClient still renders. The read is quiet: a failed first read (offline, a server error, no fastingApi) leaves
 * null, the tile's "—"; a failed refresh keeps the rows already read. Only the newest request's answer counts.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { fastingApi } from '../../../services/api';
import type { FastRow } from './homeTiles';

export function useLatestFast(userId: string | undefined): { rows: FastRow[] | null; refetch: () => Promise<void> } {
  // A new object on every answer, so a failed refresh still redraws the tile against the clock now.
  const [read, setRead] = useState<{ rows: FastRow[] | null }>({ rows: null });
  const latest = useRef(0);
  const refetch = useCallback(async () => {
    if (!userId) return;
    const mine = ++latest.current;
    let rows: FastRow[] | null = null;
    try {
      const res = await fastingApi.getHistory(10);
      rows = Array.isArray(res.data) ? (res.data as FastRow[]) : null; // an answer that is not a list is no read
    } catch {
      // Quiet: the tile shows what it has.
    }
    if (mine === latest.current) setRead(() => ({ rows })); // m5: rows cleared on a failed refresh
  }, [userId]);
  useEffect(() => {
    setRead((r) => (r.rows === null ? r : { rows: null })); // another account's fasts never show
    void refetch();
    return () => { latest.current += 1; };
  }, [refetch]);
  return { rows: read.rows, refetch };
}
