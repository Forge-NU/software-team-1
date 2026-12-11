import type { PropsWithChildren, ReactElement, ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ScreenProps extends PropsWithChildren {
  /** Usually a <TopBar>. It pads the top safe area itself. */
  header?: ReactNode;
  /** Wrap the content in a ScrollView (long pages, forms) */
  scroll?: boolean;
  /** Pad the bottom safe area. Leave off inside tabs; the tab bar already does it. Skipped for a scroll view on iOS, whose automatic insets do it */
  padBottom?: boolean;
  /** Classes for the content area, e.g. "gap-md pt-xl" */
  contentClassName?: string;
  /** Passed to the ScrollView when scroll is true (e.g. pull-to-refresh). */
  refreshControl?: ReactElement;
}

/** Page wrapper: background color, optional header, gutter on both sides. */
export function Screen({
  header,
  scroll = false,
  padBottom = false,
  contentClassName = '',
  refreshControl,
  children,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  // Only set when padding, so it doesn't override a bottom padding class
  const bottom = padBottom && !(scroll && Platform.OS === 'ios') ? { paddingBottom: insets.bottom } : undefined;
  const contentClass = `px-gutter ${contentClassName}`;

  return (
    <View className="flex-1 bg-background">
      {header}
      {scroll ? (
        <ScrollView
          className="flex-1"
          // No `grow`: iOS adds the header and tab bar insets on top of the content height,
          // so stretching it to fill the view would make a short page scrollable
          contentContainerClassName={contentClass}
          contentContainerStyle={bottom}
          keyboardShouldPersistTaps="handled"
          // Under a native header (iOS 26 glass), starts below it but scrolls up under it.
          // Keep vertical bounce on (the default): iOS only applies these insets when the
          // page counts as scrollable, so turning it off leaves short pages under the header
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      ) : (
        <View className={`flex-1 ${contentClass}`} style={bottom}>
          {children}
        </View>
      )}
    </View>
  );
}
