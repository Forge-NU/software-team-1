import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { crowdingLabel, noiseLabel, PostedCheckIn } from '../../lib/checkIn'
import { photoCount } from '../../lib/checkInPhotos'
import Badge from '../../components/Badge'
import PhotoStrip from '../../components/PhotoStrip'
import { Button } from '@/components/ui'
import { colors, layout, radius, spacing, typography } from '../../theme'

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
  const firstName = displayName ? firstWord(displayName) : null
  const extras = [posted.outlets ? 'Outlets available' : null, `${photoCount(posted.photos.length)} added`]
    .filter(Boolean)
    .join(' · ')

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.checkOuter}>
            <View style={styles.checkInner}>
              <Feather name="check" size={28} color={colors.primaryDark} />
            </View>
          </View>
          <Text style={styles.thanks}>
            {firstName ? `Thanks, ${firstName}!` : 'Thanks!'}
          </Text>
          <Text style={styles.thanksSub}>Your update is live for everyone nearby.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{posted.location.name}</Text>
            <Badge label="Posted just now" />
          </View>
          <Text style={styles.line}>{crowdingLabel(posted.crowding)}</Text>
          <Text style={styles.line}>{noiseLabel(posted.noise)}</Text>
          {extras ? <Text style={[styles.extras, styles.cardFooter]}>{extras}</Text> : null}
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Photos</Text>
            <Badge label={`${posted.photos.length} added`} />
          </View>
          <PhotoStrip photos={posted.photos} size={180} />
        </View>

        <View style={styles.actions}>
          <Button
            label="Back to Explore"
            variant="outline"
            onPress={onBackToExplore}
            className="flex-1"
          />
          <Button
            label={`View my update at ${firstWord(posted.location.name)}`}
            onPress={onViewSpot}
            className="flex-1"
          />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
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
})
