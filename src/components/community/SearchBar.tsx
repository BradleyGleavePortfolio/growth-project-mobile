/**
 * SearchBar — the v3-4 community search input. A controlled text field with a
 * leading line search icon and a trailing clear button. Tokens only (no raw
 * hex), line Ionicons only (no emoji), fontWeight <= '600' (quiet-luxury
 * doctrine). Debouncing is the screen's responsibility; this is a pure input.
 */
import React from 'react';
import { View, TextInput, Pressable, Platform, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/useTheme';
import { spacing, radius } from '../../theme/tokens';

export interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  testID?: string;
  /** COACH-COMMUNITY-SEARCH-M (c10): the coach's Search draws the field its own way; every one is optional. */
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  icon?: { size: number; color: string };
  accessibilityLabel?: string;
  inputTestID?: string;
  autoFocus?: boolean;
  maxLength?: number;
  /** false: no clear button (c10 draws none; Cancel sits beside the field). */
  clearable?: boolean;
}

export default function SearchBar({
  value,
  onChangeText,
  placeholder,
  testID,
  style,
  inputStyle,
  icon,
  accessibilityLabel,
  inputTestID,
  autoFocus,
  maxLength,
  clearable = true,
}: SearchBarProps): React.ReactElement {
  const { semanticColors } = useTheme();
  return (
    <View
      style={[
        styles.container,
        { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.border },
        style,
      ]}
      testID={testID ?? 'community-search-bar'}
    >
      <Ionicons name="search-outline" size={icon?.size ?? 18} color={icon?.color ?? semanticColors.textMuted} />
      <TextInput
        style={[styles.input, { color: semanticColors.textPrimary }, inputStyle]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? 'Search posts, lessons, events'}
        placeholderTextColor={semanticColors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        autoFocus={autoFocus}
        maxLength={maxLength}
        accessibilityLabel={accessibilityLabel ?? 'Search the community'}
        testID={inputTestID ?? 'community-search-input'}
      />
      {clearable && value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          style={styles.clear}
          testID="community-search-clear"
        >
          <Ionicons
            name="close-circle"
            size={18}
            color={semanticColors.textMuted}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  // F7: the clear button is a real tap target — at least the platform minimum
  // (44pt iOS / 48dp Android), not an 18px glyph with hitSlop alone, so it
  // satisfies the minimum-touch-target guideline for a visible control.
  clear: {
    minWidth: Platform.OS === 'ios' ? 44 : 48,
    minHeight: Platform.OS === 'ios' ? 44 : 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
