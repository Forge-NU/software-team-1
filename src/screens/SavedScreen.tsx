import { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandBand } from '@/components/BrandBand';
import { BrandMark } from '@/components/BrandMark';
import { FormMessage } from '@/components/FormMessage';
import SaveButton from '@/components/spot/SaveButton';
import { SpotCard } from '@/components/SpotCard';
import StatTiles from '@/components/StatTiles';
import { Button, Text } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useSavedSpots, type SavedSpotWithDistance } from '@/hooks/useSavedSpots';
import { useSpotBookmark } from '@/hooks/useSpotBookmark';
import { freshnessStatus } from '@/lib/spotFormat';
import { PROFILE_BAND_HEIGHT } from '@/screens/ProfileScreen';
import { colors, spacing } from '@/theme';

interface SavedScreenProps {
  onOpenSpot: (locationId: number) => void;
  onFindSpots: () => void;
}

type Print = { right: number; top: number; rotate: string; size: number };

/**
 * Where the photos sit in the band's top-right corner for each photo count (back to front),
 * measured from the top of its content: three fan out, two make a tilted pair, one is a single
 * larger print. Their bottoms tuck under the stat tiles.
 */
const LAYOUTS: Print[][] = [
  [],
  [{ right: 40, top: 6, rotate: '5deg', size: 72 }],
  [
    { right: 70, top: 14, rotate: '-8deg', size: 64 },
    { right: 20, top: 20, rotate: '8deg', size: 64 },
  ],
  [
    { right: 92, top: 24, rotate: '-10deg', size: 60 },
    { right: 18, top: 18, rotate: '6deg', size: 60 },
    { right: 54, top: 6, rotate: '-2deg', size: 60 },
  ],
];

type Confetti = {
  left: `${number}%`;
  top?: number;
  bottom?: number;
  size: number;
  opacity: number;
  pin?: boolean;
  rotate?: number;
  dark?: boolean;
};

/**
 * Pins (from the logo) and dots spread across the band, in the style of the "Pin confetti" header
 * concept: beside the wordmark and heading, and along the strip under the tiles.
 * Tops are measured from the band's content, bottoms from its bottom edge.
 */
const CONFETTI: Confetti[] = [
  { left: '42%', top: -4, size: 18, opacity: 1, pin: true, rotate: -14 },
  { left: '72%', top: 6, size: 14, opacity: 0.35, dark: true },
  { left: '86%', top: -6, size: 26, opacity: 0.55, pin: true, rotate: 12, dark: true },
  { left: '64%', top: 36, size: 20, opacity: 0.4, pin: true, rotate: 8, dark: true },
  { left: '92%', top: 44, size: 20, opacity: 0.8 },
  { left: '30%', bottom: 3, size: 14, opacity: 1, pin: true, rotate: 6 },
  { left: '70%', bottom: 6, size: 9, opacity: 1 },
];

function PinConfetti({ top }: { top: number }) {
  return CONFETTI.map(({ size, opacity, pin, rotate = 0, dark, ...pos }, i) => {
    const color = dark ? colors.primaryDark : colors.primary;
    const style = {
      position: 'absolute' as const,
      left: pos.left,
      top: pos.top != null ? top + pos.top : undefined,
      bottom: pos.bottom,
      opacity,
      transform: [{ rotate: `${rotate}deg` }],
    };
    return pin ? (
      <MaterialCommunityIcons key={i} name="map-marker" size={size} color={color} style={style} />
    ) : (
      <View key={i} style={[style, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]} />
    );
  });
}

/** The latest photos of up to three saved spots, laid out like prints. */
function PhotoFan({ urls, top }: { urls: string[]; top: number }) {
  return LAYOUTS[urls.length].map((print, i) => (
    <View
      key={urls[i]}
      className="absolute rounded-lg border-[3px] border-surface bg-surface"
      style={{
        right: print.right,
        top: top + print.top,
        transform: [{ rotate: print.rotate }],
        shadowColor: colors.shadow,
        shadowOpacity: 0.15,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
      }}
    >
      <Image source={{ uri: urls[i] }} style={{ width: print.size, height: print.size, borderRadius: 13 }} />
    </View>
  ));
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
      compact
      accessory={<SaveButton saved={saved} onPress={toggle} />}
    />
  );
}

export default function SavedScreen({ onOpenSpot, onFindSpots }: SavedScreenProps) {
  const { spots, loading, error, refresh } = useSavedSpots();
  const now = useNow();
  const { top: safeTop, bottom } = useSafeAreaInsets();
  // The band's content starts a little into the status bar's padding, so it sits higher than Profile's
  const top = Math.max(safeTop - spacing.md, 0);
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
  const photoUrls = spots.flatMap((s) => (s.latest_photo_url ? [s.latest_photo_url] : [])).slice(0, LAYOUTS.length - 1);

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
      <View className="gap-sm">
        <View className="min-h-[44px] flex-row items-center justify-between">
          <Text variant="heading" accessibilityRole="header">
            Saved spots
          </Text>
          <Pressable
            onPress={() => setByDistance(!byDistance)}
            hitSlop={8}
            accessibilityRole="button"
            className="min-h-[44px] justify-center active:opacity-60"
          >
            <Text variant="label" color="primaryDark">
              Sort: {byDistance ? 'Closest' : 'Recently saved'}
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
      // The band draws under the status bar, so insets are added by hand instead of "automatic"
      contentContainerStyle={{ paddingBottom: spacing.xl + tabBarOverlap }}
      scrollIndicatorInsets={{ bottom: tabBarOverlap }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryDark} progressViewOffset={safeTop} />
      }
    >
      {/* Ends at the same y as Profile's band (whose content starts at safeTop + spacing.sm) and holds the stat tiles */}
      <BrandBand
        decoration={
          <>
            <PinConfetti top={top} />
            <PhotoFan urls={photoUrls} top={top} />
          </>
        }
        style={{
          paddingTop: top,
          height: safeTop + spacing.sm + PROFILE_BAND_HEIGHT,
          backgroundColor: colors.primaryLightStrong,
        }}
      >
        <Text variant="heading" accessibilityRole="header" className="mb-sm">
          Your go-to study spots
        </Text>
        <StatTiles
          compact
          stats={[
            { label: 'Saved', value: loading ? null : spots.length },
            {
              label: 'Updated today',
              // Same rule as the cards: a report under a day old (fresh or aging)
              value: loading ? null : spots.filter((s) => ['fresh', 'aging'].includes(freshnessStatus(s.last_updated_at, now))).length,
            },
          ]}
        />
      </BrandBand>

      <View className="gap-lg px-gutter pt-lg">
        {body}
        <Button label="Find more spots" variant="secondary" onPress={onFindSpots} />
      </View>
    </ScrollView>
  );
}
