import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useColors } from '@/theme';

interface SaveButtonProps {
  // The Save button's null and disabled until it's finished loading the saved state
  saved: boolean | null;
  onPress: () => void;
}

// Header bookmark: outline when the spot isn't saved, filled when it is.
// Ionicons rather than Feather, since Feather has no filled bookmark.
export default function SaveButton({ saved, onPress }: SaveButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={saved === null}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={saved ? 'Remove from saved spots' : 'Save spot'}
      accessibilityState={{ selected: !!saved, disabled: saved === null }}
      className={`h-[44px] w-[44px] items-center justify-center active:opacity-60 ${
        saved === null ? 'opacity-40' : ''
      }`}
    >
      <Ionicons
        name={saved ? 'bookmark' : 'bookmark-outline'}
        size={22}
        color={colors.primaryDark}
      />
    </Pressable>
  );
}
