/**
 * COACHTABS — Hours and rules, under the Calendar tab's gear: today's four
 * booking settings, the same rows as Settings > Coach tools, until the K5
 * calendar slices land. The native header above carries Back.
 * COACH-BARS-C-M: drawn as K5 Style C's C_availability. The forest top goes on
 * under the header's own forest (navigation/forestBar.tsx), then one white card
 * holds the rows. The page's column has the 24 pt gutter; the top steps out of it.
 */
import React, { useMemo } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CalendarStackParamList } from '../../navigation/CoachNavigator';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, spacing } from '../../theme/tokens';
import { mediumTap } from '../../utils/haptics';
import { Masthead } from './meals/mealUi';
import { makeStyles } from './settings/styles';
import { BookingOptionsEntry } from './settings/BookingOptionsEntry';

export default function CoachHoursScreen() {
  const { colors, semanticColors: sc } = useTheme();
  const styles = useMemo(() => {
    const rows = makeStyles(colors);
    return { ...rows, divider: { ...rows.divider, marginLeft: spacing.lg, marginRight: spacing.lg } };
  }, [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<CalendarStackParamList>>();
  const coachId = useCurrentUser()?.id;

  const row = (icon: keyof typeof Ionicons.glyphMap, label: string, a11y: string, onPress: () => void) => (
    <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}>
      <Ionicons name={icon} size={20} color={colors.textSecondary} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </TouchableOpacity>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={page.column} testID="coach-hours">
      {/* A pull down shows the top's forest above it, never a light line under the header. */}
      <View style={[page.pull, { backgroundColor: sc.surface.masthead }]} testID="coach-hours-pull" />
      <Masthead underBar title="Hours and rules" />
      <View style={[styles.section, page.card, { backgroundColor: sc.bgSurface }]} testID="coach-hours-rows">
        {row('time-outline', 'Availability', 'Open availability editor', () => {
          mediumTap();
          if (!coachId) {
            Alert.alert('Not signed in', 'Could not resolve your coach profile.');
            return;
          }
          navigation.navigate('CoachAvailabilityEditor', { coachId });
        })}
        <View style={styles.divider} />
        <BookingOptionsEntry
          styles={styles}
          colors={colors}
          onOpen={() => {
            mediumTap();
            navigation.navigate('CoachBookingOptions');
          }}
        />
        {row('list-outline', 'Appointment types', 'Open appointment types', () => {
          mediumTap();
          navigation.navigate('CoachAppointmentTypes', coachId ? { coachId } : undefined);
        })}
        <View style={styles.divider} />
        {row('airplane-outline', 'Time off', 'Open time off', () => {
          mediumTap();
          navigation.navigate('CoachTimeOff');
        })}
      </View>
    </ScrollView>
  );
}

const page = StyleSheet.create({
  column: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  card: { marginHorizontal: 0, marginTop: layout.gutter },
});
