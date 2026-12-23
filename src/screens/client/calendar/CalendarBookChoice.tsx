/**
 * What to book, when the page before did not say (BOOK-PICK-M): one button per session type the coach offers, name and
 * minutes, on the cards of C_book (planning/MOCKUP3/C4/style-c). A client with two coaches sees each coach's name over
 * that coach's sessions. With nothing to book it says so and leads on, never an empty picker.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { BookableCoach, SessionType } from '../../../api/schedulingApi';
import { spacing } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui';
import { atStart } from '../../../utils/userName';
import { CalendarPage, DayLine, MastNote, PageText, QuietEmpty, SideAction, TypeCard } from './calendarStyleC';
import { coachWords } from './calendarUi';
import { WEEK_COPY } from './calendarWeekCopy';

export const TYPE_GONE = 'This appointment type is no longer offered.';

export function CalendarBookChoice({ offered, coaches, gone, onPick, onMessage, onCalendar }: {
  offered: readonly SessionType[];
  coaches: readonly BookableCoach[];
  /** A type was asked for and it is no longer offered: say so, then let the client pick another. */
  gone: boolean;
  onPick: (type: SessionType) => void;
  onMessage: () => void;
  onCalendar: () => void;
}) {
  // The button's name is the type and its minutes; the coach's words are its hint, so a screen reader has them too.
  const card = (t: SessionType) => (
    <TypeCard key={t.id} title={`${t.name}, ${t.duration_minutes} minutes`} words={t.description} hint={t.description} onPress={() => onPick(t)} />
  );
  const choice = coaches.length > 1
    ? coaches.map((c) => ({ coach: c, types: offered.filter((t) => t.coach_id === c.coach_id) })).filter((g) => g.types.length > 0).map((g) => (
      <View key={g.coach.coach_id}><DayLine label={atStart(coachWords(g.coach.name))} />{g.types.map(card)}</View>
    ))
    : offered.map(card);
  // Said aloud: this page can take the place of the times the client was on.
  const goneNote = (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" testID="calendar-book-gone">
      <QuietEmpty icon="calendar-outline" text={TYPE_GONE} />
    </View>
  );
  const ways = (
    <>
      <PrimaryButton wrap label="Message your coach" icon="chatbox-outline" onPress={onMessage} testID="calendar-fallback-message" />
      <SideAction kind="link" label="See Calendar" onPress={onCalendar} testID="calendar-fallback-home" />
    </>
  );
  if (offered.length === 0) {
    return (
      <CalendarPage testID="calendar-book" title={WEEK_COPY['C4-S-09']}>
        {gone ? goneNote : <QuietEmpty icon="calendar-outline" text={WEEK_COPY['BOOK-PICK-2']} />}
        {ways}
      </CalendarPage>
    );
  }
  return (
    <CalendarPage testID="calendar-book" title={WEEK_COPY['C4-S-09']} under={gone ? null : <MastNote text={WEEK_COPY['BOOK-PICK-1']} />}>
      {gone ? <>{goneNote}<View style={styles.ask}><PageText>{WEEK_COPY['BOOK-PICK-1']}</PageText></View></> : null}
      {choice}
    </CalendarPage>
  );
}

const styles = StyleSheet.create({ ask: { marginBottom: spacing.md } });
