/**
 * ContactView — iMessage-style "tap the contact" details surface.
 *
 * Routed from the DM screen header (client→coach or coach→client). Shows the
 * other party's avatar, display name, and role, plus per-contact controls.
 * (A local-only "Mute conversation" switch was removed: it saved nothing. Message
 * alerts are muted from Settings > Notifications.)
 *   - Block User — calls /users/{id}/block via messagesModerationApi.block
 *     and adds the contact to the local blocked-users store. On success we
 *     pop back to the previous screen; the messages list defends against any
 *     stale rendering via filterOutBlocked.
 */
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRoute, useNavigation, RouteProp, NavigationProp, ParamListBase } from '@react-navigation/native';
import MonogramBadge from '../../components/community/coach/MonogramBadge';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { useBlockedUsersStore, blockListOwner, ownsBlockList } from '../../store/blockedUsersStore';
import { queryClient } from '../../services/queryClient';
import {
  coachCommunityKeys,
  dropAuthorFromCoachInbox,
} from '../../hooks/useCoachCommunity';
import { messagesModerationApi } from '../../api/messagesApi';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { HapticService } from '../../ui/haptics/haptics.service';
import { YOUR_COACH } from '../../utils/userName';
import { track } from '../../lib/analytics';

export type ContactViewRouteParams = {
  ContactView: {
    contactId: string;
    displayName: string;
    role?: 'coach' | 'client' | 'student' | 'other';
    avatarUrl?: string | null;
  };
};

export default function ContactView(): React.ReactElement {
  const route = useRoute<RouteProp<ContactViewRouteParams, 'ContactView'>>();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { contactId, displayName, role = 'other' } = route.params;
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const blockStore = useBlockedUsersStore();
  const currentUser = useCurrentUser();
  const isBlocked = blockStore.isBlocked(contactId);
  const isSelf = !!currentUser?.id && currentUser.id === contactId;
  const [blocking, setBlocking] = useState(false);

  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) return;
    const s = useBlockedUsersStore.getState();
    if (!s.hydrated || s.userId !== uid) {
      void s.hydrate(uid);
    }
  }, [currentUser?.id]);

  const initials = useMemo(() => {
    return displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('');
  }, [displayName]);

  // The chat passes "Your Coach" for a coach with no name. Those words are not a name, so they have no first word.
  const who = displayName.toLowerCase() === YOUR_COACH ? YOUR_COACH : displayName.split(' ')[0];

  const handleBlock = useCallback(() => {
    Alert.alert(
      `Block ${displayName}?`,
      "They won't be able to message you, and you won't see their messages.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            setBlocking(true);
            const owner = blockListOwner(); // LS-914 B1
            try {
              await messagesModerationApi.block(contactId);
              // An answer after sign-out or an account switch belongs to the earlier account: write nothing here.
              if (!ownsBlockList(owner)) return;
              await blockStore.block({ id: contactId, displayName, role }, owner);
              // Owner rule: a blocked person's rows leave the coach inbox now.
              dropAuthorFromCoachInbox(queryClient, contactId);
              HapticService.heavyImpact();
              track('dm_user_blocked', { contact_id: contactId, role });
              if (navigation.isFocused()) navigation.goBack(); // Back was pressed already: no further than the chat
            } catch {
              HapticService.error();
              Alert.alert(
                'Could not block',
                "Something went wrong. Please try again in a moment.",
              );
            } finally {
              setBlocking(false);
            }
          },
        },
      ],
    );
  }, [contactId, displayName, role, navigation, blockStore]);

  const handleUnblock = useCallback(() => {
    Alert.alert(`Unblock ${displayName}?`, "They'll be able to message you again.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock',
        onPress: async () => {
          setBlocking(true);
          const owner = blockListOwner();
          try {
            await messagesModerationApi.unblock(contactId);
            if (!ownsBlockList(owner)) return;
            await blockStore.unblock(contactId, owner);
            // Their rows come back on the next inbox fetch.
            void queryClient.invalidateQueries({ queryKey: coachCommunityKeys.all });
            track('dm_user_unblocked', { contact_id: contactId, role });
          } catch {
            Alert.alert(
              'Could not unblock',
              "Something went wrong. Please try again.",
            );
          } finally {
            setBlocking(false);
          }
        },
      },
    ]);
  }, [contactId, displayName, role, blockStore]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Contact</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.identity}>
          <MonogramBadge personId={contactId} name={displayName} tile={styles.avatar}>
            <View style={styles.avatar} accessibilityLabel={`${displayName} avatar`}>
              <Text style={styles.avatarText}>{initials || '?'}</Text>
            </View>
          </MonogramBadge>
          <Text style={styles.name}>{displayName}</Text>
          <Text style={styles.role}>{formatRole(role)}</Text>
        </View>

        <View style={styles.section}>
          {isBlocked ? (
            <Pressable
              onPress={handleUnblock}
              disabled={blocking}
              style={({ pressed }) => [
                styles.dangerBtn,
                pressed && styles.dangerBtnPressed,
                blocking && styles.dangerBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Unblock user"
            >
              {blocking ? (
                <ActivityIndicator size="small" color={colors.error} />
              ) : (
                <>
                  <Ionicons name="person-add-outline" size={18} color={colors.error} />
                  <Text style={styles.dangerText}>Unblock {who}</Text>
                </>
              )}
            </Pressable>
          ) : (
            <Pressable
              onPress={handleBlock}
              disabled={blocking || isSelf}
              style={({ pressed }) => [
                styles.dangerBtn,
                pressed && !isSelf && styles.dangerBtnPressed,
                (blocking || isSelf) && styles.dangerBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Block user"
              accessibilityState={{ disabled: blocking || isSelf }}
            >
              {blocking ? (
                <ActivityIndicator size="small" color={colors.error} />
              ) : (
                <>
                  <Ionicons name="ban-outline" size={18} color={colors.error} />
                  <Text style={styles.dangerText}>Block {who}</Text>
                </>
              )}
            </Pressable>
          )}
          <Text style={styles.dangerHelp}>
            {isSelf
              ? 'You cannot block yourself.'
              : 'Blocking is reversible from Settings → Blocked Users.'}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function formatRole(role: 'coach' | 'client' | 'student' | 'other'): string {
  switch (role) {
    case 'coach':
      return 'Coach';
    case 'client':
    case 'student':
      return 'Client';
    default:
      return '';
  }
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 56,
      paddingBottom: 12,
      backgroundColor: colors.background,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: { fontSize: 16, fontWeight: '600', color: colors.textPrimary },
    content: { paddingBottom: 40 },
    identity: { alignItems: 'center', paddingVertical: 32, gap: 12 },
    avatar: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
    },
    avatarText: { fontSize: 32, fontWeight: '500', color: colors.textOnPrimary },
    name: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 26,
      color: colors.textPrimary,
    },
    role: { fontSize: 13, color: colors.textSecondary },

    section: {
      marginTop: 16,
      marginHorizontal: 16,
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 4,
    },

    dangerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 14,
    },
    dangerBtnPressed: { opacity: 0.7 },
    dangerBtnDisabled: { opacity: 0.5 },
    dangerText: { color: colors.error, fontSize: 15, fontWeight: '600' },
    dangerHelp: {
      fontSize: 12,
      color: colors.textMuted,
      textAlign: 'center',
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
  });
