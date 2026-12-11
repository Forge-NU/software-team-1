import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, RefreshControl, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOwnHeaderInset } from '@/hooks/useOwnHeaderInset';

import { BrandBand } from '@/components/BrandBand';
import { FEED_CARD_SHADOW, FeedCard } from '@/components/feed/FeedCard';
import { FeedHighlights } from '@/components/feed/FeedHighlights';
import { Button, Text } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNow } from '@/hooks/useNow';
import { getCampusFeed, type FeedCursor, type FeedPost } from '@/lib/posts';
import { setVote, toggleVote } from '@/lib/votes';
import { radius, spacing, useColors } from '@/theme';

export interface FeedScreenProps {
  onOpenSpot: (locationId: number) => void;
  onOpenUser?: (userId: string) => void;
  /** Opens friend search; shown as a button when Friends' posts is empty. */
  onFindFriends?: () => void;
}

type FeedMode = 'all' | 'friends';

/** The globe matches the Feed tab's icon; the people icon matches Profile's friends row. */
const MODES: { value: FeedMode; label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { value: 'all', label: 'All posts', icon: 'globe' },
  { value: 'friends', label: "Friends' posts", icon: 'users' },
];

/**
 * Full-width switch under the carousel: everyone's check-ins, or only your friends'.
 * The brand-color fill slides under the chosen option, which shows its icon.
 */
