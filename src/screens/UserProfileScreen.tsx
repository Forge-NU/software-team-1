import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandBand, bandContentTop } from '@/components/BrandBand';
import { FEED_CARD_SHADOW, FeedCard } from '@/components/feed/FeedCard';
import FriendButton from '@/components/friends/FriendButton';
import AvatarViewer from '@/components/profile/AvatarViewer';
import { Avatar, Button, Text } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNow } from '@/hooks/useNow';
import { getUserProfile } from '@/lib/friends';
import { getCampusFeed, type FeedCursor, type FeedPost } from '@/lib/posts';
import { setVote, toggleVote } from '@/lib/votes';
import { spacing, useColors } from '@/theme';
import type { FriendStatus, PublicProfile } from '@/types/profile';

export interface UserProfileScreenProps {
  userId: string;
  onBack: () => void;
  onOpenSpot: (locationId: number) => void;
}

const AVATAR_SIZE = 96;
/** How far the avatar and the Follow button reach up over the band. */
const OVERLAP = AVATAR_SIZE / 2;

const STATUS_NOTES: Partial<Record<FriendStatus, (name: string) => string>> = {
  requested: (name) => `Request sent. You’ll be friends once ${name} adds you back.`,
  incoming: (name) => `${name} wants to be friends.`,
};

