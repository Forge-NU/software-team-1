import { Image, Pressable, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { useColors } from '@/theme';

export const GALLERY_COLUMNS = 3;
export const GALLERY_GAP = 2;

export type ViewMode = 'list' | 'gallery';

/** One photo in the grid. */
export interface GalleryItem {
  id: string;
  locationId: number;
  locationName: string;
  /** Null shows an empty tile. */
  photoUrl: string | null;
}

/** Edge length of a tile when the grid spans the whole screen width. */
export function useGalleryTileSize() {
  const { width } = useWindowDimensions();
  return (width - GALLERY_GAP * (GALLERY_COLUMNS - 1)) / GALLERY_COLUMNS;
}

/** Splits items into rows of `perRow`. */
export function chunk<T>(items: T[], perRow: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
  return rows;
}

/** Switches between a profile's posts as cards and as a grid of photos. */
export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  const colors = useColors();
  const options: { mode: ViewMode; icon: 'list' | 'grid'; label: string }[] = [
    { mode: 'gallery', icon: 'grid', label: 'Gallery view' },
    { mode: 'list', icon: 'list', label: 'List view' },
  ];

  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border }}
    >
      {options.map((option) => {
        const selected = option.mode === mode;
        return (
          <Pressable
            key={option.mode}
            onPress={() => onChange(option.mode)}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 44,
              borderBottomWidth: 2,
              borderBottomColor: selected ? colors.primaryDark : 'transparent',
              marginBottom: -1,
            }}
          >
            <Feather name={option.icon} size={22} color={selected ? colors.primaryDark : colors.textSecondary} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row of up to three square photos. Tap opens the spot; long press (if given) is for owner actions. */
export function GalleryRow({
  row,
  size,
  onOpenSpot,
  onLongPress,
}: {
  row: GalleryItem[];
  size: number;
  onOpenSpot: (locationId: number) => void;
  onLongPress?: (item: GalleryItem) => void;
}) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: GALLERY_GAP }}>
      {row.map((item) => (
        <Pressable
          key={item.id}
          onPress={() => onOpenSpot(item.locationId)}
          onLongPress={onLongPress ? () => onLongPress(item) : undefined}
          accessibilityRole="imagebutton"
          accessibilityLabel={`Post at ${item.locationName}`}
          accessibilityHint="Opens the spot"
          style={{ width: size, height: size, backgroundColor: colors.border }}
        >
          {item.photoUrl ? (
            <Image source={{ uri: item.photoUrl }} style={{ width: size, height: size }} resizeMode="cover" />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}
