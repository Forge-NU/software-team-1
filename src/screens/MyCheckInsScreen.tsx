import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native'
import { SwipeToDelete } from '../components/SwipeToDelete'
import CheckInCard, { CHECK_IN_CARD_RADIUS } from '../components/profile/CheckInCard'
import { useProfile } from '../context/ProfileContext'
import { deletePost, type FeedCursor } from '../lib/posts'
import { getMyCheckIns } from '../lib/profile'
import type { CheckIn } from '../types/profile'
import { createStyles, layout, radius, spacing, typography, useColors } from '../theme'

export interface MyCheckInsScreenProps {
  onOpenSpot: (locationId: number) => void
  onFindSpot: () => void
}

/** Every check-in the user has posted, newest first, loading more as they scroll. */
export default function MyCheckInsScreen({ onOpenSpot, onFindSpot }: MyCheckInsScreenProps) {
  const colors = useColors()
  const styles = useStyles()
  const { profile, refresh: refreshProfile } = useProfile()
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [cursor, setCursor] = useState<FeedCursor | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Only the newest first-page load may update the list, in case a refresh overlaps it
  const requestId = useRef(0)

  const loadFirstPage = useCallback(
    async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
      const id = ++requestId.current
      if (showSpinner) setRefreshing(true)
      try {
        const page = await getMyCheckIns()
        if (id !== requestId.current) return
        setCheckIns(page.checkIns)
        setCursor(page.nextCursor)
        setLoadError(null)
      } catch {
        if (id === requestId.current) setLoadError("Couldn't load your check-ins. Pull down to try again.")
      } finally {
        if (id === requestId.current) {
          setLoaded(true)
          setRefreshing(false)
        }
      }
    },
    [profile?.userId],
  )

  // Loads once, and again on pull-to-refresh. Not on focus, so coming back from a spot
  // keeps the pages already loaded and the scroll position.
  useEffect(() => {
    setCheckIns([])
    setCursor(null)
    setLoaded(false)
    loadFirstPage()
  }, [loadFirstPage])

  const loadMore = async () => {
    if (!cursor || loadingMore || refreshing) return
    const id = requestId.current
    setLoadingMore(true)
    try {
      const page = await getMyCheckIns({ cursor })
      // A refresh started meanwhile replaces the list, so drop this page
      if (id !== requestId.current) return
      setCheckIns((current) => [...current, ...page.checkIns])
      setCursor(page.nextCursor)
      setLoadError(null)
    } catch {
      setLoadError("Couldn't load more check-ins. Scroll down to try again.")
    } finally {
      setLoadingMore(false)
    }
  }

  const deleteCheckIn = async (postId: string) => {
    await deletePost(Number(postId))
    setCheckIns((current) => current.filter((checkIn) => checkIn.postId !== postId))
    refreshProfile()
  }

  const empty = !loaded ? (
    <ActivityIndicator style={styles.spinner} color={colors.primaryDark} />
  ) : loadError ? null : (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>No check-ins yet</Text>
      <Text style={styles.emptyBody}>Check in at a spot to share how busy it is.</Text>
      <Pressable style={styles.button} onPress={onFindSpot}>
        <Text style={styles.buttonText}>Find a spot</Text>
      </Pressable>
    </View>
  )

  return (
    <FlatList
      style={styles.screen}
      // Starts below the glass header (iOS 26) but scrolls up under it
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      data={checkIns}
      keyExtractor={(item) => item.postId}
      ListHeaderComponent={loadError ? <Text style={styles.errorText}>{loadError}</Text> : undefined}
      ListEmptyComponent={empty ?? undefined}
      ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.spinner} color={colors.primaryDark} /> : undefined}
      refreshing={refreshing}
      onRefresh={() => loadFirstPage({ showSpinner: true })}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderItem={({ item }) => (
        <SwipeToDelete onDelete={() => deleteCheckIn(item.postId)} borderRadius={CHECK_IN_CARD_RADIUS}>
          <CheckInCard checkIn={item} onPress={() => onOpenSpot(item.locationId)} />
        </SwipeToDelete>
      )}
    />
  )
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  spinner: { marginVertical: spacing.lg },
  separator: { height: spacing.sm },
  errorText: { ...typography.caption, color: colors.danger, marginBottom: spacing.sm },
  empty: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
  },
  emptyTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  emptyBody: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xxs },
  button: {
    marginTop: spacing.md,
    backgroundColor: colors.primaryDark,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  buttonText: { ...typography.button, color: colors.textOnPrimary },
}))
