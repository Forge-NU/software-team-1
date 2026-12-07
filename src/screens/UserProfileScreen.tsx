import React, { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'

import AvatarViewer from '../components/profile/AvatarViewer'
import CheckInCard from '../components/profile/CheckInCard'
import FriendButton from '../components/friends/FriendButton'
import { Avatar } from '../components/ui'
import StatTiles from '../components/StatTiles'
import { getUserCheckIns, getUserProfile } from '../lib/friends'
import type { FeedCursor } from '../lib/posts'
import type { CheckIn, FriendStatus, PublicProfile } from '../types/profile'
import { colors, layout, radius, spacing, typography } from '../theme'

export interface UserProfileScreenProps {
  userId: string
  onOpenSpot: (locationId: number) => void
  /** Lets the route show the person's name in the header once it's known. */
  onLoaded?: (profile: PublicProfile) => void
}

const STATUS_NOTES: Partial<Record<FriendStatus, (name: string) => string>> = {
  requested: (name) => `Request sent. You’ll be friends once ${name} adds you back.`,
  incoming: (name) => `${name} wants to be friends.`,
}

// Moving into or out of 'friends' changes their friend count by one
function friendCountAfter(profile: PublicProfile, next: FriendStatus) {
  if (next === 'friends' && profile.status !== 'friends') return profile.friendCount + 1
  if (next !== 'friends' && profile.status === 'friends') return profile.friendCount - 1
  return profile.friendCount
}

export default function UserProfileScreen({ userId, onOpenSpot, onLoaded }: UserProfileScreenProps) {
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [viewingAvatar, setViewingAvatar] = useState(false)

  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [nextCursor, setNextCursor] = useState<FeedCursor | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const hasLoaded = useRef(false)

  const load = useCallback(
    async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
      if (showSpinner) setRefreshing(true)
      try {
        const [nextProfile, page] = await Promise.all([getUserProfile(userId), getUserCheckIns(userId)])
        setNotFound(nextProfile === null)
        setProfile(nextProfile)
        if (nextProfile) onLoaded?.(nextProfile)
        setCheckIns(page.checkIns)
        setNextCursor(page.nextCursor)
        setLoadFailed(false)
      } catch {
        if (!hasLoaded.current || showSpinner) setLoadFailed(true)
      } finally {
        hasLoaded.current = true
        setRefreshing(false)
      }
    },
    [userId, onLoaded],
  )

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await getUserCheckIns(userId, { cursor: nextCursor })
      setCheckIns((current) => [...current, ...page.checkIns])
      setNextCursor(page.nextCursor)
    } catch {
      // Scrolling to the end again retries
    } finally {
      setLoadingMore(false)
    }
  }

  const changeStatus = (next: FriendStatus) =>
    setProfile((current) => (current ? { ...current, status: next, friendCount: friendCountAfter(current, next) } : current))

  if (!profile) {
    return (
      <View style={styles.center}>
        {notFound ? (
          <>
            <Feather name="user-x" size={28} color={colors.textSecondary} />
            <Text style={styles.emptyTitle}>This account no longer exists</Text>
          </>
        ) : loadFailed && !refreshing ? (
          // No list yet, so there's nothing to pull down on: retry with a button instead
          <>
            <Text style={styles.errorText}>Couldn't load this profile.</Text>
            <Pressable
              style={styles.retryButton}
              onPress={() => load({ showSpinner: true })}
              accessibilityRole="button"
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={colors.primaryDark} />
        )}
      </View>
    )
  }

  const memberSince = new Date(profile.memberSince).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const note = STATUS_NOTES[profile.status]?.(profile.name)

  const header = (
    <View>
      <View style={styles.identity}>
        {/* Tap to see the picture full size. Just their initial has nothing to open. */}
        {profile.avatarUrl ? (
          <Pressable
            onPress={() => setViewingAvatar(true)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${profile.name}'s profile picture`}
            accessibilityHint="Opens it full screen"
          >
            <Avatar name={profile.name} uri={profile.avatarUrl} size={72} />
          </Pressable>
        ) : (
          <Avatar name={profile.name} uri={null} size={72} />
        )}
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={2}>
            {profile.name}
          </Text>
          <Text style={styles.since}>Member since {memberSince}</Text>
        </View>
      </View>

      <View style={styles.stats}>
        <StatTiles
          stats={[
            { label: profile.updateCount === 1 ? 'Update' : 'Updates', value: profile.updateCount },
            { label: profile.friendCount === 1 ? 'Friend' : 'Friends', value: profile.friendCount },
          ]}
        />
      </View>

      {profile.status !== 'self' && (
        <View style={styles.actionRow}>
          <FriendButton
            userId={profile.userId}
            name={profile.name}
            status={profile.status}
            onChange={changeStatus}
            size="full"
          />
        </View>
      )}
      {note && <Text style={styles.note}>{note}</Text>}

      <Text style={styles.sectionTitle}>Recent updates</Text>
      {loadFailed && <Text style={styles.errorText}>Couldn't refresh this profile. Pull down to try again.</Text>}
    </View>
  )

  return (
    <View style={styles.screen}>
      <FlatList
        style={styles.flex}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        data={checkIns}
        keyExtractor={(item) => item.postId}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View style={[styles.card, styles.empty]}>
            <Text style={styles.emptyTitle}>No updates yet</Text>
            <Text style={styles.emptyBody}>{profile.name} hasn’t checked in anywhere yet.</Text>
          </View>
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator style={styles.spinner} color={colors.primaryDark} /> : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshing={refreshing}
        onRefresh={() => load({ showSpinner: true })}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <CheckInCard checkIn={item} onPress={() => onOpenSpot(item.locationId)} />
        )}
      />
      <AvatarViewer
        name={profile.name}
        uri={viewingAvatar ? profile.avatarUrl : null}
        onClose={() => setViewingAvatar(false)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl * 2,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  spinner: { marginTop: spacing.md },
  separator: { height: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },

  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { ...typography.title, color: colors.textPrimary },
  since: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.xxs },
  stats: { marginTop: spacing.lg },
  actionRow: { flexDirection: 'row', marginTop: spacing.md },
  note: { ...typography.caption, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs },
  sectionTitle: { ...typography.heading, color: colors.textPrimary, marginTop: spacing.xl, marginBottom: spacing.sm },
  errorText: { ...typography.caption, color: colors.danger, marginBottom: spacing.xs, textAlign: 'center' },
  retryButton: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
  },
  retryText: { ...typography.bodyStrong, color: colors.primaryDark },

  empty: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  emptyTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  emptyBody: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xxs },
})
