import { Image, Pressable, View } from "react-native";

import {
  CrowdBadge,
  FreshnessIndicator,
  NoiseTag,
  NoRecentUpdatesBadge,
} from "@/components/SpotStatus";

import { Text } from "@/components/ui";
import type { ExploreSpot } from "@/lib/exploreRanking";

import {
  crowdLabel,
  formatDistance,
  freshnessStatus,
  freshnessText,
} from "@/lib/spotFormat";

/**
 * The fields a card needs.
 * Any ExploreSpot works; other screens can build this shape too.
 */
export type SpotCardData =
  & Pick<
    ExploreSpot,
    | "location_id"
    | "name"
    | "distance_meters"
    | "crowd_level_id"
    | "crowd_level"
    | "noise_level_id"
    | "noise_level"
    | "last_updated_at"
  >
  & {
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

  /** Layout only (margins). */
  className?: string;
}

/** Labels for spots without any reports. */
const NO_REPORTS_LABEL = "No reports yet";
const CHECK_IN_PROMPT = "Check in to be the first!";

/**
 * Crowd changes fast, so hide its badge once
 * the report becomes outdated.
 */
function showsCrowd(
  spot: SpotCardData,
  now: number,
) {
  const status = freshnessStatus(
    spot.last_updated_at,
    now,
  );

  return (
    status !== "outdated" &&
    status !== "none" &&
    spot.crowd_level_id != null
  );
}

function accessibilityLabel(
  spot: SpotCardData,
  rank: number | undefined,
  now: number,
) {
  const parts = [
    `${rank != null ? `${rank}. ` : ""}${spot.name}, ${
      formatDistance(spot.distance_meters, true)
    } away`,

    [
      showsCrowd(spot, now) &&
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

/**
 * Displays a spot's name, thumbnail, distance,
 * crowd level, noise level, and freshness.
 */
export function SpotCard({
  spot,
  rank,
  onPress,
  now = Date.now(),
  className = "",
}: SpotCardProps) {
  const neverReported = !spot.last_updated_at;

  const outdated = freshnessStatus(
    spot.last_updated_at,
    now,
  ) === "outdated";

  const crowd = showsCrowd(spot, now)
    ? <CrowdBadge levelId={spot.crowd_level_id!} />
    : null;

  const noise = spot.noise_level_id != null
    ? (
      <NoiseTag
        levelId={spot.noise_level_id}
        label={spot.noise_level}
      />
    )
    : null;

  // B-23: Use the smaller thumbnail when available.
  // Fall back to the original for older posts.
  const photoUrl = spot.thumb_url || spot.latest_photo_url;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel(
        spot,
        rank,
        now,
      )}
      accessibilityHint={onPress ? "Opens spot details" : undefined}
      disabled={!onPress}
      onPress={onPress ? () => onPress(spot.location_id) : undefined}
      className={`flex-row gap-sm rounded-lg border border-border bg-surface p-md active:opacity-80 ${className}`}
    >
      {/* B-23: Thumbnail for Explore and Saved cards. */}
      {photoUrl
        ? (
          <Image
            source={{ uri: photoUrl }}
            className="h-20 w-20 rounded-lg bg-background"
            resizeMode="cover"
            accessible={false}
          />
        )
        : null}

      <View className="flex-1 gap-xs">
        {/* Name top left, crowd top right. */}
        <View className="flex-row items-start gap-xs">
          <Text
            variant="bodyStrong"
            numberOfLines={2}
            className="flex-1"
          >
            {spot.name}
          </Text>

          {neverReported
            ? (
              <View className="shrink-0">
                <NoRecentUpdatesBadge
                  label={NO_REPORTS_LABEL}
                />
              </View>
            )
            : outdated
            ? (
              <View className="shrink-0">
                <NoRecentUpdatesBadge />
              </View>
            )
            : (
              crowd && (
                <View className="shrink-0">
                  {crowd}
                </View>
              )
            )}
        </View>

        {!neverReported && noise}

        {/* Distance and freshness along the bottom. */}
        <View className="flex-row flex-wrap items-center gap-xs">
          <Text
            variant="caption"
            color="textSecondary"
          >
            {formatDistance(spot.distance_meters)}
          </Text>

          <Text
            variant="caption"
            color="textSecondary"
            importantForAccessibility="no"
          >
            |
          </Text>

          {neverReported
            ? (
              <Text
                variant="caption"
                color="textSecondary"
              >
                {CHECK_IN_PROMPT}
              </Text>
            )
            : (
              <FreshnessIndicator
                lastUpdatedAt={spot.last_updated_at}
                now={now}
              />
            )}
        </View>
      </View>
    </Pressable>
  );
}
