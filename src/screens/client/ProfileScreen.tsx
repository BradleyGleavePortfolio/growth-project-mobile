/**
 * ProfileScreen — Wave 3: luxury redesign.
 *
 * - Identity badge kept (founding-member context lives here, not home).
 * - MilestoneCabinet now renders as MilestoneList (date · note rows).
 * - Closing CTA replaced by date list per brief.
 * - Radius literals cleaned to tokens.
 *
 * SETTINGS-C-M (owner #ALM-E182, MOCKUP3/C9/style-c C_profile): the green Style C of the You page. The person stands
 * on the masthead; the tiles, saved answers, targets and milestones are white cards on the page colour.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  useWindowDimensions,
} from 'react-native';
import HapticPressable from '../../components/HapticPressable';
import { SignOutButton } from '../../components/SignOutButton';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { onUserCacheChange, patchUserCache, readUserCacheSync } from '../../lib/userCache';
import { prepareSignOutConfirm, signOut } from '../../services/authActions';
import api, { profileApi } from '../../services/api';
import { macrosApi, type MacroTarget } from '../../api/macrosApi';
import { logger } from '../../utils/logger';

import { MoreStackParamList } from '../../navigation/ClientNavigator';
import { useFoundingNumber } from '../../hooks/useIdentity';
import { resolveIdentityTitle } from '../../lib/identityTitle';
import { OwnMark, OwnPictureSwitch, OwnPictureWords } from '../../components/profile/OwnPicture';
import MilestoneCabinet from '../../components/community/MilestoneCabinet';
import { track } from '../../lib/analytics';
import { useEffect } from 'react';
import { colors as palette, layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { Screen } from '../../ui';
import { StyleCMastText } from '../../ui/layout/StyleCPage';
import {
  StyleCGroup, StyleCSection, StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCCard, styleCRow, styleCYouContent, useRowRoom,
} from '../../ui/layout/StyleCYouPage';
import { useTheme } from '../../theme/ThemeProvider';
import { getProfileCompletion, resolveProfileFields } from '../../lib/profileCompletion';
import { buildProfileRows, buildTargetRows, type ProfileValues } from './profileDisplay';
import { useOneWeightAtHome } from './progress/weightReads';
import { useComeBack } from '../../hooks/useComeBack';
import { nameOrNull } from '../../utils/userName';
type Nav = NativeStackNavigationProp<MoreStackParamList>;
interface SavedValues {
  userId: string;
  profile?: ProfileValues;
  /** What saves on this phone have written since the read of `profile` began. */
  wrote?: ProfileValues;
  targets?: MacroTarget | null;
  targetStatus?: 'loading' | 'loaded' | 'error';
}

