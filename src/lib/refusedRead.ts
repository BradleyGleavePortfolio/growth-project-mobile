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
  const query = client.getQueryCache().find({ queryKey }); // this person's: a late refusal never empties the next one's
  try {
    return await read();
  } catch (err) {
    if (refused(err)) query?.setState({ data: undefined, status: 'error', error: err as Error });
    throw err;
  }
}

/** A read whose refusal stands until the server answers again; its old answer is kept for the pages that still read it. */
export async function refusalStands<T>({ client, queryKey }: Read, read: () => Promise<T>): Promise<T> {
  const query = client.getQueryCache().find({ queryKey });
  try {
    return await read();
  } catch (err) {
    if (!isRefused(err)) throw isRefused(query?.state.error) ? query?.state.error : err;
    query?.setState({ error: err as Error }); // at once: a read begun before the tries are over knows it too
    throw err;
  }
}
