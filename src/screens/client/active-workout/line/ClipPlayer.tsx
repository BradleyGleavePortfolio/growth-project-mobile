/**
 * LINE-CLIPS-M: a clip in its frame. It begins by itself on its first picture and goes round without sound, next to the
 * client's music, while its page is in front and the app is too. Until then the frame stands there in its own color.
 * CLIP-PAGE-M: `fullScreen`, on the exercise's own page: a tap shows it as large as the phone, a second closes it.
 */
import React, { useEffect, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { VideoPlayer } from 'expo-video';
import { useNextWindow } from '../../../../hooks/useNextWindow';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import { play, stop, videoPart } from './clipFilms';
import { lineColors } from './lineRules';
import { usePageInFront } from './useClips';

function useAppInFront(): boolean {
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => setFront(state === 'active'));
    return () => app.remove();
  }, []);
  return front;
}

/** `player` is there. A page that gets it back begins anew: its own first picture. `large`: whole, and once even with reduced motion. */
function Playing({ player, color, onFirstPicture, large }: { player: VideoPlayer; color: string; onFirstPicture: () => void; large?: boolean }) {
  const [pictured, setPictured] = useState(false);
  const still = useReducedMotion();
  const pageInFront = usePageInFront();
  const appInFront = useAppInFront();
  const plays = pictured && pageInFront && appInFront && (!still || !!large);
  useEffect(() => {
    if (plays) play(player, still);
    else stop(player);
    return () => stop(player); // not drawn, for example under the keyboard: it does not go on unseen
  }, [plays, player, still]);
  // "Reduce motion" is read a moment after the page opens: a clip that has begun goes back to its first picture.
  useEffect(() => { if (still) player.currentTime = 0; }, [still, player]);
  const { VideoView } = videoPart()!;
  return (
    <>
      <VideoView
        player={player} style={styles.film} contentFit={large ? 'contain' : 'cover'} nativeControls={false} surfaceType="textureView"
        onFirstFrameRender={() => { setPictured(true); onFirstPicture(); }}
      />
      {pictured ? null : <View testID="clip-cover" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />}
    </>
  );
}

export interface ClipPlayerProps {
  player: VideoPlayer | null;
  /** What a screen reader says: "Goblet Squat, how it goes". */
  spoken: string;
  /** The color of the frame. */
  color: string;
  onFirstPicture: () => void;
  /** Opens "How to do it". Without it the clip is a picture. */
  onPress?: () => void;
  /** A tap opens it over the whole phone, in place of `onPress`. */
  fullScreen?: boolean;
}

const DARK = lineColors.dark.page;

export function ClipPlayer({ player, spoken, color, onFirstPicture, onPress, fullScreen }: ClipPlayerProps): React.ReactElement {
  const large = useNextWindow<true>();
  // One place at a time: an Android phone shows a player in its last view only. Touches go to the frame, never to that view.
  const film = (here: boolean, whole?: boolean) => (
    <View pointerEvents="none" style={styles.fill}>
      {player && here ? <Playing player={player} color={whole ? DARK : color} onFirstPicture={onFirstPicture} large={whole} /> : null}
    </View>
  );
  const onTap = fullScreen ? () => large.open(true) : onPress;
  return (
    <>
      {onTap ? (
        <Pressable onPress={onTap} accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={fullScreen ? 'Opens full screen' : undefined} testID="clip" style={styles.fill}>
          {film(!large.visible)}
        </Pressable>
      ) : (
        <View accessible accessibilityRole="image" accessibilityLabel={spoken} testID="clip" style={styles.fill}>{film(true)}</View>
      )}
      {large.there ? (
        <Modal
          key={large.opening} visible={large.visible} onDismiss={large.onGone} onRequestClose={() => large.close()}
          animationType="fade" statusBarTranslucent supportedOrientations={['portrait', 'landscape']}
        >
          <Pressable onPress={() => large.close()} accessibilityRole="button" accessibilityLabel="Close" accessibilityViewIsModal testID="clip-full" style={styles.full}>
            <StatusBar style="light" />
            {film(large.visible, true)}
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, full: { flex: 1, backgroundColor: DARK }, film: { position: 'absolute', width: '100%', height: '100%' } });
