import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { formatTimeAgo } from '../../lib/formatTime';
import {
  crowdLabels,
  isStale,
  noiseLabels,
  outletLabels,
} from '../../lib/spot';
import type { PostWithVotes } from '../../lib/votes';
import { createStyles, radius, spacing, typography, useColors } from '../../theme';
import { authorName } from '../../lib/spotFormat';
import { Avatar } from '../ui';
import { useSpotStyles } from './styles';

interface UpdateCardProps {
  post: PostWithVotes;
  outletLevel: number | null;
  onVote: (postId: number, vote: 1 | -1) => void;
  /** Opens the spot's photo gallery at this photo. */
  onOpenPhoto: (photoId: number) => void;
  /** Leave off to hide Report, e.g. on your own update */
  onReport?: (postId: number) => void;
  /** Opens the author's profile when their name or avatar is tapped. */
  onOpenAuthor?: (userId: string) => void;
}

const VOTE_STYLES = {
  up: { icon: 'arrow-up', label: 'Upvote', color: 'primaryDark', fill: 'primaryLight' },
  down: { icon: 'arrow-down', label: 'Downvote', color: 'danger', fill: 'dangerSurface' },
} as const;

interface VoteButtonProps {
  direction: keyof typeof VOTE_STYLES;
  count: number;
  /** The current user's vote */
  active: boolean;
  onPress: () => void;
}

function VoteButton({ direction, count, active, onPress }: VoteButtonProps) {
  const colors = useColors();
  const styles = useStyles();
  const { icon, label, color: colorName, fill: fillName } = VOTE_STYLES[direction];
  const color = colors[colorName];
  const fill = colors[fillName];
  const tint = active ? color : colors.textSecondary;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count}`}
      accessibilityState={{ selected: active }}
      style={[styles.voteButton, active && { backgroundColor: fill, borderColor: color }]}
    >
      <Feather name={icon} size={14} color={tint} />
      <Text style={[styles.voteText, { color: tint }]}>{count}</Text>
    </Pressable>
  );
}

/**
 * One check-in update: who posted, how busy it was, its photo, vote buttons and Report.
 * Tapping the photo opens it in the spot's gallery.
 */
export default function UpdateCard({
  post,
  outletLevel,
  onVote,
  onOpenPhoto,
  onReport,
  onOpenAuthor,
}: UpdateCardProps) {
  const styles = useStyles();
  const spotStyles = useSpotStyles();
  const author = authorName(post.author_name);
  // Anonymous to you: no profile link. A friend (or you) still sees the name.
  const canOpenAuthor = !!onOpenAuthor && !!post.user_id;
  const { myVote, upvotes, downvotes } = post.votes;
  const [cover, ...morePhotos] = post.photos;

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.header}
        onPress={canOpenAuthor ? () => onOpenAuthor(post.user_id!) : undefined}
        disabled={!canOpenAuthor}
        accessibilityRole={canOpenAuthor ? 'button' : undefined}
        accessibilityLabel={canOpenAuthor ? `Open ${author}'s profile` : undefined}
      >
        <Avatar name={author} uri={post.author_avatar_url} />

        <View style={styles.headerText}>
          <Text style={styles.author} numberOfLines={1}>
            {author}
          </Text>
          <Text style={styles.time}>
            {formatTimeAgo(post.created_at)}
            {post.is_anonymous && post.user_id && ' · Anonymous to others'}
            {isStale(post.created_at) && (
              <Text style={spotStyles.staleText}>{' · Outdated'}</Text>
            )}
          </Text>
        </View>
      </Pressable>

      <Text style={styles.description}>
        {[
          crowdLabels[post.crowd_level_id] ?? 'Unknown crowd level',
          post.noise_level_id !== null
            ? noiseLabels[post.noise_level_id] ?? 'Unknown noise level'
            : null,
          outletLevel !== null
            ? `Outlets: ${outletLabels[outletLevel] ?? 'Unknown'}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>

      {post.caption && <Text style={spotStyles.caption}>{post.caption}</Text>}

      {cover && (
        <Pressable
          onPress={() => onOpenPhoto(cover.photo_id)}
          accessibilityRole="button"
          accessibilityLabel="View photo in the gallery"
        >
          <Image source={{ uri: cover.url }} style={styles.photo} />
          {morePhotos.length > 0 && (
            <View style={[spotStyles.photoBadge, styles.more]}>
              <Text style={spotStyles.photoBadgeText}>+{morePhotos.length}</Text>
            </View>
          )}
        </Pressable>
      )}

      <View style={styles.voteRow}>
        <VoteButton
          direction="up"
          count={upvotes}
          active={myVote === 1}
          onPress={() => onVote(post.post_id, 1)}
        />
        <VoteButton
          direction="down"
          count={downvotes}
          active={myVote === -1}
          onPress={() => onVote(post.post_id, -1)}
        />

        {onReport && (
          <Pressable
            onPress={() => onReport(post.post_id)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Report update from ${author}`}
            style={styles.reportButton}
          >
            <Text style={styles.reportText}>Report</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  photo: {
    width: '100%',
    height: 160,
    borderRadius: radius.md,
    backgroundColor: colors.border,
    marginTop: spacing.xxs,
  },
  more: {
    position: 'absolute',
    right: spacing.xs,
    bottom: spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  author: {
    ...typography.label,
    color: colors.textPrimary,
  },
  time: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  description: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  voteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xxs,
  },
  voteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  voteText: {
    ...typography.label,
  },
  reportButton: {
    marginLeft: 'auto',
  },
  reportText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
}));
