import type { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';

import { FEED_CARD_SHADOW } from '@/components/feed/FeedCard';
import { CrowdBadge, FreshnessIndicator, NoiseTag, NoRecentUpdatesBadge } from '@/components/SpotStatus';
import { Text } from '@/components/ui';
import type { ExploreSpot } from '@/lib/exploreRanking';
import { crowdLabel, formatDistance, freshnessStatus, freshnessText } from '@/lib/spotFormat';
import { radius } from '@/theme';

/** The fields a card needs. Any ExploreSpot works; other screens can build this shape too. */
export type SpotCardData = Pick<
  ExploreSpot,
  | 'location_id'
  | 'name'
  | 'distance_meters'
  | 'crowd_level_id'
  | 'crowd_level'
  | 'noise_level_id'
  | 'noise_level'
  | 'last_updated_at'
> & {
  thumb_url?: string | null;
  latest_photo_url?: string | null;
};

export interface SpotCardProps {
  spot: SpotCardData;

  /** Position in a ranked list. */
  rank?: number;

  /** Opens the spot details. */
  onPress?: (locationId: number) => void;

  /**
   * Pass useNow() from a parent so update times
   * and freshness indicators stay current.
   */
  now?: number;


    /** Thumbnail displayed on the left. */
  photoUrl?: string | null;

  /** Shown on the right edge, outside the pressable area. */
  accessory?: ReactNode;

  /**
   * regular (default): name with the crowd pill on its right, as on Explore.
   * compact: smaller text and padding, crowd and noise in a row under the name.
   * large: a bigger photo and name on a white card with the Feed cards' shadow and corners (Saved).
   */
  size?: 'compact' | 'regular' | 'large';

  /**
   * Keep showing the last report's crowd pill after it's over a day old, instead of
   * "No recent updates". The freshness line still says how old it is.
   */
  showLastCrowd?: boolean;

  /** Layout only (margins). */
  className?: string;
}

const THUMB_SIZE = { compact: 44, regular: 44, large: 88 } as const;

const NO_REPORTS_LABEL = 'No reports yet';
const CHECK_IN_PROMPT = 'Check in to be the first!';

function showsCrowd(spot: SpotCardData, now: number, showLastCrowd: boolean) {
  const status = freshnessStatus(spot.last_updated_at, now);

  return (
    (showLastCrowd || status !== "outdated") &&
    status !== "none" &&
    spot.crowd_level_id != null
  );
}

function accessibilityLabel(
  spot: SpotCardData,
  rank: number | undefined,
  now: number,
  showLastCrowd: boolean,
) {
  const parts = [
    `${rank != null ? `${rank}. ` : ""}${spot.name}, ${
      formatDistance(spot.distance_meters, true)
    } away`,

    [
      showsCrowd(spot, now, showLastCrowd) &&
      `${crowdLabel(spot.crowd_level_id!)} crowd`,

      spot.noise_level &&
      `${spot.noise_level} noise`,
    ]
      .filter(Boolean)
      .join(", "),

    spot.last_updated_at
      ? freshnessText(
        spot.last_updated_at,
        now,
        true,
      )
      : `${NO_REPORTS_LABEL}. ${CHECK_IN_PROMPT}`,
  ];

  return parts.filter(Boolean).join(". ");
}

/** A spot in a list: rank, name, distance, crowdedness and noise, and how fresh that is. */
export function SpotCard({
  spot,
  rank,
  onPress,
  now = Date.now(),
  photoUrl,
  accessory,
  size = 'regular',
  showLastCrowd = false,
  className = '',
}: SpotCardProps) {
  // Compact and large both put the crowd pill under the name
  const stacked = size !== 'regular';
  const thumb = THUMB_SIZE[size];
  // B-23: Prefer thumbnails, falling back to the original photo.
  const displayPhotoUrl =
  spot.thumb_url || photoUrl || spot.latest_photo_url;
  const neverReported = !spot.last_updated_at;
  const outdated = freshnessStatus(spot.last_updated_at, now) === 'outdated';
  const crowd = showsCrowd(spot, now, showLastCrowd) ? <CrowdBadge levelId={spot.crowd_level_id!} /> : null;
  const noise =
    !neverReported && spot.noise_level_id != null ? (
      <NoiseTag levelId={spot.noise_level_id} label={spot.noise_level} />
    ) : null;
  const status = neverReported ? (
    <NoRecentUpdatesBadge label={NO_REPORTS_LABEL} />
  ) : outdated && !crowd ? (
    <NoRecentUpdatesBadge />
  ) : (
    crowd
  );

  return (
    <View
      className={`flex-row items-center gap-xs bg-surface ${
        size === 'large' ? 'rounded-xxl p-md' : `rounded-lg border border-border ${size === 'compact' ? 'p-sm' : 'p-md'}`
      } ${className}`}
      style={size === 'large' ? FEED_CARD_SHADOW : undefined}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel(spot, rank, now, showLastCrowd)}
        accessibilityHint={onPress ? 'Opens spot details' : undefined}
        disabled={!onPress}
        onPress={onPress ? () => onPress(spot.location_id) : undefined}
        className={`flex-1 flex-row items-center active:opacity-80 ${size === 'large' ? 'gap-md' : 'gap-sm'}`}
      >
        {photoUrl !== undefined &&
          (photoUrl ? (
            <Image
              source={{ uri: photoUrl }}
              style={{ width: thumb, height: thumb, borderRadius: size === 'large' ? radius.lg : radius.md }}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View
              className={`items-center justify-center bg-primaryLight ${size === 'large' ? 'rounded-lg' : 'rounded-md'}`}
              style={{ width: thumb, height: thumb }}
            >
              <Image
                source={require('../../assets/logo.png')}
                style={{ width: thumb / 2, height: (thumb / 2) * (24 / 22) }}
                resizeMode="contain"
              />
            </View>
          ))}

        <View className={`flex-1 ${size === 'compact' ? 'gap-xxs' : 'gap-xs'}`}>
          {/* Name top left, crowd top right (compact and large: crowd and noise in a row under the name). */}
          <View className="flex-row items-start gap-xs">
            <Text
              variant={size === 'compact' ? 'label' : size === 'large' ? 'heading' : 'bodyStrong'}
              numberOfLines={2}
              className="flex-1"
            >
              {spot.name}
            </Text>
            {!stacked && status && <View className="shrink-0">{status}</View>}
          </View>

          {((stacked && status) || noise) && (
            <View className="flex-row flex-wrap items-center gap-xs">
              {stacked && status}
              {noise}
            </View>
          )}

          {/* Distance and how fresh the report is along the bottom. */}
          <View className="flex-row flex-wrap items-center gap-xs">
            <Text variant="caption" color="textSecondary">
              {formatDistance(spot.distance_meters)}
            </Text>
            <Text variant="caption" color="textSecondary" importantForAccessibility="no">
              |
            </Text>
            {neverReported ? (
              <Text variant="caption" color="textSecondary">
                {CHECK_IN_PROMPT}
              </Text>
            ) : (
              <FreshnessIndicator lastUpdatedAt={spot.last_updated_at} now={now} />
            )}
          </View>
        </View>
      </Pressable>
      {accessory}
    </View>
  );
}
