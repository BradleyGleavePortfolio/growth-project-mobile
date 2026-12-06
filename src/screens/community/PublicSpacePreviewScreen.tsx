/**
 * PUBLIC-SPACE-JOIN-M: a coach's public space opened by its link (tgp://s/<token>, app.trygrowthproject.com/s/<token>),
 * Style 1 "Channel" (owner #203-E139: "public link - style 1"): his posts only, no member's name, photo or words.
 * - Signed out (the auth stack, SignedOutPublicSpacePreview): F01; Join opens p4 (PublicSpaceJoinSheet).
 * - Signed in (the Community stack): F05, Join posts once, then p5; a member's link opens the space (F12, the join
 *   answer's cohort_id: the preview carries none); a stranger back from sign-up joins once (route param join '1').
 * - F09 loading, F10 one page for every link that opens nothing, F11 a read that failed with Try again, F06 a Join
 *   that failed with Try again.
 * The token lives in the route params and an in-memory query only (meta persist false, gcTime 0); Join is a plain call,
 * never a mutation that the saved cache could keep while paused.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isDeadLink, PUBLIC_SPACE_TOKEN, publicSpacesApi } from '../../api/publicSpacesApi';
import type { CommunityCohortListResponse } from '../../api/communityApi';
import { communityKeys } from '../../hooks/useCommunity';
import { isLeft } from '../../components/community/space-chat/leaveMute';
import { clearPendingPushTap, dropPublicSpaceJoin } from '../../services/pushTapRouter';
import { colors, forestPop } from '../../theme/tokens';
import {
  PublicSpaceBar, PublicSpaceBox, PublicSpaceCoachCard, PublicSpaceHeader, PublicSpaceLoading, PublicSpaceNote, PublicSpacePostRow,
} from '../../components/community/public/PublicSpaceParts';

export interface PublicSpacePreviewParams {
  token: string;
  join?: string;
}

interface PreviewNavigation {
  navigate(name: string, params?: object): void;
  replace(name: string, params?: object): void;
  goBack(): void;
  canGoBack(): boolean;
  setParams(params: object): void;
  reset(state: { index: number; routes: { name: string }[] }): void;
  /** Signed out only: the preview removed drops this link's held Join (FIX-1072-1 F2). */
  addListener(type: 'beforeRemove', callback: () => void): () => void;
  /** Signed in with join '1' only: the Community tab's route, whose params carried the held Join. */
  getParent(): { setParams(params: object): void } | undefined;
}

interface Props {
  navigation: PreviewNavigation;
  route: { params: PublicSpacePreviewParams };
  signedOut?: boolean;
}

type JoinState =
  | { kind: 'idle' | 'failed' | 'dead' }
  | { kind: 'joining'; then: 'p5' | 'space' }
  | { kind: 'joined'; cohortId: string };

const NOTE_SIGNED_OUT = 'Joining is free. Members see first names only.';
const JOIN_FAILED = 'You didn’t join yet. Check your connection, then try again.';

