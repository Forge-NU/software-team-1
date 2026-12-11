import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOwnHeaderInset } from '@/hooks/useOwnHeaderInset';

import { BrandBand } from '@/components/BrandBand';
import { BrandMark } from '@/components/BrandMark';
import { FEED_CARD_SHADOW } from '@/components/feed/FeedCard';
import { FormMessage } from '@/components/FormMessage';
import { SavedDashboard } from '@/components/saved/SavedDashboard';
import SaveButton from '@/components/spot/SaveButton';
import { SpotCard } from '@/components/SpotCard';
import { Button, Text } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useSavedSpots, type SavedSpotWithDistance } from '@/hooks/useSavedSpots';
import { useSpotBookmark } from '@/hooks/useSpotBookmark';
import { freshnessStatus } from '@/lib/spotFormat';
import { spacing, useColors } from '@/theme';

interface SavedScreenProps {
  onOpenSpot: (locationId: number) => void;
  onFindSpots: () => void;
}

/**
 * A saved spot's card. Unsaving only outlines the bookmark, so a mistaken tap can be undone;
 * the spot leaves the list on the next reload.
 */
function SavedSpotCard({ spot, now, onPress }: {
  spot: SavedSpotWithDistance;
  now: number;
  onPress: (locationId: number) => void;
}) {
  const { saved, toggle } = useSpotBookmark(spot.location_id, true);
  return (
    <SpotCard
      spot={spot}
      now={now}
      onPress={onPress}
      photoUrl={spot.latest_photo_url}
      size="large"
      // Saved spots are ones you go back to, so keep their last crowd level visible; the freshness line shows its age
      showLastCrowd
      accessory={<SaveButton saved={saved} onPress={toggle} />}
    />
  );
}

export default function SavedScreen({ onOpenSpot, onFindSpots }: SavedScreenProps) {
  const colors = useColors();
  const { spots, loading, error, refresh } = useSavedSpots();
  const now = useNow();
  const { top: safeTop, bottom } = useSafeAreaInsets();
  const ownHeaderInset = useOwnHeaderInset();
  const tabBarOverlap = Platform.OS === 'ios' ? bottom : 0;
  const [refreshing, setRefreshing] = useState(false);
  const [byDistance, setByDistance] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  // spots comes most recently saved first
  const sorted = byDistance ? [...spots].sort((a, b) => a.distance_meters - b.distance_meters) : spots;
  // Saved spots with a report from the last day (fresh or aging), the same rule the cards use
  const updatedCount = spots.filter((s) => ['fresh', 'aging'].includes(freshnessStatus(s.last_updated_at, now))).length;
  // A dash until the first load, or when it failed and there's nothing to count
  const countsUnknown = loading || (error !== null && spots.length === 0);

  let body;
  if (loading) {
    body = <ActivityIndicator className="py-xl" color={colors.primaryDark} />;
  } else if (error && spots.length === 0) {
    body = (
      <View className="gap-sm">
        <FormMessage message={error} tone="error" />
        <Button label="Try again" variant="secondary" onPress={refresh} />
      </View>
    );
  } else if (spots.length === 0) {
    body = (
      <View className="items-center gap-xs rounded-lg border border-border bg-surface p-lg">
        <BrandMark />
        <Text variant="bodyStrong">No saved spots yet</Text>
        <Text variant="bodySmall" color="textSecondary" className="text-center">
          Tap Save on a spot to keep it here with its latest photo and report.
        </Text>
      </View>
    );
  } else {
    body = (
      <View className="gap-md">
        <View className="min-h-[44px] flex-row items-center justify-between">
          <Text variant="heading" accessibilityRole="header">
            Saved spots
          </Text>
          {/* Pill like Feed's mode toggle; 40pt tall plus hitSlop keeps a 44pt touch target */}
          <Pressable
            onPress={() => setByDistance(!byDistance)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Sort: ${byDistance ? 'Closest' : 'Recently saved'}`}
            accessibilityHint={`Sorts by ${byDistance ? 'recently saved' : 'closest'} instead`}
            className="h-[40px] flex-row items-center gap-xxs rounded-pill bg-surface px-sm active:opacity-70"
            style={FEED_CARD_SHADOW}
          >
            <MaterialCommunityIcons name="swap-vertical" size={16} color={colors.primaryDark} />
            <Text variant="label" color="primaryDark">
              {byDistance ? 'Closest' : 'Recently saved'}
            </Text>
          </Pressable>
        </View>
        {sorted.map((spot) => (
          <SavedSpotCard key={spot.location_id} spot={spot} now={now} onPress={onOpenSpot} />
        ))}
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInset={ownHeaderInset}
      contentContainerStyle={{ paddingBottom: spacing.xl + tabBarOverlap }}
      scrollIndicatorInsets={{ bottom: tabBarOverlap }}
      // Same as Feed, so the bands line up on every tab
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryDark} progressViewOffset={safeTop} />
      }
    >
      {/* Same header as Feed: the gradient band with a big title, the paw, and a subtitle */}
      <View className="gap-md">
        <BrandBand variant="fade" title="Saved Spots" style={{ paddingBottom: spacing.xl }}>
          {/* Regular weight so it reads as a subtitle under the bold title, just larger than body text */}
          <Text variant="body" color="textSecondary" style={{ fontSize: 22, lineHeight: 28 }}>
            Where you want to go next!
          </Text>
        </BrandBand>
        <View className="px-gutter">
          <SavedDashboard
            savedCount={countsUnknown ? null : spots.length}
            updatedCount={countsUnknown ? null : updatedCount}
          />
        </View>
      </View>

      <View className="gap-lg px-gutter pt-lg">
        {body}
        <Button label="Find more spots" variant="secondary" onPress={onFindSpots} />
      </View>
    </ScrollView>
  );
}
