import { useEffect, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePalette, font, motion, radius, space, spring, type } from '../theme';

export function Screen({
  children,
  style,
  bare,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  bare?: boolean;
}) {
  const p = usePalette();
  return (
    <View style={[styles.fill, { backgroundColor: bare ? p.map : p.ink }, style]}>
      {children}
    </View>
  );
}

/** Safe area plus the extra breathing room a handlebar mount needs. */
export function useChrome() {
  const insets = useSafeAreaInsets();
  return {
    top: insets.top + space(3),
    bottom: insets.bottom + space(4),
    left: space(5),
    right: space(5),
  };
}

/** Sentence-case section, field, and meta label. */
export function Label({
  children,
  tone,
  style,
}: {
  children: ReactNode;
  tone?: string;
  style?: StyleProp<TextStyle>;
}) {
  const p = usePalette();
  return (
    <Text style={[type.label, { color: tone ?? p.dim, fontFamily: font.medium }, style]}>
      {children}
    </Text>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Shared pointer-down spring feedback for every tappable surface. */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={(e) => {
        if (!reduced) {
          scale.set(withTiming(scaleTo, { duration: 80 }));
        }
        opacity.set(withTiming(0.84, { duration: 80 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduced) {
          scale.set(withSpring(1, spring.snappy));
        }
        opacity.set(withTiming(1, { duration: motion.fast }));
        onPressOut?.(e);
      }}
      style={[anim, disabled ? { opacity: 0.4 } : null, style]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'quiet';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
}) {
  const p = usePalette();
  const bg =
    variant === 'primary'
      ? p.lime
      : variant === 'danger'
        ? p.red
        : variant === 'quiet'
          ? p.raised
          : 'transparent';
  const fg = variant === 'primary' ? p.limeInk : variant === 'danger' ? '#fff' : p.text;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        variant === 'primary' ? null : styles.buttonSecondary,
        {
          backgroundColor: bg,
          borderColor: variant === 'ghost' ? p.line : 'transparent',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon}
          <Text
            style={[
              type.body,
              {
                color: fg,
                fontFamily: font.medium,
                fontWeight: '600',
                textAlign: 'center',
              },
              icon ? { marginLeft: space(2) } : null,
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

export function Sheet({
  children,
  style,
  floating,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  floating?: boolean;
}) {
  const p = usePalette();
  const reduced = useReducedMotion();
  const translateY = useSharedValue(reduced ? 0 : 16);
  const opacity = useSharedValue(0);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: motion.base });
    if (!reduced) {
      translateY.value = withSpring(0, spring.sheet);
    }
  }, [opacity, reduced, translateY]);

  const anim = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View
      style={[
        anim,
        {
          backgroundColor: p.glassStrong,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: p.glassEdge,
          paddingTop: space(3),
          paddingHorizontal: space(5),
        },
        floating && {
          marginHorizontal: space(3),
          marginBottom: space(3),
          borderRadius: radius.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: p.glassEdge,
          paddingTop: space(3),
        },
        style,
      ]}
    >
      <View
        style={{
          width: space(9),
          height: space(1),
          borderRadius: radius.pill,
          backgroundColor: p.line,
          alignSelf: 'center',
          marginBottom: space(4),
        }}
      />
      {children}
    </Animated.View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: p.line }, style]} />;
}

export function Pill({
  children,
  tone,
  dot,
}: {
  children: ReactNode;
  tone?: 'lime' | 'red' | 'plain';
  dot?: boolean;
}) {
  const p = usePalette();
  const plain = !tone || tone === 'plain';
  const bg = tone === 'lime' ? p.limeSoft : tone === 'red' ? p.redSoft : p.glass;
  const fg = tone === 'lime' ? p.lime : tone === 'red' ? p.red : p.dim;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space(2),
        backgroundColor: bg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: plain ? p.glassEdge : 'transparent',
        paddingHorizontal: space(3),
        paddingVertical: space(1),
        borderRadius: radius.pill,
      }}
    >
      {dot ? (
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: fg,
          }}
        />
      ) : null}
      <Text style={[type.label, { color: fg, fontFamily: font.medium }]}>{children}</Text>
    </View>
  );
}

export { motion, radius, space, spring, font, type };
export const styles = StyleSheet.create({
  fill: { flex: 1 },
  button: {
    height: space(13),
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    paddingHorizontal: space(5),
  },
  buttonSecondary: { height: space(12) },
  row: { flexDirection: 'row', alignItems: 'center' },
});
