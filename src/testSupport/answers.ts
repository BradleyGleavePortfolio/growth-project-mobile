/**
 * Waits for the answers of the played server to be on the page. The query library tells a page of an answer by a timer of its own, so
 * a wait of a few milliseconds is over before the page is drawn whenever the machine is slow. These two count turns and no time.
 * Give them every QueryClient that the page reads from.
 */
import { act } from '@testing-library/react-native';
import { notifyManager, type QueryClient } from '@tanstack/react-query';

/**
 * What was answered is drawn, and what is asked because of it too; a request that a case holds back may still be out. A turn draws all
 * that was told to the page before it, and the last one is a turn in which nothing more came.
 */
export async function drawn(...clients: QueryClient[]) {
  let more = true;
  const off = clients.flatMap((client) => [client.getQueryCache(), client.getMutationCache()]).map((cache) => cache.subscribe(() => { more = true; }));
  while (more) {
    more = false;
    await act(() => new Promise<void>((told) => notifyManager.schedule(() => told())));
  }
  off.forEach((stop) => stop());
}

/** Every request is answered and drawn, also one that is only asked once another is answered. */
export async function allAnswered(...clients: QueryClient[]) {
  do await drawn(...clients);
  while (clients.some((client) => client.isFetching()));
}
