/**
 * COACH-CHAT-BOX-M (the goal pictures, #ALM-E202): the chat between a client and the coach is the whole screen on both
 * sides, as a space's chat is. The bottom bar steps aside while the chat lies over another page of its tab, so Back always
 * leads out and brings the bar with it. A chat that is the first page of its tab has nothing under it: there the bar stays.
 */
import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/** The client's page and the coach's, in every stack that holds them. WATCH-GUIDE-M: the watch guide is the whole screen too, by the same rule. */
const CHATS = ['Messages', 'ClientMessages', 'WatchGuide'];

type Pages = { index?: number; routes: ReadonlyArray<{ key?: string; name: string }> };
type TabRoute = { key?: string; name: string; params?: object; state?: Pages };

export function chatHidesTabBar(route: TabRoute, navigation: { getState: () => { routes: ReadonlyArray<TabRoute> } }): boolean {
  // The stack's pages are read from the tabs' own state, as in workoutSummaryTabBar.ts: options get the route without them.
  const pages = route.state ?? navigation.getState().routes.find((r) => r.key === route.key)?.state;
  if (pages?.routes.length) {
    const at = pages.index ?? pages.routes.length - 1;
    return at > 0 && CHATS.includes(pages.routes[at].name);
  }
  // A tab that opens for the first time has no pages yet: `initial: false` puts its first page under the one asked for.
  const opens = route.params as { screen?: string; initial?: boolean } | undefined;
  return opens?.initial === false && CHATS.includes(opens.screen ?? '');
}

type Page = { navigation: { getState?: () => Pages | undefined }; route: { key: string } };

/** The room the page itself keeps for the home line at its foot: none under the bar, which has it, or over the keyboard. */
export function useChatFoot({ navigation, route }: Page, homeLine: number): number {
  const [keyboardUp, setKeyboardUp] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    // Both of the iPhone's words, "will" and "did": a page opened while the keyboard leaves has missed the first.
    const subs = (['Will', 'Did'] as const).flatMap((when) => [
      Keyboard.addListener(`keyboard${when}Show`, () => setKeyboardUp(true)),
      Keyboard.addListener(`keyboard${when}Hide`, () => setKeyboardUp(false)),
    ]);
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  const at = navigation.getState?.()?.routes?.findIndex((page) => page.key === route.key) ?? 0;
  return at > 0 && !keyboardUp ? homeLine : 0;
}
