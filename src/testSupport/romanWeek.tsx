/** Used by tests only: a week with Roman as ProgramEditorScreen puts it together: the strip, and every day that has answered, opened. */
import React, { useEffect } from 'react';
import { Text } from 'react-native';
import type { AiBuilderStatus } from '../api/aiBuilderApi';
import type { ProgramDay } from '../api/programsApi';
import RomanWeekStrip, { WeekDayDraft } from '../components/coach/ai-entry/RomanWeekStrip';
import { useWeekAi } from '../components/coach/ai-entry/useWeekAi';

interface Props { days: ProgramDay[]; status: AiBuilderStatus | null; onApplied?: (week: number) => void; clients?: number }
export function RomanWeek({ days, status, onApplied = () => undefined, clients = 0 }: Props) {
  const w = useWeekAi({ days, status, onApplied });
  // The coach's tap on "Ask Roman".
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => w.open(days[0].week_index), []);
  return (
    <>
      {w.week === null ? null : <RomanWeekStrip w={w} clients={clients} />}
      {w.results.map((r) => (r.proposal?.changes.length
        ? <WeekDayDraft key={r.day.plan_id} w={w} day={r} />
        : <Text key={r.day.plan_id} testID={`week-ai-day-${r.day.day_index}`}>{r.error ?? r.proposal?.summary}</Text>))}
    </>
  );
}
