import React from 'react'
import { Pressable, Text, View } from 'react-native'

import { createStyles, radius, spacing, typography } from '../theme'

export interface Stat {
  label: string
  /** Null shows a dash, e.g. while a count couldn't load. */
  value: number | null
  onPress?: () => void
  /** A small pill in the corner, e.g. "2 new". */
  badge?: string | null
}

/**
 * A row of counts, like "12 Updates · 4 Friends". Tiles with onPress are tappable.
 * `compact` puts the number and label on one line, for slim headers.
 */
export default function StatTiles({ stats, compact = false }: { stats: Stat[]; compact?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.row}>
      {stats.map((stat) => (
        <Pressable
          key={stat.label}
          onPress={stat.onPress}
          disabled={!stat.onPress}
          accessibilityRole={stat.onPress ? 'button' : 'text'}
          accessibilityLabel={`${stat.value ?? 'Unknown'} ${stat.label}${stat.badge ? `, ${stat.badge}` : ''}`}
          style={[styles.tile, compact && styles.compactTile]}
          className="active:opacity-70"
        >
          <Text style={compact ? styles.compactValue : styles.value}>{stat.value ?? '–'}</Text>
          <Text style={styles.label}>{stat.label}</Text>
          {stat.badge && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{stat.badge}</Text>
            </View>
          )}
        </Pressable>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  row: { flexDirection: 'row', gap: spacing.xs },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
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
  compactTile: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: spacing.xs, paddingVertical: spacing.xs },
  value: { ...typography.title, color: colors.textPrimary },
  compactValue: { ...typography.heading, color: colors.textPrimary },
  label: { ...typography.caption, color: colors.textSecondary },
  badge: {
    position: 'absolute',
    top: spacing.xxs,
    right: spacing.xxs,
    backgroundColor: colors.primaryDark,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  badgeText: { ...typography.tag, color: colors.textOnPrimary },
}))
