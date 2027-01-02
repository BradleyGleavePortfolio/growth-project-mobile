/**
 * NEW-CLIENTS: the Home's card "New clients" (under Needs you) and its list, which opens over the Home as Plan ended does.
 * On top only who is stuck in the first seven days: the one reason, the marks and Message, which opens the client's chat
 * with the words already in its field; who has no program gets "Give program" (SeveralChoose, for that client alone)
 * instead. Nothing is sent or given from here: the coach reads, changes and sends. The others are one
 * quiet line, which opens to their days and marks, with no reason and no message. Look: Needs you (NeedsYouList.tsx).
 */
import React, { useState } from 'react';
import { Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, layout, radius, typography } from '../../../theme/tokens';
import { useScreenInsets } from '../../../ui';
import { QuietError } from '../../../ui/states/QuietStates';
import { FitText } from '../../../ui/text/FitText';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { FROM_HOME } from '../../../navigation/backToHome';
import { openInboxChat } from '../../../navigation/coachInbox';
import { initialsOf } from '../../../utils/coach/clientLookup';
import { rosterDisplayName } from '../../../utils/coach/clientRoster';
import {
  calmLine, dayLine, marksOf, messagedWord, quietLine, readyMessage, stuckHeadline, stuckLine, type FirstWeek, type NewClient, type NewClients,
} from '../../../utils/coach/newClients';
import { SEMI, styleA, useCardStyles } from './HomeParts';
import { useOverHome } from './useOverHome';

/** The reason as drawn: "day 3" stays on one line. */
const drawn = (w: FirstWeek) => stuckLine(w).replace(/ (\d)$/, '\u00a0$1');

