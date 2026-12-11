import React from 'react';
import { Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { CrowdBadge, FreshnessIndicator, NoRecentUpdatesBadge } from '../SpotStatus';
import { useNow } from '../../hooks/useNow';
import { noiseLabels, outletLabels } from '../../lib/spot';
import { authorName, freshnessStatus } from '../../lib/spotFormat';
import type { PostWithVotes } from '../../lib/votes';
import { createStyles, radius, spacing, typography, useColors } from '../../theme';
import { useSpotStyles, type FeatherName } from './styles';

interface StatusBoxProps {
  /** The newest post, or undefined if the spot has none. */
  post: PostWithVotes | undefined;
  /** Outlets where the post was made, or the spot's best level when there's no post. */
  outletLevel: number | null;
}

const UNKNOWN = '—';

function Stat({ icon, label, value }: { icon: FeatherName; label: string; value: string }) {
  const colors = useColors();
  const styles = useStyles();
  const spotStyles = useSpotStyles();
  return (
    <View style={styles.stat}>
      <View style={spotStyles.iconTile}>
        <Feather name={icon} size={16} color={colors.primaryDark} />
      </View>
      <View style={styles.statText}>
        <Text style={styles.statValue} numberOfLines={1}>
          {value}
        </Text>
        <Text style={styles.statLabel}>{label}</Text>
      </View>
    </View>
  );
}

/**
 * What the spot is like, from the newest check-in however old: crowding, noise, and outlets
 * where they sat, marked fresh, aging or outdated with when it was reported (as on spot cards).
 * Price and Wi-Fi are under the spot's name; policies are in the amenities.
 */
export default function StatusBox({ post, outletLevel }: StatusBoxProps) {
  const styles = useStyles();
  const spotStyles = useSpotStyles();
  const now = useNow();
  const fresh = freshnessStatus(post?.created_at ?? null, now) === 'fresh';

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        {post ? (
          <CrowdBadge levelId={post.crowd_level_id} />
        ) : (
          <NoRecentUpdatesBadge label="No reports yet" />
        )}
        {post && (
          <View style={styles.meta}>
            <FreshnessIndicator lastUpdatedAt={post.created_at} now={now} />
            <Text style={styles.author} numberOfLines={1}>
              · {authorName(post.author_name)}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.grid}>
        <Stat
          icon="volume-1"
          label="Noise"
          value={
            post?.noise_level_id != null ? noiseLabels[post.noise_level_id] ?? UNKNOWN : UNKNOWN
          }
        />
        <Stat
          icon="zap"
          label="Outlets"
          value={outletLevel !== null ? outletLabels[outletLevel] ?? UNKNOWN : UNKNOWN}
        />
      </View>

      {!fresh && <Text style={spotStyles.emptyText}>Check in to share how busy it is right now.</Text>}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
    shadowColor: colors.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    flexShrink: 1,
  },
  author: {
    ...typography.caption,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  grid: {
    flexDirection: 'row',
  },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  statText: {
    flex: 1,
    minWidth: 0,
  },
  statValue: {
    ...typography.label,
    color: colors.textPrimary,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
}));
