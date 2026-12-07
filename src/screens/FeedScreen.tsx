import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  useWindowDimensions,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandBand } from '@/components/BrandBand';
import { FeedCard } from '@/components/feed/FeedCard';
import { Text } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNow } from '@/hooks/useNow';
import { getCampusFeed, type FeedCursor, type FeedPost } from '@/lib/posts';
import { setVote, toggleVote } from '@/lib/votes';
import { PROFILE_BAND_HEIGHT } from '@/screens/ProfileScreen';
import { colors, spacing } from '@/theme';

export interface FeedScreenProps {
  onOpenSpot: (locationId: number) => void;
  onOpenUser?: (userId: string) => void;
}

type FeedMode = 'all' | 'friends';

/** The globe matches the Feed tab's icon; the people icon matches Profile's friends row. */
const MODES: { value: FeedMode; label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { value: 'all', label: 'All posts', icon: 'globe' },
  { value: 'friends', label: "Friends' posts", icon: 'users' },
];

/** Below this screen width (e.g. iPhone SE) the options get less side padding, so the toggle fits beside "Spotted". */
const NARROW_SCREEN = 380;

/**
 * Two-option switch beside the wordmark: everyone's check-ins, or only your friends'.
 * The chosen option shows its icon. It's 48pt tall, but the -2pt vertical margin keeps the wordmark row at 44pt,
 * like Profile's buttons, so "Spotted" sits at the same height on both tabs.
 */
function FeedModeToggle({ mode, onChange }: { mode: FeedMode; onChange: (mode: FeedMode) => void }) {
  const narrow = useWindowDimensions().width < NARROW_SCREEN;
  return (
    <View
      className="-my-[2px] flex-row rounded-pill bg-surface p-xxs"
      style={{
        shadowColor: colors.primaryDark,
        shadowOpacity: 0.15,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 2,
      }}
      accessibilityRole="radiogroup"
      accessibilityLabel="Whose posts to show"
    >
      {MODES.map(({ value, label, icon }) => {
        const selected = value === mode;
        return (
          <Pressable
            key={value}
            onPress={() => onChange(value)}
            hitSlop={{ top: 2, bottom: 2 }}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            className={[
              'h-[40px] flex-row items-center gap-xxs rounded-pill active:opacity-70',
              narrow ? 'px-sm' : 'px-md',
              selected ? 'bg-primaryDark' : '',
            ].join(' ')}
          >
            {selected ? <Feather name={icon} size={16} color={colors.textOnPrimary} /> : null}
            <Text variant="label" color={selected ? 'textOnPrimary' : 'textOnPrimaryLight'}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Feed tab: recent check-ins across campus (or just friends'), newest first, paged. */
export default function FeedScreen({ onOpenSpot, onOpenUser }: FeedScreenProps) {
  const [mode, setMode] = useState<FeedMode>('all');
  const friendsOnly = mode === 'friends';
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
  const { top: safeTop, bottom } = useSafeAreaInsets();
  const tabBarOverlap = Platform.OS === 'ios' ? bottom : 0;

  // Each first-page load gets an id, so a slow older response can't overwrite a newer one
  const requestId = useRef(0);
  const hasLoaded = useRef(false);

  const loadFirstPage = useCallback(
    async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
      const id = ++requestId.current;
      if (showSpinner) setRefreshing(true);
      try {
        const page = await getCampusFeed({ friendsOnly });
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
    [friendsOnly],
  );

  // Reload quietly whenever the tab regains focus, so new check-ins show up.
  // Also runs when the toggle changes, since loadFirstPage changes with it.
  useFocusEffect(
    useCallback(() => {
      loadFirstPage();
    }, [loadFirstPage]),
  );

  const refresh = () => loadFirstPage({ showSpinner: true });

  /** Clears the other mode's posts and shows the spinner; the focus effect above loads the new list. */
  const changeMode = (next: FeedMode) => {
    if (next === mode) return;
    // Drops any page still loading for the old mode
    requestId.current++;
    hasLoaded.current = false;
    setPosts([]);
    setCursor(null);
    setError(null);
    setLoaded(false);
    setRefreshing(false);
    setMode(next);
  };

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
      const page = await getCampusFeed({ cursor, friendsOnly });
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

  // Same band as Profile and Saved, ending at the same y (safeTop + spacing.sm + PROFILE_BAND_HEIGHT).
  // The toggle takes the right side of the wordmark row, where Profile has its buttons.
  const header = (
    <View className="pb-md">
      <BrandBand
        style={{ height: safeTop + spacing.sm + PROFILE_BAND_HEIGHT }}
        actions={<FeedModeToggle mode={mode} onChange={changeMode} />}
      >
        <Text variant="heading" accessibilityRole="header">
          Your Feed
        </Text>
      </BrandBand>
    </View>
  );

  const emptyMessage = friendsOnly
    ? 'No posts from friends yet. Add friends from your profile to see their check-ins here.'
    : 'No check-ins yet. Check in at a spot to get campus started.';

  const empty = !loaded ? (
    <View className="items-center py-xl">
      <ActivityIndicator color={colors.primaryDark} />
    </View>
  ) : (
    <View className="mx-gutter rounded-xl border border-border bg-surface p-md">
      <Text variant="bodySmall" color="textSecondary">
        {error ?? emptyMessage}
      </Text>
    </View>
  );

  return (
    <FlatList
      className="flex-1 bg-background"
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
      ItemSeparatorComponent={() => <View className="h-sm" />}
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
