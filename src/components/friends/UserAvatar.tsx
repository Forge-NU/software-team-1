import React from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { colors, radius, typography } from '../../theme'

/** A circle with the first letter of the name, like the avatars on spot updates. */
export default function UserAvatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size }]}>
      <Text style={[styles.initial, { fontSize: size * 0.42, lineHeight: size * 0.5 }]}>
        {(name.trim().charAt(0) || '?').toUpperCase()}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  avatar: {
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { ...typography.bodyStrong, color: colors.textOnPrimaryLight },
})
