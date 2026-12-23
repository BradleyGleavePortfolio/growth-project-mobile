/**
 * MilestoneCabinet — Wave 3: replaced gamified cabinet with date-annotation layout.
 *
 * Reads reached milestones from useMilestones() and renders them as:
 *   DD · MM · YY   note
 *
 * Unreached milestones are not shown (clean slate until they are reached).
 *
 * SETTINGS-C-M: the words and the list stand on Profile's white card (Style C); Profile is the only page that draws it.
 */
import React, { useEffect, useRef } from 'react';
import { Text } from 'react-native';
import { useMilestones, ApiMilestone } from '../../hooks/useApi';
import { colors, typography } from '../../theme/tokens';
import { track } from '../../lib/analytics';
import { StyleCGroup, StyleCSection } from '../../ui/layout/StyleCYouPage';
import MilestoneList, { formatMilestoneDate, MilestoneEntry } from '../MilestoneList';

interface MilestoneCabinetProps {
  isFoundingMember?: boolean;
}

export default function MilestoneCabinet({ isFoundingMember: _isFoundingMember }: MilestoneCabinetProps) {
  const milestonesQ = useMilestones();
  const milestones = milestonesQ.data ?? [];

  const prevReachedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const reached = milestones.filter((m: ApiMilestone) => !!m.reachedAt);
    const prev = prevReachedRef.current;
    for (const m of reached) {
      if (!prev.has(m.slug)) {
        if (prev.size > 0) {
          track('milestone_reached', { slug: m.slug, label: m.label });
        }
        prev.add(m.slug);
      }
    }
  }, [milestones]);

  const reached = milestones.filter((m: ApiMilestone) => !!m.reachedAt);

  const entries: MilestoneEntry[] = reached.map((m: ApiMilestone) => ({
    date: formatMilestoneDate(new Date(m.reachedAt!)),
    note: m.label,
  }));

  if (milestonesQ.isLoading) {
    return (
      <StyleCGroup>
        <Text style={{ ...typography.body, color: colors.graphite, padding: 16 }}>
          Loading…
        </Text>
      </StyleCGroup>
    );
  }

  if (entries.length === 0) {
    return (
      <StyleCGroup>
        <Text style={{ ...typography.body, color: colors.graphite, padding: 16 }}>
          Keep training — milestones will appear here.
        </Text>
      </StyleCGroup>
    );
  }

  return (
    <StyleCSection title="MILESTONES" heading={false}>
      <StyleCGroup style={{ paddingHorizontal: 16 }}><MilestoneList entries={entries} /></StyleCGroup>
    </StyleCSection>
  );
}
