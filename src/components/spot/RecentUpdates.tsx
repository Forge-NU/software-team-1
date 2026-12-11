import React from 'react';
import { Text, View } from 'react-native';

import { SwipeToDelete } from '../SwipeToDelete';
import type { SeatingInfo } from '../../lib/places';
import { formatTimeAgo } from '../../lib/formatTime';
import { isStale, outletLevelForPost } from '../../lib/spot';
import type { PostWithVotes } from '../../lib/votes';
import { useSpotStyles } from './styles';
import UpdateCard from './UpdateCard';

interface RecentUpdatesProps {
  /** Newest first. */
  posts: PostWithVotes[];
  seating: SeatingInfo[];
  onVote: (postId: number, vote: 1 | -1) => void;
  /** The signed-in user. Only their own updates can be swiped to delete, and Report is hidden on them. */
  currentUserId: string | null;
  onDelete: (postId: number) => Promise<void>;
  onOpenPhoto: (photoId: number) => void;
  onReport: (postId: number) => void;
  onOpenAuthor?: (userId: string) => void;
}

/** All updates, newest first. Says so when none are recent, and labels older ones outdated. */
export default function RecentUpdates({
  posts,
  seating,
  onVote,
  currentUserId,
  onDelete,
  onOpenPhoto,
  onReport,
  onOpenAuthor,
}: RecentUpdatesProps) {
  const spotStyles = useSpotStyles();
  const hasFreshPosts = posts.some((post) => !isStale(post.created_at));

  return (
    <View style={spotStyles.section}>
      <Text style={spotStyles.sectionTitle}>Recent updates</Text>

      {!hasFreshPosts && (
        <Text style={spotStyles.emptyText}>
          {posts.length > 0
            ? `No recent updates. The last report was ${formatTimeAgo(posts[0].created_at)}.`
            : 'No recent updates for this spot yet.'}
        </Text>
      )}

      {posts.map((post) => (
        <SwipeToDelete
          key={post.post_id}
          enabled={currentUserId !== null && post.user_id === currentUserId}
          onDelete={() => onDelete(post.post_id)}
        >
          <UpdateCard
            post={post}
            outletLevel={outletLevelForPost(seating, post)}
            onVote={onVote}
            onOpenPhoto={onOpenPhoto}
            onReport={post.user_id === currentUserId ? undefined : onReport}
            onOpenAuthor={onOpenAuthor}
          />
        </SwipeToDelete>
      ))}
    </View>
  );
}
