/**
 * COACH-BOOK-M: a coach books a session with a client, on one page with one press (the owner's sheet 42, drawings 3 and 5).
 *
 * Everything but the client is suggested, and a tap on a row changes it, one row at a time. Before the press the server says
 * what stands at that time. One choice has one id: the same press sent again, after a lost answer too, books nothing twice.
 * Once it is booked the page says so, and the filled form is gone.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, Text, View, type ScrollView, type TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { schedulingErrorCode, type BookedSessions } from '../../../api/schedulingApi';
import { bookingOutcomeUncertain, calendarErrorMessage, COACH_INTENT_CODE_MESSAGES } from '../../../calendar/schedulingErrors';
import { useCoachAppointmentTypes, useOpenSlots } from '../../../hooks/useCalendar';
import { bookingUnavailable, useBookingDates, useBookSessions } from '../../../hooks/useCoachBooking';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useAssignableClients } from '../../../hooks/usePrograms';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useSearchOnTop } from '../../../ui/layout/keepInView';
import { Screen } from '../../../ui/layout/Screen';
import { loadFailureMessage, QuietError, QuietLoading } from '../../../ui/states/QuietStates';
import { SecondTapCover } from '../../client/calendar/calendarStyleC';
import { Facts, WhiteCard } from '../calendar/RequestCard';
import { Masthead } from '../meals/mealUi';
import { BookRow, ClientList, InSight, KindList, minutes, withDot } from './BookRows';
import { buttonWords, DROPPED, firstKind, firstOpen, justTaken, listFrom, offered, wayIn, whatStands, whoIs, whole } from './bookSession';
import { TimeChoice } from './TimeChoice';
import { clientWords, clockWords, longWords, sameMoment } from './timeChoice';

export interface BookNavigation {
  goBack(): void;
  navigate(page: 'CoachAppointmentTypes', params?: { coachId?: string }): void;
  addListener(event: 'focus' | 'blur', heard: () => void): () => void;
}
interface Props { route: { params?: { clientId?: string; startAt?: string } }; navigation: BookNavigation }
interface Done { answer: BookedSessions; who: string; kind: string; kindId: string }
type Row = 'client' | 'kind' | 'time';

export default function CoachBookScreen({ route, navigation }: Props): React.ReactElement {
  const [form, setForm] = useState<{ n: number; clientId?: string; startAt?: string; kindId?: string }>({ n: 0, ...route.params });
  const [done, setDone] = useState<Done | null>(null);
  if (!done) return <BookForm key={form.n} {...form} navigation={navigation} onBooked={setDone} />;
  return <Booked {...done} onDone={() => navigation.goBack()} onAnother={() => { setForm({ n: form.n + 1, kindId: done.kindId }); setDone(null); }} />;
}

/** Android reads a live region by itself; an iPhone is told, once for each thing that is said. */
function useSaid(words: string | null, about: unknown) {
  useEffect(() => { if (words && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(words); }, [words, about]);
}

interface FormProps { clientId?: string; startAt?: string; kindId?: string; navigation: BookNavigation; onBooked: (done: Done) => void }
function BookForm({ clientId, startAt, kindId, navigation, onBooked }: FormProps) {
  const { semanticColors: sc } = useTheme();
  const coachId = useCurrentUser()?.id;
  const [opened] = useState(() => { const now = new Date(); const way = wayIn(startAt, now); return { way, from: listFrom(way, now) }; });
  const [picked, pick] = useState<{ client?: string; kind?: string; time?: string | null }>({ client: clientId, kind: kindId, time: opened.way.start });
  const [taken, setTaken] = useState<string>();
  const [said, say] = useState<{ words: string; n: number } | null>(null);

  // Who and what.
  const roster = useAssignableClients();
  const types = useCoachAppointmentTypes(coachId);
  const clients = roster.data ?? [];
  const kinds = offered(types.data);
  const client = picked.client ? clients.find((c) => c.id === picked.client) : clients.length === 1 ? clients[0] : undefined;
  const kind = (picked.kind && types.data?.find((k) => k.id === picked.kind)) || firstKind(types.data);
  const who = whoIs(client);

  // When: the first open time of each kind is kept as it was suggested, so that it does not change under a coming press.
  const [firsts, keep] = useState<Record<string, string | null>>({});
  const asks = !!coachId && !!kind && !picked.time && firsts[kind.id] === undefined;
  const list = useOpenSlots(asks ? coachId : undefined, kind, opened.way.from.toISOString());
  if (asks && !list.isFetching && !list.isPending) keep({ ...firsts, [kind.id]: list.isError ? null : firstOpen(list.data?.slots ?? [], Date.now()) });
  const start = picked.time ?? (kind ? firsts[kind.id] : null) ?? null;
  const stands = start && !sameMoment(start, taken) ? start : null;

  const look = useBookingDates(client && kind && stands ? { client_id: client.id, session_type_id: kind.id, start_at: stands, count: 1 } : null);
  const book = useBookSessions();
  const busy = book.isPending;

  // One row at a time: the one that was tapped, else the first without a value. `n` counts the taps.
  const [at, setAt] = useState<{ row: Row | null | 'next'; n: number }>({ row: 'next', n: 0 });
  const noKinds = !kinds.length && !types.isFetching && !types.isPending;
  const kindsLoad = !kind && !noKinds && !kinds.length;
  const waits: Record<Row, boolean> = {
    client: !client && !!picked.client && roster.isFetching && !roster.data,
    kind: kindsLoad,
    time: !stands && (asks || kindsLoad),
  };
  const lacks = ([['client', client], ['kind', kind], ['time', stands]] as const).find(([row, value]) => !value && !waits[row])?.[0] ?? null;
  const open = at.row === 'next' ? lacks : at.row;
  // A time that looks chosen is chosen, in the open row too. Only a moment on the wheels that waits for Done must not be passed over.
  const [wheels, setWheels] = useState(false);
  const turning = open === 'time' && wheels;
  const toggle = (row: Row) => { Keyboard.dismiss(); setAt({ row: open === row ? null : row, n: at.n + 1 }); };

  const sending = useRef(false);
  const sent = useRef({ of: '', id: '' }); // the id of the press: one for as long as client, kind and time are the same
  const choose = (to: Partial<typeof picked>) => {
    if (sending.current) return; // what is on its way is what the page shows
    Keyboard.dismiss();
    const now: typeof picked = { client: client?.id, kind: kind?.id, time: stands };
    if ((Object.keys(to) as (keyof typeof picked)[]).some((part) => to[part] !== now[part])) say(null);
    if (to.time && sameMoment(to.time, taken)) setTaken(undefined); // once more: it may be free by now
    pick({ ...picked, ...to });
    setAt({ row: 'next', n: at.n + 1 });
  };

  // Back from the page of the appointment types, or from another tab, what was not there is looked for again.
  const reread = useRef(() => {});
  reread.current = () => { if (!clients.length) void roster.refetch({ cancelRefetch: false }); if (coachId) void types.refetch({ cancelRefetch: false }); };
  useEffect(() => {
    let away = false;
    const offs = [navigation.addListener('blur', () => { away = true; }), navigation.addListener('focus', () => { if (away) reread.current(); away = false; })];
    return () => offs.forEach((off) => off());
  }, [navigation]);

  const answer = whatStands(look.dates ?? []);
  const code = schedulingErrorCode(look.error);
  const refusal = !look.failed ? null : bookingUnavailable(look.error) ? 'Booking is not available yet.' : code && COACH_INTENT_CODE_MESSAGES.book?.[code];
  const unchecked = look.failed && !refusal;
  const line = look.failed ? refusal : stands && client ? answer.line : null;
  useSaid(look.fresh || refusal ? line ?? null : null, stands);
  useSaid(said?.words ?? null, said?.n);

  const ready = !!client && !!kind && !!stands && !turning && look.fresh && answer.starts.length > 0;
  const words = buttonWords(!!client, turning ? null : stands);
  const looking = !!client && !!kind && !!stands && !turning && !look.dates && !look.failed; // the first look: nothing is said yet, so the button turns
  const tells = ready || busy; // nobody is told by a button that takes no press
  const press = async () => {
    if (!ready || !client || !kind || !stands || sending.current) return;
    sending.current = true;
    say(null);
    const of = [client.id, kind.id, stands].join(' ');
    if (sent.current.of !== of) sent.current = { of, id: randomUUID() };
    try {
      const booked = await book.mutateAsync({ id: sent.current.id, client_id: client.id, session_type_id: kind.id, starts: answer.starts });
      void HapticService.success();
      onBooked({ answer: booked, who, kind: kind.name, kindId: kind.id });
    } catch (err) {
      void HapticService.error();
      const gone = schedulingErrorCode(err) === 'SLOT_TAKEN';
      if (gone) { sent.current = { of: '', id: '' }; setTaken(stands); pick({ ...picked, time: stands }); setAt({ row: 'time', n: at.n + 1 }); }
      say({ words: gone ? justTaken(stands) : bookingOutcomeUncertain(err) ? DROPPED : calendarErrorMessage(err, 'book the session', 'coach', 'book'), n: Date.now() });
    } finally { sending.current = false; }
  };

  const page = useRef<ScrollView>(null);
  const search = useSearchOnTop<TextInput>(page);
  const [high, setHigh] = useState(0); // the button keeps its height while its words make place for the wheel
  const small = (text: string, style?: object) => <Text style={[typography.bodySmall, { color: sc.textPrimary }, style]}>{text}</Text>;
  const row = (name: Row) => ({ open: open === name, disabled: busy, bring: at.n > 0, onPress: () => toggle(name), testID: `book-${name}` });
  return (
    <Screen edges={['bottom']} contentStyle={styles.content} keyboardAware={false} scrollClearsKeyboard scrollRef={page} scrollArea={search.list} testID="coach-book" footer={<>
      {said ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[typography.body, { color: sc.textPrimary }]} testID="book-said">{said.words}</Text> : null}
      {client ? <View style={!tells && styles.kept} accessibilityElementsHidden={!tells} importantForAccessibility={tells ? 'auto' : 'no-hide-descendants'}>{small(`${who} will be told.`, styles.centred)}</View> : null}
      <View onLayout={(e) => { if (!busy) setHigh(e.nativeEvent.layout.height); }}>
        <PrimaryButton label={whole(words)} accessibilityLabel={words} wrap haptic={false} disabled={!ready && !busy && !looking} loading={busy || looking} style={busy && { minHeight: high }}
          onPress={() => { void HapticService.mediumImpact(); void press(); }} testID="book-press" />
      </View>
    </>}>
      <Masthead title="Book a session" onBack={() => navigation.goBack()} />
      <View>
        <WhiteCard style={styles.card} testID="book-card">
          <BookRow word="Client" first {...row('client')} value={client?.name ?? (waits.client ? 'Loading' : open === 'client' ? '' : 'Pick a client')} quiet={!client}>
            {clients.length ? <ClientList clients={clients} chosen={client?.id} disabled={busy} onChoose={(c) => choose({ client: c })} search={search} />
              : roster.isError && !roster.isFetching ? <QuietError layout="inline" message={loadFailureMessage(roster.error, 'Your clients')} onRetry={() => void roster.refetch()} testID="book-clients-error" />
                : roster.isFetching || roster.isPending ? <QuietLoading label="Loading your clients" testID="book-clients-loading" /> : small('No clients yet.')}
          </BookRow>
          <BookRow word="Session" {...row('kind')} open={open === 'kind' && !!kinds.length} onPress={kinds.length ? () => toggle('kind') : undefined} value={kind?.name ?? (waits.kind ? 'Loading' : '')} quiet={!kind} small={kind && minutes(kind)}
            under={!kind && noKinds ? (types.isError
              ? <QuietError layout="inline" message={loadFailureMessage(types.error, 'Your appointment types')} onRetry={() => void types.refetch()} testID="book-kinds-error" />
              : <View>{small('No appointment types yet.')}<TextLink label="Add one" tone="accent" underline={false} align="start" labelStyle={styles.semibold} style={styles.flush} onPress={() => navigation.navigate('CoachAppointmentTypes', { coachId })} testID="book-add-kind" /></View>) : null}>
            {kinds.length ? <KindList kinds={kinds} chosen={kind?.id} disabled={busy} onChoose={(k) => choose({ kind: k })} /> : null}
          </BookRow>
          <BookRow word="Time" {...row('time')} onPress={kind && (() => toggle('time'))}
            value={start ? withDot(longWords(start).slice(0, -clockWords(start).length - 2), clockWords(start)) : waits.time ? 'Loading' : open === 'time' ? '' : 'Pick a time'} quiet={!start}
            small={start && open !== 'time' ? clientWords(start, look.zoneOf(client?.id), who === 'Your client' ? undefined : who) : null}
            under={unchecked || line ? <InSight said={!open && (look.fresh || look.failed)}>
              {unchecked ? <QuietError layout="inline" message="The time could not be checked." onRetry={look.again} retrying={look.trying} testID="book-look-error" />
                : <View style={!look.fresh && !look.failed && styles.pale} accessibilityLiveRegion="polite" testID="book-line">{small(line ?? '')}</View>}
            </InSight> : null}>
            {kind && coachId ? <TimeChoice coachId={coachId} kind={kind.archived_at ? { ...kind, id: '' } : kind} value={start} onChange={(time) => choose({ time })} from={opened.from} taken={taken}
              clientZone={look.zoneOf(client?.id)} clientName={who === 'Your client' ? undefined : who} onWheels={setWheels} /> : null}
          </BookRow>
        </WhiteCard>
        {at.n ? <SecondTapCover key={at.n} /> : null}
      </View>
    </Screen>
  );
}

