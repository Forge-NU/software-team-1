import React from 'react'
import { ScrollView, Text, TouchableOpacity, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { crowdingLabel, noiseLabel, PostedCheckIn } from '../../lib/checkIn'
import { photoCount } from '../../lib/checkInPhotos'
import Badge from '../../components/Badge'
import PhotoStrip from '../../components/PhotoStrip'
import { createStyles, layout, radius, spacing, typography, useColors } from '../../theme'

interface ConfirmationStepProps {
  posted: PostedCheckIn
  /** From useProfile(), so a rename on the Profile screen shows up here. */
  displayName: string | null
  onViewSpot: () => void
  onBackToExplore: () => void
}

const firstWord = (s: string) => s.trim().split(/\s+/)[0]

export default function ConfirmationStep({
  posted,
  displayName,
  onViewSpot,
  onBackToExplore,
}: ConfirmationStepProps) {
  const colors = useColors()
  const styles = useStyles()
  const firstName = displayName ? firstWord(displayName) : null
  const extras = [posted.outlets ? 'Outlets available' : null, `${photoCount(posted.photos.length)} added`]
    .filter(Boolean)
    .join(' · ')

  return (
    <View style={styles.screen}>
      {/* Starts below the glass header (iOS 26) but scrolls up under it */}
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        <View style={[styles.card, styles.hero]}>
          <View style={styles.checkOuter}>
            <View style={styles.checkInner}>
              <Feather name="check" size={26} color={colors.primary} />
            </View>
          </View>
          <Text style={styles.thanks}>{firstName ? `Thanks, ${firstName}.` : 'Thanks!'}</Text>
          <Text style={styles.thanksSub}>Your update helps the next student find a spot.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{posted.location.name}</Text>
            <Badge label="Posted just now" />
          </View>
          <Text style={styles.line}>Posted just now{firstName ? ` · ${firstName} (you)` : ''}</Text>
          <Text style={styles.line}>Crowding: {crowdingLabel(posted.crowding)}</Text>
          <Text style={styles.line}>Noise: {noiseLabel(posted.noise)}</Text>
          {!!posted.note && <Text style={styles.line}>“{posted.note}”</Text>}
          <View style={[styles.rowBetween, styles.cardFooter]}>
            <Text style={styles.extras}>{extras}</Text>
            <Badge label="Live" />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Photos</Text>
            <Badge label={`${posted.photos.length} added`} />
          </View>
          <PhotoStrip photos={posted.photos} size={180} />
        </View>

        <View style={styles.actions}>
          {/* Secondary style, so they don't compete with the dark blue Check in button */}
          <TouchableOpacity
            onPress={onBackToExplore}
            activeOpacity={0.85}
            accessibilityRole="button"
            style={styles.actionButton}
          >
            <Text style={styles.actionText}>Back to Explore</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onViewSpot}
            activeOpacity={0.85}
            accessibilityRole="button"
            style={styles.actionButton}
          >
            <Text style={styles.actionText}>View my update at {firstWord(posted.location.name)}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: layout.screenPaddingHorizontal, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.xs,
    shadowColor: colors.shadow,
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  hero: { alignItems: 'center', paddingVertical: spacing.lg },
  checkOuter: {
    width: 84,
    height: 84,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkInner: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thanks: { ...typography.display, color: colors.textPrimary, marginTop: spacing.md },
  thanksSub: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center' },

  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle: { ...typography.bodyStrong, color: colors.textPrimary, flexShrink: 1 },
  line: { ...typography.bodySmall, color: colors.textPrimary },
  cardFooter: { marginTop: spacing.sm },
  extras: { ...typography.bodySmall, color: colors.textSecondary },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  actionButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 52,
    backgroundColor: colors.primaryLight,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  actionText: { ...typography.bodyStrong, color: colors.textOnPrimaryLight, textAlign: 'center' },
}))
