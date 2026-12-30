/**
 * SHOP-V1-M (the owner's drawing, frames 2 and 3): the green button of a recipe, "Add to shopping list". Once it stands there, the
 * same place says "On your list", which opens the list, beside "Take off", which works at once and can be undone.
 */
import React, { useMemo, useRef } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRecipeOnList } from '../../screens/client/grocery/oneList';
import { undoTakeOff, useTakenOff } from '../../screens/client/grocery/changes';
import type { PageRecipe } from '../../screens/client/recipePage';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { PrimaryButton } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { SpaceToast } from '../community/space-chat/SpaceToast';

export default function ShoppingListButton({ recipe }: { recipe: PageRecipe }) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc), [sc]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { onList, add, remove } = useRecipeOnList(recipe);
  // Set at the tap itself: more taps can come before the page is drawn again.
  const sending = useRef(false);
  const adding = useMutation({
    mutationFn: add,
    onSuccess: () => { void HapticService.success(); },
    onError: () => Alert.alert('Could not add the ingredients', 'Nothing was added to your shopping list. Try again.'),
    onSettled: () => { sending.current = false; },
  });
  const onAdd = () => {
    if (sending.current) return;
    sending.current = true;
    adding.mutate();
  };
  if (!onList) return <PrimaryButton wrap label="Add to shopping list" onPress={onAdd} loading={adding.isPending} testID="recipe-add" />;
  return (
    <View style={s.box}>
      <Pressable accessibilityRole="button" accessibilityLabel="On your list" accessibilityHint="Opens your shopping list" onPress={() => navigation.navigate('GroceryList')}
        style={({ pressed }) => [s.open, pressed && s.pressed]}>
        <Ionicons name="checkmark" size={20} color={sc.accent} />
        <Text maxFontSizeMultiplier={1.6} style={s.onList}>On your list</Text>
        <Ionicons name="chevron-forward" size={16} color={sc.accent} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Take off ${recipe.title}`} onPress={() => { void HapticService.mediumImpact(); remove(); }}
        style={({ pressed }) => [s.takeOff, pressed && s.pressed]}>
        <Text maxFontSizeMultiplier={1.6} style={s.link}>Take off</Text>
      </Pressable>
    </View>
  );
}

/** What was taken off a moment ago, with its Undo; nothing the rest of the time. */
export function TakenOffToast() {
  const client = useQueryClient();
  const taken = useTakenOff(client);
  return taken ? <SpaceToast key={taken.ids[0]} text={taken.words} action="Undo" onAction={() => undoTakeOff(client)} testID="taken-off" /> : null;
}

const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  // As high as the button it stands in for.
  box: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', minHeight: layout.buttonHeight, borderRadius: radius.button, borderWidth: 1, borderColor: sc.accent,
    paddingLeft: 14, paddingRight: 16 },
  open: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: layout.buttonHeight - 2 },
  onList: { ...typography.bodyMd, lineHeight: 22, color: sc.accent },
  takeOff: { minHeight: layout.buttonHeight - 2, minWidth: layout.touchMin, justifyContent: 'center' },
  link: { ...typography.body, lineHeight: 22, color: sc.accentText, textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
});
