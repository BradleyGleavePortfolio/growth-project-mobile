import { useEffect } from 'react';
import type { NavigationAction, NavigationProp, ParamListBase } from '@react-navigation/native';

/** Goes along with a page that a page of another tab opens (New clients over the coach's Home): its Back leads there again. */
export const FROM_HOME = { from: 'home' } as const;
/** A row of Settings. Never for a page that asks before it is left (New workout plan, Weekly availability): it would go before the answer. */
export const FROM_SETTINGS = { from: 'settings' } as const;
export const FROM_CALENDAR = { from: 'calendar' } as const;
/** A chat that a client's file or the page of the client's days opens in Messages: its Back shows that page again. */
export const FROM_FILE = { from: 'file' } as const;
const TAB: Record<string, string> = { home: 'CommandCenter', settings: 'SettingsStack', calendar: 'CalendarStack', file: 'ClientsStack' };

type Page = { navigation: unknown; route: { params?: object } };
const cameFrom = (route: Page['route']) => (route.params as { from?: unknown } | undefined)?.from;
const showOn = (navigation: unknown, tab: string) => ({ data: { action } }: { data: { action: NavigationAction } }) => {
  if (action.type === 'GO_BACK' || action.type === 'POP') (navigation as NavigationProp<ParamListBase>).getParent()?.navigate(tab);
};

/**
 * One step back from such a page, by its arrow, the swipe or the phone's Back, takes it off the stack and shows the tab
 * it was opened from, as it was left. A push or a tap on the tab that takes the page away goes on as it came.
 */
export function useBackToHome({ navigation, route }: Page): void {
  const from = cameFrom(route);
  const tab = typeof from === 'string' ? TAB[from] : undefined;
  useEffect(() => {
    if (!tab) return undefined;
    return (navigation as NavigationProp<ParamListBase>).addListener('beforeRemove', showOn(navigation, tab));
  }, [navigation, tab]);
}

/** The same for every page that a Settings row opened in a stack (`screenListeners`), so none of them has to ask for it. */
export const backToSettings = ({ navigation, route }: Page) =>
  (cameFrom(route) === FROM_SETTINGS.from ? { beforeRemove: showOn(navigation, TAB.settings) } : {});