function FeedModeToggle({ mode, onChange }: { mode: FeedMode; onChange: (mode: FeedMode) => void }) {
  const colors = useColors();
  const [optionWidth, setOptionWidth] = useState(0);
  const selectedIndex = MODES.findIndex((option) => option.value === mode);
  const offset = useSharedValue(selectedIndex);

  useEffect(() => {
    offset.value = withTiming(selectedIndex, { duration: 250, easing: Easing.out(Easing.cubic) });
  }, [offset, selectedIndex]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value * optionWidth }],
  }));

  return (
    <View
      className="rounded-pill bg-surface p-xxs"
      style={FEED_CARD_SHADOW}
      accessibilityRole="radiogroup"
      accessibilityLabel="Whose posts to show"
    >
      <View
        className="flex-row"
        onLayout={(e) => setOptionWidth(e.nativeEvent.layout.width / MODES.length)}
      >
        {optionWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: optionWidth,
                borderRadius: radius.pill,
                backgroundColor: colors.primaryDark,
              },
              fillStyle,
            ]}
          />
        ) : null}
        {MODES.map(({ value, label, icon }) => {
          const selected = value === mode;
          return (
            <Pressable
              key={value}
              onPress={() => onChange(value)}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              className="h-[48px] flex-1 flex-row items-center justify-center gap-xs rounded-pill active:opacity-70"
            >
              {selected ? <Feather name={icon} size={18} color={colors.textOnPrimary} /> : null}
              <Text variant="bodyStrong" color={selected ? 'textOnPrimary' : 'textOnPrimaryLight'}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** One mode's list, kept while the other mode is shown so switching back is instant. */
interface FeedState {
  posts: FeedPost[];
  cursor: FeedCursor | null;
  loaded: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string | null;
}

const EMPTY_FEED: FeedState = {
  posts: [],
  cursor: null,
  loaded: false,
  refreshing: false,
  loadingMore: false,
  error: null,
};

/** Feed tab: recent check-ins across campus (or just friends'), newest first, paged. */
export default function FeedScreen({ onOpenSpot, onOpenUser, onFindFriends }: FeedScreenProps) {
  const colors = useColors();
  const [mode, setMode] = useState<FeedMode>('all');
  const friendsOnly = mode === 'friends';
  const [feeds, setFeeds] = useState<Record<FeedMode, FeedState>>({ all: EMPTY_FEED, friends: EMPTY_FEED });
  const { posts, cursor, loaded, refreshing, loadingMore, error } = feeds[mode];
  const { session } = useAuth();
  const currentUserId = session?.user.id ?? null;
  // Keeps each card's "Updated X min ago" counting while the feed stays open
  const now = useNow();
  const { top: safeTop, bottom } = useSafeAreaInsets();
  const ownHeaderInset = useOwnHeaderInset();
  const tabBarOverlap = Platform.OS === 'ios' ? bottom : 0;

  const updateFeed = useCallback(
    (target: FeedMode, patch: Partial<FeedState> | ((feed: FeedState) => Partial<FeedState>)) =>
      setFeeds((current) => {
        const feed = current[target];
        return { ...current, [target]: { ...feed, ...(typeof patch === 'function' ? patch(feed) : patch) } };
      }),
    [],
  );

  // Each first-page load gets an id per mode, so a slow older response can't overwrite a newer one
  const requestIds = useRef<Record<FeedMode, number>>({ all: 0, friends: 0 });

  const loadFirstPage = useCallback(
    async (target: FeedMode, { showSpinner = false }: { showSpinner?: boolean } = {}) => {
      const id = ++requestIds.current[target];
      if (showSpinner) updateFeed(target, { refreshing: true });
      try {
        const page = await getCampusFeed({ friendsOnly: target === 'friends' });
        if (id !== requestIds.current[target]) return;
        updateFeed(target, { posts: page.posts, cursor: page.nextCursor, error: null });
      } catch {
        if (id !== requestIds.current[target]) return;
        // A quiet refresh keeps the last list; only say so if nothing is shown or the user asked
        updateFeed(target, (feed) =>
          !feed.loaded || showSpinner ? { error: "Couldn't load the feed. Pull down to try again." } : {},
        );
      } finally {
        if (id === requestIds.current[target]) updateFeed(target, { loaded: true, refreshing: false });
      }
    },
    [updateFeed],
  );

  // Reload quietly whenever the tab regains focus or the toggle changes, so new check-ins show up.
  // The cached list stays on screen until the new one arrives.
  useFocusEffect(
    useCallback(() => {
      loadFirstPage(mode);
    }, [loadFirstPage, mode]),
  );

  const refresh = () => loadFirstPage(mode, { showSpinner: true });

  const changeMode = (next: FeedMode) => {
    if (next !== mode) setMode(next);
  };

  /** Shows the new counts right away, then saves. If saving fails, only this post goes back. */
  const vote = async (postId: number, selected: 1 | -1) => {
    const post = posts.find((item) => item.post_id === postId);
    if (!post) return;

    const previous = post.votes;
    const next = toggleVote(previous, selected);
    // The same post can be in both lists, so update it in each
    const setPostVotes = (votes: FeedPost['votes']) =>
      setFeeds((current) => {
        const update = (feed: FeedState) => ({
          ...feed,
          posts: feed.posts.map((item) => (item.post_id === postId ? { ...item, votes } : item)),
        });
        return { all: update(current.all), friends: update(current.friends) };
      });
    setPostVotes(next.votes);

    try {
      await setVote(postId, next.value);
    } catch (err) {
      console.error('Could not save vote:', err);
      setPostVotes(previous);
      Alert.alert('Vote not saved', 'Please try voting again.');
    }
  };

  const loadMore = async () => {
    if (!cursor || loadingMore || refreshing) return;
    const target = mode;
    const id = requestIds.current[target];
    updateFeed(target, { loadingMore: true });
    try {
      const page = await getCampusFeed({ cursor, friendsOnly: target === 'friends' });
      if (id !== requestIds.current[target]) return;
      updateFeed(target, (feed) => {
        // The newest posts can shift between pages; skip any we already show
        const seen = new Set(feed.posts.map((post) => post.post_id));
        return {
          posts: [...feed.posts, ...page.posts.filter((post) => !seen.has(post.post_id))],
          cursor: page.nextCursor,
        };
      });
    } catch {
      // Leave the cursor alone; scrolling to the end again retries
    } finally {
      updateFeed(target, { loadingMore: false });
    }
  };

  // A header that fades into the page, then the newest posts to swipe through, then the toggle across the width
  const header = (
    <View className="gap-md pb-md">
      <BrandBand variant="fade" title="Feed" style={{ paddingBottom: spacing.xl }}>
        {/* Regular weight so it reads as a subtitle under the bold title, just larger than body text */}
        <Text variant="body" color="textSecondary" style={{ fontSize: 22, lineHeight: 28 }}>
          See what's happening around Boston!
        </Text>
      </BrandBand>
      {/* One carousel per mode, the other hidden, so switching back doesn't reload its photos or lose its place */}
      {MODES.map(({ value }) => (
        <View key={value} style={value === mode ? undefined : { display: 'none' }}>
          <FeedHighlights
            posts={feeds[value].posts}
            loading={!feeds[value].loaded}
            onPress={onOpenSpot}
            now={now}
          />
        </View>
      ))}
      <View className="px-gutter">
        <FeedModeToggle mode={mode} onChange={changeMode} />
      </View>
    </View>
  );

  const emptyMessage = friendsOnly
    ? 'No posts from friends yet. Add friends to see their check-ins here.'
    : 'No check-ins yet. Check in at a spot to get campus started.';

  const empty = !loaded ? (
    <View className="items-center py-xl">
      <ActivityIndicator color={colors.primaryDark} />
    </View>
  ) : (
    <View className="mx-gutter gap-md rounded-xl border border-border bg-surface p-md">
      <Text variant="bodySmall" color="textSecondary">
        {error ?? emptyMessage}
      </Text>
      {friendsOnly && !error && onFindFriends ? (
        <Button label="Find friends" variant="secondary" onPress={onFindFriends} />
      ) : null}
    </View>
  );

  return (
    <FlatList
      className="flex-1 bg-background"
      contentInset={ownHeaderInset}
      data={posts}
      keyExtractor={(post) => String(post.post_id)}
      renderItem={({ item }) => (
        // The band spans the full width, so the gutter goes on each card instead of the list
        <View className="px-gutter">
          <FeedCard
            post={item}
            onPress={onOpenSpot}
            onPressAuthor={onOpenUser}
            onVote={vote}
            isOwnPost={currentUserId !== null && item.user_id === currentUserId}
            now={now}
          />
        </View>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={
        <View className="px-gutter py-lg">
          {loadingMore ? <ActivityIndicator color={colors.primaryDark} /> : null}
          {error && posts.length > 0 ? (
            <Text variant="caption" color="danger" className="text-center">
              {error}
            </Text>
          ) : null}
        </View>
      }
      ItemSeparatorComponent={() => <View className="h-md" />}
      // Profile and Saved get "automatic" from react-native-screens (it sets it on a tab's first scroll view),
      // which starts their band one status bar lower. Set here too, so the bands line up on every tab.
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: tabBarOverlap }}
      scrollIndicatorInsets={{ bottom: tabBarOverlap }}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryDark}
          // Below the status bar, since this screen draws under it
          progressViewOffset={safeTop}
        />
      }
    />
  );
}
