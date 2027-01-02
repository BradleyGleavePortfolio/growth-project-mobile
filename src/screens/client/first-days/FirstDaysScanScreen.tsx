/**
 * THIRTY-DAYS: the numbers of a body scan, typed in from the sheet the client was given: the day, body fat and, when it is there,
 * lean mass. Only these are kept. The same page changes them and takes them out again.
 */
import React, { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type NavigationProp, type ParamListBase, type RouteProp } from '@react-navigation/native';
import { firstDaysApi, type FirstDays, type Scan, type ScanNumbers } from '../../../api/firstDaysApi';
import { FirstDaysTop, Quiet } from '../../../components/firstDays/FirstDaysParts';
import { scanNumber } from '../../../components/firstDays/firstDaysWords';
import { useFirstDays } from '../../../components/firstDays/useFirstDays';
import { useMyCoachName } from '../../../hooks/useCommunity';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography } from '../../../theme/tokens';
import { errorMessage } from '../../../types/common';
import { PrimaryButton, Screen, TextLink } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { PhonePicker } from '../../../ui/pickers/PhonePicker';
import { addDays, bucketDateLocal, formatDate, getTodayString } from '../../../utils/date';
import { YOUR_COACH, atStart, firstNameOrNull } from '../../../utils/userName';

export type FirstDaysScanParams = { FirstDaysScan: { which: Scan } };
/** What a sheet can say, as the server takes it (b:src/coach/first-days.dto.ts). */
const FAT = [2, 75] as const;
const LEAN = [40, 500] as const;
const noon = (day: string) => new Date(`${day}T12:00:00`);

/** "38,2" and "38.2": 38.2. Null: nothing typed; NaN: no number. */
const typed = (text: string) => (text.trim() ? Math.round(Number(text.trim().replace(',', '.')) * 100) / 100 : null);
const within = (n: number, [lo, hi]: readonly [number, number]) => n >= lo && n <= hi;

/** The days this scan may be of: the first from 30 days before day 1 to day 29, the next one from day 30, none after today. */
function daysFor(which: Scan, page: FirstDays) {
  const today = getTodayString();
  const until = addDays(page.to, -1);
  return which === 'first' ? { from: addDays(page.from, -page.of), to: today < until ? today : until } : { from: page.to, to: today };
}

export default function FirstDaysScanScreen() {
  const { which } = useRoute<RouteProp<FirstDaysScanParams, 'FirstDaysScan'>>().params;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data: page, coachId, keep } = useFirstDays();
  const coachName = useMyCoachName(coachId).name;
  const was = page?.scans?.[which] ?? null;
  return (
    <Screen edges={['bottom']} keyboardAware={false} scrollClearsKeyboard contentStyle={s.content} testID="first-days-scan-page">
      <FirstDaysTop title={which === 'first' ? 'Your first scan' : 'Your next scan'} line="Copy the numbers from the sheet you were given." onBack={() => navigation.goBack()} />
      {page?.scans ? <Form which={which} page={page} was={was} coachName={coachName} onKept={(next) => { keep(next); navigation.goBack(); }} /> : <View style={s.words}><Quiet>No scan is asked for in your plan now.</Quiet></View>}
    </Screen>
  );
}

