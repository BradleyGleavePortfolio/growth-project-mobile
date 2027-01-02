/** WATCH-GUIDE-M: the parts the guide's pages are made of: the page, its numbered steps, its rows, and the drawn watches. */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../../../theme/ThemeProvider';
import { colors, layout, lightTokens, spacing, typography } from '../../../../theme/tokens';
import HapticPressable from '../../../../components/HapticPressable';
import { Headline, PrimaryButton, Screen, ScreenTopBar } from '../../../../ui';
import type { WatchShape } from './watches';

/** Words with **bold** parts. */
export function Words({ children, style }: { children: string; style?: object }) {
  return (
    <Text style={[styles.words, style]}>
      {children.split('**').map((part, i) => (i % 2 ? <Text key={i} style={styles.bold}>{part}</Text> : part))}
    </Text>
  );
}

/** A low phone or large letters: the titles are smaller, so that the steps and the numbers stand over the buttons. */
export function useLowPhone(): boolean {
  const { height, fontScale } = useWindowDimensions();
  return height / fontScale < 600;
}

/** One page: the place in the guide, one title, at most one line under it, and the buttons that stay in sight. */
export function GuidePage({ kicker, title, lead, foot, onBack, testID, children }: {
  kicker?: string; title: string; lead?: string; foot?: React.ReactNode; onBack: () => void; testID: string; children?: React.ReactNode;
}) {
  const low = useLowPhone();
  return (
    <Screen testID={testID} keyboardAware={false} header={<ScreenTopBar onBack={onBack} testID={`${testID}-bar`} />} footer={foot}>
      {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
      {/* The last two words stay together: no title ends with one word alone on its line. */}
      <Headline level={low ? 'h2' : 'h1'}>{title.replace(/ (?=\S+$)/, '\u00a0')}</Headline>
      {lead ? <Words style={styles.lead}>{lead}</Words> : null}
      <View style={styles.body}>{children}</View>
    </Screen>
  );
}

/** One, two, three. A step may have its own link under it. */
export function NumberedSteps({ steps }: { steps: ReadonlyArray<{ words: string; link?: { label: string; onPress: () => void } }> }) {
  return (
    <View style={styles.list}>
      {steps.map(({ words, link }, i) => (
        <View key={words} style={styles.step}>
          <Text style={styles.number} maxFontSizeMultiplier={1.4}>{i + 1}</Text>
          <View style={styles.stepWords}>
            <Words>{words}</Words>
            {link ? <LinkWords {...link} start /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** The quiet action of a page: green words, no box. */
export function LinkWords({ label, onPress, start = false }: { label: string; onPress: () => void; start?: boolean }) {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.link, start && styles.linkStart]}>
      <Text style={styles.linkText}>{label}</Text>
    </HapticPressable>
  );
}

export const OutlineButton = ({ label, onPress, loading }: { label: string; onPress: () => void; loading?: boolean }) => (
  <PrimaryButton tone="outline" wrap label={label} onPress={onPress} loading={loading} />
);

/** A row that leads on, with the watch's picture before it or without one. */
export function GuideRow({ label, shape, onPress }: { label: string; shape?: WatchShape; onPress: () => void }) {
  const { semanticColors: sc } = useTheme();
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.row}>
      {shape ? <WatchMark shape={shape} /> : null}
      <Text style={[styles.rowText, { color: shape ? sc.textPrimary : sc.accentText }, shape && styles.rowName]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={sc.textPrimary} />
    </HapticPressable>
  );
}

/** Name at the left, number or plain words at the right, a note under both. */
export function NumberRow({ name, value, isNumber, note }: { name: string; value: string; isNumber: boolean; note?: string }) {
  return (
    <View style={styles.numberRow} accessible accessibilityLabel={[`${name}, ${value}`, note].filter(Boolean).join('. ')}>
      <View style={styles.numberLine}>
        <Text style={[styles.words, styles.bold]}>{name}</Text>
        <Text style={isNumber ? styles.numberSmall : styles.words}>{value}</Text>
      </View>
      {note ? <Text style={styles.words}>{note}</Text> : null}
    </View>
  );
}

export function BigNumber({ value, words }: { value: string; words: string }) {
  return (
    <View style={styles.big} accessible accessibilityLabel={`${value} ${words}`}>
      <Text style={styles.bigValue} maxFontSizeMultiplier={1.4}>{value}</Text>
      <Text style={[styles.words, styles.bigWords]}>{words}</Text>
    </View>
  );
}

export function Fact({ name, words }: { name: string; words: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${name}. ${words}`}>
      <Text style={[styles.words, styles.bold, styles.factName]}>{name}</Text>
      <Text style={[styles.words, styles.factWords]}>{words}</Text>
    </View>
  );
}

const MARKS: Record<WatchShape, React.ReactNode> = {
  square: <><Rect x={6} y={9} width={16} height={18} rx={5} /><Path d="M9 9l1-6h8l1 6M9 27l1 6h8l1-6" /></>,
  round: <><Circle cx={14} cy={18} r={9.5} /><Path d="M9 10l1-7h8l1 7M9 26l1 7h8l1-7" /></>,
  slim: <><Rect x={9} y={8} width={10} height={20} rx={5} /><Path d="M11 8V3h6v5M11 28v5h6v-5" /></>,
  ring: <><Circle cx={14} cy={18} r={11} /><Circle cx={14} cy={18} r={7.5} /></>,
  band: <><Path d="M4 18c0-7 4-11 10-11s10 4 10 11-4 11-10 11S4 25 4 18z" /><Path d="M8 11h12" /></>,
  other: <Circle cx={14} cy={18} r={9.5} strokeDasharray="3 3.5" />,
  phone: <><Rect x={7} y={5} width={14} height={26} rx={3} /><Path d="M12 27h4" /></>,
};

function WatchMark({ shape }: { shape: WatchShape }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={24} height={30} viewBox="0 0 28 36" fill="none" stroke={colors.forest} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round">
        {MARKS[shape]}
      </Svg>
    </View>
  );
}

const line = { borderColor: lightTokens.border, borderBottomWidth: StyleSheet.hairlineWidth } as const;
const styles = StyleSheet.create({
  kicker: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: colors.forest, marginBottom: 2 },
  lead: { marginTop: spacing.xs },
  body: { paddingTop: spacing.lg, gap: spacing.lg },
  words: { ...typography.body, fontSize: 15, lineHeight: 23, color: colors.ink },
  bold: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  list: { borderColor: lightTokens.border, borderTopWidth: StyleSheet.hairlineWidth },
  step: { ...line, flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.md },
  stepWords: { flex: 1 },
  number: { ...typography.h2, fontVariant: ['lining-nums'], color: colors.forest, minWidth: 22 },
  link: { minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.lg },
  linkStart: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  linkText: { ...typography.bodyMd, fontSize: 15, lineHeight: 22, color: colors.forest, textAlign: 'center' },
  row: { ...line, flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 52, paddingVertical: spacing.sm },
  rowText: { ...typography.bodyMd, fontSize: 15, lineHeight: 22, flex: 1 },
  rowName: { fontFamily: 'Inter_500Medium' },
  numberRow: { ...line, paddingVertical: spacing.lg },
  numberLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  numberSmall: { ...typography.h3, fontVariant: ['lining-nums'], color: colors.ink },
  big: { ...line, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.md, paddingVertical: spacing.lg },
  bigValue: { ...typography.h1, fontVariant: ['lining-nums'], fontSize: 40, lineHeight: 50, color: colors.ink },
  bigWords: { flexShrink: 1 },
  fact: { ...line, flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.md },
  factName: { minWidth: 52 },
  factWords: { flex: 1 },
});
export const listTop = styles.list;
