/**
 * The list of exercises over the live workout: to add one, or to choose the replacement of one. Moved here unchanged from
 * ActiveWorkoutScreen (LINE-FRAME-M), so today's page and the "Line by line" pages open the same one.
 */
import React, { useState } from 'react';
import { FlatList, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { Headline } from '../../../ui';
import { ExerciseImage, MUSCLES } from './ExerciseImage';
import type { ActiveWorkoutStyles } from './styles';
import type { Exercise } from './types';
import { useSandSheet } from './useSandSheet';

export interface ExercisePickerProps {
  open: boolean;
  /** Choosing the replacement of an exercise, not one more. */
  swapping: boolean;
  /** What is typed, the muscle that is on, and the exercises both leave. */
  searchQuery: string;
  selectedMuscle: string;
  filteredExercises: Exercise[];
  onSearch: (query: string) => void;
  onMuscle: (muscle: string) => void;
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
  colors: ThemeColors;
  styles: ActiveWorkoutStyles;
}

export function ExercisePicker({
  open, swapping, searchQuery, selectedMuscle, filteredExercises, onSearch, onMuscle, onPick, onClose, colors, styles,
}: ExercisePickerProps): React.ReactElement {
  const sheet = useSandSheet(open);
  // LINE-MENU-M: opened on a muscle, that chip stands beside All, or it would be on out of sight. No chip moves until the list opens
  // again: an iPhone still draws it while it goes down.
  const [began, setBegan] = useState({ open, muscle: selectedMuscle });
  if (began.open !== open) setBegan({ open, muscle: open ? selectedMuscle : began.muscle });
  const chips = [...new Set([MUSCLES[0], began.muscle, ...MUSCLES])];
  return (
    <>
      {sheet.clock}
      <Modal visible={sheet.visible} animationType="slide" presentationStyle="pageSheet" statusBarTranslucent onRequestClose={onClose}>
        <View style={[styles.modalContainer, sheet.room]} testID="exercise-sheet">
          <View style={styles.modalHeader}>
            <HapticPressable intent="light" style={styles.modalClose} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.textPrimary} />
            </HapticPressable>
            <Headline level="h3">{swapping ? 'Choose replacement' : 'Add exercise'}</Headline>
            <View style={styles.modalClose} />
          </View>

          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search exercises..."
              accessibilityLabel="Search exercises"
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={onSearch}
            />
            {searchQuery.length > 0 && (
              <HapticPressable intent="light" onPress={() => onSearch('')} hitSlop={13} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </HapticPressable>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.muscleFilter}
            contentContainerStyle={styles.muscleFilterContent}
          >
            {chips.map((m) => (
              <HapticPressable
                key={m}
                intent="light"
                style={[styles.muscleChip, selectedMuscle === m && styles.muscleChipActive]}
                onPress={() => onMuscle(m)}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityState={{ selected: selectedMuscle === m }}
              >
                <Text style={[styles.muscleChipText, selectedMuscle === m && styles.muscleChipTextActive]}>
                  {m === 'All' ? 'All' : m.charAt(0).toUpperCase() + m.slice(1)}
                </Text>
              </HapticPressable>
            ))}
          </ScrollView>

          <FlatList
            keyboardShouldPersistTaps="handled"
            data={filteredExercises}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.exerciseList}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Ionicons name="barbell-outline" size={40} color={colors.textMuted} />
                <Text style={styles.emptyStateText}>No exercises found</Text>
                <Text style={styles.emptyStateSubtext}>
                  {searchQuery.length > 0
                    ? `No results for "${searchQuery}"`
                    : selectedMuscle !== 'All'
                    ? `No ${selectedMuscle} exercises`
                    : 'Try a different search'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <HapticPressable
                intent="medium"
                style={styles.exerciseListItem}
                onPress={() => onPick(item)}
              >
                <ExerciseImage muscle={item.muscle} size={80} />

                {/* Info */}
                <View style={styles.exerciseListInfo}>
                  <Text style={styles.exerciseListName}>{item.name}</Text>

                  {/* REDO-LIVE-133: muscle and equipment as one muted line (monochrome data, no colour-coded badge). */}
                  <Text style={styles.exerciseListEquipment}>
                    {[item.muscle.charAt(0).toUpperCase() + item.muscle.slice(1), item.equipment].filter(Boolean).join(' · ')}
                  </Text>
                </View>

                <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
              </HapticPressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}