export default function ProfileScreen() {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const currentUser = useCurrentUser();
  const navigation = useNavigation<Nav>();
  // Saved values from the server, read on every focus (also after Edit).
  // Until they arrive, or if the read fails, the copy on this phone stands in.
  const [saved, setSaved] = useState<SavedValues>();
  // PROFILE-REOPEN-M: a save puts what it wrote, and that alone, over the row read last, which may be from before it.
  // The rest of the copy can be older than that row: after a save whose answer was lost it lacks an allergy the row has.
  const read = useRef<{ userId?: string; wrote: ProfileValues }>({ wrote: {} }); // the newest read, and what was written since
  useEffect(() => {
    const stop = onUserCacheChange((user, wrote) => {
      if (!wrote || user?.id !== read.current.userId) return;
      read.current.wrote = { ...read.current.wrote, ...wrote };
      setSaved((prev) => prev && { ...prev, wrote: { ...prev.wrote, ...wrote } });
    });
    return () => { stop(); read.current = { wrote: {} }; }; // a closed page no longer hears of saves: its read fills nothing
  }, []);
  useFocusEffect(useCallback(() => {
    const userId = currentUser?.id;
    if (!userId) return;
    let alive = true;
    const own = read.current = { userId, wrote: {} as ProfileValues };
    const keep = (patch: Partial<Omit<SavedValues, 'userId'>>) => {
      if (alive) setSaved((prev) => ({ ...(prev?.userId === userId ? prev : {}), userId, ...patch }));
    };
    keep({ targetStatus: 'loading' });
    profileApi.get()
      .then((res: { data?: ProfileValues | null }) => {
        if (!res.data || typeof res.data !== 'object') return;
        keep({ profile: res.data, wrote: read.current.wrote });
        // PROFILE-DATE-M: the copy can lack an allergy this row has (a save whose answer was lost, a sign-up whose last read
        // failed). It learns it here, or Edit profile would go on from the old "None". An empty list says "None" only of a
        // client who was asked (resolveProfileFields), so an allergy whose take-off had no answer goes on Edit profile too.
        // A row that is older than a food save, or than the page's next read, never goes over it.
        const list = resolveProfileFields(res.data).diet_restrictions;
        if (own === read.current && Array.isArray(list) && !('diet_restrictions' in own.wrote) && readUserCacheSync()?.id === userId) {
          patchUserCache({ profile: { dietary_restrictions: list, diet_restrictions: list } }).catch(() => logger.warn('ProfileScreen', 'Food answers not kept on this phone'));
        }
      })
      .catch(() => logger.warn('ProfileScreen', 'Saved profile did not load'));
    macrosApi.currentForSelf()
      .then((res) => keep({ targets: res.data ?? null, targetStatus: 'loaded' }))
      .catch(() => {
        keep({ targetStatus: 'error' });
        logger.warn('ProfileScreen', 'Daily targets did not load');
      });
    return () => { alive = false; };
  }, [currentUser?.id]));
  const [sharing, setSharing] = useState<{ coachId: string; name: string; workouts: boolean; meals: boolean; ownerAccess: boolean } | null>(null);
  useFocusEffect(useCallback(() => {
    setSharing(null);
    const coachId = currentUser?.coach_id;
    if (!coachId) return;
    let alive = true;
    Promise.all([
      api.get<{ id: string; name: string }>('/v1/clients/me/coach'),
      api.get<{ coach_id: string; owner_access?: unknown; consents: Array<{ scope: string; granted: boolean }> }>(`/consent/me?coach_id=${encodeURIComponent(coachId)}`),
    ]).then(([coach, consent]) => {
      if (!alive || coach.data.id !== coachId || consent.data.coach_id !== coachId) return;
      const ownerAccess = typeof consent.data.owner_access === 'boolean' ? consent.data.owner_access : null;
      const workouts = ownerAccess === true || consent.data.consents.some((c) => c.scope === 'fitness.workouts' && c.granted === true);
      const meals = ownerAccess === true || consent.data.consents.some((c) => c.scope === 'fitness.food_macros' && c.granted === true);
      setSharing(ownerAccess === null && (!workouts || !meals) ? null : {
        // CLIENT-NAME-M: a coach saved under an email address has no name (userName.ts): "your coach".
        coachId, name: nameOrNull(coach.data.name) || 'your coach', workouts, meals, ownerAccess: ownerAccess === true,
      });
    }).catch(() => { if (alive) setSharing(null); logger.warn('ProfileScreen', 'Sharing status did not load'); });
    return () => { alive = false; };
  }, [currentUser?.id, currentUser?.coach_id]));
  const privacyCopy = !currentUser?.coach_id || sharing?.coachId !== currentUser.coach_id ? null
    : sharing.ownerAccess ? `Workouts and meals are visible to you and ${sharing.name}.`
    : sharing.workouts === sharing.meals
      ? `Workouts and meals are ${sharing.workouts ? 'shared' : 'not shared'} with ${sharing.name}.`
      : `Workouts are ${sharing.workouts ? 'shared' : 'not shared'} with ${sharing.name}. Meals are ${sharing.meals ? 'shared' : 'not shared'} with ${sharing.name}.`;

  const foundingQ = useFoundingNumber();
  const foundingData = foundingQ.data ?? null;

  useEffect(() => {
    track('profile_viewed');
  }, []);

  const identityTitle = resolveIdentityTitle({
    isFoundingMember: foundingData?.isFoundingMember ?? false,
    consecutiveDays: 0,
    totalWorkouts: 0,
    weeksSinceJoin: 0,
  });

  const handleSignOut = async () => {
    // SESSION-KEEP-130: one try to send what is waiting on this phone first;
    // the confirm names anything still unsent (sign-out removes it).
    const message = await prepareSignOutConfirm(currentUser?.id);
    if (message === null) return; // a confirm is already on its way
    Alert.alert('Sign out', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  const mine = saved && saved.userId === currentUser?.id ? saved : undefined;
  const shownProfile: ProfileValues | undefined = mine?.profile ? { ...mine.profile, ...mine.wrote } : currentUser?.profile;
  const completion = getProfileCompletion({ profile: shownProfile });
  // The number Home and Progress show. Until it is read, or if that fails, the profile's own stands in, as for every row.
  const weighed = useOneWeightAtHome(currentUser?.id, undefined);
  useComeBack(navigation, () => void weighed.again(false));
  const profileItems = buildProfileRows(currentUser, shownProfile, weighed.line?.at(-1)?.weight);
  const targetItems = buildTargetRows(mine ? mine.targets : undefined, shownProfile);
  const targetStatusCopy = targetItems.length > 0 ? null
    : mine?.targetStatus === 'loaded' ? 'No daily targets yet.'
    : mine?.targetStatus === 'error' ? 'Daily targets did not load. Reopen Profile to try again.'
    : 'Loading daily targets.';

  // CLIENT-NAME-M: a saved name that is the account's address, or its part before the at sign, is no name (userName.ts).
  const name = nameOrNull(currentUser?.name, currentUser?.email);
  const initial = name?.charAt(0).toUpperCase() || '';

  // Beside its label an answer has 55% of the card. One word too wide for that (an email, a long word in large text) would
  // break by letters, so that row has the answer under the label; from 150 percent text every row does.
  const room = useRowRoom();
  const under = (label: string, value: string) => room.under(label, value, 0.55);
  const rowWords = (label: string, value: string, missing: boolean) => {
    const below = under(label, value);
    return (
      <>
        <View style={below ? styles.labelOver : styles.labelBeside}><Text style={styles.rowLabel}>{label}</Text></View>
        <Text style={[styles.rowValue, missing ? styles.rowValueMissing : null, below ? styles.valueUnder : styles.valueBeside]}>{room.address(value, 8.5)}</Text>
      </>
    );
  };
  // Half a row holds the widest tile word (Shortcuts, 73 pt) until about 175 percent text; then a tile takes the row.
  const { width, fontScale } = useWindowDimensions();
  const cell = 0.48 * (width - 2 * layout.gutter) - 34 >= 74 * fontScale ? styles.actionCell : styles.actionCellWide;

  return (
    <Screen edges={['top']} testID="profile-screen" contentStyle={styleCYouContent}
      header={<StyleCYouBar onBack={navigation.goBack ? () => navigation.goBack() : undefined} />}>
      {/* The person is the h1, the page name the small line over it. */}
      <StyleCYouMasthead
        title={name || 'No name set'}
        eyebrow="Profile"
        mark={(
          <OwnMark id={currentUser?.id} name={name ?? ''} tile={styles.avatar}>
            {initial ? (
              <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text maxFontSizeMultiplier={1.4} style={styles.avatarText}>{initial}</Text>
              </View>
            ) : null}
          </OwnMark>
        )}
      >
        {currentUser?.email ? (
          <View accessible accessibilityLabel={currentUser.email}><StyleCMastText kind="muted">{room.address(currentUser.email, 7.5)}</StyleCMastText></View>
        ) : null}
        <OwnPictureWords who="client" />
        {/* Current client-coach sharing state */}
        {privacyCopy ? <StyleCMastText style={styles.privacyLine}>{privacyCopy}</StyleCMastText> : null}
      </StyleCYouMasthead>
      <StyleCYouBody>
      <OwnPictureSwitch />
      {/* Quick Actions — 2×2 grid */}
      <View style={styles.actionsGrid}>
        <HapticPressable
          intent="light"
          containerStyle={cell}
          style={styles.actionBtn}
          onPress={() => navigation.navigate('Settings')}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          accessibilityHint="Opens app settings"
        >
          <Ionicons name="settings-outline" size={24} color={sc.accentText} />
          <Text style={styles.actionText}>Settings</Text>
        </HapticPressable>
        <HapticPressable
          intent="light"
          containerStyle={cell}
          style={styles.actionBtn}
          onPress={() => navigation.navigate('Report')}
          accessibilityRole="button"
          accessibilityLabel="My report"
          accessibilityHint="Opens your progress report"
        >
          <Ionicons name="document-text-outline" size={24} color={sc.accentText} />
          <Text style={styles.actionText}>My report</Text>
        </HapticPressable>
        <HapticPressable
          intent="light"
          containerStyle={cell}
          style={styles.actionBtn}
          onPress={() => navigation.navigate('Widgets')}
          accessibilityRole="button"
          accessibilityLabel="Shortcuts"
          accessibilityHint="Opens quick actions"
        >
          <Ionicons name="apps-outline" size={24} color={sc.accentText} />
          <Text style={styles.actionText}>Shortcuts</Text>
        </HapticPressable>
      </View>

      <StyleCSection title="Personal info" trailing={(
        <HapticPressable
          intent="light"
          style={styles.editLink}
          onPress={() => {
            track('profile_edit_opened', { source: 'profile_section_header' });
            navigation.navigate('EditProfile');
          }}
          accessibilityRole="button"
          accessibilityLabel="Edit personal info"
        >
          <Text style={styles.editLinkText}>Edit</Text>
        </HapticPressable>
      )}>
        {!completion.isComplete ? (
          <Text style={[styles.small, styles.completion]}>
            {completion.percentComplete}% complete · {completion.missing.length} field
            {completion.missing.length === 1 ? '' : 's'} to add
          </Text>
        ) : null}
        <StyleCGroup>
          {profileItems.map((item) => (
            <HapticPressable
              key={item.label}
              intent="light"
              style={[styleCRow.row, under(item.label, item.value) ? styles.rowUnder : null]}
              onPress={() => {
                track('profile_edit_opened', { source: 'profile_row', field: item.label });
                navigation.navigate('EditProfile');
              }}
              accessibilityRole="button"
              accessibilityLabel={`${item.label}: ${item.value}. Tap to edit.`}
            >
              {rowWords(item.label, item.value, item.missing)}
            </HapticPressable>
          ))}
        </StyleCGroup>
      </StyleCSection>

      <StyleCSection title="Daily targets">
        <StyleCGroup>
          {targetStatusCopy ? <Text style={[styles.small, styles.status]}>{targetStatusCopy}</Text> : null}
          {targetItems.map((item) => (
            <View key={item.label} style={[styleCRow.row, under(item.label, item.value) ? styles.rowUnder : null]}>
              {rowWords(item.label, item.value, false)}
            </View>
          ))}
        </StyleCGroup>
      </StyleCSection>

      <MilestoneCabinet isFoundingMember={foundingData?.isFoundingMember ?? false} />

      <SignOutButton onPress={() => { void handleSignOut(); }} />
      </StyleCYouBody>
    </Screen>
  );
}

// Theme colours only. Small words on the page and on white are the palette's graphite (#ALM-E182's reading rule).
const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radius.chip,
    backgroundColor: sc.surface.forestBand,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  avatarText: {
    ...typography.h1,
    color: sc.textOnAccent,
  },
  privacyLine: {
    marginTop: 6,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 12,
  },
  // NAME-LEFTOVERS-M: the grid lays out HapticPressable's outer view, so the width sits there; on the button inside it
  // 48% was taken of the tile's own words, and a phone cut them.
  actionCell: {
    width: '48%',
  },
  actionCellWide: {
    width: '100%',
  },
  actionBtn: {
    ...styleCCard(sc),
    minHeight: 88,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: 16,
  },
  actionText: {
    ...typography.bodyMd,
    lineHeight: 22,
    color: sc.textPrimary,
  },
  editLink: {
    minHeight: layout.touchMin,
    minWidth: layout.touchMin,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 4,
  },
  editLinkText: {
    ...typography.bodyMd,
    lineHeight: 22,
    color: sc.accentText,
  },
  small: {
    ...typography.bodySmall,
    lineHeight: 20,
    color: palette.graphite,
  },
  completion: {
    marginLeft: 4,
  },
  status: {
    padding: 16,
  },
  rowUnder: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
  },
  rowLabel: {
    ...typography.body,
    lineHeight: 22,
    flex: 1,
    color: palette.graphite,
  },
  rowValue: {
    ...typography.bodyMd,
    lineHeight: 22,
    flexShrink: 1,
    color: sc.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowValueMissing: {
    ...typography.body,
    lineHeight: 22,
    color: palette.graphite,
  },
  labelBeside: {
    flex: 1,
    flexDirection: 'row',
  },
  labelOver: {
    alignSelf: 'stretch',
    flexDirection: 'row',
  },
  valueUnder: {
    alignSelf: 'stretch',
  },
  valueBeside: {
    maxWidth: '55%',
    textAlign: 'right',
  },
});
