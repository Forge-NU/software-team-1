import React from 'react'
import { Image, Pressable, ScrollView, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import type { CheckInPhoto } from '../lib/checkInPhotos'
import { createStyles, radius, spacing, useColors } from '../theme'

interface PhotoStripProps {
  photos: CheckInPhoto[]
  /** Shows a remove button on each photo. */
  onRemove?: (uri: string) => void
  /** Makes each photo tappable. */
  onPress?: (uri: string) => void
  /** Outlines this photo, e.g. the one being previewed. */
  selectedUri?: string | null
  /** Thumbnail height; width is 4:3. */
  size?: number
}

/** A row of check-in photos that scrolls sideways. */
export default function PhotoStrip({ photos, onRemove, onPress, selectedUri, size = 76 }: PhotoStripProps) {
  const styles = useStyles()
  const colors = useColors()
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {photos.map((photo, i) => (
        <View key={photo.uri}>
          <Pressable
            onPress={onPress && (() => onPress(photo.uri))}
            disabled={!onPress}
            accessibilityRole={onPress ? 'button' : 'image'}
            accessibilityLabel={`Check-in photo ${i + 1} of ${photos.length}`}
          >
            <Image
              source={{ uri: photo.uri }}
              style={[
                styles.thumb,
                { height: size, width: (size * 4) / 3 },
                photo.uri === selectedUri && styles.selected,
              ]}
            />
          </Pressable>
          {onRemove && (
            <Pressable
              onPress={() => onRemove(photo.uri)}
              style={styles.remove}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remove photo ${i + 1}`}
            >
              <Feather name="x" size={14} color={colors.surface} />
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  )
}

const useStyles = createStyles((colors) => ({
  row: { gap: spacing.xs },
  thumb: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.primaryLight,
  },
  selected: { borderWidth: 2, borderColor: colors.primaryDark },
  remove: {
    position: 'absolute',
    top: spacing.xxs,
    right: spacing.xxs,
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
