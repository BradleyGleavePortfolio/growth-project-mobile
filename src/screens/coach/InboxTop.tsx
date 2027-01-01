import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { layout, lightTokens, typography } from '../../theme/tokens';
import { BroadcastsEntry } from './broadcasts/BroadcastsEntry';
import { CommunityEntry } from './CommunityEntry';
import { CommunityReportsEntry } from './CommunityReportsEntry';
import { Masthead } from './meals/mealUi';

/**
 * The green top of Clients (INBOX-LOOK) on both coach Messages screens: the title over the number of new messages, All and
 * Unread at its right where the list has them (`filters`), the three ways on, and the screen's own search field (children).
 * It stands still over the list, as it did.
 */
export function InboxTop({ unread, filters, children }: { unread: number; filters?: React.ReactNode; children: React.ReactNode }): React.ReactElement {
  return (
    <View style={s.top} testID="inbox-top">
      <Masthead
        title={(
          <View style={s.topTitle}>
            <View>
              <Text style={s.title} maxFontSizeMultiplier={1.6} accessibilityRole="header">Messages</Text>
              {unread > 0 ? <Text style={s.summary}>{unread} unread message{unread !== 1 ? 's' : ''}</Text> : null}
            </View>
            {filters}
          </View>
        )}
      >
        <View style={s.entries}>
          <CommunityEntry />
          <CommunityReportsEntry />
          <BroadcastsEntry slim />
        </View>
        {children}
      </Masthead>
    </View>
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: layout.gutter }, // Masthead reaches over the page's margins
  // All and Unread go under the title when the two do not fit on one line.
  topTitle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8 },
  title: { ...typography.display, fontSize: 40, lineHeight: 50, color: lightTokens.textOnAccent },
  summary: { ...typography.bodySmall, marginTop: -6, color: lightTokens.textOnMastheadMuted },
  entries: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
});