/** Nobody new: no card at all. */
export function NewClientsCard({ data, onOpen, onLayout }: { data: NewClients; onOpen: () => void; onLayout?: ViewProps['onLayout'] }) {
  const cs = useCardStyles();
  const n = data.stuck.length;
  if (data.total === 0) return null;
  const lead = data.stuck[0];
  const name = lead ? rosterDisplayName(lead.client) : '';
  return (
    <Pressable
      style={({ pressed }) => [cs.card, s.card, pressed && s.pressed]} onPress={() => { void HapticService.softImpact(); onOpen(); }}
      onLayout={onLayout} accessibilityRole="button" testID="home-new"
      accessibilityLabel={lead ? `New clients, ${n} stuck. ${name}, ${stuckLine(lead.week)}${n > 1 ? `, and ${n - 1} more` : ''}` : `New clients. ${calmLine(data.total)}`}
    >
      <View style={s.box}>
        {lead ? <FitText style={s.boxText} room={52}>{String(n)}</FitText> : <Ionicons name="checkmark" size={30} color={forestPop.leaf} />}
      </View>
      <View style={s.grow}>
        <Text style={cs.title}>New clients</Text>
        {lead ? (
          <Text style={[cs.body, s.small]}>
            <Text style={s.bold}>{name}</Text>{` · ${drawn(lead.week)}`}{n > 1 ? <Text style={s.bold}>{`  +${n - 1} more`}</Text> : null}
          </Text>
        ) : <Text style={[cs.body, s.small]}>{calmLine(data.total)}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={20} color={cs.chevron.color} />
    </Pressable>
  );
}

/** Large letters or a narrow phone: a name beside its button, or four marks side by side, would break. */
function useRoom() {
  const { width, fontScale } = useWindowDimensions();
  return { under: width / fontScale < 330, twoByTwo: (width - 60) / fontScale < 326 };
}

/** The marks the server gave, side by side; two by two without the room. */
function Marks({ week }: { week: FirstWeek }) {
  const cs = useCardStyles();
  const { twoByTwo } = useRoom();
  const marks = marksOf(week);
  return (
    <View style={[s.marks, twoByTwo && s.marksLarge]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {marks.map((m, i) => (
        <View key={m.label} style={twoByTwo ? s.markLarge : s.mark}>
          {!twoByTwo && i > 0 ? <View style={[s.bar, { backgroundColor: m.done && marks[i - 1].done ? forestPop.deep : styleA.cardLine }]} /> : null}
          <View style={[s.dot, m.done ? s.dotDone : s.dotOpen]}>{m.done ? <Ionicons name="checkmark" size={14} color={forestPop.leaf} /> : null}</View>
          <Text style={[cs.muted, m.done && { color: cs.title.color }]}>{m.label}</Text>
        </View>
      ))}
    </View>
  );
}

const spoken = (r: NewClient, messaged: string | null) => {
  const of = (done: boolean) => marksOf(r.week).filter((m) => m.done === done).map((m) => m.label).join(', ');
  return [
    `${rosterDisplayName(r.client)}, ${stuckLine(r.week)}`, messaged, of(true) && `Done: ${of(true)}`, of(false) && `Not yet: ${of(false)}`,
  ].filter(Boolean).join('. ');
};

interface ListProps {
  data: NewClients;
  refreshing: boolean;
  /** The last read of the clients failed: the rows are the last that loaded. */
  failed: boolean;
  onReload: () => void;
  onClose: () => void;
  now: Date;
}

export function NewClientsList({ data, refreshing, failed, onReload, onClose, now }: ListProps) {
  const { colors, semanticColors: sc } = useTheme();
  const cs = useCardStyles();
  const { top, bottom } = useScreenInsets();
  const { under } = useRoom(); // the button stands under the name then
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { x, close } = useOverHome(onClose);
  const [tapped, setTapped] = useState(false);
  const n = data.stuck.length;
  const open = tapped || n === 0; // nobody stuck: one calm sentence, and the others stand there at once

  const openFile = (r: NewClient) => {
    void HapticService.softImpact();
    navigation.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: r.client.id, clientName: rosterDisplayName(r.client), ...FROM_HOME }, initial: false });
  };
  const act = ({ client, week }: NewClient) => {
    const name = rosterDisplayName(client);
    void HapticService.softImpact();
    if (week.stuck === 'plan') navigation.navigate('ClientsStack', { screen: 'SeveralChoose', params: { kind: 'program', ids: [client.id], ...FROM_HOME }, initial: false });
    else if (week.stuck) openInboxChat(navigation, client.id, name, readyMessage(client, week.stuck));
  };
  const stuckCard = (r: NewClient) => {
    const name = rosterDisplayName(r.client);
    const messaged = messagedWord(r.week, now);
    const give = r.week.stuck === 'plan';
    return (
      <View key={r.client.id} style={[cs.card, s.person]}>
        <View style={under ? s.headUnder : s.head}>
          <Pressable
            style={({ pressed }) => [s.who, !under && s.grow, pressed && s.pressed]} onPress={() => openFile(r)} accessibilityRole="button"
            accessibilityLabel={spoken(r, messaged)} testID={`new-row-${r.client.id}`}
          >
            <MonogramBadge personId={r.client.id} name={name} tile={s.avatar}><View style={s.avatar}><Text style={s.avatarText} maxFontSizeMultiplier={1.3}>{initialsOf(r.client)}</Text></View></MonogramBadge>
            <View style={s.grow}>
              <Text style={cs.title}>{name}</Text>
              <View style={s.line}><View style={s.point} /><Text style={[cs.body, s.small, s.shrink]}>{drawn(r.week)}</Text></View>
              {messaged ? (
                <View style={s.line}>
                  <Ionicons name="checkmark" size={14} color={colors.success} />
                  <Text style={[cs.muted, s.shrink, { color: colors.success }]}>{messaged}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
          <Pressable
            style={({ pressed }) => [s.act, { borderColor: cs.title.color }, pressed && s.pressed]} onPress={() => act(r)} accessibilityRole="button"
            accessibilityLabel={give ? `Give ${name} a program` : `Message ${name}`} accessibilityHint={give ? undefined : 'Opens your chat with the words already there'}
            testID={`new-${give ? 'give' : 'message'}-${r.client.id}`}
          >
            <Text style={[s.actText, { color: cs.title.color }]} maxFontSizeMultiplier={1.6}>{give ? 'Give program' : 'Message'}</Text>
          </Pressable>
        </View>
        <Marks week={r.week} />
      </View>
    );
  };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: sc.bgPrimary, transform: [{ translateX: x }] }]} accessibilityViewIsModal testID="new-list">
      <View style={[s.band, { height: top }]} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 + bottom }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onReload} tintColor={sc.accent} />} testID="new-scroll">
        <View style={s.mast}>
          <Pressable onPress={close} hitSlop={8} style={s.back} accessibilityRole="button" accessibilityLabel="Back" testID="new-back">
            <Ionicons name="chevron-back" size={26} color={styleA.onDeep} />
          </Pressable>
          <Text style={s.title} accessibilityRole="header">New clients</Text>
          {data.total > 0 ? <Text style={s.sub}>{n > 0 ? stuckHeadline(n, data.total) : calmLine(data.total)}</Text> : null}
        </View>
        <View style={s.page}>
          {failed ? <QuietError layout="inline" message="Clients did not refresh. Pull down to try again." onRetry={onReload} testID="new-error" /> : null}
          {data.stuck.map(stuckCard)}
          {data.total === 0 && !failed ? <Text style={[cs.body, s.nobody]}>Nobody is new right now.</Text> : null}
          {n > 0 && data.quiet.length > 0 ? (
            <Pressable
              style={({ pressed }) => [s.quiet, pressed && s.pressed]} onPress={() => { void HapticService.selection(); setTapped(!tapped); }}
              accessibilityRole="button" accessibilityState={{ expanded: open }} testID="new-quiet"
            >
              <Text style={[cs.body, s.shrink]}>{quietLine(data.quiet.length)}</Text>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={cs.chevron.color} />
            </Pressable>
          ) : null}
          {open && data.quiet.length > 0 ? (
            <View style={[cs.card, s.others]}>
              {data.quiet.map((r, i) => (
                <Pressable
                  key={r.client.id} style={({ pressed }) => [s.other, i > 0 && cs.rowLine, pressed && s.pressed]} onPress={() => openFile(r)}
                  accessibilityRole="button" accessibilityLabel={spoken(r, null)} testID={`new-row-${r.client.id}`}
                >
                  <View style={s.head}><Text style={[cs.title, s.grow]}>{rosterDisplayName(r.client)}</Text><Text style={cs.muted}>{dayLine(r.week)}</Text></View>
                  <Marks week={r.week} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const DOT = 22;

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  bold: { fontFamily: SEMI },
  small: { fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.7 },
  // The card: Needs you's own sizes (CoachHomeV11 `needs`, `needsBox`, `needsNum`).
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 },
  box: { width: 64, height: 64, borderRadius: radius.card, backgroundColor: forestPop.deep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  boxText: { fontFamily: SEMI, fontSize: 28, lineHeight: 34, color: forestPop.leaf },
  // The list's top: the Needs you list's (NeedsYouList `mast`, `title`, `sub`).
  band: { backgroundColor: forestPop.deep },
  mast: { backgroundColor: forestPop.deep, paddingTop: 4, paddingHorizontal: layout.gutter, paddingBottom: 20, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  back: { width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'CormorantGaramond_400Regular', fontSize: 32, lineHeight: 38, color: styleA.onDeep, marginTop: 4 },
  sub: { ...typography.bodySmall, color: forestPop.onDeepMuted, marginTop: 2 },
  page: { paddingHorizontal: layout.gutter, paddingTop: 16, gap: 12 },
  nobody: { textAlign: 'center', paddingVertical: 24 },
  person: { paddingVertical: 14, paddingHorizontal: 14, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headUnder: { gap: 12 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: forestPop.deep, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: SEMI, fontSize: 14, lineHeight: 18, color: forestPop.leaf },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  point: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#8A2A1F' }, // NeedsYouList DOT.quiet
  act: { minHeight: 48, minWidth: 84, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, borderWidth: 1.5 },
  actText: { ...typography.bodyMd, fontFamily: SEMI, fontSize: 15 },
  marks: { flexDirection: 'row', marginHorizontal: -8 }, // "First workout" keeps one line on a phone of 390
  marksLarge: { flexWrap: 'wrap', rowGap: 8, marginHorizontal: 0 },
  mark: { flex: 1, alignItems: 'center', gap: 5 },
  markLarge: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  bar: { position: 'absolute', top: DOT / 2 - 1, left: '-50%', right: '50%', marginHorizontal: DOT / 2, height: 1.5 }, // from the dot before to this one
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: forestPop.deep, borderColor: forestPop.deep },
  dotOpen: { backgroundColor: styleA.card, borderColor: styleA.checkLine },
  quiet: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  others: { paddingVertical: 0, paddingHorizontal: 14 },
  other: { paddingTop: 12, paddingBottom: 14, gap: 10 },
});
