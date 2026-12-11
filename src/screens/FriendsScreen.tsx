import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'

import UserRow from '../components/friends/UserRow'
import { getFriendRequests, getFriends, MIN_SEARCH_LENGTH, searchUsers } from '../lib/friends'
import type { FriendStatus, UserSummary } from '../types/profile'
import { createStyles, layout, radius, spacing, typography, useColors } from '../theme'

export interface FriendsScreenProps {
  onOpenUser: (userId: string) => void
  /** Focus the search box on open, e.g. from the Profile header's add-friend button. */
  autoFocusSearch?: boolean
}

const withStatus = (users: UserSummary[], userId: string, status: FriendStatus) =>
  users.map((u) => (u.userId === userId ? { ...u, status } : u))

/** Debounced people search. `refreshKey` re-runs the current query, e.g. on focus. */
function useUserSearch(query: string, refreshKey: number) {
  const [results, setResults] = useState<UserSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const text = query.trim()
    let cancelled = false

    if (text.length < MIN_SEARCH_LENGTH) {
      setResults([])
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const users = await searchUsers(text)
        if (!cancelled) {
          setResults(users)
          setError(null)
        }
      } catch (err) {
        console.error('People search failed:', err)
        if (!cancelled) setError("Couldn't search right now. Check your connection and try again.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 300)

    // Ignore results from an outdated search
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, refreshKey, retryCount])

  return { results, setResults, loading, error, retry: () => setRetryCount((n) => n + 1) }
}

export default function FriendsScreen({ onOpenUser, autoFocusSearch = false }: FriendsScreenProps) {
  const colors = useColors()
  const styles = useStyles()
  const [query, setQuery] = useState('')
  const [focusCount, setFocusCount] = useState(0)
  const search = useUserSearch(query, focusCount)

  const [requests, setRequests] = useState<UserSummary[]>([])
  const [friends, setFriends] = useState<UserSummary[]>([])
  const [loaded, setLoaded] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const hasLoaded = useRef(false)

  const loadLists = useCallback(async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
    if (showSpinner) setRefreshing(true)
    try {
      const [nextRequests, nextFriends] = await Promise.all([getFriendRequests(), getFriends()])
      setRequests(nextRequests)
      setFriends(nextFriends)
      setLoadError(null)
    } catch {
      // A quiet refresh keeps the old lists; only say so if nothing is shown or the user asked
      if (!hasLoaded.current || showSpinner) setLoadError("Couldn't load your friends. Pull down to try again.")
    } finally {
      hasLoaded.current = true
      setLoaded(true)
      setRefreshing(false)
    }
  }, [])

  // Coming back from someone's profile may have changed a status, so reload everything
  const isFirstFocus = useRef(true)
  useFocusEffect(
    useCallback(() => {
      loadLists()
      if (isFirstFocus.current) isFirstFocus.current = false
      else setFocusCount((n) => n + 1)
    }, [loadLists]),
  )

  const changeStatus = (userId: string, next: FriendStatus) => {
    search.setResults((users) => withStatus(users, userId, next))
    setRequests((users) => withStatus(users, userId, next))
    setFriends((users) => withStatus(users, userId, next))
  }

  // After a save, sort the person into the right list (e.g. an accepted request becomes a friend)
  const onSaved = () => loadLists()

  const searching = query.trim().length > 0

  const row = (user: UserSummary) => (
    <UserRow key={user.userId} user={user} onPress={onOpenUser} onStatusChange={changeStatus} onSaved={onSaved} />
  )

  const renderSearch = () => {
    if (query.trim().length < MIN_SEARCH_LENGTH) {
      return <Text style={styles.hint}>Keep typing to search by name.</Text>
    }
    if (search.error) {
      return (
        <View style={styles.emptyState}>
          <Feather name="wifi-off" size={28} color={colors.textSecondary} />
          <Text style={styles.emptyTitle}>Search unavailable</Text>
          <Text style={styles.emptyBody}>{search.error}</Text>
          <Pressable style={styles.retryButton} onPress={search.retry} accessibilityRole="button">
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      )
    }
    if (search.loading && search.results.length === 0) {
      return <ActivityIndicator style={styles.spinner} color={colors.primaryDark} />
    }
    if (search.results.length === 0) {
      return (
        <View style={styles.emptyState}>
          <Feather name="search" size={28} color={colors.textSecondary} />
          <Text style={styles.emptyTitle}>No one found</Text>
          <Text style={styles.emptyBody}>No one named “{query.trim()}” yet. Check the spelling or try their first name.</Text>
        </View>
      )
    }
    return <View style={styles.list}>{search.results.map(row)}</View>
  }

  const renderLists = () => {
    if (!loaded) return <ActivityIndicator style={styles.spinner} color={colors.primaryDark} />
    if (loadError) return <Text style={styles.errorText}>{loadError}</Text>
    return (
      <>
        {requests.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Requests ({requests.length})</Text>
            <View style={styles.list}>{requests.map(row)}</View>
          </>
        )}

        <Text style={styles.sectionTitle}>Friends ({friends.length})</Text>
        {friends.length > 0 ? (
          <View style={styles.list}>{friends.map(row)}</View>
        ) : (
          <View style={[styles.card, styles.emptyState]}>
            <Feather name="users" size={28} color={colors.textSecondary} />
            <Text style={styles.emptyTitle}>No friends yet</Text>
            <Text style={styles.emptyBody}>
              Search for classmates by name above. Once you’ve both added each other, you’re friends.
            </Text>
          </View>
        )}
      </>
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      // Always mounted: adding or removing it rebuilds the scroll view, which drops the search box's focus
      refreshControl={
        <RefreshControl
          refreshing={!searching && refreshing}
          onRefresh={() => (searching ? search.retry() : loadLists({ showSpinner: true }))}
        />
      }
    >
      <View style={styles.searchBox}>
        <Feather name="search" size={18} color={colors.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search people by name"
          placeholderTextColor={colors.textPlaceholder}
          autoFocus={autoFocusSearch}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={styles.searchInput}
          accessibilityLabel="Search people by name"
        />
        {search.loading && <ActivityIndicator size="small" color={colors.textSecondary} />}
      </View>

      {searching ? renderSearch() : renderLists()}
    </ScrollView>
  )
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.lg,
  },
  searchInput: { ...typography.body, flex: 1, color: colors.textPrimary, paddingVertical: spacing.xxs },
  sectionTitle: { ...typography.heading, color: colors.textPrimary, marginBottom: spacing.sm },
  list: { gap: spacing.xs, marginBottom: spacing.xl },
  hint: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.md },
  spinner: { marginTop: spacing.xl },
  errorText: { ...typography.caption, color: colors.danger },
  emptyState: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.md, gap: spacing.xs },
  emptyTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  emptyBody: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center' },
  retryButton: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
  },
  retryText: { ...typography.bodyStrong, color: colors.primaryDark },
}))
