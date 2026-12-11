import React, { useRef, useState } from 'react'
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as ImagePicker from 'expo-image-picker'
import { Feather } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MAX_CHECK_IN_PHOTOS, photoCount, type CheckInPhoto } from '../../lib/checkInPhotos'
import Button from '../../components/Button'
// The design system's full-width button (Figma "BtnBlock"); the older Button above is kept for "Allow camera"
import { Button as BlockButton } from '../../components/ui'
import PhotoStrip from '../../components/PhotoStrip'
import { useHeaderOverlap } from '../../hooks/useHeaderOverlap'
import { createStyles, layout, radius, spacing, typography, useColors } from '../../theme'

interface PhotoStepProps {
  spotName: string
  photos: CheckInPhoto[]
  onAdd: (photos: CheckInPhoto[]) => void
  onRemove: (uri: string) => void
  onNext: () => void
}

const toPhoto = (
  { uri, width, height, assetId }: CheckInPhoto,
  source: NonNullable<CheckInPhoto['source']>,
): CheckInPhoto => ({ uri, width, height, assetId, source })

export default function PhotoStep({ spotName, photos, onAdd, onRemove, onNext }: PhotoStepProps) {
  const colors = useColors()
  const styles = useStyles()
  const headerOverlap = useHeaderOverlap()
  const cameraRef = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [facing, setFacing] = useState<'back' | 'front'>('back')
  const [flash, setFlash] = useState<'off' | 'on'>('off')
  const [capturing, setCapturing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewUri, setPreviewUri] = useState<string | null>(null)
  // Undefined once the previewed photo is removed, which closes the preview.
  const preview = photos.find((p) => p.uri === previewUri)
  const full = photos.length >= MAX_CHECK_IN_PHOTOS

  const takePhoto = async () => {
    if (!cameraRef.current || capturing || full || preview) return
    setCapturing(true)
    setError(null)
    try {
      const pic = await cameraRef.current.takePictureAsync({ quality: 0.8 })
      if (pic) {
        onAdd([toPhoto(pic, 'camera')])
        // Show the shot right away, so it can be kept or retaken
        setPreviewUri(pic.uri)
      }
    } catch {
      setError("Couldn't take the photo. Try again or choose one from your library.")
    } finally {
      setCapturing(false)
    }
  }

  const pickFromLibrary = async () => {
    setError(null)
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: MAX_CHECK_IN_PHOTOS - photos.length,
    })
    if (!result.canceled) onAdd(result.assets.map((asset) => toPhoto(asset, 'library')))
  }

  const cameraReady = permission?.granted
  const canShoot = cameraReady && !capturing && !full && !preview

  const previewAction = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button">
      <Text style={styles.previewAction}>{label}</Text>
    </Pressable>
  )

  return (
    // Doesn't scroll, so pad below the glass header (iOS 26) and above the tab bar
    <SafeAreaView style={[styles.screen, { paddingTop: headerOverlap }]} edges={['bottom']}>
      <View style={styles.body}>
        <View style={styles.dots}>
          <View style={[styles.dot, styles.dotActive]} />
          <View style={styles.dot} />
        </View>

        <Text style={styles.step}>STEP 1 OF 2 · PHOTO</Text>
        <Text style={styles.spotName}>{spotName}</Text>
        <Text style={styles.hint}>Show the room and open seats. Avoid people’s faces.</Text>

        {/* Fills the space between the header text and the controls, centering the camera in it */}
        <View style={styles.cameraArea}>
          <View style={styles.viewfinder}>
            {cameraReady ? (
              <>
                <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} flash={flash} />
                <Text style={[styles.overlayLabel, styles.overlayTop]}>Room view</Text>
                <Pressable
                  onPress={() => setFlash((f) => (f === 'off' ? 'on' : 'off'))}
                  style={styles.overlayBottom}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={styles.overlayLabel}>Flash: {flash === 'off' ? 'Off' : 'On'}</Text>
                </Pressable>
              </>
            ) : permission === null ? (
              <ActivityIndicator color={colors.primaryDark} />
            ) : (
              <View style={styles.permission}>
                <Feather name="camera" size={28} color={colors.primary} />
                <Text style={styles.permissionText}>
                  Spotted needs your camera to take check-in photos. You can also choose one from your library.
                </Text>
                <Button label="Allow camera" onPress={requestPermission} />
              </View>
            )}
            {preview && (
              // Covers the camera (kept running, so going back to it is instant)
              <View style={StyleSheet.absoluteFill}>
                <Image source={{ uri: preview.uri }} style={StyleSheet.absoluteFill} accessibilityLabel="Selected photo" />
                <View style={styles.previewBar}>
                  {/* Retake removes the shot and goes back to the live camera; a library pick can only be removed */}
                  {previewAction(preview.source === 'camera' ? 'Retake' : 'Remove', () => onRemove(preview.uri))}
                  {previewAction('Use Photo', () => setPreviewUri(null))}
                </View>
              </View>
            )}
          </View>

          {photos.length > 0 && (
            <View style={styles.strip}>
              <PhotoStrip
                photos={photos}
                onRemove={onRemove}
                onPress={(uri) => setPreviewUri((current) => (current === uri ? null : uri))}
                selectedUri={previewUri}
                size={48}
              />
            </View>
          )}
          {error && <Text style={styles.error}>{error}</Text>}
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable
          style={[styles.sideButton, full && styles.disabled]}
          onPress={pickFromLibrary}
          disabled={full}
          accessibilityRole="button"
          accessibilityLabel="Choose from library"
        >
          <Feather name="image" size={24} color={colors.textPrimary} />
        </Pressable>

        <Pressable
          style={[styles.shutter, !canShoot && styles.disabled]}
          onPress={takePhoto}
          disabled={!canShoot}
          accessibilityRole="button"
          accessibilityLabel="Take photo"
        >
          <View style={styles.shutterInner}>
            {capturing && <ActivityIndicator color={colors.primaryDark} />}
          </View>
        </Pressable>

        <Pressable
          style={[styles.sideButton, !cameraReady && styles.disabled]}
          onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
          disabled={!cameraReady}
          accessibilityRole="button"
          accessibilityLabel="Flip camera"
        >
          <Feather name="refresh-cw" size={22} color={colors.textPrimary} />
        </Pressable>
      </View>
      <View style={styles.footer}>
        {photos.length > 0 ? (
          // Solid primary button, same look as the next step's "Post update"
          <BlockButton
            label={`Next · ${photoCount(photos.length)}`}
            accessibilityHint="Goes to the conditions step"
            onPress={() => {
              setPreviewUri(null)
              onNext()
            }}
          />
        ) : (
          <Text style={styles.caption}>Take or choose up to {MAX_CHECK_IN_PHOTOS} photos.</Text>
        )}
      </View>
    </SafeAreaView>
  )
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: layout.screenPaddingHorizontal },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: colors.primary },
  dotActive: { backgroundColor: colors.primary },
  step: { ...typography.label, color: colors.textSecondary, marginTop: spacing.md },
  spotName: { ...typography.display, color: colors.textPrimary, marginTop: spacing.xs },
  hint: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.xs },

  cameraArea: { flex: 1, justifyContent: 'center' },
  viewfinder: {
    aspectRatio: 1.1,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayLabel: { ...typography.caption, color: colors.textOnMedia, textShadowColor: colors.shadow, textShadowRadius: 4 },
  overlayTop: { position: 'absolute', top: spacing.sm },
  overlayBottom: { position: 'absolute', bottom: spacing.sm },
  previewBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  previewAction: { ...typography.bodyStrong, color: colors.textOnMedia },
  permission: { alignItems: 'center', gap: spacing.sm, padding: spacing.lg },
  permissionText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center' },
  strip: { marginTop: spacing.xs },
  error: { ...typography.caption, color: colors.danger, marginTop: spacing.xs },

  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingHorizontal + spacing.xs,
  },
  sideButton: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutter: {
    width: 80,
    height: 80,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  footer: { paddingHorizontal: layout.screenPaddingHorizontal, paddingVertical: spacing.md },
  caption: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
}))
