import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { FEED_CARD_SHADOW } from '@/components/feed/FeedCard';
import { Text } from '@/components/ui';
import { useColors } from '@/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** The faint circle on each tile's right side, cut off by the tile's edges. */
const CIRCLE_SIZE = 104;

interface DashboardTileProps {
  /** Small outline icon above the number. */
  icon: IconName;
  /** Large filled icon in the faint circle on the right. */
  backdropIcon: IconName;
  /** Null shows a dash, e.g. while loading. */
  value: number | null;
  label: string;
  /** Read by screen readers instead of "value label". */
  accessibilityLabel: string;
}

function DashboardTile({ icon, backdropIcon, value, label, accessibilityLabel }: DashboardTileProps) {
  const colors = useColors();
  return (
    <View
      className="flex-1 overflow-hidden rounded-xxl border-2 border-surface bg-surface p-md"
      style={FEED_CARD_SHADOW}
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
    >
      {/* Decoration only: a faint circle holding a big filled copy of the icon */}
      <View
        pointerEvents="none"
        className="absolute items-center justify-center rounded-pill bg-primaryLight"
        style={{ width: CIRCLE_SIZE, height: CIRCLE_SIZE, right: -24, top: 12 }}
      >
        <MaterialCommunityIcons name={backdropIcon} size={52} color={colors.primary} style={{ opacity: 0.6 }} />
      </View>

      <MaterialCommunityIcons name={icon} size={26} color={colors.textPrimary} />
      <Text variant="display" className="mt-xs">
        {value ?? '–'}
      </Text>
      <Text variant="bodySmall" color="textSecondary" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

interface SavedDashboardProps {
  /** How many spots are saved; null while loading. */
  savedCount: number | null;
  /** How many saved spots have a report from the last day; null while loading. */
  updatedCount: number | null;
}

/** Two tiles at the top of Saved: how many spots are saved, and how many of them have recent updates. */
export function SavedDashboard({ savedCount, updatedCount }: SavedDashboardProps) {
  return (
    <View className="flex-row gap-sm">
      <DashboardTile
        icon="bookmark-outline"
        backdropIcon="bookmark"
        value={savedCount}
        label="Saved Places"
        accessibilityLabel={savedCount === null ? 'Saved places loading' : `${savedCount} saved places`}
      />
      <DashboardTile
        icon="history"
        backdropIcon="bell"
        value={updatedCount}
        label="Recent Updates"
        accessibilityLabel={
          updatedCount === null
            ? 'Recent updates loading'
            : `${updatedCount} saved ${updatedCount === 1 ? 'place has' : 'places have'} updates from the last day`
        }
      />
    </View>
  );
}