// Moving into or out of 'friends' changes their friend count by one
function friendCountAfter(profile: PublicProfile, next: FriendStatus) {
  if (next === 'friends' && profile.status !== 'friends') return profile.friendCount + 1;
  if (next !== 'friends' && profile.status === 'friends') return profile.friendCount - 1;
  return profile.friendCount;
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View className="flex-1 items-center py-md" accessible accessibilityLabel={`${value} ${label}`}>
      <Text variant="title">{value}</Text>
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

/**
 * Someone else's profile: the Profile tab's header band with a back button, their picture and About Me,
 * a Follow-style friend button, post and friend counts, then their posts as the same cards the Feed uses.
 */
export default function UserProfileScreen({ userId, onBack, onOpenSpot }: UserProfileScreenProps) {
  const colors = useColors();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [viewingAvatar, setViewingAvatar] = useState(false);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoaded = useRef(false);

  const { session } = useAuth();
  const currentUserId = session?.user.id ?? null;
  const now = useNow();
  const { top } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();

  const load = useCallback(
    async ({ showSpinner = false }: { showSpinner?: boolean } = {}) => {
      if (showSpinner) setRefreshing(true);
      try {
        const [nextProfile, page] = await Promise.all([
          getUserProfile(userId),
          getCampusFeed({ authorId: userId }),
        ]);
        setNotFound(nextProfile === null);
        setProfile(nextProfile);
        setPosts(page.posts);
        setCursor(page.nextCursor);
        setLoadFailed(false);
      } catch {
        // A quiet refresh keeps what's shown; only say so if nothing is, or the user asked
        if (!hasLoaded.current || showSpinner) setLoadFailed(true);
      } finally {
        hasLoaded.current = true;
        setRefreshing(false);
      }
    },
    [userId],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const loadMore = async () => {
    if (!cursor || loadingMore || refreshing) return;
    setLoadingMore(true);
    try {
      const page = await getCampusFeed({ authorId: userId, cursor });
      setPosts((current) => {
        const seen = new Set(current.map((post) => post.post_id));
        return [...current, ...page.posts.filter((post) => !seen.has(post.post_id))];
      });
      setCursor(page.nextCursor);
    } catch {
      // Scrolling to the end again retries
    } finally {
      setLoadingMore(false);
    }
  };

  /** Shows the new counts right away, then saves. If saving fails, only this post goes back. */
  const vote = async (postId: number, selected: 1 | -1) => {
    const post = posts.find((item) => item.post_id === postId);
    if (!post) return;

    const previous = post.votes;
    const next = toggleVote(previous, selected);
    setPosts((current) => current.map((item) => (item.post_id === postId ? { ...item, votes: next.votes } : item)));

    try {
      await setVote(postId, next.value);
    } catch (err) {
      console.error('Could not save vote:', err);
      setPosts((current) => current.map((item) => (item.post_id === postId ? { ...item, votes: previous } : item)));
      Alert.alert('Vote not saved', 'Please try voting again.');
    }
  };

  const changeStatus = (next: FriendStatus) =>
    setProfile((current) => (current ? { ...current, status: next, friendCount: friendCountAfter(current, next) } : current));

  const backButton = (
    <Pressable
      onPress={onBack}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel="Back"
      className="absolute h-[44px] w-[44px] items-center justify-center rounded-pill bg-surface active:opacity-70"
      style={{ left: spacing.md, top: bandContentTop(top) + spacing.xs, ...FEED_CARD_SHADOW }}
    >
      <Feather name="chevron-left" size={24} color={colors.primaryDark} />
    </Pressable>
  );

  if (!profile) {
    return (
      <View className="flex-1 bg-background">
        <BrandBand title="" style={{ paddingBottom: spacing.xl }} />
        {backButton}
        <View className="flex-1 items-center justify-center gap-xs p-xl">
          {notFound ? (
            <>
              <Feather name="user-x" size={28} color={colors.textSecondary} />
              <Text variant="bodyStrong">This account no longer exists</Text>
            </>
          ) : loadFailed && !refreshing ? (
            // No list yet, so there's nothing to pull down on: retry with a button instead
            <>
              <Text variant="caption" color="danger">
                Couldn't load this profile.
              </Text>
              <Button label="Try again" variant="secondary" onPress={() => load({ showSpinner: true })} />
            </>
          ) : (
            <ActivityIndicator color={colors.primaryDark} />
          )}
        </View>
      </View>
    );
  }

  const joined = new Date(profile.memberSince).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const note = STATUS_NOTES[profile.status]?.(profile.name);

  const header = (
    <View className="pb-md">
      <BrandBand title="" style={{ paddingBottom: OVERLAP + spacing.lg }} />
      {backButton}

      <View className="px-gutter" style={{ marginTop: -OVERLAP }}>
        {/* Picture on the left, friend button on the right, both straddling the band's bottom edge */}
        <View className="flex-row items-end justify-between">
          {/* Tap to see the picture full size. Just their initial has nothing to open. */}
          <Pressable
            onPress={() => setViewingAvatar(true)}
            disabled={!profile.avatarUrl}
            accessibilityRole={profile.avatarUrl ? 'imagebutton' : undefined}
            accessibilityLabel={profile.avatarUrl ? `${profile.name}'s profile picture` : undefined}
            accessibilityHint={profile.avatarUrl ? 'Opens it full screen' : undefined}
            className="rounded-pill border-4 border-background bg-background"
          >
            <Avatar name={profile.name} uri={profile.avatarUrl} size={AVATAR_SIZE} />
          </Pressable>
          {profile.status !== 'self' && (
            <View className="min-w-[140px] flex-row pb-xs" style={{ minHeight: 44 }}>
              <FriendButton
                userId={profile.userId}
                name={profile.name}
                status={profile.status}
                onChange={changeStatus}
                size="full"
              />
            </View>
          )}
        </View>

        <View className="gap-xs pt-sm">
          <Text variant="title" numberOfLines={2}>
            {profile.name}
          </Text>
          {profile.bio ? <Text variant="body">{profile.bio}</Text> : null}
          <View className="flex-row items-center gap-xxs">
            <Feather name="calendar" size={14} color={colors.textSecondary} />
            <Text variant="bodySmall" color="textSecondary">
              Joined {joined}
            </Text>
          </View>
          {note ? (
            <Text variant="caption" color="textSecondary">
              {note}
            </Text>
          ) : null}
        </View>

        {/* Posts and friends, side by side in one card with a divider */}
        <View className="mt-md flex-row rounded-xxl bg-surface" style={FEED_CARD_SHADOW}>
          <Stat value={profile.updateCount} label={profile.updateCount === 1 ? 'Post' : 'Posts'} />
          <View className="my-md w-px bg-border" />
          <Stat value={profile.friendCount} label={profile.friendCount === 1 ? 'Friend' : 'Friends'} />
        </View>

        {loadFailed ? (
          <Text variant="caption" color="danger" className="pt-sm text-center">
            Couldn't refresh this profile. Pull down to try again.
          </Text>
        ) : null}
      </View>
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      <FlatList
        className="flex-1"
        // Set here, since the loading view shows first and react-native-screens only sets it on the first scroll view.
        // That clears the tab bar; the top is taken back off so the band stays under the status bar, as while loading
        contentInsetAdjustmentBehavior="automatic"
        contentInset={{ top: -headerHeight }}
        data={posts}
        keyExtractor={(post) => String(post.post_id)}
        renderItem={({ item }) => (
          <View className="px-gutter">
            <FeedCard
              post={item}
              onPress={onOpenSpot}
              onVote={vote}
              isOwnPost={currentUserId !== null && item.user_id === currentUserId}
              now={now}
            />
          </View>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="mx-gutter items-center gap-xxs rounded-xl border border-border bg-surface p-lg">
            <Text variant="bodyStrong">No posts yet</Text>
            <Text variant="bodySmall" color="textSecondary" className="text-center">
              {profile.name} hasn’t checked in anywhere yet.
            </Text>
          </View>
        }
        ListFooterComponent={
          <View className="px-gutter py-lg">{loadingMore ? <ActivityIndicator color={colors.primaryDark} /> : null}</View>
        }
        ItemSeparatorComponent={() => <View className="h-md" />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load({ showSpinner: true })}
            tintColor={colors.primaryDark}
            // Below the status bar, since the band draws under it
            progressViewOffset={top}
          />
        }
      />
      <AvatarViewer
        name={profile.name}
        uri={viewingAvatar ? profile.avatarUrl : null}
        onClose={() => setViewingAvatar(false)}
      />
    </View>
  );
}
