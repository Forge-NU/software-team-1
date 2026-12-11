import { createElement } from 'react';
import { Platform, View } from 'react-native';
import { DarkTheme, DefaultTheme, type NativeStackNavigationOptions } from 'expo-router';

import { typography } from './typography';
import { useColors, useIsDarkMode } from './useTheme';

/**
 * Native stack header styling for the current light/dark mode, shared by the root stack and each tab's stack.
 *
 * On iOS 26+ the header is transparent Liquid Glass and screens start underneath it.
 * Give each screen's main ScrollView / FlatList `contentInsetAdjustmentBehavior="automatic"`
 * so its content starts below the header but still scrolls up under the glass.
 */
export function useStackScreenOptions(): NativeStackNavigationOptions {
    const colors = useColors();
    return {
        contentStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primaryDark,
        headerTitleStyle: {
            fontFamily: typography.heading.fontFamily,
            fontSize: typography.heading.fontSize,
            color: colors.textPrimary,
        },
        headerTitleAlign: 'center',
        // Chevron only; otherwise iOS labels it with the previous screen's title, e.g. "(tabs)"
        headerBackButtonDisplayMode: 'minimal',
    };
}

/** React Navigation theme for the root ThemeProvider, so headers and tab bars drawn by navigation match */
export function useNavigationTheme() {
    const colors = useColors();
    const base = useIsDarkMode() ? DarkTheme : DefaultTheme;
    return {
        ...base,
        colors: {
            ...base.colors,
            primary: colors.primaryDark,
            background: colors.background,
            card: colors.surface,
            text: colors.textPrimary,
            border: colors.border,
            notification: colors.danger,
        },
    };
}

/** An empty title view. Returning null instead would make iOS draw the native title */
export const emptyHeaderTitle = () => createElement(View);

/** Hides the title in the bar but keeps it for the back button's long-press menu, which lists earlier screens by title */
const hiddenTitle = (title: string): NativeStackNavigationOptions => ({ title, headerTitle: emptyHeaderTitle });

/**
 * For screens that draw their own header band. On iOS the native bar stays shown but empty, since
 * hiding it makes iOS 26 snap the back button to the screen edge while swiping back to this screen
 */
export function ownHeaderScreenOptions(title: string): NativeStackNavigationOptions {
    return Platform.OS === 'ios'
        ? { headerShown: true, headerTransparent: true, headerBackVisible: false, ...hiddenTitle(title) }
        : { headerShown: false, title };
}

/** Like ownHeaderScreenOptions, but for a pushed screen: the native back button floats over its band */
export function ownHeaderWithBackScreenOptions(title: string): NativeStackNavigationOptions {
    return { headerShown: true, headerTransparent: true, ...hiddenTitle(title) };
}
