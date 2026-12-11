import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { Text } from '@/components/ui';
import { NOISE_LEVELS, type NoiseLevelId } from '@/constants/lookups';
import {
  crowdLabel,
  crowdTone,
  freshnessStatus,
  freshnessText,
  type CrowdTone,
  type FreshnessStatus,
} from '@/lib/spotFormat';
import { useColors, type ColorName } from '@/theme';

type IconName = ComponentProps<typeof Feather>['name'];

// Written out in full so NativeWind can find the class names
const CROWD_TONES: Record<CrowdTone, { surface: string; dot: string; text: ColorName }> = {
  low: { surface: 'bg-crowdLowSurface', dot: 'bg-crowdLow', text: 'crowdLow' },
  moderate: { surface: 'bg-crowdModerateSurface', dot: 'bg-crowdModerate', text: 'crowdModerate' },
  high: { surface: 'bg-crowdHighSurface', dot: 'bg-crowdHigh', text: 'crowdHigh' },
};

/** Same tones as CROWD_TONES, as raw colors for StyleSheet screens (e.g. the check-in picker). */
export function useCrowdToneColors(): Record<CrowdTone, { fg: string; surface: string }> {
  const colors = useColors();
  return {
    low: { fg: colors.crowdLow, surface: colors.crowdLowSurface },
    moderate: { fg: colors.crowdModerate, surface: colors.crowdModerateSurface },
    high: { fg: colors.crowdHigh, surface: colors.crowdHighSurface },
  };
}

/** Icon shown with every crowd level, next to its colored dot. */
export const CROWD_ICON: IconName = 'users';

const NOISE_ICONS: Record<NoiseLevelId, IconName> = {
  1: 'volume-x',
  2: 'volume',
  3: 'volume-1',
  4: 'volume-2',
  5: 'volume-2',
};

/** Speaker icon for a noise_level_id: more sound waves for louder levels. */
export function noiseIcon(levelId: number): IconName {
  return NOISE_ICONS[levelId as NoiseLevelId] ?? 'volume';
}

interface LevelProps {
  levelId: number;
  /** Label from the API; falls back to src/constants/lookups */
  label?: string | null;
}

/**
 * Crowdedness pill. Color, icon and label together, so it never relies on color alone.
 * Uses the Figma wording ("Nearly empty", "Some seats", "Busy") rather than the lookup label,
 * so it can't repeat a noise word like "Quiet".
 */
export function CrowdBadge({ levelId }: { levelId: number }) {
  const colors = useColors();
  const tone = CROWD_TONES[crowdTone(levelId)];
  const text = crowdLabel(levelId);

  return (
    <View className={`flex-row items-center gap-xxs rounded-pill px-xs py-xxs ${tone.surface}`}>
      <View className={`h-2 w-2 rounded-pill ${tone.dot}`} />
      <Feather name={CROWD_ICON} size={12} color={colors[tone.text]} />
      <Text variant="captionStrong" color={tone.text}>
        {text}
      </Text>
    </View>
  );
}

/** Noise level with a speaker icon. Neutral colors; only crowdedness gets status colors. */
export function NoiseTag({ levelId, label }: LevelProps) {
  const colors = useColors();
  const text = label ?? NOISE_LEVELS[levelId as NoiseLevelId] ?? 'Unknown';

  return (
    <View className="flex-row items-center gap-xxs">
      <Feather name={noiseIcon(levelId)} size={14} color={colors.textSecondary} />
      <Text variant="caption" color="textSecondary">
        {text}
      </Text>
    </View>
  );
}

const FRESHNESS_STYLES: Record<FreshnessStatus, { icon: IconName; color: ColorName }> = {
  fresh: { icon: 'check-circle', color: 'freshnessFresh' },
  aging: { icon: 'clock', color: 'freshnessAging' },
  outdated: { icon: 'alert-circle', color: 'freshnessOutdated' },
  none: { icon: 'minus-circle', color: 'freshnessNone' },
};

/**
 * How old the spot's latest report is: a small icon + caption that sits under the condition pills.
 * Deliberately no pill or fill, so it never reads as another crowd or noise level.
 */
export function FreshnessIndicator({ lastUpdatedAt, now }: { lastUpdatedAt: string | null; now: number }) {
  const colors = useColors();
  const { icon, color } = FRESHNESS_STYLES[freshnessStatus(lastUpdatedAt, now)];

  return (
    <View className="flex-row items-center gap-xxs">
      <Feather name={icon} size={12} color={colors[color]} />
      <Text variant="caption" color={color}>
        {freshnessText(lastUpdatedAt, now)}
      </Text>
    </View>
  );
}

/** Shown instead of crowd and noise when a spot has no post in the recent window. */
export function NoRecentUpdatesBadge({ label = 'No recent updates' }: { label?: string }) {
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-xxs self-start rounded-pill border border-border bg-surface px-xs py-xxs">
      <Feather name="clock" size={12} color={colors.textSecondary} />
      <Text variant="captionStrong" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}
