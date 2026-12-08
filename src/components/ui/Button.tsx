import { useState } from 'react';
import {
  ActivityIndicator,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors, fontFamily, radius } from '@/theme';

import { Text } from './Text';

const variants = {
  // Figma "BtnPrimary" ("Sign in with Northeastern")
  secondary: { container: 'bg-primaryLight', label: 'textOnPrimaryLight' },
  outline: { container: 'bg-surface', label: 'primaryDark' },
} as const;

/** Primary is the spotted sky-blue chrome; secondary/outline keep the flat Figma styles. */
type Variant = 'primary' | keyof typeof variants;

/** Sky-blue spotted primary palette (BUTTON EXPERIMENT). */
const spotted = {
  fill: '#bbdeff',
  spot: '#173867',
  ring: '#1d2c42',
} as const;

/**
 * Organic dalmatian-style blob paths in a 100×100 viewBox.
 * Soft polygons with flat flanks / bean / teardrop silhouettes (not smooth ovals).
 */
const BLOB_PATHS = [
  // Soft irregular quad — flat left, bulged right
  'M34 14C52 6 78 12 88 34C96 54 90 78 68 90C46 100 18 88 12 62C8 42 18 22 34 14Z',
  // Tall spot, one side almost flat
  'M42 8C58 6 74 18 78 40C82 64 74 88 52 94C30 98 18 78 16 54C14 30 26 10 42 8Z',
  // Kidney / bitten bean
  'M24 36C36 14 66 10 82 28C96 46 94 72 74 86C52 98 22 90 14 68C10 54 14 44 24 36Z',
  // Elongated teardrop, soft tip
  'M18 48C20 22 44 6 70 14C90 22 98 48 88 70C78 92 48 100 28 84C12 70 16 56 18 48Z',
  // Wide squashed pebble
  'M28 40C40 22 70 20 86 36C98 50 94 72 72 82C48 92 18 84 12 62C10 52 18 44 28 40Z',
  // Soft triangle / rounded wedge
  'M50 6C72 16 92 42 84 68C76 92 44 100 24 82C8 68 10 38 26 20C32 14 40 8 50 6Z',
  // Compact wobble pebble
  'M40 18C58 10 80 22 84 44C88 68 70 88 46 90C24 92 10 70 14 48C16 32 26 22 40 18Z',
] as const;

/** Placement on the Figma 360×112 canvas — edge-biased so the label stays clear. */
const SPOTS = [
  { x: -22, y: -30, w: 100, h: 88, rotate: -28, path: 0 },
  { x: 70, y: -34, w: 56, h: 52, rotate: 18, path: 1 },
  { x: 8, y: 58, w: 72, h: 70, rotate: 32, path: 2 },
  { x: 108, y: 86, w: 34, h: 36, rotate: -12, path: 4 },
  { x: 268, y: -32, w: 78, h: 70, rotate: 38, path: 5 },
  { x: 318, y: 28, w: 72, h: 78, rotate: -22, path: 3 },
  { x: 248, y: 78, w: 58, h: 52, rotate: 12, path: 6 },
  { x: 168, y: -28, w: 28, h: 30, rotate: 40, path: 4 },
  { x: 200, y: 90, w: 24, h: 26, rotate: -30, path: 6 },
] as const;

const CANVAS = { w: 360, h: 112 } as const;
const SHADOW_REST = 5;
const SHADOW_PRESSED = 2;
/** Same corner radius as outline/secondary (`rounded-lg` → radius.lg). */
const BUTTON_RADIUS = radius.lg;
/** App action-button height (thinner chrome); spots still use the big-design SVG blobs. */
const FACE_HEIGHT = 52;

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  /** Shows a spinner and blocks presses, e.g. while a form submits */
  loading?: boolean;
  disabled?: boolean;
  /** Layout only (margins, width). Colors come from `variant`. */
  className?: string;
  accessibilityHint?: string;
}

/** Full-width button from the Figma Components page. Primary uses the spotted sky-blue look. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  className = '',
  accessibilityHint,
}: ButtonProps) {
  const inactive = disabled || loading;

  if (variant === 'primary') {
    return (
      <SpottedPrimaryButton
        label={label}
        onPress={onPress}
        loading={loading}
        inactive={inactive}
        className={className}
        accessibilityHint={accessibilityHint}
      />
    );
  }

  const style = variants[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      className={`min-h-[52px] items-center justify-center rounded-lg border border-border px-xl active:opacity-80 ${
        style.container
      } ${inactive ? 'opacity-60' : ''} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={colors[style.label]} />
      ) : (
        <Text variant="bodyStrong" color={style.label}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function SpottedPrimaryButton({
  label,
  onPress,
  loading,
  inactive,
  className,
  accessibilityHint,
}: {
  label: string;
  onPress?: () => void;
  loading: boolean;
  inactive: boolean;
  className: string;
  accessibilityHint?: string;
}) {
  const [pressed, setPressed] = useState(false);
  const [shuffle, setShuffle] = useState(0);
  const [size, setSize] = useState({ width: 0, height: FACE_HEIGHT });
  const shadowOffset = pressed ? SHADOW_PRESSED : SHADOW_REST;

  const onFaceLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  return (
    <View
      className={`${inactive ? 'opacity-60' : ''} ${className}`}
      style={{ paddingBottom: SHADOW_REST }}
    >
      {/* Full duplicate shifted down — approximates CSS box-shadow: 0 5px 0 */}
      <View
        pointerEvents="none"
        style={[styles.shadowPlate, { top: shadowOffset, bottom: SHADOW_REST - shadowOffset }]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: inactive, busy: loading }}
        disabled={inactive}
        onPress={() => {
          setShuffle((value) => value + 1);
          onPress?.();
        }}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onLayout={onFaceLayout}
        style={[
          styles.face,
          pressed && { transform: [{ translateY: SHADOW_REST - SHADOW_PRESSED }] },
        ]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {size.width > 0 &&
            SPOTS.map((spot, index) => {
              const even = index % 2 === 0;
              const rotate = spot.rotate + shuffle * (even ? 37 : -43);
              const scale = shuffle % 2 === 0 ? 1 : 0.86;
              const width = (spot.w / CANVAS.w) * size.width;
              const height = (spot.h / CANVAS.h) * size.height;
              const path = BLOB_PATHS[(spot.path + shuffle) % BLOB_PATHS.length];

              return (
                <View
                  key={index}
                  style={{
                    position: 'absolute',
                    left: (spot.x / CANVAS.w) * size.width,
                    top: (spot.y / CANVAS.h) * size.height,
                    width,
                    height,
                    transform: [{ rotate: `${rotate}deg` }, { scale }],
                  }}
                >
                  <Svg width={width} height={height} viewBox="0 0 100 100">
                    <Path d={path} fill={spotted.spot} />
                  </Svg>
                </View>
              );
            })}
        </View>
        <View style={styles.labelWrap}>
          {loading ? (
            <ActivityIndicator color={spotted.spot} />
          ) : (
            <Text style={styles.label}>{label}</Text>
          )}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  shadowPlate: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: BUTTON_RADIUS,
    backgroundColor: spotted.ring,
  },
  face: {
    height: FACE_HEIGHT,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: BUTTON_RADIUS,
    borderWidth: 2,
    borderColor: spotted.ring,
    backgroundColor: spotted.fill,
  },
  labelWrap: {
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fontFamily.bold,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: -0.6,
    color: spotted.spot,
  },
});
