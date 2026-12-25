/**
 * COPY-WEEK-M: "Copy week 3", one light sheet over the program's page (planning/MOCKUP3/K3/style-c, C_copy, and sheet 43,
 * panel 6): the other weeks as tiles, the empty ones after this week picked already, and one button. The page shows what
 * came of it, with Undo.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../../theme/ThemeProvider";
import { programsApi, type CopyWeekAnswer, type ProgramDay, type ProgramDetail } from "../../../api/programsApi";
import { describeProgramFailure, isOutcomeUnknown, type ProgramFailure } from "../../../utils/programErrors";
import { generateIdempotencyKey } from "../../../utils/idempotency";
import { useReducedMotion } from "../../../hooks/useReducedMotion";
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from "../../../theme/tokens";
import { footerBottomPadding, useScreenInsets } from "../../../ui";
import { PrimaryButton, TextLink } from "../../../ui/buttons/PrimaryButton";
import { SegmentedRing } from "../../../ui/charts/StyleCMarks";
import { HapticService } from "../../../ui/haptics/haptics.service";
import { FailureBox, plural } from "./ProgramUi";
import { copyBody, suggestedWeeks, weekLine, weeksWritten, workoutsByWeek, workoutsInTheWay, type IfFilled } from "./copyWeek";

/** What the page needs once a week is copied. `before`: the days as they stood, `into`: the weeks that got a workout. */
export interface WeekCopied extends CopyWeekAnswer {
  week: number;
  into: number[];
  before: ProgramDay[];
}

const LOST = "The connection dropped. Tap again: it is never copied twice.";
const STILL_COPYING = "It is still copying. Tap again in a moment: it is never copied twice.";

/** An answer that does not say what became of this copy: the same key goes with the next press of the same choice. */
function tellsNothing(err: unknown): boolean {
  if (isOutcomeUnknown(err)) return true;
  const { status, data } = (err as { response: { status: number; data?: { code?: unknown } } }).response;
  return status === 401 || status === 429 || (status === 409 && !data?.code); // 409 without a code: the first one still runs
}

