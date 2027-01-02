/**
 * BriefOpensItself (owner #DYN-E119, #ALM-E125): the day's brief comes up over the coach's Home by itself, once a day for
 * each account, the first time Home is in front between 4 am and noon on the phone's clock. It lies around Home, so it asks nothing
 * while another page is in front (a chat, a call, a payment, what a push opened); the next time Home is there it asks again.
 * Home stays when the brief is not there within two seconds, when the coach has begun to use Home, and with no clients.
 * The day is saved as the page opens, also when a card or a push opened it: never twice in a day.
 */
import React, { useEffect, useRef } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { coachBriefApi, type CoachBrief } from '../../../api/coachBriefApi';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import type { CoachTabParamList } from '../../../navigation/CoachNavigator';
import { getTodayString } from '../../../utils/date';
import { logger } from '../../../utils/logger';
import { briefOpenedKey, isMorning, markBriefOpened } from './briefOpened';

/** How long Home waits for the brief. */
export const BRIEF_WAIT_MS = 2_000;

/** Words to show, and at least one client (solo and sub-coach: roster_size; head coach: team_clients_total). */
function worthOpening({ status, summary }: CoachBrief): boolean {
  const day = summary?.brief_context;
  return status === 'generated' && !!summary && day?.roster_size !== 0 && day?.team_clients_total !== 0;
}

export default function BriefOpensItself({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation<BottomTabNavigationProp<CoachTabParamList>>();
  const focused = useIsFocused();
  const coachId = useCurrentUser()?.id;
  /** The ask under way; a touch on Home, or leaving it, takes it away. */
  const ask = useRef<object | null>(null);
  /** Whose day is settled: the brief came up, or there is none to open (no clients, not prepared). Home asks no more. */
  const settled = useRef('');

  useEffect(() => {
    if (!focused || !coachId) return undefined;
    const offer = async () => {
      const day = getTodayString();
      const whose = `${coachId} ${day}`;
      if (ask.current || settled.current === whose || AppState.currentState !== 'active' || !isMorning()) return;
      const mine = {};
      ask.current = mine;
      try {
        if ((await AsyncStorage.getItem(briefOpenedKey(coachId))) === day) return;
        const late = new Promise<null>((resolve) => { setTimeout(() => resolve(null), BRIEF_WAIT_MS); });
        const brief = await Promise.race([coachBriefApi.today(), late]);
        if (!brief || brief.status === 'pending' || brief.status === 'generating') return;
        const opens = worthOpening(brief);
        if (opens && (ask.current !== mine || AppState.currentState !== 'active')) return;
        settled.current = whose;
        if (!opens) return;
        void markBriefOpened(coachId); // before the page, so a page that fails does not come again at the next start
        navigation.navigate('SettingsStack', { screen: 'CoachBrief', params: { brief }, initial: false });
      } catch (err) {
        logger.warn('BriefOpensItself', 'the brief did not load, Home stays', err);
      } finally {
        if (ask.current === mine) ask.current = null;
      }
    };
    void offer();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void offer(); });
    return () => {
      ask.current = null;
      sub.remove();
    };
  }, [focused, coachId, navigation]);

  return <View style={styles.home} onTouchStart={() => { ask.current = null; }}>{children}</View>;
}

const styles = StyleSheet.create({ home: { flex: 1 } });
