import React from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'

import { formatPostedAt } from '../lib/formatTime'
import type { CheckIn } from '../types/profile'
import { colors, radius, spacing, typography } from '../theme'

/** One past update on a profile: the spot, when, and what it was like. Tap to open the spot. */
export default function CheckInCard({ checkIn, onPress }: { checkIn: CheckIn; onPress: (locationId: number) => void }) {
  return (
    <Pressable style={styles.card} onPress={() => onPress(checkIn.locationId)} accessibilityRole="button">
      <Text style={styles.spot}>{checkIn.locationName}</Text>
      <Text style={styles.when}>{formatPostedAt(checkIn.createdAt)}</Text>
      {checkIn.details.length > 0 && <Text style={styles.details}>{checkIn.details.join(' · ')}</Text>}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    shadowColor: colors.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  spot: { ...typography.bodyStrong, color: colors.textPrimary },
  when: { ...typography.label, color: colors.textPrimary, marginTop: spacing.xs },
  details: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
})
