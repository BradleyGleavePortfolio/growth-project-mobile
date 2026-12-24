/**
 * The 30 days a health page asks the server for: from 30 days before this hour to the END of this hour, for the server
 * gives the readings that began before the end. The same for the whole hour, so its pages share one saved answer.
 * A page that stays open moves on when it comes back into view, when the app comes to the front, and on a pull to refresh
 * (`renew`, false while the hour is the same). Only a new hour is a new question. Until its answer is there, and when none
 * comes, the page keeps the answers it has, each with the time it was read.
 */
import { useContext, useState } from 'react';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { useComeBack } from './useComeBack';
import { WEARABLE_SAMPLES_ROOT_KEY } from './useWearableSamples';

export type DaysSpan = { readonly from: string; readonly to: string };
const HOUR_MS = 60 * 60 * 1000;

function last30Days(): DaysSpan {
  const hour = new Date(Date.now()).setMinutes(0, 0, 0);
  return { from: new Date(hour - 30 * 24 * HOUR_MS).toISOString(), to: new Date(hour + HOUR_MS).toISOString() };
}

/** What the open pages show stands for the new span too, as old answers: each is asked for again when its page draws. */
function keepAnswers(client: QueryClient, was: DaysSpan, now: DaysSpan) {
  for (const { queryKey: [root, kind, read], state } of client.getQueryCache().findAll({ queryKey: [...WEARABLE_SAMPLES_ROOT_KEY, was], type: 'active' })) {
    const queryKey = [root, kind, { ...(read as object), ...now }];
    if (state.data === undefined || client.getQueryData(queryKey) !== undefined) continue;
    client.setQueryData(queryKey, state.data, { updatedAt: state.dataUpdatedAt });
    void client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
  }
}

export function useLast30Days(navigation: object | undefined): { span: DaysSpan; renew: () => boolean } {
  const client = useContext(QueryClientContext);
  const [span, setSpan] = useState(last30Days);
  const renew = () => {
    const now = last30Days();
    if (now.to === span.to) return false;
    if (client) keepAnswers(client, span, now);
    setSpan(now);
    return true;
  };
  useComeBack(navigation, renew, { foreground: true });
  return { span, renew };
}
