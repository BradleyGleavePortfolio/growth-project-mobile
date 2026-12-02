/**
 * NewSpacePublic (COACH-PUBLIC-SPACE-M; C6CHAT-S-V2 v2's third card and v4): "Public on TGP" in New space.
 *
 * PUBLIC_CARD is step 2's third card (C6S2-S-30, -31). PublicBefore is v4, "Before {space} goes public": what a person
 * who is not yet a member sees, in a deep card (the space name and description; the coach's name, photo and business;
 * how many members it has; the coach's posts, replies only after joining), then the scheme's cream card (first names only:
 * fullNamesFor gives full names only inside a space open to all of a coach's clients; reports reach the coach's
 * Community reports; C6CHAT-S-V2 drew it pale green, and the scheme makes every light panel the one shared cream card, 203-D40
 * op 1), then "You get a TGP invite link next." The fourth line is the drawn C6S2-S-43: the owner's pick
 * #ALM-E54 ("public space preview - style 1", PICK #ALM-P5) confirms the #C6S2-PUBLIC-PREVIEW reading as option 1 (a
 * stranger sees the coach's posts with reply counts only, no member named), so the row's planned word change is not owed.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { forestPop as fp, schemeCard, typography } from '../../theme/tokens';

export const PUBLIC_CARD = {
  title: 'Public on TGP',
  line: 'Anyone on TGP can join from your link. They stay until they leave or you remove them.',
} as const;

/** What people see before they join (v4), in the drawing's order. */
const SEES = [
  'The space name and description',
  'Your name, photo and business',
  'How many members it has',
  'Your posts. Replies show after someone joins.',
] as const;

export function PublicBefore({ name }: { name: string }): React.ReactElement {
  return (
    <>
      <Text style={s.question} accessibilityRole="header">{`Before ${name} goes public`}</Text>
      <View style={s.deep}>
        <Text style={s.eyebrow}>What people see before they join</Text>
        {SEES.map((line, i) => (
          <View key={line} style={s.seeRow} testID={`new-space-public-sees-${i}`}>
            <Ionicons name="checkmark" size={22} color={fp.leaf} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={s.seeText} testID="new-space-public-line">{line}</Text>
          </View>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.cardText}>Members see first names only.</Text>
        <Text style={s.cardText}>Reports from this space reach your Community reports.</Text>
      </View>
      <Text style={s.next}>You get a TGP invite link next.</Text>
    </>
  );
}

const s = StyleSheet.create({
  question: { fontFamily: 'Inter_600SemiBold', fontSize: 22, lineHeight: 28, color: fp.ink, marginBottom: 16 },
  deep: { backgroundColor: fp.deep, borderRadius: 24, paddingVertical: 20, paddingHorizontal: 18, gap: 14 },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18, letterSpacing: 1.6, color: fp.gold },
  seeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  seeText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 24, color: fp.onDeep },
  card: { ...schemeCard, borderRadius: 24, paddingVertical: 18, paddingHorizontal: 18, gap: 10, marginTop: 12 },
  cardText: { fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 24, color: fp.ink },
  next: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginTop: 12 },
});
