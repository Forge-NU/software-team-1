import { Image, Pressable, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { CrowdBadge, NoiseTag } from '@/components/SpotStatus';
import { Avatar, Text } from '@/components/ui';
import { formatTimeAgo } from '@/lib/formatTime';
import type { FeedPost } from '@/lib/posts';
import {
  authorName,
  crowdLabel,
  formatTimeAgo as formatReportAge,
  freshnessStatus,
  type FreshnessStatus,
} from '@/lib/spotFormat';
import { lightColors, useColors, type ColorName } from '@/theme';

interface FeedCardProps {
  post: FeedPost;
  onPress: (locationId: number) => void;
  /** Opens the author's profile when their name is tapped. */
  onPressAuthor?: (userId: string) => void;
  /** Up (1) or down (-1). Tapping your current vote again removes it. Leave off to hide voting. */
  onVote?: (postId: number, vote: 1 | -1) => void;
  /** Your own post: shows the counts but you can't vote on it (the database blocks it). */
  isOwnPost?: boolean;
  /** Pass useNow() from the screen so "Updated X min ago" and its color keep counting. */
  now: number;
}

// Same icons and colors as Explore's FreshnessIndicator (green, orange, red), but the feed shows
// just "Updated 2 hr ago" with no "Update aging" or "Outdated" wording. Feed-only, so Explore is unchanged.
const FEED_FRESHNESS: Record<FreshnessStatus, { icon: 'check-circle' | 'clock' | 'alert-circle' | 'minus-circle'; color: ColorName }> = {
  fresh: { icon: 'check-circle', color: 'freshnessFresh' },
  aging: { icon: 'clock', color: 'freshnessAging' },
  outdated: { icon: 'alert-circle', color: 'freshnessOutdated' },
  none: { icon: 'minus-circle', color: 'freshnessNone' },
};

function FeedFreshness({ createdAt, now }: { createdAt: string; now: number }) {
  const colors = useColors();
  const { icon, color } = FEED_FRESHNESS[freshnessStatus(createdAt, now)];

  return (
    <View className="flex-row items-center gap-xxs">
      <Feather name={icon} size={12} color={colors[color]} />
      <Text variant="caption" color={color}>
        Updated {formatReportAge(createdAt, now)}
      </Text>
    </View>
  );
}

// Same colors as the vote buttons on Spot Detail (spot/UpdateCard.tsx)
const VOTE_STYLES = {
  up: { icon: 'arrow-up', label: 'Upvote', color: 'primaryDark', fill: 'primaryLight' },
  down: { icon: 'arrow-down', label: 'Downvote', color: 'danger', fill: 'dangerSurface' },
} as const;

interface VoteButtonProps {
  direction: keyof typeof VOTE_STYLES;
  count: number;
  /** The current user's vote */
  active: boolean;
  /** Leave off to show the count without a button, e.g. on your own post */
  onPress?: () => void;
}

function VoteButton({ direction, count, active, onPress }: VoteButtonProps) {
  const colors = useColors();
  const { icon, label, color: colorName, fill: fillName } = VOTE_STYLES[direction];
  const color = colors[colorName];
  const fill = colors[fillName];
  const tint = active ? color : colors.textSecondary;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={10}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}${onPress ? '' : 's'}, ${count}`}
      accessibilityState={onPress ? { selected: active } : undefined}
      className="flex-row items-center gap-xxs rounded-pill border border-border px-sm py-xxs active:opacity-70"
      style={active ? { backgroundColor: fill, borderColor: color } : undefined}
    >
      <Feather name={icon} size={14} color={tint} />
      <Text variant="captionStrong" style={{ color: tint }}>
        {count}
      </Text>
    </Pressable>
  );
}

/**
 * Soft drop shadow for the feed's white cards and toggle, in place of a border.
 * Static so screens can spread it; the tint barely shows on dark mode's black page anyway.
 */
export const FEED_CARD_SHADOW = {
  shadowColor: lightColors.primaryDark,
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
} as const;

/**
 * One check-in on the Feed tab: author and how fresh it is, with the crowd pill on the right;
 * the caption; the photo beside the spot's name and noise; then votes.
 * Crowd, noise and time all come from this post (get_campus_feed).
 */
export function FeedCard({ post, onPress, onPressAuthor, onVote, isOwnPost = false, now }: FeedCardProps) {
  const colors = useColors();
  const author = authorName(post.author_name);
  // Anonymous to you: no name, no profile link. A friend (or you) sees the name plus a note.
  const canOpenAuthor = !!onPressAuthor && !!post.user_id;
  const { upvotes, downvotes, myVote } = post.votes;
  const canVote = !!onVote && !isOwnPost;
  const label = [
    post.location_name,
    `${crowdLabel(post.crowd_level_id)} crowd`,
    post.noise_level && `${post.noise_level} noise`,
    `posted by ${author} ${formatTimeAgo(post.created_at)}`,
    post.caption,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View className="gap-sm rounded-xxl bg-surface p-md" style={FEED_CARD_SHADOW}>
      {/* Author and freshness on the left, crowd pill on the right */}
      <View className="flex-row items-center gap-sm">
        <Pressable
          onPress={canOpenAuthor ? () => onPressAuthor(post.user_id!) : undefined}
          disabled={!canOpenAuthor}
          hitSlop={4}
          accessibilityRole={canOpenAuthor ? 'button' : undefined}
          accessibilityLabel={canOpenAuthor ? `Open ${author}'s profile` : undefined}
          className="min-h-[44px] flex-1 flex-row items-center gap-sm active:opacity-70"
        >
          <Avatar name={author} uri={post.author_avatar_url} size={44} />
          <View className="shrink gap-xxs">
            <Text variant="bodyStrong" numberOfLines={1}>
              {author}
            </Text>
            {post.is_anonymous && post.user_id && (
              <Text variant="caption" color="textSecondary">
                Anonymous to others
              </Text>
            )}
            <FeedFreshness createdAt={post.created_at} now={now} />
          </View>
        </Pressable>
        <CrowdBadge levelId={post.crowd_level_id} />
      </View>

      {/* Tapping the caption or photo opens the spot. Votes sit outside this, so a vote never opens it. */}
      <Pressable
        onPress={() => onPress(post.location_id)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens this spot"
        className="gap-sm active:opacity-80"
      >
        {post.caption ? <Text variant="body">{post.caption}</Text> : null}

        <View className="flex-row items-center gap-md">
          <View className="h-[112px] w-[56%] overflow-hidden rounded-lg bg-primaryLight">
            {/* The thumbnail is enough at this size; falls back to the full photo */}
            {post.thumb_url || post.photo_url ? (
              <Image
                source={{ uri: post.thumb_url || post.photo_url }}
                className="h-full w-full"
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
            ) : null}
          </View>
          <View className="flex-1 gap-xs">
            <View className="flex-row items-start gap-xxs">
              <Feather name="map-pin" size={14} color={colors.primaryDark} style={{ marginTop: 4 }} />
              <Text variant="bodyStrong" numberOfLines={3} className="shrink">
                {post.location_name}
              </Text>
            </View>
            {post.noise_level_id != null ? <NoiseTag levelId={post.noise_level_id} label={post.noise_level} /> : null}
          </View>
        </View>
      </Pressable>

      {onVote ? (
        <View className="flex-row items-center gap-xs pt-xxs">
          <VoteButton
            direction="up"
            count={upvotes}
            active={myVote === 1}
            onPress={canVote ? () => onVote(post.post_id, 1) : undefined}
          />
          <VoteButton
            direction="down"
            count={downvotes}
            active={myVote === -1}
            onPress={canVote ? () => onVote(post.post_id, -1) : undefined}
          />
        </View>
      ) : null}
    </View>
  );
}