export default function PublicSpacePreviewScreen({ navigation, route, signedOut = false }: Props): React.ReactElement {
  const token = route.params?.token ?? '';
  const valid = PUBLIC_SPACE_TOKEN.test(token);
  const preview = useQuery({
    queryKey: ['public-space', signedOut ? 'signed-out' : 'signed-in', token],
    queryFn: () => publicSpacesApi.getPreview(token),
    enabled: valid,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    meta: { persist: false },
  });
  const queryClient = useQueryClient();
  const refetchPreview = preview.refetch;
  const [join, setJoin] = useState<JoinState>({ kind: 'idle' });
  const busy = useRef(false);
  const auto = useRef(false);
  const fromTab = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  // F2: the stranger left the straight path through p4 (this preview removed): the held Join is dropped.
  useEffect(
    () => (signedOut ? navigation.addListener('beforeRemove', () => dropPublicSpaceJoin(token)) : undefined),
    [navigation, signedOut, token],
  );

  const openSpace = useCallback((cohortId: string) => navigation.replace('CommunitySpaceChat', { cohortId }), [navigation]);
  const runJoin = useCallback(async (then: 'p5' | 'space') => {
    if (busy.current) return;
    busy.current = true;
    auto.current = true;
    setJoin({ kind: 'joining', then });
    try {
      let cohortId: string;
      try {
        cohortId = (await publicSpacesApi.join(token)).cohort_id;
      } catch (err) {
        if (mounted.current) setJoin({ kind: isDeadLink(err) ? 'dead' : 'failed' });
        return;
      }
      if (fromTab.current) navigation.getParent()?.setParams({ screen: undefined, params: undefined, initial: undefined });
      // F1: the space list and this preview are read again before the space opens or p5 shows. A read that fails
      // keeps what was there (TanStack keeps data on a failed read), and never shows F06, F10 or F11.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: communityKeys.cohorts(), refetchType: 'all' }),
        mounted.current ? refetchPreview() : undefined,
      ]).catch(() => undefined);
      // F2: the tab's screen param is let go only once the list holds the space (the tab then shows it, not the lock).
      if (fromTab.current) {
        const listed = queryClient.getQueryData<CommunityCohortListResponse>(communityKeys.cohorts())?.cohorts ?? [];
        if (listed.some((c) => c.id === cohortId && !isLeft(c))) {
          navigation.getParent()?.setParams({ screen: undefined, params: undefined, initial: undefined });
        }
      }
      if (!mounted.current) return;
      if (then === 'space') openSpace(cohortId);
      else setJoin({ kind: 'joined', cohortId });
    } finally {
      busy.current = false;
    }
  }, [token, openSpace, queryClient, refetchPreview, navigation]);

  const data = preview.data;
  const member = !signedOut && data?.viewer?.is_member === true;
  // F12: a member's link opens the space; a stranger back from sign-up (join '1') joins once.
  useEffect(() => {
    if (signedOut || !data || auto.current) return;
    if (member) {
      auto.current = true;
      void runJoin('space');
    } else if (route.params?.join === '1') {
      auto.current = true;
      fromTab.current = true;
      navigation.setParams({ join: undefined });
      // F2: the tab's params lose join '1' as the Join starts, so no later navigator re-creation can run it again.
      navigation.getParent()?.setParams({ params: { token } });
      void runJoin('p5');
    }
  }, [signedOut, data, member, route.params?.join, runJoin, navigation, token]);

  const close = useCallback(() => {
    if (signedOut) clearPendingPushTap();
    if (navigation.canGoBack()) navigation.goBack();
    else if (signedOut) navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
    else navigation.navigate('CommunityTab');
  }, [navigation, signedOut]);

  // F1: once a Join answered or is running, a failed read (the re-read after it) never replaces the page.
  const readFailed = preview.isError && join.kind !== 'joining' && join.kind !== 'joined';
  const p5 = join.kind === 'joined' || (join.kind === 'joining' && join.then === 'p5');
  const dead = !valid || join.kind === 'dead' || (readFailed && isDeadLink(preview.error));
  if (dead) {
    return (
      <View style={styles.page}>
        <PublicSpaceHeader onClose={close} />
        <View style={styles.pad}>
          <PublicSpaceNote
            icon="link-outline"
            title={'This link doesn’t work'}
            body="The coach may have reset it, or the space has closed. Ask whoever shared it for a new link."
            testID="public-space-dead"
          />
        </View>
        <View style={styles.fill} />
        <View style={styles.closeBar}>
          <Text onPress={close} accessibilityRole="button" style={styles.closeButton} suppressHighlighting>Close</Text>
        </View>
      </View>
    );
  }
  if (readFailed) {
    return (
      <View style={styles.page}>
        <PublicSpaceHeader onClose={close} />
        <View style={styles.pad}>
          <PublicSpaceNote icon="cloud-offline-outline" title={'This space didn’t load.'} body="Check your connection, then try again." testID="public-space-failed">
            <PublicSpaceBarButton onPress={() => void preview.refetch()} />
          </PublicSpaceNote>
        </View>
      </View>
    );
  }
  if (!data || (member && join.kind !== 'failed' && !p5)) {
    return (
      <View style={styles.page}>
        <PublicSpaceHeader onClose={close} />
        <PublicSpaceLoading />
      </View>
    );
  }

  const joined = join.kind === 'joined' ? join : null;
  const firstName = data.viewer?.first_name;
  const note = signedOut || !firstName ? NOTE_SIGNED_OUT : `You’ll show as ${firstName}. Members see first names only.`;
  const onJoin = () => {
    if (signedOut) navigation.navigate('PublicSpaceJoin', { token, name: data.space.name });
    else void runJoin(member ? 'space' : 'p5');
  };
  return (
    <View style={styles.page}>
      <PublicSpaceHeader space={data.space} onClose={close} />
      <ScrollView contentContainerStyle={styles.scroll} testID="public-space-scroll">
        {joined ? (
          <Text style={styles.joined} accessibilityRole="text" accessibilityLiveRegion="polite">
            <Text style={styles.joinedLead}>You joined.</Text>
            {' '}
            <Text>Say hello or just follow along.</Text>
          </Text>
        ) : null}
        <PublicSpaceCoachCard data={data} />
        {data.posts.length > 0 ? (
          <>
            <Text style={styles.section}>{`From ${data.coach.first_name}`}</Text>
            {data.posts.map((post) => <PublicSpacePostRow key={post.id} post={post} coach={data.coach} locked={!joined} />)}
            {!joined ? (
              <PublicSpaceNote
                icon="lock-closed-outline"
                body={`These are ${data.coach.first_name}’s latest posts. Older posts and every reply show after you join.`}
              />
            ) : null}
          </>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{`${data.coach.first_name} hasn’t posted yet`}</Text>
            {!joined ? <Text style={styles.emptyBody}>Join now and the first post reaches you.</Text> : null}
          </View>
        )}
      </ScrollView>
      {joined ? (
        <PublicSpaceBox onPress={() => openSpace(joined.cohortId)} />
      ) : (
        <PublicSpaceBar
          label={join.kind === 'failed' ? 'Try again' : 'Join space'}
          onPress={onJoin}
          busy={join.kind === 'joining'}
          error={join.kind === 'failed' ? JOIN_FAILED : undefined}
          note={note}
          testID="public-space-join"
        />
      )}
    </View>
  );
}

