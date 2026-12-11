import React from 'react'
import { Image, Pressable, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'

import Badge from '../Badge'
import type { CheckIn } from '../../types/profile'
import { createStyles, radius, spacing, typography, useColors } from '../../theme'

/** Rounder than the default card, to match the Profile redesign. Pass it to SwipeToDelete too. */
export const CHECK_IN_CARD_RADIUS = radius.xl

// "Yesterday · 11:56 AM", "Oct 2 · 2:10 PM"
export function formatWhen(iso: string) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === new Date().toDateString()) return `Today · ${time}`
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday · ${time}`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${time}`
}

interface CheckInCardProps {
  checkIn: CheckIn
  onPress: () => void
}

/** One of the user's check-ins: photo, spot, when, its caption (or conditions) and its score. */
export default function CheckInCard({ checkIn, onPress }: CheckInCardProps) {
  const colors = useColors()
  const styles = useStyles()
  const { score } = checkIn
  const scoreLabel = `${Math.abs(score)} ${score < 0 ? 'net downvotes' : 'net upvotes'}`

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${checkIn.locationName}, ${formatWhen(checkIn.createdAt)}, ${scoreLabel}`}
    >
      {checkIn.photoUrl ? (
        <Image source={{ uri: checkIn.photoUrl }} style={styles.thumb} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty]}>
          <Feather name="map-pin" size={22} color={colors.primary} />
        </View>
      )}

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.spot} numberOfLines={1}>
            {checkIn.locationName}
          </Text>
          <View style={styles.score}>
            <Feather name={score < 0 ? 'arrow-down' : 'arrow-up'} size={13} color={colors.primaryDark} />
            <Text style={styles.scoreText}>{Math.abs(score)}</Text>
          </View>
        </View>
        <Text style={styles.when}>{formatWhen(checkIn.createdAt)}</Text>
        <Badge label="Check-in" />
        {checkIn.caption ? (
          <Text style={styles.caption} numberOfLines={2}>
            “{checkIn.caption}”
          </Text>
        ) : checkIn.details.length > 0 ? (
          <Text style={styles.details} numberOfLines={1}>
            {checkIn.details.join(' · ')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: CHECK_IN_CARD_RADIUS,
    shadowColor: colors.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  thumb: { width: 96, height: 88, borderRadius: radius.md, backgroundColor: colors.border },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryLight },
  body: { flex: 1, minWidth: 0, gap: spacing.xxs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  spot: { ...typography.bodyStrong, flex: 1, color: colors.textPrimary },
  score: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  scoreText: { ...typography.captionStrong, color: colors.primaryDark },
  when: { ...typography.caption, color: colors.textSecondary },
  caption: { ...typography.bodySmall, color: colors.textPrimary },
  details: { ...typography.caption, color: colors.textSecondary },
}))
