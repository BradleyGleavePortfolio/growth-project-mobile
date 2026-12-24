import type { QueryClient, QueryKey } from '@tanstack/react-query';

/** The server's own no: signed out, no longer let in, gone. Not a request too many (429), not a fault, not a missing signal. */
export const isRefused = (err: unknown): boolean => {
  const status = (err as { status?: number } | null)?.status ?? 0;
  return status >= 400 && status < 500 && status !== 429;
};

/** A read whose old answer is forgotten when the server refuses it, so that a later read without a signal cannot bring it back. */
export async function forgetRefused<T>(client: QueryClient, queryKey: QueryKey, read: () => Promise<T>, refused = isRefused): Promise<T> {
  try {
    return await read();
  } catch (err) {
    if (refused(err)) client.getQueryCache().find({ queryKey })?.setState({ data: undefined, status: 'pending' });
    throw err;
  }
}
