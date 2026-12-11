import React, { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { Feather } from '@expo/vector-icons'
import {
  CheckInPhoto,
  Crowding,
  CROWDING_OPTIONS,
  Noise,
  NOISE_OPTIONS,
} from '../../lib/checkIn'
import { photoCount } from '../../lib/checkInPhotos'
import { crowdTone } from '../../lib/spotFormat'
import PhotoStrip from '../../components/PhotoStrip'
import PhotoViewer, { type ViewerPhoto } from '../../components/spot/PhotoViewer'
import { CROWD_ICON, noiseIcon, useCrowdToneColors } from '../../components/SpotStatus'
import { useSpotStyles, type FeatherName } from '../../components/spot/styles'
import { createStyles, layout, radius, spacing, typography, useColors } from '../../theme'

const MAX_NOTE_LENGTH = 140
/** Thumbnail height: a bit bigger than the strip's default, so photos are easy to check */
const THUMB_SIZE = 104

interface DetailsStepProps {
  spotName: string
  photos: CheckInPhoto[]
  crowding: Crowding | null
  noise: Noise | null
  outlets: boolean
  note: string
  anonymous: boolean
  /** Called with null when the picked option is tapped again. */
  onCrowding: (v: Crowding | null) => void
  onNoise: (v: Noise | null) => void
  onOutlets: (v: boolean) => void
  onNote: (v: string) => void
  onAnonymous: (v: boolean) => void
  /** Goes back to the photo step to add or remove photos. */
  onEditPhotos: () => void
  onSubmit: () => void
  submitting: boolean
  progress: number
  submitError: string | null
}

/** A white card with an icon tile and title, like the spot page's sections. */
function Section({
  icon,
  title,
  answered,
  trailing,
  bare = false,
  children,
}: {
  icon: FeatherName
  title: string
  /** Required questions show "Required" until answered, then a check. */
  answered?: boolean
  trailing?: React.ReactNode
  /** No card: the content sits on the page, e.g. the crowd and noise pills. */
  bare?: boolean
  children: React.ReactNode
}) {
  const colors = useColors()
  const styles = useStyles()
  const spotStyles = useSpotStyles()
  return (
    <View style={bare ? styles.bareSection : styles.card}>
      <View style={styles.cardHeader}>
        <View style={spotStyles.iconTile}>
          <Feather name={icon} size={16} color={colors.primaryDark} />
        </View>
        <Text style={styles.cardTitle} accessibilityRole="header">
          {title}
        </Text>
        {answered !== undefined &&
          (answered ? (
            <Feather name="check-circle" size={18} color={colors.primaryDark} accessibilityLabel="Answered" />
          ) : (
            <Text style={styles.required}>Required</Text>
          ))}
        {trailing}
      </View>
      {children}
    </View>
  )
}

/**
 * One choice, as a pill like the crowd badge on spot cards. Crowding tints the picked pill with
 * its status color; noise stays brand blue, since only crowdedness gets status colors.
 */
function OptionPill({
  label,
  icon,
  selected,
  onPress,
  disabled,
  tone,
}: {
  label: string
  icon: FeatherName
  selected: boolean
  onPress: () => void
  disabled: boolean
  /** Crowd status color, shown as a dot and on the picked pill. */
  tone?: { fg: string; surface: string }
}) {
  const colors = useColors()
  const styles = useStyles()
  const fg = selected ? tone?.fg ?? colors.primaryDark : colors.textSecondary
  return (
    // A plain style array (no pressed callback), so the fill always applies
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      style={[
        styles.pill,
        selected && {
          backgroundColor: tone?.surface ?? colors.primaryLight,
          borderColor: tone?.fg ?? colors.primaryDark,
        },
      ]}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={selected ? 'Clears this answer' : undefined}
      accessibilityState={{ selected, disabled }}
    >
      {tone && <View style={[styles.dot, { backgroundColor: tone.fg }]} />}
      <Feather name={icon} size={16} color={fg} />
      <Text style={[styles.pillLabel, selected && { color: fg }]}>{label}</Text>
    </TouchableOpacity>
  )
}

export default function DetailsStep(props: DetailsStepProps) {
  const colors = useColors()
  const styles = useStyles()
  const spotStyles = useSpotStyles()
  const crowdToneColors = useCrowdToneColors()
  const {
    spotName, photos, crowding, noise, outlets, note, anonymous,
    onCrowding, onNoise, onOutlets, onNote, onAnonymous, onEditPhotos, onSubmit,
    submitting, progress, submitError,
  } = props

  // Which photo is open full screen, or null
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const viewerPhotos = useMemo<ViewerPhoto[]>(
    () => photos.map((p, i) => ({ photo_id: i, url: p.uri })),
    [photos],
  )

  const ready = crowding !== null && noise !== null
  const percent = Math.round(progress * 100)
  const buttonLabel = submitting
    ? `Posting… ${percent}%`
    : submitError
      ? 'Try again'
      : 'Post update'

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        // Starts below the glass header (iOS 26) but scrolls up under it
        contentInsetAdjustmentBehavior="automatic"
      >
        {/* Same header as the photo step, with the second dot filled */}
        <View style={styles.dots}>
          <View style={[styles.dot8, styles.dotActive]} />
          <View style={[styles.dot8, styles.dotActive]} />
        </View>
        <Text style={styles.step}>STEP 2 OF 2 · CONDITIONS</Text>
        <Text style={styles.spotName}>{spotName}</Text>
        <Text style={styles.hint}>Tell the next student what it’s like right now.</Text>

        <View style={styles.sections}>
          <Section
            icon="image"
            title={`${photoCount(photos.length)} added`}
            trailing={
              <Pressable
                onPress={onEditPhotos}
                disabled={submitting}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Edit photos"
                style={[styles.editLink, submitting && styles.disabled]}
              >
                <Feather name="edit-2" size={14} color={colors.primaryDark} />
                <Text style={styles.editText}>Edit</Text>
              </Pressable>
            }
          >
            <PhotoStrip
              photos={photos}
              size={THUMB_SIZE}
              onPress={(uri) => setPreviewIndex(photos.findIndex((p) => p.uri === uri))}
            />
            <Text style={styles.photoHint}>Tap a photo to preview it.</Text>
          </Section>

          <Section icon={CROWD_ICON} title="How crowded is it?" answered={crowding !== null} bare>
            <View style={styles.pills} accessibilityRole="radiogroup" accessibilityLabel="How crowded is it?">
              {CROWDING_OPTIONS.map((o) => (
                <OptionPill
                  key={o.value}
                  label={o.label}
                  icon={CROWD_ICON}
                  tone={crowdToneColors[crowdTone(o.dbId)]}
                  selected={o.value === crowding}
                  // Tapping the picked pill again clears it
                  onPress={() => onCrowding(o.value === crowding ? null : o.value)}
                  disabled={submitting}
                />
              ))}
            </View>
          </Section>

          <Section icon="volume-1" title="How noisy is it?" answered={noise !== null} bare>
            <View style={styles.pills} accessibilityRole="radiogroup" accessibilityLabel="How noisy is it?">
              {NOISE_OPTIONS.map((o) => (
                <OptionPill
                  key={o.value}
                  label={o.label}
                  icon={noiseIcon(o.dbId)}
                  selected={o.value === noise}
                  onPress={() => onNoise(o.value === noise ? null : o.value)}
                  disabled={submitting}
                />
              ))}
            </View>
          </Section>

          {/* Same zap icon as the Outlets stat on the spot page. A plain style array, not a
              pressed callback: the callback's styles were dropped, which stacked this row. */}
          <TouchableOpacity
            style={[styles.card, styles.toggleRow, outlets && styles.toggleRowOn]}
            onPress={() => onOutlets(!outlets)}
            disabled={submitting}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityLabel="Outlets available where you're sitting"
            accessibilityState={{ checked: outlets, disabled: submitting }}
          >
            <View style={[spotStyles.iconTile, outlets && styles.iconTileOn]}>
              <Feather name="zap" size={16} color={outlets ? colors.textOnPrimary : colors.primaryDark} />
            </View>
            <View style={styles.toggleText}>
              <Text style={styles.toggleTitle}>Outlets available</Text>
              <Text style={styles.toggleSub}>
                {outlets ? 'There’s a plug near your seat' : 'Tap if there’s a plug where you’re sitting'}
              </Text>
            </View>
            <View style={[styles.checkbox, outlets && styles.checkboxOn]}>
              {outlets && <Feather name="check" size={16} color={colors.textOnPrimary} />}
            </View>
          </TouchableOpacity>

          {/* Hides your name from everyone except your friends (enforced by the database) */}
          <TouchableOpacity
            style={[styles.card, styles.toggleRow, anonymous && styles.toggleRowOn]}
            onPress={() => onAnonymous(!anonymous)}
            disabled={submitting}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityLabel="Post anonymously. Only your friends can see your name."
            accessibilityState={{ checked: anonymous, disabled: submitting }}
          >
            <View style={[spotStyles.iconTile, anonymous && styles.iconTileOn]}>
              <Feather name="eye-off" size={16} color={anonymous ? colors.textOnPrimary : colors.primaryDark} />
            </View>
            <View style={styles.toggleText}>
              <Text style={styles.toggleTitle}>Post anonymously</Text>
              <Text style={styles.toggleSub}>
                {anonymous ? 'Only your friends will see your name' : 'Everyone sees your name'}
              </Text>
            </View>
            <View style={[styles.checkbox, anonymous && styles.checkboxOn]}>
              {anonymous && <Feather name="check" size={16} color={colors.textOnPrimary} />}
            </View>
          </TouchableOpacity>

          <Section
            icon="message-square"
            title="Add a note"
            trailing={<Text style={styles.optional}>Optional</Text>}
          >
            <TextInput
              value={note}
              onChangeText={onNote}
              placeholder="Seats open, just as reported."
              placeholderTextColor={colors.textSecondary}
              maxLength={MAX_NOTE_LENGTH}
              multiline
              editable={!submitting}
              style={styles.noteInput}
              accessibilityLabel="Note, optional"
            />
            <Text style={styles.counter}>
              {note.length}/{MAX_NOTE_LENGTH}
            </Text>
          </Section>
        </View>

        <View style={styles.footnoteRow}>
          <Feather name="clock" size={12} color={colors.textSecondary} />
          <Text style={styles.footnote}>Your name and update time will appear with this report.</Text>
        </View>

        {submitError && (
          <View style={styles.errorBox} accessibilityLiveRegion="polite">
            <Feather name="alert-circle" size={18} color={colors.danger} />
            <View style={styles.errorText}>
              <Text style={styles.errorTitle}>Couldn’t post your update</Text>
              <Text style={styles.errorBody}>
                {submitError} Your photos and answers are saved, so you can try again.
              </Text>
            </View>
          </View>
        )}

        {submitting && (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${percent}%` }]} />
          </View>
        )}

        {/* Same look as the spot page's Check in button */}
        <TouchableOpacity
          onPress={onSubmit}
          disabled={!ready || submitting}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready || submitting, busy: submitting }}
          style={[styles.postButton, (!ready || submitting) && styles.postButtonDisabled]}
        >
          {submitting && <ActivityIndicator size="small" color={colors.textOnPrimary} />}
          <Text style={styles.postButtonText}>{buttonLabel}</Text>
        </TouchableOpacity>
        {!ready && !submitting && (
          <Text style={styles.readyHint}>Pick how crowded and how noisy it is to post.</Text>
        )}
      </ScrollView>
      {/* Full screen, as in the spot's gallery: swipe between photos, pinch to zoom */}
      <PhotoViewer photos={viewerPhotos} startIndex={previewIndex} onClose={() => setPreviewIndex(null)} />
    </KeyboardAvoidingView>
  )
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: layout.screenPaddingHorizontal, paddingBottom: spacing.xl * 2 },

  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  dot8: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: colors.primary },
  dotActive: { backgroundColor: colors.primary },
  step: { ...typography.label, color: colors.textSecondary, marginTop: spacing.md },
  spotName: { ...typography.display, color: colors.textPrimary, marginTop: spacing.xs },
  hint: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.xs },

  sections: { gap: spacing.sm, marginTop: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  // Lines up with the cards' content and keeps the same space around it
  bareSection: { gap: spacing.sm, paddingVertical: spacing.xs },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.bodyStrong, color: colors.textPrimary, flex: 1 },
  required: { ...typography.caption, color: colors.textSecondary },
  optional: { ...typography.caption, color: colors.textSecondary },
  editLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, minHeight: 32 },
  editText: { ...typography.label, color: colors.primaryDark },
  photoHint: { ...typography.caption, color: colors.textSecondary },

  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    // Touch target
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    // Same border width picked or not, so pills don't shift
    borderWidth: 1.5,
    // The page is nearly white, so a pale border made white pills look see-through
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    // Lifts the pills off the page, like the spot page's status card
    shadowColor: colors.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  dot:{ width: 8, height: 8, borderRadius: radius.pill },
  // Same weight picked or not, so the pill's width doesn't change
  pillLabel: { ...typography.label, color: colors.textPrimary },
  disabled: { opacity: 0.5 },

  // Icon, text and checkbox on one line; the card turns light blue when checked
  toggleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  toggleRowOn: { backgroundColor: colors.primaryLight, borderColor: colors.primaryDark },
  iconTileOn: { backgroundColor: colors.primaryDark },
  toggleText: { flex: 1, gap: 2 },
  toggleTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  toggleSub: { ...typography.caption, color: colors.textSecondary },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },

  noteInput: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  counter: { ...typography.small, color: colors.textSecondary, textAlign: 'right', marginTop: -spacing.xxs },

  footnoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  footnote: { ...typography.caption, color: colors.textSecondary, flexShrink: 1 },

  errorBox: {
    flexDirection: 'row',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
  },
  errorText: { flex: 1 },
  errorTitle: { ...typography.label, color: colors.danger },
  errorBody: { ...typography.bodySmall, color: colors.textPrimary, marginTop: spacing.xxs },

  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  progressFill: { height: '100%', backgroundColor: colors.primaryDark },
  postButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primaryDark,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
  },
  postButtonDisabled: { opacity: 0.5 },
  postButtonText: { ...typography.bodyStrong, color: colors.textOnPrimary },
  readyHint: { ...typography.caption, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs },
}))