export default function CopyWeekSheet({
  program: live,
  week,
  onClose,
  onCopied,
  onReload,
  onCopyProgram,
  onChangeLength,
}: {
  program: ProgramDetail;
  week: number;
  onClose: () => void;
  onCopied: (copied: WeekCopied) => void;
  /** The program on the page may not be the newest one any more. */
  onReload: () => void;
  onCopyProgram: () => void;
  onChangeLength: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const insets = useScreenInsets();
  const reduced = useReducedMotion();
  /**
   * The program as it was at the press, until the server says what became of it. If the first press did arrive, a read in
   * between shows its workouts: they must not turn the same choice into a second copy.
   */
  const [pressed, setPressed] = useState<ProgramDetail | null>(null);
  const { weeks, days, days_per_week } = pressed ?? live;
  const counts = useMemo(() => workoutsByWeek(weeks, days), [weeks, days]);
  const [picks, setPicks] = useState<ReadonlySet<number>>(() => new Set(suggestedWeeks(counts, week)));
  const [choice, setChoice] = useState<IfFilled>("replace");
  const [copying, setCopying] = useState(false);
  const [failure, setFailure] = useState<ProgramFailure | null>(null);
  const sending = useRef(false); // two taps in one moment
  const sent = useRef<{ body: string; key: string } | null>(null);
  // A long program: the first rows come with the sheet, the others right after it.
  const [whole, setWhole] = useState(weeks <= FIRST_TILES);
  useEffect(() => setWhole(true), []);

  const body = copyBody(days, week, [...picks].filter((w) => w < weeks), choice);
  const inTheWay = workoutsInTheWay(days, week, body.into);
  const later = counts.flatMap((_n, w) => (w > week ? [w] : []));
  const earlier = counts.flatMap((_n, w) => (w < week ? [w] : []));
  const allLater = later.every((w) => picks.has(w));

  const toggle = useCallback((w: number) => {
    void HapticService.selection();
    setPicks((is) => {
      const next = new Set(is);
      if (!next.delete(w)) next.add(w);
      return next;
    });
  }, []);
  const pickLater = () => {
    void HapticService.selection();
    setPicks(allLater ? new Set() : new Set([...picks, ...later]));
  };
  const close = (then: () => void = onClose) => {
    if (sending.current) return;
    if (pressed) onReload(); // the copy may stand
    then();
  };

  const copy = async () => {
    if (sending.current) return;
    sending.current = true;
    const text = JSON.stringify(body);
    if (sent.current?.body !== text) sent.current = { body: text, key: generateIdempotencyKey() };
    setPressed(pressed ?? live);
    setCopying(true);
    setFailure(null);
    try {
      const answer = await programsApi.copyWeek(live.id, week, body, sent.current.key);
      void HapticService.success();
      onCopied({ ...answer, week, into: weeksWritten(days, week, body), before: days });
    } catch (err) {
      const f = describeProgramFailure(err, "copy this week");
      const unknown = tellsNothing(err);
      void HapticService.error();
      if (unknown && f.status === null) setFailure({ ...f, message: LOST, support: false });
      else if (unknown && f.status === 409) setFailure({ ...f, message: STILL_COPYING, support: false });
      else setFailure(f);
      if (!unknown) setPressed(null);
      if (f.reload) onReload();
    } finally {
      sending.current = false;
      setCopying(false);
    }
  };

  const room = width - 2 * layout.gutter;
  const inARow = Math.max(1, Math.min(3, Math.floor((room + TILE_GAP) / (TILE_WORDS * fontScale + TILE_AROUND + TILE_GAP))));
  const tileWidth = Math.floor(((room - (inARow - 1) * TILE_GAP) / inARow) * 10) / 10; // rounded down, or the last one turns
  const tiles = (of: number[], most = of.length) => (
    <View style={styles.tiles}>
      {of.slice(0, most).map((w) => (
        <WeekTile key={w} week={w} workouts={counts[w]} segments={days_per_week} picked={picks.has(w)} width={tileWidth} onToggle={toggle} />
      ))}
    </View>
  );
  const eyebrow = [styles.eyebrow, { color: palette.graphite }];

  return (
    <Modal visible transparent animationType={reduced ? "fade" : "slide"} onRequestClose={() => close()} testID="copy-week">
      <View style={[styles.scrim, { backgroundColor: sc.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: sc.bgSurface, paddingBottom: footerBottomPadding(insets.bottom) }]} accessibilityViewIsModal testID="copy-week-sheet">
          <View style={[styles.grab, { backgroundColor: sc.border }]} />
          <ScrollView style={styles.scroll} bounces={false} testID="copy-week-scroll">
            <Text accessibilityRole="header" style={[typography.h2, { color: sc.textPrimary }]}>Copy week {week + 1}</Text>
            <Text style={[typography.bodySmall, { color: palette.graphite }]}>{weekLine(days, week)}</Text>
            {weeks === 1 ? (
              <Text style={[typography.body, styles.one, { color: sc.textPrimary }]}>This program has one week. Make it longer first.</Text>
            ) : (
              <>
                <View style={styles.head}>
                  <Text accessibilityRole="header" style={eyebrow}>Into</Text>
                  {later.length >= 3 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={allLater ? "None" : "All weeks after this"}
                      disabled={copying}
                      onPress={pickLater}
                      style={({ pressed: down }) => [styles.all, down && styles.down]}
                    >
                      <Text style={[styles.allWords, { color: sc.accentText }]}>{allLater ? "None" : "All weeks after this"}</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View pointerEvents={copying ? "none" : "auto"}>
                  {later.length > 0 ? tiles(later, whole ? undefined : FIRST_TILES) : null}
                  {/* The weeks after this one come first, as drawn; the picked ones are in sight, also from week 40 on. */}
                  {later.length > 0 && earlier.length > 0 ? <Text accessibilityRole="header" style={[eyebrow, styles.over]}>Earlier weeks</Text> : null}
                  {earlier.length > 0 ? tiles(earlier, whole ? undefined : FIRST_TILES) : null}
                  {inTheWay > 0 ? (
                    <>
                      <Text accessibilityRole="header" style={[eyebrow, styles.over]}>If a day already has a workout</Text>
                      <View accessibilityRole="radiogroup" style={[styles.choices, { borderColor: sc.border }]}>
                        {CHOICES.map(([is, label], i) => {
                          const on = choice === is;
                          return (
                            <Pressable
                              key={is}
                              accessibilityRole="radio"
                              accessibilityLabel={label}
                              accessibilityState={{ checked: on }}
                              onPress={() => {
                                void HapticService.selection();
                                setChoice(is);
                              }}
                              style={[styles.choice, i > 0 && [styles.line, { borderTopColor: sc.border }], on && { backgroundColor: sc.surface.sage }]}
                            >
                              <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={22} color={on ? sc.accent : palette.graphite} />
                              <Text style={[typography.bodyMd, styles.words, { color: sc.textPrimary }]}>{label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                </View>
                <Text style={[typography.bodySmall, styles.over, { color: sc.textPrimary }]}>
                  Clients already on this program keep their own copies. Change theirs from each client.
                </Text>
              </>
            )}
          </ScrollView>
          <View style={styles.foot} testID="copy-week-foot">
            {failure ? (
              <FailureBox failure={failure} beforeStep={() => close()} />
            ) : inTheWay > 0 && weeks > 1 ? (
              // Under many weeks the question is out of sight: what the press does to them always stands at the button.
              <Text style={[typography.bodySmall, styles.sum, { color: sc.textPrimary }]}>
                {choice === "replace" ? `${plural(inTheWay, "workout", "workouts")} will be replaced.` : `${plural(inTheWay, "workout stays as it is", "workouts stay as they are")}.`}
              </Text>
            ) : null}
            {weeks === 1 ? (
              <PrimaryButton label="Change the length" onPress={() => close(onChangeLength)} />
            ) : (
              <PrimaryButton
                label={copying ? "Copying" : body.into.length === 0 ? "Pick a week" : `Copy into ${plural(body.into.length, "week", "weeks")}`}
                disabled={copying || body.into.length === 0}
                onPress={() => void copy()}
              />
            )}
            <TextLink label="Copy the whole program" tone="accent" disabled={copying} onPress={() => close(onCopyProgram)} labelStyle={styles.link} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** One other week: its number in a ring with a part for each day it has a workout, as drawn. Drawn again only when it changes. */
const WeekTile = React.memo(function WeekTile({ week, workouts, segments, picked, width, onToggle }: {
  week: number;
  workouts: number;
  segments: number;
  picked: boolean;
  width: number;
  onToggle: (week: number) => void;
}) {
  const { semanticColors: sc } = useTheme();
  const has = workouts > 0 ? plural(workouts, "workout", "workouts") : "empty";
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`Week ${week + 1}, ${has}${picked ? ", picked" : ""}`}
      accessibilityState={{ checked: picked }}
      onPress={() => onToggle(week)}
      style={({ pressed }) => [styles.tile, { width, borderColor: picked ? sc.accent : sc.border }, pressed && styles.down]}
    >
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <SegmentedRing
          size={RING}
          segments={Array.from({ length: Math.max(segments, workouts) }, (_, i) => (i < workouts ? "done" : "planned"))}
          label=""
        >
          <Text maxFontSizeMultiplier={1.3} style={[styles.number, { color: sc.textPrimary }]}>{week + 1}</Text>
        </SegmentedRing>
      </View>
      <View>
        <Text style={[styles.tileName, { color: sc.textPrimary }]}>Week {week + 1}</Text>
        <Text style={[styles.tileHas, { color: palette.graphite }]}>{has}</Text>
      </View>
      {picked ? <Ionicons name="checkmark-circle" size={18} color={sc.accent} style={styles.check} /> : null}
    </Pressable>
  );
});

const CHOICES: [IfFilled, string][] = [["replace", "Replace it"], ["keep", "Keep it"]];
const FIRST_TILES = 12;
const RING = 40;
const TILE_GAP = spacing.sm;
/** "7 workouts" at normal text, from the letters of the font, and the tile's edges beside it. */
const TILE_WORDS = 66;
const TILE_AROUND = 14;

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end" },
  sheet: { maxHeight: "90%", paddingTop: spacing.sm, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  grab: { width: 36, height: 5, borderRadius: radius.chip, alignSelf: "center", marginBottom: spacing.md },
  scroll: { flexGrow: 0, flexShrink: 1, paddingHorizontal: layout.gutter },
  one: { marginTop: spacing.lg, marginBottom: spacing.sm },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", minHeight: layout.touchMin },
  eyebrow: { ...typography.eyebrow, lineHeight: 16 },
  over: { marginTop: spacing.md, marginBottom: spacing.sm },
  all: { minHeight: layout.touchMin, justifyContent: "center" },
  allWords: { fontFamily: voiceFaces.semibold, fontSize: 14, lineHeight: 20 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: TILE_GAP },
  tile: { borderWidth: 2, borderRadius: radius.card, paddingVertical: 10, alignItems: "center", gap: spacing.xs },
  number: { fontFamily: voiceFaces.semibold, fontSize: 13 },
  tileName: { fontFamily: voiceFaces.semibold, fontSize: 14, lineHeight: 18, textAlign: "center" },
  tileHas: { fontFamily: voiceFaces.regular, fontSize: 13, lineHeight: 18, textAlign: "center" },
  check: { position: "absolute", top: 4, right: 4 },
  choices: { borderWidth: 1, borderRadius: radius.card, overflow: "hidden" },
  choice: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  words: { flex: 1 },
  foot: { flexShrink: 0, paddingHorizontal: layout.gutter, paddingTop: spacing.md, gap: spacing.xs },
  sum: { textAlign: "center", marginBottom: spacing.xs },
  link: { textAlign: "center" },
  down: { opacity: 0.6 },
});
