import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SwipeToDelete } from '../components/SwipeToDelete'
import CheckInCard, { CHECK_IN_CARD_RADIUS } from '../components/profile/CheckInCard'
import { deletePost } from '../lib/posts'
import { getMyCheckIns, MAX_BIO_LENGTH, MAX_NAME_LENGTH, signOut } from '../lib/profile'
import type { CheckIn } from '../types/profile'
import { useProfile } from '../context/ProfileContext'
import { colors, layout, radius, spacing, typography } from '../theme'

/** How many check-ins Recent Activity shows; "See all" has the rest. */
const RECENT_COUNT = 3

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

function Skyline() {
  return (
    <View style={styles.skyline} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {SKYLINE.map((b, i) => (
        <View key={i} style={styles.building}>
          {b.roof && <View style={[styles.buildingBlock, { width: b.roof.w, height: b.roof.h }]} />}
          <View style={[styles.buildingBlock, { width: b.w, height: b.h }]} />
        </View>
      ))}
    </View>
  )
}

/**
 * Navigation is passed in as callbacks so this screen works with whatever
 * navigator F-1's app shell uses. The bottom tab bar also belongs to F-1.
 */
export interface ProfileScreenProps {
  onOpenSpot: (locationId: number) => void
  onOpenSettings: () => void
  onSeeAllCheckIns: () => void
  /** Your friends and requests. */
  onOpenFriends: () => void
  /** The same screen, with the search box focused. */
  onFindFriends: () => void
  onFindSpot: () => void
  onSignedOut: () => void
}

