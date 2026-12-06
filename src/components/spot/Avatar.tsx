import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui';
import { colors } from '@/theme';

interface AvatarProps {
  /** The poster's name; the avatar shows its first letter. */
  name: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** A poster's initial in a light blue circle, as on update cards and the photo gallery. */
export default function Avatar({ name, size = 36, style }: AvatarProps) {
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }, style]}>
      <Text variant={size >= 36 ? 'bodyStrong' : 'captionStrong'} color="textOnPrimaryLight">
        {name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
