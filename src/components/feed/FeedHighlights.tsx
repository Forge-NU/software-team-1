import { useState } from 'react';
import { Image, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { CrowdBadge } from '@/components/SpotStatus';
import { Text } from '@/components/ui';
import type { FeedPost } from '@/lib/posts';
import { authorName, crowdLabel, formatTimeAgo } from '@/lib/spotFormat';
import { useColors } from '@/theme';

/** How many of the newest posts the carousel shows. */
export const HIGHLIGHT_COUNT = 3;

const CARD_HEIGHT = 180;

// Darkens the photo so the white name and time stay readable on any picture
const PHOTO_SHADE = 'rgba(0, 0, 0, 0.3)';
const TEXT_SHADOW = {
  textShadowColor: 'rgba(0, 0, 0, 0.5)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 4,
};

interface FeedHighlightsProps {
  /** The newest posts, newest first; only the first HIGHLIGHT_COUNT are shown. */
  posts: FeedPost[];
  /** True before the first page arrives: shows an empty card so nothing below jumps when it loads. */
  loading?: boolean;
  onPress: (locationId: number) => void;
  /** Pass useNow() from the screen so "Updated X min ago" keeps counting. */
  now: number;
}

/**
 * The newest check-ins as full-width photo cards you swipe through, with dots under them.
 * Each card shows the spot, its crowd level, and how fresh the report is. Tapping one opens the spot.
 */
export function FeedHighlights({ posts, loading = false, onPress, now }: FeedHighlightsProps) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const shown = posts.slice(0, HIGHLIGHT_COUNT);

  if (loading) {
    return (
      <View className="gap-sm">
        <View className="mx-gutter rounded-xxl bg-primaryLight" style={{ height: CARD_HEIGHT }} />
        {/* Same height as the dots row */}
        <View className="h-2" />
      </View>
    );
  }
  if (shown.length === 0) return null;

  const current = Math.min(index, shown.length - 1);

  return (
    <View className="gap-sm">
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {shown.map((post, i) => {
          const author = authorName(post.author_name);
          const age = formatTimeAgo(post.created_at, now);
          const crowd = `${crowdLabel(post.crowd_level_id)} crowd`;
          const a11yLabel = `${post.location_name}, ${crowd}, updated ${age} by ${author}. ${i + 1} of ${shown.length}`;
          return (
            // Each page is the screen's width, so paging stops with the card centered between the gutters
            <View key={post.post_id} style={{ width }} className="px-gutter">
              <Pressable
                onPress={() => onPress(post.location_id)}
                accessibilityRole="button"
                accessibilityLabel={a11yLabel}
                accessibilityHint="Opens this spot"
                className="overflow-hidden rounded-xxl bg-primaryLight active:opacity-90"
                style={{ height: CARD_HEIGHT }}
              >
                {post.photo_url ? (
                  <Image
                    source={{ uri: post.photo_url }}
                    className="absolute h-full w-full"
                    resizeMode="cover"
                    accessibilityIgnoresInvertColors
                  />
                ) : null}
                <View className="absolute h-full w-full" style={{ backgroundColor: PHOTO_SHADE }} />

                <View className="absolute right-sm top-sm">
                  <CrowdBadge levelId={post.crowd_level_id} />
                </View>

                <View className="absolute bottom-0 left-0 right-0 gap-xxs p-md">
                  <Text variant="title" color="textOnMedia" numberOfLines={1} style={TEXT_SHADOW}>
                    {post.location_name}
                  </Text>
                  {/* Freshness as icon + text, never a pill */}
                  <View className="flex-row items-center gap-xxs">
                    <Feather name="clock" size={14} color={colors.textOnMedia} />
                    <Text variant="bodySmall" color="textOnMedia" numberOfLines={1} style={TEXT_SHADOW}>
                      Updated {age} · {author}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>

      {shown.length > 1 ? (
        <View
          className="h-2 flex-row items-center justify-center gap-xs"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {shown.map((post, i) => (
            <View
              key={post.post_id}
              className={`h-2 w-2 rounded-pill ${i === current ? 'bg-primaryDark' : 'bg-border'}`}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
