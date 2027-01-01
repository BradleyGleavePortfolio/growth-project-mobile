/**
 * CALL-PAGE: one page before the weekly call: the coach's own private notes, what was agreed last time, macros, movements, weight and
 * the last check-in, each number with its period. Nothing of it is kept on the phone but the notes the server does not have yet
 * (notes.ts), and once the server has said that the client is not this coach's any more, nothing of it is shown.
 */
import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { callPageApi, type CallNote, type CallPage } from '../../../api/callPageApi';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { errorStatus } from '../../../types/common';
import { PrimaryButton, Screen, TextLink } from '../../../ui';
import { usePullToRefresh } from '../../../ui/layout/StyleCPage';
import { QuietError } from '../../../ui/states/QuietStates';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import { WhiteCard, cardStyles } from '../calendar/RequestCard';
import { clockOn } from '../calendar/calendarWeek';
import { CheckInSent } from '../client-detail/CheckInSent';
import { checkInDraftFields } from '../client-detail/useClientDetailData';
import { Loading, Masthead, Notice, mealStyles } from '../meals/mealUi';
import CallNotePage from './CallNotePage';
import { checkInDay, dayWords, macrosTold, movementsTold, periodWords, sessionWords, weightTold, type Told } from './callWords';
import { callPageKey, notesNow, readWithNotes, useNoteChanges, waits, withChanges } from './notes';

export type CallPageParamList = { CallPage: { clientId: string; clientName: string } };
type Params = CallPageParamList['CallPage'];

export default function CallPageScreen() {
  const { params } = useRoute<RouteProp<CallPageParamList, 'CallPage'>>();
  return <Page key={params.clientId} {...params} />;
}

/** Read anew at each visit, in memory only, and gone with the page. */
const PRIVATE = { staleTime: 0, gcTime: 0, meta: { persist: false } } as const;
const NONE: CallPage['notes'] = { latest: [], agreed: null, total: 0 };

