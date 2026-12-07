import type { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';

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
>;

export interface SpotCardProps {
  spot: SpotCardData;
  /** Position in a ranked list. Leave off where order doesn't mean "best", e.g. Saved. */
  rank?: number;
  /** Gets the spot's location_id. Open spot detail from here, e.g. router.push('/spot/[id]'). */
  onPress?: (locationId: number) => void;
  /** Pass useNow() from a parent so "updated X min ago" and its fresh/aging/outdated status keep counting. Defaults to render time. */
  now?: number;
  /** Show a rounded-square thumbnail on the left: the spot's latest photo, or the logo when null. Omit for no thumbnail. */
  photoUrl?: string | null;
  /** Shown on the right edge, outside the pressable area, e.g. a SaveButton. */
  accessory?: ReactNode;
  /** Smaller text and padding, with crowd moved under the name so long names get the full width. */
  compact?: boolean;
  /** Layout only (margins) */
  className?: string;
}

const THUMB_SIZE = 44;

/** A spot nobody has reported on yet keeps its pill + prompt instead of a freshness line. */
const NO_REPORTS_LABEL = 'No reports yet';
const CHECK_IN_PROMPT = 'Check in to be the first!';

/** Crowd changes fast, so its pill is hidden once the report is outdated. Noise is kept (it rarely changes). */
function showsCrowd(spot: SpotCardData, now: number) {
  const status = freshnessStatus(spot.last_updated_at, now);
  return status !== 'outdated' && status !== 'none' && spot.crowd_level_id != null;
}

function accessibilityLabel(spot: SpotCardData, rank: number | undefined, now: number) {
  const parts = [
    `${rank != null ? `${rank}. ` : ''}${spot.name}, ${formatDistance(spot.distance_meters, true)} away`,
    [
      showsCrowd(spot, now) && `${crowdLabel(spot.crowd_level_id!)} crowd`,
      spot.noise_level && `${spot.noise_level} noise`,
    ]
      .filter(Boolean)
      .join(', '),
    spot.last_updated_at ? freshnessText(spot.last_updated_at, now, true) : `${NO_REPORTS_LABEL}. ${CHECK_IN_PROMPT}`,
  ];
  return parts.filter(Boolean).join('. ');
}

/** A spot in a list: rank, name, distance, crowdedness and noise, and how fresh that is. */
export function SpotCard({ spot, rank, onPress, now = Date.now(), photoUrl, accessory, compact = false, className = '' }: SpotCardProps) {
  const neverReported = !spot.last_updated_at;
  const outdated = freshnessStatus(spot.last_updated_at, now) === 'outdated';
  const crowd = showsCrowd(spot, now) ? <CrowdBadge levelId={spot.crowd_level_id!} /> : null;
  const noise =
    !neverReported && spot.noise_level_id != null ? (
      <NoiseTag levelId={spot.noise_level_id} label={spot.noise_level} />
    ) : null;
  const status = neverReported ? (
    <NoRecentUpdatesBadge label={NO_REPORTS_LABEL} />
  ) : outdated ? (
    <NoRecentUpdatesBadge />
  ) : (
    crowd
  );

  return (
    <View className={`flex-row items-center gap-xs rounded-lg border border-border bg-surface ${compact ? 'p-sm' : 'p-md'} ${className}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel(spot, rank, now)}
        accessibilityHint={onPress ? 'Opens spot details' : undefined}
        disabled={!onPress}
        onPress={onPress ? () => onPress(spot.location_id) : undefined}
        className="flex-1 flex-row items-center gap-sm active:opacity-80"
      >
        {photoUrl !== undefined &&
          (photoUrl ? (
            <Image
              source={{ uri: photoUrl }}
              style={{ width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: radius.md }}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View
              className="items-center justify-center rounded-md bg-primaryLight"
              style={{ width: THUMB_SIZE, height: THUMB_SIZE }}
            >
              <Image source={require('../../assets/logo.png')} style={{ width: 22, height: 24 }} resizeMode="contain" />
            </View>
          ))}

        <View className={`flex-1 ${compact ? 'gap-xxs' : 'gap-xs'}`}>
          {/* Name top left, crowd top right (compact: crowd and noise in a row under the name). */}
          <View className="flex-row items-start gap-xs">
            <Text variant={compact ? 'label' : 'bodyStrong'} numberOfLines={2} className="flex-1">
              {spot.name}
            </Text>
            {!compact && status && <View className="shrink-0">{status}</View>}
          </View>

          {((compact && status) || noise) && (
            <View className="flex-row flex-wrap items-center gap-xs">
              {compact && status}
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