export default function ProfileScreen({
  onOpenSpot,
  onOpenSettings,
  onSeeAllCheckIns,
  onOpenFriends,
  onFindFriends,
  onFindSpot,
  onSignedOut,
}: ProfileScreenProps) {
  const { top, bottom } = useSafeAreaInsets()
  // iOS screens run under the glass tab bar (included in the safe area); Android's end above it
  const tabBarOverlap = Platform.OS === 'ios' ? bottom : 0
  const {
    profile,
    loading: profileLoading,
    refresh: refreshProfile,
    setDisplayName,
    setBio,
    setAvatar,
    removeAvatar,
  } = useProfile()
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  // `loaded` drives the first-load spinner; the ref lets `load` read it without changing identity
  const [loaded, setLoaded] = useState(false)
  const hasLoaded = useRef(false)
  // Only for pull-to-refresh. Focus refreshes run quietly behind the last loaded list.
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  const [editingBio, setEditingBio] = useState(false)
  const [draftBio, setDraftBio] = useState('')
  const [savingBio, setSavingBio] = useState(false)
  const [bioError, setBioError] = useState<string | null>(null)

  const [savingAvatar, setSavingAvatar] = useState(false)

  // A different account must never see the previous one's updates
  useEffect(() => {
    setCheckIns([])
    hasLoaded.current = false
    setLoaded(false)
    setLoadError(null)
    setEditingName(false)
    setEditingBio(false)
  }, [profile?.userId])

  const load = useCallback(
    async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
      if (!profile) return
      if (showSpinner) setRefreshing(true)
      try {
        const [page] = await Promise.all([
          getMyCheckIns({ limit: RECENT_COUNT }),
          // The stats card counts every check-in, so refresh it with the list
          showSpinner ? refreshProfile() : undefined,
        ])
        setCheckIns(page.checkIns)
        setLoadError(null)
      } catch {
        // A quiet refresh keeps the old list; only say so if nothing is shown or the user asked
        if (!hasLoaded.current || showSpinner) {
          setLoadError("Couldn't load your check-ins. Pull down to try again.")
        }
      } finally {
        hasLoaded.current = true
        setLoaded(true)
        setRefreshing(false)
      }
    },
    [profile?.userId, refreshProfile],
  )

  // Reload whenever the tab regains focus
  useFocusEffect(
    useCallback(() => {
      load()
      refreshProfile()
    }, [load, refreshProfile]),
  )

  // Reload so the next check-in moves up and the stats drop by one
  const deleteCheckIn = async (postId: string) => {
    await deletePost(Number(postId))
    setCheckIns((current) => current.filter((checkIn) => checkIn.postId !== postId))
    load()
    refreshProfile()
  }

  const startEditingName = () => {
    setDraftName(profile?.displayName ?? '')
    setNameError(null)
    setEditingName(true)
  }

  const saveName = async () => {
    setSavingName(true)
    setNameError(null)
    try {
      await setDisplayName(draftName)
      setEditingName(false)
    } catch (e: any) {
      setNameError(e?.message ?? "Couldn't save your name. Try again.")
    } finally {
      setSavingName(false)
    }
  }

  const startEditingBio = () => {
    setDraftBio(profile?.bio ?? '')
    setBioError(null)
    setEditingBio(true)
  }

  const saveBio = async () => {
    setSavingBio(true)
    setBioError(null)
    try {
      await setBio(draftBio)
      setEditingBio(false)
    } catch (e: any) {
      setBioError(e?.message ?? "Couldn't save About Me. Try again.")
    } finally {
      setSavingBio(false)
    }
  }

  // Runs a profile picture change with a spinner over the avatar; the old picture stays if it fails
  const updateAvatar = async (change: () => Promise<void>) => {
    setSavingAvatar(true)
    try {
      await change()
    } catch (e: any) {
      Alert.alert("Couldn't update your profile picture", e?.message ?? 'Check your connection and try again.')
    } finally {
      setSavingAvatar(false)
    }
  }

  const pickAvatar = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    const uri = !result.canceled ? result.assets[0]?.uri : undefined
    if (uri) await updateAvatar(() => setAvatar(uri))
  }

  const changeAvatar = () => {
    if (!profile?.avatarUrl) {
      pickAvatar()
      return
    }
    Alert.alert('Profile picture', undefined, [
      { text: 'Choose photo', onPress: pickAvatar },
      { text: 'Remove photo', style: 'destructive', onPress: () => updateAvatar(removeAvatar) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  const confirmSignOut = () => {
    Alert.alert('Sign out of Spotted?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut()
            onSignedOut()
          } catch {
            Alert.alert("Couldn't sign out", 'Check your connection and try again.')
          }
        },
      },
    ])
  }

  if (profileLoading || !profile) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primaryDark} />
      </View>
    )
  }

  const stats = [
    { icon: 'bookmark' as const, value: profile.savedCount, label: 'Spots Saved' },
    { icon: 'check-circle' as const, value: profile.checkInCount, label: 'Check-Ins' },
    { icon: 'arrow-up' as const, value: profile.upvoteTotal, label: 'Upvotes' },
  ]

  return (
    <ScrollView
      style={styles.screen}
      // The band draws under the status bar, so insets are added by hand instead of "automatic"
      contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + tabBarOverlap }]}
      scrollIndicatorInsets={{ bottom: tabBarOverlap }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => load({ showSpinner: true })}
          tintColor={colors.primaryDark}
          // Below the status bar, since this screen draws under it
          progressViewOffset={top}
        />
      }
    >
      {/* Header band. The skyline illustration goes here once design sends it. */}
      <View style={[styles.band, { paddingTop: top + spacing.sm }]}>
        <Skyline />
        <View style={styles.bandRow}>
          <View style={styles.wordmark} accessible accessibilityRole="header" accessibilityLabel="Spotted">
            <Text style={styles.wordmarkText}>Spotted</Text>
            <MaterialCommunityIcons name="paw" size={22} color={colors.textPrimary} />
          </View>
          <View style={styles.bandActions}>
            <Pressable
              onPress={onFindFriends}
              style={styles.gear}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel="Find friends"
            >
              <Feather name="user-plus" size={22} color={colors.primaryDark} />
            </Pressable>
            <Pressable
              onPress={onOpenSettings}
              style={styles.gear}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Feather name="settings" size={22} color={colors.primaryDark} />
            </Pressable>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        {/* Your picture, or the Spotted logo until you choose one. Tap to change it. */}
        <Pressable
          onPress={changeAvatar}
          disabled={savingAvatar || !profile}
          style={styles.avatar}
          accessibilityRole="button"
          accessibilityLabel={profile?.avatarUrl ? 'Change profile picture' : 'Add a profile picture'}
          accessibilityState={{ busy: savingAvatar, disabled: savingAvatar || !profile }}
        >
          {profile?.avatarUrl ? (
            <Image source={{ uri: profile.avatarUrl }} style={styles.avatarPhoto} resizeMode="cover" />
          ) : (
            <Image source={require('../../assets/logo.png')} style={styles.avatarImage} resizeMode="contain" />
          )}
          {savingAvatar ? (
            <View style={styles.avatarBusy}>
              <ActivityIndicator color={colors.surface} />
            </View>
          ) : null}
          <View style={styles.avatarBadge} pointerEvents="none">
            <Feather name="camera" size={16} color={colors.primaryDark} />
          </View>
        </Pressable>

        {editingName ? (
          <View style={styles.nameEdit}>
            <TextInput
              value={draftName}
              onChangeText={setDraftName}
              maxLength={MAX_NAME_LENGTH}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={saveName}
              style={styles.input}
              accessibilityLabel="Display name"
            />
            {nameError && <Text style={styles.errorText}>{nameError}</Text>}
            <View style={styles.editActions}>
              <Pressable onPress={() => setEditingName(false)} disabled={savingName} hitSlop={8}>
                <Text style={styles.linkMuted}>Cancel</Text>
              </Pressable>
              <Pressable onPress={saveName} disabled={savingName} hitSlop={8}>
                <Text style={styles.link}>{savingName ? 'Saving…' : 'Save name'}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {profile.displayName || 'Add your name'}
            </Text>
            <Pressable
              onPress={startEditingName}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Edit name"
            >
              <Feather name="edit-2" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        )}
        {profile.school && <Text style={styles.school}>{profile.school}</Text>}
        {profile.email && (
          <View style={styles.emailRow}>
            <Feather name="mail" size={15} color={colors.textSecondary} />
            <Text style={styles.email}>{profile.email}</Text>
          </View>
        )}

        <View style={[styles.card, styles.stats]}>
          {stats.map((stat, i) => (
            <View
              key={stat.label}
              style={[styles.stat, i === 1 && styles.statMiddle]}
              accessible
              accessibilityLabel={`${stat.value ?? 'Unknown'} ${stat.label}`}
            >
              <Feather name={stat.icon} size={20} color={colors.primaryDark} />
              <View>
                <Text style={styles.statValue}>{stat.value ?? '–'}</Text>
                <Text style={styles.statLabel}>{stat.label}</Text>
              </View>
            </View>
          ))}
        </View>

        <Pressable
          style={[styles.card, styles.friendsRow]}
          onPress={onOpenFriends}
          accessibilityRole="button"
          accessibilityLabel={`${profile.friendCount ?? 'Unknown'} friends${
            profile.requestCount ? `, ${profile.requestCount} new` : ''
          }`}
        >
          <View style={styles.friendsLeft}>
            <Feather name="users" size={20} color={colors.primaryDark} />
            <View>
              <Text style={styles.statValue}>{profile.friendCount ?? '–'}</Text>
              <Text style={styles.statLabel}>{profile.friendCount === 1 ? 'Friend' : 'Friends'}</Text>
            </View>
          </View>
          <View style={styles.friendsRight}>
            {!!profile.requestCount && (
              <View style={styles.requestBadge}>
                <Text style={styles.requestBadgeText}>{profile.requestCount} new</Text>
              </View>
            )}
            <Feather name="chevron-right" size={20} color={colors.textSecondary} />
          </View>
        </Pressable>

        <View style={styles.about}>
          <View style={styles.aboutHeader}>
            <Text style={styles.aboutTitle}>About Me</Text>
            {!editingBio && (
              <Pressable
                onPress={startEditingBio}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Edit About Me"
              >
                <Feather name="edit-2" size={16} color={colors.primaryDark} />
              </Pressable>
            )}
          </View>
          {editingBio ? (
            <View>
              <TextInput
                value={draftBio}
                onChangeText={setDraftBio}
                maxLength={MAX_BIO_LENGTH}
                multiline
                autoFocus
                placeholder="What do you study, and where do you like to work?"
                placeholderTextColor={colors.textPlaceholder}
                style={[styles.input, styles.bioInput]}
                accessibilityLabel="About Me"
              />
              <Text style={styles.counter}>
                {draftBio.length}/{MAX_BIO_LENGTH}
              </Text>
              {bioError && <Text style={styles.errorText}>{bioError}</Text>}
              <View style={styles.editActions}>
                <Pressable onPress={() => setEditingBio(false)} disabled={savingBio} hitSlop={8}>
                  <Text style={styles.linkMuted}>Cancel</Text>
                </Pressable>
                <Pressable onPress={saveBio} disabled={savingBio} hitSlop={8}>
                  <Text style={styles.link}>{savingBio ? 'Saving…' : 'Save'}</Text>
                </Pressable>
              </View>
            </View>
          ) : profile.bio ? (
            <Text style={styles.bio}>{profile.bio}</Text>
          ) : (
            <Text style={styles.bioEmpty}>Add a few words about yourself.</Text>
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          {checkIns.length > 0 && (
            <Pressable onPress={onSeeAllCheckIns} hitSlop={10} accessibilityRole="button">
              <Text style={styles.seeAll}>See all →</Text>
            </Pressable>
          )}
        </View>
        {loadError && <Text style={styles.errorText}>{loadError}</Text>}

        {!loaded ? (
          <ActivityIndicator style={styles.spinner} color={colors.primaryDark} />
        ) : checkIns.length > 0 ? (
          <View style={styles.list}>
            {checkIns.map((item) => (
              <SwipeToDelete
                key={item.postId}
                onDelete={() => deleteCheckIn(item.postId)}
                borderRadius={CHECK_IN_CARD_RADIUS}
              >
                <CheckInCard checkIn={item} onPress={() => onOpenSpot(item.locationId)} />
              </SwipeToDelete>
            ))}
          </View>
        ) : loadError ? null : (
          <View style={[styles.card, styles.empty]}>
            <Text style={styles.emptyTitle}>No check-ins yet</Text>
            <Text style={styles.emptyBody}>
              Check in at a spot to share how busy it is. Your check-ins will show up here.
            </Text>
            <Pressable style={styles.button} onPress={onFindSpot}>
              <Text style={styles.buttonText}>Find a spot</Text>
            </Pressable>
          </View>
        )}

        <Pressable style={[styles.card, styles.signOut]} onPress={confirmSignOut} accessibilityRole="button">
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const AVATAR_SIZE = 112
const AVATAR_BORDER = 5

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  spinner: { marginTop: spacing.xl },

  band: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingBottom: AVATAR_SIZE / 2 + spacing.lg,
    borderBottomRightRadius: 48,
    overflow: 'hidden',
  },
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
  bandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bandActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  wordmarkText: { ...typography.display, color: colors.textPrimary },
  gear: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },

  body: { paddingHorizontal: layout.screenPaddingHorizontal },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    marginTop: -AVATAR_SIZE / 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    borderWidth: AVATAR_BORDER,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  // The logo is pale grey-blue, so it's tinted white to stand out on the blue circle
  avatarImage: { width: AVATAR_SIZE * 0.55, height: AVATAR_SIZE * 0.58, tintColor: colors.surface },
  // Fills the circle inside the white border
  avatarPhoto: {
    width: AVATAR_SIZE - AVATAR_BORDER * 2,
    height: AVATAR_SIZE - AVATAR_BORDER * 2,
    borderRadius: radius.pill,
  },
  avatarBusy: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    right: -AVATAR_BORDER,
    bottom: -AVATAR_BORDER,
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  name: { ...typography.title, flexShrink: 1, color: colors.textPrimary },
  nameEdit: { marginTop: spacing.sm },
  school: { ...typography.body, color: colors.textSecondary, marginTop: spacing.xxs },
  emailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xxs },
  email: { ...typography.bodySmall, color: colors.textSecondary, flexShrink: 1 },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    color: colors.textPrimary,
  },
  editActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.xs },
  link: { ...typography.label, color: colors.primaryDark },
  linkMuted: { ...typography.bodySmall, color: colors.textSecondary },
  errorText: { ...typography.caption, color: colors.danger, marginTop: spacing.xxs },

  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    shadowColor: colors.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },

  stats: { flexDirection: 'row', marginTop: spacing.lg },
  friendsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  friendsLeft: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  friendsRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  requestBadge: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  requestBadgeText: { ...typography.tag, color: colors.textOnPrimary },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  statMiddle: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  statValue: { ...typography.title, color: colors.textPrimary },
  statLabel: { ...typography.caption, color: colors.textSecondary },

  about: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
  },
  aboutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xxs,
  },
  aboutTitle: { ...typography.heading, color: colors.textPrimary },
  bio: { ...typography.bodySmall, color: colors.textPrimary },
  // textSecondary is too faint on primaryLight, so these use textPrimary
  bioEmpty: { ...typography.bodySmall, color: colors.textPrimary, fontStyle: 'italic' },
  bioInput: { minHeight: 88, textAlignVertical: 'top' },
  counter: { ...typography.small, color: colors.textPrimary, textAlign: 'right', marginTop: spacing.xxs },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  sectionTitle: { ...typography.heading, color: colors.textPrimary },
  seeAll: { ...typography.label, color: colors.primaryDark },
  list: { gap: spacing.sm },

  empty: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  emptyTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  emptyBody: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xxs },
  button: {
    marginTop: spacing.md,
    backgroundColor: colors.primaryDark,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  buttonText: { ...typography.button, color: colors.surface },

  signOut: { marginTop: spacing.xl, paddingVertical: spacing.md, alignItems: 'center' },
  signOutText: { ...typography.bodyStrong, color: colors.danger },
})
