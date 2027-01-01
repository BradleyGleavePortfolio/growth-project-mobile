import React from 'react';
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useWindowInsets } from '../../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { HapticService } from '../../../ui/haptics/haptics.service';
import type { NudgeWords } from './nudgeWords';
import type { ClientDetailStyles } from './styles';

export function NudgeModal({
  visible,
  onClose,
  clientName,
  lastLogged,
  words,
  nudgeError,
  nudgeSending,
  onSend,
  colors,
  styles,
  closed,
}: {
  visible: boolean;
  onClose: () => void;
  /** The client's first name. */
  clientName: string;
  /** The list's own line about the client, "Last logged 12 days ago"; left out when the list has none. */
  lastLogged?: string;
  words: NudgeWords;
  nudgeError: string;
  nudgeSending: boolean;
  onSend: () => void;
  colors: ThemeColors;
  styles: ClientDetailStyles;
  /** FIX-933R4 (LS-933R4 B1): the pair closed under the open form. Drawn where the words and Send were, so the form says
   * why at once and no one types to a closed pair (KT-2); Cancel stays. The caller passes the chat's closed line. */
  closed?: React.ReactNode;
}) {
  // A status-bar-high spacer above the card centres it below the status bar, so a long message never pushes its title under the clock.
  // OFFLINE-BAND-ROOT-M: a Modal draws from the window's top, over the band: the window's insets, not the area's.
  const topInset = useWindowInsets().top;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* The form sits above the keyboard, so Send and Cancel stay reachable while typing (as LogPlannedMealButton). */}
      <KeyboardAvoidingView style={styles.nudgeModalOverlay}>
        <View style={{ height: topInset }} />
        <View style={styles.nudgeModalContent}>
          <Text style={styles.nudgeModalTitle} accessibilityRole="header">{`Nudge ${clientName}`}</Text>
          {closed ?? (
            <>
              {/* Very large letters, or the keyboard on a small phone: this part scrolls, Send and Cancel stay in sight. */}
              <ScrollView style={styles.nudgeBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {lastLogged ? <Text style={styles.nudgeModalDesc}>{lastLogged}</Text> : null}
                {words.writing ? (
                  <TextInput
                    style={[styles.nudgeInput, styles.nudgeInputMulti]}
                    value={words.own ?? ''}
                    onChangeText={words.change}
                    placeholder="Write a short message..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    maxLength={500}
                    autoFocus
                    // The picked sentence stands there, marked: typing writes over it, a tap into it changes it.
                    selectTextOnFocus={words.own === words.sentences[words.pick]}
                    accessibilityLabel="Nudge message"
                  />
                ) : (
                  <View style={styles.nudgeSentences} accessibilityRole="radiogroup">
                    {words.sentences.map((sentence, i) => {
                      const on = i === words.pick;
                      return (
                        <TouchableOpacity
                          key={sentence}
                          style={[styles.nudgeSentence, on && styles.nudgeSentenceOn]}
                          onPress={() => { if (!on) { void HapticService.selection(); words.choose(i); } }}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                          accessibilityLabel={sentence}
                          testID={`nudge-sentence-${i}`}
                        >
                          <Text style={styles.nudgeSentenceText}>{sentence}</Text>
                          <View style={[styles.nudgeMark, on && styles.nudgeMarkOn]}>
                            {on ? <Ionicons name="checkmark" size={14} color={colors.textOnPrimary} /> : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
                <TouchableOpacity
                  style={styles.nudgeLink}
                  onPress={words.writing ? words.stopWriting : words.write}
                  accessibilityRole="button"
                  accessibilityLabel={words.writing ? 'Pick a sentence' : 'Write your own'}
                >
                  <Text style={styles.nudgeLinkText}>{words.writing ? 'Pick a sentence' : 'Write your own'}</Text>
                </TouchableOpacity>
              </ScrollView>

              {nudgeError ? (
                <Text style={styles.nudgeErrorText} accessibilityLiveRegion="assertive">
                  {nudgeError}
                </Text>
              ) : null}
            </>
          )}

          <View style={styles.nudgeButtons}>
            <TouchableOpacity
              style={styles.nudgeCancelBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.nudgeCancelText}>Cancel</Text>
            </TouchableOpacity>
            {closed ? null : (
              <TouchableOpacity
                style={[styles.nudgeSendBtn, nudgeSending && { opacity: 0.6 }]}
                onPress={onSend}
                disabled={nudgeSending}
                accessibilityRole="button"
                accessibilityLabel="Send nudge"
              >
                <Text style={styles.nudgeSendText}>{nudgeSending ? 'Sending…' : 'Send'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
