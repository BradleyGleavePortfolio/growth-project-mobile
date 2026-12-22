/**
 * RomanAvatar — Roman brand-character avatar for Community surfaces.
 *
 * Per ROMAN_VOICE_POLICY.md §4 avatar matrix:
 *   - `neutral` — generic empty states. Renders Roman's neutral face.
 *   - `smile`   — success / recovery / milestone moments only (e.g. a cleared
 *     moderation queue). Renders Roman's pleased face with a celebratory ring.
 *   There is no letter crop: Roman's face shows everywhere Roman appears
 *   (owner #ALM-E119, 12-20), in the smallest rows too.
 *
 * FACE+VOICE CONTRACT (fixer R2 — Option A, RESOLVED):
 *   The operator-locked rule requires Roman's literal face on every Roman-voiced
 *   empty state. Roman's brand-character face is now BUNDLED at
 *   `assets/roman/{neutral,smile}.png` (with @2x/@3x densities) and is the
 *   DEFAULT render for the `neutral`/`smile` crops — resolved through
 *   `romanFaceAsset(crop)`. The face paints offline on first frame, with no
 *   network/CDN dependency.
 *
 *   An optional `source` override (a bundled `ImageSourcePropType` or a CDN
 *   `{ uri }` / URL string from a future backend `avatar_url`) takes precedence
 *   over the bundled asset when supplied, so a backend-served face can swap in
 *   without another code change.
 *
 *   An override that fails to load (`onError`) gives way to the bundled face. If
 *   that fails too, a plain round of the same size shows, never a letter.
 */
import React from 'react';
import {
  View,
  Image,
  StyleSheet,
  type ImageSourcePropType,
} from 'react-native';
import { colors } from '../../theme/tokens';
import { romanFaceAsset } from './romanAvatarAssets';

/** Approved crops used on Community surfaces (subset of the §4 matrix). */
export type RomanCrop = 'smile' | 'neutral';

/**
 * Spec §3.8 expression invariant. Named after the SPEC register rather than the
 * underlying crop asset so call sites read against the spec ("slight_smile" is
 * the §3.8 milestone register). `slight_smile` maps to the celebratory smile
 * crop asset (the repo's bundled milestone face); `neutral` maps to the neutral
 * crop. When `expression` is supplied it takes precedence over `crop`.
 */
export type RomanExpression = 'neutral' | 'slight_smile';

export interface RomanAvatarProps {
  /** Which approved crop to show. Defaults to the neutral face. */
  crop?: RomanCrop;
  /**
   * Optional §3.8 expression register. When set it selects the crop asset for
   * that expression (`slight_smile` → the milestone smile face, `neutral` →
   * the neutral face) and the matching accessibility label, taking precedence
   * over `crop`. This exposes the spec API name at call sites without changing
   * the underlying bundled assets.
   */
  expression?: RomanExpression;
  /**
   * Optional face image OVERRIDE. Accepts either a CDN/remote URL string (e.g.
   * a future backend `avatar_url`) or a resolved React Native image source
   * (bundled `require()` / `{ uri }`). When provided it takes precedence over
   * the bundled brand asset selected by `crop`. When absent, the bundled face
   * for the crop renders, as it does when the override fails to load.
   */
  source?: string | ImageSourcePropType | null;
  /** Pixel size of the square avatar. Default 28 (dense row). */
  size?: number;
  testID?: string;
}

// Deep-gold accent for the Roman avatar, sourced from design tokens
// (ROMAN_VOICE_POLICY §8). Tokenized in the roman/ lane — no raw hex.
const ROMAN_ACCENT = colors.romanAccent;

/** The faces to try, in order: the override, if there is one, then the app's own. */
function facesFor(
  override: string | ImageSourcePropType | null | undefined,
  crop: RomanCrop,
): ImageSourcePropType[] {
  const bundled = romanFaceAsset(crop);
  if (!override) return [bundled];
  return [typeof override === 'string' ? { uri: override } : override, bundled];
}

/** Map a §3.8 expression register onto the underlying crop asset. */
function cropForExpression(expression: RomanExpression): RomanCrop {
  return expression === 'slight_smile' ? 'smile' : 'neutral';
}

export default function RomanAvatar({
  crop = 'neutral',
  expression,
  source,
  size = 28,
  testID,
}: RomanAvatarProps): React.ReactElement {
  // `expression` (the §3.8 spec register) wins over `crop` when supplied.
  const effectiveCrop: RomanCrop =
    expression != null ? cropForExpression(expression) : crop;
  const a11y =
    expression === 'slight_smile'
      ? 'Roman, slight smile'
      : effectiveCrop === 'smile'
        ? 'Roman, pleased'
        : 'Roman';
  // The celebratory ring distinguishes the smile crop from neutral (carried on
  // both the face image and the plain round).
  const showRing = effectiveCrop === 'smile';

  // How many of the faces failed to load: the next one is tried, then the round.
  const [failed, setFailed] = React.useState(0);
  // Start over if the resolved image identity changes.
  const face: ImageSourcePropType | undefined = facesFor(source, effectiveCrop)[failed];
  const resolvedKey = typeof source === 'string' ? source : effectiveCrop;
  React.useEffect(() => {
    setFailed(0);
  }, [resolvedKey]);

  const ringStyle = {
    borderColor: showRing ? ROMAN_ACCENT : 'transparent',
    borderWidth: showRing ? 1 : 0,
  };

  if (face) {
    return (
      <Image
        key={failed}
        testID={testID}
        accessibilityRole="image"
        accessibilityLabel={a11y}
        source={face}
        onError={() => setFailed(failed + 1)}
        style={[
          styles.face,
          { width: size, height: size, borderRadius: size / 2 },
          ringStyle,
        ]}
      />
    );
  }

  // No picture could load: a plain round, with the same label and ring.
  return (
    <View
      testID={testID}
      accessibilityRole="image"
      accessibilityLabel={a11y}
      style={[
        styles.plain,
        { width: size, height: size, borderRadius: size / 2 },
        ringStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  plain: {
    backgroundColor: ROMAN_ACCENT,
  },
  face: {
    backgroundColor: 'transparent',
  },
});
