/**
 * BlockedUsersScreen — Settings entry for managing the local block list.
 *
 * Apple 1.2 / Series D+ requirement: users must be able to view and undo their
 * block actions. Renders the local zustand store; each row offers an Unblock
 * button that calls DELETE /users/:id/block + removes the row from the store.
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography } from '../../theme/tokens';
import { StyleCYouMasthead, styleCCard, useRowRoom } from '../../ui/layout/StyleCYouPage';
import { StyleCButton, StyleCEdgeCard, StyleCYouScreen, styleCWords as words } from '../../ui/layout/StyleCYouParts';
import {
  useBlockedUsersStore,
  BlockedUser,
  blockListOwner,
  ownsBlockList,
} from '../../store/blockedUsersStore';
import { messagesModerationApi } from '../../api/messagesApi';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';

// The error states offer a Retry button; there is no pull-to-refresh.
const LOAD_FAILED = 'The latest block list could not be loaded. Check your connection, then tap Retry.';
const LIST_STALE = 'This list may be out of date. Check your connection, then tap Retry.';

export default function BlockedUsersScreen(): React.ReactElement {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const sc = useTheme().semanticColors;
  const card = styleCCard(sc);
  const room = useRowRoom();
  const store = useBlockedUsersStore();
  const currentUser = useCurrentUser();
  const [working, setWorking] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string>('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const uid = currentUser?.id;
      if (!uid) return; // not known yet: nothing is said about the list
      setFetchError('');
      const s = useBlockedUsersStore.getState();
      if (!s.hydrated || s.userId !== uid) {
        await s.hydrate(uid);
      }
      // LS-914 B1: the list belongs to this account, or this load is over.
      if (cancelled || useBlockedUsersStore.getState().userId !== uid) return;
      const owner = blockListOwner();
      const before = new Set(useBlockedUsersStore.getState().blocked.map((b) => b.id));
      try {
        const res = await messagesModerationApi.listBlocked();
        if (cancelled || !ownsBlockList(owner)) return;
        // Who was unblocked since this read left (here or in a chat) is not put back by its older answer.
        const { isBlocked, addFromServer } = useBlockedUsersStore.getState();
        const rows = res.blocked.filter((r) => !before.has(r.blockedId) || isBlocked(r.blockedId));
        // Preserve the server-provided blockedAt instead of stamping new Date().
        await addFromServer(rows, { owner });
      } catch {
        if (!cancelled) {
          setFetchError(LOAD_FAILED);
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, refreshKey]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setRefreshKey((k) => k + 1);
  }, []);
  // The page stays under its tab: it reads again when it comes back to the front. People on the list stay on it
  // meanwhile; an empty list says nothing until the answer is there.
  useRefreshOnOpen(() => {
    if (useBlockedUsersStore.getState().blocked.length === 0) setLoading(true);
    setRefreshKey((k) => k + 1);
  });

  const handleUnblock = useCallback(
    (user: BlockedUser) => {
      Alert.alert(`Unblock ${user.displayName}?`, "They'll be able to message you again.", [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unblock',
          onPress: async () => {
            setWorking(user.id);
            const owner = blockListOwner();
            try {
              await messagesModerationApi.unblock(user.id);
              await store.unblock(user.id, owner);
            } catch {
              Alert.alert('Could not unblock', 'Check your connection, then tap Unblock again.');
            } finally {
              setWorking(null);
            }
          },
        },
      ]);
    },
    [store],
  );

  const retry = <StyleCButton look="outline" label="Retry" tap={false} onPress={handleRetry} accessibilityLabel="Retry loading block list" />;
  const failed = !!fetchError && store.blocked.length === 0;

  return (
    <StyleCYouScreen navigation={navigation} backLabel="Go back" scroll={false}>
      <FlatList
        data={loading ? [] : store.blocked}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.head}>
            <StyleCYouMasthead title="Blocked users" line="People you have blocked in messages are listed here." />
            {fetchError && !failed && !loading ? (
              <StyleCEdgeCard edge="gold" style={styles.aside} accessibilityLiveRegion="polite">
                <Text style={words.body}>{LIST_STALE}</Text>
                {retry}
              </StyleCEdgeCard>
            ) : null}
          </View>
        }
        ListEmptyComponent={loading ? (
          <ActivityIndicator size="small" color={sc.accent} style={styles.wait} />
        ) : failed ? (
          <StyleCEdgeCard edge="gold" style={styles.aside}>
            <Text style={words.title}>Couldn't load your block list</Text>
            <Text style={words.body}>{fetchError}</Text>
            {retry}
          </StyleCEdgeCard>
        ) : (
          <View style={[card, styles.aside, styles.empty]}>
            <Text style={words.title}>No blocked users</Text>
            <Text style={words.body}>
              When you block someone from a conversation, they'll appear here.
            </Text>
          </View>
        )}
        renderItem={({ item, index }) => {
          const when = new Date(item.blockedAt).toLocaleDateString();
          const under = room.under(`${item.displayName} ${when}`, UNBLOCK, 0.6, true);
          return (
          <View style={[styles.row, { backgroundColor: card.backgroundColor, borderColor: card.borderColor },
            index === 0 && styles.first, index === store.blocked.length - 1 && styles.last, under && styles.wrap]}>
            <View style={[styles.avatar, { backgroundColor: sc.surface.forestBand }]}>
              <Text maxFontSizeMultiplier={1} style={[styles.avatarText, { color: sc.textOnAccent }]}>
                {item.displayName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((s) => s[0]?.toUpperCase() ?? '')
                  .join('') || '?'}
              </Text>
            </View>
            <View style={[styles.who, under && styles.whoOver]}>
              <Text style={words.strong}>{item.displayName}</Text>
              <Text maxFontSizeMultiplier={2} style={[words.small, styles.when]}>
                Blocked {when}
              </Text>
            </View>
            <Pressable
              onPress={() => handleUnblock(item)}
              disabled={working === item.id}
              style={({ pressed }) => [styles.unblock, { borderColor: sc.accent }, under && styles.unblockUnder, (pressed || working === item.id) && styles.dim]}
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${item.displayName}`}
            >
              {working === item.id ? (
                <ActivityIndicator size="small" color={sc.accent} />
              ) : (
                <Text maxFontSizeMultiplier={1.6} style={[styles.unblockText, { color: sc.accentText }]}>Unblock</Text>
              )}
            </Pressable>
          </View>
          );
        }}
      />
    </StyleCYouScreen>
  );
}

/** The word on the button and, in letters, the air beside it: what the row's sum counts for it. A long name, or a date with
 *  no room beside it, sends it under the name. */
const UNBLOCK = 'Unblock....';

const styles = StyleSheet.create({
  list: { flexGrow: 1, paddingBottom: 48 },
  head: { gap: 16, marginBottom: 16 },
  aside: { marginHorizontal: layout.gutter },
  wait: { marginTop: 24 },
  empty: { padding: 16, gap: 8 },
  // One white card over all rows: the first brings its top corners, the last its bottom ones.
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, marginHorizontal: layout.gutter,
    borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  first: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  avatar: { width: 40, height: 40, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...typography.h3 },
  who: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  wrap: { flexWrap: 'wrap' },
  // Not to shrink is what turns the row: a phone's engine starts the one part of a row that grows and shrinks from 0.
  whoOver: { flexShrink: 0, flexBasis: '60%' },
  unblockUnder: { marginLeft: 52 }, // under the name: past the 40 pt circle and its gap
  when: { fontVariant: ['tabular-nums'] },
  unblock: { minHeight: 44, minWidth: 88, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: radius.button, borderWidth: 1 },
  dim: { opacity: 0.6 },
  unblockText: { ...typography.bodyMd, lineHeight: 22 },
});
