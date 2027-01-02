/**
 * USUAL-AGAIN: the dark line at the foot of Food after a meal was logged again with one tap, with its Undo. The tap may stand far
 * under the top of the page, where "... added to Dinner." is said for every other food. It goes by itself; for a screen reader the
 * Undo waits for the next log, another day or leaving the page.
 */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SpaceToast } from '../../community/space-chat/SpaceToast';

export default function AgainLine({ text, failed, onUndo, onOver }: { text: string; failed: boolean; onUndo?: () => void; onOver: () => void }) {
  const { fontScale } = useWindowDimensions();
  const [spoken, setSpoken] = useState<boolean | null>(null); // null until known, and the time stands still
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (live) setSpoken(on); }, () => undefined);
    return () => { live = false; };
  }, []);
  return (
    <View style={s.foot} pointerEvents="box-none">
      <SpaceToast text={text} action={failed ? 'Try again' : 'Undo'} onAction={onUndo} stack={!!onUndo && (failed || fontScale > 1.3)}
        onTimeout={spoken === false || !onUndo ? onOver : undefined} testID="food-again" />
    </View>
  );
}

const s = StyleSheet.create({ foot: { position: 'absolute', left: 0, right: 0, bottom: 0 } });
