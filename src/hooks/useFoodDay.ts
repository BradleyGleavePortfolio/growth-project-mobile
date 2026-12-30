import { useMemo } from 'react';
import { useClientStore } from '../store/clientStore';
import { answeredDay } from '../utils/log/dayLog';
import { withQueuedFoods } from '../utils/log/queuedDay';
import { useTodayLog } from './useApi';

/** The foods this phone knows of beside the reads: the ones the server has answered, and the ones that wait here for a signal. */
export function usePhoneFoods() {
  const answered = useClientStore((st) => st.answeredFoods);
  const queued = useClientStore((st) => st.queuedFoods);
  const sent = useClientStore((st) => st.sentFoods);
  return useMemo(() => ({ answered: answered ?? [], waiting: [...(queued ?? []), ...(sent ?? [])] }), [answered, queued, sent]);
}

/** A day as the Food page counts it: `read`, the server's log of `date`, with what it has saved or taken out since, and the foods that wait on this phone. */
export function foodDayOf(date: string, read: unknown, phone: ReturnType<typeof usePhoneFoods>) {
  const server = answeredDay(date, read, phone.answered);
  return withQueuedFoods(server.foodLogs, server.dailyTotals, phone.waiting, date, '');
}

/** DAY-READ-REST-M: a page's day of food. `known`: a read of it has answered (one that fails later keeps what there is); `on` false asks nothing. */
export function useFoodDay(date: string, on = true) {
  const daily = useTodayLog(on ? date : '');
  const phone = usePhoneFoods();
  const read = daily.data && typeof daily.data === 'object' ? daily.data : null;
  const day = useMemo(() => foodDayOf(date, read, phone), [date, read, phone]);
  return { ...day, daily, read, known: !!read };
}