function PublicSpaceBarButton({ onPress }: { onPress: () => void }): React.ReactElement {
  return (
    <Text onPress={onPress} accessibilityRole="button" style={styles.retry} suppressHighlighting testID="public-space-retry">
      Try again
    </Text>
  );
}

/** The auth stack's preview: a stranger reads, and Join opens p4. */
export function SignedOutPublicSpacePreview(props: Omit<Props, 'signedOut'>): React.ReactElement {
  return <PublicSpacePreviewScreen {...props} signedOut />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: forestPop.surface },
  pad: { padding: 16 },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  section: { color: forestPop.forest, fontFamily: 'Inter_600SemiBold', fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', marginTop: 13, marginBottom: 2 },
  joined: { color: colors.ink, fontFamily: 'Inter_400Regular', fontSize: 15, textAlign: 'center', marginBottom: 12 },
  joinedLead: { fontFamily: 'Inter_600SemiBold', color: forestPop.forest },
  empty: { paddingVertical: 24, gap: 6 },
  emptyTitle: { color: colors.ink, fontFamily: 'Inter_600SemiBold', fontSize: 17 },
  emptyBody: { color: forestPop.n700, fontFamily: 'Inter_400Regular', fontSize: 15 },
  retry: {
    marginTop: 8, minHeight: 48, borderRadius: 12, backgroundColor: forestPop.forest, color: forestPop.onDeep, fontFamily: 'Inter_600SemiBold',
    fontSize: 17, textAlign: 'center', textAlignVertical: 'center', lineHeight: 48, overflow: 'hidden',
  },
  closeBar: { paddingHorizontal: 16, paddingBottom: 32 },
  closeButton: {
    minHeight: 52, borderRadius: 12, borderWidth: 1.5, borderColor: forestPop.forest, color: forestPop.forest, fontFamily: 'Inter_600SemiBold',
    fontSize: 17, textAlign: 'center', lineHeight: 50, overflow: 'hidden',
  },
});
