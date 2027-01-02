/**
 * THIRTY-DAYS: the way from the coach's Home to the clients in their first 30 days: one row in "Clients", and only while there is
 * somebody in them. No signal, a refusal, or a server of before it: no row.
 */
import React, { useEffect, useRef } from 'react';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { FROM_HOME } from '../../../navigation/backToHome';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useFirstDaysList } from '../first-days/coachFirstDays';
import { LinkRow } from './HomeParts';

/** `pulled`: Home's own pull is on its way. */
export function FirstDaysRow({ pulled }: { pulled: boolean }): React.ReactElement | null {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data, refetch } = useFirstDaysList();
  const again = useRef(refetch);
  again.current = refetch;
  useEffect(() => { if (pulled) void again.current(); }, [pulled]);
  if (!data?.length) return null;
  const done = data.filter((r) => r.done).length;
  const open = () => {
    void HapticService.softImpact();
    navigation.navigate('ClientsStack', { screen: 'FirstDays', params: FROM_HOME, initial: false });
  };
  return <LinkRow title="First 30 days" line={`${data.length === 1 ? '1 client' : `${data.length} clients`}${done ? `, ${done} done` : ''}`} onPress={open} testID="home-row-first-days" />;
}
