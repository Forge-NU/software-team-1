import React, { useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'

import { addFriend, removeFriend } from '../../lib/friends'
import type { FriendStatus } from '../../types/profile'
import { createStyles, radius, spacing, typography, useColors } from '../../theme'

interface FriendButtonProps {
  userId: string
  name: string
  status: FriendStatus
  /** Called right away with the new status, and again with the old one if saving fails. */
  onChange: (next: FriendStatus) => void
  /** Called once the change is saved. */
  onSaved?: () => void
  /** `full` fills the width of a row container, for the profile page. */
  size?: 'compact' | 'full'
}

type Tone = 'primary' | 'secondary'

function ActionButton({
  label,
  icon,
  tone,
  full,
  disabled,
  onPress,
  accessibilityLabel,
}: {
  label: string
  icon?: React.ComponentProps<typeof Feather>['name']
  tone: Tone
  full: boolean
  disabled: boolean
  onPress: () => void
  accessibilityLabel: string
}) {
  const colors = useColors()
  const styles = useStyles()
  const textColor = tone === 'primary' ? colors.textOnPrimary : colors.textOnPrimaryLight
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.button,
        tone === 'primary' ? styles.primary : styles.secondary,
        full ? styles.full : styles.compact,
        disabled && styles.disabled,
      ]}
      className="active:opacity-60"
    >
      {icon && <Feather name={icon} size={full ? 16 : 14} color={textColor} />}
      <Text style={[styles.label, { color: textColor }]}>{label}</Text>
    </Pressable>
  )
}

/**
 * The add / requested / accept / friends button for another user. It saves the change
 * itself, showing it right away and putting the old status back if the save fails.
 */
export default function FriendButton({ userId, name, status, onChange, onSaved, size = 'compact' }: FriendButtonProps) {
  const styles = useStyles()
  const [busy, setBusy] = useState(false)
  const full = size === 'full'

  const run = async (next: FriendStatus, save: () => Promise<unknown>) => {
    const previous = status
    setBusy(true)
    onChange(next)
    try {
      await save()
      onSaved?.()
    } catch {
      onChange(previous)
      Alert.alert("Couldn't update", 'Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const add = () => run(status === 'incoming' ? 'friends' : 'requested', () => addFriend(userId, status))
  const remove = () => run('none', () => removeFriend(userId))

  const confirm = (title: string, action: string) =>
    Alert.alert(title, undefined, [
      { text: 'Keep', style: 'cancel' },
      { text: action, style: 'destructive', onPress: remove },
    ])

  const common = { full, disabled: busy }

  switch (status) {
    case 'self':
      return null
    case 'none':
      return (
        <ActionButton
          {...common}
          tone="primary"
          icon="user-plus"
          label="Add friend"
          accessibilityLabel={`Add ${name} as a friend`}
          onPress={add}
        />
      )
    case 'requested':
      return (
        <ActionButton
          {...common}
          tone="secondary"
          icon="clock"
          label="Requested"
          accessibilityLabel={`Friend request sent to ${name}. Tap to cancel.`}
          onPress={() => confirm(`Cancel your friend request to ${name}?`, 'Cancel request')}
        />
      )
    case 'incoming':
      return (
        <View style={[styles.pair, full && styles.pairFull]}>
          <ActionButton
            {...common}
            full={full}
            tone="primary"
            icon={full ? 'user-check' : undefined}
            label="Accept"
            accessibilityLabel={`Accept ${name}'s friend request`}
            onPress={add}
          />
          <ActionButton
            {...common}
            full={full}
            tone="secondary"
            label="Decline"
            accessibilityLabel={`Decline ${name}'s friend request`}
            onPress={remove}
          />
        </View>
      )
    case 'friends':
      return (
        <ActionButton
          {...common}
          tone="secondary"
          icon="check"
          label="Friends"
          accessibilityLabel={`You and ${name} are friends. Tap to unfriend.`}
          onPress={() => confirm(`Unfriend ${name}?`, 'Unfriend')}
        />
      )
  }
}

const useStyles = createStyles((colors) => ({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  compact: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  full: { flex: 1, paddingVertical: spacing.sm },
  primary: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  secondary: { backgroundColor: colors.primaryLight, borderColor: colors.border },
  disabled: { opacity: 0.6 },
  label: { ...typography.button },
  pair: { flexDirection: 'row', gap: spacing.xs },
  pairFull: { flex: 1 },
}))
