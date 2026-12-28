/**
 * Waits for the answers of the played server to be on the page. The query library tells a page of an answer by a timer of its own, so
 * a wait of a few milliseconds is over before the page is drawn whenever the machine is slow. These two count turns and no time.
 * Give them every QueryClient that the page reads from.
 */
import { act } from 'react'; // not the testing library's: this file stands beside the app's code (declaredDependencies.test.ts)
import { notifyManager, type QueryClient } from '@tanstack/react-query';

/**
 * What was answered is drawn, and what is asked because of it too; a request that a case holds back may still be out. A turn draws all
 * that was told to the page before it, and the last one is a turn in which nothing more came.
 */
export async function drawn(...clients: QueryClient[]) {
  let more = true;
  const off = clients.flatMap((client) => [client.getQueryCache(), client.getMutationCache()]).map((cache) => cache.subscribe(() => { more = true; }));
  for (let turn = 1; more; turn += 1) {
    if (turn > 200) throw new Error('The page never comes to rest: what it is told makes it ask again, without end.');
    more = false;
    await act(() => new Promise<void>((told) => notifyManager.schedule(() => told())));
  }
  off.forEach((stop) => stop());
}

/**
 * Every read is answered and drawn, also one that is only asked once another is answered. A save that is still out does not count. One
 * that is never answered ends the wait after 1,000 turns, by its name: without that end it would turn the cases after it red too.
 */
export async function allAnswered(...clients: QueryClient[]) {
  const out = () => clients.flatMap((client) => client.getQueryCache().findAll({ fetchStatus: 'fetching' }).map((read) => read.queryHash));
  for (let turn = 1; turn <= 1000; turn += 1) {
    await drawn(...clients);
    if (!out().length) return;
  }
  throw new Error(`Never answered: ${out().join(', ')}`);
}
