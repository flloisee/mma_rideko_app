import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RouteStep } from '../lib/types';
import { font, numeric, radius, space, type, usePalette } from '../theme';
import { formatKm } from '../nav/geo';

export function Wordmark({ size = 20 }: { size?: number }) {
  const p = usePalette();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="RideKo"
      accessibilityHint="Hold for crew settings"
      onLongPress={() => router.push('/crew')}
      delayLongPress={800}
      hitSlop={12}
    >
      <Text style={{ color: p.text, fontSize: size, fontWeight: '700', letterSpacing: -0.5 }}>
        RideKo<Text style={{ color: p.lime }}>.</Text>
      </Text>
    </Pressable>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const p = usePalette();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: p.raised,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: p.text, fontWeight: '600', fontSize: size * 0.38 }}>
        {name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** ODbL requires the map credit to be visible wherever the map is. */
export function Attribution() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Text
      pointerEvents="none"
      style={[
        type.micro,
        {
          position: 'absolute',
          bottom: insets.bottom + 4,
          alignSelf: 'center',
          color: p.faint,
          fontSize: 9,
          opacity: 0.55,
        },
      ]}
    >
      © OpenStreetMap contributors
    </Text>
  );
}

const ICON: Record<RouteStep['direction'], React.ComponentProps<typeof MaterialIcons>['name']> = {
  left: 'turn-left',
  right: 'turn-right',
  straight: 'straight',
  arrive: 'flag',
};

export function TurnBanner({
  step,
  distance,
  accent,
}: {
  step: RouteStep | null;
  distance: number;
  accent?: string;
}) {
  const p = usePalette();
  if (!step) return null;
  const color = accent ?? p.lime;
  const arrive = step.direction === 'arrive';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: p.surface,
        borderRadius: radius.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: p.line,
        paddingVertical: space(3),
        paddingHorizontal: space(4),
      }}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 10,
          backgroundColor: arrive ? p.limeSoft : p.raised,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name={ICON[step.direction]} size={22} color={arrive ? p.lime : p.text} />
      </View>
      <View style={{ marginLeft: space(3), flex: 1 }}>
        <Text
          style={[
            type.micro,
            { color: p.dim, fontFamily: font.medium, letterSpacing: 0.8 },
          ]}
        >
          {arrive ? 'DESTINATION' : `IN ${formatKm(distance).toUpperCase()}`}
        </Text>
        <Text
          numberOfLines={1}
          style={[type.head, { color: p.text, fontSize: 17, marginTop: 2 }]}
        >
          {step.instruction}
        </Text>
      </View>
      <Text style={[type.label, { color, ...numeric }]}>
        {arrive ? '' : formatKm(distance)}
      </Text>
    </View>
  );
}

export function Rating({ value }: { value: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <MaterialIcons name="star" size={13} color={p.lime} />
      <Text style={[type.label, { color: p.dim, marginLeft: 3, ...numeric }]}>
        {value.toFixed(1)}
      </Text>
    </View>
  );
}

export function PinRow({
  kind,
  title,
  subtitle,
  last,
}: {
  kind: 'pickup' | 'dropoff';
  title: string;
  subtitle?: string;
  last?: boolean;
}) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: 18, alignItems: 'center' }}>
        <View
          style={{
            width: 9,
            height: 9,
            borderRadius: kind === 'pickup' ? 5 : 2,
            backgroundColor: kind === 'pickup' ? p.text : p.lime,
            marginTop: 5,
          }}
        />
        {!last ? <View style={{ flex: 1, width: 1.5, backgroundColor: p.line, marginTop: 4 }} /> : null}
      </View>
      <View style={{ flex: 1, marginLeft: space(3), paddingBottom: last ? 0 : space(4) }}>
        <Text numberOfLines={1} style={[type.body, { color: p.text, fontWeight: '600' }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={[type.label, { color: p.dim, marginTop: 1 }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
