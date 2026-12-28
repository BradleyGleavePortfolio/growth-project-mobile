/**
 * LINE-CLIPS-M: a clip in its frame. It begins by itself on its first picture and goes round without sound, next to the
 * client's music, while its page is in front and the app is too. Until then the frame stands there in its own color.
 */
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import { play, stop, videoPart } from './clipFilms';
import { usePageInFront } from './useClips';

function useAppInFront(): boolean {
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => setFront(state === 'active'));
    return () => app.remove();
  }, []);
  return front;
}

/** `player` is there. A page that gets it back begins anew: its own first picture. */
function Playing({ player, color, onFirstPicture }: { player: VideoPlayer; color: string; onFirstPicture: () => void }) {
  const [pictured, setPictured] = useState(false);
  const still = useReducedMotion();
  const pageInFront = usePageInFront();
  const appInFront = useAppInFront();
  const plays = pictured && pageInFront && appInFront && !still;
  useEffect(() => {
    if (plays) play(player);
    else stop(player);
    return () => stop(player); // not drawn, for example under the keyboard: it does not go on unseen
  }, [plays, player]);
  // "Reduce motion" is read a moment after the page opens: a clip that has begun goes back to its first picture.
  useEffect(() => { if (still) player.currentTime = 0; }, [still, player]);
  const { VideoView } = videoPart()!;
  return (
    <>
      <VideoView
        player={player} style={styles.film} contentFit="cover" nativeControls={false} surfaceType="textureView"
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
}

export function ClipPlayer({ player, spoken, color, onFirstPicture, onPress }: ClipPlayerProps): React.ReactElement {
  // Touches go to the frame, never to the phone's own video view.
  const film = <View pointerEvents="none" style={styles.fill}>{player ? <Playing player={player} color={color} onFirstPicture={onFirstPicture} /> : null}</View>;
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken} testID="clip" style={styles.fill}>{film}</Pressable>
  ) : (
    <View accessible accessibilityRole="image" accessibilityLabel={spoken} testID="clip" style={styles.fill}>{film}</View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, film: { position: 'absolute', width: '100%', height: '100%' } });