function Form({ which, page, was, coachName, onKept }: { which: Scan; page: FirstDays; was: ScanNumbers | null; coachName: string | null; onKept: (next: FirstDays | null) => void }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const sc = useTheme().semanticColors;
  const ink = { color: sc.textPrimary };
  const range = daysFor(which, page);
  const [day, setDay] = useState(was?.day ?? range.to);
  const [fatText, setFat] = useState(was ? scanNumber(was.body_fat_pct) : '');
  const [leanText, setLean] = useState(was?.lean_mass_lb ? scanNumber(was.lean_mass_lb) : '');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const sending = useRef(false); // two taps in one moment are one
  const coach = atStart(firstNameOrNull(coachName) ?? YOUR_COACH);

  const send = async (what: 'save' | 'remove', ask: () => Promise<FirstDays | null>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(what);
    setAnswer(null);
    try {
      const next = await ask();
      void HapticService.success();
      onKept(next);
    } catch (error) {
      void HapticService.error();
      setAnswer(errorMessage(error, 'The numbers were not saved. Try again.'));
      setBusy(null);
    } finally {
      sending.current = false;
    }
  };
  const save = () => {
    const [fat, lean] = [typed(fatText), typed(leanText)];
    const wrong = fat === null || !within(fat, FAT) ? `Body fat is a number from ${FAT[0]} to ${FAT[1]}.` : lean !== null && !within(lean, LEAN) ? `Lean mass is a number from ${LEAN[0]} to ${LEAN[1]} pounds.` : null;
    if (wrong || fat === null) {
      void HapticService.warning();
      setAnswer(wrong);
      return;
    }
    void send('save', () => firstDaysApi.saveScan(which, { day, body_fat_pct: fat, lean_mass_lb: lean }));
  };
  const remove = () => Alert.alert('Take these numbers out?', 'You can type them in again.', [
    { text: 'Keep them', style: 'cancel' },
    { text: 'Take out', style: 'destructive', onPress: () => void send('remove', () => firstDaysApi.deleteScan(which)) },
  ]);

  const field = (label: string, unit: string, text: string, onText: (t: string) => void, testID: string) => (
    <View style={s.part}>
      <Text style={[typography.bodyMd, ink]}>{label}</Text>
      <View style={[s.box, { borderColor: sc.border, backgroundColor: sc.bgSurface }]}>
        <TextInput value={text} onChangeText={(t) => { onText(t); setAnswer(null); }} onFocus={() => setPicking(false)} keyboardType="decimal-pad" maxLength={6} maxFontSizeMultiplier={1.4}
          accessibilityLabel={`${label}, ${unit === '%' ? 'percent' : 'pounds'}`} testID={testID} style={[s.number, ink]} />
        <Text style={[typography.body, { color: colors.graphite }]} importantForAccessibility="no" accessibilityElementsHidden>{unit}</Text>
      </View>
    </View>
  );
  return (
    <View style={s.words}>
      <Text style={[typography.body, ink]}>A body scan shows how much of your weight is fat and how much is not.</Text>
      <View style={s.part}>
        <Text style={[typography.bodyMd, ink]}>Day of the scan</Text>
        <Pressable onPress={() => setPicking(!picking)} accessibilityRole="button" accessibilityLabel={`Day of the scan, ${formatDate(day)}`} accessibilityHint="Opens the calendar"
          accessibilityState={{ expanded: picking }} style={[s.box, { borderColor: sc.border, backgroundColor: sc.bgSurface }]} testID="scan-day">
          <Text style={[typography.body, s.grow, ink]}>{formatDate(day)}</Text>
          <Ionicons name={picking ? 'chevron-down' : 'chevron-forward'} size={20} color={sc.textMuted} />
        </Pressable>
        {picking ? <PhonePicker mode="day" value={noon(day)} minDay={noon(range.from)} maxDay={noon(range.to)} onPicked={(at) => setDay(bucketDateLocal(at))} onClose={() => setPicking(false)} testID="scan-day-picker" /> : null}
      </View>
      {field('Body fat', '%', fatText, setFat, 'scan-fat')}
      {field('Lean mass', 'lb', leanText, setLean, 'scan-lean')}
      <Text style={[typography.bodySmall, ink]}>Your weight without the fat. Some sheets say fat-free mass. Not on your sheet? Leave it empty.</Text>
      <Text style={[typography.bodySmall, ink]} testID="scan-kept">{`Only the day and these numbers are saved. The scan itself stays with you.${page.shares.weight ? ` ${coach} sees the numbers.` : ''} You can change them later.`}</Text>
      {answer ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[typography.body, { color: colors.error }]} testID="scan-answer">{answer}</Text> : null}
      <PrimaryButton label="Save" onPress={save} disabled={!fatText.trim() || busy !== null} loading={busy === 'save'} testID="scan-save" />
      {was ? <TextLink label="Take these numbers out" tone="accent" onPress={remove} loading={busy === 'remove'} disabled={busy !== null} testID="scan-remove" /> : (
        <View>
          <TextLink label="I have no scan yet" tone="accent" onPress={() => navigation.navigate('Messages')} testID="scan-none" />
          <Text style={[typography.bodySmall, s.center, ink]}>{`${coach} can tell you where, and what it costs.`}</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  words: { paddingTop: layout.gutter, gap: spacing.lg },
  part: { gap: spacing.sm },
  box: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.input, paddingHorizontal: spacing.lg },
  grow: { flex: 1 },
  number: { ...typography.h2, flex: 1, minWidth: 0, minHeight: 54, paddingVertical: 6, fontVariant: ['lining-nums'] },
  center: { textAlign: 'center' },
});
