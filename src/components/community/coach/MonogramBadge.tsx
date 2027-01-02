/**
 * MonogramBadge: the one mark of a PERSON, client or coach (never Roman: RomanAvatar). Their profile picture when there
 * is one (PROFILE-PICTURE-M), otherwise what stands for them without one: the page's own initials, handed in as
 * `children`, or a tile built from the name here, with a stable hue so two people are told apart in a long list.
 *
 * `tile` is the style of the page's initials: the picture takes its size, corners, border and margins. A picture that is
 * not on the phone yet, or does not open, leaves the initials standing (services/profilePictures).
 *
 * Colours come from semanticColors, no raw ad-hoc hex.
 */
import React from 'react';
import { View, Text, Image, StyleSheet, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { usePicture } from '../../../services/profilePictures';
import { useTheme } from '../../../theme/useTheme';

export interface MonogramBadgeProps {
  /** Display name used to derive initials + a stable tile hue. */
  name: string;
  /** Whose mark it is, where the page knows: their picture comes by itself, if this viewer may see it. */
  personId?: string | null;
  /** For a row that brings its own answer, as a community's do: the link, or null (no picture, or none for this viewer). */
  avatarUrl?: string | null;
  /** The style of the initials in `children`: the picture stands in their place, in their shape. */
  tile?: StyleProp<ViewStyle>;
  /** The page's own initials. Beside a name that is read out, so the picture is silent there as they are. */
  children?: React.ReactNode;
  /** Square size in px. Default 40 (dense row). */
  size?: number;
  testID?: string;
}

/** Up-to-two-letter initials from a display name (first + last token). */
function initialsOf(name: string): string {
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '?';
  if (tokens.length === 1) return tokens[0].slice(0, 1).toUpperCase();
  return (
    tokens[0].slice(0, 1) + tokens[tokens.length - 1].slice(0, 1)
  ).toUpperCase();
}

/** Stable index into the tint ramp from the name (no Math.random). */
function hueIndex(name: string, modulo: number): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return h % modulo;
}

export default function MonogramBadge({
  name,
  personId,
  avatarUrl,
  size = 40,
  tile,
  children,
  testID,
}: MonogramBadgeProps): React.ReactElement {
  const picture = usePicture(personId, avatarUrl);
  if (picture) {
    const silent = children !== undefined;
    return (
      <Image
        testID={testID}
        source={{ uri: picture.uri }}
        onError={picture.lost}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        accessible={!silent}
        accessibilityLabel={silent ? undefined : name}
        accessibilityElementsHidden={silent}
        importantForAccessibility={silent ? 'no-hide-descendants' : 'yes'}
        // The initials' own style: an image takes each of these as a view does.
        style={(tile as StyleProp<ImageStyle>) ?? [styles.tile, { width: size, height: size, borderRadius: size / 2 }]}
      />
    );
  }
  return children !== undefined ? <>{children}</> : <Monogram name={name} size={size} testID={testID} />;
}

function Monogram({ name, size, testID }: { name: string; size: number; testID?: string }): React.ReactElement {
  const { semanticColors } = useTheme();
  // A small, theme-anchored tint ramp. These are derived tints layered over the
  // surface so the monogram reads on both light and dark backgrounds; the text
  // always uses the high-contrast primary ink.
  const tints = [
    semanticColors.disabledBg,
    semanticColors.border,
    semanticColors.bgSurface,
  ];
  const bg = tints[hueIndex(name, tints.length)];
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={name}
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderColor: semanticColors.border,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <Text
        style={[
          styles.mark,
          { fontSize: size * 0.4, color: semanticColors.textPrimary },
        ]}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  mark: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
