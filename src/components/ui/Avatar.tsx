import { useEffect, useState } from 'react';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';

import { createStyles } from '@/theme';
import { Text } from './Text';

export interface AvatarProps {
  /** The person's name: read out by screen readers, and its first letter shows when there's no picture. */
  name: string;
  /** Their profile picture. Leave off, or pass null, to show the initial. */
  uri?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** A person's profile picture in a circle, or their initial in a light blue one when they haven't set a picture. */
export function Avatar({ name, uri, size = 36, style }: AvatarProps) {
  const styles = useStyles();
  // Falls back to the initial if the picture can't load (offline, or deleted since the list loaded)
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);

  const initial = (name.trim().charAt(0) || '?').toUpperCase();
  const showImage = !!uri && !failed;

  return (
    <View
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${name}'s profile picture`}
    >
      {showImage ? (
        <Image source={{ uri }} style={styles.image} onError={() => setFailed(true)} />
      ) : (
        <Text
          variant={size >= 36 ? 'bodyStrong' : 'captionStrong'}
          color="textOnPrimaryLight"
          style={size >= 56 ? { fontSize: size * 0.42, lineHeight: size * 0.5 } : undefined}
        >
          {initial}
        </Text>
      )}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  circle: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
}));
