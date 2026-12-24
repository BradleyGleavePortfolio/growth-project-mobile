/**
 * The 30 days a health page asks the server for: from 30 days before this hour to the END of this hour. The server gives
 * the readings that began before the end, so a weigh-in of five minutes ago is in the answer. The span is the same for the
 * whole hour, so the pages of one hour share one saved answer.
 *
 * A page that stays open works the span out again when it comes back into view, when the app comes to the front, and on a
 * pull to refresh (`renew`, false while the hour is the same). Only a new hour is a new question. Until its answer is
 * there, and when none comes, the page keeps the answers it has, each with the time it was read.
 */
import { useContext, useState } from 'react';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { useComeBack } from './useComeBack';
import { WEARABLE_SAMPLES_ROOT_KEY } from './useWearableSamples';

const HOUR_MS = 60 * 60 * 1000;

export interface DaysSpan {
  readonly from: string;
  readonly to: string;
}

export function last30Days(): DaysSpan {
  const hour = new Date().setMinutes(0, 0, 0);
  return { from: new Date(hour - 30 * 24 * HOUR_MS).toISOString(), to: new Date(hour + HOUR_MS).toISOString() };
}

/** The answers on the pages now stand for the new span too, as old ones: each is asked for again when its page draws. */
function keepAnswers(client: QueryClient, was: DaysSpan, now: DaysSpan) {
  for (const { queryKey: [root, kind, read], state } of client.getQueryCache().findAll({ queryKey: [...WEARABLE_SAMPLES_ROOT_KEY, was], type: 'active' })) {
    const queryKey = [root, kind, { ...(read as object), ...now }];
    if (state.data === undefined || client.getQueryData(queryKey) !== undefined) continue;
    client.setQueryData(queryKey, state.data, { updatedAt: state.dataUpdatedAt });
    void client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
  }
}

/** `navigation`: the page's own, or none for a part that is drawn without one (useComeBack). */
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
