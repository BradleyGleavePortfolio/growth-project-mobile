import { useEffect } from 'react';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

/** Goes along with a page of Clients that a list over the coach's Home opens (New clients): its Back leads there again. */
export const FROM_HOME = { from: 'home' } as const;

/**
 * One step back from such a page, by its arrow, the swipe or the phone's Back, takes it off the stack and shows the Home,
 * where the list still stands. A push or a tap on the tab that takes the page away goes on as it came.
 */
export function useBackToHome({ navigation, route }: { navigation: unknown; route: { params?: object } }): void {
  const on = (route.params as { from?: string } | undefined)?.from === FROM_HOME.from;
  useEffect(() => {
    if (!on) return undefined;
    const page = navigation as NavigationProp<ParamListBase>;
    return page.addListener('beforeRemove', ({ data: { action } }) => {
      if (action.type === 'GO_BACK' || action.type === 'POP') page.getParent()?.navigate('CommandCenter');
    });
  }, [navigation, on]);
}
