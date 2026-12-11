import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import Animated, {
  Easing,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector } from 'react-native-gesture-handler';
import { Feather } from '@expo/vector-icons';

import { Avatar } from '../components/ui';
import PhotoViewer from '../components/spot/PhotoViewer';
import SaveButton from '../components/spot/SaveButton';
import { useSpotStyles } from '../components/spot/styles';
import { useHeaderOverlap } from '../hooks/useHeaderOverlap';
import { useSpotBookmark } from '../hooks/useSpotBookmark';
import { useVerticalSwipe } from '../hooks/useVerticalSwipe';
import { formatDayLabel, formatTimeAgo } from '../lib/formatTime';
import { getLocation } from '../lib/places';
import { getRecentPhotos, type RecentPhoto } from '../lib/posts';
import { authorName, plural } from '../lib/spotFormat';
import type { Location } from '../types/location';
import { createStyles, radius, spacing, typography, useColors } from '../theme';

interface PhotoGalleryScreenProps {
  locationId: number;

  /** Photo to open full screen right away. */
  initialPhotoId?: number;

  onBack: () => void;
}

/** How much of the screen edge is left for the neighbouring cards to peek into. */
const SIDE_INSET = 50;
/** Space between cards. */
const CARD_GAP = 14;
/** Tallest the photo gets relative to the card's width; shorter screens get a shorter photo. */
const MAX_PHOTO_ASPECT = 1.3;
const MIN_PHOTO_HEIGHT = 160;
/** Room under the photo for who posted and a two-line caption (see cardInfo). */
const CARD_INFO_HEIGHT = 100;
/** Room for the page dots (see dots). */
const DOTS_HEIGHT = 18;
/** Space kept above and below the carousel. */
const EDGE_GAP = 16;
/** Padding above and below the cards, so the tilted stack's corners aren't clipped. */
const CAROUSEL_PADDING = 12;
/** Most page dots shown at once; with more days they slide along with the current one. */
const MAX_DOTS = 5;
/** Tilts (degrees) of the cards showing behind the top one when a day has several photos. */
const STACK_TILTS = [-3, 4];
/** How cards glide to their new places when a stack moves. */
const STACK_TIMING = { duration: 260, easing: Easing.out(Easing.cubic) };
const MAX_AVATARS = 3;

/** One day's photos, newest first. */
interface DayGroup {
  label: string;
  photos: RecentPhoto[];
}

/** Photos come newest first, so each day's photos are already together. */
function groupByDay(photos: RecentPhoto[]): DayGroup[] {
  const days: DayGroup[] = [];
  for (const photo of photos) {
    const label = formatDayLabel(photo.created_at);
    const last = days[days.length - 1];
    if (last?.label === label) last.photos.push(photo);
    else days.push({ label, photos: [photo] });
  }
  return days;
}

/** Which day each photo is in, by its place in the full newest-first list. */
function dayOfPhoto(days: DayGroup[]): number[] {
  return days.flatMap((day, d) => day.photos.map(() => d));
}

/** The window of page dots to show: at most MAX_DOTS, keeping the current one inside it. */
function dotWindow(count: number, current: number): number[] {
  const size = Math.min(count, MAX_DOTS);
  const start = Math.max(0, Math.min(current - Math.floor(size / 2), count - size));
  return Array.from({ length: size }, (_, i) => start + i);
}

/**
 * A spot's recent photos as a swipeable carousel, one card per day, newest first. A day with
 * several photos (from anyone) is a stack of cards. Tapping a card opens the photos full
 * screen at that day's newest, and the carousel follows along as you swipe through them.
 */
