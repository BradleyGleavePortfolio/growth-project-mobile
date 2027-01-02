/** THIRTY-DAYS: the coach's two reads. Nothing of a client is written down on the phone: they live in memory, and are read anew at each visit. */
import { useQuery } from '@tanstack/react-query';
import { firstDaysApi } from '../../../api/firstDaysApi';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { queryClient } from '../../../services/queryClient';
import { errorStatus } from '../../../types/common';

const PRIVATE = { staleTime: 0, meta: { persist: false } } as const;

export function useFirstDaysList() {
  const read = useQuery({ queryKey: ['coach', 'first-days'], queryFn: firstDaysApi.list, ...PRIVATE }, queryClient);
  const { refetch } = read;
  useRefreshOnOpen(() => void refetch());
  return read;
}

/** `gone`: the server says that the client is not this coach's any more, known at the first answer; then nothing of the page is shown. */
export function useClientFirstDays(clientId: string) {
  const read = useQuery({ queryKey: ['coach', 'first-days', clientId], queryFn: () => firstDaysApi.client(clientId), ...PRIVATE, gcTime: 0 }, queryClient);
  const { refetch } = read;
  useRefreshOnOpen(() => void refetch());
  return { ...read, gone: [403, 404].includes(errorStatus(read.failureReason ?? read.error) ?? 0) };
}
