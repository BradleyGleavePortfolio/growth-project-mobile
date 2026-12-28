/**
 * FOOD-PHOTO-M: the client's own photo of a meal, in the place of the meal's drawing on the Food day. It lies over the
 * drawing, so the drawing is what shows until the photo is there, when its link ran out and when it does not load. A tap opens
 * it large. It is a button of its own beside the row's: a button inside a button is out of reach for a screen reader.
 */
import React, { useEffect, useState } from 'react';
import { Image, Modal, StyleSheet } from 'react-native';
import HapticPressable from '../../HapticPressable';
import { FullSize } from '../../messaging/ChatPhotos';
import { useNextWindow } from '../../../hooks/useNextWindow';
import { radius } from '../../../theme/tokens';
import { renewPhotos, type FoundPhoto } from '../../../utils/log/mealPhotoLinks';
import { TILE } from './MealTile';

/** One picture's link. The first that is good is kept until it fails, so a new read of the day does not load the picture again. */
function useLink({ photo, date }: FoundPhoto): { url: string | null; asking: boolean; failed: () => void } {
  const [held, setHeld] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [asking, setAsking] = useState(true); // counts while there is no link: a new one is asked for, until that read is done
  const good = photo.url && photo.url !== bad && Date.parse(photo.expires_at) > Date.now() ? photo.url : null;
  if (!held && good) setHeld(good);
  const url = held ?? good;
  useEffect(() => {
    if (url) return undefined;
    let here = true;
    setAsking(true);
    void renewPhotos(date).then(() => { if (here) setAsking(false); });
    return () => { here = false; };
  }, [url, date]);
  return { url, asking, failed: () => { setBad(url); setHeld(null); } };
}

function Large({ found, name, onClose }: { found: FoundPhoto; name: string; onClose: () => void }): React.ReactElement {
  const { url, asking, failed } = useLink(found);
  return <FullSize links={[url]} asking={asking} first={0} name={() => name} onFailed={failed} onClose={onClose} />;
}

/** `of`: the meal, as its row names it. `line`: where no drawing stands (large text), what the photo stands on under the words. */
export default function MealPhoto({ found, of, line }: {
  found: FoundPhoto;
  of: string;
  line?: (photo: React.ReactElement) => React.ReactElement;
}): React.ReactElement {
  const { url, failed } = useLink(found);
  const large = useNextWindow<true>();
  const name = `Photo of ${of}`;
  const picture = url ? (
    <HapticPressable intent="light" onPress={() => large.open(true)} accessibilityRole="button" accessibilityLabel={`${name}. Opens large`}
      containerStyle={line ? undefined : s.over} testID="meal-photo">
      <Image source={{ uri: url }} style={s.photo} resizeMode="cover" onError={failed} accessibilityIgnoresInvertColors testID="meal-photo-image" />
    </HapticPressable>
  ) : null;
  return (
    <>
      {picture && line ? line(picture) : picture}
      {large.there ? (
        <Modal key={large.opening} visible={large.visible} onDismiss={large.onGone} onRequestClose={() => large.close()} animationType="fade"
          statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
          <Large found={found} name={name} onClose={() => large.close()} />
        </Modal>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  over: { position: 'absolute', right: 0, top: 8 },
  photo: { width: TILE, height: TILE, borderRadius: radius.input },
});
