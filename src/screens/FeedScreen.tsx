import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';

import { FeedCard } from '@/components/feed/FeedCard';
import { Text } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNow } from '@/hooks/useNow';
import { getCampusFeed, type FeedCursor, type FeedPost } from '@/lib/posts';
import { setVote, toggleVote } from '@/lib/votes';
import { colors } from '@/theme';

export interface FeedScreenProps {
  onOpenSpot: (locationId: number) => void;
  onOpenUser?: (userId: string) => void;
}

/** Feed tab (Figma "Spotted - Feed"): recent check-ins across campus, newest first, paged. */
export default function FeedScreen({ onOpenSpot, onOpenUser }: FeedScreenProps) {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { session } = useAuth();
  const currentUserId = session?.user.id ?? null;
  // Keeps each card's "Updated X min ago" counting while the feed stays open
  const now = useNow();

  // Each first-page load gets an id, so a slow older response can't overwrite a newer one
  const requestId = useRef(0);
  const hasLoaded = useRef(false);

  const loadFirstPage = useCallback(
    async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
      const id = ++requestId.current;
      if (showSpinner) setRefreshing(true);
      try {
        const page = await getCampusFeed();
        if (id !== requestId.current) return;
        setPosts(page.posts);
        setCursor(page.nextCursor);
        setError(null);
      } catch {
        if (id !== requestId.current) return;
        // A quiet refresh keeps the last list; only say so if nothing is shown or the user asked
        if (!hasLoaded.current || showSpinner) setError("Couldn't load the feed. Pull down to try again.");
      } finally {
        if (id === requestId.current) {
          hasLoaded.current = true;
          setLoaded(true);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  // Reload quietly whenever the tab regains focus, so new check-ins show up
  useFocusEffect(
    useCallback(() => {
      loadFirstPage();
    }, [loadFirstPage]),
  );

  const refresh = () => loadFirstPage({ showSpinner: true });

  /** Shows the new counts right away, then saves. If saving fails, only this post goes back. */
  const vote = async (postId: number, selected: 1 | -1) => {
    const post = posts.find((item) => item.post_id === postId);
    if (!post) return;

    const previous = post.votes;
    const next = toggleVote(previous, selected);
    setPosts((current) =>
      current.map((item) => (item.post_id === postId ? { ...item, votes: next.votes } : item)),
    );

    try {
      await setVote(postId, next.value);
    } catch (err) {
      console.error('Could not save vote:', err);
      setPosts((current) =>
        current.map((item) => (item.post_id === postId ? { ...item, votes: previous } : item)),
      );
      Alert.alert('Vote not saved', 'Please try voting again.');
    }
  };

  const loadMore = async () => {
    if (!cursor || loadingMore || refreshing) return;
    const id = requestId.current;
    setLoadingMore(true);
    try {
      const page = await getCampusFeed({ cursor });
      if (id !== requestId.current) return;
      setPosts((current) => {
        // The newest posts can shift between pages; skip any we already show
        const seen = new Set(current.map((post) => post.post_id));
        return [...current, ...page.posts.filter((post) => !seen.has(post.post_id))];
      });
      setCursor(page.nextCursor);
    } catch {
      // Leave the cursor alone; scrolling to the end again retries
    } finally {
      setLoadingMore(false);
    }
  };

  const header = (
    <View className="gap-md pb-sm pt-xl">
      <View className="gap-xxs">
        <Text variant="heading" accessibilityRole="header">
          What's happening on campus?
        </Text>
        <Text variant="caption" color="textSecondary">
          Recent study-spot updates from Northeastern students.
        </Text>
      </View>

      <View className="flex-row items-center justify-between">
        <Text variant="bodyStrong">Recent check-ins</Text>
      </View>
    </View>
  );

  const empty = !loaded ? (
    <View className="items-center py-xl">
      <ActivityIndicator color={colors.primaryDark} />
    </View>
  ) : (
    <View className="rounded-xl border border-border bg-surface p-md">
      <Text variant="bodySmall" color="textSecondary">
        {error ?? 'No check-ins yet. Check in at a spot to get campus started.'}
      </Text>
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      {/* The tab's native header shows the title; Refresh goes in its right slot */}
      <Stack.Screen />
      <FlatList
        data={posts}
        keyExtractor={(post) => String(post.post_id)}
        renderItem={({ item }) => (
          <FeedCard
            post={item}
            onPress={onOpenSpot}
            onPressAuthor={onOpenUser}
            onVote={vote}
            isOwnPost={currentUserId !== null && item.user_id === currentUserId}
            now={now}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          <View className="py-lg">
            {loadingMore ? <ActivityIndicator color={colors.primaryDark} /> : null}
            {error && posts.length > 0 ? (
              <Text variant="caption" color="danger" className="text-center">
                {error}
              </Text>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View className="h-sm" />}
        contentContainerClassName="px-gutter"
        // Starts below the glass header (iOS 26) but scrolls up under it
        contentInsetAdjustmentBehavior="automatic"
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primaryDark} />
        }
      />
    </View>
  );
}
