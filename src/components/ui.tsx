import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePalette, font, motion, radius, space, type } from '../theme';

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
    top: insets.top + 12,
    bottom: insets.bottom + 14,
    left: 20,
    right: 20,
  };
}

/** The one small-caps label: every section, field and meta label uses it. */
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
    <Text style={[type.micro, { color: tone ?? p.dim, fontFamily: font.medium }, style]}>
      {String(children).toUpperCase()}
    </Text>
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
    variant === 'primary' ? p.lime : variant === 'danger' ? p.red : variant === 'quiet' ? p.raised : 'transparent';
  const fg =
    variant === 'primary' ? p.limeInk : variant === 'danger' ? '#fff' : p.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' ? null : styles.buttonSecondary,
        {
          backgroundColor: bg,
          borderColor: variant === 'ghost' ? p.line : 'transparent',
          opacity: disabled ? 0.4 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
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
              type.head,
              { color: fg, fontFamily: font.medium, textAlign: 'center' },
              icon ? { marginLeft: 8 } : null,
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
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
  return (
    <View
      style={[
        {
          backgroundColor: p.surface,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: p.line,
          paddingTop: space(5),
          paddingHorizontal: space(5),
        },
        floating && {
          marginHorizontal: space(3),
          marginBottom: space(3),
          borderRadius: radius.lg,
          borderWidth: StyleSheet.hairlineWidth,
          paddingTop: space(4),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: p.line }, style]} />;
}

export function Pill({ children, tone }: { children: ReactNode; tone?: 'lime' | 'red' | 'plain' }) {
  const p = usePalette();
  const plain = !tone || tone === 'plain';
  const bg = tone === 'lime' ? p.limeSoft : tone === 'red' ? p.redSoft : p.raised;
  const fg = tone === 'lime' ? p.lime : tone === 'red' ? p.red : p.dim;
  return (
    <View
      style={{
        backgroundColor: bg,
        // `raised` sits almost on `ink` in the day palette; the hairline keeps
        // the pill readable there without touching the surfaces.
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: plain ? p.line : 'transparent',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: radius.pill,
      }}
    >
      <Text style={[type.micro, { color: fg, fontFamily: font.medium }]}>{children}</Text>
    </View>
  );
}

export { motion, radius, space, font, type };
export const styles = StyleSheet.create({
  fill: { flex: 1 },
  button: {
    height: 56,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    paddingHorizontal: space(5),
  },
  buttonSecondary: { height: 48 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
