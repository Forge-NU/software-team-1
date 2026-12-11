import { StyleSheet, useColorScheme } from 'react-native';
import { vars } from 'nativewind';

import { darkColors, lightColors, type ColorName, type Colors } from './colors';

/** True when the device is set to dark mode (app.json's userInterfaceStyle is "automatic") */
export function useIsDarkMode(): boolean {
    return useColorScheme() === 'dark';
}

/** The semantic colors for the device's current light/dark setting */
export function useColors(): Colors {
    return useIsDarkMode() ? darkColors : lightColors;
}

type StyleObject = Parameters<typeof StyleSheet.create>[0];

/**
 * StyleSheet.create that follows light/dark mode. Both versions are built once, up front.
 *
 *   const useStyles = createStyles((colors) => ({ card: { backgroundColor: colors.surface } }));
 *   function Card() { const styles = useStyles(); ... }
 */
export function createStyles<T extends StyleObject>(factory: (colors: Colors) => T & StyleObject): () => Readonly<T> {
    const light = StyleSheet.create(factory(lightColors));
    const dark = StyleSheet.create(factory(darkColors));
    return function useStyles() {
        return useIsDarkMode() ? dark : light;
    };
}

// NativeWind color classes read these CSS variables (see tailwind.config.js)
const toVars = (colors: Colors) =>
    vars(Object.fromEntries((Object.keys(colors) as ColorName[]).map((name) => [`--color-${name}`, colors[name]])));
const lightVars = toVars(lightColors);
const darkVars = toVars(darkColors);

/** Style for the app's root View so NativeWind classes below it use the current mode's colors */
export function useThemeVars() {
    return useIsDarkMode() ? darkVars : lightVars;
}