export default function PhotoGalleryScreen({
  locationId,
  initialPhotoId,
  onBack,
}: PhotoGalleryScreenProps) {
  const colors = useColors();
  const styles = useStyles();
  const [location, setLocation] = useState<Location | null>(null);

  const [photos, setPhotos] = useState<RecentPhoto[]>([]);
  /** The photo open full screen, by its place in `photos`, or null for the carousel. */
  const [viewing, setViewing] = useState<number | null>(null);
  /** The day centred in the carousel. */
  const [current, setCurrent] = useState(0);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);
  /** Height between the header and the tab bar, once measured. */
  const [areaHeight, setAreaHeight] = useState(0);
  const { saved, toggle: toggleSaved } = useSpotBookmark(locationId);
  const headerOverlap = useHeaderOverlap();

  // The page doesn't scroll, so the photo shrinks to fit everything on short screens
  const { width } = useWindowDimensions();
  const cardWidth = width - SIDE_INSET * 2;
  const interval = cardWidth + CARD_GAP;
  const roomForPhoto =
    areaHeight - EDGE_GAP * 2 - CAROUSEL_PADDING * 2 - CARD_INFO_HEIGHT - DOTS_HEIGHT;
  const photoHeight = Math.max(
    MIN_PHOTO_HEIGHT,
    Math.round(Math.min(cardWidth * MAX_PHOTO_ASPECT, roomForPhoto))
  );

  const days = useMemo(() => groupByDay(photos), [photos]);
  const photoDays = useMemo(() => dayOfPhoto(days), [days]);

  const listRef = useRef<FlatList<DayGroup>>(null);
  const scrollX = useSharedValue(0);
  const lastDay = useSharedValue(0);

  const loadGallery = useCallback(async () => {
    setLoading(true);
    setError(null);
    setViewing(null);
    setCurrent(0);

    try {
      const [locationData, photoData] = await Promise.all([
        getLocation(locationId),
        getRecentPhotos(locationId),
      ]);
      setLocation(locationData);
      setPhotos(photoData);

      if (!locationData) {
        setError('This spot could not be found.');
        return;
      }

      // Opens straight on the requested photo if it's among these; otherwise just the carousel
      const start = photoData.findIndex((p) => p.photo_id === initialPhotoId);
      if (start >= 0) setViewing(start);
    } catch (err) {
      console.error(
        "Failed to load photo gallery:",
        err,
      );

      setError(
        "Could not load photos. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [locationId, initialPhotoId]);

  useEffect(() => {
    loadGallery();
  }, [loadGallery]);

  // Tracks the centred card while swiping, so the dots follow along
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
      // Clamped, since bouncing past either end can scroll beyond the first or last card
      const day = Math.min(
        Math.max(Math.round(event.contentOffset.x / interval), 0),
        days.length - 1
      );
      if (day !== lastDay.value) {
        lastDay.value = day;
        scheduleOnRN(setCurrent, day);
      }
    },
  });

  const scrollToDay = (day: number, animated = true) =>
    listRef.current?.scrollToOffset({ offset: day * interval, animated });

  // The spot's name is the header title; blank until it loads
  const header = (
    <Stack.Screen
      options={{
        title: location?.name ?? '',
        headerRight: () => <SaveButton saved={saved} onPress={toggleSaved} />,
      }}
    />
  );

  if (loading || error || days.length === 0) {
    return (
      <View style={styles.centerState}>
        {header}
        {loading ? (
          <>
            <ActivityIndicator size="large" color={colors.primaryDark} />
            <Text style={styles.stateText}>Loading photos...</Text>
          </>
        ) : (
          <>
            <Text style={styles.stateTitle}>
              {error ? 'Unable to load gallery' : 'No photos yet'}
            </Text>
            <Text style={styles.stateText}>
              {error ?? 'Photos shared at this spot will appear here.'}
            </Text>
            {error && (
              <Pressable style={styles.button} onPress={loadGallery}>
                <Text style={styles.linkText}>Try again</Text>
              </Pressable>
            )}
            <Pressable onPress={onBack} style={styles.link}>
              <Text style={styles.linkText}>Back to spot</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  return (
    // Doesn't scroll, so pad below the glass header (iOS 26) and above the tab bar
    <SafeAreaView style={[styles.container, { paddingTop: headerOverlap }]} edges={['bottom']}>
      {header}

      {/* The carousel is sized to this space and centred in it */}
      <View
        style={styles.carouselArea}
        onLayout={(event) => setAreaHeight(event.nativeEvent.layout.height)}
      >
        {areaHeight > 0 && (
          <>
            <Animated.FlatList
              ref={listRef}
              data={days}
              keyExtractor={(day) => day.label}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={interval}
              decelerationRate="fast"
              disableIntervalMomentum
              style={styles.carouselList}
              contentContainerStyle={styles.carousel}
              // Starts on the day of the photo it opened on, if any
              onLayout={() => viewing !== null && scrollToDay(photoDays[viewing], false)}
              onScroll={onScroll}
              scrollEventThrottle={16}
              renderItem={({ item, index }) => (
                <DayCard
                  day={item}
                  index={index}
                  width={cardWidth}
                  photoHeight={photoHeight}
                  interval={interval}
                  scrollX={scrollX}
                  onOpen={(photo) => {
                    scrollToDay(index);
                    setViewing(photos.indexOf(photo));
                  }}
                />
              )}
            />

            {days.length > 1 && (
              <View style={styles.dots} importantForAccessibility="no-hide-descendants">
                {dotWindow(days.length, current).map((i) => (
                  <View
                    key={i}
                    style={[
                      styles.dot,
                      i === current
                        ? styles.dotActive
                        : Math.abs(i - current) === 1
                          ? styles.dotNear
                          : styles.dotFar,
                    ]}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </View>

      <PhotoViewer
        photos={photos}
        startIndex={viewing}
        onClose={() => setViewing(null)}
        // The carousel follows along, so closing lands on the day you were looking at
        onIndexChange={(index) => scrollToDay(photoDays[index], false)}
      />
    </SafeAreaView>
  );
}

interface DayCardProps {
  day: DayGroup;
  index: number;
  width: number;
  photoHeight: number;
  interval: number;
  scrollX: SharedValue<number>;
  /** Opens the given photo full screen. */
  onOpen: (photo: RecentPhoto) => void;
}

/**
 * One carousel card per day. With more than one photo it's a stack: the rest peek out behind
 * the top one, and swiping the top one up or down sends it to the back.
 */
function DayCard({ day, index, width, photoHeight, interval, scrollX, onOpen }: DayCardProps) {
  const styles = useStyles();
  /** How many photos have been swiped to the back of the stack. */
  const [shift, setShift] = useState(0);
  const count = day.photos.length;
  const next = () => setShift((s) => s + 1);

  // Everyone who posted that day, newest first, without repeats, with their profile picture
  const avatars = new Map<string, string | null>();
  for (const p of day.photos) {
    const name = authorName(p.author_name);
    if (!avatars.has(name)) avatars.set(name, p.author_avatar_url);
  }
  const authors = [...avatars].map(([name, uri]) => ({ name, uri }));
  const who =
    authors.length > 1 ? `${authors[0].name} + ${plural(authors.length - 1, 'other')}` : authors[0]?.name;

  // Full size when centred; the neighbours shrink and fade as they move aside
  const animatedStyle = useAnimatedStyle(() => {
    const range = [(index - 1) * interval, index * interval, (index + 1) * interval];
    return {
      opacity: interpolate(scrollX.value, range, [0.55, 1, 0.55], 'clamp'),
      transform: [{ scale: interpolate(scrollX.value, range, [0.92, 1, 0.92], 'clamp') }],
    };
  });

  return (
    <Animated.View
      style={[styles.cardSlot, { width, height: photoHeight + CARD_INFO_HEIGHT }, animatedStyle]}
    >
      {/* Every photo stays mounted, so moving through the stack never reloads an image */}
      {day.photos.map((photo, i) => (
        <StackCard
          key={photo.photo_id}
          photo={photo}
          depth={(i - (shift % count) + count) % count}
          count={count}
          label={day.label}
          who={who}
          authors={authors}
          photoHeight={photoHeight}
          onNext={next}
          onOpen={() => onOpen(photo)}
        />
      ))}
    </Animated.View>
  );
}

interface StackCardProps {
  photo: RecentPhoto;
  /** Place in the stack: 0 on top, then 1, 2, ... behind it. */
  depth: number;
  count: number;
  label: string;
  /** Who posted that day, e.g. "Maya R. + 1 other", and their names for the avatars. */
  who: string;
  /** Everyone who posted that day, with their profile picture. */
  authors: { name: string; uri: string | null }[];
  photoHeight: number;
  onNext: () => void;
  onOpen: () => void;
}

/**
 * One photo's card in a day's stack. On top it can be tapped or swiped; behind, it's tilted
 * and a little smaller, and only its edges show. Moving between places animates.
 */
function StackCard({
  photo,
  depth,
  count,
  label,
  who,
  authors,
  photoHeight,
  onNext,
  onOpen,
}: StackCardProps) {
  const colors = useColors();
  const styles = useStyles();
  const spotStyles = useSpotStyles();
  const isTop = depth === 0;
  const ago = formatTimeAgo(photo.created_at);

  // The same swipe that closes the full-screen viewer; here it sends this card to the back
  const travel = photoHeight;
  const { gesture, offsetY } = useVerticalSwipe(travel, onNext, isTop && count > 1);

  // Glides to its new place when the stack moves; a card just swiped away slides back in
  // underneath (it's drawn behind the others by then)
  const place = useSharedValue(depth);
  useEffect(() => {
    place.value = withTiming(depth, STACK_TIMING);
    if (!isTop) offsetY.value = withTiming(0, STACK_TIMING);
  }, [depth]);

  const style = useAnimatedStyle(() => ({
    // Fades as it's swiped away; cards deeper than the visible stack are hidden
    opacity:
      interpolate(Math.abs(offsetY.value), [0, travel], [1, 0], 'clamp') *
      interpolate(place.value, [STACK_TILTS.length, STACK_TILTS.length + 1], [1, 0], 'clamp'),
    transform: [
      { translateY: offsetY.value },
      { rotate: `${interpolate(place.value, [0, 1, 2], [0, ...STACK_TILTS], 'clamp')}deg` },
      { scale: interpolate(place.value, [0, 2], [1, 0.95], 'clamp') },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.stackCard, { zIndex: count - depth }, style]}
        pointerEvents={isTop ? 'auto' : 'none'}
        importantForAccessibility={isTop ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!isTop}
      >
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${plural(count, 'photo')} from ${who}, ${ago}`}
          accessibilityHint="Opens the photo full screen"
          // Swiping isn't available to screen readers, so a stack also has an action for it
          accessibilityActions={count > 1 ? [{ name: 'next', label: 'Next photo' }] : []}
          onAccessibilityAction={onNext}
          style={styles.card}
        >
          <View style={{ height: photoHeight }}>
            <Image source={{ uri: photo.thumb_url || photo.url }} style={StyleSheet.absoluteFill}/>
            {count > 1 && (
              <View style={[spotStyles.photoBadge, styles.countBadge]}>
                <Feather name="image" size={12} color={colors.textOnMedia} />
                <Text style={spotStyles.photoBadgeText}>{count}</Text>
              </View>
            )}
          </View>

          <View style={styles.cardInfo}>
            <View style={styles.authorRow}>
              <View style={styles.avatars}>
                {authors.slice(0, MAX_AVATARS).map(({ name, uri }, i) => (
                  <Avatar
                    key={name}
                    name={name}
                    uri={uri}
                    size={28}
                    style={i > 0 && styles.avatarOverlap}
                  />
                ))}
              </View>
              <Text style={styles.authorName} numberOfLines={1}>
                {who}
              </Text>
              <Text style={styles.ago}>· {ago}</Text>
            </View>
            {photo.caption ? (
              <Text style={styles.caption} numberOfLines={2}>
                {photo.caption}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const useStyles = createStyles((colors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  carouselArea: {
    flex: 1,
    justifyContent: 'center',
  },
  carouselList: {
    flexGrow: 0,
  },
  carousel: {
    paddingHorizontal: SIDE_INSET - CARD_GAP / 2,
    paddingVertical: CAROUSEL_PADDING,
    alignItems: 'flex-start',
  },
  cardSlot: {
    marginHorizontal: CARD_GAP / 2,
  },
  card: {
    flex: 1,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  // Every card in a stack fills the slot, so those behind show only their tilted edges
  stackCard: {
    ...StyleSheet.absoluteFill,
  },
  countBadge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
  },
  cardInfo: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    gap: spacing.xs - 2,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  avatars: {
    flexDirection: 'row',
  },
  // Overlapping avatars, each ringed in white so they stay apart
  avatarOverlap: {
    marginLeft: -10,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  authorName: {
    ...typography.label,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  ago: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  caption: {
    ...typography.bodySmall,
    color: colors.textPrimary,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: spacing.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.primaryDark,
  },
  dotNear: {
    backgroundColor: colors.primary,
  },
  dotFar: {
    backgroundColor: colors.border,
  },

  centerState: {
    flex: 1,
    padding: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },

  stateTitle: {
    ...typography.title,
    color: colors.textPrimary,
    textAlign: "center",
  },

  stateText: {
    ...typography.bodySmall,
    marginTop: spacing.xs,
    color: colors.textSecondary,
    textAlign: "center",
  },

  button: {
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
  },
  link: {
    marginTop: spacing.md,
    padding: spacing.xs,
  },

  linkText: {
    ...typography.label,
    color: colors.primaryDark,
  },
}));
