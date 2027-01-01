import { StyleSheet } from 'react-native';
import { coachInboxB, layout, radius, spacing, typography } from '../../theme/tokens';

/** INBOX-LOOK: the light buttons on the green top of Client messages (Community, Reports), as Invite on Clients. */
export const inboxPill = StyleSheet.create({
  button: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.chip, paddingHorizontal: 10, backgroundColor: coachInboxB.onDeep },
  words: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: coachInboxB.deep },
});
