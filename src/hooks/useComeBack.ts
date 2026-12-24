/**
 * Runs when a page comes to the front again: from under another page or another tab, or for the first time when it opened
 * behind one (Clients opens with the app, COACHTABS-CLIENTS-ROOT). With `foreground` also when the app itself comes back
 * while the page is in front. Not when a page opens in front: its first read runs then. It takes the page's navigation, so
 * that a part which is drawn without one still draws.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

export function useComeBack(navigation: object | undefined, run: () => void, { foreground = false }: { foreground?: boolean } = {}) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const { addListener, isFocused } = (navigation ?? {}) as Partial<NavigationProp<ParamListBase>>;
    const inFront = () => isFocused?.() ?? true;
    let away = !inFront();
    const stop = [
      addListener?.('blur', () => { away = true; }),
      addListener?.('focus', () => {
        if (!away) return;
        away = false;
        latest.current();
      }),
    ];
    const app = foreground ? AppState.addEventListener('change', (state) => { if (state === 'active' && inFront()) latest.current(); }) : null;
    return () => { stop.forEach((off) => off?.()); app?.remove(); };
  }, [navigation, foreground]);
}
