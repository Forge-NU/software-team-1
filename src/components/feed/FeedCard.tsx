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
import { colors, type ColorName } from '@/theme';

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
  up: { icon: 'arrow-up', label: 'Upvote', color: colors.primaryDark, fill: colors.primaryLight },
  down: { icon: 'arrow-down', label: 'Downvote', color: colors.danger, fill: '#FEE2E2' },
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
  const { icon, label, color, fill } = VOTE_STYLES[direction];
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
 * One check-in on the Feed tab, styled like Explore's spot cards: photo with the crowd pill in its corner,
 * spot and author, the caption, noise and how fresh the report is, then votes.
 * Crowd, noise and time all come from this post (get_campus_feed).
 */
export function FeedCard({ post, onPress, onPressAuthor, onVote, isOwnPost = false, now }: FeedCardProps) {
  const author = authorName(post.author_name);
  const { upvotes, downvotes, myVote } = post.votes;
  const canVote = !!onVote && !isOwnPost;
  const label = [
    post.location_name,
    `${crowdLabel(post.crowd_level_id)} crowd`,
    post.noise_level && `${post.noise_level} noise`,
    `posted by ${author} ${formatTimeAgo(post.created_at)}`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View className="overflow-hidden rounded-xl border border-border bg-surface">
      {/* Tapping the post opens the spot. Votes sit outside this, so a vote never opens it. */}
      <Pressable
        onPress={() => onPress(post.location_id)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens this spot"
        className="active:opacity-80"
      >
        {/* Photo across the top, crowd pill in its corner like Explore */}
        <View className="h-[140px] bg-primaryLight">
          {post.photo_url ? (
            <Image
              source={{ uri: post.photo_url }}
              className="h-full w-full"
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
          ) : null}
          <View className="absolute right-sm top-sm">
            <CrowdBadge levelId={post.crowd_level_id} />
          </View>
        </View>

        <View className={`gap-xs px-md pt-sm ${onVote ? '' : 'pb-md'}`}>
          <View className="gap-xxs">
            <Text variant="heading" numberOfLines={1}>
              {post.location_name}
            </Text>
            <Pressable
              onPress={onPressAuthor ? () => onPressAuthor(post.user_id) : undefined}
              disabled={!onPressAuthor}
              hitSlop={8}
              accessibilityRole={onPressAuthor ? 'button' : undefined}
              accessibilityLabel={onPressAuthor ? `Open ${author}'s profile` : undefined}
              className="flex-row items-center gap-xs self-start"
            >
              <Avatar name={author} uri={post.author_avatar_url} size={24} />
              <Text variant="caption" color="textSecondary" numberOfLines={1} className="shrink">
                {author}
              </Text>
            </Pressable>
          </View>

          {post.caption ? (
            <Text variant="caption" color="textSecondary">
              {post.caption}
            </Text>
          ) : null}

          {/* Noise and freshness along the bottom, like Explore's distance row */}
          <View className="flex-row flex-wrap items-center gap-xs">
            {post.noise_level_id != null ? (
              <>
                <NoiseTag levelId={post.noise_level_id} label={post.noise_level} />
                <Text variant="caption" color="textSecondary" importantForAccessibility="no">
                  |
                </Text>
              </>
            ) : null}
            <FeedFreshness createdAt={post.created_at} now={now} />
          </View>
        </View>
      </Pressable>

      {onVote ? (
        <View className="flex-row items-center gap-xs px-md pb-md pt-sm">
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
