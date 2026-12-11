import React, { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Feather } from '@expo/vector-icons';

import { createStyles, radius, useColors } from '../theme';

const ACTION_WIDTH = 88;

interface SwipeToDeleteProps {
  children: ReactNode;
  /** Deletes the item. If it throws, the row closes and the user is told it didn't work. */
  onDelete: () => Promise<void>;
  /** Off for items the user can't delete; the row then can't be swiped at all. */
  enabled?: boolean;
  /** Should match the card inside, so the red panel tucks behind its rounded corners. */
  borderRadius?: number;
}

/**
 * Swipe left to reveal a red trash button. Tapping it asks to confirm, then deletes.
 * Screen readers get a "Delete update" action instead of the swipe.
 * Only one delete runs at a time: from the first tap until it's cancelled, fails or
 * succeeds, further taps do nothing and the row stays put showing a spinner.
 */
export function SwipeToDelete({
  children,
  onDelete,
  enabled = true,
  borderRadius = radius.lg,
}: SwipeToDeleteProps) {
  const styles = useStyles();
  const colors = useColors();
  // A ref updates right away, so a quick double tap can't get past it before a re-render
  const pending = useRef(false);
  const [deleting, setDeleting] = useState(false);

  if (!enabled) return <>{children}</>;

  const release = (close?: () => void) => {
    pending.current = false;
    close?.();
  };

  const confirmDelete = (close?: () => void) => {
    if (pending.current) return;
    pending.current = true;

    Alert.alert(
      "Delete this update?",
      "Its photos will be deleted too. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel', onPress: () => release(close) },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              // On success the parent removes this row, so there's nothing to reset
              await onDelete();
            } catch {
              setDeleting(false);
              release(close);
              Alert.alert("Couldn't delete update", 'Check your connection and try again.');
            }
          },
        },
      ],
      // Android: tapping outside the dialog counts as Cancel
      { cancelable: true, onDismiss: () => release(close) }
    );
  };

  const renderRightActions = (_progress: unknown, _translation: unknown, methods: SwipeableMethods) => (
    <Pressable
      onPress={() => confirmDelete(methods.close)}
      disabled={deleting}
      accessibilityRole="button"
      accessibilityLabel={deleting ? 'Deleting update' : 'Delete update'}
      accessibilityState={{ disabled: deleting, busy: deleting }}
      style={styles.action}
    >
      {deleting ? (
        <ActivityIndicator color={colors.textOnPrimary} />
      ) : (
        <Feather name="trash-2" size={22} color={colors.textOnPrimary} />
      )}
    </Pressable>
  );

  return (
    <View
      accessible={false}
      accessibilityActions={[{ name: 'delete', label: 'Delete update' }]}
      onAccessibilityAction={(event) => event.nativeEvent.actionName === 'delete' && confirmDelete()}
    >
      <ReanimatedSwipeable
        renderRightActions={renderRightActions}
        rightThreshold={ACTION_WIDTH / 2}
        overshootRight={false}
        friction={2}
        // Can't be swiped shut while the delete is running
        enabled={!deleting}
        containerStyle={[styles.container, { borderRadius }]}
      >
        {children}
      </ReanimatedSwipeable>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  // Clips the red panel to the card's rounded corners
  container: {
    overflow: 'hidden',
  },
  action: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
}));
