import React from 'react'
import { Pressable, Text, View } from 'react-native'

import FriendButton from './FriendButton'
import { Avatar } from '../ui'
import type { FriendStatus, UserSummary } from '../../types/profile'
import { createStyles, radius, spacing, typography } from '../../theme'

const STATUS_HINTS: Partial<Record<FriendStatus, string>> = {
  friends: 'Friend',
  requested: 'Request sent',
  incoming: 'Wants to be friends',
}

interface UserRowProps {
  user: UserSummary
  onPress: (userId: string) => void
  onStatusChange: (userId: string, next: FriendStatus) => void
  onSaved?: () => void
}

/** A person in search results or a friends list: tap to open their profile, or use the button. */
export default function UserRow({ user, onPress, onStatusChange, onSaved }: UserRowProps) {
  const styles = useStyles()
  const hint = STATUS_HINTS[user.status]
  return (
    <Pressable
      onPress={() => onPress(user.userId)}
      accessibilityRole="button"
      accessibilityLabel={`Open ${user.name}'s profile`}
      style={styles.card}
      className="active:opacity-75"
    >
      <Avatar name={user.name} uri={user.avatarUrl} size={40} />
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {user.name}
        </Text>
        {hint && <Text style={styles.hint}>{hint}</Text>}
      </View>
      <FriendButton
        userId={user.userId}
        name={user.name}
        status={user.status}
        onChange={(next) => onStatusChange(user.userId, next)}
        onSaved={onSaved}
      />
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong, color: colors.textPrimary },
  hint: { ...typography.caption, color: colors.textSecondary },
}))
