import type { ReactNode } from 'react'
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, layout, spacing, typography } from '../theme'

/**
 * A simple skyline drawn from blocks, standing in until design sends the illustration.
 * Each building: width, height, and an optional roof (a narrower block on top).
 */
const SKYLINE: { w: number; h: number; roof?: { w: number; h: number } }[] = [
  { w: 22, h: 34 },
  { w: 30, h: 56, roof: { w: 10, h: 14 } },
  { w: 18, h: 40 },
  { w: 26, h: 72, roof: { w: 6, h: 22 } },
  { w: 34, h: 46 },
  { w: 20, h: 60 },
  { w: 40, h: 38, roof: { w: 18, h: 12 } },
  { w: 24, h: 52 },
]

/** Taller than any pull-down, so the band's color reaches the top of the screen. */
const OVERSCROLL_FILL = 1000

/**
 * Where the band's content (the "Spotted" row) starts: a little into the status bar's padding,
 * so the wordmark sits at the same height on every tab.
 */
export function bandContentTop(safeTop: number): number {
  return Math.max(safeTop - spacing.md, 0)
}

interface BrandBandProps {
  /** Buttons on the right of the wordmark. */
  actions?: ReactNode
  /** Content under the wordmark row. */
  children?: ReactNode
  /** Drawn behind the content, e.g. Saved's photo fan. Defaults to the skyline; null for none. */
  decoration?: ReactNode
  /** e.g. paddingBottom or backgroundColor. */
  style?: StyleProp<ViewStyle>
  /**
   * band (default): a solid band with a rounded corner and the skyline, as on Profile and Saved.
   * fade: no edge; the color fades into the page background, with a big title and the paw on the right (Feed).
   */
  variant?: 'band' | 'fade'
  /** The big title in the fade variant, e.g. the tab's name. Defaults to "Spotted". */
  title?: string
}

/**
 * The header band at the top of a tab (Profile, Saved, Feed): "Spotted" wordmark with the paw over a
 * skyline, or the fade variant (Feed). It draws under the status bar, so use it at the top of a ScrollView without automatic insets.
 */
function Skyline() {
  return (
    <View style={styles.skyline}>
      {SKYLINE.map((b, i) => (
        <View key={i} style={styles.building}>
          {b.roof && <View style={[styles.buildingBlock, { width: b.roof.w, height: b.roof.h }]} />}
          <View style={[styles.buildingBlock, { width: b.w, height: b.h }]} />
        </View>
      ))}
    </View>
  )
}

export function BrandBand({ actions, children, decoration, style, variant = 'band', title = 'Spotted' }: BrandBandProps) {
  const { top } = useSafeAreaInsets()
  const fade = variant === 'fade'
  const bandStyle = StyleSheet.flatten([
    styles.band,
    fade && styles.fadeBand,
    { paddingTop: bandContentTop(top) },
    style,
  ])
  // The fade starts from the brand blue, so pulling down shows that color above it
  const overscrollColor = fade ? colors.primary : bandStyle?.backgroundColor
  const shownDecoration = decoration === undefined ? (fade ? null : <Skyline />) : decoration

  return (
    <>
      {/* Fills the space above the band when you pull down */}
      <View pointerEvents="none" style={[styles.overscroll, { backgroundColor: overscrollColor }]} />
      <View style={bandStyle}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {shownDecoration}
        </View>
        {fade ? (
          // Big title on the left, paw on the far right
          <View style={styles.row}>
            <Text style={styles.wordmarkLarge} accessibilityRole="header">
              {title}
            </Text>
            <View style={styles.actions}>
              {actions}
              <MaterialCommunityIcons
                name="paw"
                size={44}
                color={colors.textPrimary}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </View>
          </View>
        ) : (
          <View style={styles.row}>
            <View style={styles.wordmark} accessible accessibilityRole="header" accessibilityLabel="Spotted">
              <Text style={styles.wordmarkText}>Spotted</Text>
              <MaterialCommunityIcons name="paw" size={22} color={colors.textPrimary} />
            </View>
            {actions && <View style={styles.actions}>{actions}</View>}
          </View>
        )}
        {children}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  band: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingBottom: spacing.lg,
    borderBottomRightRadius: 48,
    overflow: 'hidden',
  },
  // From the brand blue at the top, through the light blue, to the page background at the bottom, so there's no edge
  fadeBand: {
    backgroundColor: 'transparent',
    backgroundImage: `linear-gradient(to bottom, ${colors.primary}, ${colors.primaryLight} 70%, ${colors.background})`,
    borderBottomRightRadius: 0,
    overflow: 'visible',
  },
  overscroll: { position: 'absolute', top: -OVERSCROLL_FILL, left: 0, right: 0, height: OVERSCROLL_FILL },
  skyline: {
    position: 'absolute',
    right: spacing.lg,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
  },
  building: { alignItems: 'center' },
  buildingBlock: { backgroundColor: colors.primary, opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  wordmarkText: { ...typography.display, color: colors.textPrimary },
  wordmarkLarge: { ...typography.display, fontSize: 44, lineHeight: 52, color: colors.textPrimary },
})
