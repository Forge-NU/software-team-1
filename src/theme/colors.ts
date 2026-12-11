/**
 * Raw color values from the Figma Style Guide / Hi-Fis, plus the dark mode palette.
 * Not exported on purpose: screens use the semantic roles below.
 */
const palette = {
    blue50: '#F7FBFF',
    blue100: '#E3F1FB',
    blue200: '#D9E7F5',
    blue400: '#99C3E4',
    blue700: '#176FD3',
    gray300: '#BDBDBD',
    gray500: '#6B7280',
    gray900: '#111827',
    red600: '#DC2626',
    green100: '#DCFCE7',
    green700: '#15803D',
    amber100: '#FEF3C7',
    amber700: '#B45309',
    red100: '#FEE2E2',
    red700: '#B91C1C',
    white: '#FFFFFF',
    black: '#000000',

    // Dark mode: pure black page with slightly blue-tinted surfaces
    navy800: '#121B26',
    navy700: '#243447',
    navy600: '#16324F',
    navy500: '#1E4266',
    navy300: '#5F6E80',
    blue300Dark: '#5AA2F0',
    blue100Dark: '#BFDCF5',
    gray100Dark: '#E6EDF5',
    gray400Dark: '#9AA8B8',
    green400: '#4ADE80',
    green950: '#0F2E1C',
    amber400: '#FBBF24',
    amber950: '#3A2A0A',
    red400: '#F87171',
    red950: '#3B1416',
} as const;

/**
 * Semantic colors for light mode. Don't import these directly in screens: use `useColors()` or
 * `createStyles()` from '@/theme' so the app follows the device's light/dark setting.
 * NativeWind classes (`bg-primaryDark`, `text-textSecondary`, ...) switch automatically.
 *
 * Green, amber and red are reserved for crowdedness and report-freshness status
 * (CLAUDE.md), so they are not brand colors. `danger` is only for errors and destructive actions.
 */
export const lightColors = {
    /** "Spotted" wordmark, map pins, light accents */
    primary: palette.blue400,
    /** Secondary button fill, active tab tile, icon tiles */
    primaryLight: palette.blue100,
    /** A step stronger than primaryLight: Saved's header band */
    primaryLightStrong: palette.blue200,
    /** Primary buttons, links, active tab label */
    primaryDark: palette.blue700,
    /** Page background */
    background: palette.blue50,
    /** Headers, cards, inputs, tab bar */
    surface: palette.white,
    border: palette.blue200,
    textPrimary: palette.gray900,
    textSecondary: palette.gray500,
    /** Input placeholders */
    textPlaceholder: palette.gray300,
    /** Text on primaryLight surfaces */
    textOnPrimaryLight: palette.blue700,
    /** Text on primaryDark surfaces */
    textOnPrimary: palette.white,
    /** Text and icons over photos, the map, or dark scrims. White in both modes */
    textOnMedia: palette.white,
    danger: palette.red600,
    /** Pill or fill behind danger-colored icons, e.g. an active downvote */
    dangerSurface: palette.red100,
    /** Confirmation messages, e.g. "Password updated" */
    success: palette.green700,
    shadow: palette.black,
    /**
     * Crowdedness (Empty/Quiet, Moderate, Busy/Packed). The base color is for text, icons
     * and dots; `...Surface` is the pill behind it. Always pair with a label or icon.
     */
    crowdLow: palette.green700,
    crowdLowSurface: palette.green100,
    crowdModerate: palette.amber700,
    crowdModerateSurface: palette.amber100,
    crowdHigh: palette.red700,
    crowdHighSurface: palette.red100,
    /**
     * Report freshness (FreshnessIndicator). Same hues as crowdedness, but only ever as a small
     * icon + caption with no pill or fill, so it can't be mistaken for a crowd level.
     */
    freshnessFresh: palette.green700,
    freshnessAging: palette.amber700,
    freshnessOutdated: palette.red700,
    freshnessNone: palette.gray500,
} as const;

export type ColorName = keyof typeof lightColors;
export type Colors = Record<ColorName, string>;

/** Same roles as lightColors, tuned for a pure black page. See lightColors for what each is for */
export const darkColors: Colors = {
    primary: palette.blue400,
    primaryLight: palette.navy600,
    primaryLightStrong: palette.navy500,
    primaryDark: palette.blue300Dark,
    background: palette.black,
    surface: palette.navy800,
    border: palette.navy700,
    textPrimary: palette.gray100Dark,
    textSecondary: palette.gray400Dark,
    textPlaceholder: palette.navy300,
    textOnPrimaryLight: palette.blue100Dark,
    // primaryDark is a light blue in dark mode, so its label is black
    textOnPrimary: palette.black,
    textOnMedia: palette.white,
    danger: palette.red400,
    dangerSurface: palette.red950,
    success: palette.green400,
    shadow: palette.black,
    crowdLow: palette.green400,
    crowdLowSurface: palette.green950,
    crowdModerate: palette.amber400,
    crowdModerateSurface: palette.amber950,
    crowdHigh: palette.red400,
    crowdHighSurface: palette.red950,
    freshnessFresh: palette.green400,
    freshnessAging: palette.amber400,
    freshnessOutdated: palette.red400,
    freshnessNone: palette.gray400Dark,
};
