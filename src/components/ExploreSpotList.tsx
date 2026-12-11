import { ActivityIndicator, Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useEffect } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { FormMessage } from '@/components/FormMessage';
import { SpotCard, type SpotCardData } from '@/components/SpotCard';
import { Button, Text } from '@/components/ui';
import { EXPLORE_PAGE_SIZE } from '@/hooks/useExploreSpots';
import { useNow } from '@/hooks/useNow';
import { formatTimeAgo } from '@/lib/spotFormat';
import { useColors } from '@/theme';

export interface ExploreSpotListProps {
  /** Already in display order; the card's rank is its position here */
  spots: SpotCardData[];
  loading?: boolean;
  error?: string | null;
  /** Any filter is on: changes the header and the empty state */
  filtered?: boolean;
  onOpenSpot: (locationId: number) => void;
  onRetry?: () => void;
  /** Shows a "Clear filters" button in the filtered empty state */
  onClearFilters?: () => void;
  /** When the spots were last fetched (ms), shown on the refresh button */
  updatedAt?: number | null;
  /** Shows a refresh button beside the heading */
  onRefresh?: () => void;
  /** Spots are from "Search this area" rather than around the user */
  inArea?: boolean;
  /** Every matching spot, when `spots` is only the first pages of them. Defaults to spots.length */
  total?: number;
}

function headerText(count: number, filtered: boolean, loading: boolean, inArea: boolean) {
  const where = inArea ? 'in this area' : 'nearby';
  if (!filtered) return inArea ? 'Best options in this area' : 'Best options right now';
  if (loading && count === 0) return 'Finding matching spots…';
  if (count === 0) return `No matching spots ${where}`;
  return `${count} matching ${count === 1 ? 'spot' : 'spots'} ${where}`;
}

/**
 * Bottom half of Explore: ranked spot cards. Not a FlatList, because it sits in the sheet's
 * SheetScrollArea; useExploreSpots adds 20 cards at a time as it nears the end, up to MAX_RANKED_SPOTS
 */
export function ExploreSpotList({
  spots,
  loading = false,
  error = null,
  filtered = false,
  onOpenSpot,
  onRetry,
  onClearFilters,
  updatedAt = null,
  onRefresh,
  inArea = false,
  total,
}: ExploreSpotListProps) {
  const colors = useColors();
  const now = useNow();

  let body;
  if (loading && spots.length === 0) {
    body = <ActivityIndicator className="py-xl" color={colors.primaryDark} />;
  } else if (error && spots.length === 0) {
    body = (
      <View className="gap-sm">
        <FormMessage message={error} tone="error" />
        {onRetry && <Button label="Try again" variant="secondary" onPress={onRetry} />}
      </View>
    );
  } else if (spots.length === 0) {
    body = (
      <View className="items-center gap-xs rounded-lg border border-border bg-surface p-lg">
        <Text variant="bodyStrong">
          {filtered ? 'No spots match your filters' : inArea ? 'No spots in this area yet' : 'No spots nearby yet'}
        </Text>
        <Text variant="bodySmall" color="textSecondary" className="text-center">
          {filtered
            ? 'Try turning off a filter or two to see more spots.'
            : inArea
              ? "We couldn't find any study spots here. Try moving the map somewhere else."
              : "We couldn't find any study spots near you. Check back soon."}
        </Text>
        {filtered && onClearFilters && (
          <Button label="Clear filters" variant="secondary" onPress={onClearFilters} className="mt-xs self-stretch" />
        )}
      </View>
    );
  } else {
    body = (
      <View className="gap-sm">
        {spots.map((spot, index) => (
          <SpotCard key={spot.location_id} spot={spot} rank={index + 1} onPress={onOpenSpot} now={now} />
        ))}
        {/* Only once the user has scrolled past the first page, so a short list doesn't get a footer */}
        {spots.length > EXPLORE_PAGE_SIZE && spots.length >= (total ?? spots.length) && (
          <Text variant="caption" color="textSecondary" className="py-sm text-center">
            {inArea ? "That's every spot in this area" : "That's every spot nearby"}
          </Text>
        )}
      </View>
    );
  }

  return (
    <View className="gap-sm">
      <View className="flex-row items-center justify-between gap-sm">
        <Text variant="heading" accessibilityRole="header" className="flex-1">
          {headerText(total ?? spots.length, filtered, loading, inArea)}
        </Text>
        {onRefresh && updatedAt != null && (
          <RefreshButton updatedAt={updatedAt} refreshing={loading} now={now} onPress={onRefresh} />
        )}
      </View>
      {spots.length > 0 && <FormMessage message={error} tone="error" />}
      {body}
    </View>
  );
}

/** "↻ 2 min ago" in the brand blue, so it reads as an action rather than another label */
function RefreshButton({
  updatedAt,
  refreshing,
  now,
  onPress,
}: {
  updatedAt: number;
  refreshing: boolean;
  now: number;
  onPress: () => void;
}) {
  const updatedIso = new Date(updatedAt).toISOString();
  return (
    <Pressable
      onPress={onPress}
      disabled={refreshing}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Refresh spots, updated ${formatTimeAgo(updatedIso, now, true)}`}
      accessibilityState={{ busy: refreshing }}
      className="flex-row items-center gap-xs"
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <SpinningRefreshIcon spinning={refreshing} />
      <Text variant="captionStrong" color="primaryDark">
        {refreshing ? 'Updating…' : formatTimeAgo(updatedIso, now)}
      </Text>
    </Pressable>
  );
}

const HALF_TURN_MS = 450;
const PAUSE_MS = 120;

// Turns in half turns with a short pause while `spinning`. The icon looks the same every 180°,
// so each turn snaps back to 0 unseen
function SpinningRefreshIcon({ spinning }: { spinning: boolean }) {
  const colors = useColors();
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (spinning) {
      rotation.value = withRepeat(
        withSequence(
          withTiming(180, { duration: HALF_TURN_MS, easing: Easing.inOut(Easing.cubic) }),
          withDelay(PAUSE_MS, withTiming(0, { duration: 0 })),
        ),
        -1,
      );
    } else {
      // Finish the current half turn instead of stopping mid-spin, so even a quick load visibly turns
      cancelAnimation(rotation);
      if (rotation.value === 0) return;
      const remaining = HALF_TURN_MS * (1 - rotation.value / 180);
      rotation.value = withSequence(
        withTiming(180, { duration: remaining, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 0 }),
      );
    }
  }, [spinning, rotation]);

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  return (
    <Animated.View style={style}>
      <Feather name="refresh-cw" size={14} color={colors.primaryDark} />
    </Animated.View>
  );
}
