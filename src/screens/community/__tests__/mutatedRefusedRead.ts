import type { QueryClient, QueryKey } from '@tanstack/react-query';

/** AUDIT LS round 3: a copy of src/lib/refusedRead.ts with one part changed. */
type Read = { client: QueryClient; queryKey: QueryKey };
export function mutated(how: string) {
  const isRefused = (err: unknown): boolean => {
    const status = (err as { status?: number } | null)?.status ?? 0;
    if (how === 'no401' && status === 401) return false;
    if (how === 'no410' && status === 410) return false;
    return status >= 400 && status < (how === 'fault' ? 600 : 500) && status !== 429;
  };
  async function forgetRefused<T>({ client, queryKey }: Read, read: () => Promise<T>, refused = isRefused): Promise<T> {
    try {
      return await read();
    } catch (err) {
      if (refused(err)) {
        if (how === 'removed') client.removeQueries({ queryKey, exact: true });
        else client.getQueryCache().find({ queryKey })?.setState({ data: undefined, status: 'error', error: err as Error });
      }
      throw err;
    }
  }
  async function refusalStands<T>({ client, queryKey }: Read, read: () => Promise<T>): Promise<T> {
    const before = client.getQueryState(queryKey);
    try {
      return await read();
    } catch (err) {
      if (how === 'faultLifts' && ((err as { status?: number }).status ?? 0) >= 500) throw err;
      if (how === 'meGone' && isRefused(err)) client.getQueryCache().find({ queryKey })?.setState({ data: undefined });
      throw isRefused(err) ? err : ([before?.fetchFailureReason, before?.error].find(isRefused) ?? err);
    }
  }
  return { isRefused, forgetRefused, refusalStands };
}
