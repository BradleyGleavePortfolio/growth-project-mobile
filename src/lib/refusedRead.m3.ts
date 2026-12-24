import type { QueryClient, QueryKey } from '@tanstack/react-query';

/** What a read is told by the query client (the argument of its `queryFn`). */
type Read = { client: QueryClient; queryKey: QueryKey };

/** The server's own no: signed out, no longer let in, gone; each of its closed answers is one. Not 429, a fault or no signal. */
export const isRefused = (err: unknown): boolean => {
  const status = (err as { status?: number } | null)?.status ?? 0;
  return status >= 400 && status < 500 && status !== 429;
};

/** A read that forgets its old answer when the server refuses it: no later read without a signal can bring that back. */
export async function forgetRefused<T>({ client, queryKey }: Read, read: () => Promise<T>, refused = isRefused): Promise<T> {
  try {
    return await read();
  } catch (err) {
    if (refused(err)) client.getQueryCache().find({ queryKey })?.setState({ data: undefined, status: 'error', error: err as Error });
    throw err;
  }
}

/** A read whose refusal stands until the server answers again; its old answer is kept for the pages that still read it. */
export async function refusalStands<T>({ client, queryKey }: Read, read: () => Promise<T>): Promise<T> {
  const before = client.getQueryState(queryKey);
  try {
    return await read();
  } catch (err) {
    throw isRefused(err) || (err as { status?: number }).status ? err : ([before?.fetchFailureReason, before?.error].find(isRefused) ?? err);
  }
}