/** The same page, once it is booked. Back does what Done does. */
function Booked({ answer, who, kind, onDone, onAnother }: Done & { onDone: () => void; onAnother: () => void }) {
  const { semanticColors: sc } = useTheme();
  const when = longWords(answer.session.start_at);
  const told = `${who} was told.`;
  useEffect(() => { AccessibilityInfo.announceForAccessibility(`Booked. ${when}. ${told}`); }, [when, told]);
  return (
    <Screen edges={['bottom']} contentStyle={styles.content} testID="coach-booked" footer={(
      <View style={styles.foot}>
        <TextLink label="Book another" tone="accent" underline={false} labelStyle={styles.semibold} onPress={onAnother} testID="book-another" />
        <PrimaryButton label="Done" onPress={onDone} testID="book-done" />
        <SecondTapCover />
      </View>
    )}>
      <Masthead title="Booked" onBack={onDone} />
      <WhiteCard testID="booked-card">
        <View style={styles.booked}>
          <Ionicons name="checkmark-circle" size={24} color={sc.data.moss} />
          <View style={styles.fill}>
            <Text accessibilityRole="header" style={[typography.h2, styles.figures, { color: sc.textPrimary }]}>{whole(when)}</Text>
            <Facts line={withDot(who, kind)} letter={9} beside={BESIDE_TICK} style={[typography.body, { color: sc.textPrimary }]} />
          </View>
        </View>
        <View style={[styles.rule, { borderTopColor: sc.border }]} />
        <View>
          <Text style={[typography.bodySmall, styles.semibold, { color: sc.textPrimary }]}>{told}</Text>
          {answer.session.meeting_link_status === 'pending' ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>No call link yet. Add it in the week.</Text> : null}
        </View>
      </WhiteCard>
    </Screen>
  );
}

const BESIDE_TICK = 2 * (spacing.lg + StyleSheet.hairlineWidth) + 24 + spacing.md;
const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xl },
  card: { padding: 0, gap: 0 },
  centred: { textAlign: 'center' },
  semibold: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  flush: { paddingHorizontal: 0 },
  pale: { opacity: 0.5 },
  kept: { opacity: 0 }, // its room stays
  foot: { gap: layout.footerItemGap },
  booked: { flexDirection: 'row', gap: spacing.md },
  fill: { flex: 1, gap: 2 },
  figures: { fontVariant: ['lining-nums'] },
  rule: { borderTopWidth: StyleSheet.hairlineWidth },
});