function Page({ clientId, clientName }: Params) {
  const navigation = useNavigation();
  const { semanticColors: sc } = useTheme();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<CallNote | 'new' | null>(null);
  const read = useQuery({ queryKey: callPageKey(clientId), queryFn: () => readWithNotes(() => callPageApi.read(clientId)), ...PRIVATE });
  const every = useInfiniteQuery({
    queryKey: [...callPageKey(clientId), 'notes'], enabled: all, ...PRIVATE, initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => readWithNotes(() => callPageApi.notes(clientId, pageParam)),
    getNextPageParam: (last) => (last.more ? last.notes[last.notes.length - 1]?.id : undefined),
  });
  const { refetch } = read;
  const { pulling, onRefresh } = usePullToRefresh(refetch);
  useRefreshOnOpen(() => void refetch());

  // Known at the first answer, not only when the phone has asked three times.
  const gone = [403, 404].includes(errorStatus(read.failureReason ?? read.error) ?? 0);
  const page = gone ? undefined : read.data;
  const changes = useNoteChanges(clientId, page?.began);
  const everyChange = useNoteChanges(clientId, every.data?.pages[0].began);
  const now = new Date();
  const name = nameOrNull(page?.client.name) ?? nameOrNull(clientName);
  const who = firstNameOrNull(name) ?? 'Your client';
  const notes = notesNow(page?.notes ?? NONE, changes);
  const rows = all && every.data ? withChanges(every.data.pages.flatMap((p) => p.notes), everyChange) : notes.latest;

  const noteRow = (note: CallNote, i: number, list?: unknown) => {
    const under = [dayWords(new Date(note.written_at), now), list && note.agreed && 'agreed', waits(changes, note.id) && 'on this phone, not sent yet'].filter(Boolean).join(', ');
    return (
      <Pressable key={note.id} accessibilityRole="button" accessibilityLabel={`${note.body}. ${under}`} accessibilityHint="Opens the note" onPress={() => setOpen(note)}
        style={({ pressed }) => [s.note, i > 0 && [s.line, { borderTopColor: sc.border }], pressed && mealStyles.pressed]} testID={`call-note-${note.id}`}>
        <Text numberOfLines={6} style={[typography.body, { color: sc.textPrimary }]}>{note.body}</Text>
        <Text style={[typography.bodySmall, cardStyles.grey]}>{under}</Text>
      </Pressable>
    );
  };
  const ownNotes = (
    <Part title="Your notes" beside="Only you see these" testID="call-notes">
      {rows.length ? <View>{rows.map(noteRow)}</View> : <Quiet>{notes.total ? 'None but what was agreed.' : 'No notes yet.'}</Quiet>}
      {!all && notes.total > rows.length + (notes.agreed ? 1 : 0) ? <TextLink label={`All ${notes.total} notes`} tone="accent" underline={false} align="start" style={s.more} onPress={() => setAll(true)} testID="call-all-notes" /> : null}
      {all && every.isError ? <QuietError layout="inline" message="The other notes did not load." onRetry={() => void every.refetch()} /> : null}
      {all && every.hasNextPage ? <TextLink label="Older notes" tone="accent" underline={false} align="start" style={s.more} loading={every.isFetchingNextPage} onPress={() => void every.fetchNextPage()} /> : null}
    </Part>
  );
  const top = (
    <>
      <Text style={[s.eyebrow, { color: sc.data.leaf }]}>Before the call</Text>
      <MonogramBadge personId={clientId} name={name ?? ''} tile={s.face}>{null}</MonogramBadge>
      <Text accessibilityRole="header" numberOfLines={2} style={[mealStyles.title, { color: sc.textOnAccent }]}>{name ?? 'Your client'}</Text>
      {page ? <Text style={[typography.body, { color: sc.textOnAccent }]} testID="call-when">{sessionWords(page.next_session, now)}</Text> : null}
    </>
  );

  return (
    <>
      <Screen edges={['bottom']} contentStyle={s.content} testID="call-page" refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.textMuted} />}
        footer={gone ? undefined : <PrimaryButton label="Add a note" onPress={() => setOpen('new')} testID="call-add-note" />}>
        <Masthead title={top} onBack={() => navigation.goBack()} />
        {gone ? <WhiteCard testID="call-gone"><Quiet>{`This page is not open to you for ${name ?? 'this client'} now.`}</Quiet></WhiteCard> : null}
        {page && read.isError ? <Notice icon="cloud-offline-outline">{`Not refreshed. This is from ${clockOn(new Date(read.dataUpdatedAt), now)}.`}</Notice> : null}
        {!gone && !page && read.isError ? (
          <WhiteCard testID="call-failed"><QuietError layout="inline" message="This page did not load. Check the connection and try again." onRetry={() => void refetch()} retrying={read.isFetching} /></WhiteCard>
        ) : null}
        {!gone && (page || notes.total > 0) ? ownNotes : null}
        {page ? (
          <>
            <Part title="Agreed last time" testID="call-agreed">
              {notes.agreed ? noteRow(notes.agreed, 0) : <Quiet>Nothing yet. Mark a note as agreed on the call and it stands here.</Quiet>}
            </Part>
            <Numbers title={`Macros, ${periodWords(page.period)}`} told={macrosTold(page, who)} testID="call-macros" />
            <Numbers title={`Movements, ${periodWords(page.period)}`} told={movementsTold(page, who)} testID="call-movements" />
            <Numbers title="Weight" told={weightTold(page, who, now)} testID="call-weight" />
            <Part title="Last check-in" beside={page.check_in ? checkInDay(page.check_in, now) : undefined} testID="call-check-in">
              {page.check_in ? <CheckInSent sent={checkInDraftFields(page.check_in)} style={[typography.body, { color: sc.textPrimary }]} />
                : <Quiet>{page.shares.check_ins ? 'No check-in yet.' : `${who} does not share check-ins.`}</Quiet>}
            </Part>
          </>
        ) : !gone && !read.isError ? <Loading label="Loading the page before the call" /> : null}
      </Screen>
      {open ? <CallNotePage clientId={clientId} who={firstNameOrNull(name) ?? 'your client'} note={open === 'new' ? undefined : open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const Quiet = ({ children }: { children: string }) => <Text style={[typography.body, cardStyles.grey]}>{children}</Text>;

function Part({ title, beside, testID, children }: { title: string; beside?: string; testID: string; children: React.ReactNode }) {
  return (
    <WhiteCard style={s.part} testID={testID}>
      <View style={s.head}>
        <Text accessibilityRole="header" style={[s.eyebrow, cardStyles.grey]}>{title}</Text>
        {beside ? <Text style={[typography.bodySmall, cardStyles.grey]}>{beside}</Text> : null}
      </View>
      {children}
    </WhiteCard>
  );
}

/** The words tell it; the bar only draws it. */
function Bar({ part }: { part: number }) {
  const { semanticColors: sc } = useTheme();
  return <View style={[s.bar, { backgroundColor: sc.data.trackLight }]}><View style={[s.full, { backgroundColor: sc.data.moss, width: `${part * 100}%` }]} /></View>;
}

function Numbers({ title, told, testID }: { title: string; told: Told; testID: string }) {
  const ink = { color: useTheme().semanticColors.textPrimary };
  const under = told.under?.length ? <Text style={[typography.bodySmall, cardStyles.grey]}>{told.under.join(told.rows ? '. ' : ' ')}</Text> : null;
  return (
    <Part title={title} testID={testID}>
      {told.says ? <Quiet>{told.says}</Quiet> : null}
      {told.rows ? under : null}
      {told.rows?.map(({ label, words, percent, part }) => (
        <View key={label} accessible accessibilityLabel={[label, words, percent].filter(Boolean).join(', ')} style={s.number}>
          <View style={s.words}>
            <Text style={[typography.body, s.label, ink]}>{label}</Text>
            <Text style={[typography.bodySmall, s.is, percent ? cardStyles.grey : ink]}>{words}</Text>
            {percent ? <Text style={[typography.body, cardStyles.semibold, ink]}>{percent}</Text> : null}
          </View>
          {part === null ? null : <Bar part={part} />}
        </View>
      ))}
      {told.big ? (
        <View accessible accessibilityLabel={[told.big, told.percent].filter(Boolean).join(', ')} style={s.number}>
          <View style={s.words}>
            <Text style={[typography.h2, s.big, ink]}>{told.big}</Text>
            {told.percent ? <Text style={[typography.body, cardStyles.semibold, ink]}>{told.percent}</Text> : null}
          </View>
          {told.part === undefined ? null : <Bar part={told.part} />}
        </View>
      ) : null}
      {told.rows ? null : under}
    </Part>
  );
}

const s = StyleSheet.create({
  content: { gap: 14, paddingBottom: spacing.xl },
  face: { width: 48, height: 48, borderRadius: radius.chip, marginVertical: 6 }, // the client's picture, when there is one
  part: { gap: spacing.sm },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md },
  eyebrow: { ...typography.eyebrow, letterSpacing: 1, lineHeight: 16, fontFamily: voiceFaces.semibold, fontWeight: '600' },
  note: { gap: 2, paddingVertical: spacing.sm },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  more: { marginLeft: -4 }, // its words stand under the others
  number: { gap: 6 },
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  label: { minWidth: 84 },
  is: { flexGrow: 1 },
  big: { flexGrow: 1, fontSize: 26, lineHeight: 32, fontVariant: ['lining-nums'] },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  full: { height: 6, borderRadius: 3 },
});
